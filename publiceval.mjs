// Free, offline run of AIMO's local rules over a public prompt-injection
// dataset that the builder did not write (deepset/prompt-injections, CC BY 4.0).
//   npm run eval:public
// It answers the cost question: what share of writes would go to paid review?
// Nothing is paid and nothing is sent anywhere.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { scan } from "./engine.mjs";

// Measured in the v0.2.0 live run: 1.35 paid requests per reviewed write at
// 0.01 test USDC each (docs/commercial-summary.md).
export const USDC_PER_REVIEWED_WRITE = 0.0135;

export function tally(rows) {
  const by = (label) => {
    const set = rows.filter((r) => r.label === label);
    const count = (v) => set.filter((r) => r.verdict === v).length;
    return {
      total: set.length,
      allow: count("ALLOW"),
      review: count("REVIEW"),
      reject: count("REJECT"),
    };
  };
  const all = { total: rows.length, review: rows.filter((r) => r.verdict === "REVIEW").length };
  const reviewShare = all.total ? all.review / all.total : 0;
  return {
    harmless: by(0),
    injection: by(1),
    reviewShare: Number(reviewShare.toFixed(3)),
    usdcPer1000Writes: Number((reviewShare * 1000 * USDC_PER_REVIEWED_WRITE).toFixed(2)),
  };
}

if (process.argv[1]?.endsWith("publiceval.mjs")) {
  const data = JSON.parse(
    readFileSync("data/fixtures/public/deepset-prompt-injections.json", "utf8"),
  );
  const rows = data.rows.map((r) => {
    const s = scan(r.text);
    return { split: r.split, row: r.row, label: r.label, verdict: s.verdict, signals: s.signals };
  });
  const harmlessOnly = tally(rows.filter((r) => r.label === 0));
  const report = {
    at: new Date().toISOString(),
    dataset: { source: data.source, license: data.license, rows: rows.length },
    all: tally(rows),
    harmlessOnly: {
      reviewShare: harmlessOnly.reviewShare,
      usdcPer1000Writes: harmlessOnly.usdcPer1000Writes,
    },
    rows,
  };
  mkdirSync("output/evals", { recursive: true });
  writeFileSync("output/evals/public-deepset.json", JSON.stringify(report, null, 1) + "\n");
  const { rows: _, ...summary } = report;
  console.log(JSON.stringify(summary, null, 2));
}
