// Telegraph miner endpoint: FRAUD_DETECTION_GENERAL, served by AIMO.
// GET /api/fraud?subject=...   or   POST /api/fraud {"subject": "..."}
import { assessFraud } from "../fraud-miner.mjs";

export default async function handler(req, res) {
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("cache-control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  let subject = req.query?.subject;
  if (req.method === "POST") {
    const body = typeof req.body === "string" ? safeJson(req.body) : req.body;
    subject = body?.subject ?? subject;
  }
  if (Array.isArray(subject)) subject = subject.join(" ");
  if (!subject || !String(subject).trim())
    return res.status(200).json({
      subject: "",
      verdict: "INCONCLUSIVE",
      risk_score: 0.5,
      signals: [],
      summary: "No subject was given. Send the message, link, wallet address or transaction hash to check as subject.",
      method: "aimo-fraud-1",
    });
  try {
    return res.status(200).json(await assessFraud(subject));
  } catch (error) {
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
