#!/usr/bin/env node
// Autopilot step 2 (docs/AUTOPILOT.md): post rendered Real or AI shorts
// through the Postiz public API. Meant to run from cron a few times a day;
// each run posts at most one short per platform, so posts spread out.
//
//   node scripts/autopost.js <batch dir with posts.json> [--dry]
//
// Brakes, all in .env:
//   AUTOPILOT_ENABLED=1        nothing is ever sent unless this is exactly 1
//   POSTIZ_API_KEY=...         from Postiz settings
//   POSTIZ_BASE=...            default https://api.postiz.com/public/v1
//   AUTOPILOT_PLATFORMS=...    which channels may be posted to (default tiktok,youtube,instagram,instagram-standalone)
//   AUTOPILOT_DAILY_CAP=2      posts per channel per day (Mountain time)
//
// Every post, skip and pause goes to data/autopilot-log.jsonl. A channel is
// paused (data/autopilot-paused.json) when Postiz reports it disabled or a
// post is refused; it stays paused until someone removes it from that file.
// The video must be publicly reachable for TikTok, so the upload goes
// through Postiz's own media storage.
import fs from 'node:fs';
import path from 'node:path';
import { loadEnv } from '../lib/env.js';

loadEnv();

const args = process.argv.slice(2);
const batchDir = args[0] && !args[0].startsWith('--') ? path.resolve(args[0]) : null;
if (!batchDir || !fs.existsSync(path.join(batchDir, 'posts.json'))) {
  console.error('usage: node scripts/autopost.js <batch dir with posts.json> [--dry]');
  process.exit(1);
}

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DATA = process.env.AUTOPILOT_DATA_DIR || path.join(ROOT, 'data');
const LOG = path.join(DATA, 'autopilot-log.jsonl');
const PAUSED = path.join(DATA, 'autopilot-paused.json');
const BASE = (process.env.POSTIZ_BASE || 'https://api.postiz.com/public/v1').replace(/\/$/, '');
const KEY = process.env.POSTIZ_API_KEY || '';
const LIVE = process.env.AUTOPILOT_ENABLED === '1' && KEY && !args.includes('--dry');
const PLATFORMS = (process.env.AUTOPILOT_PLATFORMS || 'tiktok,youtube,instagram,instagram-standalone')
  .split(',').map((s) => s.trim()).filter(Boolean);
const CAP = parseInt(process.env.AUTOPILOT_DAILY_CAP || '2', 10);
const TZ = 'America/Edmonton';

fs.mkdirSync(path.dirname(LOG), { recursive: true });
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
const log = (entry) => fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n');
const readLog = () => (fs.existsSync(LOG)
  ? fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean)
  : []);
const paused = () => (fs.existsSync(PAUSED) ? JSON.parse(fs.readFileSync(PAUSED, 'utf8')) : {});
function pause(channel, reason) {
  const p = paused();
  p[channel] = { reason, at: new Date().toISOString() };
  fs.writeFileSync(PAUSED, JSON.stringify(p, null, 1));
  log({ event: 'paused', channel, reason });
  console.warn(`  paused ${channel}: ${reason}`);
}

async function api(method, pathname, body, isForm = false) {
  const res = await fetch(BASE + pathname, {
    method,
    headers: { Authorization: KEY, ...(isForm || !body ? {} : { 'Content-Type': 'application/json' }) },
    body: isForm ? body : body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(120_000),
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  if (!res.ok) {
    const err = new Error(`Postiz ${method} ${pathname} ${res.status}: ${String(text).slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// Provider settings. Every post carries the platform's AI-content flag: the
// series contains AI footage, and the reveal is in the video itself.
function settingsFor(identifier, post) {
  const title = post.caption.split('\n')[0].slice(0, 90);
  if (identifier === 'tiktok') {
    return {
      __type: 'tiktok', title, privacy_level: 'PUBLIC_TO_EVERYONE',
      duet: true, stitch: true, comment: true, autoAddMusic: 'no',
      brand_content_toggle: false, brand_organic_toggle: false,
      video_made_with_ai: true, content_posting_method: 'DIRECT_POST',
    };
  }
  if (identifier === 'youtube') {
    return { __type: 'youtube', title: `${title} #shorts`.slice(0, 100), type: 'public', selfDeclaredMadeForKids: 'no', made_with_ai: true };
  }
  if (identifier === 'instagram' || identifier === 'instagram-standalone') {
    return { __type: identifier, post_type: 'post', is_trial_reel: false, collaborators: [], made_with_ai: true };
  }
  return null;
}

async function main() {
  if (process.env.AUTOPILOT_ENABLED === '0') {
    console.log('AUTOPILOT_ENABLED=0: kill switch on, nothing to do.');
    return;
  }
  const { posts } = JSON.parse(fs.readFileSync(path.join(batchDir, 'posts.json'), 'utf8'));
  const history = readLog();
  const batchName = path.basename(batchDir);
  const postedKey = (channelId, post) => `${channelId}|${batchName}/${post.video}`;
  const done = new Set(history.filter((e) => e.event === 'posted').map((e) => e.key));
  const countToday = (channelId) =>
    history.filter((e) => e.event === 'posted' && e.channel === channelId && e.day === today()).length;

  console.log(LIVE ? 'LIVE: posting through Postiz' : 'DRY RUN: nothing will be sent (set AUTOPILOT_ENABLED=1 and POSTIZ_API_KEY to post)');

  let channels;
  if (KEY) {
    channels = await api('GET', '/integrations');
  } else {
    channels = PLATFORMS.map((p) => ({ id: `dry-${p}`, identifier: p, name: p, disabled: false }));
  }
  channels = channels.filter((c) => PLATFORMS.includes(c.identifier));
  if (!channels.length) console.log(`  no connected channels among: ${PLATFORMS.join(', ')}`);

  const p = paused();
  for (const ch of channels) {
    if (p[ch.id]) { console.log(`  ${ch.identifier} (${ch.name}) paused: ${p[ch.id].reason}`); continue; }
    if (ch.disabled) { pause(ch.id, 'Postiz reports the channel disabled (check for a strike or expired login)'); continue; }
    if (countToday(ch.id) >= CAP) { console.log(`  ${ch.identifier}: daily cap of ${CAP} reached`); continue; }
    const next = posts.find((post) => !done.has(postedKey(ch.id, post)));
    if (!next) { console.log(`  ${ch.identifier}: everything in this batch is already posted`); continue; }
    const settings = settingsFor(ch.identifier, next);
    if (!settings) { console.log(`  ${ch.identifier}: no settings for this platform, skipped`); continue; }

    if (!LIVE) {
      console.log(`  would post ${next.video} (${next.truth}) to ${ch.identifier}: "${next.caption.split('\n')[0]}"`);
      continue;
    }
    try {
      const form = new FormData();
      const buf = fs.readFileSync(path.join(batchDir, next.video));
      form.append('file', new Blob([buf], { type: 'video/mp4' }), next.video);
      const media = await api('POST', '/upload', form, true);
      const result = await api('POST', '/posts', {
        type: 'now',
        date: new Date().toISOString(),
        shortLink: false,
        tags: [],
        posts: [{
          integration: { id: ch.id },
          value: [{ content: next.caption, image: [{ id: media.id, path: media.path }] }],
          settings,
        }],
      });
      const postId = Array.isArray(result) ? result[0]?.postId : null;
      log({ event: 'posted', key: postedKey(ch.id, next), channel: ch.id, platform: ch.identifier, day: today(), video: next.video, truth: next.truth, postId });
      console.log(`  posted ${next.video} to ${ch.identifier} (${postId})`);
    } catch (err) {
      log({ event: 'error', channel: ch.id, platform: ch.identifier, video: next.video, error: err.message });
      // 400/403 on a post means the platform or Postiz refused it: stop that
      // channel until a person looks. 429 and 5xx are transient: try next run.
      if (err.status === 400 || err.status === 403) pause(ch.id, err.message);
      else console.warn(`  ${ch.identifier}: ${err.message}`);
    }
  }
}

main().catch((err) => {
  log({ event: 'error', error: err.message });
  console.error(`stopped: ${err.message}`);
  process.exit(1);
});
