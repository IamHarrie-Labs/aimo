// Generates an original music bed and all sound effects as WAV files.
// No samples or third-party audio: everything is synthesized here.
import fs from "node:fs";
import path from "node:path";

const SR = 44100;
const out = process.argv[2] ?? "public/audio";
fs.mkdirSync(path.join(out, "sfx"), { recursive: true });

function writeWav(file, L, R = L) {
  const n = L.length;
  const buf = Buffer.alloc(44 + n * 4);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i])) * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i])) * 32767), 46 + i * 4);
  }
  fs.writeFileSync(file, buf);
}
function normalize(L, R, peak = 0.89) {
  let m = 0;
  for (let i = 0; i < L.length; i++) m = Math.max(m, Math.abs(L[i]), Math.abs(R[i]));
  const g = peak / (m || 1);
  for (let i = 0; i < L.length; i++) { L[i] *= g; R[i] *= g; }
}
let seed = 1234567;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
const saw = (ph) => 2 * (ph - Math.floor(ph + 0.5));
const sq = (ph) => (ph % 1 < 0.5 ? 1 : -1);
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// ---------------- Music ----------------
const BPM = 124;
const BEAT = 60 / BPM;
// Scene starts from the commerce film timeline (same rules as src/timeline2.ts).
const TM = JSON.parse(fs.readFileSync("public/vo2/timings.json", "utf8"));
const HOLD = { c1: 22, c2: 30, c3: 26, c4: 26, c5: 30, c6: 60, c7: 36, c8: 40, c9: 75 };
const START = {}; let acc = 0;
for (const id of Object.keys(HOLD)) { START[id] = acc / 30; const l = TM[id].words.at(-1); acc += 12 + Math.ceil((l.s + l.d) * 30) + HOLD[id]; }
const DUR = acc / 30 + 0.4;
const N = Math.ceil(DUR * SR);
const L = new Float32Array(N), R = new Float32Array(N);
// Scene starts in seconds (must match src/timeline.ts)
const S = { s1: 0, s2: START.c2, s3: START.c3, s4: START.c4, s5: START.c5, s6: START.c6, s7: START.c8, r1: START.c9, s8: START.c9, end: acc / 30 };

// A minor: Am - F - C - G, one chord per bar (4 beats)
const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
const ROOTS = [45, 41, 36, 43];
const bar = (t) => Math.floor(t / (BEAT * 4)) % 4;

function add(i, l, r = l) { if (i >= 0 && i < N) { L[i] += l; R[i] += r; } }

// Section intensity
function section(t) {
  if (t < S.s3) return "intro";
  if (t < S.s7 - 0.01) return "groove";
  if (t < S.r1) return "peak";
  if (t < S.s8) return "groove2";
  return "outro";
}

// Pad: detuned saws through a slow lowpass
{
  const ph = new Float64Array(6);
  let lp1 = 0, lp2 = 0;
  for (let i = 0; i < N; i++) {
    const t = i / SR;
    const ch = CHORDS[bar(t)];
    let s = 0;
    for (let v = 0; v < 6; v++) {
      const note = ch[v % 3] + (v >= 3 ? 12 : 0);
      const f = mtof(note) * (1 + (v % 2 ? 0.004 : -0.004));
      ph[v] += f / SR;
      s += saw(ph[v]);
    }
    s /= 6;
    const sec = section(t);
    const cutoff = sec === "intro" ? 0.02 + 0.01 * Math.sin(t * 0.7) : sec === "outro" ? 0.03 : 0.045;
    lp1 += cutoff * (s - lp1); lp2 += cutoff * (lp1 - lp2);
    let amp = sec === "intro" ? 0.22 : sec === "outro" ? 0.26 : 0.16;
    amp *= Math.min(1, t / 2.5);
    if (t > S.end - 1.5) amp *= Math.max(0, (DUR - t) / (DUR - S.end + 1.5));
    const wob = 1 + 0.15 * Math.sin(t * 2 * Math.PI * 0.25);
    add(i, lp2 * amp * wob, lp2 * amp * (2 - wob));
  }
}

// Kick, hats, clap, bass, arp scheduled per 16th
const sixteenth = BEAT / 4;
const steps = Math.floor(S.end / sixteenth);
function kick(t0, gain = 0.9) {
  const i0 = Math.floor(t0 * SR); let ph = 0;
  for (let k = 0; k < SR * 0.4; k++) {
    const t = k / SR;
    const f = 45 + 110 * Math.exp(-t * 28);
    ph += f / SR;
    const env = Math.exp(-t * 7.5);
    const click = k < 60 ? rnd() * 0.3 * (1 - k / 60) : 0;
    add(i0 + k, (Math.sin(2 * Math.PI * ph) * env + click) * gain);
  }
}
function hat(t0, gain = 0.12, open = false) {
  const i0 = Math.floor(t0 * SR); let prev = 0;
  const len = open ? 0.18 : 0.045;
  for (let k = 0; k < SR * len; k++) {
    const n = rnd(); const hp = n - prev; prev = n;
    const env = Math.exp(-(k / SR) * (open ? 18 : 70));
    add(i0 + k, hp * env * gain * 0.8, hp * env * gain);
  }
}
function clap(t0, gain = 0.25) {
  const i0 = Math.floor(t0 * SR); let bp = 0, prev = 0;
  for (let k = 0; k < SR * 0.25; k++) {
    const t = k / SR;
    const burst = t < 0.03 ? (Math.floor(t / 0.01) % 2 ? 0.6 : 1) : 1;
    const n = rnd(); const hp = n - prev; prev = n; bp += 0.35 * (hp - bp);
    add(i0 + k, bp * Math.exp(-t * 16) * gain * burst * 1.6);
  }
}
function bassNote(t0, note, len, gain = 0.32) {
  const i0 = Math.floor(t0 * SR); let ph = 0, lp = 0;
  const f = mtof(note);
  for (let k = 0; k < SR * len; k++) {
    const t = k / SR;
    ph += f / SR;
    const s = saw(ph) * 0.7 + Math.sin(2 * Math.PI * ph) * 0.6;
    const cut = 0.03 + 0.12 * Math.exp(-t * 14);
    lp += cut * (s - lp);
    const env = Math.min(1, t * 400) * Math.exp(-t * 3);
    add(i0 + k, lp * env * gain);
  }
}
function pluck(t0, note, gain = 0.07) {
  const i0 = Math.floor(t0 * SR); let ph = 0, lp = 0;
  const f = mtof(note);
  for (let k = 0; k < SR * 0.25; k++) {
    const t = k / SR; ph += f / SR;
    lp += (0.08 + 0.3 * Math.exp(-t * 20)) * (sq(ph) - lp);
    const env = Math.exp(-t * 14);
    const pan = 0.5 + 0.4 * Math.sin(t0 * 3);
    add(i0 + k, lp * env * gain * (1 - pan) * 2, lp * env * gain * pan * 2);
  }
}

for (let s = 0; s < steps; s++) {
  const t = s * sixteenth;
  const sec = section(t);
  const b = bar(t);
  const pos = s % 16; // position in bar
  // brief silence right before the peak drop
  if (t > S.s7 - BEAT && t < S.s7) continue;
  if (sec === "intro") {
    if (t >= S.s2 && pos % 4 === 0) bassNote(t, ROOTS[b], sixteenth * 1.8, 0.22); // heartbeat pulse
    if (t >= S.s2 + BEAT * 4 && pos % 4 === 2) hat(t, 0.06);
    if (t > S.s3 - BEAT * 2 && pos % 2 === 0) hat(t, 0.08); // build
  } else if (sec === "groove" || sec === "peak") {
    const peak = sec === "peak";
    if (pos % 4 === 0) kick(t, peak ? 0.95 : 0.8);
    if (pos % 4 === 2) hat(t, peak ? 0.15 : 0.11, pos === 14);
    if (peak && pos % 2 === 1) hat(t, 0.05);
    if (pos === 4 || pos === 12) clap(t, peak ? 0.3 : 0.2);
    if (pos % 2 === 0) bassNote(t, ROOTS[b] + (pos % 8 === 6 ? 12 : 0), sixteenth * 1.6, peak ? 0.34 : 0.28);
    if (peak) {
      const ch = CHORDS[b];
      pluck(t, ch[pos % 3] + 12 + (pos % 6 === 5 ? 12 : 0));
    }
  } else if (sec === "groove2") {
    // calmer groove under the walkthrough: kick, offbeat hats, bass; no claps
    if (pos % 4 === 0) kick(t, 0.65);
    if (pos % 4 === 2) hat(t, 0.08);
    if (pos % 2 === 0) bassNote(t, ROOTS[b], sixteenth * 1.4, 0.22);
    if (pos === 12 && b === 3) clap(t, 0.12);
  } else if (sec === "outro") {
    if (pos === 0 && t < S.s8 + BEAT * 8) bassNote(t, ROOTS[b], BEAT * 3, 0.25);
    if (pos % 4 === 2 && t < S.s8 + BEAT * 8) hat(t, 0.05);
  }
}
// Downbeat impacts at scene starts with kick-in
kick(S.s3, 1.0);
kick(S.s7, 1.1);
// Final sustained chord hit
{
  const t0 = S.s8 + 0.0; const i0 = Math.floor(t0 * SR);
  const notes = [45, 57, 60, 64, 69];
  const ph = new Float64Array(notes.length); let lp = 0;
  for (let k = 0; k < SR * (DUR - t0); k++) {
    let s = 0;
    notes.forEach((n, j) => { ph[j] += mtof(n) / SR; s += saw(ph[j]); });
    lp += 0.03 * (s / notes.length - lp);
    const t = k / SR;
    add(i0 + k, lp * 0.25 * Math.exp(-t * 0.35) * Math.min(1, (DUR - t0 - t) / 1.5));
  }
}
// soft saturation for glue
for (let i = 0; i < N; i++) { L[i] = Math.tanh(L[i] * 1.3); R[i] = Math.tanh(R[i] * 1.3); }
normalize(L, R, 0.89);
writeWav(path.join(out, "music.wav"), L, R);

// ---------------- SFX ----------------
function sfx(name, dur, fn) {
  const n = Math.ceil(dur * SR);
  const a = new Float32Array(n), b = new Float32Array(n);
  fn(a, b, n);
  normalize(a, b, 0.85);
  writeWav(path.join(out, "sfx", name + ".wav"), a, b);
}
sfx("whoosh", 0.6, (a, b, n) => {
  let bp = 0, lp = 0;
  for (let k = 0; k < n; k++) {
    const t = k / n;
    const env = Math.sin(Math.PI * Math.pow(t, 0.7)) ** 2;
    const c = 0.02 + 0.25 * Math.sin(Math.PI * t);
    const x = rnd(); lp += c * (x - lp); bp += c * (lp - bp);
    a[k] = (lp - bp) * env * (1 - t * 0.6); b[k] = (lp - bp) * env * (0.4 + t * 0.6);
  }
});
sfx("tick", 0.08, (a, b, n) => {
  let ph = 0;
  for (let k = 0; k < n; k++) { const t = k / SR; ph += (2400 - t * 8000) / SR; a[k] = b[k] = Math.sin(2 * Math.PI * ph) * Math.exp(-t * 90); }
});
sfx("pop", 0.25, (a, b, n) => {
  let ph = 0;
  for (let k = 0; k < n; k++) { const t = k / SR; ph += (300 + 900 * Math.exp(-t * 30)) / SR; a[k] = b[k] = Math.sin(2 * Math.PI * ph) * Math.exp(-t * 22); }
});
sfx("thud", 0.7, (a, b, n) => {
  let ph = 0, lp = 0;
  for (let k = 0; k < n; k++) {
    const t = k / SR; ph += (38 + 90 * Math.exp(-t * 20)) / SR;
    lp += 0.05 * (rnd() - lp);
    a[k] = b[k] = Math.sin(2 * Math.PI * ph) * Math.exp(-t * 6) + lp * Math.exp(-t * 25) * 2;
  }
});
sfx("riser", 2.6, (a, b, n) => {
  let lp = 0, ph = 0;
  for (let k = 0; k < n; k++) {
    const t = k / n; const c = 0.01 + 0.4 * t * t;
    lp += c * (rnd() - lp); ph += (200 + 1800 * t * t) / SR;
    const env = t * t * (t < 0.97 ? 1 : (1 - t) / 0.03);
    a[k] = (lp * 0.8 + Math.sin(2 * Math.PI * ph) * 0.15) * env; b[k] = (lp * 0.8 + Math.sin(2 * Math.PI * ph * 1.01) * 0.15) * env;
  }
});
sfx("ding", 1.6, (a, b, n) => {
  const parts = [[1568, 1], [3136, 0.4], [4704, 0.15], [2093, 0.5]];
  for (let k = 0; k < n; k++) {
    const t = k / SR; let s = 0;
    parts.forEach(([f, g], j) => (s += Math.sin(2 * Math.PI * f * t) * g * Math.exp(-t * (2.5 + j))));
    a[k] = s; b[k] = s * 0.95;
  }
});
sfx("key", 0.05, (a, b, n) => {
  let prev = 0;
  for (let k = 0; k < n; k++) { const t = k / SR; const x = rnd(); const hp = x - prev; prev = x; a[k] = b[k] = (hp * 0.6 + Math.sin(2 * Math.PI * 1800 * t) * 0.4) * Math.exp(-t * 160); }
});
sfx("coin", 0.7, (a, b, n) => {
  for (let k = 0; k < n; k++) {
    const t = k / SR; const f = t < 0.08 ? 1975 : 2637;
    const s = Math.sin(2 * Math.PI * f * t) * 0.7 + Math.sin(2 * Math.PI * f * 2 * t) * 0.2;
    a[k] = b[k] = s * Math.exp(-(t < 0.08 ? t : t - 0.08) * 7) * (t < 0.08 ? 0.7 : 1);
  }
});
sfx("glass", 0.5, (a, b, n) => {
  let prev = 0;
  for (let k = 0; k < n; k++) {
    const t = k / SR; const x = rnd(); const hp = x - prev; prev = x;
    const ring = Math.sin(2 * Math.PI * 3700 * t) * 0.3 + Math.sin(2 * Math.PI * 5230 * t) * 0.2;
    a[k] = (hp * Math.exp(-t * 40) + ring * Math.exp(-t * 9)) * (0.6 + 0.4 * Math.sin(t * 60));
    b[k] = (hp * Math.exp(-t * 45) + ring * Math.exp(-t * 10));
  }
});
sfx("flash", 1.0, (a, b, n) => {
  let lp = 0;
  for (let k = 0; k < n; k++) {
    const t = k / SR; lp += 0.3 * (rnd() - lp);
    const s = lp * Math.exp(-t * 4) + Math.sin(2 * Math.PI * (60 + 40 * Math.exp(-t * 10)) * t) * Math.exp(-t * 5);
    a[k] = s; b[k] = s;
  }
});
console.log("audio written to", out);
