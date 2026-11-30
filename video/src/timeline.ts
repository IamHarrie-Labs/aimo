import timings from "../public/vo/timings.json";

export const FPS = 30;
/** Voiceover starts this many frames into each scene. */
export const VO_OFFSET = 12;

export type SceneId = "s1" | "s2" | "s3" | "s4" | "s5" | "s6" | "s7" | "r1" | "r2" | "r3" | "r4" | "r5" | "s8";

const DURATIONS: Record<SceneId, number> = {
  s1: 180, s2: 258, s3: 180, s4: 384, s5: 270, s6: 366, s7: 318,
  r1: 255, r2: 455, r3: 445, r4: 420, r5: 306, s8: 210,
};

export const SCENES = (() => {
  let start = 0;
  return (Object.keys(DURATIONS) as SceneId[]).map((id) => {
    const s = { id, start, dur: DURATIONS[id] };
    start += DURATIONS[id];
    return s;
  });
})();

export const TOTAL = SCENES.reduce((a, s) => a + s.dur, 0);
export const sceneStart = (id: SceneId) => SCENES.find((s) => s.id === id)!.start;

type T = Record<string, { text: string; words: { w: string; s: number; d: number }[] }>;
const tm = timings as unknown as T;

/** Local frame (inside the scene) where word i of the voiceover starts. */
export const w = (id: SceneId, i: number) => VO_OFFSET + Math.round(tm[id].words[i].s * FPS);
/** Local frame where word i ends. */
export const wEnd = (id: SceneId, i: number) =>
  VO_OFFSET + Math.round((tm[id].words[i].s + tm[id].words[i].d) * FPS);

/** Global frame ranges where the narrator is speaking (used to duck the music). */
export const SPEECH = SCENES.map((s) => {
  const ws = tm[s.id].words;
  return [s.start + w(s.id, 0), s.start + wEnd(s.id, ws.length - 1)] as const;
});

export const VO_TEXT = (id: SceneId) => tm[id].text;
export const VO_WORDS = (id: SceneId) => tm[id].words;
