// Checks a configuration against docs/mainnet-readiness.md before it is
// trusted with money. Prints PASS / WARN / FAIL per item and exits non-zero
// if anything fails for the selected network.
//   npm run readiness                 checks the current .env (Sepolia by default)
//   npm run readiness -- --offline    skips the RPC and node calls
//   AIMO_NETWORK=mainnet npm run readiness
// It never signs, pays or prints secrets.
import { createPublicClient, http } from "viem";
import { DatabaseSync } from "node:sqlite";
import { loadNetwork } from "./network.mjs";
import { telegraphReviewer } from "./reviewer.mjs";

export async function readiness(env = process.env, { offline = false } = {}) {
  const rows = [];
  const add = (status, item, detail) => rows.push({ status, item, detail });
  let net;
  try {
    net = loadNetwork(env);
    add(
      "PASS",
      "Network settings",
      `${net.label} (${net.chain}), USDC ${net.asset}, receiver ${net.receiver}`,
    );
  } catch (error) {
    add("FAIL", "Network settings", error.message);
    return { network: env.AIMO_NETWORK ?? "sepolia", ready: false, rows };
  }
  const real = !net.testnet;

  if (offline) add("WARN", "RPC chain id", "skipped (--offline)");
  else
    try {
      const id = await createPublicClient({
        chain: net.viemChain,
        transport: http(net.rpc),
      }).getChainId();
      add(
        id === net.chainId ? "PASS" : "FAIL",
        "RPC chain id",
        `RPC reports ${id}, expected ${net.chainId}`,
      );
    } catch (error) {
      add(
        "FAIL",
        "RPC chain id",
        `RPC unreachable: ${error.shortMessage ?? error.message}`,
      );
    }
  if (
    real &&
    /publicnode|llamarpc|cloudflare-eth|ankr\.com\/eth$/.test(net.rpc)
  )
    add(
      "FAIL",
      "Trusted RPC",
      "a public RPC is configured; use an authenticated endpoint you trust",
    );
  else
    add(
      "PASS",
      "Trusted RPC",
      real ? "custom RPC set" : "public RPC is acceptable for test USDC",
    );

  if (offline) add("WARN", "Telegraph node", "skipped (--offline)");
  else
    try {
      const r = await fetch(net.node + "/engine/v1/intents", {
        signal: AbortSignal.timeout(8000),
      });
      add(
        r.status < 500 ? "PASS" : "FAIL",
        "Telegraph node",
        `${net.node} answered ${r.status}`,
      );
    } catch (error) {
      add(
        "FAIL",
        "Telegraph node",
        `${net.node} unreachable: ${error.message}`,
      );
    }

  const perReview = BigInt(env.MAX_REVIEW_UUSDC ?? "30000");
  const daily = BigInt(env.DAILY_REVIEW_UUSDC ?? "1000000");
  add(
    perReview <= 100000n ? "PASS" : real ? "FAIL" : "WARN",
    "Per-review cap",
    `${Number(perReview) / 1e6} USDC (limit 0.10)`,
  );
  add(
    daily <= 10000000n ? "PASS" : real ? "FAIL" : "WARN",
    "Daily review cap",
    `${Number(daily) / 1e6} USDC (limit 10)`,
  );

  const mode = env.WALLET_MODE ?? "simulation";
  if (mode === "simulation")
    add("PASS", "Transfer mode", "simulation: no real transfers");
  else if (mode === "testnet" && !real)
    add("PASS", "Transfer mode", "testnet transfers of test USDC only");
  else
    add(
      "FAIL",
      "Transfer mode",
      `WALLET_MODE=${mode} is not allowed on ${net.label}; real transfers need a smart-account spending limit first`,
    );

  if (!env.EVM_PRIVATE_KEY)
    add("PASS", "Signing key", "no raw key in the environment");
  else if (real)
    add(
      "FAIL",
      "Signing key",
      "a raw private key is in the environment; mainnet needs a KMS or hardware wallet",
    );
  else
    add(
      "WARN",
      "Signing key",
      "raw burner key in .env; fine for test USDC only",
    );

  const reviewMode = env.AIMO_REVIEW_MODE ?? "dual";
  add(
    reviewMode === "dual" ? "PASS" : "WARN",
    "Second reviewer",
    reviewMode === "dual"
      ? "dual review: a second provider checks unsure or high-stakes notes"
      : "single provider only",
  );
  const providers = telegraphReviewer(new DatabaseSync(":memory:"), {
    ...env,
    EVM_PRIVATE_KEY: undefined,
  }).providers;
  add(
    providers.primary.length > 1 ? "PASS" : real ? "FAIL" : "WARN",
    "Backup providers",
    providers.primary.length > 1
      ? `primary reviewers tried in order: ${providers.primary.join(", ")}`
      : `one primary reviewer (${providers.primary[0]}); add backups with AIMO_PRIMARY`,
  );
  add(
    real ? "FAIL" : "WARN",
    "Mainnet benchmark",
    "the v2 benchmark has only been run against Sepolia providers",
  );

  return {
    network: net.name,
    ready: !rows.some((r) => r.status === "FAIL"),
    rows,
  };
}

if (process.argv[1]?.endsWith("readiness.mjs")) {
  const result = await readiness(process.env, {
    offline: process.argv.includes("--offline"),
  });
  if (process.argv.includes("--json"))
    console.log(JSON.stringify(result, null, 2));
  else {
    for (const r of result.rows)
      console.log(`${r.status.padEnd(5)} ${r.item.padEnd(18)} ${r.detail}`);
    console.log(
      `\n${result.ready ? "Ready" : "Not ready"} for ${result.network}.`,
    );
  }
  process.exitCode = result.ready ? 0 : 1;
}
