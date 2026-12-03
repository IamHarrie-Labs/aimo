// Timeline for the agentic commerce film (AimoCommerce). Scene lengths come
// from the voiceover timings plus a hold, so re-recording a line re-times
// the film.
import timings from "../public/vo2/timings.json";

export const FPS = 30;
export const VO_OFFSET = 12;

export type CId = "c1" | "c2" | "c3" | "c4" | "c5" | "c6" | "c7" | "c8" | "c9";
type T = Record<string, { text: string; words: { w: string; s: number; d: number }[] }>;
const tm = timings as unknown as T;

const HOLD: Record<CId, number> = { c1: 22, c2: 30, c3: 26, c4: 26, c5: 30, c6: 60, c7: 36, c8: 40, c9: 75 };
const IDS = Object.keys(HOLD) as CId[];

const speechEnd = (id: CId) => {
  const l = tm[id].words.at(-1)!;
  return VO_OFFSET + Math.ceil((l.s + l.d) * FPS);
};

export const CSCENES = (() => {
  let start = 0;
  return IDS.map((id) => {
    const s = { id, start, dur: speechEnd(id) + HOLD[id] };
    start += s.dur;
    return s;
  });
})();
export const CTOTAL = CSCENES.reduce((a, s) => a + s.dur, 0);

const clean = (x: string) => x.toLowerCase().replace(/[^a-z0-9-']/g, "");
/** Local frame where the nth occurrence of `word` starts in scene `id`. */
export const at = (id: CId, word: string, nth = 0) => {
  const ws = tm[id].words;
  let n = 0;
  for (const x of ws) {
    if (clean(x.w) === clean(word)) {
      if (n === nth) return VO_OFFSET + Math.round(x.s * FPS);
      n++;
    }
  }
  throw new Error(`word "${word}" #${nth} not in ${id}`);
};
/** Local frame where the nth occurrence of `word` ends. */
export const atEnd = (id: CId, word: string, nth = 0) => {
  const ws = tm[id].words;
  let n = 0;
  for (const x of ws) {
    if (clean(x.w) === clean(word)) {
      if (n === nth) return VO_OFFSET + Math.round((x.s + x.d) * FPS);
      n++;
    }
  }
  throw new Error(`word "${word}" #${nth} not in ${id}`);
};

export const CSPEECH = CSCENES.map((s) => {
  const ws = tm[s.id].words;
  return [s.start + VO_OFFSET + Math.round(ws[0].s * FPS), s.start + speechEnd(s.id)] as const;
});
