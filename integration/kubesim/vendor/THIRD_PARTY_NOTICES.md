# KubeSim third-party inventory and notices (Phase 5.4 candidate)

## Engine distribution scope
The TypeScript engine and its generated JavaScript have no npm runtime dependencies. The npm development/test graph is locked in package-lock.json. Do not package node_modules, browser executables, reference container images or research prototypes with a standalone runtime. This inventory is not a license grant for KubeSim itself: the repository does not currently contain an owner-approved project LICENSE. Obtain the owner's distribution/license decision before external redistribution. Preserve applicable upstream license and notice texts if any third-party components are distributed.

| npm package (exact lock version) | Declared license | Scope |
| --- | --- | --- |
| TypeScript 5.8.3 | Apache-2.0 | Compiler, dev only |
| Playwright 1.56.1 | Apache-2.0 | Browser tests, dev only |
| playwright-core 1.56.1 | Apache-2.0 | Test tooling, dev only |
| fsevents 2.3.2 | MIT | Optional macOS dev dependency; install scripts disabled in CI |

The Phase 5.4 supply audit fetches exact tarballs without scripts, verifies their SHA-512 against the lockfile (including optional fsevents on Linux), checks package manifest licenses and copies actual LICENSE/NOTICE/third-party notice text into the CI evidence artifact. It also produces an npm CycloneDX SBOM and complete npm audit JSON. Verified by Phase 5.4 supply audit; see acceptance report for evidence. License metadata is not a substitute for reading applicable terms.

## External reference tooling, not shipped
Exact source license files inspected at the stated releases:
- Kubernetes v1.34.0 — [Apache-2.0](https://github.com/kubernetes/kubernetes/blob/v1.34.0/LICENSE).
- kubectl staged source v0.34.1 (CLI v1.34.1) — [Apache-2.0](https://github.com/kubernetes/kubectl/blob/v0.34.1/LICENSE).
- kind v0.30.0 — [Apache-2.0](https://github.com/kubernetes-sigs/kind/blob/v0.30.0/LICENSE).
- Calico v3.31.2 — [Apache-2.0](https://github.com/projectcalico/calico/blob/v3.31.2/LICENSE.md); upstream also contains third-party license files under licenses/.
- Traefik v3.8.0 — [MIT](https://github.com/traefik/traefik/blob/v3.8.0/LICENSE.md).

Nginx and BusyBox fixtures, Kubernetes/Calico/Traefik images, browser binaries, operating-system packages, GitHub Actions and old Go/WASM research prototypes have independent license obligations and transitive components. The above source-level review does not certify their complete binary/container licenses or vulnerability status. Reference images run only in disposable CI; image IDs/digests are captured, not republished. Historical Go prototypes have go.mod files but no committed go.sum; they are excluded from the runtime release and must not be shipped until independently reviewed. No trademark permission or legal advice implied.
