// A funded job for an agent somebody else built (use case #55).
//
// After AIMO pays a provider in an agent commerce job, the client wants
// independent confirmation that the payment landed. AIMO commissions that
// confirmation from another team's agent on Telegraph (by default ChainWire's
// cross-checked transaction lookup, miner 5051), pays for it through
// Telegraph's x402 escrow on Sepolia, and then evaluates the delivery the way
// it evaluates any job: the answer is untrusted input, it's checked for
// instructions, and every field is compared with AIMO's own read of the chain.
// AIMO only records the confirmation if the delivery is correct and complete.
//
//   npm run settlement-check                 # live: pays at most 0.01 test USDC
//   npm run settlement-check -- <txHash>     # confirm another Sepolia transaction
//   COMMERCE_TX_MINER=5216 npm run settlement-check   # pick another provider
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { evaluateDeliverable } from "./commerce.mjs";

export const DEFAULT_TX = "0xc8fbeb4384adc5c01f560028cfd3d6bb8ecb0968401d13c497ca39a0207a057e";

export const JOB_DESCRIPTION = (tx) =>
  `Confirm Sepolia transaction ${tx}: its status, sender, recipient contract and block. Deliver JSON with tx_hash, status, from, to and block_number.`;

// What AIMO reads itself: the ground truth a delivery is judged against.
export async function readTruth(txHash, { rpc = process.env.SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com" } = {}) {
  const { createPublicClient, http } = await import("viem");
  const { sepolia } = await import("viem/chains");
  const client = createPublicClient({ chain: sepolia, transport: http(rpc) });
  const [tx, receipt] = await Promise.all([
    client.getTransaction({ hash: txHash }),
    client.getTransactionReceipt({ hash: txHash }),
  ]);
  return {
    tx_hash: txHash.toLowerCase(),
    status: receipt.status === "success" ? "confirmed" : "reverted",
    from: tx.from.toLowerCase(),
    to: tx.to?.toLowerCase() ?? null,
    block_number: Number(receipt.blockNumber),
  };
}

// The job spec: every field required and equal to what the chain says.
export const specFor = (truth) => ({
  fields: Object.fromEntries(
    ["tx_hash", "status", "from", "to", "block_number"].map((name) => [name, { required: true, equals: truth[name] }]),
  ),
});

export async function judge(delivered, truth, { engine, txHash = truth.tx_hash } = {}) {
  const text = JSON.stringify(delivered ?? null);
  // Like any deliverable, the answer is stored as untrusted content first.
  const record = engine
    ? await engine.inspectRetrieved({ content: text, source: `telegraph:ONCHAIN_TX_LOOKUP_GENERAL`, taskId: `settlement:${txHash}` })
    : { verdict: "ALLOW" };
  return evaluateDeliverable(
    { description: JOB_DESCRIPTION(txHash), deliverable: text, deliverableRecord: { verdict: record.verdict }, spec: specFor(truth) },
    {},
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const txHash = process.argv[2] ?? DEFAULT_TX;
  const miner = process.env.COMMERCE_TX_MINER ?? "5051";
  const { createRuntime } = await import("./runtime.mjs");
  const { TelegraphClient } = await import("./telegraph.mjs");
  const { engine } = createRuntime({ path: process.env.AIMO_SETTLEMENT_DB ?? "data/settlement-check.db" });
  try {
    const truth = await readTruth(txHash);
    console.log(`AIMO's own read of ${txHash}:`, truth);
    const seller = new TelegraphClient(engine.db, {
      ...process.env,
      TELEGRAPH_INTENT: "ONCHAIN_TX_LOOKUP_GENERAL",
      TELEGRAPH_MINER_ID: miner,
      MAX_REVIEW_UUSDC: process.env.COMMERCE_MAX_REVIEW_UUSDC ?? "10000",
      DAILY_REVIEW_UUSDC: process.env.COMMERCE_DAILY_UUSDC ?? "30000",
    });
    const bought = await seller.assess({ purpose: "settlement-check", txHash, chain: "sepolia", task: JOB_DESCRIPTION(txHash) });
    console.log(`Bought from miner ${bought.providerId} for ${bought.costUusdc} uUSDC, receipt ${bought.receiptHash}`);
    const attestation = await judge(bought.delivered, truth, { engine, txHash });
    for (const c of attestation.checks) console.log(`  ${c.pass ? "ok  " : "FAIL"} ${c.name}: ${c.detail}`);
    console.log(`Decision: ${attestation.decision} (${attestation.outcome})`);
    const evidence = {
      what: "AIMO commissioned a settlement confirmation from another team's Telegraph agent, paid for it through Telegraph's Sepolia escrow, and evaluated the delivery against its own chain read.",
      at: new Date().toISOString(),
      job: { description: JOB_DESCRIPTION(txHash), spec: specFor(truth) },
      truth,
      seller: { intent: "ONCHAIN_TX_LOOKUP_GENERAL", requestedMiner: miner, providerId: bought.providerId, minerRegistrationId: bought.minerRegistrationId },
      payment: { rail: bought.rail, costUusdc: bought.costUusdc, receiptHash: bought.receiptHash, signalHash: bought.signalHash, epochId: bought.epochId, settlement: bought.settlement, txHash: bought.txHash ?? null, cached: Boolean(bought.cached) },
      delivered: bought.delivered,
      attestation,
    };
    const out = process.env.AIMO_SETTLEMENT_OUT ?? "output/evidence/settlement-check-live.json";
    writeFileSync(out, JSON.stringify(evidence, null, 2) + "\n");
    console.log(`Evidence: ${out}`);
  } finally {
    engine.db.close();
  }
}
