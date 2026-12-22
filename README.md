# SkillHive — Connect, Upskill, Co-Found

**Connect across complementary sub-skills, learn together in small pods, and turn proven peer trust into real-world projects.**

SkillHive is a social-impact and community-support platform built to solve a common barrier in technical learning and grassroots entrepreneurship: most platforms group people who already look identical on paper, leaving self-taught learners and civic builders isolated without complementary peers. SkillHive connects people in the same broad domain (such as **Cybersecurity**, **Artificial Intelligence**, or **Cloud & Distributed Systems**) who have **different, complementary sub-skills**—for example, pairing a network defense practitioner learning cryptography with a cryptographer learning packet forensics. Once matched by our complementarity engine, peers join capped micro-communities to chat live, share curated notes and files, verify peer help through `"taught me"` endorsements that build a transparent trust score, and discover high-trust co-founders for social-impact projects.

---

## Screenshots & Demo Walkthrough

All screenshots in [`docs/screenshots/`](./docs/screenshots/) are real headless Chrome captures taken across 6 viewport widths (`360px`, `390px`, `768px`, `1024px`, `1280px`, `1440px`) against the running production build and seeded PostgreSQL 16 database. See [`docs/QA_REPORT.md`](./docs/QA_REPORT.md) for the full before/after UI and security audit.

| Screen | Desktop (`1280px`) | Mobile (`390px`) | What Is Shown |
|---|---|---|---|
| **Landing & Live Community Snapshot** | [`01-landing-1280w.png`](./docs/screenshots/01-landing-1280w.png) | [`01-landing-390w.png`](./docs/screenshots/01-landing-390w.png) | Hero section with live database member/skill preview card and cream/coral/lime design system |
| **Auth & 1-Click `[DEMO]` Switcher** | [`02-auth-signin-1280w.png`](./docs/screenshots/02-auth-signin-1280w.png) | [`02-auth-signin-390w.png`](./docs/screenshots/02-auth-signin-390w.png) | Sign in / Create account modal showing the seeded 1-click `[DEMO]` persona buttons |
| **Complementary AI Matches & `[DEMO]` Banner** | [`04-matches-demo-banner-1280w.png`](./docs/screenshots/04-matches-demo-banner-1280w.png) | [`04-matches-demo-banner-390w.png`](./docs/screenshots/04-matches-demo-banner-390w.png) | Persistent `[DEMO]` account banner + match cards showing `% Match`, `"Why you click"` explanation, `"Can mentor you in"` vs `"You can help them with"` pills, and `Trust` badge |
| **Micro-Communities Directory** | [`05-communities-list-1280w.png`](./docs/screenshots/05-communities-list-1280w.png) | [`05-communities-list-390w.png`](./docs/screenshots/05-communities-list-390w.png) | Active pods with member capacity indicators, topic tags, and pod creation modal |
| **Micro-Community Live Chat (`Live WS`)** | [`06-community-chat-1280w.png`](./docs/screenshots/06-community-chat-1280w.png) | [`06-community-chat-390w.png`](./docs/screenshots/06-community-chat-390w.png) | Active pod showing threaded live chat (`Live WS` status badge), message composer, and member sidebar |
| **Curated Community Resources** | [`07-community-resources-1280w.png`](./docs/screenshots/07-community-resources-1280w.png) | [`07-community-resources-390w.png`](./docs/screenshots/07-community-resources-390w.png) | Shared links, markdown notes, and file uploads with tag filters and per-resource upvotes |
| **Pod Members & `"Taught Me"` Endorsement** | [`08-community-members-1280w.png`](./docs/screenshots/08-community-members-1280w.png) | [`08-community-members-390w.png`](./docs/screenshots/08-community-members-390w.png) | Member roster with 1-click peer endorsement modal feeding the recipient's trust score |
| **Co-Founder & Team Finder** | [`09-projects-board-1280w.png`](./docs/screenshots/09-projects-board-1280w.png) | [`09-projects-board-390w.png`](./docs/screenshots/09-projects-board-390w.png) | Project idea cards alongside collaboration request queues |
| **AI Co-Founder Suggestions Modal** | [`10-project-suggestions-1280w.png`](./docs/screenshots/10-project-suggestions-1280w.png) | [`10-project-suggestions-390w.png`](./docs/screenshots/10-project-suggestions-390w.png) | Ranked teammate recommendations combining required sub-skill coverage + trust score |
| **My Skills & Trust Ledger** | [`11-profile-skills-1280w.png`](./docs/screenshots/11-profile-skills-1280w.png) | [`11-profile-skills-390w.png`](./docs/screenshots/11-profile-skills-390w.png) | Structured Field → Sub-skill proficiency matrix (`1–5` + `"Want to learn"`) and verified endorsement history |
| **Notifications & Safety Modals** | [`12-notifications-slideover-1280w.png`](./docs/screenshots/12-notifications-slideover-1280w.png) | [`13-report-modal-390w.png`](./docs/screenshots/13-report-modal-390w.png) | Slide-over notification drawer and abuse/content report modal |

---

## Live Demo

- **Live Deployment URL:** `PLACEHOLDER: https://<your-vultr-domain-or-ip>`
- **API Reference (live on running server):** `/api/docs` and `/api/docs/openapi.json`
- **Seeded Demo Accounts (`[DEMO]`):** Password `DemoPassword123!` *(All `[DEMO]` accounts are isolated to `role = 'member'` with zero admin/moderation privileges)*
  - `alex@demo.skillhive.dev` — Alex Rivera `[DEMO]` (Network Defense learning Applied Cryptography)
  - `elena@demo.skillhive.dev` — Dr. Elena Rostova `[DEMO]` (Applied Cryptography learning Network Defense)
  - `kenji@demo.skillhive.dev` — Kenji Takahashi `[DEMO]` (MLOps vLLM Serving learning AI Safety Evals)
  - `maya@demo.skillhive.dev` — Maya Chen `[DEMO]` (Cloud Security & Threat Modeling learning Incident Response)

---

## Key Features

- **Structured Skill Taxonomy (`Field → Sub-skills`)**: Seeded taxonomy covering Cybersecurity (8 sub-skills), Artificial Intelligence (8 sub-skills), and Cloud & Distributed Systems (4 sub-skills), with self-rated proficiency (`1–5`) and `"Want to learn"` goals.
- **Complementary AI Matching Engine**: Computes bidirectional complementarity (`A` teaches `B` + `B` teaches `A`), penalizes identical skill profiles, overlays pluggable LLM ranking & explanations (`AI_PROVIDER=vultr|openai|none`), and caches results in PostgreSQL (`match_cache`).
- **Capped Micro-Communities**: Create, discover, join, leave, and invite matched peers into small pods with enforced member caps (`max_members`), host/mentor/member roles, and explicit learning goals.
- **Real-Time Collaboration & Curated Resources**: WebSocket (`/ws`) and SSE (`/api/communities/:id/stream`) live chat with a 5s polling fallback, threaded discussion replies, tagged resources (links, markdown notes, file uploads to S3-compatible storage or local fallback), and per-resource upvotes.
- **Upskill Tracking & Trust Score**: Members record `"taught_me"`, `"pair_session"`, `"code_review"`, and `"resource_help"` endorsements per sub-skill, feeding a transparent `trust_score` (`0–100`).
- **Co-Founder & Team Finder**: Post startup or social-impact projects with required sub-skills, compute ranked teammate suggestions combining skill coverage + trust score + weekly hours, and send/accept collaboration requests.
- **Auth, Notifications & Moderation**: Bcrypt password hashing (`12` rounds), JWT access tokens + rotating `httpOnly` refresh cookies, startup enforcement blocking default JWT secrets in production, auth rate limiting, password reset flow (email delivery marked `PLACEHOLDER`), in-app notification drawer, and moderator report queue.

---

## How the AI Matching Works

Most matching engines compute cosine similarity—which pairs two people who already have identical skills. SkillHive explicitly scores **complementarity** instead:

```mermaid
flowchart LR
  A["Viewer Profile<br/>Strengths + Learning Goals"] --> C["Deterministic Baseline Scorer<br/>(server/services/matching.ts)"]
  B["Candidate Pool<br/>(Active non-suspended peers)"] --> C
  C --> D{"Bidirectional Overlap?<br/>(B covers A gaps OR A covers B gaps)"}
  D -- "No (Clone / Identical)" --> E["Similarity Cap <= 25 pts"]
  D -- "Yes" --> F["Forward (36) + Reverse (32) + Reciprocity (10)<br/>+ Field (10) + Trust (7) + Availability (5)"]
  F --> G{"AI_PROVIDER configured<br/>and reachable?"}
  E --> G
  G -- "Yes (e.g. Vultr Inference)" --> H["LLM Rerank (+/-8 pts) &<br/>Tailored 'Why you match' text"]
  G -- "No / Timeout / Error" --> I["Graceful Fallback:<br/>Deterministic Score & Explanation"]
  H --> J["Persist in PostgreSQL match_cache<br/>(TTL: MATCH_CACHE_TTL_MINUTES)"]
  I --> J
```

- **Zero-dependency baseline**: Works offline with no external API keys (`AI_PROVIDER=none`) and degrades gracefully whenever an external inference endpoint times out (`AI_TIMEOUT_MS`) or fails.
- **Cache invalidation**: Cached rows in `match_cache` are served on normal reads and automatically invalidated whenever a user updates their profile, sub-skills, or receives an endorsement, or when `?refresh=true` is requested.

---

## Architecture Overview & Tech Stack

```mermaid
flowchart TB
  Client["React 18 + TypeScript + Tailwind SPA<br/>(src/App.tsx & src/components/*)"]
  Proxy["Caddy Reverse Proxy<br/>(HTTPS / HTTP / WSS)"]
  API["Express + WebSocket API<br/>(server/index.ts, server/routes/*, server/ws.ts)"]
  Matcher["Matching & Teammate Engine<br/>(server/services/matching.ts)"]
  Storage["Storage Service<br/>(@aws-sdk/client-s3 or ./uploads fallback)"]
  DB[("PostgreSQL 16<br/>pg Pool or embedded PGlite")]
  S3[("Vultr Object Storage<br/>(S3-Compatible)")]
  LLM["Vultr Serverless Inference<br/>(Optional Pluggable LLM)"]

  Client -- "REST / SSE / WS" --> Proxy
  Proxy --> API
  API --> Matcher
  API --> Storage
  API --> DB
  Matcher -. "Optional rerank" .-> LLM
  Storage -. "When S3_* set" .-> S3
```

### Stack & Design Decisions
- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS (`#f8f6f0` cream canvas, `#262621` ink, `#e96850` coral, `#d8ef73` lime, `#9ed8e7` sky blue, `Space Grotesk` + `DM Sans` typography, rounded tactile cards).
- **Backend Justification**: Because the repository started as a Vite + React + TypeScript SPA, we built a sibling TypeScript + Express + `ws` API in `server/` that shares `zod` validation schemas (`shared/validation.ts`) with the frontend and serves both the API and built static bundle in production.
- **Database**: PostgreSQL SQL migrations (`server/db/migrations/001_initial_schema.sql`) executed via `pg` in Docker/Vultr Managed PostgreSQL, with `@electric-sql/pglite` (embedded PostgreSQL 16) as a zero-config local driver when `DATABASE_URL=pglite://...`.

---

## Vultr Setup & Deployment

Full beginner-proof, copy-paste deployment instructions are in:
- **[`deploy/VULTR_DEPLOYMENT.md`](./deploy/VULTR_DEPLOYMENT.md)** — Complete step-by-step Vultr deployment guide (SSH keys, Firewall Group, Ubuntu 24.04 2 GB server in Bangalore `blr` or US/EU, Option 1 Domain + Auto-HTTPS vs Option 2 IP-Only HTTP, backups, troubleshooting, and cost breakdown).
- **[`deploy/DEPLOYMENT_CHECKLIST.md`](./deploy/DEPLOYMENT_CHECKLIST.md)** — Printable 17-step checklist.

### Recommended Starter Setup for First-Time Vultr Users

1. **1x Vultr Cloud Compute (Regular Performance — 1 vCPU, 2 GB RAM, 55 GB SSD, \$10/month / \$0.015/hr)** in your nearest region (`blr` Bangalore, `ewr` New Jersey, `ord` Chicago, or `fra` Frankfurt) — runs the App container, PostgreSQL 16 (`db` container), and Caddy reverse proxy via `docker compose up -d --build`.
2. **Optional Vultr Serverless Inference** (`AI_PROVIDER=vultr`, `AI_API_URL=https://api.vultrinference.com/v1`) — pay-per-token API with zero GPU server management, giving SkillHive LLM match explanations and reranking.
3. **Optional Vultr Managed Database for PostgreSQL & Vultr Object Storage** — plug in via `.env` with zero code changes whenever you want external managed storage.

| Vultr Service | Role in SkillHive | Recommended Spec | Monthly / Hourly Cost |
|---|---|---|---|
| **Vultr Cloud Compute** | Runs Docker Compose (`app` + `db` + `caddy`) | Regular Performance: `1 vCPU, 2 GB RAM, 55 GB SSD` (`blr`, `ewr`, `ord`, `fra`) | **\$10.00 / mo (\$0.015 / hr)** |
| **Vultr Firewall Group** | Restricts inbound traffic to TCP `22`, `80`, `443` | `skillhive-web-firewall` | **\$0.00 (Free)** |
| **Vultr Serverless Inference** *(Optional)* | Pluggable OpenAI-compatible AI layer (`AI_PROVIDER=vultr`) | `https://api.vultrinference.com/v1` | Pay-per-token (~pennies per demo) |
| **Vultr Object Storage** *(Optional)* | S3-compatible bucket for community uploads (Docker volume `uploads_data` used by default) | Standard (`blr1` or `ewr1`) | \$18.00 / mo (Optional) |
| **Vultr Managed PostgreSQL** *(Optional)* | Managed Postgres alternative to Docker `db` container | 1 vCPU, 1 GB RAM | \$15.00 / mo (Optional) |

---

## Quick Start (Docker)

```bash
git clone <your-repo-url> skillhive
cd skillhive
cp .env.example .env
# Generate production JWT secrets and keep DOMAIN=:80 for HTTP or set DOMAIN=yourdomain.com for HTTPS:
./deploy/vultr-setup.sh
```

- On startup, `docker-entrypoint.sh` automatically runs PostgreSQL migrations (`001_initial_schema.sql`) and seeds the taxonomy + `[DEMO]` community data when `AUTO_SEED=true`.
- Open `http://localhost` (via Caddy on port `80`) or `http://127.0.0.1:3001`.

---

## Local Development Without Docker

Requirements: Node.js 20+ (verified on Node `v26.13.1`) and npm. No local Postgres daemon is required when using `DATABASE_URL=pglite://./data/pgdata`.

```bash
npm install
cp .env.example .env
npm run db:migrate
npm run db:seed
npm run dev
```

- Frontend dev server (Vite + API/WS proxy): `http://localhost:5173`
- Backend API + WebSocket server: `http://localhost:3001`

---

## Environment Variables

| Variable | Default (`.env.example`) | Required in Prod | Description |
|---|---|---|---|
| `NODE_ENV` | `development` | Yes (`production`) | Runtime environment mode |
| `PORT` | `3001` | Yes | Internal HTTP & WebSocket server port |
| `APP_URL` | `http://localhost:5173` | Yes | Public app URL used for reset links |
| `CORS_ORIGINS` | `http://localhost:5173,http://localhost:3001` | Yes | Comma-separated allowed external origins (same-origin requests are always allowed) |
| `DATABASE_URL` | `pglite://./data/pgdata` | Yes | PostgreSQL connection URI (`postgresql://...` or `pglite://...`) |
| `DATABASE_SSL` | `false` | Conditional | Set `true` for Vultr Managed PostgreSQL |
| `JWT_ACCESS_SECRET` | `dev-insecure-...` (**PLACEHOLDER**) | **Yes** (enforced at boot) | Random secret (`>= 16` chars) for signing access JWTs |
| `JWT_REFRESH_SECRET` | `dev-insecure-...` (**PLACEHOLDER**) | **Yes** (enforced at boot) | Random secret (`>= 16` chars) for refresh rotation |
| `JWT_ACCESS_EXPIRES_IN` | `15m` | No | Access JWT lifetime |
| `JWT_REFRESH_EXPIRES_DAYS` | `7` | No | Refresh cookie/token lifetime |
| `COOKIE_SECURE` | `false` | `true` on HTTPS / `false` on HTTP IP | Set `true` when using a domain with HTTPS; `false` for IP-only HTTP |
| `AI_PROVIDER` | `none` | No | `none`, `vultr`, or `openai` |
| `AI_API_URL` | `https://api.vultrinference.com/v1` | If AI enabled | OpenAI-compatible inference base URL |
| `AI_API_KEY` | `""` (**PLACEHOLDER**) | If AI enabled | Bearer API key for inference provider |
| `AI_MODEL` | `llama-3.3-70b-instruct-fp8` | If AI enabled | Model identifier |
| `AI_TIMEOUT_MS` | `8000` | No | Timeout before falling back to deterministic baseline |
| `MATCH_CACHE_TTL_MINUTES` | `60` | No | Match cache TTL per user |
| `S3_ENDPOINT` | `""` (**PLACEHOLDER**) | Optional | Vultr Object Storage endpoint (e.g. `https://blr1.vultrobjects.com`) |
| `S3_REGION` | `ewr1` | If S3 enabled | Bucket region (`blr1`, `ewr1`, etc.) |
| `S3_BUCKET` | `skillhive-uploads` | If S3 enabled | Bucket name |
| `S3_ACCESS_KEY_ID` | `""` (**PLACEHOLDER**) | If S3 enabled | S3 access key |
| `S3_SECRET_ACCESS_KEY` | `""` (**PLACEHOLDER**) | If S3 enabled | S3 secret key |
| `S3_PUBLIC_BASE_URL` | `""` | No | Optional custom CDN/bucket public base URL |
| `MAX_UPLOAD_MB` | `5` | No | Max file upload size in MB |
| `SMTP_HOST` / `PORT` / `USER` / `PASS` / `FROM` | `""` (**PLACEHOLDER**) | Optional | SMTP settings for real email delivery |
| `AUTO_SEED` | `true` | Optional | Seeds taxonomy and non-admin `[DEMO]` profiles on boot |
| `DOMAIN` | `:80` | Yes (Docker/Caddy) | `:80` for IP-only HTTP or `skillhive.yourdomain.com` for auto-HTTPS |

---

## API Overview

Interactive HTML docs and machine-readable OpenAPI 3.0 JSON are served at `GET /api/docs` and `GET /api/docs/openapi.json`.

| Domain | Endpoints |
|---|---|
| Health & Public | `GET /health`, `GET /api/stats`, `POST /api/waitlist`, `GET /api/docs` |
| Auth | `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `GET /api/auth/me` |
| Taxonomy & Profile | `GET /api/taxonomy`, `GET/PUT /api/profile`, `PUT /api/profile/skills`, `GET /api/users/:id` |
| AI Matching | `GET /api/matches` (`?fieldId=...&refresh=true&limit=...&offset=...`) |
| Micro-Communities | `GET/POST /api/communities`, `GET /api/communities/:id`, `POST /api/communities/:id/join`, `POST /api/communities/:id/leave`, `POST /api/communities/:id/invite` |
| Collaboration | `GET/POST /api/communities/:id/messages`, `GET /api/communities/:id/stream` (SSE), `WS /ws`, `GET/POST /api/communities/:id/resources`, `POST /api/communities/:id/resources/:resourceId/upvote` |
| Upskill & Trust | `GET/POST /api/endorsements` |
| Co-Founders | `GET/POST /api/projects`, `GET /api/projects/:id/suggested-teammates`, `POST /api/projects/:id/requests`, `GET /api/collaboration-requests`, `PATCH /api/collaboration-requests/:id` |
| Safety & Moderation | `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `POST /api/notifications/read-all`, `POST /api/reports`, `GET /api/admin/reports`, `PATCH /api/admin/reports/:id` |

---

## Running Tests

```bash
npm run typecheck
npm run lint
npm run build
npm test
```

- `tests/matching.test.ts`: Unit tests verifying bidirectional complementarity scoring vs. similarity penalty, one-way mentorship scoring, co-founder teammate ranking, production JWT secret validation, and `match_cache` behavior on seeded Postgres data.
- `tests/api.test.ts`: End-to-end integration suite exercising health/taxonomy, waitlist validation, signup, refresh rotation, skill updates, matching, micro-community creation & capacity cap enforcement, threaded chat, resource sharing & upvoting, `"taught_me"` trust score increments, co-founder requests & authorization checks, `[DEMO]` account non-admin isolation, moderation resolution, and password reset.

---

## Real Performance & Verification Measurements

Measured locally on Windows (`Node v26.13.1`) against the seeded embedded PostgreSQL 16 (`pglite://./data/pgdata`) dataset (`10` users, `20` sub-skills, `4` communities, `4` projects):

- **Database migration + idempotent seed check**: `48.17 ms`
- **Cold complementarity match calculation (`user-alex`, scoring `9` peers + persisting `match_cache`)**: `76.21 ms` (top match: `Dr. Elena Rostova [DEMO]` at `93%`)
- **Warm cached match read (`user-alex`, served from `match_cache`)**: `18.07 ms`
- **Responsive UI audit across 84 screen × width captures (`360px` to `1440px`)**: `0` horizontal overflows, `0` unlabeled interactive controls
- **Full automated Vitest suite (`npm test` — 2 test files, 8 test suites)**: `100%` passing

> **Note on environment scope:** `docker` and `psql` CLI tools were not installed in this local verification environment, so Docker Compose container execution and live external Vultr Cloud Compute / Managed DB / Object Storage / Serverless Inference calls have not been executed against live cloud instances yet.
> **Load/Scale Benchmarks:** `PLACEHOLDER: Add k6/autocannon p95 RPS and Vultr Serverless Inference p95 latency after provisioning your cloud instance.`

---

## Honest Trade-offs and Known Limitations

- **Matching algorithm scale (`O(N)` in-memory pass)**: `getMatchesForUser` loads active user skill profiles and computes complementarity in Node.js before caching in `match_cache`. This runs in `< 80 ms` for dozens/hundreds of users, but at `10,000+` users you should move candidate pre-filtering into indexed SQL / `pgvector` candidate retrieval before scoring.
- **In-memory WebSocket & SSE hub**: `server/ws.ts` stores active sockets in a single Node process memory map. Scaling horizontally across multiple app instances would require Redis Pub/Sub or PostgreSQL `LISTEN/NOTIFY` to fan out messages across pods.
- **Single-file local PGlite vs. multi-connection Postgres**: PGlite makes fresh-clone local demos instant without installing Postgres, but production deployments should always use PostgreSQL 16 (Docker `db` container or Vultr Managed Database) for concurrent connection pooling.
- **Moderation & email depth**: Moderation currently supports manual review queues, user suspension, and content deletion—there is no automated toxicity classifier or spam link scanner. Password reset email delivery logs links cleanly until an SMTP transport (`nodemailer` / transactional API) is wired up.

---

## Known Placeholders

See [`PLACEHOLDERS.md`](./PLACEHOLDERS.md) for exact file paths, line numbers, and priorities.

---

## License
Licensed under the [**MIT License**](./LICENSE).
