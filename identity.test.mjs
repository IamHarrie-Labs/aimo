import { test } from "node:test";
import assert from "node:assert/strict";
import { IntegrityEngine } from "./engine.mjs";
import { JobBook, settle } from "./commerce.mjs";
import { checkIdentity, REGISTRY_REF } from "./identity.mjs";
import { ROLES, JOB, DELIVERIES, snapshotFacts } from "./commerce-demo.mjs";
import { NETWORK } from "./telegraph.mjs";

const engine = () => new IntegrityEngine(":memory:", { secret: "d".repeat(64) });
const P = ROLES.providers.careful;
const ZERO = "0x0000000000000000000000000000000000000000";
const file = (agentId, extra = {}) => ({
  type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
  name: `agent ${agentId}`,
  active: true,
  registrations: [{ agentId: Number(agentId), agentRegistry: REGISTRY_REF }],
  ...extra,
});

// A fake ERC-8004 registry. Agents:
//  7  registered, wallet = P            (the honest provider)
//  8  registered, no wallet, owner = P  (paid at the owner)
//  9  registered, wallet = P, but its file lists agent 7: someone else's file
// 10  registered, wallet = P, file says active: false
function fakeRegistry() {
  const agents = {
    7: { owner: ROLES.client, agentWallet: P, file: file(7) },
    8: { owner: P, agentWallet: ZERO, file: file(8) },
    9: { owner: P, agentWallet: P, file: file(7) },
    10: { owner: P, agentWallet: P, file: file(10, { active: false }) },
  };
  const resolve = async (id) =>
    agents[id]
      ? { agentId: String(id), registry: REGISTRY_REF, registered: true, uri: `https://example.test/${id}.json`, fileError: null, ...agents[id] }
      : { agentId: String(id), registry: REGISTRY_REF, registered: false };
  return { agents, resolve };
}

const paid = [];
const payTool = async (action) => {
  paid.push(action);
  return { mode: "simulation", executed: true, action };
};

function openJob(book, provider, providerAgentId) {
  const job = book.createJob({
    client: ROLES.client, provider, providerAgentId, evaluator: ROLES.evaluator,
    expiredAt: Date.now() + 60000, description: JOB.description, spec: JOB.spec,
  });
  book.setBudget(job.id, { amount: "1", token: NETWORK.asset }, ROLES.client);
  return job.id;
}

test("ERC-8004: only a registered agent's own wallet can be funded", async () => {
  const { resolve } = fakeRegistry();
  const book = new JobBook(engine(), { identity: resolve, requireIdentity: true });

  // No agentId at all: this book refuses.
  const anon = openJob(book, P, null);
  assert.throws(() => book.fund(anon, "1", ROLES.client), /only funds registered ERC-8004 agents/);

  // Not checked yet.
  const honest = openJob(book, P, 7);
  assert.throws(() => book.fund(honest, "1", ROLES.client), /verifyProvider first/);
  assert.equal((await book.verifyProvider(honest)).identity.verified, true);
  assert.equal(book.fund(honest, "1", ROLES.client).status, "Funded");

  // Paid at the owner when the agent set no wallet.
  const ownerPaid = openJob(book, P, 8);
  assert.equal((await book.verifyProvider(ownerPaid)).identity.verified, true);

  // An impostor claims agent 7 but asks to be paid somewhere else.
  const impostor = openJob(book, ROLES.attacker, 7);
  const refused = (await book.verifyProvider(impostor)).identity;
  assert.equal(refused.verified, false);
  assert.match(refused.reason, /provider is the agent's wallet/);
  assert.throws(() => book.fund(impostor, "1", ROLES.client), /identity refused/);

  // Unregistered, someone else's registration file, and inactive agents.
  for (const [id, why] of [[404, /agent is registered/], [9, /links back/], [10, /active/]]) {
    const j = openJob(book, P, id);
    assert.match((await book.verifyProvider(j)).identity.reason, why);
    assert.throws(() => book.fund(j, "1", ROLES.client), /identity refused/);
  }
});

test("ERC-8004: a wallet changed after funding is not paid", async () => {
  const { agents, resolve } = fakeRegistry();
  const book = new JobBook(engine(), { identity: resolve });
  const id = openJob(book, P, 7);
  await book.verifyProvider(id);
  book.fund(id, "1", ROLES.client);
  await book.submit(id, JSON.stringify(DELIVERIES.careful), P);
  agents[7].agentWallet = ROLES.attacker; // the registry now points elsewhere
  paid.length = 0;
  await assert.rejects(
    settle(book, id, { evaluator: ROLES.evaluator, facts: snapshotFacts, payTool }),
    /no longer matches, payment withheld/,
  );
  assert.equal(paid.length, 0);
  assert.equal(book.get(id).status, "Submitted");

  // Put it back and the same job pays, once, to the registered wallet.
  agents[7].agentWallet = P;
  const { job } = await settle(book, id, { evaluator: ROLES.evaluator, facts: snapshotFacts, payTool });
  assert.equal(job.status, "Completed");
  assert.equal(paid.length, 1);
  assert.equal(paid[0].destination, P);
  assert.equal(job.identityAtPayment.verified, true);
});

test("ERC-8004: identity checks are explained, not just pass or fail", () => {
  const r = checkIdentity({ agentId: "1", registry: REGISTRY_REF, registered: true, owner: P, agentWallet: ZERO, uri: "ipfs://x", file: null, fileError: "timeout" }, P);
  assert.equal(r.verified, false);
  assert.deepEqual(r.checks.map((c) => [c.name, c.pass]), [
    ["agent is registered", true],
    ["provider is the agent's wallet", true],
    ["registration file readable", false],
  ]);
  assert.match(r.reason, /timeout/);
});

test("ERC-8004 over MCP: an agent names its agentId, AIMO checks the registry before the person funds", async () => {
  const { createHandler } = await import("./mcp-server.mjs");
  const { resolve } = fakeRegistry();
  const eng = engine();
  const handle = createHandler({ engine: eng, tool: payTool, identity: resolve });
  let n = 1;
  const call = async (name, args) => {
    const r = await handle({ jsonrpc: "2.0", id: n++, method: "tools/call", params: { name, arguments: args } });
    if (r.result.isError) throw new Error(r.result.content[0].text);
    return JSON.parse(r.result.content[0].text);
  };
  const good = await call("aimo_job_create", { client: ROLES.client, provider: P, providerAgentId: "7", description: JOB.description, spec: JOB.spec });
  const fake = await call("aimo_job_create", { client: ROLES.client, provider: ROLES.attacker, providerAgentId: "7", description: JOB.description, spec: JOB.spec });
  for (const j of [good, fake]) await call("aimo_job_set_budget", { jobId: j.id, amount: "1", actor: ROLES.client });
  assert.equal((await call("aimo_job_verify_provider", { jobId: good.id })).identity.verified, true);
  const refused = await call("aimo_job_verify_provider", { jobId: fake.id });
  assert.equal(refused.identity.verified, false);
  // What npm run job:fund does, with the same records.
  const book = new JobBook(eng, { identity: resolve });
  assert.equal(book.fund(good.id, "1", ROLES.client).status, "Funded");
  assert.throws(() => book.fund(fake.id, "1", ROLES.client), /identity refused/);
});
