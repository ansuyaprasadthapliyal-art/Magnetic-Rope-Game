# Magnetic Rope Game — agent instructions

## Start here
- Before planning, answering, or changing anything, read `memory.md` and `summary.md`.
- Treat those files as the project handoff. Keep them updated after every meaningful change.
- Keep future work aligned with the latest roadmap in `summary.md`; do not resurrect completed phases.

## Project shape
- TypeScript npm workspaces monorepo: `packages/physics`, `packages/shared`, `packages/database`, `packages/server`, `apps/cf-ws`, `apps/web`.
- Production is Cloudflare Pages + Workers/Durable Objects + Upstash Redis + Neon Postgres. Vercel is legacy and should not be used for new work.
- Physics must stay deterministic and shared between browser and Worker.
- REST remains authoritative. WebSocket input broadcasts are advisory/optimistic only; the Worker still validates, simulates, and persists.
- User constraint: keep additional subscriptions at $0. Google Play developer account and Vercel plan are already paid for.

## Verification
Run these after code changes:
- `npm.cmd run typecheck`
- `npm.cmd test`
- `npm.cmd run build`

## Production
- Frontend: `https://magnetic-rope-game.pages.dev`
- Backend/API/WebSocket: `https://magnetic-rope-ws.ansuyaprasadthapliyal.workers.dev`
- Legacy fallback: `https://magnetic-rope-game.vercel.app` (retire after final live 2-device test)

Deploy commands:
- Worker: `npm.cmd --workspace @mrg/cf-ws run deploy`
- Pages: `npx.cmd wrangler pages deploy apps/web/dist --project-name magnetic-rope-game --branch main`

## Handoff rules
- End each task by updating `memory.md` with what changed, verification results, and the next task.
- Prefer one task per fresh OpenCode session; this file plus `memory.md`/`summary.md` preserve context across sessions.
- Ask before destructive actions (deleting Vercel project, deleting Cloudflare resources, rolling secrets, etc.).
