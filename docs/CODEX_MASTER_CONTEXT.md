# Edge — Master Product & Engineering Context

**Status:** authoritative  
**Date:** 2026-10-03

## 1. Product
Edge is a personal residential real-estate acquisition operating system, not only an analytics dashboard.

Core workflow:
**Discover → Understand → Investigate → Underwrite → Track → Compare → Decide**

The product should let a user discover an apartment, understand the neighborhood and current market, estimate value from completed comparable sales, compare current competing inventory, model a deal, record research, run due diligence, track changes, negotiate, and make a purchase decision without leaving Edge.

## 2. Evidence domains

### 2.1 Area Intelligence
Primary source: CBS and canonical official datasets.
Purpose: structural market, demographic, socioeconomic, housing, education, population, and trend context.

### 2.2 Closed transactions
Purpose: estimate property value based on executed sales.
Outputs: comp set, adjusted value range, price/m² evidence, similarity, confidence.

### 2.3 Active listings
Purpose: describe the competitive market now.
Outputs: asking benchmark, alternative inventory, listing percentile, DOM, price reductions, seller signals.

### 2.4 Future-change context
Urban renewal, statutory planning, XPLAN, transport/infrastructure.

### 2.5 User workflow evidence
Notes, stages, scenarios, due diligence, timeline, decisions.

These layers must remain semantically distinct in APIs, UI, scoring, and agents.

## 3. Canonical geography
One neighborhood source of truth must connect all datasets.
Target graph:
City → Neighborhood ↔ Statistical Area → Street → Parcel → Building → Property → Listing.

Mappings must carry:
- method
- confidence
- source evidence
- version
- validation date/observed time
- overlap/weight where relevant

## 4. Target primary navigation
- Discover
- Research
- My Deals
- Areas
- Compare

Secondary:
- Data
- Agents
- Admin

The current Opportunities page should eventually be absorbed conceptually into Discover/Research/My Deals. An opportunity is not a separate property universe.

## 5. Deal Room
The Property page becomes the main workspace once a listing is interesting.

Tabs:
- Overview
- Market
- Comps
- Area
- Deal
- Notes
- Due Diligence
- Timeline

Overview should clearly separate:
- seller asking price
- closed-transaction valuation range
- area benchmark
- active-listing benchmark
- why Edge surfaced the asset
- risks / missing evidence

## 6. Area Intelligence service
Target API:
`GET /api/neighborhoods/:id/intelligence`

Logical groups:
- market
- population
- socioeconomic
- education
- housing
- urban renewal
- planning
- infrastructure

Every metric should expose source, observation period, freshness, confidence, and mapping quality where relevant.

## 7. Comparable service
Target API:
`GET /api/properties/:id/comps`

Priority:
1. same building
2. same street
3. nearby
4. same neighborhood
5. broader fallback

Similarity dimensions:
- recency
- size
- rooms
- floor
- property/building type
- location
- building age where known

Return selected and rejected candidates, similarity/weights, reason, valuation range, confidence, and model version.

AI may explain the deterministic output but must not replace it.

## 8. Similar active listing service
Target API:
`GET /api/properties/:id/similar-listings`

Return subject-relative inventory including:
- current/original ask
- ask/m²
- size
- rooms
- floor
- DOM
- price reductions
- source
- distance
- similarity
- listing status

Summary:
- median competing ask
- median competing ask/m²
- subject percentile
- inventory count
- median DOM
- delta vs subject

## 9. Deal Engine
Target deterministic service with stored assumptions and scenarios.

Inputs:
- purchase/offer
- taxes
- legal/broker/appraisal
- renovation/furnishing
- financing
- rent
- vacancy
- maintenance
- exit assumptions

Outputs:
- acquisition cost
- equity
- debt service
- gross/net yield
- cash flow
- cash-on-cash
- projected equity/profit
- IRR
- break-even
- max purchase price for target return

Scenarios:
Conservative / Base / Upside / custom.

## 10. Workflow
Target stages:
Saved → Researching → Contacted → Visit Scheduled → Visited → Negotiating → Due Diligence → Offer → Closed.
Terminal: Rejected, with reason.

Notes are first-class records related to property/building/area/deal with categories and optional evidence.

Due diligence items support:
Unknown / In Progress / Verified / Issue / Not Applicable.

Timeline records discovery, save, price changes, contacts, visits, notes, scenario changes, new comps, planning changes, stage moves, offers, removal/republication.

## 11. Compare
Compare 2–6 candidate properties on:
- property basics
- valuation
- active market
- area
- deal economics
- risk
- data confidence

Do not reduce comparison to a single score.

## 12. Ask Edge
Existing architecture:
Ask Edge → SQL Agent → read-only SQL.

Extend with contextual identifiers and domain tools:
- get_property
- get_comps
- get_similar_listings
- get_area_intelligence
- get_deal
- get_notes
- get_due_diligence

Agent rules:
- separate source facts from derived values
- distinguish sale prices from asks
- surface missing evidence
- state sample/confidence where material
- use deterministic Deal Engine outputs

## 13. Phases

### Phase 0 — Architecture reconciliation — COMPLETE
Phase 0 is complete. The authoritative completion record is `docs/phase0-complete.md`.

Locked decisions:
- listing-first, canonical-property-aware asset identity
- one canonical neighborhood key
- CBS/official data for structural area analytics
- executed transactions for valuation
- active listings for live competitive context
- explicit evidence states: supported / provisional / insufficient_evidence / unavailable
- normalized workflow storage design
- Vercel serverless-function-count constraint and consolidated API pattern

Phase 0 also implemented server modules for:
- `server/valuationContext.ts`
- `server/activeMarketContext.ts`
- `server/areaContext.ts`

The full property response is composed through the existing `api/property.ts` entrypoint.

Important: current CBS neighborhood profiles remain provisional and `safe_for_score=false` until the official 2022 CBS neighborhood/statistical-area workbook can be successfully acquired and validated. Do not override this guardrail.

### Phase 1 — Market Intelligence services — COMPLETE
Identity + CBS/Area + Transactions/Valuation + Listings + Planning.

Acceptance passed: the listing-first property-context backend returns subject identity, deterministic closed-sale comps/valuation, separate active alternatives, neighborhood intelligence, planning/renewal/infrastructure context, and provenance/confidence.

Authoritative completion record: `docs/phase1-complete.md`.

### Phase 2 — Deal Room v1 — COMPLETE / LIVE IN PRODUCTION
Overview / Market / Comps / Area + contextual Ask Edge are implemented, merged and deployed.

Delivered:
- Deal Room Overview / Market / Comps / Area
- fair-value range from closed comparable sales
- separate active-market benchmark
- neighborhood intelligence and provisional CBS labeling
- renewal/planning/infrastructure context
- seller signals and listing source link
- contextual Ask Edge using bounded listing/property/building/neighborhood IDs and active tab
- reconstruction-safe frontend injection
- green Phase 2 server/frontend CI

Phase 2 merge:
`a9934f4f9f0635a7f74927cb537e028d8e051c02`

Production deployment that first carried Phase 2:
`5bff900322b6f6072ef25cacc1f7533f8dbdc78f`

### Phase 2.1 — Evidence stabilization — COMPLETE
Authoritative completion record:
`docs/phase2.1-complete.md`

Delivered:
- one confidence scale: 0–1
- active-market hard eligibility and stricter evidence thresholds
- rejected active candidates with reasons
- lifecycle-aware DOM / seller evidence
- truthful exact-item vs search-page source provenance
- Deal Room evidence messaging
- regression coverage and green production build

### Phase 3 — Investment workflow
Deal Engine + scenarios + Notes + My Deals + stages + due diligence + timeline.

### Phase 4 — Discover & Research
Top opportunities, explanations, changes since last visit, cards/table/map, saved searches, opportunity consolidation.

### Phase 5 — Decision tools
Compare, advanced due diligence, negotiation support, max purchase price, scenario comparison.

### Phase 6 — Monitoring
Listing changes, new comps, CBS updates, planning/renewal changes, thesis-change events, next-action reminders.

## 14. Source-of-truth override
Some older repository docs refer to OVER deals as the primary market source. Where there is conflict, use this rule:
- **CBS + official canonical datasets:** area structural analytics/trends
- **closed executed transactions:** property valuation
- **active listings:** current competitive context
- **planning/renewal/infrastructure:** future-change context


## 15. Current implementation baseline after Phase 0

### Current system of record
Neon PostgreSQL + PostGIS.

Production branch:
`br-gentle-hat-b4hixvjz`

Phase 0 validation branch:
`br-mute-violet-b4ibdibv`

### Live data baseline observed in Phase 0
Approximate audit counts:
- transactions: 1,049
- eligible comparable transactions: 900
- sale listings: 42
- listing snapshots: 42
- rental listings: 1
- neighborhoods: 31
- curated neighborhood/statistical-area mappings: 9
- neighborhood CBS profile rows: 8
- neighborhood market periods: 83
- neighborhood metric snapshots: 108
- canonical properties: 0
- canonical buildings: 0
- deals: 0
- subscriptions: 2

These numbers are snapshots, not hardcoded business rules.

### Identity state
Current production is listing-first.

Do not assume `property_id` or `building_id` exists.

Minimum investor asset identity:
```ts
{
  listingId: string;
  propertyId?: string | null;
  buildingId?: string | null;
  neighborhoodId?: string | null;
}
```

Deal Room, notes and workflow must function before canonical property/building enrichment is complete.

### CBS state
Available physical research layers include:
- Census 2022
- Area Population 2023
- Area Population 2024

Current focus-neighborhood profiles are deliberately provisional.

Never promote them to deterministic score inputs unless:
1. official crosswalk evidence is acquired,
2. statistical-area membership is reconciled,
3. mapping/version provenance is stored,
4. the profile is explicitly marked analytics-safe.

Until then:
- display is allowed with provisional labeling
- explanatory agent use is allowed with caveat
- deterministic opportunity scoring should not depend on the provisional profile

### Valuation v1 implementation
Module:
`server/valuationContext.ts`

Executed-sale evidence only.

Current similarity dimensions:
- canonical neighborhood
- apartment area
- rooms
- floor
- transaction recency

Duplicate sale representations are collapsed by a fingerprint consisting of:
- deal date
- sale price
- area
- rooms
- floor

Outputs:
- selected comparable sales
- similarity and weight
- low/base/high valuation
- base price/m²
- discount to base valuation
- evidence sample size
- confidence
- model version
- limitation notes

Next enrichment:
same building → same street → nearby/distance → neighborhood fallback once identity/location coverage supports it.

### Active-market v1 implementation
Module:
`server/activeMarketContext.ts`

Active listings remain separate from valuation.

Current matching dimensions:
- neighborhood
- area
- rooms
- floor

Outputs:
- similar active inventory
- median ask
- median ask/m²
- median DOM
- subject asking percentile
- subject delta to median
- price reduction/seller context
- evidence status/confidence

Sparse inventory must remain provisional rather than producing false precision.

### Area Context v1 implementation
Module:
`server/areaContext.ts`

Uses:
- `semantic_neighborhood_summary`
- `semantic_neighborhood_cbs_profile`

It propagates CBS mapping quality into the API response.

### Property context entrypoint
Use the existing:
`api/property.ts?id=<listing-id>`

For subscribed/full assets, the target response composition is:
- listing
- legacy comps
- valuation
- activeMarket
- areaContext
- renewal
- plans
- infrastructure
- listing history
- seller signals
- rental evidence
- opportunity score
- confidence

Do not create separate serverless API files merely to mirror these sections.

### Vercel constraint
The current Vercel plan has a maximum of 12 Serverless Functions per deployment.

Architecture rule:
- domain logic belongs in `server/`
- use consolidated API entrypoints/routers
- count functions before adding files under `api/`

A Phase 0 attempt to add standalone valuation and similar-listing endpoints exceeded this limit and was reverted/consolidated.

### Deal workflow storage
Draft additive migration:
`db/028_deal_workflow_normalization.sql`

Validated on the isolated Neon branch.

Defines:
- `deal_scenarios`
- `investment_notes`
- `due_diligence_items`
- `deal_events`

Do not apply to production automatically.
Apply when the corresponding workflow phase begins and after migration review.

## 16. Codex execution model

Codex should use one main orchestrator and bounded specialist agents.

The orchestrator owns:
- contracts
- dependency ordering
- integration
- migration review
- acceptance
- regression prevention

Parallel agents should not redefine shared concepts.

Recommended Phase 1 tracks:
1. Identity/Geo enrichment
2. CBS/Area Intelligence
3. Transactions/Valuation
4. Listings/Active Market
5. Planning/Renewal
6. API integration
7. QA/Evals

Frontend Deal Room work begins only after the property-context backend contract passes integration verification.

## 17. Completed delivery through Phase 2.1

Phase 0: COMPLETE  
Phase 1: COMPLETE  
Phase 2: COMPLETE and deployed  
Phase 2.1: COMPLETE in code and CI; production release follows the normal merge/deploy gate.

Completion records:
- `docs/phase0-complete.md`
- `docs/phase1-complete.md`
- `docs/phase2-release.md`
- `docs/phase2.1-complete.md`

Current property research stack:
1. listing-first asset identity
2. deterministic closed-sale valuation v2
3. active-market comparison v2.1
4. neighborhood intelligence
5. planning/renewal/infrastructure
6. Deal Room Overview / Market / Comps / Area
7. contextual Ask Edge

Evidence rules after Phase 2.1:
- all confidence values are 0–1
- missing evidence is never zero
- small active inventory remains provisional
- active candidates must pass hard size/room eligibility before similarity scoring
- rejected active candidates keep reasons
- one listing observation does not imply DOM=0
- source/search pages are not labeled as exact listing pages
- provisional CBS metrics remain display-only and are not score-safe

CBS official crosswalk acquisition remains an enrichment task, not permission to weaken the evidence guardrail.

## 18. Phase 0 references

Codex must read these before Phase 1 changes:
- `AGENTS.md`
- `docs/CODEX_MASTER_CONTEXT.md`
- `docs/phase0-complete.md`
- `docs/phase0-architecture-reconciliation.md`
- `docs/phase0-data-lineage.md`
- `docs/phase1-service-contracts.md`
- `server/contracts/investmentContext.ts`

If an older document conflicts with these files, this master context plus `phase0-complete.md` are authoritative.


## 19. Phase 2.1 stabilized application state — 2026-10-03

Phase 2 is live in production and Phase 2.1 closes the evidence-quality gaps found during the first Deal Room review.

### Stabilized evidence contract
- `EvidenceMeta.confidence` is normalized to 0–1.
- Active-market `supported` requires at least 5 eligible listings and average similarity >= 0.70.
- Active candidate hard eligibility: area ±25%, rooms ±1, valid ask, then similarity >= 0.55.
- Rejected active candidates remain explainable.
- DOM is null until at least two observations span one or more days.
- Seller price-reduction evidence remains unverified until lifecycle support exists.
- Listing source URLs carry `item | search | unknown` provenance.

### Real-data behavior
For the 115m² / 4-room Drayfus 25 validation asset, the previously returned 52m², 80m² and 85m² active listings are no longer presented as supported comparable inventory. This is intentional: no benchmark is better than a misleading benchmark.

### Remaining non-blocking enrichment
- canonical property/building/street/parcel coverage
- stronger coordinates and distance-based matching
- more listing snapshots over time
- exact item URLs for legacy Yad2 records where recoverable
- official CBS crosswalk validation
- broader rental coverage

These do not reopen Phase 0–2 architecture.



## 21. Phase 3 implementation status — IN PROGRESS

Branch:
`phase3-investment-workflow`

### Implemented so far

#### Deterministic Deal Engine
Module:
`server/dealEngine.ts`

Supports:
- acquisition cost
- equity required
- debt service
- gross / net yield
- cash flow
- cash-on-cash
- exit value / equity / projected profit
- IRR
- break-even monthly rent
- max purchase price for target return

No LLM calculation path is used.

#### Normalized workflow service
Module:
`server/dealWorkflow.ts`

Supports:
- create/open deal from listing
- pipeline stage changes
- rejection reason payload
- next action
- offer
- scenarios
- notes
- due diligence
- timeline events

The service is exposed through the existing consolidated `api/opportunities.ts` router so no new Vercel serverless function is added.

#### My Deals
UI component:
`ui/MyDeals.tsx`

Pipeline workspace displays:
- current stage
- property/listing identity
- ask
- primary scenario output
- next action
- last activity
- DD issue count

#### Deal Room workflow tabs
Added:
- Deal
- Notes
- Due Diligence
- Timeline

Scenario UI supports:
- Conservative
- Base
- Upside
- Custom

Rejected stage captures a rejection reason.

#### Historical property context
Requested during Phase 3 and implemented as a first-class property-page layer.

Module:
`server/propertyHistoryContext.ts`

The property page now separates:
1. strict active similar listings;
2. selected valuation comps;
3. broader-but-still-subject-relevant historical executed sales from `transactions`;
4. neighborhood closed-sale trends from `neighborhood_market_periods`.

Historical sale eligibility:
- same canonical neighborhood
- area within ±25% when known
- rooms within ±1 when known
- similarity >= 0.60
- duplicate transaction fingerprints collapsed upstream in valuation logic where applicable

Trend context includes:
- executed transaction count
- median executed price
- median / P25 / P75 price per m²
- active sale inventory
- median asking price per m²
- asking-to-executed premium
- transaction confidence
- 12-month change summary

Trend data is contextual and must not be substituted directly into deterministic subject valuation.

### Validation completed

Phase 3 CI currently passes:
- server typecheck
- Phase 2.1 regression suite
- Deal Engine regression suite
- historical-market regression coverage
- reconstructed production frontend build

The additive workflow migration `db/028_deal_workflow_normalization.sql` passed on the isolated Neon branch.

Real listing persistence validation on the isolated branch:
- listing: דרייפוס 25
- deal created
- stage changed Saved → Researching
- scenario persisted
- note persisted
- DD item persisted as Verified
- timeline events persisted

### Production migration status

The Phase 3 additive workflow migration is now **APPLIED TO PRODUCTION** with explicit user approval.

Production now contains:
- `deal_scenarios`
- `investment_notes`
- `due_diligence_items`
- `deal_events`

Verified production indexes include:
- `deal_scenarios_one_primary_idx`
- `deal_scenarios_deal_idx`
- `investment_notes_deal_idx`
- `investment_notes_listing_idx`
- `investment_notes_neighborhood_idx`
- `due_diligence_deal_status_idx`
- `deal_events_deal_time_idx`
- `deal_events_listing_time_idx`

The migration executed successfully as one transaction against production Neon.

Phase 3 is no longer blocked on schema availability. Continue with integration acceptance, workflow UI, contextual agent support, merge/deploy and production smoke tests.


## 22. Renewal project research and navigation — 2026-10-05

New first-class project directory/profile uses the existing `/api/renewal` function and additive migration `031_renewal_project_profiles.sql`. See `docs/renewal-project-research.md` for prioritized source research, source links, remaining adapters and exact delivery contracts.

Project planning, permits, execution, reported signatures and developer forecasts stay separate. Claims carry source kind/date/URL/locator and evidence status. Missing data and scope conflicts remain visible. Project-address membership is explicit; a neighborhood/project proximity match never grants an apartment renewal rights.

Saadia Gaon Oron developer research is separate from official legacy infill plan חפ/2278. Number 8 remains unverified. Reported developer units are attributed facts and do not overwrite collector/official project counts. Existing street-only candidate listings remain unchanged.

Navigation introduces project directory/details and property URLs with return context, and opens the real Areas map from primary navigation. Project rows link through neighborhood and property screens. Future project sources prioritize official boundary/parcel identity, planning/committee documents, building files, executed sales and registry/contract evidence.

Release note: publication authorized on 2026-10-05. GitHub Actions run 37313873168 passed the build and 24 domain/regression tests, applied the additive production migration and seed, and validated real project/address/market contracts. Production release is promoted through main after these checks. House 8 remains unverified; no listings or subscriptions changed. Local browser fixtures remain unexecuted because Chromium is unavailable; production browser acceptance is checked separately during release.

## 23. UX recovery plan — 2026-10-05

See `docs/ux-workflow-plan.md` for observed live UX defects, ordered work and acceptance gates. First batch fixes project list/detail state isolation and render recovery, unifies radar area entry with the canonical map, adds city/radar selectors and remembered Haifa context, and makes follow vs deal initiation explicit. Valuation and active-market evidence labels are shown separately. No new API function or schema is needed. Remaining work includes research filter/scroll restoration, column simplification, actionable evidence-gap tasks and isolated write/agent acceptance. Status must follow actual CI and production acceptance; implementation alone is not completion.

UX first-batch validation: GitHub Actions 37344187882 passed build, 24 domain regressions and desktop/mobile project navigation fixtures, including delayed/malformed API responses and radar→canonical area. Main promotion follows this acceptance; production smoke is a separate release check. Remaining P2/P3 plan work stays open.

Production radar IDs were found to be slugs. The map resolves them through canonical neighborhood rows before requests and normalizes its URL. Final browser acceptance run 37345306175 verifies the real slug/UUID boundary, not an all-UUID fixture. Initial live profile smoke passed; canonical radar smoke follows the corrective release.


## 24. Research UX and investor workflow review — 2026-10-05

Research P2a now uses six core columns, expandable detail, explicit Hebrew filters and draft/applied status, URL-backed filters/sort/paging, session-backed return position, and HTTP/shape errors separate from empty results. Unset numeric filters are omitted because the existing endpoint parses an empty string as zero. Research benchmark labels explicitly describe the 18-month neighborhood median rather than subject-specific valuation. Failed note saves preserve the draft; errors are visible in each workflow section. No schema, finance/valuation calculation, collector or API function changes; 12 entrypoints remain.

GitHub Actions 37348584746 passed build, 24 domain regressions and project/research desktop/mobile fixture suites. Initial fixture contract/label failures and the genuine mobile table-margin overflow were corrected before promotion. Live read-only research API price filtering returned 14 valid rows. Production release and smoke follow the gate; no production QA deal was created.

See `docs/investor-workflow-review-2026-10-05.md`. Live Saadia listing review found a search-page source, missing house/building identity, neighborhood-only comparables with mostly missing addresses, and inconsistent lifecycle values across neighborhood list and Deal Room. Prior Phase 3 isolated database persistence is documented above; it is not a fresh full UI acceptance. Remaining priorities: benchmark/lifecycle evidence consistency, actionable DD evidence and identity tasks, complete explicit underwriting assumptions/scenario switching, stage guidance/workspace, then isolated full-flow and agent acceptance.

## 25. Actionable deal workspace and acceptance — 2026-10-05

Implemented maintained `ui/DealWorkspace.tsx`, copied through injection to the reconstructed UI: source/findings DD editor, identity check, independent owner/due/source/result tasks, complete explicit underwriting fields, loaded saved assumptions (including zero loan), selected outputs vs dirty draft, scenario comparison, stage save/cancel and next-action guidance. Pipeline carries exact deal ID/section and validates listing/deal match; candidates can be compared. Area sections have abort-safe delayed/loading/error/retry states. Benchmark gaps use below/above wording without changing valuation formulas; observed lifecycle >=2 snapshots separated by >=1 day is consistent across area/research/property/active inventory/dashboard/opportunities.

`createWorkflowService` accepts injected database adapters for actual PostgreSQL tests. Creation and multi-write scenario/notes/DD/stage/offer/task operations are transactional; induced SQL failure tests preserve prior saved state. New task schema `032_deal_tasks.sql` is additive and idempotent; task completion does not modify DD verification. It is gated behind explicit workflow-release branch acceptance and existing configured DATABASE_URL, not preview credentials or QA writes to production. No new function or cron; function count 12.

Initial acceptance 37359456259 passed build, 37 domain/persistence/agent-safety/SQL regressions and project/research/workflow desktop/mobile suites. The workflow browser drives the real service on disposable PGlite PostgreSQL. Production schema audit verified existing contracts and taskSchemaReady=false. Preview lacks DATABASE_URL; do not extract/copy production credentials to it. Subsequent acceptance adds actual read-only GET handlers against the configured CI database and isolates assistant conversations by property identity. Final release/run evidence must be appended after it passes; do not infer real deal truth or paid-agent correctness from fixtures.


## 26. Final workflow release and source lifecycle repair — 2026-10-05

Accepted executable code on main (later commits only update documentation): 8d16b994ac920a3a2e063f0555e20e436c4f8627. CI 37364958208 passed build, 40 tests, all three desktop/mobile browser suites, actual live read-only handlers, additive 032 task schema and reviewed 033 lifecycle reconciliation. Production dpl_84ckfRFVyjGT6kM6gcLEGjTfqR26 is READY at https://edge-real-estate.vercel.app (Vite, build 36.2s). Actual post-deploy property/research/deals/edge-data GETs returned 200. No production QA deals; live pipeline remains empty, so isolated PostgreSQL persistence tests are not evidence of a user's existing live deal.

First paid public agent inspection exposed stale DOM=1 in semantic_listing_market_benchmarks despite UI lifecycle NULL. 033 now reconciles derived benchmark lifecycle plus listing_seller_signals and semantic dictionary; future neighborhoodAnalytics uses >=2 snapshots and >=1 observed day. Fingerprint verified asking/valuation/confidence unchanged; listings/snapshots/user workflow untouched. Actual benchmark/seller DOM for reviewed Saadia subject is NULL. SQL failures now retain safe failed-query evidence and schema retry guidance without raw errors. Live agent focused follow-up run 37365808869 was cancelled before any steps ran. It sent zero model questions; cancellation reason is unknown. Do not auto-rerun a cancelled workflow. Post-fix live model response verification remains NOT EXECUTED, distinct from accepted code and actual derived DB checks. The initial pre-fix public agent question ran and exposed the corrected cache inconsistency. Do not infer live paid model correctness from unit mocks.

Public agent readiness: configured true,31 neighborhoods, direct transaction/scored coverage2, listing coverage28, census coverage0. Collection coverage is not comprehensive market truth. Reviewed Saadia still lacks house/building identity and a precise listing source; comps mostly neighborhood-only/missing addresses. Saved search, structured visit form and document repository are future product extensions, not implemented in this repair.

Main local execution and browser disconnected (environment_offline); corrective code persisted through authorized GitHub connector. Local corrective files are not verified synced. On recovery inspect git status first and preserve user edits in docs/renewal-project-research.md, do not reset. Accepted corrective files and final notes are durable in repository. Preview has no DATABASE_URL; never extract prod credentials to it. Existing CI secret was used only for reviewed operations. Runtime scan found known DEP0169 warnings on HTTP200 only; Drains list empty; point-in-time monitoring only.

## 27. Prioritized candidate research — December 2026

Production baseline on 2026-12-16: `2490a894` READY, current-market cohort research, address/parcel history, separate reviewed facts and assessment history, manual unverified candidates, focused and exploration work queues. See `docs/releases/2026-12-16-research-progress.md` for the read-only baseline and follow-through batch. Explicit user priority must remain independent of investment score and live verification. User-specific ownership remains unresolved; the workbench is shared. Do not treat a research task's source retrieval as sufficient verification, or a missing/failed section as a negative finding. No production test records.


## 28. Investment outcome audit — 2026-12-22 (current priorities)

See [live outcome review](reviews/edge-product-review-2026-12-22.md). Current main/production `1dd7bcb9` READY, compact home and prioritized research live. Preserve previous accepted phases and evidence guards. In the current read-only decision-readiness view, 431/431 sale candidates require research; 0 live-verified, 0 fresh-sales, 0 verified rent sample. 389 sale and 395 rental Yad2 staging rows await detail; OVER city sync remains pilot-only/unverified. One viable diligence lead, Weissburg 5, not a purchase recommendation. Evidence rendering defect hides stored sales/rent amounts; duplication of same renewal plan appears in the UI. External planning reports do not confer rights.

| Finding ID | Priority | Buyer impact / deliverable | Dependencies | DoD / acceptance | Verification | Status |
| --- | --- | --- | --- | --- | --- | --- |
| EDGE-REV-20261222-01 | P0 | Known research prices disappear; normalize typed supplemental evidence including aliases, units, dates and relation. | Existing evidence schema/source contracts | Preserve source values in UI/API, missing stays null, asks separate from closed deals, no score promotion | Weissburg real-shape fixtures and desktop/mobile UI acceptance | Proposed; reproduced live |
| EDGE-REV-20261222-02 | P0 | No live inventory/updated comps; authorized alternative item/activity verification and recent transactions address/parcel acquisition | Source access, stable IDs, dedup, checkpoint & source health | Pilot exact leads or truthful withdrawn/conflicting outcomes; current suitable sale comps or an explicit acquisition blocker; measure by city/gate | Read-only Neon readiness, source links, real item checks, last observation | Proposed; measured gap |
| EDGE-REV-20261222-03 | P1 | Convert research into a decision-first shortlist and prioritize highest information gain, independent of score and user preference | 01/02; existing work queues, evidence states | Small 3–5 candidate batch, ranked thesis, unresolved gates, next task, costs/outcome, dispute and stop reasons; no fake winners | Same-candidate audit, do not count source retrieval as verification | Proposed; carry forward Dec 16 yield work |
| EDGE-REV-20261222-04 | P1 | Canonical plan/compound identity and current official stage / actual building membership | Current official plan records, source lineage, parcel identity | Yoseftal duplicate plan reconciled without erasing legitimate distinct compounds; source dates and scope; verified rights only when supported | Weissburg detail to plan and back; DB identity/lineage assertions | Proposed; duplicate display reproduced |
| EDGE-REV-20261222-05 | P1 | Decision dossier with no-renewal, delayed and upside scenarios using existing deterministic engine | 01–04; actual rent, user funding/cost inputs, documented comparable evidence | Source-bound editable assumptions, max price or explicit insufficient evidence, downside/timeline and next action; no automatic entitlement | Existing regression + isolated write and desktop/mobile journeys | Proposed |
| EDGE-REV-20261222-06 | P1 | Investigate broad view query timeout without assuming production UI fails | Actual query plan and current data volumes | Profile bounded SQL/API, identify bottleneck or close hypothesis | Read-only route/latency and view checks | Investigation |

Next batch: 01 + 02 before additional UX or scoring expansion, then decision-focused research (03,04,05). Done means source→DB→API→UI traceability and fewer unresolved decision gates, not that the system must recommend a purchase. Do not weaken current decision-readiness safeguards. Preserve per-user workbench ownership as unresolved and existing Vercel constraints. This audit is partial (desktop home and one candidate; no paid agent, mobile, isolated writes or deployment). No production data changed.


## Decision intelligence — December 22 evening
See [decision intelligence review](reviews/edge-decision-intelligence-2026-12-22-evening.md). Implemented read-only `investment-context-v1` atop canonical tables and research evidence: provisional demographic profile with source years, market sample freshness/dispersion, plan identity deduplication/stage and consistent unit-count sums, planning/infrastructure coverage, exact-ID/price-agreeing indexed area research calculation and action gates. Existing scores unchanged; no evidence promotion or inferred supply/rights. Home lazy comparison and candidate overview/area tab connect to filtered research and sources. Four simulated investor jobs and real-row replay are the first acceptance evidence; actual user testing, XPLAN normalization, transaction freshness, CBS boundary verification and building membership remain open. See EDGE-DI-01..06; prioritize freshness and structured coverage over more widget surfaces. Release requires CI and live read-only proof.


## Statutory planning and source readiness follow-through — December 22
[Review and real-row coverage](reviews/edge-statutory-planning-2026-12-22-evening.md). EDGE-DI-03: 334/334 raw XPLAN identifiers and 331 status fields were available, but misparsed; only 60/334 previous assignments actually intersected the stored boundary. Read-time source-linked normalized plans are now selected by actual valid polygon intersection, source jurisdiction and stable plan number; historical status only, no inferred unit counts or building membership. Corrected next-run XPLAN ingestion contract without production writes or a new collector run; old raw/canonical data retained. EDGE-DI-02/EDGE-REV-20261222-02: access required/HTTP 401 on closed-sales archive, last sync 2026-11-07; all three city pilot sync successes unknown, raw latest deal Aug 23/Aug 5/Jul 18. Expose source health independently from historical freshness. No added scoring or new Vercel functions. 85 local and 5 cross-jurisdiction neighborhood-plan memberships after replay, not a unique-country supply count; next batch source access and current matched comps, multipart geometry + housing semantics, official parcel membership and city/neighborhood crosswalk. Release gated on CI and live checks; see review for customer and acquisition limitations.

## 29. Source stability and investor acceptance — 2026-12-26

See [live audit](reviews/edge-product-review-2026-12-26.md). Main production 273e5820 READY. **Data collection is not accepted:** 0/6 complete backfills, 824 pending detail records, 0 verified active across 460 sale research candidates, 36 OVER datasets authorization blocked and 10 stale. Eight ready staged records processed in this turn (seven filtered for age, one eligible apartment durably projected). Five leads meet historical price-priority, not live investment recommendations. Allenby 109 detail/economics/area/renewal works read-only, but comparable sales dated July, no qualifying rent sample and no exact project membership. Existing daily collector prompt now minimizes extra search-only discoveries, completes validated page, preserves cutoff, rotates live scopes and reports acquisition vs projection independently. No paid providers or permission bypass.

| Finding | Priority | Current deliverable and acceptance | Status |
|---|---|---|---|
| EDGE-REV-20261222-02 | P0 | Complete validated checkpoints all 6 scopes; two consecutive bounded incremental cycles after backfill; measure usable fresh apartment/rent coverage and exactly-once projection, access-restoration or explicit authorized-import blocker for closed sales | Partial, source blocked |
| EDGE-REV-20261226-01 | P0 | Phase1 CI failed obsolete numeric market confidence fixture; test actual historical categorical confidence and provisional/stale contract + CBS numeric normalization; require green CI prior to release | Test corrected on review branch, CI pending |
| EDGE-REV-20261222-03/04/05 | P1 | Evaluate 3–5 real leads with exact activity/identity, dated and appropriate sales/rent, official parcel membership and explicit funding/cost; scenario calculations and isolated persistence, desktop/mobile | Read-only lead partially verified; acquisition outcome not accepted |

No closure of earlier source/evidence gates. Do not weaken unknown/null, freshness, license, confidence or identity guards. Existing review finding 01 supplemental rendering partial (Allenby rent visible, Weissburg not retested); 06 latency still investigation. No new API entrypoints or deployment required for docs/test-only changes; preserve release gates. 


### Dec 26 — Netanya rental evidence follow-through
- Actual permitted browser feed in Netanya rent: 1,165 displayed results, page 1 contains 44 explicit item IDs; saved page before detail checks, 37 new pending staged and 7 existing search candidates retained. Three Kiryat Nordau details checked; 2 timely records (4,800/60 sqm/3 rooms; 7,900/118 sqm/5 rooms) projected to canonical rental snapshots, 1 old filtered. Page remains incomplete (41 details pending); no scope completion or activity verification. Dataset now 8 Haifa sale, 1 Haifa rent, 2 Netanya rent; no duplicate keys, 851 pending.
- Reproduced gap: `edge_candidate_rent_context_v1` excludes `processed` unverified inventory even with a matching fresh native browser detail. Proposed additive migration `db/20261226_rent_processed_evidence.sql` admits only recent detail-verified processed agent-browser records with matching price into **discovery_asking**, never verified_asking; five-sample, comparability and readiness guards remain. Read-only live simulation increases samples 2→3 for four Nordau 3-room sale candidates and 5→6 for a 5-room candidate; not yet purchase-ready. Regression covers stale, pending, search-only, invalid and mismatched prices. Apply only after isolated SQL/CI validation and approved migration release; no production DDL in this batch.


### Dec 26 — full observed-page research inventory and Apify pilot
- Buyer requirement: retain every legitimate source observation, independent of original publication age; do not equate research inventory with new-ad stream or verified live availability. Netanya source page contains 44 distinct records, 35 detail-verified (3 prior +32 today), 17 new-window processed/projected, 18 older source details retained, 9 awaiting detail. Source returned HTTP 429 after 32 further detail checks; collector stopped, cursor held, no provider bypass. Current screening has only 26/44; proposed view replacement returns 44/44, 22 mapped, zero active-verified (read-only production SQL simulation). Source-only unmapped geography remains provisional—do not invent canonical neighborhoods.
- PR #30 now includes `db/20261226_inventory_observed_research.sql` plus existing rent evidence migration. Preserve the 30-day new-only collector and add recent older native-detail evidence to the discovery pool. No change to official activity or score gates. Migration remains pending CI/release and has not been applied.
- Apify: candidate provider `swerve/nadlan-deals` (GovMap-attributed actual sale prices) https://apify.com/swerve/nadlan-deals. Documented price starts USD 10/1,000 records. No APIFY_TOKEN is configured in Edge Vercel and no installed Apify connector was found. Added bounded pilot script `scripts/apify-transactions-pilot.mjs`, 1 city/3 months/100 items/USD 1.50 run cap, dry-run default, explicit approval env, separate `db/20261226_apify_transactions_staging.sql`, optional staging. Local dry-run and 2 mocked tests passed; no actual Apify run, spend, production staging table or authoritative comp insertion. Before pilot supply approved token and spend ceiling; verify sample against official GovMap, exact transaction identity, city, dates, ownership and dedup against OVER. Only then design recurring incrementals and promote qualifying records.
