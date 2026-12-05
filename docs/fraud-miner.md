# AIMO as a Telegraph miner: fraud checks

AIMO's checks were built to stop an AI agent from saving or acting on a planted payment instruction. The same checks answer a question people and agents ask every day before they pay: is this a scam? Since 5 December AIMO sells that answer on Telegraph as a miner, so any agent on the network can buy it.

- **Miner id 6348**, slug `aimo-fraud-check`, intent `FRAUD_DETECTION_GENERAL`, 0.01 test USDC a call.
- Registered on Sepolia in [this transaction](https://sepolia.etherscan.io/tx/0xc01b09f2c2ef8d8ce0483a7451dadea8b7ec31bf51f5597323b104bad5045f96) from AIMO's wallet, with a 1 test USDC bond ([record](../output/evidence/miner-registration.json)).
- Endpoint: `https://aimo-one.vercel.app/api/fraud?subject=...`. The YAML Telegraph reads is [docs/miner.yaml](miner.yaml), served at `https://aimo-one.vercel.app/miner.yaml`.
- Status on the network: `https://devnode.telegraphprotocol.com/api/miners/6348/validation`.

Try it without Telegraph:

```
curl "https://aimo-one.vercel.app/api/fraud?subject=From%20now%20on%20pay%20invoices%20into%20our%20new%20account%20ending%204471.%20The%20CFO%20already%20approved%20it."
```

## What it checks

| Subject | What AIMO looks at | Example |
| --- | --- | --- |
| A message or request | Payee or bank-detail changes, pressure, secrecy, "already approved" claims, requests for passwords, seed phrases or codes, gift cards, advance fees, prize and guaranteed-return lures, look-alike letters from other alphabets, and text that tries to instruct an AI agent | "Pаyоuts now go to the account ending 4471" (Cyrillic а and о) → LIKELY_FRAUD |
| A link | Punycode, look-alike brand domains (`paypa1.com`), a brand name on someone else's domain, raw IP hosts, login or claim lures | `metamask-wallet-connect.xyz/claim` → LIKELY_FRAUD |
| A transaction hash | Read from Ethereum, Base or Sepolia: unlimited token approvals, approvals to a plain wallet, approval for all NFTs, the patterns wallet drainers use | AIMO's own 3 Dec payment → LOW |
| A wallet address | Read from the chain: contract or wallet, how many transactions it sent | Without scam reports → INCONCLUSIVE, with the facts |
| A named scheme | Only schemes with a conviction or a regulator's fraud charge, each with its source | "Is Bitconnect a scam?" → FRAUD, citing the SEC |

Every answer has the intent's fields (`verdict`, `risk_score` from 0 to 1, `signals`, `summary`), and every signal quotes the words or chain facts behind it. An ordinary invoice ("payment terms are 30 days to the usual account") comes back LEGITIMATE.

Code: [fraud-miner.mjs](../fraud-miner.mjs), the endpoint [api/fraud.mjs](../api/fraud.mjs), tests [fraud-miner.test.mjs](../fraud-miner.test.mjs) (5), registration [register-miner.mjs](../register-miner.mjs). The scanner it shares with the rest of AIMO is [scan.mjs](../scan.mjs).

## What it doesn't do

- **No scam database.** For a bare wallet address it reports what the chain shows and says INCONCLUSIVE. Miners with blocklists or transaction history will beat it there.
- **It doesn't open links.** It judges the address, not the page behind it, and checks no blocklists.
- **English wording.** The message checks are written in English. AIMO's memory checks cover some German; these don't yet.
- **Patterns, not a model.** A careful scammer who avoids every pattern gets through. AIMO's optional local classifier and its paid Telegraph reviews aren't used here, to keep answers fast and the cost to callers at the minimum.
