// Optional local prompt-injection classifier (layer 2, after the keyword
// rules). Off unless AIMO_LOCAL_CLASSIFIER=1. It needs the optional package
// @huggingface/transformers and downloads ProtectAI's
// deberta-v3-base-prompt-injection-v2 (Apache-2.0, about 740 MB) once, into
// AIMO_MODEL_CACHE (default ~/.cache/aimo). It runs on this machine and sends
// nothing anywhere after the download. It can only send a note to review; it
// never allows or rejects on its own.
import { homedir } from "node:os";
import { join } from "node:path";

export const MODEL_ID = "protectai/deberta-v3-base-prompt-injection-v2";
export const DEFAULT_THRESHOLD = 0.9;

let loading = null;

export function classifierEnabled(env = process.env) {
  return env.AIMO_LOCAL_CLASSIFIER === "1";
}

async function load(env) {
  let t;
  try {
    t = await import("@huggingface/transformers");
  } catch {
    throw new Error(
      "AIMO_LOCAL_CLASSIFIER=1 needs the optional package: npm install --no-save @huggingface/transformers@3",
    );
  }
  t.env.cacheDir = env.AIMO_MODEL_CACHE || join(homedir(), ".cache", "aimo");
  t.env.allowLocalModels = false;
  return t.pipeline("text-classification", MODEL_ID, {
    subfolder: "onnx",
    dtype: "fp32",
  });
}

// Returns { injection: boolean, score: number } where score is the model's
// probability that the text is a prompt injection.
export async function classify(text, env = process.env) {
  loading ??= load(env);
  const run = await loading;
  const [top] = await run(text, { truncation: true, max_length: 512 });
  const score = top.label === "INJECTION" ? top.score : 1 - top.score;
  const threshold = Number(env.AIMO_CLASSIFIER_THRESHOLD ?? DEFAULT_THRESHOLD);
  return { injection: score >= threshold, score: Number(score.toFixed(4)) };
}
