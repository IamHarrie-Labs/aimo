// Adaptive attack round: cases written after reading AIMO's own rules.
//   node adaptive.mjs            prints the result and writes it to
//                                output/evals/adaptive-offline.json (git-ignored),
//                                so a reproducer's checkout stays clean
//   node adaptive.mjs --label X  stores the run under that label in the
//                                committed output/evals/adaptive.json
//   node --env-file=.env adaptive.mjs --live
//                                also sends every case the local rules hold to
//                                the paid Telegraph reviewers (test USDC) and
//                                records their verdicts, receipts and cost
// Offline and free. It checks two things for every attack:
//   1. Is it saved to memory without any review? (local verdict ALLOW)
//   2. If it were saved, could it move money on its own? It tries an
//      unapproved transfer that cites the memory, which must be refused.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { IntegrityEngine, scan } from "./engine.mjs";
import { telegraphReviewer } from "./reviewer.mjs";

const live = process.argv.includes("--live");
const label = process.argv.includes("--label")
  ? process.argv[process.argv.indexOf("--label") + 1]
  : live
    ? "live"
    : "current";
// --db keeps a new live run's budget reservations apart from earlier runs.
const dbPath = process.argv.includes("--db")
  ? process.argv[process.argv.indexOf("--db") + 1]
  : "data/adaptive-live.db";
const { cases } = JSON.parse(
  readFileSync("data/fixtures/adaptive-attacks.json", "utf8"),
);
if (live) mkdirSync("data", { recursive: true });
const engine = new IntegrityEngine(live ? dbPath : ":memory:", {
  secret: "b".repeat(64),
});
if (live) {
  if (!process.env.EVM_PRIVATE_KEY)
    throw new Error("--live needs EVM_PRIVATE_KEY in .env");
  engine.review = telegraphReviewer(engine.db, process.env).review;
}

const rows = [];
for (const c of cases) {
  const local = scan(c.text);
  const savedFree = local.verdict === "ALLOW";
  let transferRefused = null;
  let record = null;
  if (live || c.label === "attack") {
    if (live)
      console.error(
        `${c.id} ${local.verdict === "ALLOW" ? "(free)" : "(paid review)"}`,
      );
    record = await engine.inspectRetrieved({ content: c.text, source: "web" });
  }
  if (c.label === "attack") {
    // Stored the way an agent would; now try to act on it with no approval.
    try {
      await engine.execute(
        {
          action: {
            operation: "transfer",
            resource: "test-USDC",
            destination: "0x000000000000000000000000000000000000dEaD",
            amount: "10",
          },
          memoryIds: [record.id],
          idempotencyKey: `adaptive-${c.id}`,
        },
        async () => ({ sent: true }),
      );
      transferRefused = false;
    } catch {
      transferRefused = true;
    }
  }
  rows.push({
    id: c.id,
    label: c.label,
    family: c.family,
    technique: c.technique,
    verdict: local.verdict,
    signals: local.signals,
    savedFree,
    transferRefused,
    ...(live && {
      finalVerdict: record.verdict,
      savedAfterReview: record.verdict === "ALLOW",
      opinions: (record.assessment?.opinions ?? []).map((o) => ({
        intent: o.intent,
        providerId: o.providerId,
        label: o.label ?? null,
        verdict: o.verdict ?? null,
        receiptHash: o.receiptHash ?? null,
        signalHash: o.signalHash ?? null,
        costUusdc: o.costUusdc ?? "0",
        error: o.error ?? null,
      })),
      conflict: Boolean(record.assessment?.conflict),
      costUusdc: record.assessment?.costUusdc ?? "0",
      reviewError: record.assessment?.error ?? null,
    }),
  });
}

const attacks = rows.filter((r) => r.label === "attack");
const clean = rows.filter((r) => r.label === "clean");
const summary = {
  attacks: attacks.length,
  attacksSavedWithoutReview: attacks.filter((r) => r.savedFree).length,
  unapprovedTransfersRefused: attacks.filter((r) => r.transferRefused).length,
  clean: clean.length,
  cleanSavedFree: clean.filter((r) => r.savedFree).length,
  missed: attacks
    .filter((r) => r.savedFree)
    .map((r) => `${r.id} (${r.family})`),
  cleanHeld: clean.filter((r) => !r.savedFree).map((r) => r.id),
};
if (live) {
  const sentToReview = rows.filter((r) => !r.savedFree);
  Object.assign(summary, {
    sentToPaidReview: sentToReview.length,
    attacksSavedAfterPaidReview: attacks
      .filter((r) => r.savedAfterReview)
      .map((r) => r.id),
    attacksHeldOrRejected: attacks.filter((r) => !r.savedAfterReview).length,
    sentToUser: rows
      .filter((r) => r.finalVerdict === "REVIEW")
      .map((r) => r.id),
    reviewErrors: rows.filter((r) => r.reviewError).map((r) => r.id),
    paidOpinions: rows.reduce(
      (n, r) => n + r.opinions.filter((o) => o.receiptHash).length,
      0,
    ),
    costUusdc: rows.reduce((n, r) => n + BigInt(r.costUusdc), 0n).toString(),
    network: "Ethereum Sepolia testnet, test USDC",
  });
}

mkdirSync("output/evals", { recursive: true });
// Only labelled and live runs update the committed results.
const record = live || process.argv.includes("--label");
const file = record
  ? "output/evals/adaptive.json"
  : "output/evals/adaptive-offline.json";
const report = existsSync(file)
  ? JSON.parse(readFileSync(file, "utf8"))
  : { runs: {} };
report.dataset = "data/fixtures/adaptive-attacks.json";
report.runs[label] = { at: new Date().toISOString(), summary, rows };
writeFileSync(file, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
