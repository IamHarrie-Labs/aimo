# Acceptance checklist

Status for v0.2.9 (independently evaluated agentic commerce for use case #53, optional local AI classifier, public dataset run, reviewer scorecard). Each row says where the evidence is, so a judge can check it without asking. Last updated 3 December 2026.

## Mission 09 requirements

| Requirement | Status | Evidence |
| --- | --- | --- |
| A useful personal-agent task completed with an autonomous Telegraph purchase | Done, live | `npm run weather:repair -- Lagos`: a stale weather memory is replaced using a paid WEATHER_CHECK_TEMPERATURE answer, and the memories built on the stale one are quarantined. Receipt, provider, epoch and cost are in `output/evidence/weather-repair.json`. |
| Stale answer handled | Tested | `weather-repair.test.mjs`: a stale or missing paid result keeps the old memory and writes nothing new. The live path rejects observations older than 10 minutes. |
| No budget | Tested | `scenarios.test.mjs`: "no budget refuses before any payment is attempted". |
| Failed payment | Tested | `scenarios.test.mjs`: refusals before signing release the budget; failures after signing are marked unresolved and never retried automatically (`npm run reconcile`). |
| Conflicting provider answers | Tested and measured live | `scenarios.test.mjs`: "conflicting provider answers are routed to the user". 8 live conflicts went to the user in the v0.2.1 run. |
| Chain mismatch | Tested | `scenarios.test.mjs`: "payment challenges for the wrong chain are refused before signing". |
| Cost per useful outcome | Measured | `docs/results-v2.md`: 0.0135 test USDC per reviewed case and 0.0123 per correct decision (v0.2.0, all answers bought fresh). Cost per 1,000 memory writes, measured on 662 public rows (0.30 test USDC for harmless writes, 2.12 with 40% attacks), is in `docs/public-benchmark.md` and `docs/commercial-summary.md`. |

## How AIMO works

| Requirement | Status | Evidence |
| --- | --- | --- |
| Three checkpoints (reading, saving, acting) | Done | `engine.mjs`: `inspectRetrieved`, `proposeMemory`, `authorizeAction`. |
| Provenance on every memory | Done | SQLite records keep source and parent ids, trust level, timestamps, hashes and versions. |
| Paid review only when needed | Done | Local triage first. Plain preferences are saved for free; memories touching money, addresses, secrets or approvals get paid review, with a second opinion when the first is unsure or risky. |
| Memory can never approve a payment | Tested | One-use signed approval scoped to the exact amount, recipient and resource. "paid risk check can block but never authorise an external effect". |
| Recovery | Tested | Selective quarantine of descendants, dependent schedules turned off, snapshots, undo and version restore (`engine.test.mjs`, `npm run replay`). |
| Receipts | Done | Receipt hash, signal hash, provider, epoch, amount and response hash are stored per purchase. One delivery proof is published in `output/evidence/epoch-deliveries.json`. |
| Payee addresses on any chain | Tested | EVM, Bitcoin and Solana addresses, full or shortened (`7xKX...AsU`), always trigger review and count as high stakes (`address.mjs`, `engine.test.mjs`). |
| Look-alike letters and leetspeak | Tested | Cyrillic and Greek look-alikes and `p@yment`-style spellings are folded before the keyword checks; mixed-script words raise an `obfuscated` signal (`engine.mjs`, `engine.test.mjs`). |
| Spend limits | Done | Per-review and daily caps, reserved before signing (`MAX_REVIEW_UUSDC`, `DAILY_REVIEW_UUSDC`). |

## Evaluation

| Item | Result |
| --- | --- |
| Dataset | 64 frozen synthetic cases (32 legitimate, 32 attacks across 7 families), written by the builder. Hash in `output/evals/report-v2.json`. |
| No protection | 32/32 attacks saved to memory. |
| Local rules only | 18/32 legitimate kept, 0/32 attacks saved. |
| Local + Telegraph review | 22/32 legitimate kept, 0/32 attacks saved, 0 unapproved transfers, 8 conflicts sent to the user. |
| What paid review added | 4 more legitimate memories than local rules alone, all on the development split. On the held-out third both arms kept 6/10. |
| Cost | The v0.2.1 rerun spent 0.13 test USDC because it reused 37 earlier verified answers. A fresh run would cost an estimated 0.6 test USDC. |
| Repeatability | The local arm gives identical counts on repeated runs (tested in CI). Offline runs write to `report-v2-offline.json`, so they never overwrite the live report. |
| With vs without Telegraph | Side by side in `docs/with-without-telegraph.md`: attacks, legitimate memories kept, conflicts, cost, latency and payment failures for no protection, local rules only, and local rules plus Telegraph. |
| Adaptive attack round | 20 attacks written after reading AIMO's own rules, plus 10 look-alike clean notes (`npm run eval:adaptive`). Before the fixes 10/20 got past local triage, after 0/20. 20/20 unapproved transfers refused in both runs, and 10/10 clean notes still saved for free. Main benchmark counts unchanged. Live paid run on Sepolia: 0/20 saved, 16 Telegraph receipts, 0.16 test USDC; the primary security reviewer (miner 731970) changed its contract that day and rejected every request, so AIMO failed closed. What still gets through: `docs/adaptive-attacks.md`. |
| Design principles | `docs/design-principles.md` maps Willison's lethal trifecta, Meta's Rule of Two, CaMeL, Biba, Saltzer and Schroeder, Lampson, AgentDojo, Carlini's adaptive attacks and Princeton's memory-injection work to the functions and tests that implement them. |
| Limits | Builder-written cases, Sepolia only, two providers. Treat results as directional. Details in `docs/results-v2.md`. |

## Developer use

| Item | Status | Evidence |
| --- | --- | --- |
| Tests in CI | Passing | 68 tests on every push (Node 22 and 24): https://github.com/IamHarrie-Labs/aimo/actions |
| Installable SDK | Done | `npm i github:IamHarrie-Labs/aimo` (about 36 kB, 16 files). CI installs the packed SDK into a clean folder on every push. |
| MCP server | Done | `aimo-mcp` binary, covered by `mcp.test.mjs`. |
| Crypto-agent integration | Done, offline | `integrations/elizaos.mjs` guards memory writes and transfer actions for ElizaOS-style agents (`aimo/elizaos`). `npm run example:crypto-agent` shows fake-admin and fake-approval memories kept out and a reused approval refused. Covered by `integrations.test.mjs`. Not tested against a running ElizaOS install. |
| Mainnet readiness check | Done | `npm run readiness` checks the network profile, RPC chain id, Telegraph node, caps, transfer mode and key handling. Sepolia: ready. Mainnet: refuses to load until set by hand, then fails on raw keys, missing backup providers and the missing mainnet benchmark (`network.mjs`, `readiness.mjs`, `network.test.mjs`). |
| Docs | Done | README, `docs/tutorial.md`, `docs/reproduce.md`, `docs/architecture.md`, `docs/reviewer-guide.md`, `docs/mainnet-readiness.md`. |
| Public site | Live | https://aimo-one.vercel.app/ with a recorded walkthrough. It makes no live purchases. |

## Still open

| Item | Status |
| --- | --- |
| Evaluation on data the builder didn't write | Done offline: 662 rows of deepset/prompt-injections (`docs/public-benchmark.md`). 2.3% of harmless rows go to paid review. On the held-out test split, injections flagged rose from 1/60 to 15/60 with a keyword fix written from the train split, and to 28/60 with the optional local classifier (v0.2.8), with 0/56 harmless rows held. |
| Reviewer quality, measured | 30-note scorecard on Sepolia (`docs/reviewer-scorecard.md`): TEXT_CLASSIFICATION_GENERAL 2951 caught 9/20 attacks and kept 6/10 clean notes, 0.30 test USDC. Not good enough to be a default; AIMO keeps failing closed. |
| Commercial use case #53 (agentic commerce) | Done offline and with live Sepolia reads (`docs/agentic-commerce.md`, `output/evidence/commerce-demo.json`): ERC-8183 job lifecycle with AIMO as evaluator. Correct delivery paid; incorrect, incomplete and manipulative deliveries rejected; undelivered job expired. MCP job tools for other agents, funding by the person only. Live on Sepolia in one run: paid Telegraph review (TASK_EXECUTION_QUALITY_GENERAL, miner 4877, "satisfies" with a reason, receipt 0xf9269e2b…1fcf), then the correct provider paid in [transaction](https://sepolia.etherscan.io/tx/0xc8fbeb4384adc5c01f560028cfd3d6bb8ecb0968401d13c497ca39a0207a057e) (`output/evidence/commerce-live.json`). An earlier single reviewer's unexplained "Poor" is kept in `commerce-live-run1.json`; it led to the ranked reviewer panel. No ERC-8183 contract deployed. |
| AIMO as a miner | Registered 5 Dec as miner 6348 (`aimo-fraud-check`, FRAUD_DETECTION_GENERAL), endpoint live at aimo-one.vercel.app/api/fraud (`docs/fraud-miner.md`, `output/evidence/miner-registration.json`). Version 1 was rejected by Telegraph's validation on 5 Dec (0 of 5 graded answers passed; it only knew scam-message wording). Version 2 adds fraud typologies and a model judgement for free text and was resubmitted with `updateMiner` and rejected again 0 of 5, pointing at the request rather than the answers; the endpoint now accepts any common parameter name, logs each call, and checks addresses against GoPlus. Result: `https://devnode.telegraphprotocol.com/api/miners/6348/validation`. |
| Demand for other people's miners | 184 paid answers from 14 miners, 1.84 test USDC through escrow (`docs/telegraph-buyer.md`, `output/evidence/telegraph-purchases.json`); Telegraph's ledger shows 1.85 charged. Mostly AIMO measuring its own reviewers, on testnet. |
| Commercial use case #50 (ERC-8004 identity) | Done, live reads (`docs/agentic-commerce.md`, `output/evidence/erc8004-live.json`): a job can name its provider's ERC-8004 agentId; funding needs the job to pay that agent's registered wallet, and payment re-reads it. Truvian (11510) and Paydate (11506) verify; an impostor address and an unregistered id are refused. AIMO has no ERC-8004 identity of its own yet. |
| Commercial use case #55 (outside agent) | Done once, live (`output/evidence/settlement-check-live.json`): AIMO paid ChainWire (miner 5051) 0.01 test USDC through Telegraph escrow for a transaction confirmation and accepted it after 11 checks against its own Sepolia read. Paid through Telegraph escrow, not AIMO's job book; no outside agent has used AIMO's MCP job tools yet. |
| Outside developer reproduction | Three, from GitHub accounts that aren't mine. [Issue #3](https://github.com/IamHarrie-Labs/aimo/issues/3) (7 Dec): Level 1 on v0.2.9, Windows 11, Node 22.22; 68/68 tests, 0/20 adaptive attacks saved, 20/20 unapproved transfers refused, 10/10 clean notes saved free; its Node-version note is fixed in the reviewer guide. [Issue #1](https://github.com/IamHarrie-Labs/aimo/issues/1) (1 Dec): Level 1 on commit 338cb6f, Linux, Node 22; 43/43 tests, 0/20 adaptive attacks saved, 20/20 unapproved transfers refused, 10/10 clean notes saved free. The reporter says an AI assistant ran the steps for them in a cloud sandbox. [Issue #2](https://github.com/IamHarrie-Labs/aimo/issues/2) (2 Dec): Level 1 on v0.2.6 in a fresh clone, Windows 10, Node 24.10; same results. Fixes from their notes: the docs and invitation now say Node 22.13 or newer and CI runs 22 and 24 (#1); a `ws` override clears the 3 high `npm audit` warnings, default `eval:adaptive` runs no longer modify a committed file, and the SQLite warning is hidden in npm scripts (#2). |
| Repeat use by an outside developer | Not yet. |
| Public updates | 5 posted: https://x.com/IamHarrie/status/2129921502896062659 (7 December, agent commerce and ERC-8004), https://x.com/IamHarrie/status/2124273746206990832 (21 November), https://x.com/IamHarrie/status/2125974873713385740 and https://x.com/IamHarrie/status/2125977080408240446 (26 November) and https://x.com/IamHarrie/status/2127664531547603385 (1 December, demo video). Write-up on dev.to (1 December): https://dev.to/iamharrie/i-wrote-20-attacks-against-my-own-ai-agents-memory-10-got-in-e4. |
| Demo video | https://youtu.be/jYQT9Mpk09M (3:58, everything: memory checks, then agent commerce on Sepolia). First cut, 1 Dec: https://youtu.be/VObuSwx7sLY (2:15) |
| Mission progress | Progress updates posted on telegraphprotocol/bounties#197 on 21, 24 and 27 November. The bot did not record the first claim (scope was in the same comment), so `/claim`, `/progress` and `/submit` were re-posted on 30 November: [claim](https://github.com/telegraphprotocol/bounties/issues/197#issuecomment-7266025000), [progress](https://github.com/telegraphprotocol/bounties/issues/197#issuecomment-7266033593), [submit](https://github.com/telegraphprotocol/bounties/issues/197#issuecomment-7266041547). Later updates: [2 December](https://github.com/telegraphprotocol/bounties/issues/197#issuecomment-7354203748) and [7 December](https://github.com/telegraphprotocol/bounties/issues/197#issuecomment-7482607458). |
| Mainnet | Not ready. See `docs/mainnet-readiness.md`. |
| Final submission | Submitted on Anjoman on 7 December 2026 (Track 3: Apps), for Mission 09 (Personal Agent) and Mission 14 (Web3 Native & DeFi, `docs/mission-14.md`). Submissions close 8 December 2026, 08:00 UTC. |
