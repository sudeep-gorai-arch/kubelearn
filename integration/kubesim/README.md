# Phase 6.2 candidate — isolated compatibility adapter
Private branch only. No application imports, feature activated, DB changes, merge or production deployment. Vendored exact source at 03a71ec4b8c8a41b751639250831342a18f90c6d; both repositories private, no public distribution authorized. Vendor blob verification precedes tests. No dependency/lock changes. Default-off flag helper not yet wired into application. Existing UI and legacy engine unchanged.
Deployment metadata verified 3 December 2026: frontend Vercel READY dpl_5QpHpygXgDq9L3NV9ZorhnXFghYr; active Render Singapore kubelearn-api-sg live dep-dc86i66q1p3s73cq3nc0, both 4440687be653dcbafe192c2353745e0f423e369c. Old Oregon service suspended. Local direct HTTP blocked by DNS. CI probes public home, SG health/readiness and frontend readiness proxy three times; CI runner timings are not India browser measurements or cold start guarantees. Historical audit file records signed-in finish ~6.27s; fresh authenticated E2E pending.
Adapter provides UID-based view projection, Node Session, Worker RPC, bounded YAML normalization for exact editor commands, partial results, isolated preview, 100 operation/128 child ID cap, explicit clock, disposal/recreate and no replay on uncertain mutation. No automatic state migration/fallback. Actual browser Worker bundling, all legacy challenge/lab fixtures, network projections, replay grading, full UI mapping and timing remain subsequent gates. Source compatibility not full equivalence. No production data or secrets. CI must pass before acceptance.


## Verified candidate evidence — 3 December 2026 IST

Tested commit: d4d20a462d17cacb92ff0a8f6a021d96b081404f, integration/kubesim-phase6. [Adapter and baseline run 47075612256](https://github.com/sudeep-gorai-arch/kubelearn/actions/runs/47075612256) and [Validate KubeLearn run 47075612165](https://github.com/sudeep-gorai-arch/kubelearn/actions/runs/47075612165) both completed successfully, all three jobs passed. Job 144145939802: all 11 vendored files match pinned Git blob hashes, TypeScript check and 15/15 adapter tests pass. Job 144145940978: 383/383 tests in 20 files (includes those 15), frontend build, API/frontend types and lint passed; lint reports 15 warnings, no errors; npm audits report zero vulnerabilities. These results are read from CI logs, not an independent local rerun.

Live baseline job 144145939333: 12/12 read-only public requests returned HTTP 200 with validated expected bodies where applicable, including database readiness. Response headers latency, ms, in chronological sample order:

| Endpoint | Samples | Median |
| --- | --- | ---: |
| Production home | 540, 113, 109 | 113 |
| Singapore API /health | 356, 237, 250 | 250 |
| Singapore API /ready | 1319, 225, 224 | 225 |
| Frontend proxy /api/kubelearn/ready | 304, 371, 796 | 371 |

Three samples per endpoint from one CI runner; not browser rendering, authenticated interaction, cold-start or population p95 measurements. Production metadata and public HTTP baseline requirements of 6.1 are satisfied within this limited scope. Historical authenticated baseline remains historical; obtain matched measurements in staging before rollout.

Decision: initial isolated adapter candidate passed its implemented gates. Do not claim complete Phase 6.2 integration acceptance: actual module Worker in browser/webpack, per-action legacy compatibility (including fixture corpus, endpoint/status projections and failure/reconciliation behavior), and request-budget edge cases still require explicit tests. Later milestones retain the full lesson/challenge, trusted grading, physical mobile, accessibility, staging and production rollback gates. No frozen engine source or scores changed; production main remains 4440687be653dcbafe192c2353745e0f423e369c. Documentation-only evidence update; no merge or deployment. No automatic permission to proceed to a subsequent milestone.
