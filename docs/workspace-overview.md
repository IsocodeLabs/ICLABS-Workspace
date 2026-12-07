# Isocode Workspace: what it is, how it's built, how it connects to Careers

**Live at:** workspace.isocodelabs.com · **Updated:** 8 December 2026

---

## 1. What it is

Isocode Workspace is IsoCode Labs' own hiring platform. It takes a shortlisted applicant from the careers page all the way to an interview decision, in one place:

1. The applicant applies on **careers.isocodelabs.com**.
2. The founders shortlist them, and the careers site sends them to the Workspace.
3. The Workspace creates their account and emails them a login.
4. The candidate completes their role's steps: forms, timed questions and a take-home task.
5. The team reviews and scores the work, then moves the best people on.
6. Shortlisted people book an interview and get a calendar invite with a Meet link.
7. Interviewers score each person 1 to 10 on fixed parameters and write their review.

It replaces spreadsheets, email threads and separate form tools for the PM, SDE and Business Growth (Sales) intern roles.

### Who uses it

| Who | What they do | How they sign in |
|---|---|---|
| **Candidates** | Complete their steps, upload work, see status and deadlines | Email and temporary password (changed on first login) |
| **Admins** (founders) | Everything: roles, processes, invites, decisions, settings | Google sign-in with an @isocodelabs.com email |
| **Hiring managers** | Pipeline, invites, interviews, scorecards | Google sign-in |
| **Reviewers** | Score the submissions assigned to them | Google sign-in |
| **Interviewers** | See the interviews they're on | Google sign-in |
| **Claude** (optional) | Reads the pipeline and drafts actions for an admin to confirm | Admin-only connection (MCP), see section 6 |

---

## 2. What it does

### For candidates
- **Portal:** one page per role they applied for, with each step, its deadline and its status.
- **Forms:** details, written questions ("How you think"), with autosave.
- **Timed assessments:** a clock that runs on the server, auto-submit when time is up, and integrity signals such as tab switches.
- **Task submissions:** problem statements, links, and one ZIP upload per submission. Files go straight to Cloud Storage.
- **Notifications and reminders** by email, plus an inbox in the portal.
- **Privacy notice** (India's data protection law, DPDP), accepted once after first login.
- **Desktop only.** Phones see a "please use a laptop" screen.

### For the team

| Area | What it does |
|---|---|
| **Home** | What needs your attention now: reviews waiting, decisions due, interviews to book or close |
| **Candidates** | Invite one person or a careers CSV, resend logins, message people, extend deadlines, release the task |
| **Pipeline** | Everyone by role and step, with bulk advance, reject and hold, plus "run rules now" |
| **Process Builder** | Drag and drop steps onto a canvas to design each role's process. Saves a draft automatically; publishing creates a new version |
| **Reviews** | Split view: the submission on one side, the rubric on the other. Borderline scores get a second reviewer. Admins can ask Claude for a suggested score |
| **Interviews** | Book interviews with free/busy checks across the panel. One Google Calendar event per interview with a Meet link, and reminders 24 h and 1 h before |
| **Interview scorecards** | Each interviewer scores every interview-round candidate 1 to 10 on 5 parameters (different for PM and SDE), picks Strong yes / Yes / No / Strong no, and writes a review. Everyone's average shows on the page |
| **Question bank** | Reusable questions for forms and assessments |
| **Email templates** | Edit every email the system sends |
| **Team** | Add people and set their role (admin, hiring manager, reviewer, interviewer) |
| **Claude access** | Connected Claude clients, revoke buttons and an off switch |
| **Audit log** | Who did what, and when, for every change |

### Rules and safety built in
- **Versioned processes:** a candidate stays on the process version they started, so editing a process never changes it under someone mid-way.
- **Deadlines:** per step, with a grace period, an extension for one person and a final extension for everyone.
- **Maintenance mode:** closes the candidate side with a notice while the team keeps working.
- **Retention:** files are deleted and candidates anonymised 12 months after a round closes. Candidates can ask for deletion.

---

## 3. How it's built

### Stack

| Layer | Choice |
|---|---|
| App | **Next.js 16** (App Router, React Server Components, server actions), TypeScript |
| Styling | Tailwind CSS 4 and the "white liquid glass" Isocode design (a still black-liquid background with frosted cards) |
| Auth | **Better Auth**: candidate passwords with lockout and rate limits; team Google sign-in limited to @isocodelabs.com |
| Database | **PostgreSQL 16 on Cloud SQL** through **Drizzle ORM** |
| Files | Private **Cloud Storage** bucket with short-lived signed URLs |
| Email | **Amazon SES** (Mumbai) through an outbox table; bounces and complaints come back via SNS |
| Calendar | **Google Calendar API + Meet** through a service account that organises events as the hiring mailbox |
| AI | **Claude on Vertex AI** for suggested review scores (admins only), checked against the rubric |
| Hosting | **Cloud Run** in asia-south1 (Mumbai), in the same region as the database |
| Tests | Vitest with an in-process Postgres (PGlite), so the tests use real SQL and need no Docker |

### Code layout (one repository, pnpm + Turborepo)

| Folder | What's in it |
|---|---|
| `apps/web` | The Next.js app: candidate portal, team app, API routes, the MCP server |
| `apps/web/src/server` | Server logic by area: `auth`, `candidates`, `stages`, `reviews`, `interviews`, `email`, `calendar`, `storage`, `ai`, `mcp`, `integrations` |
| `packages/core` | Pure rules with no database: who can do what (`can()`), the workflow schema, password rules, lockout |
| `packages/db` | Drizzle schema, SQL migrations, and the test database |
| `infra/terraform` | Google Cloud resources (buckets, service accounts, database) |
| `docs` | PRD, TDD, SES setup and this file |

### How a process works
Each role has **rounds** (cycles), and each round has one or more **tracks**. A track's process is a graph of steps (nodes) joined by rules (edges):

- **Step types:** `form`, `assessment` (timed), `task` (take-home), `review_gate`, `interview`, `custom`.
- **Edges** say where a candidate goes next, such as "always", "score above X" or "deadline passed".
- The **progression engine** moves each candidate along their pinned version and records every step in `stage_progress`.

### Main data (Postgres tables)
`users`, `team_members` and `candidates` (people) · `roles`, `cycles`, `workflows` and `workflow_versions` (structure) · `applications` (one person on one track) · `stage_progress`, `submissions` and `assessment_sessions` (their work) · `review_assignments` and `decisions` · `interviews` and `interview_scorecards` · `email_templates` and `email_messages` (outbox) · `notifications` · `audit_log` · `oauth_*` (Claude connections) · `workspace_settings`.

### Background work
There are no long-running workers. **Cloud Scheduler** calls protected endpoints (`Authorization: Bearer CRON_SECRET`):

| Endpoint | Does |
|---|---|
| `/api/cron/email-outbox` | Sends queued emails through SES, with retries |
| `/api/cron/stages` | Deadlines, grace periods, reminders and auto-submit |
| `/api/cron/retention` | The 12-month purge and deletion requests |

### Deploy
A push to `main` starts **Cloud Build**:

1. It builds the app image and a migrate image.
2. It runs the `workspace-migrate` Cloud Run job, which applies the database migrations.
3. It deploys the `iclabs-workspace` Cloud Run service.

When a new server starts, it also checks that the careers roles and their PM/SDE processes are installed. This is safe to repeat: a database lock makes sure only one server does it.

### Speed
- One server instance is always running, with CPU boost at startup, so nobody waits for a cold start.
- Server and database are in the same region (Mumbai).
- Sidebar pages load in the background before you click; most open in 10–60 ms. Saving anything clears that cache, so your own edits always show.
- One sign-in check per request. Before, the layout and the page each checked separately.
- Independent database queries run at the same time.
- The background is drawn once and does not animate, which stops scrolling and typing from lagging. Weak laptops also drop the frosted-glass blur.

---

## 4. How it connects to the careers page

```
careers.isocodelabs.com                      workspace.isocodelabs.com
───────────────────────                      ─────────────────────────
Applicant applies
Founders review applications
Founders click "Invite to workspace"  ──►  POST /api/integrations/careers/invite
   (signed request, 1–100 people)            │ 1. check the signature and time
                                             │ 2. match the careers role to a workspace role
                                             │ 3. create the account, application and first step
                                             │ 4. queue the welcome email (temporary password)
Careers shows each person's result    ◄──    └ reply: invited / role_added / already / resent / error
```

### The request
- **Endpoint:** `POST https://workspace.isocodelabs.com/api/integrations/careers/invite`
- **Body:** `{ "candidates": [ { applicationId, name, email, phone?, roleKey, roleTitle?, college?, gradYear?, linkedin?, github?, shortlistedBy?, resendLogin? } ] }`
- **Security:**
  - Each request is signed with **HMAC-SHA256** over `timestamp.body`, using a secret both sites share (`CAREERS_WEBHOOK_SECRET`).
  - The signature and time travel in the `x-careers-timestamp` and `x-careers-signature` headers.
  - Requests more than 5 minutes old are refused.
  - With no secret set, the endpoint is switched off.
- **Safe to repeat:** sending the same person twice returns `already`. With `resendLogin: true`, they get a fresh temporary password instead.

### Matching roles
The careers site sends a `roleKey` (and usually a `roleTitle`). The Workspace picks the role in this order:
1. **`CAREERS_ROLE_MAP`** (optional), for example `software-engineering-intern=sde`.
2. A workspace role whose slug is the same as the `roleKey`.
3. The oldest active workspace role with the same title.

The three careers roles are installed automatically on deploy:

| Careers role | Workspace slug |
|---|---|
| Software Engineering Intern | `software-engineering-intern` |
| Product Management Intern | `product-manager-intern` |
| Business Growth Intern (Sales) | `business-growth-intern` |

PM and SDE get their full process (details → "How you think" → task) the first time. After that, edits made in the Process Builder are never overwritten.

### Who the invite comes from
The invite is recorded as sent by the founder named in `shortlistedBy`, if they are an active admin or hiring manager. Otherwise it is recorded as sent by the first active admin. Either way it shows in the audit log.

### Without the integration
Admins can also invite from **Candidates**: one person at a time, or by uploading the careers site's CSV export. Unknown columns are ignored.

---

## 5. Email
- Every email goes into the `email_messages` **outbox** first, and the cron job sends it through SES. Nothing is lost if SES is slow.
- Secrets such as temporary passwords and reset links are **encrypted** in the outbox and wiped after sending.
- Templates (welcome, reminders, interview invites, rebook, password reset and others) can be edited under **Settings → Email templates**. Emails are signed "The IsoCode Labs team".
- Interview emails attach an `.ics` invite, so they work with any calendar app.

---

## 6. Claude (admin MCP server)
- Admins can connect Claude (claude.ai, Claude Desktop or Claude Code) to `https://workspace.isocodelabs.com/mcp`.
- Sign-in uses Google through the Workspace's own OAuth 2.1 server.
- **Claude can read** pipelines, submissions and metrics.
- **Anything that affects a candidate** (advance, reject, email, schedule, publish) comes back as a link an admin must confirm in the Workspace.
- Candidates never see or use Claude.
- Every call is in the audit log. **Settings → Claude access** has a workspace-wide off switch.

---

## 7. Security in short
- Team access is limited to @isocodelabs.com Google accounts on an allow-list. Each role sees only what it should, checked on the server for every page and action.
- Candidate accounts get lockout after repeated failed logins, rate limits and a forced password change on first login.
- Every page has a strict Content Security Policy, plus HSTS and frame blocking.
- Uploads are checked by file type and extension, go straight to a private bucket and are opened only through short-lived links.
- Every change is recorded in the audit log.

---

## 8. Where to read more
- `docs/PRD.md`: the full product requirements.
- `docs/TDD.md`: the technical design, written before the build. Some details changed during the build; the code is the source of truth.
- `docs/amazon-ses-setup.md`: email setup.
- `README.md`: local setup and status.
