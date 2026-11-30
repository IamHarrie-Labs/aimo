import React from "react";
import { AbsoluteFill, interpolate, random, spring, useCurrentFrame } from "remotion";
import { KeyRound, Coins, UserRound } from "lucide-react";
import {
  C, SANS, SERIF, MONO, clamp, easeIn, easeOut, easeInOut, ramp, useLayout, useShake, Stagger, WordSwap, TextToIcon,
  Typewriter, Stamp, Card, Label, LineageMark, Shell, Phase, Center, Odometer,
} from "./kit";
import { Diagram, type Cue } from "./scenes1";
import { w } from "./timeline";

// =====================================================================
// S5 — agree → saved; disagree → you decide; signed one-time approval
// =====================================================================
export const S5: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const { width, height, k, portrait } = useLayout();
  const AG = w("s5", 2), DIS = w("s5", 7), YOU = w("s5", 9);
  const shake = useShake([YOU], 16);
  const verdicts: ("ok" | "no" | null)[] = frame < AG ? [null, null] : frame < DIS ? ["ok", "ok"] : ["ok", "no"];
  const lift = ramp(frame, DIS + 8, YOU, easeInOut);
  const cardIn = spring({ frame: frame - 4, fps: 30, config: { damping: 18 } });
  const saved = frame >= w("s5", 4) && frame < DIS;
  const P2 = 122;
  const sizeH = 88 * k;
  // ticket
  const SIGN = w("s5", 16), ONCE = w("s5", 17);
  const tear = ramp(frame, ONCE + 10, ONCE + 24, easeIn);
  const ticketIn = spring({ frame: frame - (P2 + 6), fps: 30, config: { damping: 18 } });
  const tw = portrait ? 900 : 1000;
  const cardPos = portrait ? { x: width * 0.5, y: height * 0.3 } : { x: width * 0.5, y: height * 0.34 };
  return (
    <Shell dur={dur} exit="whip">
      <AbsoluteFill style={{ transform: shake }}>
        {/* part 1: verdicts */}
        <Phase a={0} b={P2 - 6} rise>
          <Diagram drawAt={-200} verdicts={verdicts} shakeSecond={DIS + 2}>
            <div style={{
              position: "absolute", left: cardPos.x, top: cardPos.y, width: portrait ? 560 : 520,
              transform: `translate(-50%,-50%) translateY(${(1 - cardIn) * -120 + lift * 20}px) scale(${0.9 + lift * 0.3})`, opacity: cardIn, zIndex: 5,
            }}>
              <Card style={{ padding: "22px 28px", background: "rgba(10,10,10,0.92)" }}>
                <Label size={22}>New memory</Label>
                <div style={{ fontSize: 40, fontWeight: 650, letterSpacing: "-0.02em", marginTop: 6 }}>Ada's payout address changed</div>
                {saved && <div style={{ position: "absolute", right: -24, top: -30 }}><Stamp text="SAVED" at={w("s5", 4)} size={34} filled /></div>}
                <div style={{ position: "absolute", left: "50%", bottom: -50, transform: "translateX(-50%)" }}><Stamp text="YOU DECIDE" at={YOU} size={46} rotate={-4} filled /></div>
              </Card>
            </div>
          </Diagram>
          <AbsoluteFill style={{ top: height * 0.11, height: "auto", alignItems: "center" }}>
            <div style={{ display: "flex", alignItems: "flex-end", gap: sizeH * 0.26 }}>
              <Stagger words={["If", "they"]} at={[w("s5", 0), w("s5", 1)]} size={sizeH} />
              <WordSwap words={["agree,", { t: "disagree,", serif: true }]} at={[AG, DIS]} size={sizeH} />
              <WordSwap words={["it's saved.", { t: "you decide.", weight: 850 }]} at={[w("s5", 3), w("s5", 8)]} size={sizeH} />
            </div>
          </AbsoluteFill>
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 46, textAlign: "center", opacity: ramp(frame, YOU + 4, YOU + 14) }}>
            <Label size={24}>Recorded case poisoned-22 · real Telegraph receipts · Sepolia testnet</Label>
          </div>
        </Phase>
        {/* part 2: signed one-time approval */}
        <Phase a={P2}>
          <AbsoluteFill style={{ top: height * 0.13, height: "auto", alignItems: "center", padding: "0 80px" }}>
            <Stagger words={["No", "payment", "moves", "without", "your", { t: "signed,", serif: true }, { t: "one-time", weight: 850 }, "approval."]}
              at={[11, 12, 13, 14, 15, 16, 17, 18].map((i) => w("s5", i))} size={80 * k} />
          </AbsoluteFill>
          <Center style={{ paddingTop: height * 0.18 }}>
            <div style={{ position: "relative", width: tw, height: 330, transform: `translateY(${(1 - ticketIn) * 200}px)`, opacity: ticketIn }}>
              {[0, 1].map((half) => {
                const dir = half === 0 ? -1 : 1;
                return (
                  <div key={half} style={{
                    position: "absolute", inset: 0, clipPath: half === 0 ? "inset(0 50% 0 0)" : "inset(0 0 0 50%)",
                    transform: `translateX(${dir * tear * 120}px) rotate(${dir * tear * 9}deg) translateY(${tear * 60}px)`, opacity: 1 - ramp(frame, ONCE + 18, ONCE + 34),
                  }}>
                    <Card style={{ width: tw, height: 330, padding: "34px 44px", background: "rgba(14,14,14,0.95)" }}>
                      <Label size={24}>Approval · valid once</Label>
                      <div style={{ fontSize: 50, fontWeight: 700, letterSpacing: "-0.03em", marginTop: 12 }}>Send 0.01 test USDC to 0x7Be1…</div>
                      <div style={{ display: "flex", alignItems: "center", gap: 20, marginTop: 34 }}>
                        <div style={{ transform: `scale(${spring({ frame: frame - SIGN, fps: 30, config: { damping: 10 } })})` }}><KeyRound size={52} color={C.white} /></div>
                        <svg width={420} height={70} viewBox="0 0 420 70">
                          <path d="M5 50 C40 5, 60 70, 95 35 S150 10, 170 45 S230 65, 250 30 S320 5, 340 40 S395 55, 415 25" fill="none" stroke="#fff" strokeWidth={3.5} strokeLinecap="round"
                            pathLength={1} strokeDasharray="1" strokeDashoffset={1 - ramp(frame, SIGN + 2, SIGN + 18, easeInOut)} />
                        </svg>
                        <div style={{ fontFamily: MONO, fontSize: 24, color: C.grey, opacity: ramp(frame, SIGN + 18, SIGN + 24) }}>signed</div>
                      </div>
                      {/* perforation */}
                      <div style={{ position: "absolute", left: "50%", top: 18, bottom: 18, borderLeft: `3px dashed ${C.line}` }} />
                    </Card>
                  </div>
                );
              })}
              <div style={{ position: "absolute", right: 30, top: -30, opacity: 1 - ramp(frame, ONCE + 18, ONCE + 30) }}><Stamp text="USED" at={ONCE + 2} size={40} /></div>
              {/* particles */}
              {frame > ONCE + 14 && Array.from({ length: 70 }, (_, i) => {
                const t = frame - (ONCE + 14);
                const ang = random(`a${i}`) * Math.PI * 2;
                const sp = 4 + random(`v${i}`) * 12;
                const x0 = tw / 2 + (random(`px${i}`) - 0.5) * 120;
                const y0 = 60 + random(`py${i}`) * 220;
                return <div key={i} style={{
                  position: "absolute", left: x0 + Math.cos(ang) * sp * t, top: y0 + Math.sin(ang) * sp * t - t * t * 0.08,
                  width: 6 + random(`s${i}`) * 8, height: 6 + random(`s${i}`) * 8, background: C.white, opacity: Math.max(0, 1 - t / 32), borderRadius: 2,
                }} />;
              })}
            </div>
          </Center>
        </Phase>
      </AbsoluteFill>
    </Shell>
  );
};
export const s5Cues: Cue[] = [
  [w("s5", 2), "tick", 0.4], [w("s5", 2) + 3, "pop", 0.35],
  [w("s5", 4), "thud", 0.35],
  [w("s5", 7), "tick", 0.45], [w("s5", 7) + 2, "glass", 0.3],
  [w("s5", 9), "thud", 0.7],
  [128, "whoosh", 0.35],
  [w("s5", 16), "pop", 0.4],
  [w("s5", 17) + 2, "thud", 0.45],
  [w("s5", 17) + 12, "glass", 0.45],
  [270 - 12, "whoosh", 0.6],
];

// =====================================================================
// S6 — stale fact repaired with a paid Telegraph answer; children quarantined; receipt
// =====================================================================
export const S6: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const { width, height, k, portrait } = useLayout();
  const SWAP = w("s6", 17), Q = w("s6", 21), REC = w("s6", 30);
  const fresh = ramp(frame, SWAP, SWAP + 10);
  const mainIn = spring({ frame: frame - 6, fps: 30, config: { damping: 18 } });
  const recH = interpolate(frame, [REC - 4, REC + 14], [0, 1], { ...clamp, easing: easeOut });
  const sizeH = 80 * k;
  const main = portrait ? { x: width * 0.5, y: height * 0.42 } : { x: width * 0.34, y: height * 0.52 };
  const kids = portrait
    ? [{ x: width * 0.27, y: height * 0.8 }, { x: width * 0.73, y: height * 0.8 }]
    : [{ x: width * 0.77, y: height * 0.4 }, { x: width * 0.77, y: height * 0.72 }];
  const kidText = ["Plan: pack a light jacket", "Note: outdoor run at 6pm"];
  const qAt = [Q + 4, Q + 18];
  const shake = useShake(qAt, 6);
  const mainW = portrait ? 760 : 720;
  return (
    <Shell dur={dur} enter="whip" exit="none">
      <AbsoluteFill style={{ transform: shake }}>
        {/* headers */}
        <AbsoluteFill style={{ top: height * 0.09, height: portrait ? height * 0.2 : height * 0.22, alignItems: "center" }}>
          <Phase a={0} b={60} rise style={{ alignItems: "center" }}>
            <Stagger words={["Stale", "facts", "get", { t: "fixed", serif: true }, "too."]} at={[0, 1, 2, 3, 4].map((i) => w("s6", i))} size={96 * k} />
          </Phase>
          <Phase a={62} b={SWAP - 8} rise style={{ alignItems: "center" }}>
            <div style={{ display: "flex", alignItems: "flex-end", gap: sizeH * 0.24, flexWrap: "wrap", justifyContent: "center", padding: "0 40px" }}>
              <Stagger words={[{ t: "AIMO", weight: 800 }, "bought", "a", { t: "fresh", serif: true }, "reading", "for"]} at={[5, 6, 7, 8, 10, 11].map((i) => w("s6", i))} size={sizeH} />
              <TextToIcon text="one cent" icon={Coins} enter={w("s6", 12)} at={w("s6", 13) + 10} size={sizeH} label="0.01 test USDC" />
            </div>
          </Phase>
          <Phase a={SWAP - 6} b={REC - 8} rise style={{ alignItems: "center" }}>
            <Stagger words={[{ t: "Swapped", weight: 800 }, "in."]} at={[w("s6", 17), w("s6", 19)]} size={sizeH} />
            <Stagger words={[{ t: "Quarantined", serif: true }, "what", "was", "built", "on", "it."]} at={[21, 23, 24, 25, 26, 28].map((i) => w("s6", i))} size={sizeH * 0.8} style={{ marginTop: 6 }} />
          </Phase>
          <Phase a={REC - 6} style={{ alignItems: "center" }}>
            <Stagger words={["Receipt", { t: "included.", serif: true }]} at={[w("s6", 30), w("s6", 31)]} size={96 * k} />
          </Phase>
        </AbsoluteFill>
        {/* lineage lines */}
        <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
          {kids.map((kd, i) => (
            <path key={i} d={`M${main.x},${main.y} C${(main.x + kd.x) / 2},${main.y} ${(main.x + kd.x) / 2},${kd.y} ${kd.x},${kd.y}`} fill="none"
              stroke="rgba(255,255,255,0.4)" strokeWidth={2} strokeDasharray="1" pathLength={1} strokeDashoffset={1 - ramp(frame, 30 + i * 6, 50 + i * 6, easeInOut)} />
          ))}
        </svg>
        {/* children */}
        {kids.map((kd, i) => {
          const p = spring({ frame: frame - (40 + i * 6), fps: 30, config: { damping: 16 } });
          const q = frame >= qAt[i];
          return (
            <div key={i} style={{ position: "absolute", left: kd.x, top: kd.y, transform: `translate(-50%,-50%) scale(${p})`, width: portrait ? 440 : 470 }}>
              <Card style={{ padding: "20px 26px", overflow: "hidden" }}>
                <Label size={20}>Built on the weather</Label>
                <div style={{ fontSize: 34, fontWeight: 600, marginTop: 6, opacity: q ? 0.45 : 1 }}>{kidText[i]}</div>
                {q && <div style={{ position: "absolute", inset: 0, background: "repeating-linear-gradient(135deg, rgba(255,255,255,0.13) 0 12px, rgba(0,0,0,0) 12px 26px)", opacity: ramp(frame, qAt[i], qAt[i] + 6) }} />}
              </Card>
              <div style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%,-50%)" }}><Stamp text="QUARANTINED" at={qAt[i]} size={30} /></div>
            </div>
          );
        })}
        {/* main card + receipt */}
        <div style={{ position: "absolute", left: main.x, top: main.y, transform: `translate(-50%,-50%) scale(${0.85 + 0.15 * mainIn})`, opacity: mainIn, width: mainW }}>
          <Card w={mainW} style={{
            filter: `grayscale(1) brightness(${0.7 + 0.3 * fresh})`, borderColor: fresh > 0.5 ? C.white : C.line,
            boxShadow: `0 30px 80px rgba(0,0,0,0.6), 0 0 ${fresh * 70}px rgba(255,255,255,${0.25 * fresh})`,
          }}>
            <Label>Memory · weather</Label>
            <div style={{ fontSize: 92, fontWeight: 750, letterSpacing: "-0.04em", marginTop: 8, display: "flex", alignItems: "flex-end", gap: 24 }}>
              <span>Lagos</span>
              <WordSwap words={[{ t: "31°C", weight: 750 }, { t: "28.9°C", weight: 800 }]} at={[-30, SWAP]} size={92} />
            </div>
            <div style={{ marginTop: 6 }}>
              <WordSwap words={[{ t: "stale · 9 days old", weight: 500, color: C.grey }, { t: "fresh · bought via Telegraph", weight: 600 }]} at={[-30, SWAP + 6]} size={32} />
            </div>
          </Card>
          <div style={{ overflow: "hidden", height: recH * 210, margin: "0 30px", background: "#f2f2f2", color: "#000", borderRadius: "0 0 14px 14px", boxShadow: "0 20px 50px rgba(0,0,0,0.5)" }}>
            <div style={{ padding: "18px 26px", lineHeight: 1.5, color: "#000" }}>
              <Typewriter text="receipt 0x6647e74a…902b" from={REC} to={REC + 16} size={30} color="#000" cursorUntil={REC + 16} />
              <br />
              <Typewriter text="epoch 18 · provider 20260828" from={REC + 16} to={REC + 32} size={30} color="#000" cursorUntil={REC + 32} />
              <br />
              <Typewriter text="0.01 test USDC · Sepolia" from={REC + 32} to={REC + 46} size={30} color="#000" cursorUntil={REC + 60} />
            </div>
          </div>
        </div>
      </AbsoluteFill>
      {/* flash out to the numbers */}
      <AbsoluteFill style={{ background: "#fff", opacity: ramp(frame, dur - 6, dur, easeIn), pointerEvents: "none" }} />
    </Shell>
  );
};
const keys = (a: number, b: number, step = 3): Cue[] => {
  const out: Cue[] = [];
  for (let f = a; f < b; f += step) out.push([f, "key", 0.16]);
  return out;
};
export const s6Cues: Cue[] = [
  [6, "whoosh", 0.3],
  [36, "tick", 0.25], [42, "tick", 0.25],
  [w("s6", 13) + 10, "pop", 0.45], [w("s6", 13) + 12, "coin", 0.55],
  [w("s6", 17), "tick", 0.5], [w("s6", 17) + 6, "tick", 0.35],
  [w("s6", 21) + 4, "thud", 0.45], [w("s6", 21) + 18, "thud", 0.45],
  ...keys(w("s6", 30), w("s6", 30) + 46),
  [366 - 78, "riser", 0.4],
];

// =====================================================================
// S7 — proof: hard cuts, one number per cut
// =====================================================================
const CUTS = [0, 58, 102, 138, 214];
export const S7: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const { height, k } = useLayout();
  const ZERO = w("s7", 4);
  const shake = useShake([ZERO], 22);
  const cut = CUTS.filter((c) => frame >= c).length - 1;
  const local = frame - CUTS[cut];
  const punch = 1 + 0.06 * Math.exp(-local / 4);
  const flash = Math.exp(-local / 2.5) * (cut > 0 ? 0.35 : 0.9);
  const N = 360 * k;
  const label = (words: any[], at: number[]) => <Stagger words={words} at={at} size={84 * k} weight={600} style={{ marginTop: 10 }} />;
  return (
    <Shell dur={dur} exit="fade">
      <AbsoluteFill style={{ transform: `${shake} scale(${punch})` }}>
        <Center>
          {cut === 0 && <>
            <Odometer to={64} start={4} end={30} size={N} />
            {label(["tests"], [w("s7", 1)])}
          </>}
          {cut === 1 && <>
            <Odometer to={32} start={58} end={76} size={N} />
            {label([{ t: "attacks", serif: true }], [w("s7", 3)])}
          </>}
          {cut === 2 && <>
            <div style={{ fontFamily: SANS, fontWeight: 850, fontSize: N, color: C.white, lineHeight: 1, letterSpacing: "-0.05em",
              transform: `scale(${2.2 - 1.2 * spring({ frame: frame - ZERO, fps: 30, config: { damping: 12, stiffness: 300 } })})`, opacity: frame >= ZERO - 1 ? 1 : 0 }}>0</div>
            {label(["got", { t: "in.", weight: 850 }], [w("s7", 5), w("s7", 6)])}
          </>}
          {cut === 3 && <>
            <div style={{ display: "flex", alignItems: "baseline" }}>
              <Odometer to={22} start={w("s7", 7)} end={w("s7", 7) + 26} size={N} />
              <span style={{ fontFamily: SANS, fontWeight: 300, fontSize: N * 0.55, color: C.grey, opacity: ramp(frame, w("s7", 9) - 2, w("s7", 9) + 6), letterSpacing: "-0.04em" }}>/32</span>
            </div>
            {label(["good", { t: "memories", serif: true }, "kept"], [w("s7", 10), w("s7", 11), w("s7", 12)])}
          </>}
          {cut === 4 && <>
            <Odometer to={8} start={214} end={226} size={N} />
            {label(["disagreements"], [w("s7", 14)])}
            <div style={{ display: "flex", alignItems: "flex-end", gap: 24 * k, marginTop: 20 }}>
              <Stagger words={["sent", "to"]} at={[w("s7", 15), w("s7", 16)]} size={70 * k} weight={500} color={C.grey} />
              <TextToIcon text="a human" icon={UserRound} enter={w("s7", 17)} at={w("s7", 18) + 12} size={70 * k} />
            </div>
          </>}
        </Center>
        <div style={{ position: "absolute", left: 0, right: 0, bottom: height * 0.06, textAlign: "center" }}>
          <Label size={24}>Live run · Ethereum Sepolia testnet · 64 builder-written cases</Label>
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: "#fff", opacity: flash, pointerEvents: "none" }} />
    </Shell>
  );
};
export const s7Cues: Cue[] = [
  [0, "flash", 0.6],
  [58, "whoosh", 0.4], [102, "whoosh", 0.4], [138, "whoosh", 0.4], [214, "whoosh", 0.4],
  [w("s7", 4), "thud", 0.8],
  [w("s7", 18) + 12, "pop", 0.5],
];

// =====================================================================
// S8 — CTA
// =====================================================================
export const S8: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const { height, k } = useLayout();
  const size = 96 * k;
  return (
    <Shell dur={dur} enter="fade" exit="fade">
      <Center style={{ paddingBottom: height * 0.04 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 40 * k }}>
          <LineageMark size={170 * k} at={0} speed={1.4} pulseAt={20} />
          <Stagger words={["A", "I", "M", "O"]} at={[w("s8", 0), w("s8", 0) + 2, w("s8", 0) + 4, w("s8", 0) + 6]} size={140 * k} weight={650} gap={0.02} />
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: size * 0.26, marginTop: 70 * k, flexWrap: "wrap", justifyContent: "center" }}>
          <Stagger words={["Memory", "your", "agent", "can"]} at={[1, 2, 3, 4].map((i) => w("s8", i))} size={size} />
          <WordSwap words={[{ t: "believe.", serif: true }, { t: "trust.", serif: true }]} at={[w("s8", 4) + 3, w("s8", 5)]} size={size} strike />
        </div>
        <div style={{ marginTop: 70 * k, padding: "18px 34px", border: `2px solid ${frame > w("s8", 8) + 16 ? C.white : "rgba(255,255,255,0)"}`, borderRadius: 999 }}>
          <Typewriter text="aimo-one.vercel.app" from={w("s8", 6)} to={w("s8", 8) + 14} size={64 * k} cursorUntil={w("s8", 8) + 16} style={{ fontWeight: 700 }} />
        </div>
        <div style={{ marginTop: 28, opacity: ramp(frame, w("s8", 8) + 20, w("s8", 8) + 32) }}>
          <Label size={30} style={{ textTransform: "none", letterSpacing: "0.02em" }}>github.com/IamHarrie-Labs/aimo</Label>
        </div>
      </Center>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: height * 0.06, textAlign: "center", opacity: ramp(frame, w("s8", 8) + 28, w("s8", 8) + 40) }}>
        <Label size={22}>Telegraph Hackathon Season II · Mission 09 · Ethereum Sepolia testnet</Label>
      </div>
    </Shell>
  );
};
export const s8Cues: Cue[] = [
  [3, "tick", 0.25], [12, "tick", 0.25], [14, "tick", 0.25], [18, "pop", 0.3],
  [w("s8", 5), "tick", 0.45],
  ...keys(w("s8", 6), w("s8", 8) + 14),
  [w("s8", 8) + 16, "ding", 0.55],
];
