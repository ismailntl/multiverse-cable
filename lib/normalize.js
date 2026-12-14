import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);

// ---------------------------------------------------------------------------
// Game clip normaliser. Every clip used in a Real-or-AI round, real or AI,
// goes through this one function, so the file itself carries no hint:
//
//   - same length, size (960x720, 4:3), frame rate and codec settings;
//   - the same "old film" finish (soft, faded, grainy, vignetted, uneven
//     frame cadence), which hides the clean sheen of generated video and is
//     applied to real clips too so the finish is not itself the giveaway;
//   - original sound replaced by the same low projector hiss (narration and
//     voices would give real clips away, silence would give AI clips away);
//   - all metadata stripped (encoder tags differ between our real and AI
//     clips) and a random file name (the library names start archive- or
//     clip-, which is the answer).
//
// Black bars are detected and cropped first, so a letterboxed archive print
// and a full-frame AI clip end up framed the same.
// ---------------------------------------------------------------------------

export const GAME_CLIP = {
  seconds: 6,
  width: 960,
  height: 720,
  fps: 24,
};

// The look. Kept as one string so any change applies to every clip at once.
// Each step: soften to standard-definition detail, judder like film shot at
// 18 fps, fade and warm the colour, slight blur, moving grain, dark corners.
export function finishFilter({ width, height, fps } = GAME_CLIP) {
  return [
    'scale=640:480:flags=bicubic',
    'fps=18',
    'eq=saturation=0.5:contrast=1.06:gamma=1.04',
    'colorbalance=rs=0.07:gs=0.02:bs=-0.07',
    'gblur=sigma=0.8',
    'noise=alls=20:allf=t',
    'vignette=PI/4.6',
    `scale=${width}:${height}:flags=bilinear`,
    `fps=${fps}`,
    'format=yuv420p',
  ].join(',');
}

export function randomClipName() {
  // hex, so a name can never start with '-' and be read as a command flag
  return `${crypto.randomBytes(8).toString('hex')}.mp4`;
}

async function probeDuration(input) {
  const { stdout } = await exec('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', input,
  ], { timeout: 60_000 });
  return parseFloat(stdout) || 0;
}

// Black-bar detection over a few seconds. Returns "w:h:x:y" or null.
async function detectCrop(input, startSec) {
  try {
    const { stderr } = await exec('ffmpeg', [
      '-v', 'info', '-ss', String(startSec), '-i', input, '-t', '3',
      '-vf', 'cropdetect=limit=24:round=2:reset=0', '-an', '-f', 'null', '-',
    ], { timeout: 120_000, maxBuffer: 20 * 1024 * 1024 });
    const all = [...stderr.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)];
    if (!all.length) return null;
    const [, w, h, x, y] = all[all.length - 1];
    if (+w < 64 || +h < 64) return null;   // a black frame, not bars
    return `${w}:${h}:${x}:${y}`;
  } catch {
    return null;
  }
}

// Pick where to cut: skip the first and last second (titles, fades), and for
// a long clip start somewhere random inside it.
export function pickStart(duration, seconds, rand = Math.random) {
  const usable = duration - seconds - 2;
  if (usable <= 0) return Math.max(0, (duration - seconds) / 2);
  return 1 + rand() * usable;
}

/**
 * Normalise one clip (local path or URL) into `output`.
 * Returns { output, startSec, seconds, crop }.
 */
export async function normalizeForGame(input, output, opts = {}) {
  const spec = { ...GAME_CLIP, ...opts };
  const duration = opts.duration ?? (await probeDuration(input));
  if (duration < 3) throw new Error(`clip too short to use (${duration.toFixed(1)}s)`);
  const seconds = Math.min(spec.seconds, duration);
  const startSec = opts.startSec ?? pickStart(duration, seconds);
  const crop = await detectCrop(input, startSec);

  const ar = spec.width / spec.height;
  const vf = [
    crop ? `crop=${crop}` : null,
    // centre-crop to 4:3 whatever the source shape
    `crop='min(iw,ih*${ar})':'min(ih,iw/${ar})'`,
    'setsar=1',
    finishFilter(spec),
    // hold the last frame if the source runs out, so every file is full length
    'tpad=stop_mode=clone:stop_duration=1',
  ].filter(Boolean).join(',');

  await exec('ffmpeg', [
    '-v', 'error',
    '-ss', startSec.toFixed(3), '-t', seconds.toFixed(3), '-i', input,
    // projector hiss as the only sound, same on every clip
    '-f', 'lavfi', '-t', seconds.toFixed(3), '-i', 'anoisesrc=color=pink:amplitude=0.035:sample_rate=48000',
    '-map', '0:v:0', '-map', '1:a:0',
    '-vf', vf,
    '-af', 'highpass=f=200,lowpass=f=6000,aformat=channel_layouts=stereo',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '22', '-g', String(spec.fps * 2),
    '-c:a', 'aac', '-b:a', '96k', '-ar', '48000',
    '-map_metadata', '-1', '-map_chapters', '-1',
    '-fflags', '+bitexact', '-flags:v', '+bitexact', '-flags:a', '+bitexact',
    '-movflags', '+faststart',
    // exact length on both tracks, so duration can't differ between files
    '-t', seconds.toFixed(3),
    '-y', output,
  ], { timeout: 600_000, maxBuffer: 10 * 1024 * 1024 });

  return { output, startSec, seconds, crop };
}
