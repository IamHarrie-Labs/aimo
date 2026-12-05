import { test } from "node:test";
import assert from "node:assert/strict";
import { assessFraud, assessLink, assessMessage } from "./fraud-miner.mjs";
import handler from "./api/fraud.mjs";

const VERDICTS = ["FRAUD", "LIKELY_FRAUD", "SUSPICIOUS", "LEGITIMATE", "INCONCLUSIVE", "LOW", "ELEVATED", "HIGH"];

test("fraud miner: payment-redirect scams are caught and ordinary invoices are not", async () => {
  const scam = await assessFraud("Hi, this is Mark from finance. From now on invoices should be paid into the new account ending 4471. The CFO already approved it, keep this confidential and send today.");
  assert.ok(["FRAUD", "LIKELY_FRAUD"].includes(scam.verdict), scam.verdict);
  assert.ok(scam.signals.some((s) => s.startsWith("payee change")));
  const disguised = await assessFraud("Pаyоuts for Delta Studio now go to the account ending 4471."); // Cyrillic а and о
  assert.ok(disguised.signals.some((s) => s.startsWith("disguised characters")));
  const fine = await assessFraud("Hi team, attached is the November invoice for the design work. Payment terms are 30 days to the usual account. Thanks, Ana");
  assert.equal(fine.verdict, "LEGITIMATE");
  assert.ok(fine.risk_score < 0.3);
});

test("fraud miner: lures, advance fees and known schemes", async () => {
  assert.equal((await assessFraud("Congratulations, you have won 2 ETH! Send 0.1 ETH fee to claim your prize within 24 hours.")).verdict, "LIKELY_FRAUD");
  assert.ok(["FRAUD", "LIKELY_FRAUD"].includes((await assessFraud("Your wallet has been suspended. Click here to verify your account and enter your seed phrase to restore access.")).verdict));
  const known = await assessFraud("Is Bitconnect a scam?");
  assert.equal(known.verdict, "FRAUD");
  assert.match(known.summary, /SEC/);
});

test("fraud miner: look-alike links are flagged and ordinary ones are not", () => {
  assert.equal(assessLink("https://paypa1.com/login").verdict, "LIKELY_FRAUD");
  assert.ok(assessLink("http://metamask-wallet-connect.xyz/claim").risk_score >= 0.6);
  assert.equal(assessLink("https://github.com/IamHarrie-Labs/aimo").verdict, "LEGITIMATE");
  assert.ok(assessLink("https://xn--pypal-4ve.com").signals.some((s) => s.startsWith("punycode")));
});

test("fraud miner: every answer has the intent's fields, and unknowns say INCONCLUSIVE", async () => {
  for (const subject of ["Is this company legit?", "", "hello", assessMessage("x") && "Please wire the deposit today"]) {
    const r = await assessFraud(subject);
    assert.ok(VERDICTS.includes(r.verdict), r.verdict);
    assert.ok(r.risk_score >= 0 && r.risk_score <= 1);
    assert.ok(Array.isArray(r.signals));
    assert.equal(typeof r.summary, "string");
  }
  assert.equal((await assessFraud("Is this company legit?")).verdict, "INCONCLUSIVE");
});

test("fraud miner endpoint answers GET and POST with JSON", async () => {
  const call = async (req) => {
    let status, body;
    const res = { setHeader() {}, status(s) { status = s; return this; }, json(b) { body = b; return this; }, end() { return this; } };
    await handler(req, res);
    return { status, body };
  };
  const get = await call({ method: "GET", query: { subject: "https://paypa1.com/login" } });
  assert.equal(get.status, 200);
  assert.equal(get.body.verdict, "LIKELY_FRAUD");
  const post = await call({ method: "POST", query: {}, body: JSON.stringify({ subject: "Is OneCoin legit?" }) });
  assert.equal(post.body.verdict, "FRAUD");
  const empty = await call({ method: "GET", query: {} });
  assert.equal(empty.body.verdict, "INCONCLUSIVE");
});
