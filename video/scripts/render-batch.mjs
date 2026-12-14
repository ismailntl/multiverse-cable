#!/usr/bin/env node
// Autopilot step 1 (docs/AUTOPILOT.md): turn a set of game clips into
// ready-to-post Real or AI shorts, with captions, after the checks pass.
// Nothing is posted; the output is a folder for review.
//
//   node scripts/render-batch.mjs <game-clips dir> [--count 6] [--out out/batch-<stamp>]
//
// <game-clips dir> is what ../scripts/game-clips.js writes: normalised clips
// plus answers.json. Picks alternate real and AI so a batch is balanced.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { hardCheck } from '../../lib/moderation.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? dflt : args[i + 1];
};

const srcDir = args[0] && !args[0].startsWith('--') ? path.resolve(args[0]) : null;
if (!srcDir || !fs.existsSync(path.join(srcDir, 'answers.json'))) {
  console.error('usage: node scripts/render-batch.mjs <game-clips dir with answers.json> [--count 6] [--out dir]');
  process.exit(1);
}
const count = parseInt(opt('count', '6'), 10);
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const outDir = path.resolve(root, opt('out', path.join('out', `batch-${stamp}`)));
// Until the nightly show ships, the end card points at the 24/7 channel.
// Set SHOW_TIME="nightly 8pm MT" once the show is live.
const SHOW_TIME = process.env.SHOW_TIME || 'on 24/7, play free';
const SITE = process.env.SITE_NAME || 'multiversecable.com';

const answers = JSON.parse(fs.readFileSync(path.join(srcDir, 'answers.json'), 'utf8'));

// --- pick: alternate real / AI, skipping anything that fails a check -------
const dropped = [];
function passes(a) {
  // Real clips: screen the archive title (real names, brands, franchises).
  // AI clips: screen the subject and the look we asked for.
  const text = a.truth === 'real' ? a.title ?? '' : `${a.look ?? ''} ${a.subject ?? ''}`;
  let check = hardCheck(text);
  // Posts never show a real public figure. Archive titles that are just a
  // name ("Ingmar Bergman") are usually about that person, so skip them.
  // Rough on purpose: dropping a good clip costs nothing.
  if (check.allowed && a.truth === 'real' && looksLikeAName(a.title)) {
    check = { allowed: false, reason: `title looks like a person's name: "${a.title}"` };
  }
  if (!check.allowed) dropped.push({ file: a.file, reason: check.reason });
  return check.allowed && fs.existsSync(path.join(srcDir, a.file));
}
function looksLikeAName(title = '') {
  const t = String(title).trim();
  if (/^(the|a|an)\b/i.test(t)) return false;
  return /^[A-Z][a-z'’-]+(\s+[A-Z]\.?)?(\s+[A-Z][a-z'’-]+){1,2}$/.test(t);
}
const real = answers.filter((a) => a.truth === 'real' && passes(a));
const ai = answers.filter((a) => a.truth === 'ai' && passes(a));
const picks = [];
for (let i = 0; picks.length < count && (i < real.length || i < ai.length); i += 1) {
  if (ai[i] && picks.length < count) picks.push(ai[i]);
  if (real[i] && picks.length < count) picks.push(real[i]);
}
if (!picks.length) {
  console.error('no clips passed the checks');
  process.exit(1);
}

// --- captions: templated, so they can't make claims about real events ------
const HOOKS = [
  'Real or AI? Call it before the reveal.',
  'Is this footage real, or did an AI make it?',
  'Would you have called this one?',
  'Old footage or AI? You have 6 seconds.',
];
const DISCLOSURE = 'Some clips in this series are AI-generated. The answer is revealed in the video.';
const TAGS = '#realorai #aiorreal #ai #archivefootage';
const caption = (i) => `${HOOKS[i % HOOKS.length]}\n\n${DISCLOSURE}\nPlay live: ${SITE}\n\n${TAGS}`;

const revealDetail = (a) =>
  a.truth === 'real'
    ? 'Real archive footage, public domain'
    : 'AI-generated, made to look old';

// --- render: bundle once, then one render per clip ---------------------------
fs.mkdirSync(outDir, { recursive: true });
const pubBatch = path.join(root, 'public', 'batch');
fs.mkdirSync(pubBatch, { recursive: true });
for (const a of picks) fs.copyFileSync(path.join(srcDir, a.file), path.join(pubBatch, a.file));

const bundleDir = path.join(root, 'build');
console.log('bundling…');
execFileSync('npx', ['remotion', 'bundle', '--out-dir', bundleDir], { cwd: root, stdio: 'inherit' });

const posts = [];
picks.forEach((a, i) => {
  const props = {
    clipSrc: `batch/${a.file}`,
    truth: a.truth,
    revealDetail: revealDetail(a),
    crowdWrongPct: typeof a.wrongPct === 'number' ? a.wrongPct : null,
    trimBeforeSec: 0,
    playSec: 6,
    showTime: SHOW_TIME,
    site: SITE,
  };
  const video = `short-${String(i + 1).padStart(2, '0')}.mp4`;
  console.log(`render ${video} (${a.truth})`);
  execFileSync('npx', ['remotion', 'render', bundleDir, 'RealOrAI', path.join(outDir, video), `--props=${JSON.stringify(props)}`],
    { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
  posts.push({
    video,
    truth: a.truth,
    sourceFile: a.file,
    caption: caption(i),
    // Every post sets the platform's AI-content label, real or AI: the
    // series contains AI footage, and the label costs nothing on real ones.
    aiLabel: true,
  });
});

fs.writeFileSync(path.join(outDir, 'posts.json'), JSON.stringify({ posts, dropped }, null, 1));
for (const a of picks) fs.rmSync(path.join(pubBatch, a.file), { force: true });
console.log(`\n${posts.length} shorts in ${outDir} (${dropped.length} clips dropped by checks)`);
