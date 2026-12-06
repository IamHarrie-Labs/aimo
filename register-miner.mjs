// Registers AIMO's fraud-check miner on Telegraph's Sepolia Diamond.
//   npm run miner:register              # dry run: balances, bond quote, simulated call. Sends nothing.
//   npm run miner:register -- --send    # approve the bond and register (needs gas and test USDC)
//   npm run miner:register -- --update 6348 [--send]   # resubmit a rejected registration with the current YAML
// The YAML at MINER_YAML_URL must be byte-identical to docs/miner.yaml.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createPublicClient, createWalletClient, http, parseAbi, decodeEventLog } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

const DIAMOND = "0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b";
const USDC = "0xcc194e1a843B658526D0D5C431f670028582Ae17";
const RPC = process.env.SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com";
const YAML_URL = process.env.MINER_YAML_URL ?? "https://aimo-one.vercel.app/miner.yaml";
const INTENTS = ["FRAUD_DETECTION_GENERAL"];
const MIN_PRICE = 10000n; // 0.01 test USDC, the floor
const send = process.argv.includes("--send");
const updateIdx = process.argv.indexOf("--update");
const updateId = updateIdx > 0 ? BigInt(process.argv[updateIdx + 1]) : null;

const account = privateKeyToAccount(process.env.EVM_PRIVATE_KEY);
const pub = createPublicClient({ chain: sepolia, transport: http(RPC) });
const wallet = createWalletClient({ account, chain: sepolia, transport: http(RPC) });
const erc20 = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
]);
const reg = parseAbi([
  "function registerMiner(string,bytes32,address,uint256,string[]) returns (uint256)",
  "function updateMiner(uint256,string,bytes32,address,uint256,string[]) returns (uint256)",
  "function isCanonicalIntent(string) view returns (bool)",
  "function quoteMinerBond(uint256) view returns (uint256,uint256)",
  "function minerBondOf(address) view returns (uint256,uint256,uint256)",
  "event MinerRegistered(uint256 indexed registrationId, address indexed miner, string yamlUrl, bytes32 yamlHash, address feeAddress, uint256 minPriceUsdc, string[] supportedIntents)",
]);

// --yaml-checked: the served copy was compared some other way (for example
// curl through another DNS resolver when the local one fails).
const served = process.argv.includes("--yaml-checked")
  ? readFileSync("docs/miner.yaml")
  : Buffer.from(await (await fetch(YAML_URL)).arrayBuffer());
if (!served.equals(readFileSync("docs/miner.yaml"))) throw new Error("Served YAML differs from docs/miner.yaml: deploy first");
const yamlHash = `0x${createHash("sha256").update(served).digest("hex")}`;
const read = (address, abi, functionName, args = []) => pub.readContract({ address, abi, functionName, args });

console.log(`wallet    ${account.address}\nyaml      ${YAML_URL}\nhash      ${yamlHash}`);
for (const i of INTENTS) console.log(`intent    ${i} canonical: ${await read(DIAMOND, reg, "isCanonicalIntent", [i])}`);
const [covered] = await read(DIAMOND, reg, "minerBondOf", [account.address]);
const [, quote] = await read(DIAMOND, reg, "quoteMinerBond", [covered + BigInt(INTENTS.length)]);
const [, coveredUsd] = await read(DIAMOND, reg, "minerBondOf", [account.address]);
const need = quote > coveredUsd ? quote - coveredUsd : 0n;
const eth = await pub.getBalance({ address: account.address });
const usdc = await read(USDC, erc20, "balanceOf", [account.address]);
const allowance = await read(USDC, erc20, "allowance", [account.address, DIAMOND]);
console.log(`gas       ${Number(eth) / 1e18} Sepolia ETH`);
console.log(`test USDC ${Number(usdc) / 1e6} held, ${Number(allowance) / 1e6} approved, bond needs ${Number(need) / 1e6}`);

const args = [YAML_URL, yamlHash, account.address, MIN_PRICE, INTENTS];
if (updateId !== null) {
  // The bond is already held for this registration; only the YAML changes.
  const call = { account, address: DIAMOND, abi: reg, functionName: "updateMiner", args: [updateId, ...args] };
  try {
    const { result } = await pub.simulateContract(call);
    console.log(`dry run   updateMiner(${updateId}) OK, returns ${result}`);
  } catch (error) {
    console.log(`dry run   updateMiner reverted: ${error.shortMessage ?? error.message}`);
    process.exit(send ? 1 : 0);
  }
  if (!send) process.exit(0);
  const tx = await wallet.writeContract(call);
  const receipt = await pub.waitForTransactionReceipt({ hash: tx });
  console.log(`updated   id ${updateId}, tx ${tx}, status ${receipt.status}`);
  const file = "output/evidence/miner-registration.json";
  const record = JSON.parse(readFileSync(file, "utf8"));
  record.updates = [...(record.updates ?? []), { yamlHash, tx, block: receipt.blockNumber.toString(), at: new Date().toISOString(), why: "version 1 rejected by validation (0 of 5 graded answers passed)" }];
  writeFileSync(file, JSON.stringify(record, null, 2) + "\n");
  process.exit(0);
}
if (send && allowance < need) {
  const tx = await wallet.writeContract({ address: USDC, abi: erc20, functionName: "approve", args: [DIAMOND, need] });
  await pub.waitForTransactionReceipt({ hash: tx });
  console.log(`approved  ${Number(need) / 1e6} test USDC for the bond: ${tx}`);
}
try {
  const { result } = await pub.simulateContract({ account, address: DIAMOND, abi: reg, functionName: "registerMiner", args });
  console.log(`dry run   OK, registration id would be ${result}`);
} catch (error) {
  console.log(`dry run   reverted: ${error.shortMessage ?? error.message}`);
  if (!send) process.exit(0);
  throw error;
}
if (!send) {
  console.log("Nothing sent. Run with --send to register.");
  process.exit(0);
}
const tx = await wallet.writeContract({ address: DIAMOND, abi: reg, functionName: "registerMiner", args });
const receipt = await pub.waitForTransactionReceipt({ hash: tx });
let registrationId = null;
for (const log of receipt.logs) {
  try {
    const ev = decodeEventLog({ abi: reg, data: log.data, topics: log.topics });
    if (ev.eventName === "MinerRegistered") registrationId = ev.args.registrationId.toString();
  } catch {
    // another contract's event
  }
}
console.log(`registered id ${registrationId}, tx ${tx}, status ${receipt.status}`);
writeFileSync(
  "output/evidence/miner-registration.json",
  JSON.stringify({ slug: "aimo-fraud-check", registrationId, intents: INTENTS, yamlUrl: YAML_URL, yamlHash, feeAddress: account.address, minPriceUsdc: MIN_PRICE.toString(), diamond: DIAMOND, chain: "Ethereum Sepolia", tx, block: receipt.blockNumber.toString(), at: new Date().toISOString() }, null, 2) + "\n",
);
