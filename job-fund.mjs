// The person funds an agent commerce job. Agents can create, price, deliver
// and settle jobs through the MCP server, but they can't fund one: funding
// signs a one-use approval to pay that job's provider that exact amount, and
// only the person signs approvals.
//   npm run job:fund -- <jobId> <budget>
// <budget> must equal the job's current budget (ERC-8183's protection
// against a budget changed after you looked at it).
import { createRuntime } from "./runtime.mjs";
import { JobBook } from "./commerce.mjs";
import { erc8004Resolver } from "./identity.mjs";

const [jobId, budget] = process.argv.slice(2);
if (!jobId || !budget) {
  console.error("usage: npm run job:fund -- <jobId> <budget>");
  process.exit(1);
}
const { engine } = createRuntime({ path: process.env.AIMO_DB ?? "data/aimo.db" });
try {
  const book = new JobBook(engine, { identity: erc8004Resolver() });
  let before = book.get(jobId);
  // A job naming an ERC-8004 agent is checked against the registry now, so
  // the person funds the wallet the chain says belongs to that agent.
  if (before.providerAgentId) {
    before = await book.verifyProvider(jobId);
    const id = before.identity;
    console.log(`ERC-8004 agent ${id.agentId}${id.name ? ` (${id.name})` : ""}: ${id.verified ? "verified" : "REFUSED"}`);
    for (const c of id.checks) console.log(`  ${c.pass ? "ok  " : "FAIL"} ${c.name}: ${c.detail}`);
  }
  console.log(`Job ${before.id}\n  ${before.description}\n  provider ${before.provider}\n  budget ${before.budget} (token ${before.token})\n  expires ${new Date(before.expiredAt).toISOString()}`);
  const job = book.fund(jobId, budget, before.client);
  console.log(`Funded. One-use approval ${job.approvalId} pays ${job.provider} at most ${job.budget}, and only if the evaluator completes the job.`);
} finally {
  engine.db.close();
}
