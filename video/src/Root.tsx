import { Composition } from "remotion";
import { RealOrAI, calculateRealOrAiMetadata, realOrAiSchema } from "./RealOrAI";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="RealOrAI"
        component={RealOrAI}
        durationInFrames={420}
        fps={30}
        width={1080}
        height={1920}
        schema={realOrAiSchema}
        calculateMetadata={calculateRealOrAiMetadata}
        defaultProps={{
          clipSrc: "samples/real-violent-earth.mp4",
          truth: "real" as const,
          revealDetail: "Archival documentary footage",
          crowdWrongPct: 64,
          trimBeforeSec: 4,
          playSec: 8,
          showTime: "nightly 8pm MT",
          site: "multiversecable.com",
        }}
      />
    </>
  );
};
