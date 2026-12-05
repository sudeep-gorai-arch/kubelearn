# Phase 8 — local qualification gate

This candidate is not released. All commands must run on the exact qualified detached commit in an isolated local checkout. Do not deploy or use production credentials. Do not dispatch paid CI.

## Required gates
1. Verify the tree and engine vendor lock: `node integration/kubesim/verify-vendor.mjs`.
2. Install locked dependencies with `npm ci` and browser tools with `npm ci --ignore-scripts --prefix integration/kubesim/browser-tools`.
3. Generate the local Prisma client using a placeholder DATABASE_URL, then run `npm run test`, `npm run typecheck -w @kube/api`, `npm run typecheck -w @kube/web`, and `npm run lint`. Record errors and warnings.
4. Explicitly run `npm exec -- vitest run integration/kubesim/walkthrough.test.ts integration/kubesim/concept-simulation.test.ts`. Do not accept mocked engine results in place of these real engine tests.
5. Start the existing synthetic API fixture: set DATABASE_URL to a local placeholder (never a real database), CORS_ORIGINS to http://127.0.0.1:3000,http://localhost:3000, KUBESIM_LEARNING_ENABLED=true and KUBESIM_REQUIRE_PRACTICAL_PROOF=true; run `npm exec -- tsx integration/kubesim/learning-ci-api.ts` on 127.0.0.1:4000. It creates the local synthetic session token. Build with NEXT_PUBLIC_KUBESIM_PLAYGROUND=true, NEXT_PUBLIC_KUBESIM_LEARNING=true, NEXT_PUBLIC_KUBESIM_REQUIRE_PRACTICAL_PROOF=true, NEXT_PUBLIC_API_URL=http://127.0.0.1:4000 and NEXT_TELEMETRY_DISABLED=1. An empty API URL prevents Learn from opening; do not use it for the Learn browser gate. Run `npm run build`, start the frontend on 127.0.0.1:3000, and run `node integration/kubesim/phase8-browser-check.mjs chromium desktop`, then chromium mobile, firefox desktop and webkit desktop. Install matching Playwright browsers locally first. The new gate verifies the synthetic identity and actually executes a sandbox command before checking activity-write suppression.
6. Run the existing spatial-browser, spatial-fidelity, spatial-semantics, spatial-accessibility and playground browser regressions against the local build. Run the existing authenticated learning browser tests using the local synthetic API fixture and matching flags (never production).
7. Verify visual quality in light and dark desktop/mobile captures; verify account grading, XP, existing practical proofs and hidden heartbeat behavior. Do not claim passing tests without logs.

## Boundaries
26/28 walkthrough modules have engine-backed demonstrations (some partial); 15/28 lab types have engine-backed controls (45/84 lab steps). Unsupported concepts retain explicit teaching models. No engine parity claim or deployment authorization. Existing assessment answer keys are unchanged. The detached candidate includes all requested homepage, footer and Playground timer changes.

The previous source audit updated readiness selectors after removing the banner; the standalone header remains the readiness display. The embedded sandbox preserves state when switching tabs, suppresses standalone activity writes, and pauses its background clock while hidden. Full runtime evidence is required before release.
