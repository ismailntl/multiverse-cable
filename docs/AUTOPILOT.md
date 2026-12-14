# Marketing autopilot

Written 12 December 2026. Branch: `game-show`. Design only; nothing built yet.

Goal: once set up, the game markets itself every day with no input from Ismail. Product code still goes through pull requests and his testing before it reaches `main`. This autopilot covers marketing only.

## What Ismail does once

1. Create brand accounts on TikTok, YouTube, Instagram and X for the game. Platforms require a phone and ID checks, and ban accounts made by scripts.
2. Connect them in Postiz and create a Postiz API key for this server.
3. Put the key and the posting limits in the server's env file.

After that, nothing is needed from him. He gets a weekly report he can ignore, and has one switch to stop everything.

## The daily loop

Runs as a scheduled job on this server, once a day.

1. **Pick.** Choose about 6 clips: the ones that fooled the most players (from server-side votes once the game's step 1 ships), mixed with clips never posted before. A clip is never posted twice to the same platform.
2. **Render.** ffmpeg makes a 9:16, 15-second video: hook ("Real or AI? Call it in the comments"), the clip, a 3-second countdown, the reveal with the crowd figure, and an end card naming tonight's show time. Formats rotate between a single clip, "3 clips, 1 is real", the nightly show recap, and the clip that fooled the room.
3. **Check.** Every video must pass all of these or it is dropped and logged:
   - the clip passed the existing moderation and copyright checks (lib/moderation.js, lib/copyright.js);
   - no real person's face or name, no brand or logo in the clip or caption;
   - the reveal is in the video and the platform's AI-content label is set;
   - the caption has no claims about real events;
   - today's post count for that account is under the cap.
4. **Post.** Through the Postiz API, at 2 to 3 times a day per platform, spread across the day.
5. **Learn.** The next day, pull each post's views, watch time and comments from Postiz. Formats, hooks and clip types that do better get picked more often; the ones that do worse get picked less. No format is ever dropped completely, so the loop keeps testing.

## What it will not do

- Reply to comments, send DMs, follow or like accounts, or post on Reddit. Platforms treat that as spam and ban for it.
- Spend money. No paid ads. Generation stays under the existing daily dollar cap (DAILY_SPEND_USD).
- Post anything about real people, news or politics.

## Reaching streamers

Streamers bring their own crowds, so they matter more than our own audience. Once the game has a host mode, a weekly job finds small and mid-size streamers (100 to 2,000 viewers) in fitting categories who list a business email, and sends a short invitation to host a show. This reuses sitepitch's outreach engine: one email per streamer, an unsubscribe link, the sender's name and address, and no follow-up after a no or no reply in 14 days.

## Brakes

- **Kill switch:** `AUTOPILOT_ENABLED=0` stops all posting and email at the next run.
- **Automatic pause:** if a platform removes a post, gives a strike or limits the account, that platform pauses until Ismail turns it back on. This is the one case where his input is needed.
- **Caps:** posts per account per day, emails per week, both set in the env file.
- **Log:** every post, every dropped video and why, every email, in one table.

## Weekly report

One short email to Ismail each Monday:
- followers and views per platform, and the change since last week;
- players per show, and how many came back within 7 days;
- best and worst post;
- anything paused and why.

## How we judge it

Give it 4 weeks of daily posting before judging; new accounts start slow. The number that matters is not views but **players who came from a post and came back for a second show**. Each post links to the game with a tag so that can be counted.

## Build order

1. Renderer and checks, run by hand on today's library. Output: a folder of videos. **Built** (14 Dec 2026).
2. Postiz posting with caps, log and kill switch, on one platform first. **Built, not yet connected** (14 Dec 2026).
3. The learning loop and the weekly report.
4. Streamer email, after host mode exists.

## How the pieces run

Run in this order. Each step writes a folder the next step reads.

1. **Make clips.** `node scripts/game-clips.js both 20 --budget 2` writes normalised real and AI clips with an answer key (see docs/GAME_SHOW.md, "Making clips hard to call"). This needs a working fal key.
2. **Render.** `cd video && node scripts/render-batch.mjs <clips folder> --count 6` makes 9:16 shorts and `posts.json`.
   - The checks run first. Clip titles and subjects go through the moderation and copyright filter, and real clips whose title looks like a person's name are dropped. Dropped clips are listed in `posts.json`.
   - Captions come from fixed templates, so they can't make claims about real events. Each caption carries a line saying some clips in the series are AI.
3. **Post.** `node scripts/autopost.js video/out/<batch>` posts at most one short per channel per run, through the Postiz API. From cron, every 4 hours:
   `0 */4 * * * cd ~/multiverse-cable && node scripts/autopost.js video/out/<batch> >> data/autopilot.log 2>&1`
   - Nothing is sent unless `AUTOPILOT_ENABLED=1` and `POSTIZ_API_KEY` are both set. Without them it prints what it would post.
   - `AUTOPILOT_DAILY_CAP` (default 2) limits posts per channel per day, Mountain time. A video is never posted twice to the same channel.
   - Every post sets the platform's AI-content flag: TikTok `video_made_with_ai`, YouTube `made_with_ai`, Instagram `made_with_ai`.
   - A channel pauses itself in `data/autopilot-paused.json` if Postiz reports it disabled or refuses a post. It stays paused until that entry is deleted. Slow-downs (429) and server errors are retried on the next run.
   - Every post, error and pause is logged to `data/autopilot-log.jsonl`.

TikTok posts go out by direct post, which needs the TikTok account connected in Postiz with posting rights. Postiz's documented rate limit is 30 to 100 requests an hour, and one run uses at most 1 + 2 per channel.
