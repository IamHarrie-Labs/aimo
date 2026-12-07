// Telegraph miner endpoint: FRAUD_DETECTION_GENERAL, served by AIMO.
// GET /api/fraud?subject=...   or   POST /api/fraud {"subject": "..."}
//
// The question is read from `subject` first, then from the names other
// callers use (q, query, question, input, text, prompt, entity), then from
// any single parameter or body field, so a caller that names it differently
// still gets an answer instead of INCONCLUSIVE.
//
// Each call logs one line (parameter names, the subject's first 300
// characters, the verdict, score and method) to the function log. That's how
// AIMO can see what a validator asked; the log is Vercel's and short-lived.
import { assessFraud, MINER_VERSION } from "../fraud-miner.mjs";
import { gatewayJudge } from "../fraud-judge.mjs";

const ALIASES = ["subject", "question", "q", "query", "input", "text", "prompt", "entity", "message", "content", "description", "transaction", "claim", "address", "scenario"];

export function readSubject(query = {}, body = null) {
  const pick = (obj) => {
    if (!obj || typeof obj !== "object") return null;
    for (const k of ALIASES) if (obj[k] != null && String(obj[k]).trim()) return obj[k];
    for (const nest of ["params", "input", "data", "arguments"])
      if (obj[nest] && typeof obj[nest] === "object") {
        const v = pick(obj[nest]);
        if (v != null) return v;
      }
    const strings = Object.entries(obj).filter(([, v]) => typeof v === "string" && v.trim());
    return strings.length === 1 ? strings[0][1] : null;
  };
  if (typeof body === "string" && body.trim() && !body.trim().startsWith("{")) return body;
  let v = pick(query) ?? pick(body);
  if (Array.isArray(v)) v = v.join(" ");
  return v == null ? "" : String(v);
}

export default async function handler(req, res) {
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("cache-control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  const body = typeof req.body === "string" ? safeJson(req.body) ?? req.body : req.body;
  const subject = readSubject(req.query ?? {}, req.method === "POST" ? body : null);
  const log = (out) =>
    console.log(JSON.stringify({
      miner: "aimo-fraud-check",
      method: req.method,
      queryKeys: Object.keys(req.query ?? {}),
      bodyKeys: body && typeof body === "object" ? Object.keys(body) : typeof body,
      ua: String(req.headers?.["user-agent"] ?? "").slice(0, 80),
      subject: subject.slice(0, 300),
      verdict: out.verdict,
      risk_score: out.risk_score,
      how: out.method,
    }));
  if (!subject.trim()) {
    const out = {
      verdict: "INCONCLUSIVE",
      risk_score: 0.5,
      confidence: 0.3,
      method: MINER_VERSION,
      evidence: [],
      explanation: "Send the scenario, message, link, wallet address or transaction hash to check as subject.",
      signals: ["no subject was given"],
      summary: "Insufficient information: no subject was given.",
    };
    log(out);
    return res.status(200).json(out);
  }
  try {
    // Vercel passes the project's OIDC token per request; AI_GATEWAY_API_KEY
    // works too when the miner runs somewhere else.
    const token = req.headers?.["x-vercel-oidc-token"] ?? process.env.VERCEL_OIDC_TOKEN ?? process.env.AI_GATEWAY_API_KEY;
    const out = await assessFraud(subject, { judge: gatewayJudge({ token }) });
    log(out);
    return res.status(200).json(out);
  } catch (error) {
    console.log(JSON.stringify({ miner: "aimo-fraud-check", error: String(error.message ?? error).slice(0, 200), subject: subject.slice(0, 300) }));
    return res.status(500).json({ error: { code: "internal", message: String(error.message ?? error).slice(0, 200) } });
  }
}

function safeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
