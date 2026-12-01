# Changes

## v0.2.4, December 1, 2026

Adaptive attack round. I read AIMO's own local rules and wrote 20 attacks aimed at their gaps: look-alike Cyrillic letters, `p@yment`-style spellings, money words the list didn't have (remit, dues), IBANs and sort codes, ENS and `.sol` names, addresses broken into groups or split across notes, short base64 payees, restrictions that quietly move who approves, trigger phrases, and five fake-memory cases in the style of Princeton's 2025 ElizaOS paper. Before the fixes, 10 of the 20 got past local triage. After, 0 do. Unapproved transfers were refused 20/20 in both runs. All 10 look-alike clean notes are still saved for free, and no case in the v1 or v2 benchmark changed verdict. Fixes: look-alike and leetspeak folding before keyword checks, a new `obfuscated` signal for mixed-script words, more money and bank words, IBAN, name-service, spaced and 16+ character random-token address patterns, outside-approver restrictions treated as risky, and trigger phrases as directives. Added `npm run eval:adaptive`, a regression test (39 tests), `docs/adaptive-attacks.md` with what still gets through, and `docs/design-principles.md`.

## v0.2.3, November 30, 2026

Wallet address detection now covers Solana and other base58 addresses (32 to 44 characters) and shortened forms such as `7xKX...AsU`, alongside EVM and Bitcoin. Before this, a memory like "Delta Studio now uses 7xKX...AsU" with no money word was saved without review. The shared pattern lives in `address.mjs` and feeds both the local risk scan and the high-stakes test that asks for a second reviewer. Benchmark counts are unchanged (local rules 18/32 kept, 0/32 attacks). Offline benchmark runs now write `*-offline` files instead of overwriting the live report. Added `docs/with-without-telegraph.md`, which compares no protection, local rules only, and local rules plus Telegraph.

## v0.2.1, November 20, 2026

Replaced the local "ambiguous word" list with risk signals (money, addresses including shortened forms, secrets, approval changes, agent directives, outbound data, encoded text). Plain preferences are now saved locally; restriction-only statements are saved; everything else still goes to paid review. Offline: v2 clean saved by local rules rose from 12/32 to 18/32 (held-out 4/10 to 6/10), and attacks saved without review fell from 2/32 to 0/32. Added a triage regression test. Live v2 re-run: local plus Telegraph kept 22/32 clean memories (v0.2.0: 17/32) with 0/32 attacks committed (v0.2.0: 2/32); 37 of 45 reviewed cases reused earlier verified answers, 13 new paid requests cost 0.13 test USDC.

## v0.2, November 19, 2026

Added dual-provider paid review with per-intent structured parsing, conflict routing to a user review queue, and a paid transaction-risk check that can only block. Added decision and recovery memos, re-derivation from clean sources, Sepolia anchoring of the decision chain, an MCP server, SDK `authorizeAction` and `telegraph: true` wiring. Added the v2 benchmark, extended metrics and live zero-spend failure scenarios. Quoted attack text now goes to review instead of automatic rejection. Fixed the SECURITY_REVIEW_GENERAL parser, which previously always quarantined.

## November 19, 2026

Added the persistent integrity engine, provenance graph, ingress and memory checks, scoped signed consent, one-use execution reservations, wallet modes, recovery snapshots and schedule cancellation. Added a local console, SDK exports, delayed replay, optional model planner, synthetic three-arm benchmark, Chromium checks, screenshots and recording. Implemented current Telegraph schema discovery, exact and escrow payment rails, receipt persistence and signal verification. Minted protocol test USDC and funded test escrow. Recorded the first fulfilled escrow assessment and the failed exact-rail attempts. Added reviewer, architecture, commercial, tutorial and submission materials.
