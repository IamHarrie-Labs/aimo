import React from "react";
import { Composition, continueRender, delayRender, staticFile } from "remotion";
import { Main } from "./Main";
import { TOTAL, FPS } from "./timeline";
import { Main2 } from "./Main2";
import { CTOTAL } from "./timeline2";
import { Bridge, BRIDGE_DUR } from "./Bridge";

if (typeof document !== "undefined") {
  const handle = delayRender("Loading fonts");
  Promise.all([
    new FontFace("Inter", `url(${staticFile("fonts/inter.woff2")}) format("woff2")`, { weight: "100 900", style: "normal" }).load(),
    new FontFace("Instrument Serif", `url(${staticFile("fonts/instrument-serif-italic.woff2")}) format("woff2")`, { weight: "400", style: "italic" }).load(),
  ])
    .then((faces) => {
      faces.forEach((f) => document.fonts.add(f));
      continueRender(handle);
    })
    .catch((e) => {
      console.error(e);
      continueRender(handle);
    });
}

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="AimoDemo" component={Main} durationInFrames={TOTAL} fps={FPS} width={1920} height={1080} />
    <Composition id="AimoCommerce" component={Main2} durationInFrames={CTOTAL} fps={FPS} width={1920} height={1080} />
    <Composition id="AimoBridge" component={Bridge} durationInFrames={BRIDGE_DUR} fps={FPS} width={1920} height={1080} />
    <Composition id="AimoDemoVertical" component={Main} durationInFrames={TOTAL} fps={FPS} width={1080} height={1920} />
  </>
);
