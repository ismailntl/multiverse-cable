import * as playout from './playout.js';
import * as db from './store-adapter.js';

// ---------------------------------------------------------------------------
// Real or AI? rounds, decided on the server.
//
// A clip on air is a round. While its vote window is open the client gets the
// picture and nothing else: no source, genre, title, prompt or bidder. The
// answer leaves the server only once the window has closed, which is
// VOTE_CLOSE_LEAD_S before the clip ends, so an AI clip is always labelled
// while it is still on screen.
//
// Clips that are already labelled as they play sit the game out: viewer
// uploads, paid ads and live shopping (the shopping badge and the AD badge are
// on the picture from the first frame, and every shopping segment is AI).
// ---------------------------------------------------------------------------

export const VOTE_CLOSE_LEAD_S = 2;

export function inGame(c) {
  return Boolean(c) && c.source !== 'upload' && !c.isAd && c.genre !== 'live-shopping';
}

export const truthOf = (c) => (c.source === 'archive' ? 'real' : 'ai');

// Votes close this long after the airing starts (never less than a second in).
export function closesAt(entry, clip) {
  return Math.max(entry.startsAt + 1000, entry.startsAt + (clip.duration - VOTE_CLOSE_LEAD_S) * 1000);
}

export const airingKey = (channel, entry) => `${channel}.${entry.startsAt}.${entry.clipId}`;

export function parseAiring(key) {
  const m = /^([a-z]{1,20})\.(\d{10,16})\.([\w-]{1,64})$/.exec(String(key ?? ''));
  if (!m || !playout.CHANNELS[m[1]]) return null;
  return { channel: m[1], startsAt: Number(m[2]), clipId: m[3] };
}

// Find the live airing a key names, or null if it is not the one on air.
export function liveAiring(key) {
  const a = parseAiring(key);
  if (!a) return null;
  const now = playout.nowPlaying(a.channel);
  if (!now || now.clip.id !== a.clipId || now.entry.startsAt !== a.startsAt) return null;
  return { ...a, clip: now.clip, entry: now.entry, closesAt: closesAt(now.entry, now.clip) };
}

// A clip stays masked while it is on air with its window open, or queued to
// air next, on ANY channel. Everything else has aired and may be told.
export function isOpen(clipId, at = Date.now()) {
  for (const ch of Object.keys(playout.CHANNELS)) {
    const now = playout.nowPlaying(ch);
    if (now && now.clip.id === clipId && at < closesAt(now.entry, now.clip)) return true;
    if (playout.upNext(3, ch).some((u) => u.clip.id === clipId)) return true;
  }
  return false;
}

// --- votes -----------------------------------------------------------------

// Splits are read by every viewer at the same reveal; a short cache keeps that
// to one query per airing instead of one per viewer.
const splitCache = new Map(); // `${clipId}|${airing}` -> { at, value }
const SPLIT_TTL_MS = 1500;

export async function castVote({ airing, player, call, ip }) {
  const a = liveAiring(airing);
  if (!a) return { ok: false, code: 410, error: 'that round is over' };
  if (!inGame(a.clip)) return { ok: false, code: 400, error: 'this clip is not part of the game' };
  if (Date.now() >= a.closesAt) return { ok: false, code: 410, error: 'voting has closed for this clip' };
  const added = await db.addVote({ clipId: a.clip.id, airing, player, call, ip });
  if (!added) return { ok: false, code: 409, error: 'you already called this one' };
  splitCache.delete(`${a.clip.id}|${airing}`);
  return { ok: true, closesAt: a.closesAt };
}

export async function split(clipId, airing = null) {
  const key = `${clipId}|${airing ?? ''}`;
  const hit = splitCache.get(key);
  if (hit && Date.now() - hit.at < SPLIT_TTL_MS) return hit.value;
  const s = await db.voteSplit(clipId, airing);
  const shape = (x) => ({ real: x.real, ai: x.ai, n: x.real + x.ai });
  const value = { room: airing ? shape(s.room) : null, allTime: shape(s.allTime) };
  splitCache.set(key, { at: Date.now(), value });
  if (splitCache.size > 500) splitCache.delete(splitCache.keys().next().value);
  return value;
}
