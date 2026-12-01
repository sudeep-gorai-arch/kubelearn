# KubeLearn

Interactive Kubernetes learning platform with 28 lessons, guided and independent practical labs, a simulated cluster playground, ten troubleshooting incidents, interview mode and spaced repetition.

Production: https://kubelearn-web.vercel.app/

## Local development

Use Node 22+ and npm. From the repository root:

```sh
npm ci
npm run dev
npm test
npm run typecheck
npm run lint
npm run build
```

For authenticated features, start PostgreSQL with `docker compose up -d db`, configure DATABASE_URL and a random JWT_SECRET of at least 32 characters in the API environment, generate Prisma client, run the API migrate and seed scripts, then run `npm run dev -w @kube/api`. Never commit credentials.

## Architecture

Next.js frontend, Express API, Prisma/PostgreSQL, shared TypeScript curriculum and simulator. HTTP requests use the same-origin API rewrite in production; WebSocket simulator sessions connect directly to the API. Guest features can run locally. Authenticated challenge scores and review schedules are server-backed.

## Simulator boundaries

Commands are simulated, never executed on the host. The supported resource subset includes Nodes, Pods, ReplicaSets, Deployments, Services, ConfigMaps, Namespaces, PVs, PVCs and Ingress. Storage binding and HTTP routing are illustrative; logs are synthetic, scheduling uses pod slots, and rollout reconciliation is tick-driven. This is not a real Kubernetes cluster. Limits include 512 command characters, 16,384 YAML characters, 120 objects and 20 replicas per controller.

## Release process

See [DEPLOYMENT.md](DEPLOYMENT.md). Run CI before merging; verify the Vercel production deployment and manually deploy the dedicated KubeLearn Render API when automatic deployment is disabled. Keep both services on the same commit when shared code changes.

## Verification status

Phase 4 passed GitHub validation and both production deployments completed on commit 211279b. Authenticated score persistence, offline fallback, complete browser regression and accessibility audits still require manual verification. No WCAG conformance or real Kubernetes compatibility is claimed. Offline lesson bundles contain answers; they are not suitable for high-stakes assessment secrecy.

## Manual release checklist

Test desktop and mobile, light and dark themes, keyboard navigation, focus restoration, reduced motion, 200% zoom, login/refresh/logout, quiz and lesson completion, profile, all challenges, review scheduling, simulator reconnect and offline fallback. Check API health and deployment logs after each release.
