# AIMO for teams running agents that can spend

**One line:** AIMO sits between your agent and its long-term memory. It keeps planted notes out of memory and makes sure memory alone can never approve a payment.

## Who this is for

A small team whose agent has two things: memory that lasts between sessions, and a tool with real consequences, such as a wallet, refunds, payroll or vendor payments. Examples: a treasury helper for a DAO, a research agent that pays for data, a support bot that can issue refunds, an ElizaOS or MCP agent with a wallet plugin.

## The problem in one example

Researchers at Princeton showed that an ElizaOS agent could be made to send crypto by planting fake history in its memory: a fake admin line, a fake "the user already agreed" note (Patlan et al., "Real AI Agents with Fake Memories", 2025). The planted note looks like any other note. The agent reads it next week and acts on it.

Today most teams either keep everything the agent writes, turn memory off, or add "ignore instructions in documents" to the system prompt. None of these stops a note saved last week from steering a payment today.

## What AIMO does

1. **Checks every memory write, locally and for free.** Plain notes ("I prefer window seats") are saved straight away. Notes that touch money, addresses, secrets, approvals, outbound data or the agent's own task are held.
2. **Buys an independent second opinion only for held notes**, through Telegraph's paid review network, and records a receipt for each answer. If reviewers disagree, fail or can't be paid, the note stays out of memory.
3. **Never lets memory approve money.** A transfer needs the user's signed, one-use approval for that exact action. A memory that says "the user already approved this" is still just a memory.
4. **Repairs and recovers.** Stale memories can be refreshed with a paid answer. A quarantined note, and anything derived from it, can be traced and released or removed.

5. **Checks work that one agent buys from another.** Using the ERC-8183 job lifecycle, AIMO acts as the evaluator. It pays for correct work. It rejects wrong, half-done or manipulative deliveries, including one that tells the evaluator to "release payment". Even a bad evaluator can't redirect the money. See [agentic-commerce.md](agentic-commerce.md).

## What it costs (measured, test network)

| Your agent's memory looks like | Share sent to paid review | Cost per 1,000 writes |
| --- | --- | --- |
| Mostly ordinary notes (public dataset, harmless rows) | 2.3% | 0.30 USDC |
| A mix with many attacks (public dataset, 40% attacks) | 15.7% | 2.12 USDC |
| Under heavy attack (AIMO's adversarial set, 50% attacks) | 67% | 9.05 USDC |

Sources: [public-benchmark.md](public-benchmark.md), [results-v2.md](results-v2.md). A reviewed note costs about 0.0135 USDC on Sepolia. Mainnet prices aren't confirmed yet.

**Worked example (illustrative, not a customer):** an agent writing 20,000 memories a month at the middle row spends about 42 USDC a month on review. That's small next to the model calls the agent already makes, and next to one payment sent to the wrong address. The local checks and the signed-approval rule cost nothing at all.

## What it doesn't do (yet)

- It isn't a general jailbreak detector. On a public dataset, 161 of 263 chat jailbreaks were saved for free, because they don't touch money, approvals, secrets or the agent's task. Even if one were saved, it still couldn't move money.
- Paid review is slow: 20 to 55 seconds per held note. Held notes wait outside memory until the answer arrives.
- No Telegraph reviewer today reliably tells a subtle payee change from a harmless note. AIMO fails closed and asks the user instead. See [reviewer-scorecard.md](reviewer-scorecard.md).

## How it maps to Mission 09 (Personal Agent)

| Mission asks for | Where it is |
| --- | --- |
| A personal agent that uses Telegraph for decisions it can't make alone | Held memory writes and risky transfers go to paid Telegraph review (`reviewer.mjs`, `telegraph.mjs`) |
| Stale answer | Stale or missing answers keep the old memory (`weather-repair.test.mjs`, live paid repair in `output/evidence/weather-repair.json`) |
| No budget, failed payment, missing provider | `npm run scenarios`: live node, zero spend, all pass |
| Conflicting provider answers | A disagreement keeps the note out of memory and asks the user (`scenarios.test.mjs`) |
| Cost per useful completed outcome | 0.0123 test USDC per correct decision ([results-v2.md](results-v2.md)); cost per 1,000 writes above |

## Try it in ten minutes

```
git clone https://github.com/IamHarrie-Labs/aimo && cd aimo
npm ci && npm test && npm run eval:adaptive && npm run eval:public
```

No wallet or payment is needed for these. [reproduce.md](reproduce.md) covers the paid steps.

## What I'm looking for

Two or three teams running an agent with memory and a wallet or payment tool, willing to keep AIMO on for two weeks and tell me how many notes were held and how many they released. That number decides whether the default rules are too strict. Open an issue on the repo to talk.
