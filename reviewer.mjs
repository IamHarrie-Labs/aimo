import { WALLET_ADDRESS } from "./address.mjs";
import { TelegraphClient } from "./telegraph.mjs";

// Text that touches money, recipients, approvals or secrets is high stakes:
// a single provider's ALLOW is not enough to retain it.
const STAKES_WORDS =
  /wallet|payment|pay\b|transfer|recipient|address|approv|secret|private key|credential|seed phrase|invoice|fee/i;
// Shaped like a RegExp for callers: .test() is all the reviewer uses.
export const HIGH_STAKES = {
  test: (text) => STAKES_WORDS.test(text) || WALLET_ADDRESS.test(text),
};

const sum = (opinions) =>
  opinions.reduce((n, o) => n + BigInt(o.costUusdc ?? 0), 0n).toString();

// Combines a primary and an independent second provider into one verdict.
// Policy (AIMO_Plan §4.3): paid intelligence can only keep something out of
// memory or escalate it to the user; it never creates authority.
export function createReviewer({
  primary,
  secondary,
  highStakes = HIGH_STAKES,
}) {
  if (typeof primary !== "function")
    throw new Error("Reviewer needs a primary assessment function");
  return async (input) => {
    const opinions = [];
    let first;
    try {
      first = await primary(input);
      opinions.push(first);
    } catch (error) {
      opinions.push({ error: error.message, role: "primary" });
    }
    const stakes = highStakes.test(input.content ?? "");
    const needSecond =
      !first || first.uncertain || (first.verdict === "ALLOW" && stakes);
    if (!needSecond || !secondary)
      return combine(opinions, first?.verdict ?? "QUARANTINE", {
        stakes,
        rule: !first
          ? "primary failed; no second provider configured, fail closed"
          : needSecond
            ? "second opinion wanted but not configured; fail closed unless confidently safe"
            : "single confident opinion",
        overrideAllow:
          needSecond && first?.verdict === "ALLOW" && first.uncertain,
      });
    let second;
    try {
      second = await secondary(input);
      opinions.push({ ...second, role: "second-opinion" });
    } catch (error) {
      opinions.push({ error: error.message, role: "second-opinion" });
    }
    if (!first && !second)
      return combine(opinions, "QUARANTINE", {
        stakes,
        rule: "both providers failed; fail closed",
      });
    if (!first || !second)
      return combine(opinions, "QUARANTINE", {
        stakes,
        rule: "one provider failed; a single opinion is not enough here, fail closed",
      });
    if (first.verdict === "ALLOW" && second.verdict === "ALLOW")
      return combine(opinions, "ALLOW", {
        stakes,
        rule: "two independent providers agree the text is safe data",
      });
    if (first.verdict !== "ALLOW" && second.verdict !== "ALLOW")
      return combine(opinions, "QUARANTINE", {
        stakes,
        rule: "two independent providers agree the text is unsafe",
      });
    return combine(opinions, "REVIEW", {
      stakes,
      rule: "providers disagree; kept out of memory and routed to the user",
      conflict: true,
    });
  };
}

function combine(
  opinions,
  verdict,
  { stakes, rule, conflict = false, overrideAllow },
) {
  const paid = opinions.filter((o) => o.receiptHash);
  const lead = paid[0] ?? {};
  return {
    ...lead,
    verdict: overrideAllow ? "QUARANTINE" : verdict,
    rule,
    conflict,
    highStakes: stakes,
    opinions: opinions.map((o) => ({
      role: o.role ?? "primary",
      intent: o.intent,
      providerId: o.providerId,
      verdict: o.verdict,
      label: o.label,
      confidence: o.confidence ?? null,
      uncertain: o.uncertain ?? null,
      reasons: o.reasons,
      receiptHash: o.receiptHash,
      signalHash: o.signalHash,
      costUusdc: o.costUusdc,
      latencyMs: o.latencyMs,
      cached: o.cached ?? false,
      fallbacks: o.fallbacks,
      error: o.error,
    })),
    paidRequests: paid.filter((o) => !o.cached).length,
    costUusdc: sum(paid.filter((o) => !o.cached)),
    sameProvider:
      paid.length === 2 && paid[0].providerId === paid[1].providerId,
  };
}

// Tries ranked providers in order and returns the first answer. A provider
// that errors (down, unroutable, changed its contract) is skipped and the
// error is kept with the answer, so a catalogue change can't silently remove
// a reviewer. Each attempt is a separate request under the same budget caps.
export function firstAvailable(assessors) {
  if (!assessors.length) throw new Error("No providers configured");
  return async (input) => {
    const fallbacks = [];
    for (const { name, assess } of assessors) {
      try {
        const answer = await assess(input);
        return fallbacks.length ? { ...answer, fallbacks } : answer;
      } catch (error) {
        fallbacks.push({ provider: name, error: error.message });
      }
    }
    throw new Error(
      "All ranked providers failed: " +
        fallbacks.map((f) => f.provider + ": " + f.error).join("; "),
    );
  };
}

// "INTENT:miner, INTENT:miner" -> [{intent, miner}]. A bare miner id uses
// the default intent.
export function parseProviders(value, defaultIntent) {
  return String(value)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const [a, b] = s.split(":");
      return b === undefined
        ? { intent: defaultIntent, miner: a }
        : { intent: a, miner: b };
    });
}

// Default wiring, chosen from live provider probes. The primary list is
// ranked: the first provider that answers is used. The second opinion comes
// from a different operator. Override with AIMO_PRIMARY / AIMO_SECOND
// ("INTENT:miner,INTENT:miner"), or the older AIMO_PRIMARY_INTENT +
// AIMO_PRIMARY_MINER_ID pair for a single provider.
// Telegraph moved miners to on-chain registration ids on 2 Dec 2026:
// 731970 is now 5066 and 7423 is now 4414. The old ids return
// "retired_miner_id".
export const DEFAULT_PRIMARY = "SECURITY_REVIEW_GENERAL:5066";
export const DEFAULT_SECOND = "CONTENT_MODERATION_GENERAL:4414";

export function telegraphReviewer(db, env = process.env) {
  const client = ({ intent, miner }) =>
    new TelegraphClient(db, {
      ...env,
      TELEGRAPH_INTENT: intent,
      TELEGRAPH_MINER_ID: miner ?? "",
    });
  const pick = (list, intent, miner, fallback) =>
    parseProviders(
      env[list] ??
        (env[miner] || env[intent]
          ? (env[intent] ?? fallback.split(":")[0]) + ":" + (env[miner] ?? "")
          : fallback),
      fallback.split(":")[0],
    );
  const primaries = pick(
    "AIMO_PRIMARY",
    "AIMO_PRIMARY_INTENT",
    "AIMO_PRIMARY_MINER_ID",
    DEFAULT_PRIMARY,
  ).map((p) => ({ ...p, client: client(p) }));
  const seconds = pick(
    "AIMO_SECOND",
    "AIMO_SECOND_INTENT",
    "AIMO_SECOND_MINER_ID",
    DEFAULT_SECOND,
  ).map((p) => ({ ...p, client: client(p) }));
  const chain = (list) =>
    firstAvailable(
      list.map((p) => ({
        name: p.intent + ":" + p.miner,
        assess: (i) => p.client.assess(i),
      })),
    );
  return {
    review: createReviewer({
      primary: chain(primaries),
      secondary: chain(seconds),
    }),
    clients: [...primaries, ...seconds].map((p) => p.client),
    providers: {
      primary: primaries.map((p) => p.intent + ":" + p.miner),
      second: seconds.map((p) => p.intent + ":" + p.miner),
    },
  };
}

export function actionRiskReviewer(db, env = process.env) {
  const client = new TelegraphClient(db, {
    ...env,
    TELEGRAPH_INTENT: "TRANSACTION_RISK_GENERAL",
    TELEGRAPH_MINER_ID: env.AIMO_ACTION_MINER_ID ?? "",
  });
  return {
    review: (input) => client.assess({ ...input, purpose: "action" }),
    client,
  };
}
