// Network settings in one place. Sepolia is the default and needs no
// configuration. Mainnet is a separate profile that stays locked until every
// value that matters for real money is set explicitly: nothing for mainnet is
// taken from a default, a public RPC or a payment challenge.
//
//   AIMO_NETWORK=sepolia   (default)
//   AIMO_NETWORK=mainnet   needs AIMO_ALLOW_MAINNET=yes, RPC_URL,
//                          TELEGRAPH_NODE and TELEGRAPH_RECEIVER
import { sepolia, mainnet } from "viem/chains";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

const PROFILES = {
  sepolia: {
    name: "sepolia",
    label: "Ethereum Sepolia testnet",
    testnet: true,
    viemChain: sepolia,
    chainId: 11155111,
    chain: "eip155:11155111",
    // Telegraph's test USDC and escrow receiver on Sepolia.
    asset: "0xcc194e1a843B658526D0D5C431f670028582Ae17",
    receiver: "0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b",
    rpc: "https://ethereum-sepolia-rpc.publicnode.com",
    node: "https://devnode.telegraphprotocol.com",
    explorer: "https://sepolia.etherscan.io",
  },
  mainnet: {
    name: "mainnet",
    label: "Ethereum mainnet",
    testnet: false,
    viemChain: mainnet,
    chainId: 1,
    chain: "eip155:1",
    // Circle's USDC on Ethereum. The Telegraph receiver, node and RPC have
    // no defaults on purpose: they must come from Telegraph's own published
    // docs and an RPC the operator trusts.
    asset: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    receiver: null,
    rpc: null,
    node: null,
    explorer: "https://etherscan.io",
  },
};

export function loadNetwork(env = process.env) {
  const name = (env.AIMO_NETWORK ?? "sepolia").toLowerCase();
  const base = PROFILES[name];
  if (!base)
    throw new Error(`Unknown AIMO_NETWORK "${name}" (use sepolia or mainnet)`);
  const net = {
    ...base,
    receiver: env.TELEGRAPH_RECEIVER ?? base.receiver,
    rpc: env.RPC_URL ?? env.SEPOLIA_RPC_URL ?? base.rpc,
    node: env.TELEGRAPH_NODE ?? base.node,
  };
  if (!net.testnet) {
    const missing = [];
    if (env.AIMO_ALLOW_MAINNET !== "yes")
      missing.push("AIMO_ALLOW_MAINNET=yes");
    if (!env.RPC_URL) missing.push("RPC_URL");
    if (!env.TELEGRAPH_NODE) missing.push("TELEGRAPH_NODE");
    if (!env.TELEGRAPH_RECEIVER) missing.push("TELEGRAPH_RECEIVER");
    if (missing.length)
      throw new Error(
        `Mainnet is locked. Set ${missing.join(", ")} explicitly.`,
      );
  }
  if (!ADDRESS.test(net.asset) || !ADDRESS.test(net.receiver ?? ""))
    throw new Error("Network asset and receiver must be 0x addresses");
  for (const url of [net.rpc, net.node])
    if (new URL(url).protocol !== "https:")
      throw new Error("RPC and Telegraph node must use HTTPS");
  return Object.freeze(net);
}
