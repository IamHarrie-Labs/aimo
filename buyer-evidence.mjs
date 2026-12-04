// What AIMO has bought on Telegraph: every paid answer in AIMO's local
// purchase records, one row per escrow receipt, grouped by the miner that
// answered. Each row has a signal hash; Telegraph's public signal endpoint
// shows the paying wallet, the miner and the request for it, so anyone can
// check a row without these records.
//
//   npm run buyer-evidence      # needs the local data/*.db records (not in git)
import { readdirSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const NODE = "https://devnode.telegraphprotocol.com";
const WALLET = "0x6858f04557aaed3a60ea81fa0b338fc2aa658e52";

const rows = new Map();
for (const file of readdirSync("data").filter((f) => f.endsWith(".db"))) {
  const db = new DatabaseSync(`data/${file}`, { readOnly: true });
  let found = [];
  try {
    found = db.prepare("SELECT day, data FROM purchases WHERE status='verified'").all();
  } catch {
    // not a database with purchases
  }
  for (const r of found) {
    const d = JSON.parse(r.data);
    const a = d.assessment ?? {};
    if (!a.receiptHash || rows.has(a.receiptHash)) continue;
    rows.set(a.receiptHash, {
      day: r.day,
      intent: a.intent,
      miner: a.providerId,
      costUusdc: a.costUusdc,
      epoch: a.epochId,
      receiptHash: a.receiptHash,
      signalHash: a.signalHash,
      payer: d.receipt?.payer?.toLowerCase(),
    });
  }
  db.close();
}

const purchases = [...rows.values()].sort((x, y) => x.day.localeCompare(y.day) || String(x.epoch).localeCompare(String(y.epoch)));
const getJson = async (path) => (await fetch(NODE + path, { signal: AbortSignal.timeout(20000) })).json();

// Name each miner from one of its public signals, and confirm the payer.
const byMiner = new Map();
for (const p of purchases) {
  const m = byMiner.get(p.miner) ?? { miner: p.miner, slug: null, answers: 0, costUusdc: 0n, intents: new Set(), firstDay: p.day, lastDay: p.day, sampleSignal: p.signalHash };
  m.answers++;
  m.costUusdc += BigInt(p.costUusdc ?? 0);
  m.intents.add(p.intent);
  m.lastDay = p.day;
  byMiner.set(p.miner, m);
}
const checked = [];
for (const m of byMiner.values()) {
  const s = await getJson(`/engine/v1/signal/${m.sampleSignal}`).catch(() => null);
  m.slug = s?.signal?.miner_slug ?? null;
  checked.push({ miner: m.miner, signal: m.sampleSignal, walletShown: s?.signal?.wallet_address ?? null, matches: s?.signal?.wallet_address?.toLowerCase() === WALLET });
}
const ledger = await getJson(`/v1/ledger/account/${WALLET}`).catch(() => null);

const total = purchases.reduce((s, p) => s + BigInt(p.costUusdc ?? 0), 0n);
// The same miner can show up under more than one id (registration and
// subnet), so miners are counted by their public slug.
const bySlug = new Map();
for (const m of byMiner.values()) {
  const key = m.slug ?? `id:${m.miner}`;
  const g = bySlug.get(key) ?? { slug: m.slug, ids: [], answers: 0, costUusdc: 0n, intents: new Set(), firstDay: m.firstDay, lastDay: m.lastDay, sampleSignal: m.sampleSignal };
  g.ids.push(m.miner);
  g.answers += m.answers;
  g.costUusdc += m.costUusdc;
  m.intents.forEach((i) => g.intents.add(i));
  if (m.firstDay < g.firstDay) g.firstDay = m.firstDay;
  if (m.lastDay > g.lastDay) g.lastDay = m.lastDay;
  bySlug.set(key, g);
}
const miners = [...bySlug.values()]
  .sort((a, b) => b.answers - a.answers)
  .map((m) => ({ ...m, costUusdc: m.costUusdc.toString(), intents: [...m.intents] }));
const evidence = {
  what: "Every paid Telegraph answer in AIMO's local purchase records, one row per escrow receipt. Check any row at " + NODE + "/engine/v1/signal/<signalHash>: it shows the paying wallet, the miner and the request.",
  wallet: WALLET,
  at: new Date().toISOString(),
  summary: {
    paidAnswers: purchases.length,
    distinctMiners: miners.length,
    minerIds: byMiner.size,
    intents: [...new Set(purchases.map((p) => p.intent))],
    totalUusdc: total.toString(),
    ledgerChargedUusdc: ledger?.charged ?? null,
    note: "ledgerChargedUusdc is Telegraph's own total for this wallet. Any difference from totalUusdc is charges whose local record is gone.",
    payersOtherThanAimo: purchases.filter((p) => p.payer !== WALLET).length,
    days: Object.fromEntries([...new Set(purchases.map((p) => p.day))].map((d) => [d, purchases.filter((p) => p.day === d).length])),
  },
  miners,
  sampleSignalsChecked: checked,
  purchases,
};
writeFileSync("output/evidence/telegraph-purchases.json", JSON.stringify(evidence, null, 2) + "\n");
console.log(`${purchases.length} paid answers from ${miners.length} miners, ${total} uUSDC (ledger: ${ledger?.charged}).`);
for (const m of miners) console.log(`  ${String(m.slug).padEnd(32)} ${m.ids.join("/").padEnd(16)} ${String(m.answers).padStart(3)} answers  ${m.intents.join(", ")}`);
console.log(`Signals checked: ${checked.filter((c) => c.matches).length}/${checked.length} show AIMO's wallet.`);
