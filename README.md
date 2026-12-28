<p><img src="public/wordmark.svg" alt="SprintOS" width="280" /></p>

An engineering workspace connecting issues, delivery cycles, roadmaps and team capacity. Built around real PostgreSQL transactions and workspace permissions, with an immediately accessible, isolated product demo.

**Live application:** deployment is intentionally deferred. Run locally and select **Explore the live demo**. Each visitor receives a separate synthetic workspace, with a scoped reset and seven-day expiry. No external accounts or integration credentials are required for the core demo.

![SprintOS board](public/screenshots/desktop-board.png)

<details><summary>Mobile workspace</summary>

<img src="public/screenshots/mobile-board.png" alt="SprintOS mobile board" width="350" />

</details>

## Run with Docker

From the repository root, run

```sh
docker compose up --build app
```

Open [http://127.0.0.1:3202](http://127.0.0.1:3202). Compose waits for PostgreSQL and applies migrations before starting Next.js. The database uses a named volume. Stop both services with `docker compose down`.

## Product workflows

- Persistent issues and one level of subtasks, six statuses, priorities, labels, estimates, due dates, assignments, comments and downloadable attachments.
- Desktop drag-and-drop board with optimistic updates, rollback and version conflicts; accessible issue forms provide the same transitions on touch devices.
- Server-side search, filters and cursor pagination. Personal work, backlog and team/project views.
- Teams, project timelines, milestones, planned/active/completed cycles, sprint scope snapshots and transactional rollover.
- Velocity, event-based burndown, cycle-time summaries and estimated capacity. Charts include accessible data tables; synthetic data is clearly identified.
- Multiple workspaces, email-bound invitation links and owner/admin/member/viewer permissions enforced by domain services. Invitations are copied and shared by the owner; the app does not pretend to send email.
- Inbox notifications, audit timelines, command navigation, light/dark themes and responsive navigation.
- Optional GitHub OAuth connection, encrypted access tokens, bounded issue sync and signature-verified, deduplicated PR webhooks. Demo PRs are explicitly synthetic and do not link to invented repositories.

## Stack and design

Next.js App Router, React, strict TypeScript, PostgreSQL 16, Prisma, Zod, Recharts and Lucide. Native HTML dialogs and forms keep keyboard behavior predictable. Node's test runner exercises domain logic and actual database operations; Playwright covers production builds in desktop Chromium and mobile WebKit.

```mermaid
flowchart LR
  Browser[Responsive workspace] --> Routes[Authenticated route handlers]
  Routes --> Domain[Validated domain services]
  Domain --> PG[(PostgreSQL)]
  Routes --> Files[Authorized binary downloads]
  Files --> PG
  OAuth[GitHub OAuth] --> Crypto[AES-256-GCM token encryption]
  Crypto --> PG
  GitHub[GitHub API and signed PR events] --> Routes
  Cron[Managed authenticated cron] --> Cleanup[Bounded demo and session cleanup]
  Cleanup --> PG
```

A single deployable service avoids unnecessary workers. Issue and planning writes run in serializable transactions with bounded conflict retries. Demo initialization/reset uses a workspace row lock inside an atomic transaction, allowing separate visitors to initialize concurrently. Issue versions prevent stale changes from overwriting another editor. A partial database index allows at most one active cycle per team. Analytics use snapshots and before/after issue events so reopened work, estimate changes and scope changes affect burndown.

### Data model

`User → Membership → Workspace` separates identity from tenant roles. Sessions point to memberships; switching workspaces rotates the session. Workspace-scoped teams contain members, projects, milestones, sprints and issues. An issue references its team, optional parent/project/sprint/milestone and assignee. Comments, attachments, notifications and activities retain workspace ownership. Invitations store hashed, expiring, single-use tokens; OAuth state is bound to a membership. GitHub connections encrypt provider tokens, source issue keys prevent duplicate imports and webhook delivery identifiers prevent replay processing.

Authorization checks both the current workspace and referenced records. An assignee must be an editing member of the issue's team. Owners control role changes; admins manage workspace structure; members edit issues; viewers read. Private account creation starts empty, while demos receive synthetic projects and delivery history.

## Local setup

Requirements: Node 22, pnpm 9.15.4, PostgreSQL 16 or Docker Compose.

```sh
cp .env.example .env
pnpm install --frozen-lockfile
docker compose up -d
pnpm db:migrate
pnpm dev
```

Open http://127.0.0.1:3202. A database is required; no browser-only persistence is substituted when PostgreSQL is unavailable. For an existing database, set `DATABASE_URL` instead of starting Compose.

### Environment

| Variable                                   | Purpose                                                                                                            |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`                             | Required application PostgreSQL connection; use the hosting provider's supported pooled URL and TLS in production. |
| `APP_URL`                                  | Canonical origin; used for CSRF, invite links and OAuth callback. Use HTTPS outside loopback development.          |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | Optional GitHub OAuth app; callback is `/api/github/callback`.                                                     |
| `INTEGRATION_KEY`                          | Optional 64 hex character encryption key, required for GitHub. Keep stable and out of source control.              |
| `GITHUB_WEBHOOK_SECRET`                    | Optional repository webhook HMAC secret. Configure the repository's pull request webhook at `/api/github/webhook`. |
| `CRON_SECRET`                              | Secret bearer token for `GET /api/cron`; required to enable cleanup.                                               |

GitHub OAuth uses `read:user repo` because GitHub's OAuth scopes do not offer a repository-wide read-only equivalent for private repositories. The integration's implemented API operations only read repository metadata/issues; it does not create or modify GitHub issues or PRs. Use a dedicated account or a limited test repository when evaluating. Manage OAuth grants through GitHub settings. Credentials are not configured in the demo and live OAuth/provider access remains unverified.

## Verification

Use a separate, disposable `sprintos_test` database. Tests refuse another database name.

```sh
# Create only a new local test database, never an existing client database.
docker compose exec postgres createdb -U sprintos sprintos_test
# Put the test URL in the ignored .env.test file:
# DATABASE_URL="postgresql://sprintos:sprintos_local@127.0.0.1:54322/sprintos_test?schema=public"
# APP_URL="http://127.0.0.1:3202"
DATABASE_URL="postgresql://sprintos:sprintos_local@127.0.0.1:54322/sprintos_test?schema=public" pnpm db:migrate
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
pnpm build
pnpm exec playwright install chromium webkit
pnpm test:e2e
pnpm audit --audit-level high
```

Browser tests start their own production server. Keep port 3202 free. The dedicated test database receives synthetic test accounts and per-session demos. Domain tests clean their own fixtures; the browser suite retains isolated synthetic workspaces for inspection, and clears rate-limit buckets only in that test database. Do not point tests at a shared or production database.

CI runs installation, migrations, types, lint, formatting, tests, build and browser journeys against a PostgreSQL service. Dependency auditing is a separate, unsuppressed job. See [PROGRESS.md](PROGRESS.md) for actually executed results and release blockers.

## Deployment preparation

Deployment is on hold at the owner's request. No public URL, managed database or production environment is claimed.

When authorized, connect this personal repository to Vercel with Node 22, provision a separate PostgreSQL database and configure environment variables. Apply `pnpm db:migrate` with the deployment database before serving traffic, run the normal `pnpm build`, and set `APP_URL` to the canonical HTTPS origin. Configure a managed daily request to `GET /api/cron` with `Authorization: Bearer <CRON_SECRET>`. Verify authentication, demo isolation/reset, issue writes, authorized downloads and the key product routes on the actual deployment. Add its verified URL here.

## Boundaries and roadmap

- **Public-release blocker:** the available package registry supplied versions with reported high/critical security advisories, while recommended patched versions were unavailable. The audit remains failing and visible. Upgrade, rerun the full checks and confirm a clean audit before public deployment.
- Workspace boards and capacity previews load at most 500 recent issues, with a visible limit notice; issue search uses database pagination. Project progress is database-aggregated, while milestone previews share the 500-issue window. Burndown processes the latest 10,000 activity events and displays up to 90 days. These limits suit portfolio datasets and need materialized reporting/pagination at larger scale.
- GitHub issue sync inspects the most recent 100 repository issue/PR entries and mirrors source titles, bodies and closed state on subsequent syncs. It is explicit, manual and bounded. No background or bidirectional sync is implied.
- Team capacity uses story-point estimates, not hours or employee performance scoring. Cycle timestamps are UTC and analytics use UTC calendar days.
- Attachments are limited to 2 MB each, 20 per issue, and text/PDF/PNG/JPEG. File signatures are validated and downloads are authenticated with restrictive headers; antivirus scanning and object storage are future work.
- Invitation sharing is manual. There is no email delivery, password recovery, MFA, billing, owner transfer, full account deletion, push notification service or real-time collaboration transport.
- Roadmap: managed identity recovery, key rotation/reconnection tooling, organization membership lifecycle, object storage/virus scanning, full-history GitHub pagination, broader analytics queries and accessible touch board rearrangement.

[MIT licensed](LICENSE).
