# SprintOS progress

Updated: 2026-11-22

## Implemented

- Independent PostgreSQL / Prisma database and migrations, including a partial unique index enforcing one active sprint per team.
- Password authentication, hashed sessions, multiple workspaces, owner/admin/member/viewer roles, server-side authorization, rate limits and CSRF checks.
- Per-visitor synthetic demo with scoped reset and expiry cleanup.
- Issues, subtasks, labels, priorities, assignments, comments, binary attachments, transactional version checks and activity records.
- Teams and capacity, projects and milestones, sprint planning/start/complete/rollover, notification inbox.
- GitHub OAuth state binding, encrypted tokens, verified PR webhooks, idempotent issue-source keys and a bounded issue sync behind external credentials.
- Board, issue search/filter/pagination, planning, roadmap, analytics and settings interfaces implemented; first build verification underway.

## Verification

Executed successfully locally on 2026-11-22:

- Frozen dependency installation and migration deployment on independent development/test databases.
- Strict TypeScript, ESLint, formatting and production build.
- 9 unit/database/API tests: burndown scope changes, cycle-time math, encryption/signatures, attachment signatures, input validation, workspace boundaries, stale versions, concurrent sprint starts, rollover, invitations/roles, demo reset, four concurrent isolated demo initializations, signed PR ingestion and delivery deduplication.
- 14 production-server Playwright journeys: desktop Chromium and mobile WebKit. Covers all views, command/theme/navigation, persistent issue collaboration and downloads, deletion cascades, real board drag/drop, concurrent edit rejection/recovery, team/project/milestone/cycle planning, invitation role enforcement, inbox/capacity/reset, real authentication and CSRF rejection.
- Desktop/mobile screenshots inspected. Improved secondary text contrast after visual review.
- Secret-pattern and attribution scans found no matching source credentials or prohibited attribution. Local `.env`/`.env.test` remain ignored.

Dependency audit does **not** pass: 5 critical, 26 high, 19 moderate and 1 low advisories reported by the available registry. Recommended patched package versions were unavailable during the portfolio build. No vulnerability findings are suppressed. This blocks public deployment, not local evaluation or publishing the source with explicit limitations.

## Publication and next steps

Personal GitHub authentication confirmed as `liferacer23` with account type `User`. The repository name was checked and did not exist before creation. Source publication is being finalized on `build/sprintos`; verify the remote owner, public visibility and pushed SHA after creation. No main/master pushes.

Next product: PulseOps, followed by FlowForge, QuantDesk and Roamly. Live GitHub OAuth/provider calls require unconfigured credentials and are unverified; signed payload ingestion is tested locally against actual PostgreSQL.

## Deployment

On hold by explicit owner instruction. No cloud resources or public deployment exist. The same package registry security-patch availability problem observed in FinScope must be resolved before public release. GitHub credentials are optional for the core isolated demo and are not configured locally.
