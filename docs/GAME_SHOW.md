# Live game show plan

Written 12 December 2026. Branch: `game-show`. Nothing here is built yet.

## Branches

| Branch | What it is |
|---|---|
| `main` | What is live on multiversecable.com. Hostinger deploys it. Untouched by this work. |
| `classic` | A frozen copy of `main` at 7e3b883 (the 24/7 channel with bidding). Kept so the current product can always be restored. |
| `game-show` | This plan and the work that follows it. Merges to `main` only after Ismail has played it and says so. |

## Why change

Week one brought 204 users, falling to about 20 a day (docs/BUSINESS.md). People watch a 24/7 channel once. Solo daily "Real or AI?" games already exist (TimeBinder, playrealorai.com, Shamshot, PromptChief, an Android app). What none of them can do is what our code already does: everyone sees the same clip at the same moment.

So the channel becomes a show with a start time. A start time gives people a reason to come back, and a crowd gives them something a solo puzzle can't: seeing how everyone else called it.

## How a show plays

1. **One show a night to start**, 8 pm Mountain, about 12 minutes. The site shows a countdown all day.
2. **12 rounds.** A 10-second clip plays (our clips are already 10 s). Players tap Real or AI before the clip ends.
3. **The room's split appears**, then the answer: "64% said AI. It was real: a 1954 newsreel."
4. **A wrong call knocks you out.** You keep watching and calling, just off the leaderboard. Rounds get harder: the last rounds use clips that fooled the most people in past shows.
5. **Last ones standing win the night.** The prize is a name on the board and a winner's card to share. No cash prizes: contest law differs by province and state, and HQ Trivia's prize costs helped sink it.
6. **Between shows the channel keeps running as practice**, as it does today, with the countdown on top.

No account is needed to play. A nickname is enough. An account keeps your stats and streak of shows played.

## What changes in the code

The current game runs entirely in the browser. Each clip arrives with its `source` (archive or generated), so the answer is in the page before anyone guesses (public/index.html, `gameTruth`). That is fine for a solo game and fatal for a competition. Votes and scores live in localStorage, so there is no crowd to show.

| Piece | Today | Game show |
|---|---|---|
| The answer | Sent with the clip | Held on the server, sent only at the reveal |
| Votes | Browser only | Posted to the server, one per player per round, rejected after the window closes |
| Crowd split | None | Server tallies and sends it at the reveal |
| Clip files | The file name gives the answer (`archive-…` for real, `clip-…` for AI). Checked on 8 samples: real clips are 30 s with sound, often 960×720 or 29.97 fps, encoded by an older ffmpeg; AI clips are mostly 6 s, often silent, 1280×720 or smaller | Every show clip renamed to a random id, cut to the same length, re-encoded through one ffmpeg setting with the same size, frame rate and audio track, metadata stripped |
| Live updates | Players poll `/api/now` | Same polling, about once a second during a show. Server-sent events only if polling can't keep up |
| Schedule | Endless playout | A show is a fixed list of rounds picked ahead of time; playout hands over to it at show time |

**Legal rule kept:** every AI clip is labelled before it finishes. Voting closes about 2 seconds before the clip ends, and the reveal lands on screen while the clip is still playing, as it does now.

## The thin-crowd problem

With about 20 visitors a day, the first shows will have a handful of players. A split of "2 of 3 said AI" feels empty. Two fixes:

- Show the room's split **next to the all-time split** for that clip ("tonight 2 of 3 said AI; all-time 71% of 400 players"). Practice-mode votes build up the all-time numbers.
- Run the show even with one player. Never cancel. An empty show is still content.

## How the show markets itself

Each show produces posts without anyone writing them:

- **The clip that fooled the room**, as a vertical video with the split and the reveal. Posted the same night.
- **The winner's card**, shareable by the winner.
- **A results grid** for every player ("9/12, out on round 10"), for sharing like a Wordle grid.

Posting can start by hand. Automating it comes after the format proves people come back.

## Build order

Each step ends in something Ismail can play. We don't start the next step until he has.

1. **Fair rounds.** Answer held on the server, votes posted, crowd split and all-time split at the reveal, clip files made indistinguishable. Works in today's 24/7 mode, which makes it worth having even if the show never ships.
2. **The show.** Schedule, countdown, 12-round show, elimination, harder clips late, nickname entry.
3. **The board.** Nightly winners, all-time stats, results grid to share.
4. **The posts.** Auto-made "fooled the room" clip and winner card after each show.

Bidding and credit sales stay off on this branch (they are already paused on `main`). Live Shopping is left as is and not shown during a show.

## How we know it works

The number that matters is **how many players come back for another show within 7 days**. Target: 1 in 5. Below that after three weeks of nightly shows, the format isn't working and we stop, whatever the visitor count says.

Also watched: players per show, share-grid clicks, and posts' view counts.

## Making clips hard to call

Checked 14 December 2026 on the current library. If the AI clips are easy to spot, there is no game.

**The library as it stands.** Of 223 AI clips in the non-shopping genres, about 20 could pass as real at a glance: empty rooms, nature, a car in the rain, a few retro TV faces. The rest show clay puppets, dragons, monster trucks or garbled on-screen text, because every channel genre asks for absurd comedy.

**What gives AI clips away, beyond the subject.** We put 22 of the best AI clips and 22 real ones through the same finish and looked at them shuffled. The finish evens out the look, but these still gave AI clips away:
- staging: faces centred in the frame, model-looking people, shallow depth of field and studio lighting;
- missing eras: the real side has things no AI clip copied, such as 1940s black and white, council meetings on a fixed camera and 1980s computer shows.

**What we do about it:**

1. **Archival prompts** (`lib/archival.js`). Eight looks, each copying one source our real clips come from: 1940s educational film, 1960s home movie, 1970s industrial film, 1980s computer show, 1980s local TV, a public meeting, 1960s nature film, and 1990s camcorder. The subjects are dull on purpose. The direction asks for plain faces, off-centre framing, deep focus and flat light, and nothing funny or impossible.
2. **One finish for every clip** (`lib/normalize.js`). Real and AI clips are all treated the same way:
   - black bars cropped off and the picture cut to 4:3;
   - softened to standard definition, given an 18 fps judder, faded colour, grain and a vignette;
   - exactly 6 seconds and 960×720 at 24 fps, with the same projector hiss replacing the sound;
   - metadata stripped and a random file name.

   On the 44-clip test, every file came out with identical stream settings.
3. **Keep what fools people.** Practice-mode votes (PR #14) show which AI clips nearly everyone gets right. Those are dropped from shows and posts, and the ones that fool the room move to the late rounds.
4. **No fake history.** Archival prompts never show real events, places, landmarks, famous people, news or politics. Every AI clip is revealed in the game and labelled as AI wherever it is posted.

`node scripts/game-clips.js both 20 --budget 2` makes a test set, off air, without touching the database. It writes 20 real and 20 new AI clips under random names, an answer key, and `blind.html` to play them blind. A score near 50% means the clips are hard to tell apart.

**Blocked:** the fal key in `.env` is rejected by fal (401 on every endpoint), and the Bedrock login for the Multiverse AWS account has expired. New AI clips need a working fal key, or an `aws sso login` on this server.

## Cheating

At HQ Trivia, players searched the web for answers. Here the equivalent is an AI-detector tool. Holding the answer on the server and re-encoding the files closes the easy routes. A 10-second window with no pause leaves little time to run a detector. Winners of a night can be spot-checked for answer timing that looks automated.

## What we found out first

Checked 12 December 2026. Reddit itself blocks our tools, so the Reddit numbers below come from trackers and research papers, not threads we read.

- **No one runs a live, crowd-sized Real or AI show.** The nearest are WhichOneIsReal's 1-on-1 mode, a self-hosted party game on GitHub (TeenBiscuits/RealOrAI), a Ludum Dare entry and Discord quiz bots. Solo daily games are common.
- **People already do this for free.** r/isthisAI has about 400k members and r/RealOrAI about 200k, both growing. A 2026 University of Washington study counted about 29k posts a week on r/isthisAI.
- **Formats like this have drawn crowds.** AI21's "Human or Not?" (2023) had more than 1.5M players, who were right 68% of the time. Reality Check got 12,000 players in its first week from a Midjourney subreddit post. Accuracy around 60–70% means the task stays hard enough to be fun.
- **HQ Trivia's lessons.** It peaked at about 2.3M players at once, then died: prizes cost more than sponsors paid, bots shrank winners' shares, and the company had internal turmoil. People came for the shared moment, not the money. Swagbucks Live still runs a nightly show, paying in points rather than cash.
- **Later markets, not now:** a party mode for Twitch streamers and Discord, and a live classroom version for teachers. Nobody has a polished product for either.

Sources: whichoneisreal.com · github.com/TeenBiscuits/RealOrAI · arxiv.org/abs/2305.20010 · arxiv.org/html/2606.22689 · techcrunch.com/2020/02/14/hq-trivia-shuts-down · help.swagbucks.com (Swagbucks Daily Trivia)
