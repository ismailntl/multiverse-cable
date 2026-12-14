#!/usr/bin/env node
// Make a set of Real-or-AI game clips, off air, for testing and for show
// rounds. Every clip, real or AI, goes through lib/normalize.js, so the
// files carry no hint. Writes to a folder; never writes to the database.
//
//   node scripts/game-clips.js real 20            # 20 archive clips from the library
//   node scripts/game-clips.js ai 30 --budget 2   # 30 new archival-style AI clips
//   node scripts/game-clips.js both 20 --budget 2 # 20 of each, shuffled together
//
// Options:
//   --out <dir>       output folder (default data/game-clips/<timestamp>)
//   --budget <usd>    hard cap on estimated generation spend (default 2)
//   --look <key>      only this look from lib/archival.js
//   --backend <name>  fal (default), bedrock or local
//   --mock            use the mock backend (test patterns) for a dry run
//
// Output: the clips under random names, answers.json (the key: which file is
// real, what it came from, the prompt for AI ones) and blind.html, a page
// that plays the clips in order and scores your guesses.
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../lib/config.js';
import { normalizeForGame, randomClipName, GAME_CLIP } from '../lib/normalize.js';
import { archivalBatch, archivalPrompt } from '../lib/archival.js';
import { hardCheck } from '../lib/moderation.js';
import { generateClip } from '../lib/generate.js';
import * as db from '../lib/store-adapter.js';

const args = process.argv.slice(2);
const mode = args[0];
const n = parseInt(args[1] || '10', 10);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? dflt : args[i + 1];
};
const flag = (name) => args.includes(`--${name}`);

if (!['real', 'ai', 'both'].includes(mode) || !(n > 0)) {
  console.error('usage: node scripts/game-clips.js real|ai|both <count> [--budget usd] [--out dir] [--look key] [--mock]');
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const outDir = path.resolve(opt('out', path.join('data', 'game-clips', stamp)));
const budget = parseFloat(opt('budget', '2'));
const lookKey = opt('look', null);
fs.mkdirSync(outDir, { recursive: true });

const answers = [];

async function addReal(count) {
  await db.initStore();
  const pool = db.clips().filter((c) => c.source === 'archive' && !c.hidden && (c.url || c.file));
  if (!pool.length) throw new Error('no archive clips in the library');
  const chosen = pool.sort(() => Math.random() - 0.5).slice(0, count);
  for (const c of chosen) {
    const input = c.url || path.join(config.videoDir, c.file);
    const name = randomClipName();
    try {
      const r = await normalizeForGame(input, path.join(outDir, name), { duration: c.duration || undefined });
      answers.push({ file: name, truth: 'real', clipId: c.id, title: c.title, startSec: +r.startSec.toFixed(2) });
      console.log(`  real ${name}  ${c.title}`);
    } catch (err) {
      console.warn(`  skip real ${c.id}: ${err.message.slice(0, 120)}`);
    }
  }
}

// fal is the backend for game clips: best quality, and image-to-video for
// later twin work. Checked before anything is spent, so a dead key fails here.
async function falKeyWorks() {
  if (!config.falKey) return false;
  try {
    const r = await fetch('https://rest.fal.ai/billing/user_balance', {
      headers: { Authorization: `Key ${config.falKey}` },
      signal: AbortSignal.timeout(15_000),
    });
    return r.ok;
  } catch { return false; }
}

async function addAi(count) {
  const backend = flag('mock') ? 'mock' : opt('backend', 'fal');
  if (backend === 'fal' && !(await falKeyWorks())) {
    throw new Error('the fal key is missing or rejected (FAL_KEY in .env). Put in a working key, or pass --mock for a dry run.');
  }
  const perClip = backend === 'fal' ? GAME_CLIP.seconds * config.falUsdPerSecond : 0;
  const cap = perClip > 0 ? Math.min(count, Math.floor(budget / perClip)) : count;
  if (cap < count) console.log(`  budget $${budget} covers ${cap} of ${count} clips at ~$${perClip.toFixed(3)} each`);
  console.log(`  backend: ${backend}`);

  const prompts = lookKey
    ? Array.from({ length: cap }, () => archivalPrompt({ lookKey }))
    : archivalBatch(cap);
  let spent = 0;
  for (const p of prompts) {
    // the subject line is ours, but check it the same way as any prompt
    const check = hardCheck(p.subject);
    if (!check.allowed) { console.warn(`  skip prompt: ${check.reason}`); continue; }
    if (spent + perClip > budget + 1e-9) break;
    let raw = null;
    try {
      const { file } = await generateClip({ title: p.look, channel: 0, genre: 'archival' }, p.prompt, GAME_CLIP.seconds, null, { paid: true, backend });
      spent += perClip;
      raw = path.join(config.videoDir, file);
      const name = randomClipName();
      await normalizeForGame(raw, path.join(outDir, name), { startSec: 0 });
      answers.push({ file: name, truth: 'ai', look: p.look, subject: p.subject, prompt: p.prompt, backend });
      console.log(`  ai   ${name}  ${p.look}: ${p.subject}`);
    } catch (err) {
      console.warn(`  skip ai (${p.look}): ${err.message.slice(0, 160)}`);
    } finally {
      if (raw) fs.rmSync(raw, { force: true });
    }
  }
  console.log(`  estimated spend $${spent.toFixed(2)}`);
}

try {
  if (mode === 'real' || mode === 'both') await addReal(n);
  if (mode === 'ai' || mode === 'both') await addAi(n);
} catch (err) {
  console.error(`\nstopped: ${err.message}`);
  if (!answers.length) process.exit(1);
}

// Shuffle so file order gives nothing away, then write the key and the page.
answers.sort(() => Math.random() - 0.5);
fs.writeFileSync(path.join(outDir, 'answers.json'), JSON.stringify(answers, null, 1));
fs.writeFileSync(path.join(outDir, 'blind.html'), blindPage(answers.map((a) => ({ f: a.file, t: a.truth }))));
console.log(`\n${answers.length} clips in ${outDir}`);
console.log('Open blind.html from that folder to play them blind.');
process.exit(0);

function blindPage(items) {
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Blind test</title>
<style>
body{margin:0;background:#0b0b0f;color:#f5f5f0;font:16px/1.4 system-ui,sans-serif;display:flex;flex-direction:column;align-items:center;padding:16px}
video{width:100%;max-width:720px;aspect-ratio:4/3;background:#000}
.row{display:flex;gap:12px;margin:12px 0}
button{font:700 20px system-ui;padding:12px 28px;border:0;border-radius:6px;cursor:pointer}
#r{background:#22c55e;color:#000}#a{background:#ff3b5c;color:#000}
#s{opacity:.8}
</style>
<p id="s">Watch each clip, then call it. Answers are hidden until you call.</p>
<video id="v" autoplay muted playsinline></video>
<div class="row"><button id="r">REAL</button><button id="a">AI</button></div>
<p id="o"></p>
<script>
const items=${JSON.stringify(items)};let i=0,right=0,log=[];
const v=document.getElementById('v'),o=document.getElementById('o'),s=document.getElementById('s');
function show(){if(i>=items.length){v.remove();document.querySelector('.row').remove();
s.textContent='Done: '+right+' of '+items.length+' right ('+Math.round(100*right/items.length)+'%). Close to 50% means the clips are hard to tell apart.';
o.textContent=log.join('  ');return}v.src=items[i].f;s.textContent='Clip '+(i+1)+' of '+items.length}
function call(c){if(i>=items.length)return;const t=items[i].t,ok=c===t;right+=ok;log.push((i+1)+':'+(ok?'✓':'✗'));
o.textContent=(ok?'Right':'Wrong')+', it was '+t.toUpperCase();i++;setTimeout(show,700)}
document.getElementById('r').onclick=()=>call('real');document.getElementById('a').onclick=()=>call('ai');show();
</script>`;
}
