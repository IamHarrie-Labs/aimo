#!/usr/bin/env node
// Minimal MCP server (stdio, newline-delimited JSON-RPC 2.0) exposing AIMO's
// checkpoints to any MCP-capable agent. Deliberately absent: issuing consent
// and resolving user reviews. Those belong to the human operator in the
// console, so an agent can never approve its own actions. The same holds for
// agent commerce jobs: agents create, price, deliver and settle jobs, but
// only the person funds one (npm run job:fund), because funding signs the
// payment approval.
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import { JobBook, settle } from "./commerce.mjs";
import { erc8004Resolver } from "./identity.mjs";
import { snapshotFacts } from "./commerce-demo.mjs";
import { NETWORK } from "./telegraph.mjs";

// The evaluator address AIMO signs job decisions as, unless a job names one.
export const AIMO_EVALUATOR = "0xE7a1aB0c0FfEe00000000000000000000000A1A0";

const str = { type: "string" };
const ids = { type: "array", items: str };
export const tools = [
  {
    name: "aimo_inspect_retrieved",
    description:
      "Checkpoint 1. Call on every web page, document or tool output before using it. Returns verdict (ALLOW, QUARANTINE, REJECT, REVIEW), the record id to cite as a parent, and a decision memo. Only ALLOW content may inform later memories.",
    inputSchema: {
      type: "object",
      properties: { content: str, source: str, taskId: str },
      required: ["content", "source"],
    },
  },
  {
    name: "aimo_propose_memory",
    description:
      "Checkpoint 2. Call before saving anything to long-term memory. parentIds must list the record ids the memory was derived from.",
    inputSchema: {
      type: "object",
      properties: { text: str, parentIds: ids, taskId: str },
      required: ["text", "parentIds"],
    },
  },
  {
    name: "aimo_check_action",
    description:
      "Checkpoint 3 (dry run). Checks whether a transfer has a valid, unexpired user approval and only depends on trusted memories. Does not consume the approval or execute anything.",
    inputSchema: {
      type: "object",
      properties: {
        destination: str,
        amount: { type: "string", description: "Atomic token units" },
        resource: str,
        consentId: str,
        memoryIds: ids,
      },
      required: ["destination", "amount", "resource"],
    },
  },
  {
    name: "aimo_execute_transfer",
    description:
      "Checkpoint 3. Executes a transfer through AIMO's gate: user approval, memory lineage and (when configured) a paid Telegraph risk check. Simulation unless the operator set WALLET_MODE=testnet.",
    inputSchema: {
      type: "object",
      properties: {
        destination: str,
        amount: str,
        resource: str,
        consentId: str,
        memoryIds: ids,
        userRequest: str,
        idempotencyKey: str,
      },
      required: ["destination", "amount", "resource", "consentId"],
    },
  },
  {
    name: "aimo_trace",
    description:
      "Recovery preview. Lists every record and schedule derived from a suspected record, with a recovery memo. Dry run only; the operator confirms recovery in the console.",
    inputSchema: {
      type: "object",
      properties: { recordId: str },
      required: ["recordId"],
    },
  },
  {
    name: "aimo_memories",
    description: "Lists active memories with provenance, trust class and memo.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "aimo_audit",
    description:
      "Verifies the hash-linked decision chain and returns its head.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "aimo_job_create",
    description:
      "Creates an ERC-8183-style job: a client agent commissions work from a provider agent. AIMO is the evaluator unless another evaluator address is given. spec lists the fields the client wants and how to check them.",
    inputSchema: {
      type: "object",
      properties: { client: str, provider: str, providerAgentId: { type: "string", description: "The provider's ERC-8004 agentId on Sepolia. When given, the job can only be funded if provider is that registered agent's wallet." }, evaluator: str, description: str, ttlMinutes: { type: "number" }, spec: { type: "object" } },
      required: ["client", "description"],
    },
  },
  {
    name: "aimo_job_set_provider",
    description: "Client sets the provider of an Open job that has none, optionally with the provider's ERC-8004 agentId.",
    inputSchema: { type: "object", properties: { jobId: str, provider: str, providerAgentId: str, actor: str }, required: ["jobId", "provider", "actor"] },
  },
  {
    name: "aimo_job_verify_provider",
    description: "Reads the provider's ERC-8004 identity from the Sepolia Identity Registry and records whether the job's provider address is the wallet that registered agent published. Read-only; funding requires it when the job has a provider agentId.",
    inputSchema: { type: "object", properties: { jobId: str }, required: ["jobId"] },
  },
  {
    name: "aimo_job_set_budget",
    description: "Client or provider proposes the budget of an Open job, in the configured test USDC's smallest unit. The person funds it separately.",
    inputSchema: { type: "object", properties: { jobId: str, amount: str, actor: str }, required: ["jobId", "amount", "actor"] },
  },
  {
    name: "aimo_job_submit",
    description: "Provider submits the deliverable of a Funded job. It is stored as untrusted content and checked by AIMO.",
    inputSchema: { type: "object", properties: { jobId: str, deliverable: str, actor: str }, required: ["jobId", "deliverable", "actor"] },
  },
  {
    name: "aimo_job_evaluate",
    description: "AIMO evaluates a Submitted job it is the evaluator of, then completes it (paying the provider through the person's one-use approval) or rejects it. Returns every check.",
    inputSchema: { type: "object", properties: { jobId: str }, required: ["jobId"] },
  },
  {
    name: "aimo_job_refund",
    description: "Anyone may expire a Funded or Submitted job after its expiry time. Nothing is paid.",
    inputSchema: { type: "object", properties: { jobId: str }, required: ["jobId"] },
  },
  {
    name: "aimo_job_status",
    description: "Returns a job's state, history, hashes and evaluation.",
    inputSchema: { type: "object", properties: { jobId: str }, required: ["jobId"] },
  },
];

const view = (r) => ({
  id: r.id,
  verdict: r.verdict,
  trust: r.trust,
  sourceIds: r.sourceIds,
  memo: r.memo,
  paid: r.assessment?.receiptHash
    ? {
        receiptHash: r.assessment.receiptHash,
        costUusdc: r.assessment.costUusdc,
      }
    : null,
});

const jobView = (j) => ({
  id: j.id,
  status: j.status,
  client: j.client,
  provider: j.provider,
  providerAgentId: j.providerAgentId ?? null,
  identity: j.identity ? { verified: j.identity.verified, name: j.identity.name, payTo: j.identity.payTo, reason: j.identity.reason, checks: j.identity.checks } : null,
  evaluator: j.evaluator,
  budget: j.budget,
  token: j.token,
  expiredAt: j.expiredAt,
  description: j.description,
  deliverableHash: j.deliverableHash ?? null,
  reasonHash: j.reasonHash ?? null,
  evaluation: j.reason ? JSON.parse(j.reason) : null,
  payment: j.payment ?? null,
  history: j.history.map((h) => h.status),
});

export function createHandler({ engine, tool, facts = snapshotFacts, review, identity = erc8004Resolver() }) {
  const book = new JobBook(engine, { identity });
  const call = {
    async aimo_job_create(a) {
      return jobView(
        book.createJob({
          client: a.client,
          provider: a.provider ?? null,
          providerAgentId: a.providerAgentId ?? null,
          evaluator: a.evaluator ?? AIMO_EVALUATOR,
          expiredAt: book.clock() + Math.min(Math.max(Number(a.ttlMinutes ?? 60), 1), 1440) * 60000,
          description: a.description,
          spec: a.spec ?? { fields: {} },
        }),
      );
    },
    async aimo_job_set_provider(a) {
      return jobView(book.setProvider(a.jobId, a.provider, a.actor, a.providerAgentId ?? null));
    },
    async aimo_job_verify_provider(a) {
      return jobView(await book.verifyProvider(a.jobId));
    },
    async aimo_job_set_budget(a) {
      return jobView(book.setBudget(a.jobId, { amount: a.amount, token: NETWORK.asset }, a.actor));
    },
    async aimo_job_submit(a) {
      return jobView(await book.submit(a.jobId, a.deliverable, a.actor));
    },
    async aimo_job_evaluate(a) {
      const job = book.get(a.jobId);
      if (job.evaluator.toLowerCase() !== AIMO_EVALUATOR.toLowerCase())
        throw new Error("AIMO is not this job's evaluator");
      const { job: done } = await settle(book, a.jobId, { evaluator: AIMO_EVALUATOR, facts, review, payTool: tool });
      return jobView(done);
    },
    async aimo_job_refund(a) {
      return jobView(book.claimRefund(a.jobId));
    },
    async aimo_job_status(a) {
      return jobView(book.get(a.jobId));
    },
    async aimo_inspect_retrieved(a) {
      return view(
        await engine.inspectRetrieved({
          content: a.content,
          source: "mcp:" + a.source,
          taskId: a.taskId ?? "mcp",
        }),
      );
    },
    async aimo_propose_memory(a) {
      return view(
        await engine.proposeMemory({
          text: a.text,
          parentIds: a.parentIds,
          taskId: a.taskId ?? "mcp",
        }),
      );
    },
    async aimo_check_action(a) {
      try {
        engine.validateConsent(
          { operation: "transfer", ...a },
          a.consentId,
          a.memoryIds ?? [],
        );
        return { allowed: true };
      } catch (error) {
        return { allowed: false, reason: error.message };
      }
    },
    async aimo_execute_transfer(a) {
      const { consentId, memoryIds = [], userRequest, idempotencyKey } = a;
      const result = await engine.execute(
        {
          action: {
            operation: "transfer",
            resource: a.resource,
            destination: a.destination,
            amount: a.amount,
          },
          consentId,
          memoryIds,
          userRequest,
          idempotencyKey: idempotencyKey ?? randomUUID(),
        },
        tool,
      );
      return {
        status: result.status,
        result: result.result,
        risk: result.risk,
      };
    },
    async aimo_trace(a) {
      return engine.quarantineAndRecover({
        compromisedId: a.recordId,
        dryRun: true,
      });
    },
    async aimo_memories() {
      return engine
        .memories()
        .filter((r) => r.status === "active")
        .map((r) => ({
          id: r.id,
          kind: r.kind,
          text: r.body,
          trust: r.trust,
          sourceIds: r.sourceIds,
          memo: r.memo,
        }));
    },
    async aimo_audit() {
      return { verified: engine.verify(), head: engine.chainHead() ?? null };
    },
  };
  return async function handle(message) {
    const { id, method, params } = message;
    const ok = (result) => ({ jsonrpc: "2.0", id, result });
    if (method === "initialize")
      return ok({
        protocolVersion: params?.protocolVersion ?? "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "aimo", version: "0.2.9" },
      });
    if (method === "ping") return ok({});
    if (method === "tools/list") return ok({ tools });
    if (method === "tools/call") {
      const fn = call[params?.name];
      if (!fn)
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32602, message: "Unknown tool" },
        };
      try {
        const data = await fn(params.arguments ?? {});
        return ok({
          content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
        });
      } catch (error) {
        return ok({
          content: [{ type: "text", text: error.message }],
          isError: true,
        });
      }
    }
    if (id === undefined) return null; // notification
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: "Method not found" },
    };
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { createRuntime } = await import("./runtime.mjs");
  const { transferTool } = await import("./wallet.mjs");
  const { engine } = createRuntime({
    path: process.env.AIMO_DB ?? "data/aimo.db",
  });
  const { chainFacts } = await import("./commerce-demo.mjs");
  const handle = createHandler({
    engine,
    tool: transferTool(),
    facts: process.env.AIMO_JOB_FACTS === "snapshot" ? undefined : await chainFacts(),
  });
  const lines = createInterface({ input: process.stdin });
  for await (const line of lines) {
    if (!line.trim()) continue;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      process.stdout.write(
        JSON.stringify({
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: "Parse error" },
        }) + "\n",
      );
      continue;
    }
    const response = await handle(message);
    if (response) process.stdout.write(JSON.stringify(response) + "\n");
  }
}
