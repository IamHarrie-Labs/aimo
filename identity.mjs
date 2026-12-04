// ERC-8004 "Trustless Agents" identity checks for agent commerce.
//
// Under ERC-8004 each agent is an ERC-721 token in an Identity Registry. The
// token id is the agentId, ownerOf() is the agent's owner, getAgentWallet()
// is the address the agent says it's paid at, and tokenURI() points to a
// registration file that names the agent and lists the registries it is
// registered in.
//
// AIMO uses this to answer one question before it signs a payment approval:
// is the address I'm about to pay the wallet that this registered agent
// published? The answer comes from the chain, not from what the provider
// agent says about itself.
//
//   node identity.mjs <agentId> [provider address]   # live read on Sepolia
import { pathToFileURL } from "node:url";

// Sepolia deployment from the erc-8004-contracts README (commit b9e466c).
export const IDENTITY_REGISTRY = "0x8004A818BFB912233c491871b3d84c89A494BD9e";
export const REGISTRY_CHAIN_ID = 11155111;
export const REGISTRY_REF = `eip155:${REGISTRY_CHAIN_ID}:${IDENTITY_REGISTRY}`;
const ZERO = "0x0000000000000000000000000000000000000000";
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const lower = (a) => String(a ?? "").toLowerCase();

// Reads one agent from the registry. Returns what the chain and the
// registration file say, without judging it; checkIdentity() judges.
export function erc8004Resolver({
  rpc = process.env.SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com",
  registry = IDENTITY_REGISTRY,
  chainId = REGISTRY_CHAIN_ID,
  fetchFile = defaultFetch,
} = {}) {
  let client;
  const abi = [
    "function ownerOf(uint256 agentId) view returns (address)",
    "function tokenURI(uint256 agentId) view returns (string)",
    "function getAgentWallet(uint256 agentId) view returns (address)",
  ];
  return async (agentId) => {
    if (!/^\d+$/.test(String(agentId))) throw new Error("agentId must be a whole number");
    if (!client) {
      const { createPublicClient, http, parseAbi } = await import("viem");
      const { sepolia } = await import("viem/chains");
      client = { rpc: createPublicClient({ chain: sepolia, transport: http(rpc) }), abi: parseAbi(abi) };
    }
    const read = (functionName) =>
      client.rpc.readContract({ address: registry, abi: client.abi, functionName, args: [BigInt(agentId)] });
    let owner;
    try {
      owner = await read("ownerOf");
    } catch {
      return { agentId: String(agentId), registry: `eip155:${chainId}:${registry}`, registered: false };
    }
    const [uri, agentWallet] = await Promise.all([read("tokenURI"), read("getAgentWallet").catch(() => ZERO)]);
    let file = null;
    let fileError = null;
    try {
      file = await fetchFile(uri);
    } catch (error) {
      fileError = error.message;
    }
    return {
      agentId: String(agentId),
      registry: `eip155:${chainId}:${registry}`,
      registered: true,
      owner,
      agentWallet,
      uri,
      file,
      fileError,
    };
  };
}

async function defaultFetch(uri) {
  if (uri.startsWith("data:application/json")) {
    const body = uri.slice(uri.indexOf(",") + 1);
    return JSON.parse(uri.includes(";base64,") ? Buffer.from(body, "base64").toString("utf8") : decodeURIComponent(body));
  }
  const url = uri.startsWith("ipfs://") ? `https://ipfs.io/ipfs/${uri.slice(7)}` : uri;
  if (!/^https:\/\//.test(url)) throw new Error(`registration file URI not fetchable: ${uri.slice(0, 60)}`);
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`registration file returned HTTP ${res.status}`);
  const text = await res.text();
  if (text.length > 200000) throw new Error("registration file too large");
  return JSON.parse(text);
}

// The address an agent is paid at: its published agentWallet, or its owner
// when it hasn't set one.
export const payoutAddress = (resolved) =>
  resolved.agentWallet && lower(resolved.agentWallet) !== ZERO ? resolved.agentWallet : resolved.owner;

// Judges a resolved identity against the provider address a job would pay.
// Every check is kept, so the reason for a refusal is on record.
export function checkIdentity(resolved, provider) {
  const checks = [];
  const add = (name, pass, detail) => checks.push({ name, pass, detail });
  add("agent is registered", Boolean(resolved?.registered), resolved?.registered ? `agent ${resolved.agentId} in ${resolved.registry}` : `no agent ${resolved?.agentId} in the registry`);
  if (resolved?.registered) {
    const payTo = payoutAddress(resolved);
    add(
      "provider is the agent's wallet",
      ADDRESS.test(String(provider)) && lower(provider) === lower(payTo),
      `job pays ${provider ?? "nobody"}, agent ${resolved.agentWallet && lower(resolved.agentWallet) !== ZERO ? "wallet" : "owner"} is ${payTo}`,
    );
    const file = resolved.file;
    add("registration file readable", Boolean(file), file ? resolved.uri : resolved.fileError ?? "no file");
    if (file) {
      const links = Array.isArray(file.registrations) &&
        file.registrations.some((r) => String(r.agentId) === String(resolved.agentId) && lower(r.agentRegistry) === lower(resolved.registry));
      add("file links back to this agentId", links, links ? `${resolved.registry} #${resolved.agentId}` : "the file doesn't list this registry and agentId, so it may belong to another agent");
      add("agent is active", file.active !== false, file.active === false ? "file says active: false" : "active");
    }
  }
  const failed = checks.filter((c) => !c.pass);
  return {
    verified: failed.length === 0,
    agentId: resolved?.agentId,
    registry: resolved?.registry,
    name: resolved?.file?.name ?? null,
    payTo: resolved?.registered ? payoutAddress(resolved) : null,
    checks,
    reason: failed.length ? failed.map((c) => `${c.name}: ${c.detail}`).join("; ") : "verified",
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [agentId, provider] = process.argv.slice(2);
  if (agentId === "--evidence") {
    // Live cases against the Sepolia registry, written as evidence.
    const resolve = erc8004Resolver();
    const cases = [
      ["Truvian, paid at its own wallet", "11510", null],
      ["someone claiming to be Truvian, paid elsewhere", "11510", "0x0EF7DD37264cf34277dd50c7C075a053E0639753"],
      ["Paydate, paid at its own wallet", "11506", null],
      ["an agentId nobody registered", "99999999", "0x0EF7DD37264cf34277dd50c7C075a053E0639753"],
    ];
    const out = [];
    for (const [label, id, to] of cases) {
      const r = await resolve(id);
      const result = checkIdentity(r, to ?? (r.registered ? payoutAddress(r) : null));
      out.push({ case: label, agentId: id, provider: to ?? result.payTo, owner: r.owner ?? null, agentWallet: r.agentWallet ?? null, uri: r.uri ?? null, ...result });
      console.log(`${result.verified ? "verified" : "refused "}  ${label}: ${result.reason}`);
    }
    const { writeFileSync } = await import("node:fs");
    writeFileSync("output/evidence/erc8004-live.json", JSON.stringify({ registry: REGISTRY_REF, at: new Date().toISOString(), cases: out }, null, 2) + "\n");
    console.log("Evidence: output/evidence/erc8004-live.json");
    process.exit(0);
  }
  if (!agentId) {
    console.error("usage: node identity.mjs <agentId> [provider address]");
    process.exit(2);
  }
  const resolved = await erc8004Resolver()(agentId);
  const result = checkIdentity(resolved, provider ?? payoutAddress(resolved));
  console.log(JSON.stringify({ resolved: { ...resolved, file: resolved.file && { name: resolved.file.name, active: resolved.file.active, registrations: resolved.file.registrations } }, result }, null, 2));
}
