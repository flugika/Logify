<div align="center">

# Logify

**Make room for words.**
A place to write, read, feel, and connect.

[![CI](https://github.com/flugika/Logify/actions/workflows/ci.yml/badge.svg)](https://github.com/flugika/Logify/actions/workflows/ci.yml)
![Next.js](https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs)
![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20RLS-3ecf8e?logo=supabase&logoColor=white)
![Stripe](https://img.shields.io/badge/Stripe-Billing-635bff?logo=stripe&logoColor=white)
![Status](https://img.shields.io/badge/status-MVP%20%C2%B7%20pre--launch-orange)

</div>

Logify is a bilingual (TH/EN) writing platform for people who want to spend their time writing, not chasing reach. Each piece can carry its own **soundtrack** (with a chosen hook range), a **mood**, a **cover**, and a link to a **book** the author has published. Readers discover work by *feeling*, and every article can be shared as a link, a quote card, or a profile card.

> **Status:** MVP, in pre-launch hardening. Solo, full-stack project: product, UX, frontend, database, security, billing, and CI/CD.
> **Last reviewed:** 2026-12-02

---

## Contents

[At a glance](#at-a-glance) · [Why Logify](#why-logify) · [Features](#features) · [Tech stack](#tech-stack) · [Architecture](#architecture) · [Engineering highlights](#engineering-highlights) · [Security](#security) · [Quality](#quality) · [Getting started](#getting-started) · [Configuration](#configuration) · [Deployment](#deployment) · [Feature status](#feature-status-and-kill-switches) · [Roadmap](#roadmap) · [Documentation](#documentation) · [Project structure](#project-structure)

## At a glance

| | |
|---|---|
| **Languages** | Thai and English, routed as `/th` and `/en`; article content keeps the author's language |
| **Data layer** | 74 versioned SQL migrations, 52 tables, 157 functions, RLS on every table |
| **Tests** | ~146 test files: unit, component, and DB integration against a real local Supabase |
| **Security audit** | Automated static, dependency, and live-DB audit; latest report has no critical, high, medium, or low findings |
| **Delivery** | GitHub Actions CI, then CD with migration dry run, manual approval gate, and Vercel production deploy |
| **Monetization** | Creator Plus subscription (Stripe: card and PromptPay), feature-key driven entitlements, per-feature status switches |

## Why Logify

Most content platforms optimize for engagement. Logify optimizes for the **experience** of writing and reading:

- **Sound and mood are part of the story.** Attach a YouTube track and the exact segment that plays, and tag how the piece feels.
- **Sharing is a first-class feature.** Pick the lines you want to share, like selecting lyrics on Spotify, and export them as a card.
- **Writers can be supported.** Articles link to books the author sells. Author subscriptions and checkout come after launch.

## Features

**Writing**
- TipTap editor stored as JSON and rendered by our own renderer (no raw HTML). Custom blocks: dialogue, chat bubbles, scene break, figure. Marks: theme-safe text color and highlight.
- Drafts, 21:9 cover cropping, writing goal, and automatic language detection.
- Creator Plus writing tools (scheduled publishing, series, collections, workspaces) are not shipped yet. See the [roadmap](#roadmap).

**Music**
- YouTube embeds with `start`/`end` hook ranges; audio is never stored by Logify.
- Anyone can suggest a song; moderators review before it enters the library. Authors can publish with a pending song that appears once approved.
- Embed availability re-checks, a daily vinyl pick, and search that finds articles by song.

**Mood, category, and discovery**
- Two separate axes: *category* (what it is) and *mood* (how it feels).
- Feeds: Trending, Latest, Following, and a personalized For You built from reading behavior (user can opt out and reset).

**Community**
- Like, save, follow; in-app and Web Push notifications; reports with an admin queue; support desk.

**Sharing**
- Open Graph metadata for LINE and Facebook, quote cards, profile cards, size presets, line selection, short links with source tracking.
- Plus: custom backgrounds, multi-range selection, premium layouts, 2x export, saved presets.

**Books**
- Book entities with reference price, buy links restricted to an allow-list of shop domains, up to three books per article.

**Platform**
- Light, dark, and system themes (favicon follows the theme), bilingual UI, legal gates with recorded terms version, staff dashboards and queues.

## Tech stack

| Layer | Choice |
|---|---|
| Framework | Next.js 15 (App Router, server actions), React 19, TypeScript (strict) |
| Styling | Tailwind CSS 3, CSS variable theme tokens, Lenis smooth scroll |
| Editor | TipTap 3 (ProseMirror) |
| Backend | Supabase: Postgres, Auth, Storage, Realtime, `pg_cron`, `pg_net` |
| Payments | Stripe Checkout, Billing portal, webhooks |
| Notifications | Web Push (VAPID), Supabase Realtime |
| Bot protection | Cloudflare Turnstile |
| Images | `react-easy-crop` (client crop), Next.js OG image routes for cards |
| Testing | Vitest 5 (node, jsdom, and db projects), Testing Library |
| CI/CD | GitHub Actions, Vercel CLI |
| Tooling | pnpm 12 workspaces, Node 22, ESLint 9 |

## Architecture

```mermaid
flowchart LR
  B[Browser] --> M[Edge middleware<br/>locale, session refresh, login gate]
  M --> S[Next.js server<br/>pages, actions, route handlers]
  S -->|user JWT, RLS applies| DB[(Supabase Postgres)]
  ST[Stripe] -->|signed webhook| S
  S -->|service role, narrow wrappers| DB
  PGC[pg_cron] --> DB
  PGC -->|pg_net, Bearer secret| S
  S --> WP[Web Push]
```

The database is the authority: the app checks rights to give good UX, and Postgres enforces them again. Read [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the data model, security model, entitlements, billing, notifications, trending, and background jobs.

## Engineering highlights

- **Entitlements, not plan names.** Code asks "does this user have feature `x`?"; the database resolves plans, subscriptions, grace periods, and per-user overrides in one place and fails closed.
- **One access registry** shared by middleware and page guards; middleware checks only that a session exists (no database hit), and roles and features are enforced in layouts, actions, and RLS.
- **Registries with tests that bite.** Notification types, feature icons, and copy are typed registries. Tests parse the SQL migration and assert the database emits exactly the registered types.
- **Trending in Postgres.** A 7-day weighted score with 48-hour half-life decay, a cold-start bonus, and a dead band that stops rankings from flickering.
- **Idempotent billing.** The webhook re-fetches the subscription from Stripe on every event, so duplicate or out-of-order events converge to the same state.
- **Signed share cards.** Crawlers cannot log in, so Plus card options are authorized by an HMAC on the URL, verified in constant time.
- **Theme-safe rich text.** Writers choose among six color tokens, never hex, so contrast holds in light and dark.
- **One status table for every switch.** Each feature, Plus or not, is `live`, `coming_soon`, or `off`. The database enforces it in the entitlement resolver and in guard triggers, so turning something off also stops direct API calls, not just the button. See [Feature status](#feature-status-and-kill-switches).

## Security

- RLS on every table; default privileges revoked so new objects are not exposed; client-callable functions are snapshot-tested.
- `SECURITY DEFINER` functions pin `search_path` and never trust a caller-supplied user id; anonymous actions go through service-role wrappers.
- Rate limits enforced in the database, upload validation, Turnstile on auth forms, allow-listed push endpoints, prototype-pollution guard on article JSON.
- Security headers in place (HSTS, frame denial, referrer and permissions policies). CSP is deployed in report-only mode and is on the roadmap to enforce.
- `pnpm security:all` runs the audit locally and writes `docs/security-report.md`.

Details and trade-offs are in [`docs/architecture.md`](docs/architecture.md#4-security-model) and [known limitations](docs/architecture.md#14-known-limitations-and-trade-offs). Please report vulnerabilities privately (see [CONTRIBUTING](CONTRIBUTING.md#security)).

## Quality

- **Test projects:** node and dom (fast, no database) and db (real local Supabase, serial, ...).
- **Not yet covered:** browser-level end-to-end tests (Playwright). Critical flows are currently verified at the logic, component, and database layers, plus manual checks. E2E for sign-up, publish, share, and checkout is planned.
- **Coverage gates** on logic (80% lines, functions, statements; 75% branches) for `src/lib`, feature `lib` folders, API routes, and middleware.
- **CI** runs typecheck, lint, tests, a production build with dummy env, DB tests with a live security audit, and a static security audit; a weekly scheduled run catches new dependency advisories. One `ci-ok` job is the single required check.
- Test plans and findings are versioned in `docs/`.

## Getting started

Requirements: Node 22, pnpm 12, Docker, and the [Supabase CLI](https://supabase.com/docs/guides/cli).

```bash
git clone https://github.com/flugika/Logify.git
cd Logify
pnpm install

supabase start                                   # local Postgres + Auth; applies migrations
cp apps/web/.env.example apps/web/.env.local     # fill in values from `supabase status`
pnpm --filter ./apps/web dev                     # http://localhost:3000 -> /th or /en
```

Common commands, run from `apps/web`:

| Command | Purpose |
|---|---|
| `pnpm dev` / `build` / `start` | Run, build, serve |
| `pnpm typecheck` / `pnpm lint` | Static checks |
| `pnpm test` / `test:watch` | Unit and component tests |
| `pnpm test:db` / `test:all` | DB tests against local Supabase (port 54322) / everything |
| `pnpm security` / `security:db` / `security:all` | Security audit levels |
| `pnpm embeds` / `embeds:all` | Re-check YouTube embeddability |
| `pnpm vapid` | Generate Web Push keys |

From the repository root, `pnpm tree` refreshes the project tree at the bottom of this README.

Stripe test-mode walkthrough: [`docs/stripe-test-guide.md`](docs/stripe-test-guide.md). Create the four test prices with `node apps/web/scripts/stripe-setup.mjs`.

## Configuration

Copy [`apps/web/.env.example`](apps/web/.env.example); every variable is documented there.

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase client |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only privileged client |
| `NEXT_PUBLIC_SITE_URL` | Absolute URLs for OG, share links, Stripe return |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Captcha |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Billing |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web Push |
| `CRON_SECRET` | Bearer secret for `/api/cron/*` |
| `YOUTUBE_API_KEY` | Track metadata and embed checks |
| `SHARE_SIGN_SECRET`, `SHARE_STATS_SALT`, `SUPPORT_HASH_SALT` | Card signing and privacy-preserving hashes |

Storage URLs are environment-specific and live in the `app_config` table (`storage_public_base`); set it per environment after migrating.

## Deployment

| Stage | What happens |
|---|---|
| Pull request | CI: typecheck, lint, tests, build, DB tests, security audit |
| Merge to `main` | CI runs again; on success, CD starts |
| CD: plan | `supabase db push --dry-run` reports pending migrations |
| CD: migrate | Only if migrations are pending; requires approval on the `production-db` environment |
| CD: deploy | `vercel build` and `vercel deploy --prebuilt --prod` |

Scheduled work: Vercel cron purges expired deleted articles daily; `pg_cron` handles trending, reading profiles, notification cleanup, and the per-minute push dispatcher. See [background jobs](docs/architecture.md#12-background-jobs).

## Feature status and kill switches

One table, `feature_status`, controls every switch. A missing row means `live`.

| Status | Meaning |
|---|---|
| `live` | Normal |
| `coming_soon` | Not shipped. Nobody can use it, paying members included. Shown as "Coming soon". |
| `off` | Paused. Same blocking, shown as "Temporarily unavailable". Optional `until` resumes it automatically. |

**Keys.** Plus keys (`share.hd`, `analytics.access`, ...) and site keys: `auth.signup`, `article.write`, `article.publish`, `engage.like`, `engage.save`, `engage.follow`, `report.submit`, `music.suggest`, `share.link`.

**How to flip a switch**
- Admins: `/{locale}/admin/features`. Each change is written to `moderation_log`.
- Fallback: `supabase/snippets/feature_status.sql` in the SQL editor.
- Stop selling Plus (existing members unaffected): `plans.is_active = false` (`supabase/snippets/plus_toggle.sql`).

**How it is enforced**
- Plus keys: `_entitlement()` returns nothing unless `feature_state(key) = 'live'`, so RLS, triggers, `has_feature`, and `my_entitlements()` all follow.
- Site keys: `BEFORE INSERT` guard triggers (`trg_feature_guard`) on `auth.users`, `articles`, `likes`, `saves`, `follows`, `reports`, `music_suggestions`, and `share_links` raise `feature_disabled:<key>`. Un-liking and un-following stay allowed. Admins bypass the guard except for sign-up.
- Pages: bind a route to a key in `lib/auth/access.ts` (`switch`) and call `gatePage`.
- Failure mode: if `feature_status` cannot be read the site stays open (`live`); Plus entitlements still fail closed.
- Tests: a registry test asserts every site key has a guard in a migration.

Add a switch: add the key to `SITE_SWITCHES` and `SWITCH_NAMES`, add a guard trigger in a migration, add it to the admin list (automatic).

## Roadmap

✅ done · 🚧 in progress · 🔜 next · 💡 proposed

**P0, before public launch**
- ✅ Reports and moderation, books, RLS and security review, critical-flow tests, CI/CD, backups tested, legal policies, notifications, support desk, For You, song search
- ✅ Feature status switches (`feature_status`, `/admin/features`, DB guards, "coming soon")
- 🚧 Production Stripe go-live (business verification, live restricted key, rerun price setup)
- 🔜 Error monitoring and a documented rollback procedure
- 🔜 Promote CSP from report-only to enforced

**P1, launch window**
- ✅ Per-article statistics, read progress, book cards, trending review
- 🔜 Playwright E2E for critical flows (sign-up and login, write and publish, like and follow, share, Plus checkout)
- 🔜 Verify share links and OG previews on LINE and Facebook
- 🔜 Comments on articles
- 🔜 AI mood suggestion (button-triggered, cached by content hash)
- 🔜 Unified audit trail (`support_events` and `moderation_log` share `(actor, action, target, at)`, exposed as `admin_audit`)
- 🔜 Article review workflow

**Creator Plus** (each ships as a new feature key; unfinished ones stay `coming_soon`)
- ✅ Advanced share tools: custom backgrounds, multi-range selection, premium layouts, 2x export, saved presets
- 🚧 Profile customization (colors, layout, theme)
- 🔜 Premium typography, starting with article fonts
- 🔜 Reading analytics dashboard (per-article stats exist; the author-level dashboard does not)
- 🔜 Series (database guard exists, no UI yet)
- 🔜 Scheduled publishing, collections, workspaces
- 🔜 Stats digest notification (key and skeleton only)
- 💡 Deeper writer insights, AI-assist quota, version history, more theme-safe colors, pinned article and featured book
- 💡 Priority song review, more hook presets, PDF/EPUB export, more card templates
- 💡 Subscriber-only articles and early access (with MVP 2)

**P2, after launch**
- Author leaderboard, advanced analytics, author subscriptions and paywall, book checkout and payout, notification preferences, pgvector similarity and mood-to-music matching

## Documentation

| Document | Contents |
|---|---|
| [`docs/architecture.md`](docs/architecture.md) | Data model, RLS, entitlements, billing, notifications, trending, jobs, decisions, limitations |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Setup, conventions, migrations, tests, PR checklist |
| [`docs/stripe-test-guide.md`](docs/stripe-test-guide.md) | End-to-end subscription testing |
| [`docs/security-report.md`](docs/security-report.md) | Latest audit output |
| [`docs/test-findings.md`](docs/test-findings.md) | Open and closed test findings |
| `docs/Logify___Test_Plan__*.md` | Test plan versions |

## License

TBD

## Project structure

This tree is generated by `pnpm tree` (`apps/web/scripts/tree.mjs`). It rewrites only the inside of the block below, so do not edit it by hand.

```
Logify
├─ .github
│  └─ workflows
│     ├─ cd.yml
│     └─ ci.yml
├─ apps
│  └─ web
│     ├─ e2e
│     │  ├─ access.e2e.ts
│     │  ├─ share-fit.e2e.ts
│     │  └─ upload-exif.e2e.ts
│     ├─ public
│     │  ├─ favicon
│     │  │  ├─ icon-dark.png
│     │  │  └─ icon-light.png
│     │  ├─ logo-full-on-dark.svg
│     │  ├─ logo-full-on-light.svg
│     │  ├─ logo-mark-on-dark.svg
│     │  └─ ...
│     ├─ scripts
│     │  ├─ check-db.mjs
│     │  ├─ check-embeds.mjs
│     │  ├─ clean-covers.mjs
│     │  ├─ known.mjs
│     │  ├─ security-audit.allow.json
│     │  ├─ security-audit.mjs
│     │  ├─ stripe-setup.mjs
│     │  └─ tree.mjs
│     ├─ src
│     │  ├─ app
│     │  │  ├─ [locale]
│     │  │  │  ├─ (auth)
│     │  │  │  │  ├─ forgot-password
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ login
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ reset-password
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  └─ signup
│     │  │  │  │     └─ page.tsx
│     │  │  │  ├─ (protected)
│     │  │  │  │  ├─ articles
│     │  │  │  │  │  └─ [id]
│     │  │  │  │  │     └─ edit
│     │  │  │  │  │        └─ page.tsx
│     │  │  │  │  ├─ books
│     │  │  │  │  │  ├─ [id]
│     │  │  │  │  │  │  └─ edit
│     │  │  │  │  │  │     └─ page.tsx
│     │  │  │  │  │  ├─ new
│     │  │  │  │  │  │  └─ page.tsx
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ drafts
│     │  │  │  │  │  ├─ [id]
│     │  │  │  │  │  │  └─ page.tsx
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ library
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ me
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ notifications
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ settings
│     │  │  │  │  │  ├─ plan
│     │  │  │  │  │  │  └─ page.tsx
│     │  │  │  │  │  ├─ profile
│     │  │  │  │  │  │  └─ page.tsx
│     │  │  │  │  │  └─ reading
│     │  │  │  │  │     └─ page.tsx
│     │  │  │  │  ├─ write
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  └─ layout.tsx
│     │  │  │  ├─ (public)
│     │  │  │  │  ├─ a
│     │  │  │  │  │  └─ [slug]
│     │  │  │  │  │     └─ page.tsx
│     │  │  │  │  ├─ b
│     │  │  │  │  │  └─ [id]
│     │  │  │  │  │     └─ page.tsx
│     │  │  │  │  ├─ music
│     │  │  │  │  │  ├─ suggest
│     │  │  │  │  │  │  └─ page.tsx
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ plus
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ privacy
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ support
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ terms
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ u
│     │  │  │  │  │  └─ [username]
│     │  │  │  │  │     ├─ opengraph-image.tsx
│     │  │  │  │  │     └─ page.tsx
│     │  │  │  │  └─ page.tsx
│     │  │  │  ├─ [...rest]
│     │  │  │  │  └─ page.tsx
│     │  │  │  ├─ admin
│     │  │  │  │  ├─ features
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ music
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ reports
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  ├─ support
│     │  │  │  │  │  └─ page.tsx
│     │  │  │  │  └─ layout.tsx
│     │  │  │  ├─ loading
│     │  │  │  │  └─ page.tsx
│     │  │  │  ├─ error.tsx
│     │  │  │  ├─ layout.tsx
│     │  │  │  ├─ loading.tsx
│     │  │  │  └─ not-found.tsx
│     │  │  ├─ api
│     │  │  │  ├─ article-card
│     │  │  │  │  └─ [slug]
│     │  │  │  │     ├─ route.test.ts
│     │  │  │  │     └─ route.ts
│     │  │  │  ├─ article-view
│     │  │  │  │  ├─ route.test.ts
│     │  │  │  │  └─ route.ts
│     │  │  │  ├─ cron
│     │  │  │  │  ├─ dispatch-push
│     │  │  │  │  │  ├─ route.test.ts
│     │  │  │  │  │  └─ route.ts
│     │  │  │  │  └─ purge-articles
│     │  │  │  │     ├─ route.test.ts
│     │  │  │  │     └─ route.ts
│     │  │  │  ├─ errors
│     │  │  │  │  ├─ route.test.ts
│     │  │  │  │  └─ route.ts
│     │  │  │  ├─ profile-card
│     │  │  │  │  └─ [username]
│     │  │  │  │     ├─ route.test.ts
│     │  │  │  │     └─ route.ts
│     │  │  │  └─ stripe
│     │  │  │     └─ webhook
│     │  │  │        ├─ route.gaps.test.ts
│     │  │  │        ├─ route.test.ts
│     │  │  │        └─ route.ts
│     │  │  ├─ auth
│     │  │  │  └─ callback
│     │  │  │     ├─ route.test.ts
│     │  │  │     └─ route.ts
│     │  │  ├─ favicon.ico
│     │  │  │  ├─ route.test.ts
│     │  │  │  └─ route.ts
│     │  │  └─ globals.css
│     │  ├─ components
│     │  │  ├─ layout
│     │  │  │  ├─ BackToTop.tsx
│     │  │  │  ├─ Footer.tsx
│     │  │  │  ├─ FooterWave.tsx
│     │  │  │  ├─ GuestMenu.tsx
│     │  │  │  ├─ LangSegment.tsx
│     │  │  │  ├─ LangSwitch.tsx
│     │  │  │  ├─ LoadingOverlay.tsx
│     │  │  │  ├─ NavGroup.tsx
│     │  │  │  ├─ NavLinks.tsx
│     │  │  │  ├─ SmoothScroll.tsx
│     │  │  │  ├─ Spotlight.tsx
│     │  │  │  ├─ TopBar.tsx
│     │  │  │  └─ TopBarShell.tsx
│     │  │  ├─ preferences
│     │  │  │  ├─ AutoplayToggle.tsx
│     │  │  │  ├─ ThemeFavicon.test.tsx
│     │  │  │  ├─ ThemeFavicon.tsx
│     │  │  │  ├─ ThemeSegment.tsx
│     │  │  │  ├─ ThemeToggle.test.tsx
│     │  │  │  ├─ ThemeToggle.tsx
│     │  │  │  ├─ use-volume.test.tsx
│     │  │  │  ├─ use-volume.ts
│     │  │  │  └─ VolumeControl.tsx
│     │  │  └─ ui
│     │  │     ├─ search
│     │  │     │  ├─ SearchBox.tsx
│     │  │     │  ├─ SearchResults.tsx
│     │  │     │  ├─ use-url-query.test.tsx
│     │  │     │  └─ use-url-query.ts
│     │  │     ├─ Chip.tsx
│     │  │     ├─ Icon.tsx
│     │  │     ├─ Logo.tsx
│     │  │     ├─ Modal.tsx
│     │  │     ├─ PageScrollbar.tsx
│     │  │     ├─ SaveBar.tsx
│     │  │     ├─ Select.tsx
│     │  │     ├─ Spinner.tsx
│     │  │     ├─ SubmitProgress.tsx
│     │  │     ├─ Toast.tsx
│     │  │     ├─ Tooltip.tsx
│     │  │     └─ UnsavedChangesGuard.tsx
│     │  ├─ features
│     │  │  ├─ articles
│     │  │  │  ├─ components
│     │  │  │  │  ├─ AmbientFeed.tsx
│     │  │  │  │  ├─ article-card.tsx
│     │  │  │  │  ├─ ArticleActions.tsx
│     │  │  │  │  ├─ ArticleCard.tsx
│     │  │  │  │  ├─ ArticleCoverField.tsx
│     │  │  │  │  ├─ AtmosphereBar.tsx
│     │  │  │  │  ├─ ColorPicker.tsx
│     │  │  │  │  ├─ DraftActions.tsx
│     │  │  │  │  ├─ DraftParts.tsx
│     │  │  │  │  ├─ DraftsStats.tsx
│     │  │  │  │  ├─ Editor.tsx
│     │  │  │  │  ├─ FeedNav.tsx
│     │  │  │  │  ├─ Hero.tsx
│     │  │  │  │  ├─ LangField.tsx
│     │  │  │  │  ├─ LibraryItem.tsx
│     │  │  │  │  ├─ NameCard.tsx
│     │  │  │  │  ├─ NameCardArt.tsx
│     │  │  │  │  ├─ ReportButton.tsx
│     │  │  │  │  ├─ Reveal.tsx
│     │  │  │  │  ├─ ShareBgStudio.tsx
│     │  │  │  │  ├─ ShareCardLoader.tsx
│     │  │  │  │  ├─ SharePlusBadge.tsx
│     │  │  │  │  ├─ SharePresets.tsx
│     │  │  │  │  ├─ ShareSheet.tsx
│     │  │  │  │  ├─ ShareStats.tsx
│     │  │  │  │  ├─ SongSearch.tsx
│     │  │  │  │  ├─ StoryGrid.tsx
│     │  │  │  │  ├─ StoryRenderer.test.tsx
│     │  │  │  │  ├─ StoryRenderer.tsx
│     │  │  │  │  ├─ TiltArticle.tsx
│     │  │  │  │  ├─ ViewTracker.tsx
│     │  │  │  │  ├─ WriteForm.tsx
│     │  │  │  │  └─ WritingGoal.tsx
│     │  │  │  ├─ lib
│     │  │  │  │  ├─ share
│     │  │  │  │  │  ├─ share-actions.test.ts
│     │  │  │  │  │  ├─ share-actions.ts
│     │  │  │  │  │  ├─ share-actor.test.ts
│     │  │  │  │  │  ├─ share-actor.ts
│     │  │  │  │  │  ├─ share-bg.test.ts
│     │  │  │  │  │  ├─ share-bg.ts
│     │  │  │  │  │  ├─ share-entitlement.test.ts
│     │  │  │  │  │  ├─ share-entitlement.ts
│     │  │  │  │  │  ├─ share-fit.test.ts
│     │  │  │  │  │  ├─ share-fit.ts
│     │  │  │  │  │  ├─ share-links.test.ts
│     │  │  │  │  │  ├─ share-links.ts
│     │  │  │  │  │  ├─ share-options.test.ts
│     │  │  │  │  │  ├─ share-options.ts
│     │  │  │  │  │  ├─ share-sign.test.ts
│     │  │  │  │  │  ├─ share-sign.ts
│     │  │  │  │  │  ├─ share-units.test.ts
│     │  │  │  │  │  └─ share-units.ts
│     │  │  │  │  ├─ actions.test.ts
│     │  │  │  │  ├─ actions.ts
│     │  │  │  │  ├─ cover.test.ts
│     │  │  │  │  ├─ cover.ts
│     │  │  │  │  ├─ detect-lang.test.ts
│     │  │  │  │  ├─ detect-lang.ts
│     │  │  │  │  ├─ mood-palette.test.ts
│     │  │  │  │  ├─ mood-palette.ts
│     │  │  │  │  ├─ queries.cache.test.ts
│     │  │  │  │  ├─ queries.test.ts
│     │  │  │  │  ├─ queries.ts
│     │  │  │  │  ├─ search.test.ts
│     │  │  │  │  ├─ search.ts
│     │  │  │  │  ├─ trend.test.ts
│     │  │  │  │  ├─ trend.ts
│     │  │  │  │  ├─ view-stats.test.ts
│     │  │  │  │  └─ view-stats.ts
│     │  │  │  └─ types.ts
│     │  │  ├─ auth
│     │  │  │  ├─ components
│     │  │  │  │  ├─ AuthHeading.tsx
│     │  │  │  │  ├─ AuthShell.tsx
│     │  │  │  │  ├─ Captcha.tsx
│     │  │  │  │  ├─ CheckEmailPanel.tsx
│     │  │  │  │  ├─ Field.tsx
│     │  │  │  │  ├─ ForgotPasswordForm.tsx
│     │  │  │  │  ├─ LoginForm.tsx
│     │  │  │  │  ├─ PasswordField.tsx
│     │  │  │  │  ├─ ResetPasswordForm.tsx
│     │  │  │  │  ├─ SamplePanel.tsx
│     │  │  │  │  ├─ SignupForm.tsx
│     │  │  │  │  └─ UserMenu.tsx
│     │  │  │  └─ lib
│     │  │  │     ├─ auth-href.test.ts
│     │  │  │     ├─ auth-href.ts
│     │  │  │     ├─ auth.test.ts
│     │  │  │     ├─ auth.ts
│     │  │  │     ├─ focus-invalid.test.ts
│     │  │  │     ├─ focus-invalid.ts
│     │  │  │     ├─ password-policy.test.ts
│     │  │  │     ├─ password-policy.ts
│     │  │  │     ├─ reset.test.ts
│     │  │  │     └─ reset.ts
│     │  │  ├─ books
│     │  │  │  ├─ components
│     │  │  │  │  ├─ ArticleBooks.tsx
│     │  │  │  │  ├─ BookCard.tsx
│     │  │  │  │  ├─ BookCover.tsx
│     │  │  │  │  ├─ BookForm.tsx
│     │  │  │  │  ├─ BookMood.tsx
│     │  │  │  │  ├─ BookPicker.tsx
│     │  │  │  │  ├─ BookShelf.tsx
│     │  │  │  │  ├─ BookStage.tsx
│     │  │  │  │  ├─ BookTilt.tsx
│     │  │  │  │  ├─ BuyLinks.tsx
│     │  │  │  │  ├─ SelectedShelf.tsx
│     │  │  │  │  └─ StickyBuy.tsx
│     │  │  │  ├─ lib
│     │  │  │  │  ├─ actions.test.ts
│     │  │  │  │  ├─ actions.ts
│     │  │  │  │  ├─ coverPalette.test.tsx
│     │  │  │  │  ├─ coverPalette.ts
│     │  │  │  │  ├─ queries.test.ts
│     │  │  │  │  ├─ queries.ts
│     │  │  │  │  ├─ shops.test.ts
│     │  │  │  │  └─ shops.ts
│     │  │  │  └─ types.ts
│     │  │  ├─ engagement
│     │  │  │  └─ lib
│     │  │  │     ├─ actions.test.ts
│     │  │  │     ├─ actions.ts
│     │  │  │     ├─ queries.test.ts
│     │  │  │     └─ queries.ts
│     │  │  ├─ errors
│     │  │  │  ├─ components
│     │  │  │  │  ├─ ClientErrorReporter.tsx
│     │  │  │  │  ├─ ErrorDetail.tsx
│     │  │  │  │  ├─ ErrorsAdmin.test.tsx
│     │  │  │  │  ├─ ErrorsAdmin.tsx
│     │  │  │  │  └─ parts.tsx
│     │  │  │  ├─ lib
│     │  │  │  │  ├─ admin-actions.test.ts
│     │  │  │  │  ├─ admin-actions.ts
│     │  │  │  │  ├─ queries.ts
│     │  │  │  │  ├─ report.test.ts
│     │  │  │  │  └─ report.ts
│     │  │  │  ├─ types.test.ts
│     │  │  │  └─ types.ts
│     │  │  ├─ feature-status
│     │  │  │  ├─ components
│     │  │  │  │  ├─ FeaturesAdmin.tsx
│     │  │  │  │  └─ StatusNotice.tsx
│     │  │  │  └─ lib
│     │  │  │     ├─ admin-actions.ts
│     │  │  │     └─ admin-queries.ts
│     │  │  ├─ legal
│     │  │  │  ├─ components
│     │  │  │  │  ├─ LegalBody.tsx
│     │  │  │  │  ├─ LegalDialog.tsx
│     │  │  │  │  ├─ LegalGate.tsx
│     │  │  │  │  ├─ LegalLinks.tsx
│     │  │  │  │  └─ LegalPage.tsx
│     │  │  │  ├─ content.test.ts
│     │  │  │  └─ content.ts
│     │  │  ├─ monitor
│     │  │  │  ├─ components
│     │  │  │  │  ├─ ApiPanel.tsx
│     │  │  │  │  ├─ LogStream.tsx
│     │  │  │  │  ├─ monitor.test.tsx
│     │  │  │  │  ├─ MonitorConsole.tsx
│     │  │  │  │  └─ term.tsx
│     │  │  │  ├─ lib
│     │  │  │  │  ├─ actions.test.ts
│     │  │  │  │  ├─ actions.ts
│     │  │  │  │  ├─ format.test.ts
│     │  │  │  │  └─ format.ts
│     │  │  │  └─ types.ts
│     │  │  ├─ music
│     │  │  │  ├─ components
│     │  │  │  │  ├─ DefaultMark.tsx
│     │  │  │  │  ├─ HookEditor.tsx
│     │  │  │  │  ├─ MusicAdmin.tsx
│     │  │  │  │  ├─ MusicHome.tsx
│     │  │  │  │  ├─ MusicPlayer.tsx
│     │  │  │  │  ├─ PlayerCard.tsx
│     │  │  │  │  ├─ RangeBar.tsx
│     │  │  │  │  ├─ ScratchVinyl.tsx
│     │  │  │  │  ├─ Segmented.tsx
│     │  │  │  │  ├─ SoundtrackPicker.tsx
│     │  │  │  │  ├─ SuggestForm.tsx
│     │  │  │  │  ├─ ThemeVinyl.tsx
│     │  │  │  │  ├─ TrackNameFields.tsx
│     │  │  │  │  └─ Vinyl.tsx
│     │  │  │  ├─ lib
│     │  │  │  │  ├─ admin.test.ts
│     │  │  │  │  ├─ admin.ts
│     │  │  │  │  ├─ daily-vinyl.test.ts
│     │  │  │  │  ├─ daily-vinyl.ts
│     │  │  │  │  ├─ hook-limits.test.ts
│     │  │  │  │  ├─ hook-limits.ts
│     │  │  │  │  ├─ parse-title.test.ts
│     │  │  │  │  ├─ parse-title.ts
│     │  │  │  │  ├─ queries.test.ts
│     │  │  │  │  ├─ queries.ts
│     │  │  │  │  ├─ search.test.ts
│     │  │  │  │  ├─ search.ts
│     │  │  │  │  ├─ suggest.test.ts
│     │  │  │  │  ├─ suggest.ts
│     │  │  │  │  ├─ use-ambient-follow.test.tsx
│     │  │  │  │  ├─ use-ambient-follow.ts
│     │  │  │  │  ├─ use-vinyl-player.test.tsx
│     │  │  │  │  ├─ use-vinyl-player.ts
│     │  │  │  │  ├─ use-youtube-clip.test.tsx
│     │  │  │  │  ├─ use-youtube-clip.ts
│     │  │  │  │  ├─ wave-mask.test.ts
│     │  │  │  │  ├─ wave-mask.ts
│     │  │  │  │  ├─ youtube-meta.test.ts
│     │  │  │  │  ├─ youtube-meta.ts
│     │  │  │  │  ├─ youtube.test.ts
│     │  │  │  │  ├─ youtube.ts
│     │  │  │  │  ├─ yt-api.test.tsx
│     │  │  │  │  └─ yt-api.ts
│     │  │  │  └─ types.ts
│     │  │  ├─ notifications
│     │  │  │  ├─ components
│     │  │  │  │  ├─ NotificationBell.tsx
│     │  │  │  │  ├─ NotificationItem.tsx
│     │  │  │  │  ├─ NotificationList.tsx
│     │  │  │  │  ├─ NotificationsPage.tsx
│     │  │  │  │  ├─ NotifIcon.tsx
│     │  │  │  │  ├─ PushToggle.tsx
│     │  │  │  │  ├─ RefreshButton.tsx
│     │  │  │  │  ├─ StaffQueueBar.tsx
│     │  │  │  │  └─ Tip.tsx
│     │  │  │  ├─ hooks
│     │  │  │  │  ├─ useNotifications.test.tsx
│     │  │  │  │  └─ useNotifications.ts
│     │  │  │  └─ lib
│     │  │  │     ├─ actions.test.ts
│     │  │  │     ├─ actions.ts
│     │  │  │     ├─ notify.test.ts
│     │  │  │     ├─ notify.ts
│     │  │  │     ├─ push-endpoint.test.ts
│     │  │  │     ├─ push-endpoint.ts
│     │  │  │     ├─ push.test.ts
│     │  │  │     ├─ push.ts
│     │  │  │     ├─ queries.test.ts
│     │  │  │     ├─ queries.ts
│     │  │  │     ├─ registry.test.ts
│     │  │  │     └─ registry.ts
│     │  │  ├─ profile
│     │  │  │  ├─ components
│     │  │  │  │  ├─ ActivityGrid.tsx
│     │  │  │  │  ├─ Avatar.tsx
│     │  │  │  │  ├─ CountUp.tsx
│     │  │  │  │  ├─ FollowButton.tsx
│     │  │  │  │  ├─ ImageCropModal.tsx
│     │  │  │  │  ├─ MoodPrint.tsx
│     │  │  │  │  ├─ OwnerViews.tsx
│     │  │  │  │  ├─ ProfileAmbient.tsx
│     │  │  │  │  ├─ ProfileImageEditor.tsx
│     │  │  │  │  ├─ ProfileStats.tsx
│     │  │  │  │  ├─ ShareButton.tsx
│     │  │  │  │  ├─ ThemeSongCard.tsx
│     │  │  │  │  └─ ThemeSongField.tsx
│     │  │  │  ├─ hooks
│     │  │  │  │  ├─ useProfileForm.test.tsx
│     │  │  │  │  └─ useProfileForm.ts
│     │  │  │  ├─ lib
│     │  │  │  │  ├─ actions.test.ts
│     │  │  │  │  ├─ actions.ts
│     │  │  │  │  ├─ profile-form.test.ts
│     │  │  │  │  ├─ profile-form.ts
│     │  │  │  │  ├─ profile-image.test.ts
│     │  │  │  │  ├─ profile-image.ts
│     │  │  │  │  ├─ profile-mapper.test.ts
│     │  │  │  │  ├─ profile-mapper.ts
│     │  │  │  │  ├─ queries.test.ts
│     │  │  │  │  ├─ queries.ts
│     │  │  │  │  ├─ share-card.test.ts
│     │  │  │  │  ├─ share-card.tsx
│     │  │  │  │  ├─ social.test.ts
│     │  │  │  │  ├─ social.ts
│     │  │  │  │  ├─ stats.test.ts
│     │  │  │  │  ├─ stats.ts
│     │  │  │  │  ├─ theme-clip.test.ts
│     │  │  │  │  └─ theme-clip.ts
│     │  │  │  └─ types.ts
│     │  │  ├─ reading
│     │  │  │  ├─ components
│     │  │  │  │  ├─ ForYouNotice.tsx
│     │  │  │  │  ├─ ForYouReset.tsx
│     │  │  │  │  ├─ ReadingControls.tsx
│     │  │  │  │  └─ ReadingInsights.tsx
│     │  │  │  ├─ lib
│     │  │  │  │  ├─ actions.test.ts
│     │  │  │  │  ├─ actions.ts
│     │  │  │  │  ├─ insights.test.ts
│     │  │  │  │  ├─ insights.ts
│     │  │  │  │  ├─ queries.test.ts
│     │  │  │  │  └─ queries.ts
│     │  │  │  └─ types.ts
│     │  │  ├─ reports
│     │  │  │  ├─ components
│     │  │  │  │  ├─ parts.tsx
│     │  │  │  │  ├─ ReportDetail.tsx
│     │  │  │  │  └─ ReportsAdmin.tsx
│     │  │  │  ├─ lib
│     │  │  │  │  ├─ admin.test.ts
│     │  │  │  │  ├─ admin.ts
│     │  │  │  │  ├─ queries.test.ts
│     │  │  │  │  └─ queries.ts
│     │  │  │  └─ types.ts
│     │  │  ├─ subscription
│     │  │  │  ├─ components
│     │  │  │  │  ├─ AutoRefresh.tsx
│     │  │  │  │  ├─ CancelPlanButton.tsx
│     │  │  │  │  ├─ FeatureGate.tsx
│     │  │  │  │  ├─ LockedFeature.tsx
│     │  │  │  │  ├─ ManageBillingButton.tsx
│     │  │  │  │  ├─ PlusBadge.tsx
│     │  │  │  │  ├─ PlusCheckout.tsx
│     │  │  │  │  ├─ PlusCta.tsx
│     │  │  │  │  ├─ PlusFeatureList.tsx
│     │  │  │  │  ├─ PlusIcons.tsx
│     │  │  │  │  ├─ ResumePlanButton.tsx
│     │  │  │  │  └─ SubscriptionPanel.tsx
│     │  │  │  └─ lib
│     │  │  │     ├─ actions.test.ts
│     │  │  │     ├─ actions.ts
│     │  │  │     ├─ customer.test.ts
│     │  │  │     ├─ customer.ts
│     │  │  │     ├─ format.test.ts
│     │  │  │     ├─ format.ts
│     │  │  │     ├─ limits.test.ts
│     │  │  │     ├─ limits.ts
│     │  │  │     ├─ offer.test.ts
│     │  │  │     ├─ offer.ts
│     │  │  │     ├─ options.test.ts
│     │  │  │     ├─ options.ts
│     │  │  │     ├─ page-gate.test.ts
│     │  │  │     ├─ page-gate.tsx
│     │  │  │     ├─ plans.test.ts
│     │  │  │     ├─ plans.ts
│     │  │  │     ├─ plus-features.test.ts
│     │  │  │     ├─ plus-features.ts
│     │  │  │     ├─ service-client.test.ts
│     │  │  │     ├─ service-client.ts
│     │  │  │     ├─ stripe.test.ts
│     │  │  │     ├─ stripe.ts
│     │  │  │     ├─ upgrade.test.ts
│     │  │  │     ├─ upgrade.ts
│     │  │  │     ├─ webhook.gaps.test.ts
│     │  │  │     ├─ webhook.test.ts
│     │  │  │     └─ webhook.ts
│     │  │  └─ support
│     │  │     ├─ components
│     │  │     │  ├─ SupportAdmin.tsx
│     │  │     │  ├─ SupportDetail.tsx
│     │  │     │  └─ SupportForm.tsx
│     │  │     ├─ lib
│     │  │     │  ├─ actions.test.ts
│     │  │     │  ├─ actions.ts
│     │  │     │  ├─ admin-actions.capture.test.ts
│     │  │     │  ├─ admin-actions.test.ts
│     │  │     │  ├─ admin-actions.ts
│     │  │     │  ├─ queries.test.ts
│     │  │     │  └─ queries.ts
│     │  │     └─ types.ts
│     │  ├─ lib
│     │  │  ├─ auth
│     │  │  │  ├─ access.test.ts
│     │  │  │  ├─ access.ts
│     │  │  │  ├─ guards.test.ts
│     │  │  │  ├─ guards.ts
│     │  │  │  ├─ safe-next.test.ts
│     │  │  │  ├─ safe-next.ts
│     │  │  │  ├─ session.test.ts
│     │  │  │  ├─ session.ts
│     │  │  │  ├─ staff-badges.test.ts
│     │  │  │  └─ staff-badges.ts
│     │  │  ├─ entitlements
│     │  │  │  ├─ catalog.test.ts
│     │  │  │  ├─ catalog.ts
│     │  │  │  ├─ index.test.ts
│     │  │  │  └─ index.ts
│     │  │  ├─ errors
│     │  │  │  ├─ capture.test.ts
│     │  │  │  ├─ capture.ts
│     │  │  │  ├─ client.test.ts
│     │  │  │  ├─ client.ts
│     │  │  │  ├─ error-like.ts
│     │  │  │  ├─ fingerprint.test.ts
│     │  │  │  ├─ fingerprint.ts
│     │  │  │  ├─ ingest.test.ts
│     │  │  │  ├─ ingest.ts
│     │  │  │  ├─ scrub.test.ts
│     │  │  │  └─ scrub.ts
│     │  │  ├─ feature-status
│     │  │  │  ├─ catalog.test.ts
│     │  │  │  ├─ catalog.ts
│     │  │  │  ├─ copy.ts
│     │  │  │  └─ index.ts
│     │  │  ├─ i18n
│     │  │  │  ├─ articles
│     │  │  │  │  ├─ articles.ts
│     │  │  │  │  ├─ editor-dict.ts
│     │  │  │  │  ├─ share-plus.ts
│     │  │  │  │  ├─ share-stats.ts
│     │  │  │  │  ├─ share.snippet.ts
│     │  │  │  │  └─ share.ts
│     │  │  │  ├─ auth
│     │  │  │  │  └─ auth.ts
│     │  │  │  ├─ billing
│     │  │  │  │  ├─ billing.ts
│     │  │  │  │  └─ entitlements.ts
│     │  │  │  ├─ books
│     │  │  │  │  └─ books.ts
│     │  │  │  ├─ engagement
│     │  │  │  │  └─ engagement.ts
│     │  │  │  ├─ errors
│     │  │  │  │  ├─ admin.test.ts
│     │  │  │  │  └─ admin.ts
│     │  │  │  ├─ feature-status
│     │  │  │  │  └─ admin.ts
│     │  │  │  ├─ legal
│     │  │  │  │  └─ legal.ts
│     │  │  │  ├─ library
│     │  │  │  │  └─ library.ts
│     │  │  │  ├─ monitor
│     │  │  │  │  ├─ monitor.test.ts
│     │  │  │  │  └─ monitor.ts
│     │  │  │  ├─ music
│     │  │  │  │  ├─ admin.ts
│     │  │  │  │  ├─ hook.ts
│     │  │  │  │  ├─ music.ts
│     │  │  │  │  └─ suggest.ts
│     │  │  │  ├─ notifications
│     │  │  │  │  └─ notifications.ts
│     │  │  │  ├─ profile
│     │  │  │  │  └─ profile.ts
│     │  │  │  ├─ reading
│     │  │  │  │  └─ reading.ts
│     │  │  │  ├─ reports
│     │  │  │  │  └─ admin.ts
│     │  │  │  ├─ support
│     │  │  │  │  ├─ admin.ts
│     │  │  │  │  └─ support.ts
│     │  │  │  ├─ common.ts
│     │  │  │  ├─ index.ts
│     │  │  │  ├─ parity.test.ts
│     │  │  │  └─ t.ts
│     │  │  ├─ images
│     │  │  │  ├─ upload.test.ts
│     │  │  │  └─ upload.ts
│     │  │  ├─ monitor
│     │  │  │  ├─ api-metrics.test.ts
│     │  │  │  └─ api-metrics.ts
│     │  │  ├─ og
│     │  │  │  ├─ fonts.test.ts
│     │  │  │  ├─ fonts.ts
│     │  │  │  ├─ logo-full.test.ts
│     │  │  │  └─ logo-full.ts
│     │  │  ├─ supabase
│     │  │  │  ├─ admin.test.ts
│     │  │  │  ├─ admin.ts
│     │  │  │  ├─ client.test.ts
│     │  │  │  ├─ client.ts
│     │  │  │  ├─ helpers.test.ts
│     │  │  │  ├─ helpers.ts
│     │  │  │  ├─ server.test.ts
│     │  │  │  └─ server.ts
│     │  │  ├─ daily.test.ts
│     │  │  ├─ daily.ts
│     │  │  ├─ data.test.ts
│     │  │  ├─ data.ts
│     │  │  ├─ drop-cap.test.ts
│     │  │  ├─ drop-cap.ts
│     │  │  ├─ fuzzy.test.ts
│     │  │  ├─ fuzzy.ts
│     │  │  ├─ nav.test.ts
│     │  │  ├─ nav.ts
│     │  │  ├─ palette.test.ts
│     │  │  ├─ palette.ts
│     │  │  ├─ plain-text.test.ts
│     │  │  ├─ plain-text.ts
│     │  │  ├─ safe-cut.test.ts
│     │  │  ├─ safe-cut.ts
│     │  │  ├─ search.test.ts
│     │  │  ├─ search.ts
│     │  │  ├─ slug.test.ts
│     │  │  ├─ slug.ts
│     │  │  ├─ taxonomy.test.ts
│     │  │  ├─ taxonomy.ts
│     │  │  ├─ types.ts
│     │  │  ├─ use-dropdown-presence.test.tsx
│     │  │  ├─ use-dropdown-presence.ts
│     │  │  ├─ use-fuzzy.test.tsx
│     │  │  └─ use-fuzzy.ts
│     │  ├─ types
│     │  │  └─ css.d.ts
│     │  ├─ instrumentation-node.ts
│     │  ├─ instrumentation.test.ts
│     │  ├─ instrumentation.ts
│     │  ├─ middleware.test.ts
│     │  └─ middleware.ts
│     ├─ tests
│     │  ├─ db
│     │  │  ├─ __snapshots__
│     │  │  │  ├─ anon-executable.txt
│     │  │  │  ├─ authenticated-executable.txt
│     │  │  │  └─ client-writable-tables.txt
│     │  │  ├─ _act.ts
│     │  │  ├─ _global-setup.ts
│     │  │  ├─ _helpers.ts
│     │  │  ├─ api-monitoring.db.test.ts
│     │  │  ├─ articles.db.test.ts
│     │  │  ├─ authz-sweep.db.test.ts
│     │  │  ├─ billing-gaps.db.test.ts
│     │  │  ├─ billing.db.test.ts
│     │  │  ├─ books.db.test.ts
│     │  │  ├─ definer-public.db.test.ts
│     │  │  ├─ engagement-limits.db.test.ts
│     │  │  ├─ engagement.db.test.ts
│     │  │  ├─ errors.db.test.ts
│     │  │  ├─ feature-status.db.test.ts
│     │  │  ├─ integrity.db.test.ts
│     │  │  ├─ moderation-guard.db.test.ts
│     │  │  ├─ music-suggestion.db.test.ts
│     │  │  ├─ music.db.test.ts
│     │  │  ├─ notifications.db.test.ts
│     │  │  ├─ privileges-extra.db.test.ts
│     │  │  ├─ privileges.db.test.ts
│     │  │  ├─ profile.db.test.ts
│     │  │  ├─ rate-limit-triggers.db.test.ts
│     │  │  ├─ reading-profile.db.test.ts
│     │  │  ├─ reports.db.test.ts
│     │  │  ├─ review-bypass.db.test.ts
│     │  │  ├─ rls.db.test.ts
│     │  │  ├─ sec-extra.db.test.ts
│     │  │  ├─ share.db.test.ts
│     │  │  ├─ staff-counts.db.test.ts
│     │  │  ├─ support.db.test.ts
│     │  │  └─ terms.db.test.ts
│     │  └─ mocks
│     │     ├─ supabase.test.ts
│     │     └─ supabase.ts
│     ├─ .env.example
│     ├─ eslint.config.mjs
│     ├─ known-bugs.txt
│     ├─ known-todo.txt
│     ├─ next.config.mjs
│     ├─ package.json
│     ├─ playwright.config.ts
│     ├─ postcss.config.mjs
│     ├─ tailwind.config.ts
│     ├─ tsconfig.json
│     ├─ vercel.json
│     ├─ vitest.config.mts
│     └─ vitest.setup.ts
├─ docs
│  ├─ ARCHITECTURE.md
│  ├─ CONTRIBUTING.md
│  ├─ Logify — Test Plan (Vitest + Playwright).md
│  ├─ Logify___Test_Plan__Vitest___Playwright__v1_3.md
│  ├─ Logify___Test_Plan__Vitest___Playwright__v1_4.md
│  ├─ Logify___Test_Plan__Vitest___Playwright__v1_5.md
│  ├─ Logify___Test_Plan__Vitest___Playwright__v1_7.md
│  ├─ Logify___Test_Plan__Vitest___Playwright__v1_8.md
│  ├─ Logify___Test_Plan__Vitest___Playwright__v1.1.md
│  ├─ Logify___Test_Plan__Vitest___Playwright__v1.2.md
│  ├─ security-report.json
│  ├─ security-report.md
│  └─ stripe-test-guide.md
├─ supabase
│  ├─ migrations
│  │  ├─ 20261021000000_init_schema.sql
│  │  ├─ 20261021000001_article_lang_detect.sql
│  │  ├─ 20261021000004_lang_mix.sql
│  │  ├─ 20261021000005_grant_login.sql
│  │  ├─ 20261021000006_grant_user.sql
│  │  ├─ 20261021000007_user_tagline_length.sql
│  │  ├─ 20261021000008_profile_image.sql
│  │  ├─ 20261021000009_grant_article.sql
│  │  ├─ 20261021000010_admin_music.sql
│  │  ├─ 20261024000000_purge_music_suggestions.sql
│  │  ├─ 20261024000001_admin_delete_tracks.sql
│  │  ├─ 20261024000002_admin_approve_hooks.sql
│  │  ├─ 20261024000003_create_article.sql
│  │  ├─ 20261024000004_storage_image_bucket.sql
│  │  ├─ 20261024000005_article_custom_hook.sql
│  │  ├─ 20261024000006_update_article.sql
│  │  ├─ 20261025000000_article_write_fixes.sql
│  │  ├─ 20261025000001_revoke_table_wide_article_grants.sql
│  │  ├─ 20261025000003_article_moods_books_policies.sql
│  │  ├─ 20261025000004_fix_article_mood_triggers.sql
│  │  ├─ 20261025000005_purge_preview_and_cleanup.sql
│  │  ├─ 20261105000001_music_admin_rate_limit.sql
│  │  ├─ 20261106000000_entitlements_core.sql
│  │  ├─ 20261106000001_entitlements_enforcement.sql
│  │  ├─ 20261106000002_staff_plan.sql
│  │  ├─ 20261106000003_revoke_login_resolver.sql
│  │  ├─ 20261106000004_perf_indexes.sql
│  │  ├─ 20261110000000_user_theme_clip.sql
│  │  ├─ 20261111000000_articles_guard_publish_checks.sql
│  │  ├─ 20261112000000_daily_vinyl.sql
│  │  ├─ 20261112000001_default_hook_rules.sql
│  │  ├─ 20261113000000_delete_article.sql
│  │  ├─ 20261113000001_purge_deleted_articles.sql
│  │  ├─ 20261113000002_admin_update_track_meta.sql
│  │  ├─ 20261113000003_report_article.sql
│  │  ├─ 20261113000004_engagement.sql
│  │  ├─ 20261113000005_engagement_rate_limit.sql
│  │  ├─ 20261114000001_share_events.sql
│  │  ├─ 20261115000001_share_links_stats.sql
│  │  ├─ 20261116000001_share_presets_plus.sql
│  │  ├─ 20261116000002_share_rate_limit.sql
│  │  ├─ 20261116000003_share_plus_features.sql
│  │  ├─ 20261116000004_share_presets_gate.sql
│  │  ├─ 20261116000005_article_views.sql
│  │  ├─ 20261116000006_view_counts.sql
│  │  ├─ 20261116000007_record_view_noop.sql
│  │  ├─ 20261116000008_trend_v2.sql
│  │  ├─ 20261116000009_trend_deadband.sql
│  │  ├─ 20261117000000_admin_reports.sql
│  │  ├─ 20261118000000_books.sql
│  │  ├─ 20261119000000_reading_profile.sql
│  │  ├─ 20261120000000_billing_stripe.sql
│  │  ├─ 20261121000000_sec_p1_privileges.sql
│  │  ├─ 20261121000001_sec_p1_integrity.sql
│  │  ├─ 20261121000002_sec_p2_service_wrappers.sql
│  │  ├─ 20261121000003_sec_p2_revoke_client_rpc.sql
│  │  ├─ 20261121000004_sec_p3_hygiene.sql
│  │  ├─ 20261121000005_sec_p3_hide_review_flags.sql
│  │  ├─ 20261123000000_report_hardening.sql
│  │  ├─ 20261123000001_support.sql
│  │  ├─ 20261123000002_terms_version.sql
│  │  ├─ 20261123000003_admin_reports_new_reporters.sql
│  │  ├─ 20261123000004_support_read_split.sql
│  │  ├─ 20261124000000_notifications.sql
│  │  ├─ 20261124000001_report_abuse_guards.sql
│  │  ├─ 20261125000000_media_base_url.sql
│  │  ├─ 20261126000000_fix_review_reasons.sql
│  │  ├─ 20261129000000_test_findings_fixes.sql
│  │  ├─ 20261130000000_rate_limit_staff_exempt.sql
│  │  ├─ 20261130000001_engagement_rate_limit_keys.sql
│  │  ├─ 20261130000002_revoke_truncate_trigger.sql
│  │  ├─ 20261130000003_push_endpoint_allowlist.sql
│  │  ├─ 20261130000004_hide_deleted_author_articles.sql
│  │  ├─ 20261201000000_block_proto_keys_in_content.sql
│  │  ├─ 20261202000000_feature_status.sql
│  │  ├─ 20261206000000_error_monitoring.sql
│  │  ├─ 20261207000000_api_monitoring.sql
│  │  ├─ 20261208000000_error_ingest_hardening.sql
│  │  ├─ 20261209000000_staff_counts_merge.sql
│  │  ├─ 20261212000000_can_add_nonneg.sql
│  │  ├─ 20261212000001_taxonomy_slug_format.sql
│  │  ├─ 20261212000002_guard_books_series.sql
│  │  ├─ 20261212000003_share_link_author_active.sql
│  │  ├─ 20261212000004_flag_review_content.sql
│  │  ├─ 20261212000005_users_media_no_traversal.sql
│  │  ├─ 20261212000006_billing_integrity.sql
│  │  ├─ 20261212000007_svc_restore_identity.sql
│  │  ├─ 20261212000008_billing_period_fixes.sql
│  │  ├─ 20261212000009_app_config_base_slash.sql
│  │  ├─ 20261212000010_articles_empty_whitespace.sql
│  │  ├─ 20261212000011_article_hook_range.sql
│  │  ├─ 20261212000012_suggestion_null_hook.sql
│  │  ├─ 20261212000013_manual_grant_beside_paid.sql
│  │  ├─ 20261212000014_reading_null_flag_neg_limit.sql
│  │  ├─ 20261212000015_articles_plain_tail.sql
│  │  ├─ 20261212000016_users_links_cap.sql
│  │  ├─ 20261212000017_engagement_unlike_cleanup.sql
│  │  ├─ 20261212000018_users_links_cap_match_shape.sql
│  │  └─ 20261212000019_purge_old_data_after_media.sql
│  ├─ snippets
│  │  ├─ 00_phase0_checks.sql
│  │  ├─ 01_seed_cleanup_and_followup.sql
│  │  ├─ 02_review_allowlisted_functions.sql
│  │  ├─ 99_verify_reading_profile.sql
│  │  ├─ 99_verify_rls.sql
│  │  ├─ 99_verify_support.sql
│  │  ├─ activate_plus.sql
│  │  ├─ feature_status.sql
│  │  ├─ notifications_cron.sql
│  │  ├─ plus_toggle.sql
│  │  ├─ rollback_reading_profile.sql
│  │  ├─ test_cancel_flow.sql
│  │  ├─ Untitled query 176.sql
│  │  └─ verify_reading_profile.sql
│  ├─ config.toml
│  └─ seed.sql
├─ .gitignore
├─ .gitleaksignore
├─ package.json
├─ pnpm-workspace.yaml
└─ README.md
```
