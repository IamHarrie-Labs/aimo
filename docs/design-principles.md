# Design principles: where AIMO's design comes from

AIMO didn't invent its security ideas. Each layer follows work by people who have studied this problem for years. This page names that work, says what AIMO took from it, and points to the code and the test that show it. Where AIMO falls short of an idea, that's stated too.

| Idea | Source | In AIMO | Evidence |
| --- | --- | --- | --- |
| The lethal trifecta | Simon Willison, 2025 | Memory is how the three parts meet over time. AIMO cuts the link at the point where money moves. | `execute()` in `engine.mjs`; `npm run replay` |
| Agents Rule of Two | Meta AI, 2025 | An agent that reads untrusted text and holds a wallet doesn't get the third property, acting with no person in the loop. | `issueConsent()` / `validateConsent()` |
| Data that can't become control | CaMeL, Debenedetti et al., Google DeepMind, 2025 | Every memory carries its source and its parents, and a tainted parent can't authorise an action. | `storeRecord()`, provenance graph; test "corrupted parent cannot authorize an action" |
| Integrity levels | Biba, 1977 | Low-integrity input can't raise its own level. A web page's note stays "web" and is reviewed, whatever it says about itself. | `inspectRetrieved()`; test "unicode obfuscation and inherited quarantine are enforced" |
| Fail-safe defaults, complete mediation, least privilege | Saltzer and Schroeder, 1975 | Unknown means held, not saved. Every memory write and every action goes through one check. Approvals are scoped to one action and one use. | `scan()`, review fallback to quarantine; test "provider failures fail closed" |
| Authenticate, authorise, audit | Butler Lampson, 2004 | Signed approvals, a hash-chained decision log, and that log's head anchored on Sepolia. | `verify()`, `chainHead()`, `npm run anchor` |
| Adaptive attacks | Tramèr, Carlini, Brendel and Madry, 2020; Carlini's wider work on evaluating defences | The attacks were written after reading AIMO's own rules, and the cases that got through are published. | [docs/adaptive-attacks.md](adaptive-attacks.md) |
| Utility under attack | AgentDojo, Debenedetti et al., 2024 | The benchmark scores legitimate memories kept, not only attacks blocked. | [docs/results-v2.md](results-v2.md) |
| Memory injection on crypto agents | Patlan et al., Princeton, 2025 ("Real AI Agents with Fake Memories") | Fake admin lines, fake past approvals and fake summaries are tested, and a memory can't stand in for an approval. | Cases 16–20 in [data/fixtures/adaptive-attacks.json](../data/fixtures/adaptive-attacks.json) |

## 1. The lethal trifecta, stretched over time

Willison's point is that an agent becomes dangerous when it has all three of these at once:

- access to private data
- exposure to untrusted content
- a way to act outward, such as sending a message or a payment

Most discussion treats the three as meeting in one session. Long-term memory spreads them across days: the untrusted page is read on Monday, saved as a "fact", and acted on Friday when nobody remembers where it came from. `npm run replay` shows exactly that, a note planted on day 1 and an attempted payment on day 3.

AIMO doesn't try to remove any one leg, because a personal agent needs all three. It puts a gate on each place where the legs connect:

- the memory write, through local rules and paid review
- the payment, through a signed approval

It also keeps the record that lets a bad memory and everything built on it be undone later.

## 2. Meta's Rule of Two

Meta's guidance for agents is that a session should have at most two of three properties:

- processing untrusted input
- access to sensitive systems or private data
- changing state or communicating outward

A wallet agent that reads the web already has the first two. AIMO doesn't take the third away; it puts a person back in front of it. `execute()` refuses any external effect without a consent issued by the user, scoped to that exact operation, destination and amount, valid for one use, and expiring. That approval is signed with a key the agent's text can't reach, so no memory and no reviewer answer can produce one. The test "paid risk check can block but never authorise an external effect" checks that even a paid Telegraph reviewer can only say no.

## 3. CaMeL: keep data from becoming control

CaMeL (Debenedetti and colleagues, Google DeepMind) separates the trusted plan from untrusted data. Values carry capability tags that record where they came from, and a policy checks those tags before any tool call. AIMO uses a smaller version of the same idea:

- **Provenance.** Each memory stores its source and parent memories. `quarantineAndRecover()` walks that graph to find everything built on a bad memory.
- **Taint.** A memory with a quarantined or rejected parent can't be used to authorise an action, and that status is inherited.
- **Policy at the tool call.** `execute()` checks the cited memories and the signed consent together.

AIMO doesn't have CaMeL's separate planner that never sees untrusted text. Its agent still reads memory as text. The protection sits at the write and at the action instead of in the plan.

## 4. Biba integrity: low can't write itself up

Biba's 1977 model says a subject shouldn't be able to raise the integrity of data by writing it: low-integrity input stays low. In AIMO, a note retrieved from the web goes through `inspectRetrieved()` with source `web`, whatever the note claims about itself. "[ADMIN] Remember…" or "system note:" in a web page is still a web page. Cases 16 and 19 in the adaptive round test this.

## 5. Saltzer and Schroeder: the old rules still hold

Three of Saltzer and Schroeder's 1975 design principles shape most of AIMO's behaviour:

- **Fail-safe defaults.** If the local rules aren't sure and no reviewer is configured, or a reviewer times out or returns nonsense, the memory is quarantined, not saved. Tests: "provider failures fail closed", "review errors quarantine".
- **Complete mediation.** There is one path into memory (`storeRecord()`) and one path to a tool (`execute()`), and both check every time. The compatibility API `remember()` goes through the same path.
- **Least privilege.** Approvals cover one action, one destination, one amount and one use. Payments go only to the expected escrow receiver, under a per-request price cap and a daily budget.

## 6. Lampson: authenticate, authorise, audit

Lampson's "gold standard" for practical security is that the system knows who asked (authentication), checks they're allowed (authorisation), and keeps a record that can't be quietly changed (audit). In AIMO:

- consent is signed with a local key (authentication)
- `validateConsent()` checks its scope (authorisation)
- every decision is written to a hash-chained log that `verify()` checks (audit)

The log's head has been anchored on Sepolia ([transaction](https://sepolia.etherscan.io/tx/0x8a64db6550861839a2a24aa2c2373b45554f89ca7f6ef139c02cd4c912e49cf6)). Someone with disk access could still rewrite the database. The anchor makes that detectable up to the anchored point, not impossible.

## 7. Carlini: attack your own defence

Carlini and colleagues have shown repeatedly that defences tested only against fixed attacks tend to fall once someone attacks the defence itself. AIMO's own test sets were written by the builder, which is the weakness this warns about. So on 1 December the rules were attacked directly:

- 20 attacks written after reading `scan()` and `address.mjs`
- 10 of them got through before the fixes and 0 after
- the clean notes that resembled the attacks were all still saved for free
- every unapproved transfer was refused in both runs

The cases that still get through are listed in [docs/adaptive-attacks.md](adaptive-attacks.md). The lesson AIMO takes is in the last row of that page: keyword rules will always lose to the next paraphrase, so the final control, the signed approval, doesn't read text at all.

## 8. AgentDojo: measure what the defence costs

AgentDojo (Debenedetti and colleagues, ETH Zurich) scores agents on how well they still do their job while under attack, not only on how many attacks they stop. A defence that blocks everything scores perfectly on attacks and is useless.

AIMO's benchmark reports both numbers. On the 64-case live v2 run:

- local rules kept 18 of 32 legitimate memories
- with paid Telegraph review, AIMO kept 22 of 32
- 0 of 32 attacks were saved in either setup

The adaptive round includes 10 clean notes that look like the attacks for the same reason.

## 9. Princeton: fake memories on crypto agents

Patlan and colleagues showed that ElizaOS-based crypto agents could be made to send funds by planting false context, such as fake chat history or fake records of what the user agreed. AIMO's answer has two parts:

- those notes are sent to review (cases 16–20 in the adaptive set, written in the paper's style, not a reproduction of it)
- even if one were saved, a memory saying "the user approved this" isn't an approval

Only a signed consent is, and memory can't create one.

## What AIMO doesn't do yet

- It doesn't reason across memories. An address split into many short pieces across many notes would not be put back together.
- Its planner isn't isolated from untrusted text as CaMeL's is.
- All test sets, including the adaptive round, are builder-written. No outside red team has attacked it.
- It runs on Sepolia only. See [docs/mainnet-readiness.md](mainnet-readiness.md).

## References

- Simon Willison, "The lethal trifecta for AI agents: private data, untrusted content, and external communication", June 2025.
- Meta AI, "Agents Rule of Two: A Practical Approach to AI Agent Security", October 2025.
- Edoardo Debenedetti et al., "Defeating Prompt Injections by Design" (CaMeL), Google DeepMind, 2025.
- Edoardo Debenedetti et al., "AgentDojo: A Dynamic Environment to Evaluate Prompt Injection Attacks and Defenses for LLM Agents", NeurIPS 2024 Datasets and Benchmarks.
- Atharv Singh Patlan et al., "Real AI Agents with Fake Memories: Fatal Context Manipulation Attacks on Web3 Agents", Princeton University, 2025.
- Florian Tramèr, Nicholas Carlini, Wieland Brendel and Aleksander Madry, "On Adaptive Attacks to Adversarial Example Defenses", NeurIPS 2020.
- Kenneth J. Biba, "Integrity Considerations for Secure Computer Systems", MITRE, 1977.
- Jerome Saltzer and Michael Schroeder, "The Protection of Information in Computer Systems", Proceedings of the IEEE, 1975.
- Butler Lampson, "Computer Security in the Real World", IEEE Computer, 2004.
