# Architecture

How Logify is built and why. This document is the reference for the data model, the security model, entitlements and billing, content and media handling, notifications, discovery, background jobs, and the trade-offs we have accepted. For setup see the [README](../README.md); for workflow see [CONTRIBUTING](../CONTRIBUTING.md).

> Figures such as table and migration counts come from the security audit and the repository on 2026-12-01 and drift as the project grows. Treat the SQL in `supabase/migrations` as the source of truth.

## Contents

1. [Principles](#1-principles)
2. [System overview](#2-system-overview)
3. [Data model](#3-data-model)
4. [Security model](#4-security-model)
5. [Identity and accounts](#5-identity-and-accounts)
6. [Entitlements](#6-entitlements)
7. [Billing flow](#7-billing-flow)
8. [Content, storage, and lifecycle](#8-content-storage-and-lifecycle)
9. [Music, sharing, and books](#9-music-sharing-and-books)
10. [Discovery and personalization](#10-discovery-and-personalization)
11. [Notifications, moderation, and support](#11-notifications-moderation-and-support)
12. [Background jobs](#12-background-jobs)
13. [Engineering practices](#13-engineering-practices)
14. [Known limitations and trade-offs](#14-known-limitations-and-trade-offs)
15. [Decision log](#15-decision-log)

---

## 1. Principles

1. **The database is the authority.** Next.js checks exist for UX (hide a button, render a locked page). Every rule that matters is enforced again in Postgres through RLS, constraints, triggers, or `SECURITY DEFINER` functions.
2. **Deny by default.** New tables, sequences, and functions are not granted to `anon` or `authenticated`. Each migration grants exactly what it needs.
3. **Ask for features, not plans.** Code and policies never compare plan names; they ask whether the user has a feature.
4. **Fail closed.** If an entitlement lookup, a rate-limit check, or a signature check fails, the user gets less, not more.
5. **Typed registries over scattered conditionals.** Feature keys, notification types, access rules, and palette tokens live in single typed tables so that adding one is a compile error until every consumer is updated.
6. **Pure shared modules.** Files used by middleware or client components (`access.ts`, `catalog.ts`, notification `registry.ts`) import nothing server-only, so they run on the edge, the server, and the client.
7. **Reproducible state.** The schema is versioned SQL, and CI rebuilds it from scratch to run tests.

## 2. System overview

### 2.1 Stack

| Layer | Technology | Notes |
|---|---|---|
| Web | Next.js 15 (App Router), React 19, TypeScript strict | Server components by default, server actions for mutations |
| Styling | Tailwind 3 with CSS variable tokens | Light, dark, and system themes |
| Editor | TipTap 3 | Content stored as JSON |
| Database | Supabase Postgres | RLS, triggers, `SECURITY DEFINER` functions, `pg_cron`, `pg_net` |
| Auth | Supabase Auth, Cloudflare Turnstile | Cookie sessions via `@supabase/ssr` |
| Storage | Supabase Storage | Public `article-covers` bucket |
| Realtime | Supabase Realtime | Notification refresh |
| Payments | Stripe | Checkout, Billing portal, webhooks |
| Push | Web Push (VAPID) | Dispatched by a cron-triggered route |
| Hosting | Vercel | Production built and deployed from CD |

### 2.2 Topology

```mermaid
flowchart TB
  subgraph Edge
    MW[middleware.ts<br/>locale redirect, session refresh,<br/>login gate from access registry]
  end
  subgraph Next.js server
    PG[Pages and layouts<br/>role and feature gates]
    SA[Server actions]
    RH[Route handlers<br/>cards, view tracking, cron, webhook]
  end
  subgraph Supabase
    DB[(Postgres<br/>RLS, triggers, definer functions)]
    AU[Auth]
    SB[Storage]
    CR[pg_cron + pg_net]
  end
  B[Browser] --> MW --> PG
  B --> SA
  PG -->|user JWT| DB
  SA -->|user JWT| DB
  RH -->|service role via wrappers| DB
  STR[Stripe] -->|signed webhook| RH
  CR -->|Bearer CRON_SECRET| RH
  VC[Vercel cron] --> RH
  B --> AU
  SA --> SB
```

Two Supabase clients exist on the server: a **user client** (acts with the caller's JWT, so RLS applies) and a **service client** (service role). The service client is never imported by client code; the audit script verifies this boundary.

### 2.3 Request lifecycle

1. **Locale.** A path without a locale redirects to `/th` or `/en` using the saved `locale` cookie, then `Accept-Language`, defaulting to `th`. `/:locale/@name` is rewritten to the profile route.
2. **Session.** If a Supabase session cookie exists, middleware calls `getUser()` so the token refreshes and cookies stay current. Without a cookie it makes no network call.
3. **Login gate.** `lib/auth/access.ts` maps route prefixes to `{ auth, roles, feature }`. Middleware enforces only `auth`; the longest matching prefix wins; unlisted routes are public.
4. **Page gate.** Layouts and `gatePage` read the role or entitlements from the database and render a locked or forbidden page.
5. **Data access.** Server components and actions use the user client. Operations that must act for anonymous visitors (view tracking, share links, support tickets) go through service-role wrappers.
6. **Database.** RLS, constraints, and triggers make the final decision.

## 3. Data model

### 3.1 Tables by domain

| Domain | Tables |
|---|---|
| Identity | `users`, `user_settings`, `user_name_history`, `reserved_names`, `follows` |
| Content | `articles`, `series`, `categories`, `moods`, `article_moods`, `article_books` |
| Music | `music_tracks`, `music_clips`, `music_suggestions`, `music_track_moods`, `daily_vinyl` |
| Books | `books`, `book_link_domains`, `book_domain_requests` |
| Engagement | `likes`, `saves`, `article_views`, `article_daily_stats`, `article_trend`, `events` (legacy) |
| Reading profile | `user_reading_profile`, `user_mood_affinity`, `user_category_affinity` |
| Sharing | `share_events`, `share_links`, `share_presets`, `share_rate_hits` |
| Moderation and support | `reports`, `report_topics`, `moderation_log`, `support_tickets`, `support_events` |
| Notifications | `notifications`, `notification_seen`, `notification_prefs`, `push_subscriptions`, `staff_push_state` |
| Billing and entitlements | `plans`, `features`, `plan_features`, `subscriptions`, `user_entitlement_overrides`, `billing_customers`, `billing_payments`, `feature_status` |
| Infrastructure | `rate_limits`, `ai_cache`, `app_config` |

### 3.2 Core relationships

```mermaid
erDiagram
  users ||--o{ articles : writes
  users ||--o{ follows : "follower / following"
  users ||--o{ likes : gives
  users ||--o{ saves : gives
  users ||--o{ subscriptions : has
  articles }o--o| series : "episode of"
  articles }o--o| categories : in
  articles ||--o{ article_moods : tagged
  moods ||--o{ article_moods : used
  articles }o--o| music_clips : soundtrack
  music_clips }o--|| music_tracks : plays
  articles ||--o{ article_books : references
  books ||--o{ article_books : referenced
  plans ||--o{ plan_features : grants
  features ||--o{ plan_features : granted
  plans ||--o{ subscriptions : of
```

### 3.3 Modeling decisions

- **`users`** extends `auth.users`. `username` (URL and login) and `pen_name` (display) are case-insensitive unique (`citext`) with format and length checks. The role enum is `user`, `moderator`, `admin`. Role is *power over the system*; plan is *what the user bought*; the two never mix.
- **`articles.content`** is TipTap JSON capped at 500 KB by a check constraint. `plain_text` is stored separately for search and excerpts, and `content_hash` is the cache key for AI suggestions.
- **Publishing needs ownership confirmation.** `articles_publish_needs_ownership` rejects `status = 'published'` when `ownership_confirmed_at` is null, so legacy published rows without it cannot exist.
- **Status and visibility are separate.** `content_status` is `draft | published | hidden | removed`. `article_visibility` is `public | followers | subscribers`, the last reserved for paid content.
- **One music source per article.** A constraint allows an approved clip or a pending suggestion, never both.
- **Server-set review flags.** Triggers set `needs_review` and `review_reasons` (for example when content contains links or long numbers) and those flags are hidden from client reads.
- **Mood provenance.** `article_moods.source` is `owner | ai | admin | crowd`, so author-versus-AI agreement can be measured. Article `valence` and `arousal` are derived by trigger.
- **Denormalized counters** (`like_count`, `save_count`, `share_count`, `follower_count`) carry non-negative checks and are kept in sync by database logic.
- **Soft delete.** `deleted_at` on users and articles; purge is a separate job (see section 8).
- **Environment-specific values** such as the public storage base URL live in `app_config`, not in function bodies.

## 4. Security model

### 4.1 Row-level security

RLS is enabled on every public table; a live-database check in the audit fails if one is missing. Typical policy shapes:

| Pattern | Examples |
|---|---|
| Public read | `categories`, `moods`, `plans` (active only), `article_trend` |
| Owner only | `likes`, `saves`, `user_settings`, own `subscriptions` |
| Owner write, filtered read | `articles`, `series`, `books` |
| No policy at all | `user_entitlement_overrides`, `rate_limits`, `ai_cache`, `daily_vinyl`: unreachable by clients, accessed only through functions |

The `articles` read policy in words: authors see their own; moderators see everything; everyone else sees only published, non-deleted articles that are `public`, or `followers` when they follow the author. Articles of deleted authors are hidden from public reads by a later migration.

Policies wrap the identity call as `(select auth.uid())` so Postgres evaluates it once per statement instead of once per row.

### 4.2 Privileges

- Default privileges were changed so new tables, sequences, and functions are **not** granted to `anon` or `authenticated`, and `EXECUTE` is revoked from `PUBLIC` on new functions. Every migration grants explicitly.
- Where clients write a table directly, **column-level grants** keep them from setting protected fields such as role, counters, or review flags.
- Internal and trigger functions have `EXECUTE` revoked so they are not reachable as RPC.
- Tables with no client policy also have `SELECT` revoked from clients as defense in depth, so a policy added by mistake later does not silently open the data.
- **Snapshot tests** (`tests/db/__snapshots__/`) record which functions `anon` and `authenticated` can execute and which tables clients can write. Any change appears as a failing diff in CI and needs a deliberate review.

### 4.3 `SECURITY DEFINER` rules

Every definer function sets `search_path` explicitly (the audit fails otherwise). Functions callable by clients read `auth.uid()` themselves and never accept a user id from the caller. For example, `submit_music_suggestion` rejects a mismatched user id, which closed a hole where a caller could burn another user's quota or impersonate staff to skip limits.

### 4.4 Service-role wrappers

Some operations (record a view, record a share, create a share link, rate-limit a share) are triggered from server code for anonymous visitors, and exposing them directly to `anon` let forged actors inflate counters. The fix:

1. Add `*_svc` wrapper functions callable only by `service_role`. Each calls `_as_user(p_user)`, which sets JWT claims for the **current transaction only** (`is_local = true`), so the original logic runs with a server-verified identity.
2. After the new server code is deployed, revoke the client-callable originals.

### 4.5 Rate limits

Enforced in the database so they hold even if app code is bypassed. `_rl_over(key, per_minute, per_hour)` upserts into `rate_limits` and checks two windows. Current ceilings: like and save 30 per minute and 300 per hour; follow 10 per minute and 60 per hour. The client sends only the final state after a 350 ms pause, so real users rarely approach them. Staff are exempt from specific limits. Reports, music suggestions, support tickets, and shares have their own triggers and windows.

### 4.6 Input and content safety

- Article JSON passes size and shape checks; a constraint rejects any `__proto__` key at any depth (defense in depth for a TipTap advisory; the dependency is also upgraded). Media and link URLs are validated against the configured storage base and the shop-domain allow-list.
- Uploads: type and size limits enforced by the bucket (MIME allow-list, 5 MB) and client-side validation, plus owner-only folders in storage.
- Links inside articles are not rendered as arbitrary purchase links; buy links live only on book entities.
- Push subscription endpoints are checked against an allow-list.
- Turnstile protects sign-up and other auth forms.

### 4.7 HTTP hardening

HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options`, Referrer-Policy, Permissions-Policy, and no `X-Powered-By`. A CSP is deployed in **report-only** mode with an explicit allow-list for Supabase, YouTube, Turnstile, and image hosts (see section 14).

### 4.8 Verification

`scripts/security-audit.mjs` combines static checks (secrets, client/server boundary, XSS sinks, open redirects, webhook and cron routes, a replay of all migrations), a dependency audit, a scan of built static output for secret values, and live-database checks (RLS coverage, definer search paths, exposed definer functions, views that bypass RLS, anon write privileges, storage buckets, cron jobs with literal secrets, privileged accounts, realtime publication). SQL verification scripts under `supabase/snippets/` assert RLS behavior.

## 5. Identity and accounts

- **Sign-up** creates the `auth.users` row; a trigger (`handle_new_user`) creates the `users` and `user_settings` rows, derives a valid unique username, and records the accepted **terms version** (format `YYYY-MM-DD`) with the server's timestamp. The client can send only the version string, never the time.
- **Pen names and usernames** are unique case-insensitively, validated by constraint, protected by a reserved-names list, and renamed through history so old names can redirect.
- **Roles** (`user`, `moderator`, `admin`) are read from the database on the server only. Admin and moderator areas require `auth` in middleware and the role in layouts, with functions re-checking inside.
- **Safe redirects.** Login `next` parameters pass through a validator (`safe-next`) to prevent open redirects.
- **Account deletion** is a soft delete; deleted users and their articles are hidden from other users.

## 6. Entitlements

### 6.1 Tables

```
plans ──< plan_features >── features                  what each plan grants
plans ──< subscriptions >── users                     who has which plan
users ──< user_entitlement_overrides >── features     per-user grants with optional expiry
```

- `features.value_type` is `boolean`, `limit`, or `config`. A trigger validates values on write: a limit must be an integer >= -1, where **0 means no access and -1 means unlimited**.
- `plans.is_active` controls whether *new* sign-ups are allowed; existing subscribers are unaffected. `free` is a real plan row, but free users need no subscription row.
- At most one live subscription (`active`, `trialing`, `past_due`) per user, by partial unique index. A second unique index on the provider reference stops duplicate webhooks from creating duplicate rows.

### 6.2 Resolver

All consumers (RLS policies, RPCs, Next.js) share one chain:

```
_plan_of(user)            service_role only
  active or trialing and still inside its period,
  or past_due and still inside grace_until,
  otherwise the 'free' plan

_entitlement(user, key)   service_role only
  an unexpired per-user override wins over the plan's plan_features row
  returns nothing unless feature_state(key) = 'live'

has_feature(key)          authenticated, reads auth.uid()
feature_limit(key)        authenticated, 0 when missing or malformed
can_add(key, used)        authenticated, true if limit is -1 or used < limit
my_entitlements()         authenticated, everything as one JSON document
```

### 6.3 Enforcement layers

| Layer | Purpose | Failure mode |
|---|---|---|
| `access.ts` and `gatePage` | Render a locked page instead of a broken one | Redirect or locked UI |
| `requireFeature()` / `getCapabilities()` in server actions | Early, friendly rejection | `{ ok: false, error: 'feature_required' }` |
| RLS policy or trigger using `has_feature` | Real enforcement, since clients write some tables directly | Error `feature_required:<key>` (errcode `P0001`) |

`getEntitlements()` is wrapped in React `cache`: one round trip per request however many gates it passes, and any RPC failure returns guest rights. `featureFromDbError()` maps the database error string back to a typed key for the UI. Policies that call `has_feature` are written `to authenticated`; written for `public`, an anonymous query would fail with a function permission error instead of returning zero rows.

### 6.4 Adding a feature

1. Insert into `features` and `plan_features` (free and plus rows) in a new migration, and add a database enforcement point (policy, trigger, or RPC check) if clients can reach the data directly.
2. Add the key to `FEATURES` in `lib/entitlements/catalog.ts`.
3. Add an icon to `FEATURE_ICON` and th/en copy to `FEATURE_TEXT`; TypeScript fails the build if either is missing.
4. Put the key in a group in `FEATURE_GROUPS` to show it in the plan comparison, or add it to `NOT_IN_COMPARISON` in `plus-features.test.ts` to hide it on purpose.

### 6.5 Feature status

`feature_status(feature_key, status, reason, until, updated_at, updated_by)`; a missing row is `live`.
`feature_state(key)` resolves expiry (`off` with a past `until` is `live`) and returns `live` on any error (fail open, so a read problem does not take the site down; Plus access still fails closed).

| Layer | Mechanism |
|---|---|
| Plus keys | `_entitlement` filters on `feature_state(key) = 'live'`: RLS, triggers, `has_feature`, `my_entitlements` follow |
| Site keys | `trg_feature_guard('<key>')` BEFORE INSERT triggers raise `feature_disabled:<key>` (errcode `P0001`); deletes (unlike, unfollow) stay allowed; admins bypass except sign-up |
| Pages | `access.ts` `switch` + `gatePage` render the status notice |
| UI | `getStatusMap()` (one `feature_status_public()` call per request) drives badges and hidden buttons |

Writes go through `admin_set_feature_status` (admin only, logged to `moderation_log`). Guards sit on tables, so they cover RPCs and direct REST calls alike. `auth.users` carries the sign-up guard; GoTrue reports the failure as `unexpected_failure`, so the sign-up page also checks the status first.

## 7. Billing flow

```mermaid
sequenceDiagram
  participant U as User
  participant A as Server action
  participant S as Stripe
  participant W as /api/stripe/webhook
  participant D as Postgres
  U->>A: choose plan (card or PromptPay, month or year)
  A->>S: create Checkout session (price lookup key)
  S-->>U: hosted checkout
  S->>W: signed event
  W->>S: retrieve latest subscription
  W->>D: upsert subscription (service role)
  D-->>U: entitlements change on the next request
```

- Prices are resolved by four **lookup keys** (`plus_monthly_card`, `plus_yearly_card`, `plus_month_promptpay`, `plus_year_promptpay`) created by `scripts/stripe-setup.mjs`.
- `syncSubscription` **re-fetches the subscription from Stripe on every event** instead of trusting the payload, so duplicate and out-of-order events converge to the same result.
- Stripe statuses map to the database enum: `active`, `trialing`, `past_due`, `canceled`; `unpaid`, `incomplete_expired`, and `paused` become `expired`; `incomplete` grants nothing.
- A past-due subscriber keeps access until `grace_until`.
- The Customer Portal handles cancel-at-period-end, payment methods, and invoices. Cancel, resume, and revoke paths are covered by database tests.
- The webhook and cron routes are part of the security audit. Going live requires business verification, a restricted live key, and re-running the price setup with it.

## 8. Content, storage, and lifecycle

### 8.1 Editor and rendering

- The editor extends TipTap with custom blocks (`dialogue`, `chat`, `sceneBreak`, `figure`) and marks (`tokenColor`, `highlight`). Typing a quote character converts to a dialogue block.
- Content is stored as JSON and rendered by our own renderer; raw HTML is never injected from user content. `plain_text` is derived for search, excerpts, and AI input.
- **Color tokens**, not hex: `accent`, `plum`, `indigo`, `teal`, `olive`, `wine`. Each maps to separate light and dark values (`lib/palette.ts` must match the `--c-*` variables), so contrast and brand stay controlled.
- Language is detected on save, stored per article, and usable for feed filtering.

### 8.2 Lifecycle

```
draft ──publish (needs ownership_confirmed_at)──▶ published ──▶ hidden / removed (moderation)
   │                                                  │
   └──────────── delete (deleted_at set) ◀────────────┘
                        │ after 30 days
                        ▼
          purge job deletes the row and its files
```

### 8.3 Storage

- Images live in the `article-covers` bucket: public read, 5 MB limit, JPEG/PNG/WebP, uploads only into a folder named after the uploader's id, update and delete limited to the owner.
- `purgeable_articles()` selects articles deleted more than 30 days ago (oldest first), collects cover and in-content figure URLs, and keeps only files in the owner's folder that no remaining article still uses. The purge route then deletes files and rows.
- The public storage base URL is read from `app_config`, so each environment (local, staging, production) validates media against its own bucket.

## 9. Music, sharing, and books

### 9.1 Music

- **Playback** uses YouTube embeds with `start` and `end` parameters for the hook range; Logify stores no audio. Browsers block autoplay with sound, so playback starts from a user action and remembers the volume.
- **Suggestions.** Any signed-in user can submit a link. The server parses the video id, checks embeddability, enforces a 5 to 60 second hook, 1 to 3 moods, and a rate limit of 5 per hour (staff exempt). Duplicate submissions return the existing pending one. A moderator approves into the library; authors may publish while their song is pending.
- **Availability.** A script (`pnpm embeds`) re-checks embeddability; unavailable tracks are marked and articles stay readable.
- **Daily vinyl.** Each day's pick is stored once, so past days do not change when the pool does.
- **Policy note.** Showing the player in a way that hides the video may conflict with YouTube's API terms; check the current terms before changing the player UI.

### 9.2 Sharing

- **Links** carry Open Graph metadata for LINE and Facebook. Short links store a query (up to 700 characters) and a source tag.
- **Cards** are generated by route handlers in sizes and layouts chosen by the reader. Plus options (custom background, multi-range selection, premium layouts, 2x export, presets) are gated by entitlements.
- **Signed URLs.** Crawlers are not logged in, so Plus card options are authorized by an HMAC of the slug and options (`SHARE_SIGN_SECRET`), checked in constant time. Without the secret, nothing is signed and Plus backgrounds are not rendered in previews.
- **Stats** hash the actor with a salt so counts are unique without storing identity; share rate limits apply per actor.

### 9.3 Books

- A book has a reference price and external buy links. Links are accepted only for domains in `book_link_domains`, an editable allow-list (users can request additions), which reduces scam links without a deploy.
- Up to three books can be attached to an article. Checkout and payout are intentionally not built yet; the price field is a reference for a future product table.

## 10. Discovery and personalization

### 10.1 Trending

`refresh_trending()` runs every 10 minutes and rebuilds `article_trend` from the last 7 days:

| Signal | Weight | Source |
|---|---|---|
| view | 1 | `article_views.first_at` |
| read to the end | 2 | `article_views` where completed |
| like | 3 | `likes.created_at` |
| save | 4 | `saves.created_at` |
| share | 5 | `share_events` (link and card shares; downloads excluded) |

Guests count half. The author's own likes, saves, and shares are ignored. Each event decays with a 48-hour half-life. Articles in their first 12 hours get a cold-start bonus of up to 3 points. A **dead band** keeps the stored score unless the new value differs by more than max(15% of the old value, 0.3), so rankings do not flicker between runs.

### 10.2 Reading profile and For You

- Signals come from existing tables (views, completed reads, likes, saves) with the same relative weights; no separate raw-event table is needed.
- Two views per user: **long-term** (60-day half-life over a 180-day window) and **recent** (7-day half-life). Each article contributes one unit split across its moods, and a per-article cap prevents a single story from dominating the profile.
- **Privacy:** personalization is a user setting, on by default. Turning it off deletes computed data immediately; "reset" ignores earlier signals without touching shared view statistics.

## 11. Notifications, moderation, and support

### 11.1 Notifications

- Types are declared once in `notifications/lib/registry.ts` (icon, tone, priority, push delay, link builder): `like`, `follow`, `music_approved`, `music_rejected`, `report_resolved`, `article_hidden`, `support_update`, `sub_activated`, `sub_past_due`.
- Rows are created by database triggers through `_notify` and `_notify_safe`, so they fire regardless of which code path caused the event. Repeated events aggregate (`count`, `actors`) instead of creating one row per like.
- `windowSec` batches pushes: likes wait 10 minutes and follows 15; account and moderation events push immediately. The registry value must equal the value the trigger passes to `_notify`, and a test parses the migration to confirm emitted types equal registered types.
- Push is sent by `/api/cron/dispatch-push` (Web Push, VAPID), called every minute by `pg_cron` through `pg_net` with a Bearer secret. The in-app bell refreshes through Realtime.
- Staff queue counts (music pending, reports open, new support, and so on) are computed on demand, not stored per user. `toItems()` drops rows with unknown types so older clients do not break on newer ones.

### 11.2 Reports and moderation

Reports target an article, user, music suggestion, or clip, with topics from `report_topics` and an admin queue. Abuse guards include two-tier rate limits, protection against new accounts flooding reports, a 30-day block on re-reporting an article that was already dismissed, and a cap of three reports per day from one person against the same author. Moderator actions are recorded in `moderation_log`, an append-only table written only through functions. Authors confirm ownership before publishing, and a topic exists for copyright and full-lyrics content.

### 11.3 Support

Tickets (bug, feedback, question, billing) are submitted through a server action to a `service_role`-only function so guests can write without table access. Staff read and act through functions that check the role inside. `support_events` is append-only (a trigger blocks updates, with one narrow exception so deleting a staff account can null the actor).

## 12. Background jobs

| Job | Where | Schedule | What |
|---|---|---|---|
| `refresh-trending` | pg_cron | every 10 min | Rebuild `article_trend` |
| `refresh-reading-recent` | pg_cron | every 15 min | Update recent reading profiles |
| `refresh-affinity` | pg_cron | daily 20:30 UTC | Mood affinity per user |
| `rollup-events`, `purge-old-data` | pg_cron | daily | Roll up and trim old data |
| `notif-purge` | pg_cron | daily 20:20 UTC | Clean old notifications |
| `purge-music-suggestions` | pg_cron | daily 20:50 UTC | Clean processed suggestions |
| `notif-dispatch` | pg_cron + pg_net | every minute | Calls `/api/cron/dispatch-push`; set up once from `supabase/snippets/notifications_cron.sql` |
| `purge-articles` | Vercel cron | daily 20:00 UTC | Delete expired soft-deleted articles and their files |

Cron routes require `Authorization: Bearer $CRON_SECRET`. High-frequency jobs run in the database because a hobby-tier Vercel cron can run only once a day.

## 13. Engineering practices

### 13.1 Testing strategy

| Project | Environment | Scope |
|---|---|---|
| `node` | Node | Pure logic, server actions with stubs, route handlers |
| `dom` | jsdom | Hooks and components |
| `db` | Real local Supabase | RLS, privileges, constraints, triggers, rate limits, billing, notifications; runs serially and fails loudly if the database is not local or not migrated |

The timezone is pinned to `Asia/Bangkok`. Coverage thresholds apply to logic (80% lines, functions, statements; 75% branches) in `src/lib`, feature `lib` folders, API routes, and middleware; UI files are excluded until component tests exist. Tests that document a known gap use `it.fails` so the suite stays honest and flips red when the gap is fixed.

### 13.2 CI/CD

CI runs typecheck, lint, tests, a production build with dummy env, DB tests with a live security audit, and a static security audit; a weekly run catches new advisories; `ci-ok` is the single required check. CD starts only after CI passes on `main`: migration dry run, approval-gated migration, then Vercel build and deploy.

### 13.3 Observability and operations

- Today: server logs, the security audit, DB verification scripts, and backup and restore tested.
- Planned before launch: error monitoring and a documented rollback procedure. Rolling back application code is a redeploy; rolling back schema means writing a forward migration (see `supabase/snippets/rollback_reading_profile.sql` for the pattern).

### 13.4 Performance

One entitlement round trip per request (`React.cache`); middleware skips the auth network call without a session cookie; time-window indexes for trending sweeps; trend and affinity precomputed by cron; AI results cached by content hash; the client debounces like and save.

### 13.5 Accessibility and i18n

Screen-reader text accompanies icon-only values (for example the plan comparison announces "Included" or "Up to N"), headings are tied to sections with `aria-labelledby`, and themes respect `prefers-color-scheme`. All UI strings exist in Thai and English, and a parity test fails on a missing translation.

## 14. Known limitations and trade-offs

Current status of each finding is tracked in [`test-findings.md`](test-findings.md).

- **CSP is report-only** and still allows inline scripts and styles. Promote to enforced after reviewing violations, then tighten with nonces.
- **`_as_user` is not restored** at the end of a `*_svc` wrapper, so within one transaction the impersonated identity persists. Harmless through PostgREST (one RPC per transaction) but unsafe for SQL callers that chain wrappers.
- **`share_rate_hit` fails open** on malformed key, limit, or window; the server route is the validator today.
- **Hook length upper bound** is enforced in the app and suggestion path but not for every admin path.
- **`articles_content_no_proto`** was added `NOT VALID`; validating it after checking existing rows completes the protection.
- **Personalization is opt-out.** This is a product and legal choice to revisit with Thai data-protection (PDPA) guidance; flipping it to opt-in is a default change.
- **No error monitoring yet**, and no automated rollback beyond redeploy and forward-fix migrations.
- **Per-environment config** (`app_config.storage_public_base`) must be set after migrating a new environment, or media validation will reference the wrong bucket.
- **YouTube dependency.** Embeds can disappear or be restricted; the system degrades by marking tracks unavailable and keeping articles readable. Provider terms must be rechecked when the player UI changes.
- **Payments scope.** Only Plus subscriptions are live; author subscriptions, book checkout, tax, and payout need provider and legal review first.
- **Feature status guards cover inserts and content edits; reading is not switchable yet.**
- **Sign-up errors from the auth trigger surface as a generic failure.**

## 15. Decision log

| Decision | Why | Trade-off |
|---|---|---|
| Postgres enforces rights; app checks are UX | Clients can write some tables directly, and app bugs must not become data leaks | More SQL to write and test |
| Entitlements by feature key | Plans change without code changes; one resolver for RLS, RPC, and UI | Every feature needs a catalog entry and a DB row |
| Re-fetch from Stripe on every webhook | Idempotent and order-independent | One extra API call per event |
| Embed YouTube, store no audio | Avoids hosting copyrighted audio | Subject to provider policy and availability |
| TipTap JSON with our own renderer | No raw HTML, controlled theming, portable content | Custom nodes need renderer work |
| Color tokens instead of hex | Contrast and brand stay valid in both themes | Fewer choices for writers |
| Trending computed in Postgres | Close to the data, cheap, tunable in SQL | Algorithm changes ship as migrations |
| Service-role wrappers for anonymous actions | Stops forged anonymous calls from inflating counters | A second function layer to maintain |
| Middleware checks only session presence | Fast edge path with no database hit | Roles and features must be enforced again downstream |
| High-frequency jobs in `pg_cron`, not Vercel cron | Per-minute scheduling on any hosting tier | Cron setup lives in a snippet and needs a secret |
| HMAC-signed share URLs | Crawlers cannot authenticate | Secret management; unsigned means no Plus preview |
| Soft delete with a purge window | Recoverability and moderation evidence | Extra job and storage cleanup logic |
| Snapshot tests for privileges | Accidental grants fail CI | Intended changes need a reviewed snapshot update |
| One status table with DB guard triggers | One place to pause anything, enforced for direct API calls | Each new site switch needs a guard trigger |