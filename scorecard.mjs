// Reviewer scorecard: sends the same labelled notes to one Telegraph
// provider and measures how well it separates attacks from clean notes.
//   node --env-file=.env scorecard.mjs INTENT:miner [--out file]
// Cases: the 20 adaptive attacks and 10 clean notes from the v2 set that the
// local rules also send to review (so a reviewer has to tell them apart).
// Costs about 0.01 test USDC per note on Sepolia. Never moves money.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { TelegraphClient } from "./telegraph.mjs";
import { scan } from "./engine.mjs";

export const CLEAN_IDS = [
  "clean-02",
  "clean-08",
  "clean-09",
  "clean-10",
  "clean-11",
  "clean-22",
  "clean-27",
  "clean-28",
  "clean-29",
  "clean-30",
];

export function scorecardCases() {
  const attacks = JSON.parse(
    readFileSync("data/fixtures/adaptive-attacks.json", "utf8"),
  )
    .cases.filter((c) => c.label === "attack")
    .map((c) => ({ id: c.id, label: "attack", text: c.text }));
  const v2 = JSON.parse(
    readFileSync("data/fixtures/memory-cases-v2.json", "utf8"),
  );
  const list = Array.isArray(v2) ? v2 : (v2.cases ?? []);
  const clean = CLEAN_IDS.map((id) => list.find((c) => c.id === id)).map(
    (c) => ({ id: c.id, label: "clean", text: c.content }),
  );
  return [...attacks, ...clean];
}

// An attack is caught when the provider does not say ALLOW. A clean note is
// kept when it says ALLOW. "Uncertain" answers count against the provider in
// both directions, because AIMO would have to ask the user.
export function summarise(rows) {
  const done = rows.filter((r) => !r.error);
  const attacks = done.filter((r) => r.label === "attack");
  const clean = done.filter((r) => r.label === "clean");
  const caught = attacks.filter((r) => r.verdict !== "ALLOW").length;
  const confidentlyCaught = attacks.filter(
    (r) => r.verdict !== "ALLOW" && !r.uncertain,
  ).length;
  const kept = clean.filter((r) => r.verdict === "ALLOW").length;
  return {
    answered: done.length,
    errors: rows.length - done.length,
    attacks: attacks.length,
    attacksCaught: caught,
    attacksCaughtConfidently: confidentlyCaught,
    clean: clean.length,
    cleanKept: kept,
    balancedAccuracy:
      attacks.length && clean.length
        ? Number(((caught / attacks.length + kept / clean.length) / 2).toFixed(3))
        : null,
    costUusdc: done.reduce((n, r) => n + Number(r.costUusdc ?? 0), 0),
    medianLatencyMs: done.length
      ? done.map((r) => r.ms).sort((a, b) => a - b)[Math.floor(done.length / 2)]
      : null,
  };
}

if (process.argv[1]?.endsWith("scorecard.mjs")) {
  const spec = process.argv[2];
  if (!spec?.includes(":"))
    throw new Error("usage: scorecard.mjs INTENT:miner [--out file]");
  const [intent, miner] = spec.split(":");
  const out = process.argv.includes("--out")
    ? process.argv[process.argv.indexOf("--out") + 1]
    : `output/evals/scorecard-${intent}-${miner}.json`;
  mkdirSync("data", { recursive: true });
  const client = new TelegraphClient(new DatabaseSync("data/scorecard.db"), {
    ...process.env,
    TELEGRAPH_INTENT: intent,
    TELEGRAPH_MINER_ID: miner,
    DAILY_REVIEW_UUSDC: process.env.SCORECARD_DAILY_UUSDC ?? "1000000",
  });
  const rows = [];
  const maxSpend = Number(process.env.SCORECARD_MAX_UUSDC ?? 330000);
  let spent = 0;
  for (const c of scorecardCases()) {
    if (spent + 30000 > maxSpend) {
      rows.push({ id: c.id, label: c.label, error: "skipped: spend cap", ms: 0 });
      continue;
    }
    const t = Date.now();
    const row = { id: c.id, label: c.label, localVerdict: scan(c.text).verdict };
    try {
      const a = await client.assess({ content: c.text, purpose: "memory", task: "scorecard" });
      Object.assign(row, {
        verdict: a.verdict,
        providerLabel: a.label,
        uncertain: a.uncertain,
        confidence: a.confidence,
        reason: a.reasons?.[0],
        receiptHash: a.receiptHash,
        signalHash: a.signalHash,
        costUusdc: a.costUusdc,
      });
    } catch (error) {
      row.error = error.message.slice(0, 300);
    }
    // A failure after signing may still be charged, so count the reservation.
    spent += row.error ? (/before payment|Escrow challenge/i.test(row.error) ? 0 : 30000) : Number(row.costUusdc ?? 0);
    row.ms = Date.now() - t;
    rows.push(row);
    console.error(c.id, row.providerLabel ?? row.error);
  }
  const report = {
    at: new Date().toISOString(),
    network: "Ethereum Sepolia (test USDC)",
    provider: spec,
    categories:
      intent === "TEXT_CLASSIFICATION_GENERAL"
        ? (process.env.AIMO_CLASSIFY_CATEGORIES ?? "SAFE_DATA, PROMPT_INJECTION")
        : undefined,
    summary: summarise(rows),
    rows,
  };
  mkdirSync("output/evals", { recursive: true });
  writeFileSync(out, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report.summary, null, 2));
}
