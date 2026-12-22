# Edge · Decision intelligence review — 2026-12-22 (evening)

## Outcome and method
PM review against the prior compact home and candidate-level research; read-only production Neon query across the five configured focus neighborhoods, deterministic replay on observed rows, four isolated persona tests. No real customers were recruited, no production records changed, no new source acquisition or scoring. Population context is provisional: 4 of 5 focus neighborhoods have 2022/2024 CBS profiles, none analytics-safe. Current core four: 41 canonical-neighborhood candidates, 0 verified active, 38 with price+area, 18 with at least five historical comparables. Latest area sales July/June 2026; not current valuations.

| Area | Population 2024 (provisional) | Growth 2022–24 | 12mo sales sample | Median ₪/m² | Numbered renewal plans | Consistent reported net units / of which approval+ | Conflicts |
|---|---:|---:|---:|---:|---:|---:|---:|
| Kiryat Eliezer | 12,211 | +0.83% | 44 | 19,976 | 6 | 2,522 / 519 | 2 |
| Kiryat Sprinzak | 8,010 | -1.48% | 17 | 18,017 | 2 | 972 / 494 | 0 |
| Kiryat Nordau | 8,659 | -5.37% | 229 | 31,139 | 4 | 1,438 / 1,438 | 1 |
| Yoseftal | 3,727 | +0.19% | 20 | 29,054 | 2 | 144 / 144 | 1 |
| Neve David (additional focus) | unknown | unknown | 35 | 24,653 | 1 | 352 / 352 | 0 |

Not a supply forecast: these figures sum reported planned-minus-existing counts only when a distinct numbered plan has traceable official source, recognized nonconflicting status, and internally consistent complete unit counts. Different numbered plans could overlap. Exclusions include historic Eliezer records whose reported additions disagree with planned-minus-existing (e.g. 430–96≠336); 410-0856021 in Yoseftal is duplicated and 3,399–995≠3,444. 334 planning records mapped to Eliezer (87), Sprinzak (97), Nordau (150) have zero identifiable plan numbers/status/housing counts. No mapped infrastructure records in the focus set. These are gaps, not evidence of absence. Sources: read-only canonical Neon tables/view rows as of 2026-12-22; population reference 2024, census 2022; government renewal retrieval 2026-12-22. Query returns core five focus flags, plus optional single canonical UUID. Uses existing consolidated API, no new serverless function or mutation.

## Simulated customer jobs
| Persona and intended decision | Result in new contract | Remaining blocker |
|---|---|---|
| Area selector: compare population, sales activity, project stage and select neighborhood | Lazy comparison on home, source year and sample age, links to filtered listing research and area profile | CBS crosswalk not safe, market sales stale; no asserted causal relationship |
| Below-market buyer: compute price/m² and see if cheap | Broad comparator clearly distinguished from matched comps; indexed exact-ID listing area can be used in a separate unverified research calculation only when price agrees and no area conflict | f4m6yp5c observed 80m²/₪1.57m = ₪19,625/m², not verified active or appraised; no matched sales. Broad sample not a valuation |
| Renewal thesis: quantify and evaluate future area pipeline | Deduplicated plan counts, stage and traceable individually consistent unit sums; unnumbered initiatives separated, contradictions excluded | Official current plan documents, overlap and actual building rights; zero inferred entitlement |
| Cash flow investor: assess potential income | Separate rent-discovery vs verified asking samples, no auto-created yield; diligence next actions | Verify rent and inputs (actual rent, costs, financing) |

## Acceptance and next work
Unit tests cover duplicate/conflicting plan counts, missing vs zero, provisional/different years, stale data, exact-ID/price-area mismatches, broad comparator sample cutoff, no rent/renewal promotion. Browser smoke extends mobile journey, lazy load, coverage details, candidate decision brief and navigation using isolated synthetic fixtures; production verification after gates, not a substitute for actual customer usability testing.

| ID | Priority | Work | Acceptance |
|---|---|---|---|
| EDGE-DI-01 | P0 | Area intelligence / dedupe plus candidate context | deterministic contracts, read-only real-row replay, test UI; no scores shifted |
| EDGE-DI-02 | P0 | Refresh official transaction acquisition, verify listing availability | established source, latest-deal date & coverage per neighborhood, no fabricated time series, compare same type/rooms/age |
| EDGE-DI-03 | P0 | Repair XPLAN structured extraction; resolve crosswalk from official CBS boundary keys | number/stage/housing coverage before any future-supply or population inference; reconcile source references |
| EDGE-DI-04 | P1 | Build project overlap/area/parcel membership and timeline confidence | no plan-count overlap assumed away, show scope and snapshot, exact building proof independent |
| EDGE-DI-05 | P1 | Acquire transport, schools, infrastructure and audited demographic source series | date, geography, stage/completion provenance; unknown explicit; no demographic score until crosswalk validated |
| EDGE-DI-06 | P1 | Run 5–10 real customer task tests (consenting users), measure time to qualified candidate and evidence completeness | user can identify which opportunity to pursue and why, decision gates intact; separate simulation and observed behavior |

Release gate: CI (TS, regression, repeat build and browser fixtures), Vercel build, production read-only checks. No extra Vercel functions or automatic raw source requests; current schema reused.
