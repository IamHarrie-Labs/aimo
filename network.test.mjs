import { test } from "node:test";
import assert from "node:assert/strict";
import { loadNetwork } from "./network.mjs";
import { readiness } from "./readiness.mjs";

const mainnetEnv = {
  AIMO_NETWORK: "mainnet",
  AIMO_ALLOW_MAINNET: "yes",
  RPC_URL: "https://rpc.example.org",
  TELEGRAPH_NODE: "https://node.example.org",
  TELEGRAPH_RECEIVER: "0x1111111111111111111111111111111111111111",
};

test("Sepolia is the default and mainnet stays locked until set explicitly", () => {
  const net = loadNetwork({});
  assert.equal(net.chain, "eip155:11155111");
  assert.equal(net.asset, "0xcc194e1a843B658526D0D5C431f670028582Ae17");
  assert.equal(net.receiver, "0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b");
  assert.throws(
    () => loadNetwork({ AIMO_NETWORK: "mainnet" }),
    /Mainnet is locked/,
  );
  assert.throws(
    () => loadNetwork({ ...mainnetEnv, AIMO_ALLOW_MAINNET: undefined }),
    /AIMO_ALLOW_MAINNET/,
  );
  const main = loadNetwork(mainnetEnv);
  assert.equal(main.chainId, 1);
  assert.equal(main.receiver, mainnetEnv.TELEGRAPH_RECEIVER);
  assert.throws(
    () => loadNetwork({ ...mainnetEnv, RPC_URL: "http://rpc.example.org" }),
    /HTTPS/,
  );
  assert.throws(() => loadNetwork({ AIMO_NETWORK: "base" }), /Unknown/);
});

test("readiness passes the Sepolia defaults and blocks unsafe mainnet setups", async () => {
  const test = await readiness({}, { offline: true });
  assert.equal(test.ready, true);
  const main = await readiness(
    { ...mainnetEnv, EVM_PRIVATE_KEY: "0x1", WALLET_MODE: "testnet" },
    { offline: true },
  );
  assert.equal(main.ready, false);
  const failed = main.rows
    .filter((r) => r.status === "FAIL")
    .map((r) => r.item);
  for (const item of ["Signing key", "Transfer mode", "Backup providers"])
    assert.ok(failed.includes(item), item);
});
