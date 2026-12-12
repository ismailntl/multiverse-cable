import { Audio, Video } from "@remotion/media";
import { loadFont as loadAnton } from "@remotion/google-fonts/Anton";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import {
  AbsoluteFill,
  CalculateMetadataFunction,
  Easing,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { z } from "zod";

// One "Real or AI?" short. Every value comes from the pipeline as props
// (clip, answer, crowd figure), so the layers are generated from data and are
// not meant to be hand-edited in Studio.

const { fontFamily: display } = loadAnton("normal", { weights: ["400"], subsets: ["latin"] });
const { fontFamily: body } = loadInter("normal", { weights: ["500", "800"], subsets: ["latin"] });

export const realOrAiSchema = z.object({
  clipSrc: z.string().describe("Clip URL, or a path under public/"),
  truth: z.enum(["real", "ai"]),
  revealDetail: z.string().describe("One line shown under the answer"),
  // Share of players who called it wrong, 0-100. Null hides the line.
  crowdWrongPct: z.number().min(0).max(100).nullable(),
  trimBeforeSec: z.number().min(0),
  playSec: z.number().min(4).max(12),
  showTime: z.string(),
  site: z.string(),
});

export type RealOrAiProps = z.infer<typeof realOrAiSchema>;

const COUNTDOWN_SEC = 3;
const REVEAL_SEC = 3.5;
const END_SEC = 2;

export const calculateRealOrAiMetadata: CalculateMetadataFunction<RealOrAiProps> = ({ props }) => ({
  durationInFrames: Math.round((props.playSec + REVEAL_SEC + END_SEC) * 30),
});

const INK = "#f5f5f0";
const BG = "#0b0b0f";
const REAL = "#22c55e";
const AI = "#ff3b5c";

const src = (s: string) => (/^https?:\/\//.test(s) ? s : staticFile(s));

export const RealOrAI: React.FC<RealOrAiProps> = (p) => {
  const { fps } = useVideoConfig();
  const play = Math.round(p.playSec * fps);
  const reveal = Math.round(REVEAL_SEC * fps);
  const end = Math.round(END_SEC * fps);
  const clip = src(p.clipSrc);

  return (
    <AbsoluteFill style={{ backgroundColor: BG }}>
      {/* Blurred copy fills the vertical frame behind the clip */}
      <Video
        src={clip}
        muted
        loop
        trimBefore={Math.round(p.trimBeforeSec * fps)}
        objectFit="cover"
        style={{ width: "100%", height: "100%", filter: "blur(40px) brightness(0.35)", transform: "scale(1.2)" }}
      />
      <ClipBox clip={clip} trimBefore={Math.round(p.trimBeforeSec * fps)} />
      <Sequence durationInFrames={play} name="Hook">
        <Hook />
      </Sequence>
      <Sequence from={play - COUNTDOWN_SEC * fps} durationInFrames={COUNTDOWN_SEC * fps} name="Countdown">
        <Countdown />
      </Sequence>
      <Sequence from={play} durationInFrames={reveal} name="Reveal">
        <Reveal truth={p.truth} detail={p.revealDetail} wrongPct={p.crowdWrongPct} />
      </Sequence>
      <Sequence from={play + reveal} durationInFrames={end} name="End card">
        <EndCard showTime={p.showTime} site={p.site} />
      </Sequence>
    </AbsoluteFill>
  );
};

// Full-width 4:3 window. Every clip is cropped to the same shape so the frame
// itself never hints at real (often 4:3) versus AI (often 16:9).
// Vertical layout keeps everything clear of TikTok/Reels chrome: the top
// ~200px (tabs) and the bottom ~420px (caption, buttons).
const CLIP_TOP = 470;
const CLIP_H = 810;

const ClipBox: React.FC<{ clip: string; trimBefore: number }> = ({ clip, trimBefore }) => (
  <div
    style={{
      position: "absolute",
      top: CLIP_TOP,
      left: 0,
      width: 1080,
      height: CLIP_H,
      overflow: "hidden",
      backgroundColor: "#000",
      boxShadow: "0 30px 80px rgba(0,0,0,0.6)",
    }}
  >
    <Video src={clip} muted loop trimBefore={trimBefore} objectFit="cover" style={{ width: "100%", height: "100%" }} />
  </div>
);

const Hook: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame, fps, config: { damping: 14, stiffness: 180 } });
  return (
    <AbsoluteFill style={{ alignItems: "center" }}>
      <Audio src={staticFile("sfx/whoosh.wav")} volume={0.6} />
      <div
        style={{
          marginTop: 215,
          fontFamily: display,
          fontSize: 170,
          lineHeight: 1,
          color: INK,
          letterSpacing: 2,
          transform: `scale(${0.7 + 0.3 * pop})`,
          textShadow: "0 8px 30px rgba(0,0,0,0.7)",
        }}
      >
        <span style={{ color: REAL }}>REAL</span> OR <span style={{ color: AI }}>AI?</span>
      </div>
      <div
        style={{
          marginTop: 24,
          fontFamily: body,
          fontWeight: 800,
          fontSize: 52,
          color: INK,
          opacity: interpolate(frame, [0.4 * fps, 0.9 * fps], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
        }}
      >
        Call it in the comments
      </div>
    </AbsoluteFill>
  );
};

const Countdown: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const n = COUNTDOWN_SEC - Math.floor(frame / fps);
  const local = frame % fps;
  const pulse = interpolate(local, [0, 0.25 * fps, fps], [1.35, 1, 0.92], {
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  return (
    <AbsoluteFill style={{ alignItems: "center" }}>
      {[0, 1, 2].map((i) => (
        <Sequence key={i} from={i * fps} durationInFrames={fps} layout="none">
          <Audio src={staticFile("sfx/mouse-click.wav")} volume={0.9} />
        </Sequence>
      ))}
      <div
        style={{
          // straddles the bottom edge of the clip, above the caption zone
          marginTop: CLIP_TOP + CLIP_H - 130,
          width: 260,
          height: 260,
          borderRadius: 130,
          backgroundColor: "rgba(0,0,0,0.65)",
          border: `8px solid ${INK}`,
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          fontFamily: display,
          fontSize: 190,
          color: INK,
          transform: `scale(${pulse})`,
        }}
      >
        {n}
      </div>
    </AbsoluteFill>
  );
};

const Reveal: React.FC<{ truth: "real" | "ai"; detail: string; wrongPct: number | null }> = ({ truth, detail, wrongPct }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const stamp = spring({ frame, fps, config: { damping: 9, stiffness: 220 } });
  const fadeIn = (start: number) =>
    interpolate(frame, [start * fps, (start + 0.3) * fps], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const color = truth === "real" ? REAL : AI;
  return (
    <AbsoluteFill style={{ backgroundColor: "rgba(5,5,8,0.72)", justifyContent: "center", alignItems: "center" }}>
      <Audio src={staticFile("sfx/ding.wav")} />
      <div
        style={{
          fontFamily: display,
          fontSize: truth === "real" ? 300 : 360,
          lineHeight: 1,
          color,
          border: `14px solid ${color}`,
          borderRadius: 30,
          padding: "10px 60px 20px",
          transform: `rotate(-6deg) scale(${2 - stamp})`,
          opacity: Math.min(1, stamp * 1.5),
        }}
      >
        {truth === "real" ? "REAL" : "AI"}
      </div>
      <div
        style={{
          marginTop: 80,
          maxWidth: 900,
          textAlign: "center",
          fontFamily: body,
          fontWeight: 800,
          fontSize: 58,
          color: INK,
          opacity: fadeIn(0.5),
        }}
      >
        {detail}
      </div>
      {wrongPct !== null ? (
        <div
          style={{
            marginTop: 40,
            fontFamily: body,
            fontWeight: 500,
            fontSize: 50,
            color: INK,
            opacity: fadeIn(1.1),
          }}
        >
          {Math.round(wrongPct)}% of players got it wrong
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

const EndCard: React.FC<{ showTime: string; site: string }> = ({ showTime, site }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const rise = interpolate(frame, [0, 0.4 * fps], [40, 0], { extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
  return (
    <AbsoluteFill style={{ backgroundColor: BG, justifyContent: "center", alignItems: "center", transform: `translateY(${rise}px)` }}>
      <div style={{ fontFamily: display, fontSize: 120, color: INK, textAlign: "center", lineHeight: 1.05 }}>
        CAN YOU BEAT
        <br />
        THE ROOM?
      </div>
      <div style={{ marginTop: 50, fontFamily: body, fontWeight: 800, fontSize: 56, color: INK }}>Live game show · {showTime}</div>
      <div style={{ marginTop: 24, fontFamily: body, fontWeight: 500, fontSize: 50, color: REAL }}>{site}</div>
    </AbsoluteFill>
  );
};
