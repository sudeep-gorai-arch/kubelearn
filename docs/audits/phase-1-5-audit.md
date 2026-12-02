# KubeLearn Phase 1–5 production audit

**2 December 2026 · Baseline `1b715b166b8abfb4125e9737e5aad47e3627186d` · [Audit PR #6](https://github.com/sudeep-gorai-arch/kubelearn/pull/6)**

All 28 lessons were completed in sequence as a guest in production Chromium, including returns to the quest map. All 10 incidents and all 11 playground scenarios reached their success state in separate browser runs. The playground includes the original eight incidents, a worker outage, and both multi-fault incidents. The audit found release defects in review restoration, challenge scoring, prerequisites, theme accessibility and session refresh. The tables distinguish observations on the baseline from regression checks on the release candidate.

## Scope and evidence

The 134-file source snapshot matched GitHub's complete baseline tree `a3ea51b`. The review covered the Next.js application, shared TypeScript curriculum and simulator, Express HTTP and WebSocket services, Prisma migrations and CI. Earlier project records identified pending authenticated tests, offline fallback, and browser accessibility. PRs #1–2 introduced and expanded Visual Learn, #3 upgraded the simulator, #4 introduced advanced incidents, and #5 contained the release refinements. Feature counts below come from runtime enumeration and completed workflows.

**Status convention.** Production pass means an observed production result for the specified workflow. Candidate pass means an executed release-candidate check. Partial indicates observed coverage with the stated gap. Unverified means no successful observation.

| Phase | Feature checklist | Result and scope |
|---|---|---|
| 1 | Home, primary/footer navigation, login, profile, leaderboard, library and 404 | Production pages rendered. Skip-link activation moved focus to page content. The missing-page request returned 404. |
| 1 | Sign-up, sign-in, logout, refresh and stored preferences | Production test account created through the API. Login/logout, refresh rotation, auth-required response and profile recovery succeeded. Mode and lesson position survived sign-in again. First-party signup also succeeded through the frontend rewrite. The public sign-in screen uses Google. Google identity consent and real token completion remain unverified. |
| 1 | Account isolation, revocation, XP, achievements, levels, settings, partial dashboard and failures | Local disposable PostgreSQL integration exercised separate accounts, protected dashboard sections, revocation, concurrent duplicate completion and account reset. Production showed saved profile data and the first lesson's completion. Natural expiry at the 15-minute boundary, a three-day streak and time-to-paint for each individual dashboard card remain unverified. |
| 1 | Guest, skeletons, light/dark and responsive layouts | Production guest journey and six-viewport matrix executed. Guest lesson progress and incident scores are temporary by design. Review dates are separately persisted. Skeleton geometry and transitions were sampled. |
| 2 | 28 lessons, quest unlocks, guided/independent labs, practice objectives, wrong/correct quizzes, Continue, Finish and XP | **28/28** guest lessons completed through the UI in order. **28/28** production lesson-detail API responses matched the indexed step counts. Correct and incorrect MCQ feedback, matching, YAML repair and all 56 guided/independent verification steps were exercised. Candidate adds prerequisite enforcement for direct lesson access and completion, while preserving replay of previously completed lessons. |
| 2 | Visual Learn, diagrams, mode switching, library, resuming | Both lesson modes rendered. Existing automated coverage checks curriculum/scene correspondence, data, bookmarks and navigation. The complete 28-lesson browser run used Guided Learn. Every animation, asset and explanation across all Visual Learn steps has not received an expert manual review. |
| 3 | Topology, inspector, connections, events, terminal, history, Tab completion, editor, reset and recovery | Production scenario flows exercised terminal and editor repair. Worker selection and restoration, history, autocomplete and reset were observed. Shared tests cover resource creation, reconciliation, scaling, deletion, scheduling, Services, namespaces, malformed inputs, storage and Ingress. |
| 3 | kubectl get, describe, apply, create, delete, scale, logs, exec, rollout | Command families exercised by browser workflows and/or shared engine tests. The candidate supports standard bare Pod logs and a bounded hostname query. The supported exec program is `hostname`. No executable is launched. Flags and resource combinations outside the documented subset remain unsupported. |
| 3 | Load, rapid commands, offline and WebSocket | Local deterministic run of 130 creates reached 120 objects, rejected 16 operations, and retained object identity after rejection. There were 103 Pending Pods. Browser simulation returned node output offline and after reset. The baseline production WebSocket initialization timed out. A live network disconnection followed by recovery of a server-owned cluster remains unverified. The UI can continue locally, and opening a new server connection starts a fresh session. |
| 4 | Image pull, selector, port, replicas, ConfigMap key, crash loop, namespace, rollback, compound web and compound config | **10/10** resolved through production browser controls. The same incidents plus worker restoration passed in the playground. Used diagnosis followed by YAML repair, scaling or rollback. Shared tests reject single-layer repairs in the multi-fault cases. |
| 4 | Categories, difficulty, status, hints, suggested commands, inspection, timeline, post-incident explanation, interview mode | Advanced filter produced 3 incidents. After completing 10, the uncompleted filter produced 0. Interview mode hid hint controls. Resource and operation details were present. Candidate completed-only filter returned exactly the one completed incident in a fresh session. Every filter combination and alternate repair path was not enumerated. |
| 4 | Scoring and persistence | Candidate validates a successful solution by deterministic replay and conditionally saves the best score. PostgreSQL smoke test checked three stars and separate-account isolation. Failed submissions are bounded. Recorded hints and the submitted command sequence remain self-reported history, so stars are suitable for practice feedback. |
| 5 | Review persistence, 1/3/7-day stages, overdue order, completion and independent practice | Baseline fresh browser process lost both due topics in a seeded schedule. The candidate restored both, showed the most overdue first, accepted both review rounds, and showed zero due on reload. Automated tests cover due boundaries and PostgreSQL stage advancement. The browser restart test uses saved dates to avoid waiting 11 days. Independent practice uses separate UI completion state. |
| 5 | Keyboard, motion, focus, screen-reader semantics, loading cards | Real keyboard skip target, terminal arrows and Tab tested. Challenge skeleton count derives from the incident catalog. A reduced-motion hydration defect, editor names, button names and editor contrast were addressed. Automated accessibility checks cover a subset of assistive technology behavior. Physical mobile keyboards, VoiceOver, TalkBack and NVDA remain unverified. |
| 5 | Ingress and storage | Executed tests for Exact versus equally long Prefix routes, nested paths, PVC binding and insufficient capacity. Compared with Kubernetes documentation for [Ingress](https://kubernetes.io/docs/concepts/services-networking/ingress/) and [persistent volumes](https://kubernetes.io/docs/concepts/storage/persistent-volumes/). The engine accepts positive Gi quantities within its documented range. |
| 5 | Documentation and readiness | Updated obsolete repository-import, missing-lockfile and cross-site cookie notes. The deployment guide now describes the existing HTTP rewrite and direct simulator WebSocket. |

## Repaired defects

| Severity | Defect and impact | Repair commit |
|---|---|---|
| P1 | Scores could be recorded without a verified repair. Some incident predicates accepted a healthy unrelated resource. Concurrent score saves could replace a better result. | `682c5ab`, `c0a42e9` validate the target deployment/service and replay the submitted solution. Conditional writes retain the best ranked result. Previously stored scores are preserved. |
| P1 | The due-review queue depended on in-memory guest lesson completions. A browser restart hid persisted overdue dates. | `3207971`, `d60bad8` rebuild the queue from known curriculum IDs and the saved schedule. |
| P2 | Direct lesson entry and completion could ignore the map prerequisite. Repeating an award-free completion could update streak state. | `c0a42e9` checks prerequisites and returns before repeat streak updates. |
| P2 | Anonymous visitors made a redundant refresh request that consumed the authentication quota. | `c0a42e9` lets the API identify a session with no refresh cookie. Expired access with a refresh cookie retains the rotation path. |
| P2 | Dark YAML editor could display light text against a light background. Editor and command controls lacked accurate accessible names. Theme toggles could disagree. | `d60bad8`, `e68a043` synchronize theme state, label the editable surface, darken the editor and improve gutter/active-line contrast. |
| P2 | Missing completed-only incident filter and early terminal input could leave learners with no response. | `c0a42e9`, `d60bad8` add the filter and gate terminal input on session readiness. |
| P2 | Conventional Pod logs, Ingress plural and the requested simulated exec path had gaps. | `682c5ab` supports the resource forms and a hostname-only simulator result. |
| P3 | Home reported a hydration mismatch with reduced motion. Account settings could label a password account as Google-connected. Deployment instructions contradicted running infrastructure. | `3207971` stabilizes the initial diagram and corrects account copy and operations documentation. |

## Browser and accessibility evidence

Chromium inspected home, map, guided and visual lesson, playground, challenges, library, review, profile, login, leaderboard, design and 404. Each route was resized to 360×800, 390×844, 768×1024, 1280×800, 1440×900 and 1920×1080 in both themes. The 156 baseline document-width checks found no horizontal page overflow. Desktop-sized viewports used Chromium with a mouse. Mobile-sized runs exercised HTML controls and CodeMirror. These checks do not certify on-screen keyboards, Safari, all zoom levels, every animation frame or visual alignment on physical devices.

| Observation | Baseline production | Corrected release candidate |
|---|---|---|
| Dark challenge editor on mobile | [Original editor](evidence/before-editor.webp) | [Corrected editor](evidence/candidate-editor.webp) |
| Due queue after a browser restart, same preloaded dates | [Empty queue](evidence/before-review.webp) | [Restored queue](evidence/candidate-review.webp) |

Axe WCAG A/AA rules were run on ten major guest routes in both themes. On the baseline dark challenge page, axe reported 1 unnamed input, 9 contrast failures and 1 visible-label mismatch. The final candidate rerun on that page reported zero violations under the same rules. This does not establish site-wide WCAG conformance.

## Performance

Playwright timings below include automation dispatch and the wait for a visible result. Reduced motion was enabled. Measurements are from the audit runner's network and mix cached assets with uncached navigation. A first request cannot establish that Render was asleep.

| Baseline production measurement | Observed result |
|---|---|
| Guest Continue, quiz feedback, Verify and Finish | Median 40.1 ms (246), 41.25 ms (82), 37.95 ms (56) and 34.25 ms (28), respectively. |
| Authenticated first lesson | Visible MCQ feedback 42–54 ms. Server-confirmed Continue eligibility 1,230–1,877 ms. Eight Continue transitions 36–71 ms. Verify feedback 38–50 ms. Finish required 5,803 ms. |
| Authenticated profile | 2,489 ms to the account identity in a browser sample. Direct API section samples were core 798 ms, practice 815 ms, badges 1,040 ms and quiz 565 ms. Full profile sample 3,618 ms. |
| Backend and database | First observed health request 7,117 ms, repeat 101 ms. Readiness 326 ms and 136 ms. Idle/cold state was not independently established. |
| Fresh production homepage sample | TTFB 258 ms, FCP and LCP 15,176 ms, CLS 0.0020, encoded script bytes 503,970. The result includes runner and CDN conditions. |
| Simulator | Baseline browser scale command to incident success 37 ms. Local create run median 0.42 ms, p95 3.91 ms. |
| Guest bootstrap before/after | Production baseline sent three requests: profile, readiness and refresh. Candidate sent two: profile and readiness. |
| Interaction timing | Event Timing recorded a 32 ms maximum interaction in the sampled baseline challenge session. Population-level INP requires real-user telemetry. |

The visible response to a quiz was fast, while account confirmation and final XP persistence waited on the network and database. Render is in Oregon and Supabase is in Singapore. Deployment geography and several sequential database calls are plausible contributors. The audit did not isolate their individual costs. No region migration or production cold restart was performed.

## Security, database and automated validation

* The dedicated `kubelearn-db` project answered catalog queries. All five Prisma migrations were applied with no recorded rollback. The `kubelearn` schema held 12 tables, including the migration table. Neither `anon` nor `authenticated` had schema USAGE. Table RLS was off in that private schema. The Express API is the application authorization boundary. Catalog permissions and isolated integration checks were used without retrieving production user rows.
* Reviewed HS256 verification, session lookup, hashed refresh tokens, cookie flags, origin checks, CORS allowlisting, request limits, Prisma query parameterization, and application environment usage. Local tests covered protected endpoints, invalid input, refresh/session revocation and two-user isolation. Proxy-aware rate limiting across distinct production clients, all XSS/CSRF contexts, deployed secret rotation and natural session expiry remain unverified. No destructive security tests ran against production.
* Concurrent completion in the disposable database awarded 100 XP once and zero on replay. Attempts, progress, reviews, scores and bookmarks are account-scoped. The production catalog has relevant primary/unique keys and quiz indexes. An exhaustive scan for historical duplicates or every query plan was outside the executed checks.
* The baseline had **355 passing tests**. The candidate had **368 passing tests in 19 files**, passing API and web type checks, API and Next.js production builds, and ESLint with 15 warnings and zero errors. All checked-in migrations and the database smoke script ran against a fresh disposable PostgreSQL database. Both npm audits had zero reported vulnerabilities at the time checked. Database compatibility tests now also run on affected PRs.
* The assessment API omits MCQ answers and YAML solutions in lesson detail responses. Guest learning requires client-side answer material. Offline curricula and practice stars are unsuitable for high-stakes credentialing.

## Deployment and limitations

The baseline Vercel production alias was READY and Render deployment `dep-dc7jaf3rjlhs73c6e2v0` was live on `1b715b1`. Both matched GitHub main. Production `/health` returned 200 and `/ready` reported database connectivity. The only Render service in scope was `kubelearn-api` (`srv-dc7g9pjm8hqs73ft5a30`) in the dedicated KubeLearn workspace. No schema changes are required for this release. Test accounts used reserved example.test addresses with leaderboard participation off.

**Initial readiness assessment (before the production retest):** browser-based self-study is supported by the executed lesson and incident journeys. Full public-release sign-off remains conditional on live Google sign-in, end-to-end server WebSocket recovery, physical assistive-technology checks and acceptable signed-in completion latency. Obtain field Web Vitals and traces for Finish Lesson before making infrastructure changes. The simulator uses synthetic logs, fixed Pod slots, simplified binding, per-command reconciliation, a limited command grammar and bounded object counts. It was not compared exhaustively against a live cluster.

## Production release verification

Both services ran merge `6723530bdda77e27546062abb94a4fd7d4fa6b33` after PR #6 passed GitHub validation. The Vercel alias resolved to READY deployment `dpl_B6mDqv9nCrynbtUi9N93f8SzX8r2`. The dedicated KubeLearn Render service reported deployment `dep-dc7t3i3m8hqs73dhq2e0` live on the same SHA. The production readiness endpoint returned HTTP 200 with the database up. The following observations were collected on the deployed fixes.

| Production retest | Result |
|---|---|
| Guided curriculum and map | Completed all 28 lessons again in order through Chromium. Verified wrong-answer recovery, guided and independent objectives, completion, and access to the next map entry. |
| Visual curriculum | Opened all 28 modules through the visual selector and advanced and reversed the scene controls in each. |
| Troubleshooting | Resolved all 10 challenge incidents and all 11 playground scenarios. Completed-only filtering returned 10 after the full challenge run and 1 after a single completed incident in a fresh session. |
| Simulator | A fresh production WebSocket returned a successful simulator command result. With the browser offline, the local terminal still returned both nodes. On the playground, a newly created simulated Pod returned its name through exec and synthetic logs before deletion. Both the isolated two-client test and the production two-client retest verified independent cluster state. Scaling one connection to three Pods left the other at one. Reconnecting started a fresh cluster with one Pod. Transparent recovery of the same remote state after transport loss remains unsupported. |
| Account and XP | A newly registered test account completed a lesson and a ranked challenge. After logout and login its profile returned 100 XP, level 2, one badge, one completed lesson and one saved score. Its Visual Learn choice persisted. This used first-party account endpoints. The Google identity consent and callback journey still requires a real Google account. |
| Reviews | Restarted Chromium with two seeded overdue review dates. Both reappeared in the correct order, both could be completed, and zero remained after reload. An independent practice round also completed without writing a review schedule. |
| Keyboard and accessibility | The skip link took keyboard focus to page content. The dark challenge editor had zero axe findings in the targeted scan. Of 20 audited production route/theme combinations, 19 were clean under the selected rules. Light playground had one remaining empty-node text contrast finding, addressed in the follow-up below. |
| Responsive layout | All 13 route variants responded correctly. The production retest caught the profile skeleton extending to 481 px in both themes on the 360 and 390 px viewports. A delayed account read reliably reproduced the loading-state defect. |

### Follow-up corrections

[PR #7](https://github.com/sudeep-gorai-arch/kubelearn/pull/7) contains fix `a9238f6` and the final frontend release record. The API's intended production revision remains `6723530`. The follow-up changes frontend CSS, audit evidence and documentation. Commit `f7a7895` removes inherited opacity from the empty-node label.

| Severity | Finding | Retest |
|---|---|---|
| P2 | A 23-rem placeholder widened the mobile profile while account data loaded. | With the same delayed read, document widths changed from 481 to 360 px and from 481 to 390 px. Tablet width stayed at 768 px. [Before](evidence/before-profile.webp) · [Corrected](evidence/corrected-profile.webp) |
| P2 | Empty-node text in light mode had a measured contrast ratio of 3.42:1. | Darkened the empty-node label. The follow-up production build running locally passed all 20 route/theme axe scans under the same rules. |

### Before-and-after production samples

Measurements below are paired runs from the same browser harness. They include network and runner variability. Each homepage and account row is a single visit per revision. The comparison does not establish a population percentile or causation.

| Measurement | Baseline `1b715b1` | Released fixes `6723530` |
|---|---:|---:|
| Guest home API requests on load | 3 | 2 |
| Home TTFB | 258 ms | 128 ms |
| Home FCP / LCP | 15,176 / 15,176 ms | 13,720 / 13,720 ms |
| Home CLS | 0.0020 | 0.00063 |
| Home encoded script resource bytes | 503,970 | 497,774 |
| Profile navigation to visible account identity | 3,107 ms | 2,452 ms |
| Signed-in quiz visible feedback, three attempts | 41–61 ms | 41–56 ms |
| Signed-in quiz confirmed by the backend | 1,144–1,912 ms | 1,146–1,743 ms |
| Signed-in Verify feedback, two attempts | 47–48 ms | 45–48 ms |
| Signed-in Finish Lesson to confirmed achievement | 5,712 ms | 6,271 ms |
| Browser command to incident success | 37 ms | 44 ms |

An additional integration test advanced the server clock by 16 minutes in a disposable database run. The protected profile returned 401 for the expired access token. Refresh returned 200 and restored the same account.

The mobile profile regression can be rerun with `python apps/web/tests/browser/test_profile_layout.py` from the repository root. It requires Python Playwright and its Chromium browser. Set `KUBELEARN_BASE_URL` to the frontend under test. The test holds the profile read pending and samples all three affected or adjacent widths.

**Final assessment.** The core guest and registered learning journeys work in production. Signed-in completion remains a material performance issue. Other open checks include real Google consent, physical phone keyboards, screen-reader use, verified cold starts, natural token expiry, real-user INP, and exhaustive curriculum comparison with a live Kubernetes cluster. Practice scores validate a submitted solution but cannot establish how much outside help a learner used. These limits matter when deciding whether to broaden access or use the platform for formal assessment.
