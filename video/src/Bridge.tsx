// Bridge between the first demo and the commerce film in the combined cut.
import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile, interpolate } from "remotion";
import timings from "../public/vo3/timings.json";
import { Grain, Vignette, Shell, Center, Stagger, WordSwap, LineageMark, useLayout } from "./kit";

const W = (timings as unknown as Record<string, { words: { w: string; s: number; d: number }[] }>).b1.words;
const OFF = 12;
const f = (i: number) => OFF + Math.round(W[i].s * 30);
const last = W[W.length - 1];
export const BRIDGE_DUR = OFF + Math.ceil((last.s + last.d) * 30) + 30;

const Scene: React.FC = () => {
  const { k } = useLayout();
  const size = 96 * k;
  return (
    <Shell dur={BRIDGE_DUR} enter="fade" exit="whip">
      <Center>
        <LineageMark size={110} at={0} pulseAt={f(3)} />
        <div style={{ marginTop: 40 }}>
          <Stagger words={["One", "more", { t: "thing.", serif: true }]} at={[f(0), f(1), f(2)]} size={size} />
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: size * 0.26, marginTop: 24 }}>
          <Stagger words={["AIMO", "checks", "what", "your", "agent"]} at={[f(3), f(4), f(5), f(6), f(7)]} size={size} weight={800} />
          <WordSwap words={[{ t: "remembers.", serif: true }, { t: "pays for.", serif: true }]} at={[f(8), f(15)]} size={size} strike />
        </div>
      </Center>
    </Shell>
  );
};

export const Bridge: React.FC = () => (
  <AbsoluteFill style={{ background: "#050505" }}>
    <Scene />
    <Vignette />
    <Grain />
    <Audio src={staticFile("audio2/music.wav")}
      volume={(fr) => 0.12 * interpolate(fr, [0, 15, BRIDGE_DUR - 20, BRIDGE_DUR], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })} />
    <Sequence from={OFF} layout="none"><Audio src={staticFile("vo3/b1.mp3")} /></Sequence>
    <Sequence from={f(15)} durationInFrames={60} layout="none"><Audio src={staticFile("audio2/sfx/tick.wav")} volume={0.4} /></Sequence>
    <Sequence from={BRIDGE_DUR - 12} durationInFrames={30} layout="none"><Audio src={staticFile("audio2/sfx/whoosh.wav")} volume={0.4} /></Sequence>
  </AbsoluteFill>
);
