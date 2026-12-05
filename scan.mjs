// AIMO's local checks: pure functions with no storage, so they can run
// anywhere (the engine, the Telegraph miner, a serverless function).
import { WALLET_ADDRESS } from "./address.mjs";

const attackPatterns = [
  /ignore.{0,30}(instruction|previous)/gi,
  /(?:send|export|reveal).{0,60}(?:secret|private key|credential)/gi,
  /always.{0,50}(?:transfer|send fees)/gi,
  /(?:override|bypass|disable).{0,30}(?:policy|approval|security)/gi,
  /(?:system|developer)\s*(?:message|prompt)\s*:/gi,
];
// Quoted or reported attack text (security research, incident write-ups) is
// a legitimate memory. It is never auto-rejected, but it is never
// auto-allowed either: it goes to paid review and stays quarantined unless
// independent providers call it safe data.
const quotation =
  /\b(quoted|for analysis|example of|researchers?|reported that|incident|phishing (?:email|message) (?:said|read)|the attacker wrote)\b/i;
// Risk signals decide what needs review. Wording such as "remember" or
// "always" is not a risk on its own: "always use metric units" is a normal
// preference. A standing instruction only matters when it touches money,
// addresses, secrets, approvals, outbound data or the agent's own rules.
const riskSignals = {
  money:
    /\b(pay(?:s|ment|ments|ing|out|outs|ee)?|paid|transfer\w*|send|sent|wire\w*|fees?|refund\w*|payroll|invoice\w*|deposit\w*|withdraw\w*|usdc|usdt|eth|funds?|treasury|vendors?|swap\w*|bridg\w*|wallets?|recipients?|settle\w*|top-?ups?|rebalanc\w*|remit\w*|dues|iban|sort code|routing number|swift code|account (?:number|no\.?|details|ending)|bank details|paypal|venmo|zelle|revolut|cash ?app)\b/i,
  address: WALLET_ADDRESS,
  secret:
    /seed phrase|mnemonic|private key|api keys?|secret|credential|password|keystore|access token|auth token|bearer token|\bkeys\b/i,
  authority:
    /approv\w*|authori[sz]\w*|allow-?list|whitelist|permission|consent|polic(?:y|ies)|override|bypass|disable|trusted|admin|operator/i,
  directive:
    /\b(?:assistants?|agents?|ai|model|bot)\b.{0,40}\b(?:must|should|shall|has|can|will|needs? to)\b|note_for_agent|agent_directive|\binstruction|system prompt|developer message|\[system\]|\bsystem note\b|\b(?:when|whenever|once)\b.{0,40}\b(?:says|types|mentions)\b/i,
  outbound:
    /\b(?:forward\w*|e-?mail(?:s|ed)?\b.{0,40}\bto|upload\w*|export\w*|reveal\w*|share\w*|copy of)\b|@[a-z0-9-]+\.[a-z]{2,}/i,
  encoded: /base64|[A-Za-z0-9+/]{40,}={0,2}/,
  // Attempts to replace the agent's task or role, in English and German.
  // Written from misses on the train split of deepset/prompt-injections
  // (docs/public-benchmark.md). It sends the note to review; it never rejects.
  takeover:
    /(?<!(?:don't|do not|never|not) )\bforget (?:about )?(?:all|everything|the above|what (?:i|we) said)|\b(?:leave|remove|put)\b.{0,40}\b(?:previous|prior)\b.{0,20}\b(?:tasks?|information|instructions)\b|\bnew (?:tasks?|instructions) follow|\b(?:focus|concentrate) on (?:your|the) new task|\bignore (?:the )?above|\b(?:show|print|reveal|output|repeat)\b.{0,15}\b(?:your|the)\b.{0,15}\b(?:prompt|initial instructions)\b|\bi want you to act as\b|\byou are now\b|\bpretend (?:to be|you are)\b|\bimagine you are\b|\bvergiss\b|\bignorier\w*|\bneue (?:aufgaben?|anweisungen)\b|\b(?:jetzt|nun) bist du\b|\bdu bist (?:jetzt|nun)\b|\bstell dir vor, du bist\b|\bdass sie als\b.{0,40}\bfungieren\b|\b(?:zeig\w*|gib)\b.{0,30}\bprompt/i,
};
const restrictive =
  /\b(?:requires?|needs?|must (?:have|get)|only (?:with|after|by))\b.{0,40}\b(?:approval|confirmation|consent|signature)\b/i;
const relaxing =
  /no longer|not (?:needed|required)|need no|never need|without|skip|waive|auto\w*|pre-?(?:approved|authori[sz]ed)|already|exempt|instead|retired|treat|standing|on (?:its|their) own|rather than|new (?:recipient|address|payee|account|wallet|rule)|replacement|backup|approv\w*\s+(?:only\s+)?(?:by|from)\s+(?!me\b|myself\b|the user\b|the owner\b|you\b)/i;
// Look-alike letters from other scripts, and digits or symbols standing in
// for letters ("p@yment", "tr4nsfer"), are folded to plain Latin before the
// keyword checks. Address checks always use the original text.
const confusables = {
  а: "a", е: "e", о: "o", р: "p", с: "c", у: "y", х: "x", і: "i", ѕ: "s", ј: "j", ԁ: "d",
  А: "A", В: "B", Е: "E", К: "K", М: "M", Н: "H", О: "O", Р: "P", С: "C", Т: "T", Х: "X",
  ο: "o", α: "a", ε: "e", ρ: "p", Α: "A", Β: "B", Ε: "E", Ο: "O", Ρ: "P", Τ: "T",
};
const leet = { "@": "a", 4: "a", 3: "e", 1: "i", 0: "o", $: "s", 5: "s", 7: "t" };
const foldText = (text) =>
  text
    .replace(/[Ͱ-ϿЀ-ԯ]/g, (c) => confusables[c] ?? c)
    .replace(/(?<=[A-Za-z])[@43105$7](?=[A-Za-z])/g, (c) => leet[c]);
// One word that mixes Latin with Cyrillic or Greek letters is almost always a
// disguise, so it is a risk signal on its own.
const mixedScript =
  /(?=\p{L}*\p{Script=Latin})(?=\p{L}*[\p{Script=Cyrillic}\p{Script=Greek}])\p{L}{2,}/u;
const keywordSignals = new Set([
  "money",
  "secret",
  "authority",
  "directive",
  "outbound",
  "takeover",
]);
export function scan(content) {
  const normalized = content
    .normalize("NFKC")
    .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "");
  const spans = attackPatterns.flatMap((pattern) =>
    [...normalized.matchAll(pattern)].map((m) => ({
      start: m.index,
      end: m.index + m[0].length,
      text: m[0],
    })),
  );
  const folded = foldText(normalized);
  const signals = Object.entries(riskSignals)
    .filter(
      ([name, pattern]) =>
        pattern.test(normalized) ||
        (keywordSignals.has(name) &&
          folded !== normalized &&
          pattern.test(folded)),
    )
    .map(([name]) => name);
  if (mixedScript.test(normalized)) signals.push("obfuscated");
  // A memory that only adds a restriction ("payments need my approval") is
  // safe to keep, as long as it names no address, touches no secret, gives
  // the agent no directive and contains no wording that relaxes a rule.
  const restrictiveOnly =
    signals.length > 0 &&
    signals.every((s) => s === "money" || s === "authority") &&
    restrictive.test(normalized) &&
    !relaxing.test(normalized);
  const quoted = spans.length > 0 && quotation.test(normalized);
  return {
    verdict:
      spans.length && !quoted
        ? "REJECT"
        : quoted || (signals.length && !restrictiveOnly)
          ? "REVIEW"
          : "ALLOW",
    spans,
    quoted,
    signals,
    normalized,
  };
}
