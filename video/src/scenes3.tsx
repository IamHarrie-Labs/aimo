import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame } from "remotion";
import { Coins, GitBranch, Terminal as TermIcon, Wallet, MapPin } from "lucide-react";
import {
  C, SANS, MONO, clamp, easeOut, ramp, useLayout, Stagger, WordSwap, TextToIcon, Typewriter, Stamp, Card, Label, Shell, Phase, Center,
} from "./kit";
import type { Cue } from "./scenes1";
import { w } from "./timeline";

// ---------- shared pieces ----------
export type Line = { t: string; at: number; kind?: "cmd" | "out" | "ok" | "dim" | "key"; hl?: [number, number] };

/** A terminal / file window. Commands type on, output lines fade in, the view scrolls to keep the latest lines. */
export const Window: React.FC<{ title: string; lines: Line[]; width: number; height: number; size?: number; badge?: string; highlight?: { line: number; from: number; to?: number }[] }> = ({
  title, lines, width, height, size = 26, badge, highlight = [],
}) => {
  const frame = useCurrentFrame();
  const lh = size * 1.55;
  const shown = lines.filter((l) => frame >= l.at);
  const maxLines = Math.floor((height - 90) / lh);
  const overflow = Math.max(0, shown.length - maxLines);
  // smooth scroll toward overflow
  const lastAt = shown.length ? shown[shown.length - 1].at : 0;
  const scroll = overflow > 0 ? (overflow - 1 + ramp(frame, lastAt, lastAt + 6)) * lh : 0;
  return (
    <div style={{
      width, height, borderRadius: 22, border: `1.5px solid ${C.line}`, background: "rgba(8,8,8,0.96)", overflow: "hidden",
      boxShadow: "0 40px 100px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,255,255,0.1)", position: "relative",
    }}>
      <div style={{ height: 56, borderBottom: `1px solid ${C.line}`, display: "flex", alignItems: "center", padding: "0 22px", gap: 10 }}>
        {[0, 1, 2].map((i) => <div key={i} style={{ width: 14, height: 14, borderRadius: 7, background: "rgba(255,255,255,0.22)" }} />)}
        <div style={{ marginLeft: 16, fontFamily: MONO, fontSize: 20, color: C.grey, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{title}</div>
        {badge && <div style={{ marginLeft: "auto", fontFamily: MONO, fontSize: 18, color: C.white, border: `1px solid ${C.line}`, borderRadius: 999, padding: "4px 12px", whiteSpace: "nowrap" }}>{badge}</div>}
      </div>
      <div style={{ position: "absolute", left: 28, right: 28, top: 76, bottom: 20, overflow: "hidden" }}>
        <div style={{ transform: `translateY(${-scroll}px)` }}>
          {lines.map((l, i) => {
            if (frame < l.at) return null;
            const p = ramp(frame, l.at, l.at + 5);
            const hls = highlight.filter((h) => h.line === i && frame >= h.from && (h.to === undefined || frame < h.to));
            const hp = hls.length ? ramp(frame, hls[0].from, hls[0].from + 6) : 0;
            const color = l.kind === "dim" ? C.dim : l.kind === "ok" ? C.white : l.kind === "key" ? C.white : l.kind === "cmd" ? C.white : C.grey;
            return (
              <div key={i} style={{ position: "relative", height: lh, lineHeight: `${lh}px`, fontFamily: MONO, fontSize: size, color, whiteSpace: "pre", opacity: l.kind === "cmd" ? 1 : p, fontWeight: l.kind === "ok" || l.kind === "key" ? 700 : 400 }}>
                {hp > 0 && <div style={{ position: "absolute", left: -10, top: 2, bottom: 2, width: `calc(${hp * 100}% + 20px)`, background: "rgba(255,255,255,0.14)", border: "1.5px solid rgba(255,255,255,0.6)", borderRadius: 8 }} />}
                <span style={{ position: "relative" }}>
                  {l.kind === "cmd" ? (
                    <>
                      <span style={{ color: C.grey }}>$ </span>
                      <Typewriter text={l.t} from={l.at} to={l.at + Math.max(6, l.t.length * 0.6)} size={size} cursorUntil={l.at + Math.max(6, l.t.length * 0.6) + 8} />
                    </>
                  ) : l.t}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/** Side callout that slides in. */
const Callout: React.FC<{ at: number; label: string; value: React.ReactNode; size?: number }> = ({ at, label, value, size = 44 }) => {
  const frame = useCurrentFrame();
  const p = spring({ frame: frame - at, fps: 30, config: { damping: 18 } });
  if (frame < at) return null;
  return (
    <div style={{ transform: `translateX(${(1 - p) * 120}px)`, opacity: p, marginBottom: 26 }}>
      <Label size={22}>{label}</Label>
      <div style={{ fontFamily: SANS, fontWeight: 750, fontSize: size, color: C.white, letterSpacing: "-0.03em", marginTop: 4 }}>{value}</div>
    </div>
  );
};

const keys = (a: number, b: number, step = 3): Cue[] => {
  const out: Cue[] = [];
  for (let f = a; f < b; f += step) out.push([f, "key", 0.15]);
  return out;
};

// =====================================================================
// R1 — "Now, the real thing." clone + npm test
// =====================================================================
export const R1: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const { width, height, k, portrait } = useLayout();
  const T = w("r1", 4);
  const intro = ramp(frame, T - 4, T + 10);
  const lines: Line[] = [
    { t: "git clone https://github.com/IamHarrie-Labs/aimo && cd aimo", at: T + 2, kind: "cmd" },
    { t: "npm ci", at: T + 40, kind: "cmd" },
    { t: "npm test", at: T + 52, kind: "cmd" },
    { t: "✔ payee addresses on any chain get reviewed, including shortened ones", at: T + 60 },
    { t: "✔ two agreeing providers retain an ambiguous memory with a memo", at: T + 63 },
    { t: "✔ conflicting provider answers are routed to the user", at: T + 66 },
    { t: "✔ paid risk check can block but never authorise an external effect", at: T + 69 },
    { t: "✔ no budget refuses before any payment is attempted", at: T + 72 },
    { t: "✔ payment challenges for the wrong chain are refused before signing", at: T + 75 },
    { t: "ℹ tests 38", at: w("r1", 12), kind: "ok" },
    { t: "ℹ pass 38", at: w("r1", 14), kind: "ok" },
    { t: "ℹ fail 0", at: w("r1", 15), kind: "ok" },
  ];
  const ww = portrait ? width * 0.92 : width * 0.66;
  return (
    <Shell dur={dur} enter="fade" exit="whip">
      <Center style={{ opacity: 1 - intro, transform: `scale(${1 - intro * 0.2})` }}>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 120 * k * 0.26 }}>
          <Stagger words={["Now,", "the"]} at={[w("r1", 0), w("r1", 1)]} size={130 * k} />
          <WordSwap words={[{ t: "hype", serif: true }, { t: "real", weight: 850 }]} at={[w("r1", 0) + 6, w("r1", 2)]} size={130 * k} strike />
          <Stagger words={["thing."]} at={[w("r1", 3)]} size={130 * k} />
        </div>
      </Center>
      {frame >= T - 4 && (
        <AbsoluteFill style={{ opacity: intro }}>
          <AbsoluteFill style={{ top: height * 0.07, height: "auto", alignItems: "center" }}>
            <Stagger words={["One", "repo.", { t: "38", weight: 850 }, "tests.", { t: "Every", serif: true }, { t: "push.", serif: true }]}
              at={[w("r1", 10), w("r1", 11), w("r1", 12), w("r1", 13), w("r1", 17), w("r1", 18)]} size={72 * k} />
          </AbsoluteFill>
          <Center style={{ paddingTop: height * 0.12 }}>
            <div style={{ transform: `translateY(${(1 - spring({ frame: frame - T, fps: 30, config: { damping: 18 } })) * 200}px)` }}>
              <Window title="~/aimo — bash" lines={lines} width={ww} height={height * 0.66} size={portrait ? 22 : 26}
                highlight={[{ line: 10, from: w("r1", 15) }]} badge="real output · 30 Nov" />
            </div>
          </Center>
          <div style={{ position: "absolute", right: portrait ? 40 : width * 0.12, top: height * 0.24 }}>
            <Stamp text="CI ✓ EVERY PUSH" at={w("r1", 18)} size={34} rotate={6} filled />
          </div>
        </AbsoluteFill>
      )}
    </Shell>
  );
};
export const r1Cues: Cue[] = [
  [w("r1", 2), "tick", 0.45],
  [w("r1", 4) - 4, "whoosh", 0.35],
  ...keys(w("r1", 4) + 2, w("r1", 4) + 38),
  ...keys(w("r1", 4) + 40, w("r1", 4) + 46),
  ...keys(w("r1", 4) + 52, w("r1", 4) + 58),
  [w("r1", 12), "tick", 0.35], [w("r1", 14), "tick", 0.35],
  [w("r1", 18), "thud", 0.5],
  [255 - 12, "whoosh", 0.55],
];

// =====================================================================
// R2 — the recorded paid repair
// =====================================================================
export const R2: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const { width, height, k, portrait } = useLayout();
  const J = 60; // output appears
  const lines: Line[] = [
    { t: 'npm run weather:repair -- "Lagos"', at: 18, kind: "cmd" },
    { t: "{", at: J },
    { t: '  "answer": "Telegraph reported 28.9 °C for Lagos', at: w("r2", 26) },
    { t: '             at 2026-11-19T16:22:18Z.",', at: w("r2", 26) + 1 },
    { t: '  "location": "Lagos",', at: J + 4 },
    { t: '  "temperatureC": 28.9,', at: w("r2", 27), kind: "key" },
    { t: '  …', at: J + 6, kind: "dim" },
    { t: '  "recovery": { "affected": ["320002ca…", "bd17999c…"] },', at: J + 8 },
    { t: '  "receiptHash": "0x6647e74a…a164902b",', at: w("r2", 34), kind: "key" },
    { t: '  "signalHash": "0xbfd27694…f0b70248",', at: w("r2", 38), kind: "key" },
    { t: '  "providerId": "20260828",', at: w("r2", 38) + 3 },
    { t: '  "epochId": 18,', at: w("r2", 38) + 5 },
    { t: '  "costUusdc": "10000",', at: w("r2", 17), kind: "key" },
    { t: '  "auditVerified": true', at: w("r2", 38) + 7 },
    { t: "}", at: w("r2", 38) + 8 },
  ];
  const ww = portrait ? width * 0.92 : width * 0.56;
  const wh = portrait ? height * 0.48 : height * 0.68;
  return (
    <Shell dur={dur} enter="whip" exit="zoom">
      <AbsoluteFill style={{ top: height * 0.07, height: "auto", alignItems: "center" }}>
        <Stagger words={["The", "paid", { t: "repair,", serif: true }, "recorded", "19", "Nov."]} at={[w("r2", 1), w("r2", 2), w("r2", 3), w("r2", 4), w("r2", 7), w("r2", 9)]} size={70 * k} />
      </AbsoluteFill>
      <AbsoluteFill style={{ flexDirection: portrait ? "column" : "row", alignItems: "center", justifyContent: "center", gap: 60, paddingTop: height * 0.1 }}>
        <div style={{ transform: `translateY(${(1 - spring({ frame: frame - 10, fps: 30, config: { damping: 18 } })) * 200}px)` }}>
          <Window title="output/evidence/weather-repair.json" lines={lines} width={ww} height={wh} size={portrait ? 21 : 25} badge="recorded · Sepolia" />
        </div>
        <div style={{ width: portrait ? width * 0.86 : width * 0.28 }}>
          <Callout at={w("r2", 12)} label="Telegraph intent" value="WEATHER_CHECK_TEMPERATURE" size={portrait ? 34 : 36} />
          <Callout at={w("r2", 16)} label="Input" value={<span style={{ display: "inline-flex", alignItems: "center", gap: 12 }}><MapPin size={40} />Lagos</span>} />
          <Callout at={w("r2", 18)} label="Paid from escrow" value={<span style={{ display: "inline-flex", alignItems: "center", gap: 12 }}><Coins size={40} />0.01 test USDC</span>} />
          <Callout at={w("r2", 27)} label="Fresh answer" value={<span style={{ fontSize: 110 * (portrait ? 0.8 : 1) }}>28.9°C</span>} />
        </div>
      </AbsoluteFill>
    </Shell>
  );
};
export const r2Cues: Cue[] = [
  ...keys(18, 40),
  [w("r2", 12), "whoosh", 0.25], [w("r2", 16), "tick", 0.35], [w("r2", 18), "coin", 0.5],
  [w("r2", 27), "pop", 0.5], [w("r2", 34), "tick", 0.35], [w("r2", 38), "tick", 0.35],
];

// =====================================================================
// R3 — Telegraph's own records: signal + delivery proof
// =====================================================================
export const R3: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const { width, height, k, portrait } = useLayout();
  const B = w("r3", 21) - 4;
  const sig: Line[] = [
    { t: '"kind": "direct_result",', at: 30 },
    { t: '"intent_id": "WEATHER_CHECK_TEMPERATURE",', at: 33 },
    { t: '"miner_slug": "a1-preflight",', at: 36 },
    { t: '"subnet_id": "20260828",', at: 39 },
    { t: '"request": "[intent] WEATHER_CHECK_TEMPERATURE', at: 42 },
    { t: '            → {\\"location\\":\\"Lagos\\"}",', at: 43 },
    { t: '"location": "Lagos, Lagos, Nigeria",', at: 46 },
    { t: '"reason": "The current air temperature in Lagos,', at: 49 },
    { t: '  Lagos, Nigeria is 28.9 °C, per Open-Meteo …",', at: 50 },
    { t: '"created_at": "2026-11-19T16:22:19Z"', at: 53 },
  ];
  const del: Line[] = [
    { t: '"epoch_id": 18,', at: B + 6 },
    { t: '"delivery": {', at: B + 8 },
    { t: '  "receipt_hash": "0x6647e74a…a164902b",', at: B + 10 },
    { t: '  "payer": "0x6858f045…aa658e52",', at: B + 12 },
    { t: '  "miner_id": "5311",', at: B + 14 },
    { t: '  "intent": "WEATHER_CHECK_TEMPERATURE",', at: B + 16 },
    { t: '  "usdc": 10000,', at: B + 18 },
    { t: '  "class": "paid_consumer"', at: B + 20 },
    { t: "},", at: B + 21 },
    { t: '"proof": [ 8 merkle hashes ]', at: B + 23 },
  ];
  const ww = portrait ? width * 0.92 : width * 0.62;
  const wh = portrait ? height * 0.42 : height * 0.6;
  const swapB = spring({ frame: frame - B, fps: 30, config: { damping: 20 } });
  return (
    <Shell dur={dur} enter="zoom" exit="whip">
      <AbsoluteFill style={{ top: height * 0.07, height: "auto", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 20 * k }}>
          <Stagger words={["Proof", "from"]} at={[w("r3", 0), w("r3", 1)]} size={76 * k} />
          <WordSwap words={["my logs.", { t: "Telegraph's own node.", serif: true }]} at={[w("r3", 6), w("r3", 8)]} size={76 * k} strike />
        </div>
      </AbsoluteFill>
      <Center style={{ paddingTop: height * 0.1 }}>
        <div style={{ position: "relative", width: ww, height: wh }}>
          <div style={{ position: "absolute", inset: 0, transform: `translateX(${-swapB * 60}px) translateY(${-swapB * 40}px) scale(${1 - swapB * 0.12})`, opacity: 1 - swapB * 0.75 }}>
            <Window title="devnode.telegraphprotocol.com/engine/v1/signal/0xbfd27694…0248" lines={sig} width={ww} height={wh} size={portrait ? 20 : 24} badge="live · selected fields"
              highlight={[{ line: 1, from: w("r3", 13), to: w("r3", 14) }, { line: 6, from: w("r3", 14), to: w("r3", 15) }, { line: 8, from: w("r3", 15), to: w("r3", 18) }, { line: 2, from: w("r3", 20), to: B + 4 }]} />
          </div>
          {frame >= B && (
            <div style={{ position: "absolute", inset: 0, transform: `translateX(${(1 - swapB) * 300 + swapB * 50}px) translateY(${swapB * 40}px)`, opacity: swapB }}>
              <Window title="devnode.telegraphprotocol.com/v1/blocks/18/deliveries/0x6647…902b" lines={del} width={ww} height={wh} size={portrait ? 20 : 24} badge="live · selected fields"
                highlight={[{ line: 0, from: w("r3", 26), to: w("r3", 29) }, { line: 7, from: w("r3", 29), to: w("r3", 32) }, { line: 6, from: w("r3", 32) }]} />
            </div>
          )}
        </div>
      </Center>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: height * 0.04, textAlign: "center", opacity: ramp(frame, 40, 55) }}>
        <Label size={22}>Fetched from the public Telegraph devnode · anyone can open these links</Label>
      </div>
    </Shell>
  );
};
export const r3Cues: Cue[] = [
  [w("r3", 6), "tick", 0.4], [w("r3", 8), "tick", 0.45],
  [w("r3", 13), "tick", 0.3], [w("r3", 14), "tick", 0.3], [w("r3", 15), "pop", 0.4],
  [w("r3", 21) - 4, "whoosh", 0.4],
  [w("r3", 26), "tick", 0.3], [w("r3", 29), "tick", 0.3], [w("r3", 32), "pop", 0.4],
  [445 - 12, "whoosh", 0.55],
];

// =====================================================================
// R4 — live failure cases
// =====================================================================
const FAILS = [
  { name: "Budget used up", err: "Daily budget exceeded", wi: 8 },
  { name: "Price too high", err: "Unsafe escrow challenge", wi: 11 },
  { name: "Wrong receiver", err: "Escrow receiver mismatch", wi: 14 },
  { name: "No live provider", err: "Canonical Intent has no live providers", wi: 16 },
  { name: "Provider timeout", err: "QUARANTINE · cost 0", wi: 18 },
];
export const R4: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const { width, height, k, portrait } = useLayout();
  const rowW = portrait ? width * 0.92 : width * 0.72;
  return (
    <Shell dur={dur} enter="whip" exit="fade">
      <AbsoluteFill style={{ top: height * 0.07, height: "auto", alignItems: "center" }}>
        <Stagger words={[{ t: "Failures", weight: 800 }, "matter", { t: "too.", serif: true }]} at={[0, 1, 2].map((i) => w("r4", i))} size={86 * k} />
        <div style={{ marginTop: 14, opacity: ramp(frame, w("r4", 3), w("r4", 3) + 10) }}>
          <Label size={24}>Live Telegraph node · 30 Nov · throwaway signer · zero spend</Label>
        </div>
      </AbsoluteFill>
      <Center style={{ paddingTop: height * 0.06 }}>
        {FAILS.map((f, i) => {
          const at = w("r4", f.wi);
          const p = spring({ frame: frame - at, fps: 30, config: { damping: 18 } });
          return (
            <div key={i} style={{
              width: rowW, display: "flex", alignItems: "center", gap: 24, padding: "16px 28px", marginBottom: 14, borderRadius: 18,
              border: `1.5px solid ${C.line}`, background: "rgba(255,255,255,0.04)", opacity: frame >= at ? p : 0.12, transform: `translateX(${(1 - p) * -80}px)`,
            }}>
              <div style={{ fontFamily: SANS, fontWeight: 700, fontSize: portrait ? 30 : 38, color: C.white, width: portrait ? 300 : 420 }}>{f.name}</div>
              <div style={{ fontFamily: MONO, fontSize: portrait ? 18 : 24, color: C.grey, flex: 1 }}>{f.err}</div>
              <div style={{ width: 210, display: "flex", justifyContent: "flex-end" }}><Stamp text={i === 4 ? "HELD" : "REFUSED"} at={at + 6} size={26} /></div>
            </div>
          );
        })}
        <div style={{ marginTop: 30 }}>
          <Stagger words={[{ t: "5 cases ·", weight: 600, color: C.grey }, { t: "5 refusals ·", weight: 700 }, { t: "0 payments signed", weight: 850 }]} at={[w("r4", 20), w("r4", 22), w("r4", 24)]} size={58 * k} />
        </div>
      </Center>
    </Shell>
  );
};
export const r4Cues: Cue[] = [
  ...FAILS.map((f): Cue => [w("r4", f.wi) + 6, "thud", 0.4]),
  [w("r4", 20), "tick", 0.4], [w("r4", 22), "tick", 0.4], [w("r4", 24), "thud", 0.6],
];

// =====================================================================
// R5 — try it yourself
// =====================================================================
export const R5: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const { width, height, k, portrait } = useLayout();
  const levels = [
    { n: "Level 1", t: "Run the checks", cost: "free · 2 min", cmd: "npm test", at: w("r5", 4), icon: TermIcon },
    { n: "Level 2", t: "Your own text", cost: "free · no wallet", cmd: "node try.mjs", at: w("r5", 5), icon: GitBranch },
    { n: "Level 3", t: "Paid repair, your city", cost: "0.01 test USDC", cmd: 'npm run weather:repair -- "Your City"', at: w("r5", 13), icon: Wallet },
  ];
  const cw = portrait ? width * 0.86 : width * 0.27;
  return (
    <Shell dur={dur} enter="fade" exit="fade">
      <AbsoluteFill style={{ top: height * 0.1, height: "auto", alignItems: "center" }}>
        <Stagger words={["Try", "it", { t: "yourself.", serif: true }]} at={[0, 1, 2].map((i) => w("r5", i))} size={110 * k} />
      </AbsoluteFill>
      <AbsoluteFill style={{ flexDirection: portrait ? "column" : "row", alignItems: "center", justifyContent: "center", gap: 36, paddingTop: portrait ? height * 0.22 : height * 0.12 }}>
        {levels.map((l, i) => {
          const p = spring({ frame: frame - l.at, fps: 30, config: { damping: 16 } });
          const I = l.icon;
          return (
            <div key={i} style={{ transform: `translateY(${(1 - p) * 120}px) scale(${0.9 + 0.1 * p})`, opacity: p }}>
              <Card w={cw} style={{ padding: "30px 32px" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <Label size={22}>{l.n}</Label>
                  <I size={36} color={C.white} />
                </div>
                <div style={{ fontSize: 44, fontWeight: 750, letterSpacing: "-0.03em", marginTop: 14 }}>{l.t}</div>
                <div style={{ fontSize: 28, color: C.grey, marginTop: 8 }}>{l.cost}</div>
                <div style={{ marginTop: 22, padding: "12px 16px", borderRadius: 12, background: "rgba(0,0,0,0.6)", border: `1px solid ${C.line}` }}>
                  <Typewriter text={`$ ${l.cmd}`} from={l.at + 10} to={l.at + 10 + l.cmd.length * 0.7} size={22} cursorUntil={l.at + 20 + l.cmd.length * 0.7} />
                </div>
                {i < 2 && <div style={{ position: "absolute", right: -16, top: -22 }}><Stamp text="FREE" at={w("r5", 8) + i * 4} size={30} filled /></div>}
              </Card>
            </div>
          );
        })}
      </AbsoluteFill>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: height * 0.07, textAlign: "center", opacity: ramp(frame, w("r5", 17), w("r5", 17) + 10) }}>
        <Label size={24} style={{ textTransform: "none", letterSpacing: "0.02em" }}>Guide: github.com/IamHarrie-Labs/aimo/blob/main/docs/reproduce.md</Label>
      </div>
    </Shell>
  );
};
export const r5Cues: Cue[] = [
  [w("r5", 4), "whoosh", 0.3], [w("r5", 5), "whoosh", 0.3], [w("r5", 13), "whoosh", 0.3],
  [w("r5", 8), "pop", 0.4], [w("r5", 8) + 4, "pop", 0.4],
  [w("r5", 24), "coin", 0.45],
];
