import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile, interpolate } from "remotion";
import { Grain, Vignette } from "./kit";
import type { Cue } from "./scenes1";
import { C1, C2, C3, C4, C5, C6, C7, C8, C9, c1Cues, c2Cues, c3Cues, c4Cues, c5Cues, c6Cues, c7Cues, c8Cues, c9Cues } from "./scenes4";
import { CSCENES, CSPEECH, CTOTAL, VO_OFFSET } from "./timeline2";

const COMPS: Record<string, React.FC<{ dur: number }>> = { c1: C1, c2: C2, c3: C3, c4: C4, c5: C5, c6: C6, c7: C7, c8: C8, c9: C9 };
const CUES: Record<string, Cue[]> = { c1: c1Cues, c2: c2Cues, c3: c3Cues, c4: c4Cues, c5: c5Cues, c6: c6Cues, c7: c7Cues, c8: c8Cues, c9: c9Cues };

// Same mix as the first film: music well under the voice, lifting in gaps.
const UNDER = 0.11;
const GAP = 0.38;
function musicVolume(f: number) {
  let duck = 0;
  for (const [a, b] of CSPEECH) {
    const d = interpolate(f, [a - 8, a, b, b + 14], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    duck = Math.max(duck, d);
  }
  const fadeIn = interpolate(f, [0, 20], [0, 1], { extrapolateRight: "clamp" });
  const fadeOut = interpolate(f, [CTOTAL - 45, CTOTAL], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (GAP - (GAP - UNDER) * duck) * fadeIn * fadeOut;
}

export const Main2: React.FC = () => (
  <AbsoluteFill style={{ background: "#050505" }}>
    {CSCENES.map((s) => {
      const Comp = COMPS[s.id];
      return (
        <Sequence key={s.id} from={s.start} durationInFrames={s.dur} premountFor={30} name={s.id}>
          <Comp dur={s.dur} />
        </Sequence>
      );
    })}
    <Vignette />
    <Grain />
    <Audio src={staticFile("audio2/music.wav")} volume={musicVolume} />
    {CSCENES.map((s) => (
      <Sequence key={`vo-${s.id}`} from={s.start + VO_OFFSET} name={`vo-${s.id}`} layout="none">
        <Audio src={staticFile(`vo2/${s.id}.mp3`)} volume={1} />
      </Sequence>
    ))}
    {CSCENES.flatMap((s) =>
      CUES[s.id].map(([f, name, vol], i) => (
        <Sequence key={`${s.id}-${i}`} from={Math.max(0, s.start + f)} durationInFrames={90} name={`sfx-${name}`} layout="none">
          <Audio src={staticFile(`audio2/sfx/${name}.wav`)} volume={vol} />
        </Sequence>
      )),
    )}
  </AbsoluteFill>
);
