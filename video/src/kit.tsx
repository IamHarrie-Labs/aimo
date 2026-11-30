import React, { useMemo } from "react";
import {
  AbsoluteFill, Easing, interpolate, random, spring, useCurrentFrame, useVideoConfig,
} from "remotion";
import { noise2D, noise3D } from "@remotion/noise";
import type { LucideIcon } from "lucide-react";

// ---------- design tokens ----------
export const C = {
  bg: "#050505",
  panel: "rgba(255,255,255,0.045)",
  line: "rgba(255,255,255,0.16)",
  white: "#FFFFFF",
  grey: "#9A9A9A",
  dim: "#5A5A5A",
};
export const SANS = "Inter, sans-serif";
export const SERIF = "'Instrument Serif', serif";
export const MONO = "Consolas, 'Cascadia Mono', ui-monospace, monospace";

export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export const easeOut = Easing.bezier(0.16, 1, 0.3, 1);
export const easeIn = Easing.bezier(0.7, 0, 0.84, 0);
export const easeInOut = Easing.bezier(0.65, 0, 0.35, 1);

export function useLayout() {
  const { width, height } = useVideoConfig();
  const portrait = height > width;
  /** type scale: big display type shrinks in portrait so lines still fit */
  const k = portrait ? 0.6 : 1;
  return { width, height, portrait, k };
}

export function useSpring(at: number, config: Partial<{ damping: number; stiffness: number; mass: number }> = {}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - at, fps, config: { damping: 200, ...config } });
}

/** Ramp 0..1 between two frames with an ease. */
export function ramp(frame: number, a: number, b: number, ease = easeOut) {
  return interpolate(frame, [a, b], [0, 1], { ...clamp, easing: ease });
}

// ---------- text measuring (fonts are loaded before render) ----------
let ctx: CanvasRenderingContext2D | null = null;
export function measure(text: string, size: number, weight = 600, family = SANS, italic = false, letterSpacing = 0) {
  if (typeof document === "undefined") return text.length * size * 0.55;
  if (!ctx) ctx = document.createElement("canvas").getContext("2d");
  ctx!.font = `${italic ? "italic " : ""}${weight} ${size}px ${family}`;
  return ctx!.measureText(text).width + letterSpacing * size * text.length;
}

// ---------- background ----------
export const DotField: React.FC<{ opacity?: number; spacing?: number }> = ({ opacity = 0.14, spacing = 46 }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const cols = Math.ceil(width / spacing) + 1;
  const rows = Math.ceil(height / spacing) + 1;
  const dots = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const n = noise3D("dots", x * 0.09, y * 0.09, frame * 0.008);
      const dx = noise2D("dx", x * 0.11 + frame * 0.004, y * 0.11) * 7;
      const dy = noise2D("dy", x * 0.11, y * 0.11 + frame * 0.004) * 7;
      dots.push(
        <circle key={`${x}-${y}`} cx={x * spacing + dx} cy={y * spacing + dy} r={1.1 + Math.max(0, n) * 1.4}
          fill="#fff" opacity={0.35 + 0.65 * Math.max(0, n + 0.3)} />,
      );
    }
  }
  return (
    <AbsoluteFill style={{ opacity }}>
      <svg width={width} height={height}>{dots}</svg>
    </AbsoluteFill>
  );
};

export const Grain: React.FC<{ opacity?: number }> = ({ opacity = 0.09 }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const id = `grain-${frame % 8}`;
  return (
    <AbsoluteFill style={{ pointerEvents: "none", mixBlendMode: "screen", opacity }}>
      <svg width={width} height={height}>
        <filter id={id}>
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={2} seed={frame % 8} stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter={`url(#${id})`} />
      </svg>
    </AbsoluteFill>
  );
};

export const Vignette: React.FC = () => (
  <AbsoluteFill style={{ background: "radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(0,0,0,0.75) 100%)", pointerEvents: "none" }} />
);

export const Backdrop: React.FC<{ glow?: number }> = ({ glow = 0.07 }) => {
  const frame = useCurrentFrame();
  const gx = 50 + noise2D("gx", frame * 0.004, 0) * 18;
  const gy = 45 + noise2D("gy", 0, frame * 0.004) * 12;
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <AbsoluteFill style={{ background: `radial-gradient(circle at ${gx}% ${gy}%, rgba(255,255,255,${glow}) 0%, rgba(255,255,255,0) 55%)` }} />
      <DotField />
    </AbsoluteFill>
  );
};

// ---------- shake ----------
export function useShake(hits: number[], amp = 14) {
  const frame = useCurrentFrame();
  let x = 0, y = 0, r = 0;
  for (const h of hits) {
    if (frame < h) continue;
    const d = frame - h;
    const e = Math.exp(-d / 3.5) * amp;
    x += noise2D("sx", h, d * 0.9) * e;
    y += noise2D("sy", d * 0.9, h) * e;
    r += noise2D("sr", h + d * 0.7, 3) * e * 0.08;
  }
  return `translate(${x}px, ${y}px) rotate(${r}deg)`;
}

// ---------- word types ----------
export type Word = string | { t: string; serif?: boolean; weight?: number; color?: string; size?: number };
const norm = (wd: Word) => (typeof wd === "string" ? { t: wd } : wd);

/**
 * Staggered word reveal: each word rises out of a blur, slightly out of step.
 * `at` can be one start frame (auto stagger) or one frame per word (synced to voice).
 */
export const Stagger: React.FC<{
  words: Word[]; at: number | number[]; size: number; weight?: number; color?: string;
  gap?: number; exitAt?: number; jitter?: number; lineHeight?: number; style?: React.CSSProperties; seed?: string;
}> = ({ words, at, size, weight = 650, color = C.white, gap = 0.26, exitAt, jitter = 3, lineHeight = 1.08, style, seed = "st" }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "baseline", columnGap: size * gap, lineHeight, ...style }}>
      {words.map((raw, i) => {
        const wd = norm(raw);
        const start = Array.isArray(at) ? at[i] : at + i * 4 + Math.floor(random(`${seed}-${i}`) * jitter);
        const p = spring({ frame: frame - start, fps, config: { damping: 18, mass: 0.6, stiffness: 140 } });
        const e = exitAt === undefined ? 0 : spring({ frame: frame - exitAt - i * 1.5, fps, config: { damping: 200 } });
        const s = wd.size ?? size;
        return (
          <span key={i} style={{
            display: "inline-block",
            fontFamily: wd.serif ? SERIF : SANS,
            fontStyle: wd.serif ? "italic" : "normal",
            fontWeight: wd.serif ? 400 : wd.weight ?? weight,
            fontSize: wd.serif ? s * 1.12 : s,
            letterSpacing: wd.serif ? "-0.01em" : "-0.035em",
            color: wd.color ?? color,
            opacity: Math.min(1, p * 1.4) * (1 - e),
            transform: `translateY(${(1 - p) * 0.45 * s - e * 0.4 * s}px)`,
            filter: `blur(${(1 - p) * 10 + e * 8}px)`,
          }}>{wd.t}</span>
        );
      })}
    </div>
  );
};

/**
 * Word swap: the current word slides up and out behind a mask while the next one
 * slides up from below. Width animates between the measured word widths.
 */
export const WordSwap: React.FC<{
  words: Word[]; at: number[]; size: number; weight?: number; strike?: boolean; color?: string; align?: "left" | "center";
}> = ({ words, at, size, weight = 650, strike = false, color = C.white, align = "left" }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ws = words.map(norm);
  const widths = ws.map((wd) =>
    wd.serif ? measure(wd.t, size * 1.12, 400, SERIF, true) : measure(wd.t, wd.size ?? size, wd.weight ?? weight, SANS, false, -0.035),
  );
  // width: blend between consecutive widths as each swap happens
  let width = widths[0];
  for (let k = 1; k < ws.length; k++) {
    const p = spring({ frame: frame - at[k], fps, config: { damping: 22, stiffness: 160 } });
    width = width + (widths[k] - width) * p;
  }
  return (
    <span style={{ display: "inline-block", position: "relative", width, height: size * 1.25, verticalAlign: "bottom", overflow: "hidden", textAlign: align }}>
      {ws.map((wd, k) => {
        const pin = spring({ frame: frame - at[k], fps, config: { damping: 20, stiffness: 170 } });
        const pout = k + 1 < ws.length ? spring({ frame: frame - at[k + 1], fps, config: { damping: 20, stiffness: 170 } }) : 0;
        const y = (1 - pin) * 150 - pout * 150;
        const st = strike && k + 1 < ws.length ? interpolate(frame, [at[k + 1] - 9, at[k + 1] - 2], [0, 1], { ...clamp, easing: easeOut }) : 0;
        return (
          <span key={k} style={{
            position: "absolute", left: align === "left" ? 0 : "50%", bottom: size * 0.04,
            transform: `translateX(${align === "left" ? 0 : -50}%) translateY(${y}%)`,
            whiteSpace: "nowrap",
            fontFamily: wd.serif ? SERIF : SANS, fontStyle: wd.serif ? "italic" : "normal",
            fontWeight: wd.serif ? 400 : wd.weight ?? weight, fontSize: wd.serif ? size * 1.12 : wd.size ?? size,
            letterSpacing: wd.serif ? "-0.01em" : "-0.035em", color: wd.color ?? color, lineHeight: 1.1,
            opacity: frame < at[k] - 1 && k > 0 ? 0 : 1,
          }}>
            {wd.t}
            {strike && st > 0 && (
              <span style={{ position: "absolute", left: 0, top: "55%", height: Math.max(3, size * 0.06), width: `${st * 100}%`, background: C.white }} />
            )}
          </span>
        );
      })}
    </span>
  );
};

/**
 * Text becomes an icon: letters squeeze and blur into a dot, which pops open as an icon.
 */
export const TextToIcon: React.FC<{
  text: string; icon: LucideIcon | LucideIcon[]; at: number; size: number; enter?: number; weight?: number;
  iconScale?: number; serif?: boolean; label?: string;
}> = ({ text, icon, at, size, enter, weight = 650, iconScale = 1.15, serif = false, label }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const icons = Array.isArray(icon) ? icon : [icon];
  const tw = serif ? measure(text, size * 1.12, 400, SERIF, true) : measure(text, size, weight, SANS, false, -0.035);
  const iconPx = size * iconScale;
  const iw = iconPx * icons.length + (icons.length - 1) * size * 0.25;
  const pin = enter === undefined ? 1 : spring({ frame: frame - enter, fps, config: { damping: 18, mass: 0.6, stiffness: 140 } });
  const squeeze = interpolate(frame, [at, at + 7], [0, 1], { ...clamp, easing: easeIn });
  const dot = interpolate(frame, [at + 4, at + 7, at + 10], [0, 1, 0], clamp);
  const pop = spring({ frame: frame - (at + 8), fps, config: { damping: 9, stiffness: 180, mass: 0.7 } });
  const width = tw + (iw - tw) * spring({ frame: frame - at - 5, fps, config: { damping: 22, stiffness: 140 } });
  const labelP = label ? spring({ frame: frame - (at + 14), fps, config: { damping: 200 } }) : 0;
  return (
    <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", verticalAlign: "bottom" }}>
      <span style={{ display: "inline-block", position: "relative", width, height: size * 1.25 }}>
        <span style={{
          position: "absolute", left: "50%", bottom: size * 0.04, whiteSpace: "nowrap",
          transform: `translateX(-50%) translateY(${(1 - pin) * 0.45 * size}px) scaleX(${1 - squeeze * 0.85}) scaleY(${1 - squeeze * 0.4})`,
          opacity: Math.min(1, pin * 1.4) * (1 - squeeze), filter: `blur(${(1 - pin) * 10 + squeeze * 10}px)`,
          fontFamily: serif ? SERIF : SANS, fontStyle: serif ? "italic" : "normal", fontWeight: serif ? 400 : weight,
          fontSize: serif ? size * 1.12 : size, letterSpacing: serif ? "-0.01em" : `${-0.035 - squeeze * 0.2}em`, color: C.white, lineHeight: 1.1,
        }}>{text}</span>
        <span style={{
          position: "absolute", left: "50%", top: "50%", width: size * 0.3, height: size * 0.3, borderRadius: "50%",
          background: C.white, transform: `translate(-50%,-50%) scale(${dot})`, boxShadow: "0 0 40px rgba(255,255,255,0.8)",
        }} />
        <span style={{
          position: "absolute", left: "50%", top: "52%", display: "flex", gap: size * 0.25,
          transform: `translate(-50%,-50%) scale(${pop}) rotate(${(1 - pop) * -25}deg)`, opacity: frame >= at + 8 ? 1 : 0,
        }}>
          {icons.map((I, j) => <I key={j} size={iconPx} strokeWidth={1.6} color={C.white} />)}
        </span>
      </span>
      {label && (
        <span style={{
          fontFamily: MONO, fontSize: Math.max(26, size * 0.24), color: C.grey, letterSpacing: "0.08em", textTransform: "uppercase",
          opacity: labelP, transform: `translateY(${(1 - labelP) * 12}px)`, marginTop: size * 0.1,
        }}>{label}</span>
      )}
    </span>
  );
};

/** Typewriter for "machine" text, with a blinking block cursor. */
export const Typewriter: React.FC<{
  text: string; from: number; to: number; size: number; color?: string; cursorUntil?: number; style?: React.CSSProperties;
}> = ({ text, from, to, size, color = C.white, cursorUntil, style }) => {
  const frame = useCurrentFrame();
  const n = Math.floor(interpolate(frame, [from, to], [0, text.length], clamp));
  const showCursor = frame >= from - 6 && (cursorUntil === undefined || frame < cursorUntil);
  const blink = n >= text.length ? Math.floor(frame / 8) % 2 === 0 : true;
  return (
    <span style={{ fontFamily: MONO, fontSize: size, color, whiteSpace: "pre-wrap", ...style }}>
      {text.slice(0, n)}
      {showCursor && (
        <span style={{ display: "inline-block", width: size * 0.55, height: size * 1.05, background: C.white, verticalAlign: "text-bottom", marginLeft: 2, opacity: blink ? 0.9 : 0 }} />
      )}
    </span>
  );
};

/** Odometer: each digit is a rolling strip. */
export const Odometer: React.FC<{ to: number; from?: number; start: number; end: number; size: number; weight?: number }> = ({
  to, from = 0, start, end, size, weight = 800,
}) => {
  const frame = useCurrentFrame();
  const v = interpolate(frame, [start, end], [from, to], { ...clamp, easing: Easing.bezier(0.2, 0.9, 0.25, 1) });
  const digits = Math.max(1, String(Math.round(to)).length);
  const cols = [];
  for (let k = digits - 1; k >= 0; k--) {
    const unit = Math.pow(10, k);
    const carry = k === 0 ? 0 : Math.min(1, Math.max(0, (v % unit) - (unit - 1)));
    const pos = k === 0 ? v % 10 : (Math.floor(v / unit) % 10) + carry;
    const visible = k === 0 || v >= Math.pow(10, k) - 0.5 || to >= Math.pow(10, k);
    cols.push(
      <span key={k} style={{ display: "inline-block", height: size * 1.0, overflow: "hidden", width: size * 0.62, position: "relative", opacity: visible ? 1 : 0 }}>
        <span style={{ position: "absolute", left: 0, right: 0, top: 0, transform: `translateY(${-pos * size}px)`, textAlign: "center" }}>
          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((d, j) => (
            <span key={j} style={{ display: "block", height: size, lineHeight: `${size}px` }}>{d}</span>
          ))}
        </span>
      </span>,
    );
  }
  return (
    <span style={{ display: "inline-flex", fontFamily: SANS, fontWeight: weight, fontSize: size, color: C.white, letterSpacing: "-0.05em", fontVariantNumeric: "tabular-nums" }}>
      {cols}
    </span>
  );
};

/** A stamp that thuds down with overshoot. */
export const Stamp: React.FC<{ text: string; at: number; size?: number; rotate?: number; style?: React.CSSProperties; filled?: boolean }> = ({
  text, at, size = 44, rotate = -7, style, filled = false,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: frame - at, fps, config: { damping: 13, stiffness: 320, mass: 0.6 } });
  if (frame < at) return null;
  return (
    <div style={{
      display: "inline-block", padding: `${size * 0.22}px ${size * 0.5}px`, border: `${Math.max(3, size * 0.09)}px solid ${C.white}`,
      borderRadius: size * 0.18, fontFamily: SANS, fontWeight: 850, fontSize: size, letterSpacing: "0.06em",
      color: filled ? C.bg : C.white, background: filled ? C.white : "rgba(0,0,0,0.55)",
      transform: `scale(${2.3 - 1.3 * p}) rotate(${rotate}deg)`, opacity: Math.min(1, (frame - at) / 2),
      boxShadow: "0 10px 40px rgba(0,0,0,0.6)", whiteSpace: "nowrap", ...style,
    }}>{text}</div>
  );
};

/** Memory card. */
export const Card: React.FC<{ children: React.ReactNode; style?: React.CSSProperties; w?: number }> = ({ children, style, w }) => (
  <div style={{
    width: w, background: "linear-gradient(180deg, rgba(255,255,255,0.08), rgba(255,255,255,0.03))",
    border: `1.5px solid ${C.line}`, borderRadius: 26, padding: "30px 38px", boxShadow: "0 30px 80px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.12)",
    color: C.white, fontFamily: SANS, position: "relative", ...style,
  }}>{children}</div>
);

export const Label: React.FC<{ children: React.ReactNode; style?: React.CSSProperties; size?: number }> = ({ children, style, size = 26 }) => (
  <div style={{ fontFamily: MONO, fontSize: size, letterSpacing: "0.1em", textTransform: "uppercase", color: C.grey, ...style }}>{children}</div>
);

/** The AIMO lineage mark, drawn on line by line. */
export const LineageMark: React.FC<{ size: number; at: number; speed?: number; pulseAt?: number }> = ({ size, at, speed = 1, pulseAt }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const f = (frame - at) * speed;
  const legs = interpolate(f, [0, 18], [0, 1], { ...clamp, easing: easeInOut });
  const bar = interpolate(f, [12, 22], [0, 1], { ...clamp, easing: easeInOut });
  const node = (d: number) => spring({ frame: f - d, fps, config: { damping: 10, stiffness: 200, mass: 0.6 } });
  const pulse = pulseAt === undefined ? 0 : interpolate(frame, [pulseAt, pulseAt + 20], [0, 1], clamp);
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" style={{ overflow: "visible" }}>
      <path d="M5 26 16 6l11 20" fill="none" stroke="#fff" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - legs} />
      <path d="M10 18h12" fill="none" stroke="#fff" strokeWidth={1.8} strokeLinecap="round" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - bar} />
      <circle cx={16} cy={6} r={2.8 * node(2)} fill="#fff" />
      <circle cx={5} cy={26} r={2.8 * node(14)} fill="#fff" />
      <circle cx={27} cy={26} r={2.8 * node(17)} fill="#fff" />
      <circle cx={16} cy={18} r={2.2 * node(22)} fill="#fff" />
      {pulse > 0 && pulse < 1 && <circle cx={16} cy={18} r={2.2 + pulse * 9} fill="none" stroke="#fff" strokeWidth={0.6} opacity={1 - pulse} />}
    </svg>
  );
};

/** Scene wrapper handling enter/exit transitions. */
export type Trans = "none" | "whip" | "fade" | "zoom" | "cut-flash";
export const Shell: React.FC<{ dur: number; enter?: Trans; exit?: Trans; children: React.ReactNode; bg?: boolean }> = ({
  dur, enter = "none", exit = "none", children, bg = true,
}) => {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();
  let x = 0, scale = 1, opacity = 1, blur = 0, skew = 0;
  if (enter === "whip") {
    const p = ramp(frame, 0, 11, easeOut);
    x += (1 - p) * width * 0.9; blur += (1 - p) * 26; skew += (1 - p) * -10;
  }
  if (enter === "fade") opacity *= ramp(frame, 0, 12);
  if (enter === "zoom") { const p = ramp(frame, 0, 14); scale *= 0.85 + 0.15 * p; opacity *= p; blur += (1 - p) * 12; }
  if (exit === "whip") {
    const p = ramp(frame, dur - 10, dur, easeIn);
    x -= p * width * 0.9; blur += p * 26; skew += p * 10;
  }
  if (exit === "fade") opacity *= 1 - ramp(frame, dur - 12, dur, easeIn);
  if (exit === "zoom") { const p = ramp(frame, dur - 12, dur, easeIn); scale *= 1 + p * 0.25; opacity *= 1 - p; blur += p * 10; }
  return (
    <AbsoluteFill>
      {bg && <Backdrop />}
      <AbsoluteFill style={{ transform: `translateX(${x}px) scale(${scale}) skewX(${skew}deg)`, opacity, filter: blur > 0.3 ? `blur(${blur}px)` : undefined }}>
        {children}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/** Fade a block in at `a` and out at `b`. */
export const Phase: React.FC<{ a: number; b?: number; children: React.ReactNode; style?: React.CSSProperties; rise?: boolean }> = ({ a, b, children, style, rise = false }) => {
  const frame = useCurrentFrame();
  const pin = ramp(frame, a, a + 8);
  const pout = b === undefined ? 0 : ramp(frame, b, b + 8, easeIn);
  if (frame < a || (b !== undefined && frame > b + 9)) return null;
  return (
    <AbsoluteFill style={{ opacity: pin * (1 - pout), transform: rise ? `translateY(${-pout * 40}px)` : undefined, ...style }}>
      {children}
    </AbsoluteFill>
  );
};

export const Center: React.FC<{ children: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => (
  <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", flexDirection: "column", ...style }}>{children}</AbsoluteFill>
);

export function useSeeded<T>(fn: () => T, deps: unknown[] = []) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(fn, deps);
}
