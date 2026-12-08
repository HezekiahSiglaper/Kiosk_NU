# NU Display Admin & Kiosk Content Portal

A web portal and operations center for **Northwest University** campus digital signage across all 10 campus kiosks. Staff members can sign in to publish posters, build layout-protected slides with QR codes, and schedule Go-Live / Take-Down dates at `/portal`, while IT administrators can monitor screens and queue remote commands at `/admin/displays`.

---

## Stack

- **Vite 5** + **React 18** + **TypeScript** (`strict`)
- **Tailwind CSS 3** with custom Northwest University color tokens
- **Neon Postgres** (backend over HTTPS port `443` via `api/portal.js` & `vite.config.ts` dev middleware, with `localStorage` offline fallback)
- **React Router 6** (`/login`, `/portal`, `/admin/content`, `/admin/displays`)

---

## Key Features

### 1. Staff Login, Sign-Up & Per-Kiosk Ownership (`/login`)
- **Email & Password Sign-In / Sign-Up** ([`src/pages/LoginPage.tsx`](src/pages/LoginPage.tsx)) backed by [`src/context/AuthContext.tsx`](src/context/AuthContext.tsx), [`src/services/auth.ts`](src/services/auth.ts), and server-side salted `scrypt` password hashing in Neon Postgres (`public.kiosk_owners.password_hash` via [`api/portal.js`](api/portal.js)).
- **Self-Service `@northwestu.edu` Registration & Request Approval**: Staff members and campus leaders can register via the **Sign Up (`@northwestu.edu`)** tab on `/login` and optionally request ownership of any unassigned kiosk (with building, orientation, and location notes shown). Already-owned screens are locked to enforce **exclusive 1-owner-per-kiosk** access, and requested screens remain in pending approval until a **Super Admin** approves them inside **Manage Kiosk Owners**. Meanwhile, new sign-ups can immediately submit slides for kiosk owner approval.
- **2-tier role model**:
  - `super_admin` — Full control across all 10 campus kiosks and access to reassign kiosk ownership.
  - `kiosk_owner` — Direct publishing rights to their assigned kiosks; slides targeting another department's kiosk automatically enter the `pending_review` approval queue.
- **Kiosk Owners Directory & Assignment Modal** ([`src/components/KioskOwnersModal.tsx`](src/components/KioskOwnersModal.tsx)) for viewing owners and **Staff Contributors** without assigned screens; Super Admins can also **approve or decline pending kiosk ownership requests**, **create new staff accounts**, and **assign or unassign** kiosk ownership across all 10 displays.
- **Showcase Mode (Temporary No-Sign-In Demo Option)**: Includes a **Continue Without Signing In (Showcase Mode)** entry button on `/login` so presenters can open the full `/portal` and `/admin/displays` views without entering credentials, with an **Exit Showcase / Sign In** button in the header to return to `/login`.

### 2. Kiosk Content Portal (`/portal`)
- **4 Layout-Protected Campus Templates** ([`src/pages/ContentPortalPage.tsx`](src/pages/ContentPortalPage.tsx)):
  - *Chapel & Ministry Gathering* (`midnight`)
  - *Student Club / Campus Event* (`sky`)
  - *Eagle Athletics Game Day* (`navy-gold`)
  - *Faculty / Department Notice* (`evergreen`)
- **Brand & Layout Guardrails** ([`src/components/KioskSlidePreview.tsx`](src/components/KioskSlidePreview.tsx)): Locked header/footer chrome, locked Northwest University color themes, enforced character caps (`maxLength` on titles, subtitles, body copy, and event fields), and scannable single-path SVG QR codes (powered by `qrcode`) generated from the call-to-action URL.
- **Built-In Image Upload Checks & Optimization** (`validateAndUploadMedia` in [`src/services/content.ts`](src/services/content.ts)):
  - Verifies supported formats (`PNG`, `JPG`, `WebP`, `GIF`, `SVG`) and enforces a **10 MB** max file size.
  - Inspects pixel dimensions and checks alignment against the **`9:16` vertical kiosk aspect ratio** (`1080×1920` recommended), then automatically resizes (`1080×1920` max) and compresses raster uploads to WebP/JPEG for fast Neon Postgres storage.
- **Paste Link / URL Import**: Third creation tab (`Paste Link`) supporting Canva share links, Google Slides URLs, and direct external image/web URLs.
- **Publishing Schedule & Moderation**:
  - **Go-Live Date (`start_date`)** and **Take-Down Date (`end_date`)** controls plus per-slide rotation duration (`10s`, `15s`, `20s`, `30s`).
  - Automatic schedule state evaluation (`active`, `scheduled`, `expired`) and approval actions for `pending_review` slides.
  - **Split Publishing** (`Publish to My Kiosk(s) & Request Others`): When targeting both owned and unowned displays at once, publishes owned targets immediately and submits unowned targets to `pending_review`.
  - **Queue Filtering, Quick Actions & Auto-Reload**: Filter slides by `★ Only My Kiosks`, target building screen, or approval status; manage slides with **Approve**, **Take Down**, **Schedule / Edit**, and **Delete**; and automatically dispatch a `reload` command to targeted displays whenever a slide is published.
- **Live Kiosk Playlist Simulator** ([`src/components/KioskPlaylistModal.tsx`](src/components/KioskPlaylistModal.tsx)): Interactive full-rotation preview filtered by any campus kiosk or all screens, strictly showing currently `active` published slides (excluding future-scheduled and expired slides).

### 3. Campus Displays Operations Center (`/admin/displays`)
- Real-time monitoring cards ([`src/pages/DisplaysPage.tsx`](src/pages/DisplaysPage.tsx), [`src/components/DisplayCard.tsx`](src/components/DisplayCard.tsx)) showing display status (`online`, `offline`, `checking`), physical screen snapshots ([`src/components/ScreenshotPanel.tsx`](src/components/ScreenshotPanel.tsx)), security status alerts ([`src/components/SecurityEventsPanel.tsx`](src/components/SecurityEventsPanel.tsx)), recent events, and command history.
- Remote display command buttons (`reload`, `go_home`, `blackout`, `clear_blackout`, `emergency_message`, `clear_emergency`, `power_off`, `power_on`).

---

## Run Locally

```bash
npm install
npm run dev          # http://localhost:5173 (redirects / -> /portal or /login)
npm run build        # runs tsc -b && vite build -> dist/
```

If Neon (`DATABASE_URL`) is not configured in `.env`, the Content Portal persists slides and demo staff rosters in `localStorage` and the Displays view runs in **Local mode** (client-side HEAD probe fallback).

---

## Configure Neon Postgres

This project connects to Neon over **HTTPS (`https://<host>/sql`, port `443`)** with zero extra database driver packages, so it works on campus networks where PostgreSQL port `5432` is blocked.

1. Create a Neon project and copy your pooled connection string.
2. Create a `.env` file in the project root (already ignored by `.gitignore`):
   ```env
   DATABASE_URL=postgresql://USER:PASSWORD@YOUR-NEON-HOST/neondb?sslmode=require
   ```
3. In the **Neon SQL Editor**, run the two setup scripts in order:
   - `1-schema.sql` — creates all 5 tables (`displays`, `display_commands`, `display_events`, `kiosk_content`, `kiosk_owners`), indexes, and `touch_updated_at()` trigger.
   - `2-sample-data.sql` — seeds all 10 Northwest University campus kiosks (unassigned), sample commands, events, and the default Super Admin account.
4. Start or restart the dev server (`npm run dev`). Vite loads `DATABASE_URL` in `vite.config.ts`, exposes `import.meta.env.VITE_NEON_CONFIGURED`, and mounts `/api/portal` and `/api/command` using `api/portal.js`.

---

## Default Super Admin Account

Defined in `src/types/auth.ts` (`DEFAULT_KIOSK_OWNERS`) and seeded in `2-sample-data.sql` (all 10 campus kiosks start unassigned so real `@northwestu.edu` staff can sign up and request exclusive kiosk ownership):

| Name | Email | Role | Access | Default Password |
|------|-------|------|--------|------------------|
| Campus IT Admin | `admin@northwestu.edu` | `super_admin` | All 10 Campus Kiosks + Request Approvals | `EagleAdmin2026!` |

---

## Architecture

```
1-schema.sql                 — Neon Postgres schema (5 tables + indexes + trigger)
2-sample-data.sql            — Neon seed data (10 unassigned NU campus kiosks, commands, events, Super Admin)
vite.config.ts               — Vite 5 config + /api/portal & /api/command dev middleware
api/
  portal.js                  — Serverless & dev handler (`handlePortalAction` via Neon HTTPS SQL API)
  portal.d.ts                — TypeScript declaration for api/portal.js
  command.js                 — Vercel command route forwarding to Neon (`handlePortalAction`)
src/
  App.tsx                    — Routes (/login, /portal, /admin/content, /admin/displays)
  context/
    AuthContext.tsx          — AuthProvider, session state, per-kiosk ownership checks
  pages/
    LoginPage.tsx            — Staff sign-in, @northwestu.edu sign-up & showcase mode entry
    ContentPortalPage.tsx    — Kiosk Content Portal (templates, uploader, schedule, moderation)
    DisplaysPage.tsx         — Campus Screens operations dashboard
  components/
    Shell.tsx                — Header nav, active user/showcase pill, sign-out / exit showcase
    KioskSlidePreview.tsx    — Protected 9:16 slide preview + scannable single-path SVG QR code (`qrcode`)
    KioskPlaylistModal.tsx   — Multi-kiosk live playlist rotation simulator (active slides only)
    KioskOwnersModal.tsx     — Kiosk owners directory, pending request approvals & ownership assignment
    DisplayCard.tsx          — Display card, health metadata, remote commands
    ScreenshotPanel.tsx      — Live display snapshot viewer
    PowerManagement.tsx      — Screen power controls
    SecurityAlert.tsx        — Critical security alert banner
    SecurityBadge.tsx        — Security status badge
    SecurityEventsPanel.tsx  — Security audit event list
    CommandStatus.tsx        — Queued/executed command feedback
    DevControls.tsx          — Dev testing controls
    StatusBadge.tsx          — Online/offline/checking pill
    Button.tsx               — Shared button variants
    NuMark.tsx               — Northwest University crest/monogram
    icons.tsx                — Inline SVG icon set
  services/
    neon.ts                  — `isNeonConfigured()`, `callPortalApi()` & `callPortalApiWithError()` for `/api/portal`
    content.ts               — Content CRUD, `validateAndUploadMedia()`, `getScheduleState()`
    auth.ts                  — Owner roster CRUD, sign-in/sign-up, ownership requests & session storage
    displays.ts              — `fetchDisplays()`, `writeHeartbeat()`
    commands.ts              — `fetchRecentCommands()`, `sendCommand()`
    events.ts                — `fetchRecentEvents()`, `logEvent()`
    alerts.ts                — Security event/alert queries
    heartbeat.ts             — Display heartbeat helpers
  hooks/
    useKioskContent.ts       — Content slides state & Neon/local sync
    useDisplayStatus.ts      — Display polling (Neon & local probe fallback)
    useDisplayCommands.ts    — Command history polling
    useDisplayEvents.ts      — Event log polling
    useDisplayHeartbeat.ts   — Display heartbeat hook
    useDisplayHeartbeatSimulator.ts — Local heartbeat simulator
    useSecurityEvents.ts     — Security events polling hook
  types/
    auth.ts                  — `UserRole`, `KioskOwnerProfile`, `DEFAULT_KIOSK_OWNERS`, `SHOWCASE_USER_PROFILE`
    content.ts               — `KioskContentItem`, `DEFAULT_CAMPUS_DISPLAYS`, `INITIAL_SEED_CONTENT`
    display.ts               — `Display`, `EMPTY_ROSTER`
    command.ts               — `DisplayCommand`, `CommandType`
    event.ts                 — `DisplayEvent`, `EventType`
```

---

## Deploy to Vercel

1. Connect the repository to Vercel and add your environment variable:
   ```bash
   vercel env add DATABASE_URL
   ```
2. `vercel.json`, `serve.json`, and [`api/portal.js`](api/portal.js) are already configured so both React Router SPA routes and `POST /api/portal` serverless functions work in production.

---

## Phase 3 Plan

See `PHASE_3.md` for kiosk display client specifications.
