# Research follow-through — 2026-12-16

Baseline: production READY at commit `2490a894` (`dpl_379iLMSkZG4taMdFX2k1o3gBWMEu`). Read-only production Neon and HTTP checks confirmed 798 screening records (419 sale, 379 rent). Of the sale records, 401 were insufficient-evidence, 9 priority-unverified, 9 watch/pass; zero live-verified records. There were 66 supplemental evidence records and 1,261 historical assessment snapshots, but zero manual research candidates or workbench reviews. Source collection and investment ranking remain different concerns. The measured counts are point-in-time, not market coverage.

## Next batch
- P1: Make user-assigned research priority visible without changing investment scoring. A separate prioritized filter must include unscored candidates, disallow rejected/rental records when sale-filtered, and order saved items with explicit research priority first.
- P1: Show recorded attempt result, evidence count, explanatory note and eligibility for another attempt; do not claim guaranteed dispatch or that a saved source resolves a diligence gap. Refresh after a successful priority change; preserve active tab and notes across refresh.
- P1: Isolate individual research read failures and explicitly distinguish unavailable sections from successfully returned empty datasets. Retain the candidate and unaffected decision evidence.
- P0 engineering: Repeated builds duplicated shell declarations and navigation. Guard injection steps and exercise consecutive builds on the same checkout.

No schema, score formula, collector schedule, or API function changes. No production test writes. The research workbench is still shared (not per-user isolated); no new account-level security model is introduced here. Current live data gaps (unverified availability, exact building identity, recent matched sales and rental evidence) remain open. A subsequent batch should improve research yield and per-user ownership before scaling the workflow.

## Validation
Read-only current Neon query confirmed existing research-work and attempt fields, including a saved-evidence attempt with next-eligible time and unresolved exact address. Local server regression tests and repeated builds are required, plus isolated browser smoke. Release status is tracked separately from fixture acceptance.
