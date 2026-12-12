# Real or AI shorts

Remotion template for the marketing autopilot (../docs/AUTOPILOT.md). One composition, `RealOrAI`: a 1080×1920 short with the hook, the clip, a 3-second countdown, the reveal with the crowd figure, and an end card. Every value comes in as props.

```
npm i
npx remotion skills add      # Remotion's agent skills, pinned in skills-lock.json
npx remotion render RealOrAI out/clip.mp4 --props='{"clipSrc":"https://…/clip.mp4","truth":"ai","revealDetail":"Made by an AI video model","crowdWrongPct":38,"trimBeforeSec":0,"playSec":6,"showTime":"nightly 8pm MT","site":"multiversecable.com"}'
```

A render takes about 2 minutes on this server.

Licence: Remotion is free for individuals and companies of up to 3 people, and for evaluation. Settle which applies before posting commercially.

Clip sound is muted on purpose: real clips have narration and many AI clips are silent, which would give the answer away. Sound effects in public/sfx come from remotion.media.
