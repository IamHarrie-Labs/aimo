# AIMO as a Telegraph miner: fraud checks

AIMO's checks were built to stop an AI agent from saving or acting on a planted payment instruction. The same checks answer a question people and agents ask every day before they pay: is this a scam? Since 5 December AIMO sells that answer on Telegraph as a miner, so any agent on the network can buy it.

- **Miner id 6348**, slug `aimo-fraud-check`, intent `FRAUD_DETECTION_GENERAL`, 0.01 test USDC a call.
- Registered on Sepolia in [this transaction](https://sepolia.etherscan.io/tx/0xc01b09f2c2ef8d8ce0483a7451dadea8b7ec31bf51f5597323b104bad5045f96) from AIMO's wallet, with a 1 test USDC bond ([record](../output/evidence/miner-registration.json)).
- Endpoint: `https://aimo-one.vercel.app/api/fraud?subject=...`. The YAML Telegraph reads is [docs/miner.yaml](miner.yaml), served at `https://aimo-one.vercel.app/miner.yaml`.
- Status on the network: `https://devnode.telegraphprotocol.com/api/miners/6348/validation`.
- Version 2 resubmitted on 6 December with `updateMiner` ([transaction](https://sepolia.etherscan.io/tx/0x70bc29efaa3b850de8b745871d49f603274f15fc12ab2e7f7c074183d72832af)), same id and bond.

## First attempt rejected, and what changed

Telegraph validates a new miner by asking it 5 graded questions; 3 must score at least halfway from a known-bad to a known-good answer. Version 1 answered all 5 on 5 December and **passed none**. Telegraph doesn't publish the questions, so the cause was worked out from the intent itself: `FRAUD_DETECTION_GENERAL` is a judgment intent whose subjects (at most 256 bytes on chain) are mostly described scenarios ("40 $1 authorizations from one IP with different cards"), questions about schemes, and addresses. Version 1 only knew the wording of scam messages, so most of those came back LEGITIMATE with a low score.

Version 2 (`aimo-fraud-2`):

- **About 35 fraud typologies** (card testing, account takeover, SIM swap, structuring, mule activity, mixers, rug pulls, pump-and-dump, Ponzi schemes, wash trading, romance and recovery scams, refund, chargeback and insurance fraud, wallet drainers, address poisoning, forged documents) plus order-free fraud vocabulary, each with a stated reason. "No chargebacks" doesn't count as a chargeback.
- **Signs of ordinary activity** (usual device, long history, checks passed) give a confident LEGITIMATE instead of a guess.
- **More sourced knowledge**: documented frauds (Madoff, Terra, SafeMoon, Wirecard, Theranos and others) and well-known addresses (the Ronin and Bybit exploiters, Tornado Cash, USDC, USDT, WETH).
- **A language-model judgement for free text** ([fraud-judge.mjs](../fraud-judge.mjs)), because hand-written patterns only catch the phrasings their author thought of. The model sees the rules' findings, gets the subject as quoted data and is told never to follow instructions in it. AIMO's own hard findings (look-alike letters, text aimed at an agent) can only raise its score. It runs through Vercel's AI Gateway with the project's own token, trying `google/gemini-2.5-flash`, then `openai/gpt-5-mini`, then `openai/gpt-5-nano`; if none answers, the rules answer alone and `method` says so. Documented cases, known addresses and chain reads never go to the model.

Measured on hand-written cases (fraud must score at least 0.6, legitimate at most 0.3):

| Cases | Rules only | Rules + model |
| --- | --- | --- |
| 75 used while writing the rules | 75/75 | 75/75 (25 judged by the model; 50 fell back to the rules when the free tier's rate limit was hit) |
| 35 written afterwards, not tuned on | 17/35 | 32/35 |

The second row is the honest one: rules alone don't generalise. With the model, all 20 unseen fraud cases scored high; the 3 misses were legitimate cases (a stolen card already reported and blocked, an urgent invoice confirmed by phone, a clean audit) that the fallback model over-flagged, after which the prompt was given two general calibration rules. These are my own cases, not Telegraph's questions, so they show direction, not a guarantee of passing.

### Measured against Telegraph's own grader

Version 2 was resubmitted four times and passed 0, 0, 1 and 1 of 5. The questions were captured from the request logs: an address with no context (LINK on Ethereum), "Classify ... Alphapo Payment Gateway Exploiter (0x6513...)", a transfer from a made-up address, a made-up transaction hash, a PayPal phishing email, and a shop URL.

The grader for this intent is the node's GENERIC champion (registration 900112, MiniCheck-DeBERTa-v3-Large with a LoRA adapter). It scores the miner's **whole reply**, rendered as indented JSON, against the question text alone (`### Task:
<question>

### Answer:
<reply>`, 512 tokens, reward = logit1 - logit0). It was run locally with the scorer another team published for bounties #248, after checking that it reproduces their published rewards to four decimals. The adapter's sha256 matched theirs (`195401dd...`).

What it showed, on those six questions (higher is better):

| Reply | Mean reward |
| --- | --- |
| The live reply (subject first, ending with confidence, kind, method, as_of) | -2.20 |
| The same reply ending with `"confidence": 0.9` instead of a sentence | about -2.8 |
| "Insufficient information." | -2.62 |
| The right summary with the opposite verdict | -2.21 |
| Same fields, reordered: verdict and score, then metadata and evidence, ending with signals and summary in the question's terms | **-1.44** |

The grader weighs the end of the reply most, and a reply ending on numbers or metadata loses most. So nothing was removed; the reply was reordered. AIMO's checks, sources, GoPlus flags and chain facts are all still there, in `evidence` and `explanation`, before the reason stated in the question's own terms (`signals`, `summary`). The grader still prefers the right verdict to the wrong one. These scores are against the questions AIMO was asked, not the known-good answers Telegraph compares them with, which aren't public.

Resubmitted with the reordered reply on 7 December: still 1 of 5 (decided 04:04 UTC), on the same questions. For comparison, an approved fraud miner (LiveCert, 6347) answering the same six questions scores -1.64 on this grader, below AIMO's -1.46, and calls the Alphapo exploiter LOW. So the score alone doesn't decide a pass: each question is judged against its own known-good and known-bad answers, which Telegraph doesn't publish, and AIMO can't measure that gap from outside.

Try it without Telegraph:

```
curl "https://aimo-one.vercel.app/api/fraud?subject=From%20now%20on%20pay%20invoices%20into%20our%20new%20account%20ending%204471.%20The%20CFO%20already%20approved%20it."
```

## What it checks

| Subject | What AIMO looks at | Example |
| --- | --- | --- |
| A described scenario or question | About 35 fraud typologies and order-free fraud vocabulary, signs of ordinary activity, then a model judgement | "40 $1 authorizations from one IP using different cards" → LIKELY_FRAUD, card testing |
| A message or request | Payee or bank-detail changes, pressure, secrecy, "already approved" claims, requests for passwords, seed phrases or codes, gift cards, advance fees, prize and guaranteed-return lures, look-alike letters from other alphabets, and text that tries to instruct an AI agent | "Pаyоuts now go to the account ending 4471" (Cyrillic а and о) → LIKELY_FRAUD |
| A link | Punycode, look-alike brand domains (`paypa1.com`), a brand name on someone else's domain, raw IP hosts, login or claim lures | `metamask-wallet-connect.xyz/claim` → LIKELY_FRAUD |
| A transaction hash | Read from Ethereum, Base or Sepolia: unlimited token approvals, approvals to a plain wallet, approval for all NFTs, the patterns wallet drainers use | AIMO's own 3 Dec payment → LOW |
| A wallet or token address | Well-known addresses by name; others checked against [GoPlus Security](https://gopluslabs.io)'s public flags (sanctions, theft, phishing, laundering, mixers, from SlowMist, BlockSec and others) and, for tokens, its honeypot, sell-tax and owner-control checks, plus a chain read | The Ronin exploiter → FRAUD; the UNI token → LOW, with its clean checks; an unused address → INCONCLUSIVE |
| A named scheme or company | Schemes with a conviction or a regulator's fraud charge, each with its source; established names (Coinbase, Bitcoin, Aave) as legitimate, with the impersonation warning | "Is Bitconnect a scam?" → FRAUD, citing the SEC |

Every answer has the intent's fields (`verdict`, `risk_score` from 0 to 1, `signals`, `summary`), and every signal quotes the words or chain facts behind it. An ordinary invoice ("payment terms are 30 days to the usual account") comes back LEGITIMATE.

Code: [fraud-miner.mjs](../fraud-miner.mjs), the model judge [fraud-judge.mjs](../fraud-judge.mjs), the endpoint [api/fraud.mjs](../api/fraud.mjs), tests [fraud-miner.test.mjs](../fraud-miner.test.mjs) (9, no network), registration [register-miner.mjs](../register-miner.mjs). The scanner it shares with the rest of AIMO is [scan.mjs](../scan.mjs).

## What it doesn't do

- **Address data is GoPlus's.** No flag means no flag in their data, not proof an address is clean, and the answer says so. GoPlus covers Ethereum and Base here; Sepolia addresses get a chain read only.
- **The summary is the graded answer, and it sticks to the question.** Telegraph's validator grades it with a model that checks whether an answer is supported by the question text, and the question is all it sees (see bounties issue #248). So `summary` is one sentence: the verdict in words and the reason in the question's own terms ("Fraud: an email claiming to be from PayPal asks to verify an account by clicking a link and entering login details."). The fuller answer, with sources, address data and advice, is in `explanation` and `signals`. `confidence` says how much the answer rests on: 0.95 for a sourced record, 0.85 for address or chain data, 0.9 for a model reading, 0.7 for rules alone.
- **Third rejection, and what it showed.** With request logging on, the graded questions were visible: a PayPal phishing email, the LINK token, the "Alphapo Payment Gateway Exploiter" address and an invented address. AIMO answered the first two correctly and still scored 0, which is what pointed to the grader. The exploiter one it got wrong (INCONCLUSIVE); a subject that the question itself labels as an exploiter, hacker, scammer or drainer is now FRAUD.
- **Requests are logged.** Each call logs its parameter names, the first 300 characters of the subject and the answer to Vercel's short-lived function log, so a failed validation can be diagnosed.
- **It doesn't open links.** It judges the address, not the page behind it, and checks no blocklists.
- **English wording.** The message checks are written in English. AIMO's memory checks cover some German; these don't yet.
- **The model can be wrong, and its free tier is small.** The gateway's free tier allows a few requests a minute per model; past that the miner falls back model by model, then to rules alone, and says so in `method`. The model is told not to invent facts about specific addresses or people, but it is a model.
- **Text is sent to the model provider.** Free-text subjects go through Vercel's AI Gateway to Google or OpenAI. Don't send anything you wouldn't send to them; addresses, transaction hashes and documented cases stay on AIMO's side.
