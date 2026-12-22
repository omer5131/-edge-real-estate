# Edge — statutory planning and source readiness follow-through (2026-12-22, evening)
**Baseline:** main/live prior release 2fe8cd998543c34b4e30a34d2d3862be826765b7; Neon `small-mode-04805717` production `neondb`. Read-only inspection after the earlier decision-intelligence release; no production rows modified and no collector started. Partial review, targeting statutory planning and closed-sales source readiness; actual customers, paid agents and production write flows not evaluated.

## Investor conclusion
The apparent lack of identifiable statutory plans was largely an extraction failure, and historical neighborhood mapping was too broad. Buyer can now research source-linked plans whose stored geometry intersects a provisional canonical boundary and whose reported jurisdiction matches; not building membership, a legal entitlement, or actual delivery. No current sale valuation is implied. The core acquisition gap persists: OVER archive sync last successful 2026-11-07, current health access required (HTTP 401); pilot city sync has no success for three configured cities; raw stored city max dates Haifa 2026-08-23, Netanya 2026-08-05, Petah Tikva 2026-07-18. A collector success/cache refresh (4,230 mapped archive rows as of 2026-12-22) does not make source data current. Data acquisition requires authorized source access. Yad2 blocked/unverified as earlier, no workaround attempted.

## Measured coverage and replay
334 legacy planning rows, all XPLAN and raw-linked. 334/334 raw have plan number, 331/334 have internet_short_status. 289/334 exact whole-city string match; remaining 45 include missing, multiple jurisdictions (some containing the city) and other jurisdictions, not all definitive mismatches. 313/334 polygons valid; 101/334 intersect assigned bounding box, 60/334 actual valid-geometry intersects assigned neighborhood. Earlier collector assigned search target rather than geometry and ignored lowercase official attributes; source key was often hash of mutable attributes.
The new query checks geometry against all requested focus areas, not the old target; invalid geometry excluded, local vs multi-jurisdiction separated, status normalized conservatively, exact number deduplicated with conflicts unknown. Counts below are neighborhood-plan memberships (not a count of unique national plans). These are historical snapshots, not forecasts or actual new supply.

| Area | Legacy assigned | Legacy spatial excluded | Local distinct plans | Multi-jurisdiction distinct | Local reported process | Deposit | Approval | Rejected | Unknown |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Kiryat Eliezer | 87 | 75 | 26 | 3 | 9 | 1 | 12 | 0 | 4 |
| Kiryat Sprinzak | 97 | 75 | 18 | 0 | 5 | 0 | 10 | 0 | 3 |
| Kiryat Nordau | 150 | 124 | 24 | 0 | 1 | 2 | 20 | 1 | 0 |
| Yoseftal | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Neve David | 0 | 0 | 17 | 2 | 2 | 3 | 10 | 0 | 2 |

Example: Kiryat Sprinzak Dreyfus plan 304-1494103 source status "קיום תנאי סף", source update 2026-08-03, observed 2026-10-04, [official plan link](https://mavat.iplan.gov.il/SV4/1/3005477784/310); different from renewal plan 304-1310895, not presumed same project or entitlement. Neve David King Hezekiah 304-1503283 "פרסום הפקדה" updated 2026-09-24; [official plan link](https://mavat.iplan.gov.il/SV4/1/3005483658/310). No additional housing unit totals derived from ambiguous coded quantity fields. National transport dataset has 152 stored records, housing plans 1,570; no proven spatial/identity association from them yet; do not display zero actual infrastructure.

## Delivery and acceptance
- Shared `statutory-planning-v1` parser, spatial query and normalized report in `server/statutoryPlanning.ts`. Area decision and older area/asset planning contexts use this instead of accepting every legacy neighborhood assignment. Existing canonical placeholder rows remain unchanged; read-time derivation preserves raw lineage. Source adapter parses case-insensitively, uses stable IDs and preserves unique prior keys, skips ambiguous identity, only assigns a single focus neighborhood on polygon/jurisdiction match, stores official URL/source update date and marks bounded collection partial. No new collector invocation: actual write flow awaits normal authorized collection; malformed/multipart ArcGIS geometry remains a gap, invalid shapes not promoted.
- Closed sales dataset access state and last successful sync displayed independently of historical transaction date; city pilot sync state shown without exposing raw errors or secrets; source health uses small tables, not repeated full archive view. First combined query using expensive readiness view discarded; replacement successfully read production five focus areas.
- Home comparison and candidate area tab show local/region plan count and source statuses, exclusions, dated links; no change to score, source records or renewal membership. Legacy area planning metric carries provisional evidence, no ambiguous unit aggregate.
- Four isolated tests: normalization of real-shaped keys, spatial/administrative eligibility, duplicate/status conflicts, source health. Real-row replay and integrated read-only Neon SQL verified above; full regression/build/browser fixture/preview and production checks required before release. Previously accepted phase1 test expected XPLAN supported; updated to provisional. No actual customer testing or original source live fetch.

| Finding | Priority | Deliverable | Dependency / DoD | Status at branch creation |
| --- | --- | --- | --- | --- |
| EDGE-DI-03 | P0 | Normalize raw XPLAN, validate spatial identity, distinguish status/date and source URLs | Raw join, actual polygon, jurisdiction; 334 raw identifiers; no automatic rights; same context across APIs | Implemented + production read-only replay; release gate open |
| EDGE-DI-02 / EDGE-REV-20261222-02 | P0 | Source access/transaction freshness and live inventory | OVER authorized access recovery, successful scoped sync with useful freshness + dedup; current display distinguishes access and market data | Source-state presentation implemented; acquisition blocked (401); Yad2 still blocked |
| EDGE-DI-04 | P1 | Plan identity/cross-plan overlap/actual building membership | Current source docs and parcels, no inferred rights | Open |
| EDGE-DI-05 | P1 | Transport, housing plan mapping and demographic key | Official geometry and source semantics; 152 transport / 1570 housing raw not proof of location | Open |
| EDGE-DI-06 | P1 | Real customer observation | Consenting users; track candidate time-to-evidence and decision conversion | Open |

Next: resolve authorized OVER access (no secret in repo/chat), pilot freshness/quality, reconcile XPLAN multipart geometry and official housing quantity data dictionary, then current building membership and decision research prioritization. Preserve prior acceptance and plan constraints.
