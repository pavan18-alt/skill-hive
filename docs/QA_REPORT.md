# SkillHive UI, Functional & Security QA Report

This report documents the visual UI audit (Part A), full end-to-end functional walkthrough (Part B), and production security hardening conducted on **SkillHive: Connect, Upskill, Co-Found**.

---

## 1. Executive Summary

| Audit Area | Initial Findings | Final Status After Fixes |
|---|---|---|
| **Visual & Responsive UI (`360px` to `1440px`)** | **22 horizontal overflows** across authenticated screens at `768px`/`1024px` + mobile hero clipping at `360px`/`390px` | **0 horizontal overflows (`scrollWidth === clientWidth`)** across all 84 screen × width combinations (`14` screens × `6` widths) |
| **Accessibility & Modal Ergonomics** | **6 unlabeled modal close buttons**, no `Escape` key handler, no `document.body` scroll lock, missing `:focus-visible` ring, small proficiency buttons (`28px`) | **0 unlabeled buttons**, shared `useModalBehavior` (`Escape` + body scroll lock), `role="dialog" aria-modal="true"`, global `:focus-visible` ring, `40px`/`36px` tap targets |
| **Same-Origin & Reverse Proxy CORS** | Vite `crossorigin` script/CSS tags failed with `Error: Origin ... not allowed by CORS` when accessed via `127.0.0.1`, server IP, or non-default host | Request-aware CORS middleware in `server/app.ts` automatically permits same-origin requests matching `req.get('host')` |
| **Security & `[DEMO]` Account Isolation** | `Maya Chen [DEMO]` (`user-maya`) had `role: 'admin'` with public password `DemoPassword123!`; default JWT secrets allowed in `NODE_ENV=production` | All `[DEMO]` accounts strictly isolated to `role = 'member'` (enforced in seed, SQL migration check, and `requireAdminOrMod`); fatal startup check blocks default/weak JWT secrets in production |
| **404 & Edge-Case Handling** | Unmatched URL routes rendered the normal landing/app view without a 404 indication | Dedicated in-design-system 404 Not Found screen with direct return navigation |

---

## 2. Part A — Visual & Responsive UI Audit

### 2.1 Screenshot Capture Methodology
We built a real headless Chrome DevTools Protocol (CDP) harness running against the built production bundle (`dist/` + `dist-server/`) backed by embedded PostgreSQL 16 (`PGlite`) and captured **84 "before" screenshots** (`docs/screenshots/before/`) and **84 "after" screenshots** (`docs/screenshots/after/`) across **6 viewport widths** (`360px`, `390px`, `768px`, `1024px`, `1280px`, `1440px`) and **14 screens/states**:

1. `01-landing` — Public landing page (`360w` to `1440w`)
2. `02-auth-signin` — Auth modal (Sign In tab + 1-click `[DEMO]` account switcher)
3. `03-auth-signup` — Auth modal (Create Account tab + primary field selector)
4. `04-matches-demo-banner` — Authenticated Matches view + persistent `[DEMO]` account banner
5. `05-communities-list` — Micro-communities directory & host pod modal trigger
6. `06-community-chat` — Active micro-community live chat (`Live WS` status, threaded replies, message composer)
7. `07-community-resources` — Community curated resources tab (tag filter pills + upvotes)
8. `08-community-members` — Community member roster & `"Record 'Taught Me' / Endorse"` flow
9. `09-projects-board` — Co-Founder & Team Finder project cards + incoming/outgoing request queues
10. `10-project-suggestions` — AI Co-Founder Suggestions modal (`% Match` + covered skills + trust score)
11. `11-profile-skills` — Profile editor, structured Field → Sub-skill matrix (`1–5` + `"Want to learn"`), and trust ledger
12. `12-notifications-slideover` — In-app notifications slide-over drawer
13. `13-report-modal` — Safety / abuse report modal
14. `14-admin-moderation` — Admin moderation queue (tested via non-demo moderator account)

### 2.2 Visual & Layout Bugs Found and Fixed

| # | Issue Identified in "Before" Captures | Root Cause | Fix Applied | Verified In |
|---|---|---|---|---|
| 1 | **Horizontal overflow at `768px` (`scrollWidth: 817px`) and `1024px` (`scrollWidth: 1091px`) on all authenticated screens** | Primary header `<nav>` became visible at `md:flex` (`768px`), crowding the brand logo, 4–5 nav pills (`Discover Matches`, `Micro-Communities`, `Co-Founders`, `My Skills & Trust`, `Moderation`), `Landing` button, notification bell, user profile pill, and logout button into a single row that overflowed the viewport by `49px–67px`. | Changed inline header `<nav>` in `src/App.tsx` to `xl:flex` (`1280px+`) with `whitespace-nowrap shrink-0`, and extended the clean scrollable sub-header tab bar to `xl:hidden` (`< 1280px`). | `docs/screenshots/before-04-matches-demo-banner-768w.png` vs `docs/screenshots/after-04-matches-demo-banner-768w.png` (`scrollWidth: 768 === clientWidth: 768`) |
| 2 | **Mobile landing page hero & section clipping at `360px` (`scrollWidth: 423px`) and `390px` (`scrollWidth: 423px`)** | Hero `<h1>` (`text-5xl` = `48px`) and grid children lacked `min-w-0`, causing the hero column and dark callout cards to push past `360px`/`390px` and clip right-hand card borders. | Added `min-w-0` to hero grid columns in `src/App.tsx`, scaled mobile hero heading to `text-4xl sm:text-6xl lg:text-[78px]`, reduced mobile section padding to `px-4 sm:px-6`, and set `overflow-x: clip` on `html, body` in `src/index.css`. | `docs/screenshots/before-01-landing-360w.png` vs `docs/screenshots/after-01-landing-360w.png` (`scrollWidth: 360 === clientWidth: 360`) |
| 3 | **Modals and slide-overs lacked keyboard `Escape` dismissal, background scroll locking, and mobile internal scroll bounds** | Modals (`AuthModal`, `ReportModal`, `CommunitiesView` create/endorse modals, `ProjectsView` post/suggestions/request modals, `NotificationsSlideOver`) only closed via backdrop click or `X` button and did not lock `document.body` scroll. | Created shared hook `src/lib/useModalBehavior.ts` and wired it into all 8 modals/slide-overs; added `role="dialog" aria-modal="true"` and `max-h-[90vh] overflow-y-auto` so tall forms scroll smoothly on `360px`/`390px` screens. | `src/lib/useModalBehavior.ts`, `docs/screenshots/02-auth-signin-390w.png`, `docs/screenshots/10-project-suggestions-390w.png` |
| 4 | **Unlabeled icon-only buttons & small tap targets** | Modal close (`X`) buttons across `AuthModal`, `CommunitiesView`, `ProjectsView`, `NotificationsSlideOver`, and `ReportModal` had no `aria-label` and used `h-8 w-8` (`32px`) or `h-9 w-9` (`36px`); proficiency level buttons in `ProfileSkillsView` were `h-7 w-7` (`28px`). | Added explicit `aria-label` attributes to all icon buttons, upgraded modal close and header action buttons to `h-10 w-10` (`40px`), and enlarged skill proficiency `1–5` buttons to `h-9 w-9` (`36px`) with `aria-label="Set <Skill> proficiency to level <N>"`. | Automated DOM audit: `Unlabeled buttons: 0` across all 84 screen × width captures |
| 5 | **Keyboard focus visibility** | Interactive elements relied on browser default outlines, which were inconsistent against the `#f8f6f0` cream and `#d8ef73` lime surfaces. | Added a crisp global `:focus-visible` rule (`2px solid #262621` with `2px` offset) on `button, a, input, select, textarea` in `src/index.css`. | `src/index.css` |
| 6 | **Long chat messages / URLs inside community chat** | Long unbroken strings or URLs in chat messages and threaded replies could stretch flex containers. | Added `min-w-0 break-words` to chat message bubbles and threaded reply containers in `src/components/CommunitiesView.tsx`. | `src/components/CommunitiesView.tsx` |
| 7 | **Unmatched URL paths had no 404 screen** | Navigating to an unknown path (e.g. `/unknown-page`) rendered the normal app without alerting the user that the URL did not exist. | Added a dedicated 404 Not Found view in `src/App.tsx` styled with the existing cream/ink/coral neo-brutalist card tokens and a `"Back to SkillHive"` button. | `src/App.tsx` |

---

## 3. Part B — Full End-to-End Walkthrough & Security Audit

### 3.1 Core User & Judge Flows Verified
Every step below was executed against the running Express + WebSocket + PostgreSQL backend:

1. **1-Click `[DEMO]` Switcher & Demo Banner**:
   - Clicking `Alex Rivera (Cybersecurity — NetDef)` in the Sign In modal logs in via `POST /api/auth/login` and renders the persistent lime/ink `[DEMO]` banner at the top of the workspace (`Viewing Seeded [DEMO] Account: Alex Rivera [DEMO]`).
2. **Signup → Choose Field & Skills → Compute Matches**:
   - Creating a new account (`POST /api/auth/signup`), updating profile & sub-skill proficiencies (`PUT /api/profile/skills`), and loading `GET /api/matches` returns ranked complementary peers with `% Match`, `"Why you click"` explanation, `"Can mentor you in"` (lime pills), and `"You can help them with"` (blue pills).
3. **Micro-Community Join, Capacity Enforcement, Live Chat, Resources & Endorsements**:
   - Joining a community (`POST /api/communities/:id/join`) enforces `max_members` (`409` when full).
   - Sending messages (`POST /api/communities/:id/messages`) and threaded replies broadcasts over WebSocket (`/ws`) and SSE (`/api/communities/:id/stream`) with automatic 5-second polling fallback.
   - Sharing resources (`POST /api/communities/:id/resources` — link, markdown note, or base64 file upload) and toggling upvotes (`POST /api/communities/:id/resources/:resourceId/upvote`) updates resource counts atomically.
   - Recording a `"Taught Me"` endorsement (`POST /api/endorsements`) increments the recipient's `trust_score` and creates an in-app notification.
4. **Co-Founder Projects, AI Teammate Suggestions & Collaboration Requests**:
   - Posting a project (`POST /api/projects`), viewing `GET /api/projects/:id/suggested-teammates`, sending a collaboration request (`POST /api/projects/:id/requests`), and accepting/declining as the project owner (`PATCH /api/collaboration-requests/:id`) works end to end and blocks non-owners with `403`.
5. **Auth Edge Cases (Wrong Password, Refresh Cookie Rotation, Logout, Unauthenticated Access)**:
   - Wrong password returns `401 Invalid email or password`.
   - `POST /api/auth/refresh` rotates the `httpOnly` refresh token (`skillhive_refresh`) and issues a new access token.
   - `POST /api/auth/logout` revokes the refresh token in PostgreSQL and clears the cookie.

### 3.2 Pre-Deployment Security Fixes Applied

1. **Removed Admin Privileges from All `[DEMO]` Accounts (`server/db/seed.ts`, `server/middleware/auth.ts`)**:
   - *Finding*: `Maya Chen [DEMO]` (`maya@demo.skillhive.dev`) was previously seeded with `role: 'admin'`. Because `DemoPassword123!` is public knowledge and listed in the UI, anyone on a public server with `AUTO_SEED=true` could log in as Maya and access `GET /api/admin/reports` or suspend real users (`PATCH /api/admin/reports/:id`).
   - *Fix*:
     - Changed `user-maya` to `role: 'member'` in `server/db/seed.ts`.
     - Added an automatic SQL enforcement query inside `seedDatabase()`: `UPDATE users SET role = 'member' WHERE is_demo = TRUE AND role != 'member'`.
     - Added an explicit guard inside `requireAdminOrMod` (`server/middleware/auth.ts`) that rejects any account with `isDemo === true` (`403 Demo accounts cannot access moderation endpoints`).
     - Added regression test in `tests/api.test.ts` verifying that every `[DEMO]` account in the database has `role = 'member'` and receives `403` on `/api/admin/reports`.
2. **Blocked Default / Weak JWT Secrets in Production (`server/config.ts`)**:
   - *Finding*: `loadConfig()` previously fell back to `dev-insecure-access-secret-change-in-production` even when `NODE_ENV=production`.
   - *Fix*: `loadConfig()` now throws a fatal startup error when `NODE_ENV=production` (outside `VITEST`) if `JWT_ACCESS_SECRET` or `JWT_REFRESH_SECRET` is unset, matches the default dev placeholder, or is shorter than 16 characters. Verified by unit test in `tests/matching.test.ts`.
3. **Fixed Same-Origin CORS Rejections Behind Reverse Proxy / IP Access (`server/app.ts`)**:
   - *Finding*: Vite adds `crossorigin` to `<script type="module" crossorigin>` and `<link rel="stylesheet" crossorigin>` in `dist/index.html`, causing browsers to send an `Origin` header on same-origin module/CSS loads and `POST` requests. When a user visited via `127.0.0.1`, a Vultr public IP (`http://203.0.113.10`), or a domain not yet added to `CORS_ORIGINS`, Express `cors()` threw a 500 error.
   - *Fix*: Replaced the static `cors()` callback in `server/app.ts` with a request-aware CORS delegate that always allows requests whose `Origin` matches `http://${req.get('host')}` or `https://${req.get('host')}`, while checking external cross-origin requests against `CORS_ORIGINS`.
4. **Hardened Docker Compose, Caddyfile & Setup Script for 2 GB RAM Vultr Instances**:
   - `docker-compose.yml`: Added container `mem_limit`s (`256m` for Postgres, `512m` for the Node app, `128m` for Caddy), bound port `3001` to `127.0.0.1:3001:3001` so external traffic always flows through Caddy, and added an HTTP `/health` healthcheck on the `app` service.
   - `deploy/Caddyfile`: Changed site address to `{$DOMAIN::80}` so setting `DOMAIN=:80` works out of the box for IP-only HTTP deployments (no domain required), while setting `DOMAIN=skillhive.yourdomain.com` automatically provisions Let's Encrypt HTTPS.
   - `deploy/vultr-setup.sh`: Automatically provisions a `2G` `/swapfile` on Ubuntu if no swap exists (preventing OOM kills during `docker compose up -d --build` on a 2 GB RAM cloud server) and validates that `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` have been changed from their dev defaults.

---

## 4. What Could Not Be Verified Locally

In keeping with strict engineering honesty:
- **Docker Compose & `psql` CLI execution**: Neither `docker` nor `psql` is installed on this Windows machine. While `Dockerfile`, `docker-compose.yml`, `deploy/Caddyfile`, and `deploy/vultr-setup.sh` were carefully audited and syntax-checked, `docker compose up -d --build` was not executed locally.
- **Live Cloud Provisioning on Vultr**: `deploy/VULTR_DEPLOYMENT.md` and `deploy/DEPLOYMENT_CHECKLIST.md` were written from verified current Vultr documentation (Vultr Cloud Compute, Vultr Firewall Groups, Vultr Serverless Inference `https://api.vultrinference.com/v1`, Vultr Object Storage, and Vultr Managed PostgreSQL), but have not yet been run on a live remote Vultr server.
