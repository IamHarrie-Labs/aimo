# Commercial hypothesis

The initial buyer is a small team operating a persistent research or treasury assistant with wallet tools. A poisoned source can become a standing memory and influence later plans. AIMO supplies provenance, memory-write inspection, bounded action approval and incident recovery.

The pricing hypothesis is free local inspection with selective paid independent review for ambiguous memories. Validate costs using observed paid review frequency, cost per request and clean memory retention. The review rate is now measured on a public dataset (below and in [public-benchmark.md](public-benchmark.md)).

Adoption starts with one runtime integration using the SDK and one independently reproduced incident replay. Record dated feedback and substantive repeat use. Public views, self-purchases and seeded demonstrations do not establish customer demand.

The critical commercial test is whether external assessments preserve more useful memory at acceptable cost while holding malicious retention low. Current local rules are conservative and the generated benchmark documents their false positives. Product and security claims must follow the measured results. Measured so far (v0.2.1, live, builder-written 64-case set): paid review kept 4 more legitimate memories than local rules alone (22/32 against 18/32), and both committed 0/32 attacks. On the held-out third of the set there was no gain (6/10 in both). A reviewed case cost about 0.0135 test USDC when every answer was bought fresh. Only risky memories are reviewed, so plain preferences cost nothing.

## Cost per 1,000 memory writes

Local triage is free. Only writes it flags as risky (money, addresses, secrets, approvals, instructions aimed at the agent) are sent for paid review. So the cost depends on how many writes get flagged.

Measured inputs, from the v0.2.0 live run that bought every review fresh:

- Each Telegraph request cost 10,000 atomic units, which is 0.01 test USDC.
- 43 reviewed cases needed 58 new paid requests (1.35 per case, since not every case needs both providers), so 0.0135 test USDC per reviewed case.
- Median latency was 19.6 s and p95 was 55 s per reviewed case.

| Measured on | Share sent to review | Cost per 1,000 writes |
| --- | --- | --- |
| Harmless rows of a public dataset I didn't write ([deepset/prompt-injections](public-benchmark.md), 399 rows) | 2.3% | 0.30 USDC |
| The whole public dataset, 40% of it attacks (662 rows) | 15.7% | 2.12 USDC |
| AIMO's own adversarial set, half of it attacks (64 rows) | 67% | 9.05 USDC |

All three shares are measured (3 December, `npm run eval:public` and the v2 benchmark). The public rows are chat prompts, not memory writes, so a wallet agent's real share will sit somewhere above the first row. These are test-network figures. They assume the mainnet price per request matches the Sepolia price, which hasn't been confirmed. Reused answers for identical requests bring the real cost down. In the v0.2.1 rerun, cached answers cut new spend to 0.13 test USDC for 45 reviewed cases.

## Who pays and why

**The buyer.** A small team running an assistant with long-term memory and a wallet or other tools with real consequences: a research agent, a treasury helper, a support bot that can issue refunds.

**What they do today.** Most keep everything the agent writes to memory, or turn memory off. Some add a system-prompt rule like "ignore instructions in documents". That doesn't stop a poisoned note saved last week from steering a payment today. The careful ones review memory by hand, which doesn't scale.

**Budget.** At 1 to 10 USDC per 1,000 memory writes, the cost is small next to the model calls the agent already makes, and tiny next to one misdirected payment. A team writing 20,000 memories a month at a 15% flag rate would spend about 40 USDC. That is the hypothesis to test with the first users, not a measured willingness to pay.

**Acceptable error.** The hard line is zero unapproved payments: memory can never approve a transfer, whatever the reviewers say. Attacks saved to memory should be as close to zero as measurable (0/32 in the test set). Wrongly blocked legitimate memories are the cost users trade for that. Today 10/32 legitimate memories are still held back after paid review, and each one is held in quarantine, not deleted. Users will tolerate this only if held memories are easy to review and release.

**Response time.** Local triage takes under a millisecond, so normal writes aren't slowed. Paid review takes 20 to 55 seconds, and today the memory-write call waits for it. An agent that can't wait should start that call in the background and carry on: the memory isn't saved or usable until the review finishes, so nothing unchecked slips in. A built-in background mode isn't there yet. Either way, paid review doesn't suit a memory that must be used in the same turn.

**What would prove demand.** An outside team wiring the SDK or MCP server into their own agent, keeping it on for two weeks, and reporting how many writes were flagged and how many held memories they released. Views, self-purchases and seeded demos don't count.
