# KubeLearn — Phase 1
Node 22+ and npm required. From repository root:

```sh
npm install
npm run dev
```
Open http://localhost:3000 and http://localhost:3000/design (unlinked, noindex, not access-controlled). Run `npm run lint`, `npm run typecheck`, `npm run build`, and `npm run format` for checks and formatting. Docker: `docker compose up --build`. Font loading uses next/font and needs network access at build time. No API or database is included. The CTA scrolls to the feature section until lessons exist.

Theme tokens live in globals.css and tailwind.config.ts; motion tokens in packages/shared/src/index.ts. Theme is persisted locally. The design lab includes component demos, keyboard interactions and both themes.

## Review
Static source review only: dependencies could not be installed because npm registry DNS was unavailable. No lockfile, build, browser, accessibility audit or runtime validation was possible. Verify both themes, responsive layouts, keyboard focus, Escape and focus restoration, reduced motion, animation timing and contrast after installation. Palette and typography are provisional because original theme context was not available. Modal exit animation is not staged; native dialog closes immediately. Cards are visual surfaces, not clickable controls. No learning flow is implemented in this phase.

## Phase 2 — learning

Run `npm install` then `npm run dev`. Visit `/learn` for the map or `/learn/pods` for the playable lesson. Seven other topics are metadata-only and intentionally locked. The Pods lesson includes explanation, analogy, MCQ, matching (drag or tap), YAML repair and recap. Progress and one-time XP use `kubelearn.progress.v1` in localStorage via `ProgressStore`; clearing that key resets progress. No API is used.

Review: run `npm run typecheck`, `npm run lint`, `npm run build`. In a browser test 360px and desktop widths, both themes, reduced motion, wrong/correct quiz answers, matching via drag and tap, YAML hints, reload/resume, completion and replay (no duplicate XP). YAML validation checks the exercise-specific fields, not the full Kubernetes API schema. Dependency installation was unavailable in the authoring environment; runtime checks remain pending.

## Phase 3: browser cluster playground

Open `/playground` or the Playground link on the lesson map. The Pods lesson now includes scale and self-healing challenges. The shared simulator is pure TypeScript and returns a new state, terminal text and added/removed/changed resources. No commands are executed on the host.

```sh
npm test
npm run typecheck
npm run build
```

Try `kubectl get pods`, `kubectl scale deployment web --replicas=3`, `kubectl expose deployment web --port=80`, or click a managed Pod to delete it. Edit the manifest and use `kubectl apply -f -` (also accepts the virtual name `manifest.yaml`). Change the image to start a rollout; successful commands advance reconciliation one tick. Use `kubectl rollout status deployment/web` to advance and inspect it, or `kubectl rollout undo deployment/web` to restore the previous template. Images containing `bad-image` or `crash` simulate failure. The two nodes each have six pod slots; capacity is slot-based, not CPU/memory-based. This is a teaching subset, not a Kubernetes-compatible API or complete scheduler. Rollout replacement is tick-driven and does not enforce Kubernetes readiness/surge guarantees. Logs are synthetic. Only one previous deployment spec is retained. Playground state resets on navigation/reload; lesson progress remains persisted. Each lesson challenge starts with a fresh demo cluster.

Limits: 512 command characters, 16,384 YAML characters, 20 YAML documents, 120 resources, 20 replicas per controller; YAML aliases are rejected. No filesystem access. Service traffic is illustrative, not network traffic. Visual scale uses a draggable range control. The test suite is included but dependency installation was blocked in this environment; full Vitest, browser and build validation remain pending.

## Phase 4 local setup
Run `docker compose up -d db`, then `npm install`. Export `DATABASE_URL=postgresql://kube:kube_local_only@localhost:5432/kubelearn` and `JWT_SECRET` (random secret of at least 32 characters). Run `npm exec -w @kube/api -- prisma generate`, `npm run migrate -w @kube/api`, `npm run seed -w @kube/api`, and `npm run dev -w @kube/api` in a separate terminal from `npm run dev`. API port 4000, Swagger `/docs`, WebSocket `/simulator`. Set CORS_ORIGINS to exact frontend origins; NEXT_PUBLIC_API_URL defaults to localhost:4000. Production requires HTTPS and same-site deployment. OAuth is not implemented. Guest positions are imported, but unverified guest completion is not awarded server XP. Existing offline lesson bundle still contains answers; server lesson responses redact them, so this is not yet an answer-secret production architecture. API YAML validation is syntax-only. Database integration and browser tests remain required.

## Phase 5: complete curriculum and practice

Eight lessons are available through `/learn/[id]`. `/challenges` provides eight isolated local troubleshooting scenarios; `/review` schedules reviews at 1, 3 and 7 days from completion. Review scheduling and sound preferences are device-local. The simulator supports simplified PV/PVC binding (Gi units only) and HTTP Ingress host/path lookup. It does not provision disks, run containers or implement a real ingress controller.

```mermaid
flowchart TD
  Browser[Next.js web] -->|HTTPS cookies| API[Express API]
  Browser -->|WebSocket| Sessions[Isolated simulator sessions]
  Browser --> Local[Offline simulator and localStorage]
  API --> Prisma --> PG[(PostgreSQL)]
  Sessions --> Shared[Shared TypeScript simulator]
  Local --> Shared
  API --> Lessons[Shared lesson schemas and content]
```

### Deployment guide

1. Provision PostgreSQL on Render, Railway or Fly.io; retain the private database URL in the API environment. Use a managed database or persistent volume, backups and TLS.
2. Deploy the API as a Node service from the repository root. Install workspace dependencies, generate Prisma client, run `prisma migrate deploy` in `apps/api`, seed once, and start the API using its package scripts. Set `DATABASE_URL`, a strong `JWT_SECRET`, `NODE_ENV=production`, `PORT` and `CORS_ORIGINS` to the exact frontend origin. Verify `/health` and WebSocket upgrades. Use a single API instance until session storage is externalized.
3. Deploy Next.js on Vercel or Netlify with the repository root as install context and `apps/web` as application root; use the Next.js framework adapter and configure `NEXT_PUBLIC_API_URL` to the public HTTPS API. Prefer frontend and API subdomains of the same site for cookie compatibility; verify cookie and CORS behavior before release.
4. Run `npm test`, workspace typechecks and production builds. Verify signup, quiz submission, completion, profile, leaderboard and WebSocket fallback against the deployed services.

### Release review checklist (not executed in this environment)

Test every route at 360×800, 390×844, 768×1024 and 1440×900, in both themes: landing, map, all eight players and completion states, playground, design lab, login, signup, profile, leaderboard, challenges and review. Check keyboard-only navigation, focus return from dialogs, screen reader labels, 200% zoom, contrast, reduced motion, offline/reconnect and error/loading states. No WCAG conformance claim is made.

### Future ideas

AI hint button with bounded context; CKAD learning track; isolated real kind-based labs; server-backed review schedules; persistent challenge scores; full Kubernetes schema validation; remove answer keys from authenticated browser bundles; durable WebSocket sessions.

## Repository and deployment
See [DEPLOYMENT.md](DEPLOYMENT.md) for the current GitHub/Vercel/Render/Supabase deployment checklist and known release blockers.
