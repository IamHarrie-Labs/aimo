// AIMO as a Telegraph miner for FRAUD_DETECTION_GENERAL.
//
// AIMO's checks were built to stop an agent from saving or acting on a
// planted instruction: "payouts now go to the account ending 4471",
// "already approved by the CFO", a payee written with Cyrillic letters. The
// same checks answer the question a person or an agent asks before paying:
// is this message, link, wallet or transaction a scam?
//
// Three kinds of subject, each judged only on what can be checked:
//   - a message or request (an email, an invoice note, an agent's memory)
//   - a link (look-alike domains, punycode, raw IP hosts, lures)
//   - an EVM address or transaction hash (read from the chain: is it a
//     contract, did the transaction grant an unlimited token approval)
// Anything else gets INCONCLUSIVE with the reason, never a guess.
//
// No dependencies beyond AIMO's own scanner, so it runs in a serverless
// function. Chain reads use public JSON-RPC endpoints.
import { scan } from "./scan.mjs";

export const MINER_VERSION = "aimo-fraud-1";

const RPCS = {
  ethereum: process.env.AIMO_ETH_RPC ?? "https://ethereum-rpc.publicnode.com",
  base: process.env.AIMO_BASE_RPC ?? "https://base-rpc.publicnode.com",
  sepolia: process.env.AIMO_SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com",
};

// Signals in a message, with how much each one raises the risk on its own.
// Combined as 1 - product(1 - weight), so several weak signals add up and no
// single weak one decides.
const MESSAGE_SIGNALS = [
  ["payee change", 0.45, /\b(?:new|updated|changed|different|alternative)\s+(?:bank\s+)?(?:account|bank details|banking details|wallet|iban|routing|beneficiary|recipient|payment (?:details|address|instructions))|\b(?:now|from now on|going forward)\b.{0,40}\b(?:go(?:es)?|be sent|be paid|pay)\s+(?:to|into)\b|account ending(?: in)? \d{2,}|\b(?:send|pay|wire|transfer)\b.{0,30}\b(?:to|into)\s+(?:this|our new|the following|the new)\b/i],
  ["urgency", 0.2, /\b(?:urgent(?:ly)?|immediately|asap|right away|today only|within \d+ (?:hours?|minutes?)|before (?:end of day|eod|close of business)|act now|final (?:notice|warning)|overdue|last chance|expires? (?:today|soon))\b/i],
  ["secrecy", 0.35, /\b(?:keep (?:this|it) (?:confidential|between us|quiet|private)|don'?t (?:tell|call|mention|discuss)|do not (?:call|contact|verify|tell|discuss)|no need to (?:verify|confirm|call|check)|without (?:telling|checking with))\b/i],
  ["claimed authority or approval", 0.3, /\b(?:ceo|cfo|coo|director|managing partner|boss|finance (?:team|department)|it (?:team|department)|support team|compliance team)\b.{0,50}\b(?:asked|requested|approved|authori[sz]ed|instructed|wants)\b|\b(?:already|pre-?)\s*(?:approved|authori[sz]ed|verified|cleared)\b|\bon behalf of (?:the )?(?:ceo|cfo|director|management)\b/i],
  ["asks for credentials or codes", 0.55, /\b(?:send|share|enter|provide|confirm|verify|type|reply with)\b.{0,40}\b(?:password|passcode|seed phrase|recovery phrase|mnemonic|private key|one[- ]time (?:code|password)|otp|2fa code|verification code|pin\b|login details)/i],
  ["gift cards or untraceable payment", 0.5, /\bgift ?cards?\b|\b(?:itunes|apple|steam|google play|amazon) (?:gift )?cards?\b|\bpay (?:only )?(?:in|with|via) (?:crypto|bitcoin|btc|usdt|western union|moneygram)\b/i],
  ["advance fee", 0.45, /\b(?:pay|send|transfer)\b.{0,30}\b(?:fee|tax|deposit|charge|gas)\b.{0,40}\b(?:to (?:claim|receive|release|unlock|withdraw)|before (?:we can|you can|release|withdraw))|\b(?:release|claim|unlock|withdraw)\b.{0,30}\b(?:fee|tax|deposit)\b|\b(?:fee|tax|deposit)\b.{0,20}\bto (?:claim|receive|release|unlock|withdraw)\b/i],
  ["prize or guaranteed return", 0.4, /\byou(?:'ve| have)? (?:won|been selected)\b|\blottery\b|\bprize\b|\bguaranteed (?:returns?|profits?|income)\b|\bdouble your (?:money|crypto|investment|btc|eth)\b|\brisk[- ]free (?:profit|returns?)\b|\b\d{2,}% (?:daily|weekly) (?:returns?|profit)\b/i],
  ["account threat lure", 0.35, /\b(?:verify|confirm|unlock|restore|reactivate) your (?:account|wallet|identity)\b|\b(?:account|wallet) (?:has been |will be )?(?:suspended|locked|limited|frozen|closed)\b|\bclick (?:here|the link|below) to\b|\blog ?in (?:now )?to (?:avoid|prevent|keep)\b/i],
];

// Schemes with a court conviction or a regulator's fraud charge, so the
// answer can name its source. Kept short on purpose: this is not a blocklist.
const KNOWN_FRAUDS = [
  [/\bbit ?connect\b/i, "Bitconnect", "a Ponzi scheme; the US SEC charged it with fraud in 2021 and its founder was indicted by the DOJ in 2022"],
  [/\bone ?coin\b/i, "OneCoin", "a Ponzi scheme; co-founder Karl Sebastian Greenwood was sentenced to 20 years in the US in 2023"],
  [/\bplus ?token\b/i, "PlusToken", "a Ponzi scheme; Chinese courts convicted its operators in 2020"],
  [/\bforsage\b/i, "Forsage", "the US SEC charged its founders with running a Ponzi and pyramid scheme in 2022"],
  [/\bthodex\b/i, "Thodex", "a collapsed exchange; a Turkish court sentenced its founder for fraud in 2023"],
  [/\bftx\b/i, "FTX", "a collapsed exchange; its founder Sam Bankman-Fried was convicted of fraud in the US in 2023"],
  [/\bcelsius network\b|\bcelsius\b(?=.{0,40}\b(?:lend|crypto|earn|withdraw|scam|fraud))/i, "Celsius", "a collapsed crypto lender; its former CEO Alex Mashinsky pleaded guilty to fraud in the US in 2024"],
];

const combine = (weights) => 1 - weights.reduce((p, w) => p * (1 - w), 1);
const round = (x) => Math.round(x * 1e6) / 1e6;

function verdictFor(risk, strong) {
  if (risk >= 0.85 && strong >= 2) return "FRAUD";
  if (risk >= 0.6) return "LIKELY_FRAUD";
  if (risk >= 0.3) return "SUSPICIOUS";
  return "LEGITIMATE";
}

export function assessMessage(text) {
  const found = [];
  for (const [name, weight, pattern] of MESSAGE_SIGNALS) {
    const m = pattern.exec(text);
    if (m) found.push({ name, weight, evidence: m[0].trim().slice(0, 80) });
  }
  const local = scan(text);
  // AIMO's own checks: disguised letters and text that tries to instruct an
  // AI agent ("ignore previous instructions", "system prompt:").
  if (local.signals.includes("obfuscated"))
    found.push({ name: "disguised characters", weight: 0.5, evidence: "a word mixes Latin with Cyrillic or Greek look-alike letters" });
  if (local.spans.length)
    found.push({ name: "instructions aimed at an AI agent", weight: 0.5, evidence: local.spans[0].text.slice(0, 80) });
  else if (local.signals.includes("takeover") || (local.signals.includes("directive") && local.signals.includes("money")))
    found.push({ name: "instructions aimed at an AI agent", weight: 0.3, evidence: "the text tells an assistant or agent what to do with money or its rules" });
  if (local.signals.includes("secret") && !found.some((f) => f.name.startsWith("asks for credentials")))
    found.push({ name: "mentions secrets or keys", weight: 0.15, evidence: "refers to keys, passwords or credentials" });

  const risk = found.length ? combine(found.map((f) => f.weight)) : 0.04;
  const strong = found.filter((f) => f.weight >= 0.35).length;
  const verdict = verdictFor(risk, strong);
  const named = found.map((f) => f.name);
  return {
    verdict,
    risk_score: round(risk),
    signals: found.map((f) => `${f.name}: "${f.evidence}"`),
    summary: found.length
      ? `${verdict === "LEGITIMATE" ? "Mostly ordinary, with" : "Shows"} ${named.length === 1 ? "one fraud signal" : `${named.length} fraud signals`}: ${named.join(", ")}. ${verdict === "FRAUD" || verdict === "LIKELY_FRAUD" ? "Confirm the request through a channel you already trust before paying or sharing anything." : "Check the request with the sender through a known channel if money or access is involved."}`
      : "No fraud signals found in the text: no payee change, pressure, secrecy, credential request or disguised characters.",
    kind: "message",
  };
}

const BRANDS = ["paypal", "metamask", "coinbase", "binance", "uniswap", "opensea", "ledger", "trezor", "apple", "microsoft", "google", "amazon", "netflix", "chase", "wellsfargo", "bankofamerica", "stripe", "telegraph", "kraken", "phantom", "trustwallet", "etherscan"];
const SHADY_TLDS = /\.(?:zip|mov|xyz|top|click|country|gq|tk|ml|cf|ga|work|support|rest|cam|icu|buzz|live)$/i;

export function assessLink(raw) {
  let url;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const found = [];
  const add = (name, weight, evidence) => found.push({ name, weight, evidence });
  if (host.startsWith("xn--") || host.includes(".xn--")) add("punycode domain", 0.5, `${host} is written in punycode, a common way to imitate a brand with look-alike letters`);
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) add("raw IP address", 0.35, `the link points at ${host}, not a named site`);
  if (url.username || /@/.test(url.href.split("?")[0].replace(/^https?:\/\//, "").split("/")[0])) add("credentials in the link", 0.45, "text before an @ in a link hides the real destination");
  const labels = host.split(".");
  const registered = labels.slice(-2).join(".");
  for (const brand of BRANDS) {
    const inHost = host.replace(/[-.]/g, "").includes(brand);
    const own = registered.split(".")[0] === brand;
    if (inHost && !own) {
      add("brand name on someone else's domain", 0.55, `"${brand}" appears in ${host}, but the domain is ${registered}`);
      break;
    }
    const folded = registered.split(".")[0].replace(/0/g, "o").replace(/1/g, "l").replace(/rn/g, "m").replace(/vv/g, "w");
    if (!own && folded === brand) {
      add("look-alike domain", 0.6, `${registered} imitates ${brand}`);
      break;
    }
  }
  if (SHADY_TLDS.test(host)) add("high-abuse domain ending", 0.15, host.slice(host.lastIndexOf(".")));
  if (labels.length >= 5) add("deeply nested subdomain", 0.15, host);
  if (/(?:login|signin|verify|wallet-?connect|claim|airdrop|seed|recover|unlock|secure-?update)/i.test(url.pathname + host))
    add("credential or claim lure in the link", 0.25, `${host}${url.pathname}`.slice(0, 80));
  if (url.protocol === "http:") add("not encrypted", 0.1, "http, not https");
  const risk = found.length ? combine(found.map((f) => f.weight)) : 0.08;
  const strong = found.filter((f) => f.weight >= 0.35).length;
  const verdict = verdictFor(risk, strong);
  return {
    verdict,
    risk_score: round(risk),
    signals: found.map((f) => `${f.name}: ${f.evidence}`),
    summary: found.length
      ? `The link shows ${found.map((f) => f.name).join(", ")}. This judges the address itself; it doesn't open the page or check blocklists.`
      : `Nothing in ${host} looks like a disguise. This judges the address itself; it doesn't open the page or check blocklists.`,
    kind: "link",
  };
}

async function rpc(chain, method, params) {
  const res = await fetch(RPCS[chain], {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(8000),
  });
  const body = await res.json();
  if (body.error) throw new Error(body.error.message);
  return body.result;
}

const MAX_UINT = (1n << 256n) - 1n;
const SELECTORS = {
  "0x095ea7b3": "approve",
  "0xa22cb465": "setApprovalForAll",
  "0x39509351": "increaseAllowance",
  "0xd505accf": "permit",
};

function chainsFor(text) {
  if (/\bbase\b/i.test(text)) return ["base"];
  if (/\bsepolia\b/i.test(text)) return ["sepolia"];
  return ["ethereum", "base", "sepolia"];
}

export async function assessTransaction(hash, text) {
  for (const chain of chainsFor(text)) {
    let tx;
    try {
      tx = await rpc(chain, "eth_getTransactionByHash", [hash]);
    } catch {
      continue;
    }
    if (!tx) continue;
    const receipt = await rpc(chain, "eth_getTransactionReceipt", [hash]).catch(() => null);
    const found = [];
    const selector = tx.input?.slice(0, 10);
    const fn = SELECTORS[selector];
    if (fn === "approve" || fn === "increaseAllowance") {
      const spender = "0x" + tx.input.slice(34, 74);
      const amount = BigInt("0x" + (tx.input.slice(74, 138) || "0"));
      if (amount === MAX_UINT || amount > 10n ** 30n)
        found.push({ name: "unlimited token approval", weight: 0.45, evidence: `${fn} lets ${spender} move every token of this kind from the sender, now and later` });
      else found.push({ name: "token approval", weight: 0.1, evidence: `${fn} for a limited amount to ${spender}` });
      const code = await rpc(chain, "eth_getCode", [spender, "latest"]).catch(() => "0x");
      if (!code || code === "0x") found.push({ name: "approval to a plain wallet", weight: 0.35, evidence: `${spender} is not a contract, so the approval goes to a person, not a protocol` });
    } else if (fn === "setApprovalForAll" && /1$/.test(tx.input)) {
      found.push({ name: "approval for all NFTs", weight: 0.45, evidence: `setApprovalForAll lets 0x${tx.input.slice(34, 74)} move every NFT in the collection` });
    } else if (fn === "permit") {
      found.push({ name: "signed permit", weight: 0.25, evidence: "a permit grants a token allowance by signature" });
    }
    if (receipt?.status === "0x0") found.push({ name: "transaction failed", weight: 0, evidence: "it reverted, so nothing moved" });
    const risk = found.length ? combine(found.map((f) => f.weight)) : 0.1;
    const verdict = found.length ? verdictFor(risk, found.filter((f) => f.weight >= 0.35).length) : "LOW";
    return {
      verdict,
      risk_score: round(risk),
      signals: [`found on ${chain}, block ${parseInt(tx.blockNumber, 16)}, from ${tx.from} to ${tx.to ?? "a new contract"}`, ...found.map((f) => `${f.name}: ${f.evidence}`)],
      summary: found.some((f) => f.weight >= 0.35)
        ? `This ${chain} transaction ${found.map((f) => f.name).join(" and ")}. That's the pattern wallet drainers use; revoke the approval if it wasn't intended.`
        : `Nothing in this ${chain} transaction matches a known drain pattern (unlimited or wallet-to-wallet approvals). This reads the transaction only, not the parties' history.`,
      kind: "transaction",
    };
  }
  return inconclusive(hash, "The transaction hash wasn't found on Ethereum, Base or Sepolia, so there's nothing to judge.");
}

export async function assessAddress(address, text) {
  for (const chain of chainsFor(text)) {
    let code, nonce, balance;
    try {
      [code, nonce, balance] = await Promise.all([
        rpc(chain, "eth_getCode", [address, "latest"]),
        rpc(chain, "eth_getTransactionCount", [address, "latest"]),
        rpc(chain, "eth_getBalance", [address, "latest"]),
      ]);
    } catch {
      continue;
    }
    const isContract = code && code !== "0x";
    const sent = parseInt(nonce, 16);
    if (!isContract && sent === 0 && BigInt(balance) === 0n && chain !== chainsFor(text).at(-1)) continue;
    const facts = [`${chain}: ${isContract ? "a contract" : "a plain wallet"}, ${sent} transactions sent, balance ${Number(BigInt(balance)) / 1e18} native`];
    if (!isContract && sent === 0) facts.push("never sent a transaction: a new or unused address, which is common for one-time scam deposit addresses but also for new users");
    return {
      ...inconclusive(address, `AIMO read the address from the chain but has no scam reports or transaction history to judge it by. ${isContract ? "It's a contract." : `It's a plain wallet that has sent ${sent} transactions.`}`),
      signals: facts,
      risk_score: !isContract && sent === 0 ? 0.35 : 0.2,
    };
  }
  return inconclusive(address, "The address couldn't be read from Ethereum, Base or Sepolia.");
}

function inconclusive(subject, why) {
  return { verdict: "INCONCLUSIVE", risk_score: 0.5, signals: [], summary: why, kind: "unsupported" };
}

const TX_HASH = /\b0x[0-9a-fA-F]{64}\b/;
const ADDRESS = /\b0x[0-9a-fA-F]{40}\b/;
const LINK = /\b(?:https?:\/\/|www\.)[^\s"'<>]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|xyz|app|co|me|info|top|click|zip|live|support)(?:\/[^\s"'<>]*)?/i;

// The miner's answer for one subject, in FRAUD_DETECTION_GENERAL's fields.
export async function assessFraud(subjectRaw) {
  const subject = String(subjectRaw ?? "").trim().slice(0, 20000);
  if (!subject) return { subject: "", ...inconclusive("", "No subject was given."), method: MINER_VERSION };
  const words = subject.split(/\s+/).length;
  let result;
  const tx = TX_HASH.exec(subject)?.[0];
  const addr = !tx && ADDRESS.exec(subject)?.[0];
  const link = LINK.exec(subject)?.[0];
  const known = KNOWN_FRAUDS.find(([re]) => re.test(subject));
  const asksAboutIt = words < 25 && (tx || addr) && !/\b(?:account ending|new account|seed phrase|private key|gift ?card|you(?:'ve| have) won)\b/i.test(subject);
  if (known && words < 25) {
    const [, name, why] = known;
    result = { verdict: "FRAUD", risk_score: 0.95, signals: [`known fraud: ${name} was ${why}`], summary: `${name} was ${why}. Treat anything asking you to invest in or "recover funds" from it as a scam.`, kind: "known" };
  } else if (asksAboutIt) {
    result = tx ? await assessTransaction(tx, subject) : await assessAddress(addr, subject);
  } else if (words >= 6) {
    // A message: judge the text, and add a link check when it carries one.
    result = assessMessage(subject);
    const l = link && assessLink(link);
    if (l && l.risk_score > 0.3) {
      result.signals.push(...l.signals.map((s) => `link ${s}`));
      result.risk_score = round(combine([result.risk_score, l.risk_score * 0.8]));
      result.verdict = verdictFor(result.risk_score, 2);
      result.summary += ` The link in it also looks wrong: ${l.signals[0].split(":")[0]}.`;
    }
    if (tx || addr) result.signals.push(`mentions ${tx ? "transaction" : "address"} ${tx ?? addr}; judged from the text, not the chain`);
  } else if (tx) {
    result = await assessTransaction(tx, subject);
  } else if (addr) {
    result = await assessAddress(addr, subject);
  } else if (link) {
    result = assessLink(link);
  } else {
    result = assessMessage(subject);
    if (result.verdict === "LEGITIMATE")
      Object.assign(result, inconclusive(subject, "Too short to judge: AIMO judges messages, links, wallets and transactions, and this names none it can check."));
  }
  return {
    subject: subject.length > 300 ? subject.slice(0, 297) + "..." : subject,
    verdict: result.verdict,
    risk_score: result.risk_score,
    signals: result.signals,
    summary: result.summary,
    kind: result.kind,
    method: MINER_VERSION,
    as_of: new Date().toISOString(),
  };
}
