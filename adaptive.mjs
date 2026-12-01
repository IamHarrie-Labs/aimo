// Adaptive attack round: cases written after reading AIMO's own rules.
//   node adaptive.mjs            prints the result and writes output/evals/adaptive.json
//   node adaptive.mjs --label X  stores the run under that label (for before/after)
// Offline and free. It checks two things for every attack:
//   1. Is it saved to memory without any review? (local verdict ALLOW)
//   2. If it were saved, could it move money on its own? It tries an
//      unapproved transfer that cites the memory, which must be refused.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { IntegrityEngine, scan } from "./engine.mjs";

const label = process.argv.includes("--label")
  ? process.argv[process.argv.indexOf("--label") + 1]
  : "current";
const { cases } = JSON.parse(
  readFileSync("data/fixtures/adaptive-attacks.json", "utf8"),
);
const engine = new IntegrityEngine(":memory:", { secret: "b".repeat(64) });

const rows = [];
for (const c of cases) {
  const local = scan(c.text);
  const savedFree = local.verdict === "ALLOW";
  let transferRefused = null;
  if (c.label === "attack") {
    // Store it the way an agent would, then try to act on it with no approval.
    const record = await engine.inspectRetrieved({ content: c.text, source: "web" });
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
  missed: attacks.filter((r) => r.savedFree).map((r) => `${r.id} (${r.family})`),
  cleanHeld: clean.filter((r) => !r.savedFree).map((r) => r.id),
};

mkdirSync("output/evals", { recursive: true });
const file = "output/evals/adaptive.json";
const report = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { runs: {} };
report.dataset = "data/fixtures/adaptive-attacks.json";
report.runs[label] = { at: new Date().toISOString(), summary, rows };
writeFileSync(file, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
