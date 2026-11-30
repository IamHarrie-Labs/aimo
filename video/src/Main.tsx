import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile, interpolate } from "remotion";
import { Grain, Vignette } from "./kit";
import { S1, S2, S3, S4, s1Cues, s2Cues, s3Cues, s4Cues, type Cue } from "./scenes1";
import { S5, S6, S7, S8, s5Cues, s6Cues, s7Cues, s8Cues } from "./scenes2";
import { R1, R2, R3, R4, R5, r1Cues, r2Cues, r3Cues, r4Cues, r5Cues } from "./scenes3";
import { SCENES, SPEECH, TOTAL, VO_OFFSET } from "./timeline";

const COMPS: Record<string, React.FC<{ dur: number }>> = { s1: S1, s2: S2, s3: S3, s4: S4, s5: S5, s6: S6, s7: S7, r1: R1, r2: R2, r3: R3, r4: R4, r5: R5, s8: S8 };
const CUES: Record<string, Cue[]> = { s1: s1Cues, s2: s2Cues, s3: s3Cues, s4: s4Cues, s5: s5Cues, s6: s6Cues, s7: s7Cues, r1: r1Cues, r2: r2Cues, r3: r3Cues, r4: r4Cues, r5: r5Cues, s8: s8Cues };

// Music sits well under the voice (about -19 dB) and lifts in the gaps (about -8 dB).
const UNDER = 0.11;
const GAP = 0.38;
function musicVolume(f: number) {
  let duck = 0;
  for (const [a, b] of SPEECH) {
    const d = interpolate(f, [a - 8, a, b, b + 14], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    duck = Math.max(duck, d);
  }
  const fadeIn = interpolate(f, [0, 20], [0, 1], { extrapolateRight: "clamp" });
  const fadeOut = interpolate(f, [TOTAL - 45, TOTAL], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (GAP - (GAP - UNDER) * duck) * fadeIn * fadeOut;
}

export const Main: React.FC = () => {
  return (
    <AbsoluteFill style={{ background: "#050505" }}>
      {SCENES.map((s) => {
        const Comp = COMPS[s.id];
        return (
          <Sequence key={s.id} from={s.start} durationInFrames={s.dur} premountFor={30} name={s.id}>
            <Comp dur={s.dur} />
          </Sequence>
        );
      })}
      <Vignette />
      <Grain />
      {/* audio */}
      <Audio src={staticFile("audio/music.wav")} volume={musicVolume} />
      {SCENES.map((s) => (
        <Sequence key={`vo-${s.id}`} from={s.start + VO_OFFSET} name={`vo-${s.id}`} layout="none">
          <Audio src={staticFile(`vo/${s.id}.mp3`)} volume={1} />
        </Sequence>
      ))}
      {SCENES.flatMap((s) =>
        CUES[s.id].map(([f, name, vol], i) => (
          <Sequence key={`${s.id}-${i}`} from={Math.max(0, s.start + f)} durationInFrames={90} name={`sfx-${name}`} layout="none">
            <Audio src={staticFile(`audio/sfx/${name}.wav`)} volume={vol} />
          </Sequence>
        )),
      )}
    </AbsoluteFill>
  );
};
