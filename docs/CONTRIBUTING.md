# Contributing to Logify

Thanks for helping. This guide covers setup, conventions, and what CI expects. If you will touch the database, auth, or billing, read [`docs/architecture.md`](docs/architecture.md) first.

## Contents

[Ways to contribute](#ways-to-contribute) · [Setup](#setup) · [Workflow](#workflow) · [Definition of done](#definition-of-done) · [Code conventions](#code-conventions) · [Database changes](#database-changes) · [Common recipes](#common-recipes) · [Tests](#tests) · [Security](#security) · [Pull requests](#pull-requests) · [Releasing](#releasing)

## Ways to contribute

- **Report a bug** with steps to reproduce, expected and actual behavior, locale (`th` or `en`), theme, and browser.
- **Propose a feature** by describing the writer or reader problem first; check the [roadmap](README.md#roadmap) for overlap.
- **Improve docs and translations.** Every user-facing string needs Thai and English.
- **Fix a finding** from [`docs/test-findings.md`](docs/test-findings.md). Open items are marked and often have an `it.fails` test waiting to flip green.

## Setup

Requirements: Node 22, pnpm 12, Docker, and the [Supabase CLI](https://supabase.com/docs/guides/cli).

```bash
pnpm install
supabase start                                   # local Postgres + Auth; applies supabase/migrations
cp apps/web/.env.example apps/web/.env.local     # fill from `supabase status`, plus test keys
pnpm --filter ./apps/web dev
```

- Use **Stripe test mode** only. See [`docs/stripe-test-guide.md`](docs/stripe-test-guide.md) for checkout and cancellation locally.
- Reset the local database with `supabase db reset`. The DB tests connect to `postgresql://postgres:postgres@127.0.0.1:54322/postgres`.
- After migrating a new environment, set `app_config.storage_public_base` to that environment's storage URL.
- `scripts/` commands such as `pnpm embeds` read `.env` rather than `.env.local`.

## Workflow

1. Branch from `main` (`feat/...`, `fix/...`, `docs/...`).
2. Make a focused change. Keep refactors separate from behavior changes.
3. Run the checks below until green.
4. Open a pull request. CI must pass the single `ci-ok` check.
5. If a pull request changes the file layout, run `pnpm tree` at the repository root to refresh the tree in the README.

Commit messages: there is no enforced format. Short, imperative subjects that say *what and why* are preferred; [Conventional Commits](https://www.conventionalcommits.org/) is welcome if you like it.

### Checks to run

From `apps/web`:

```bash
pnpm typecheck
pnpm lint
pnpm test          # node + dom projects
pnpm test:db       # needs `supabase start`
pnpm security      # static audit; `security:db` adds live-DB checks
```

## Definition of done

- [ ] Typecheck, lint, tests, and build pass locally; DB tests pass if SQL changed
- [ ] New behavior has tests, including the **negative** case (what must *not* be allowed)
- [ ] Every new user-facing string exists in `th` and `en`
- [ ] UI checked in light and dark themes and on a narrow viewport
- [ ] New env variable? Added to `apps/web/.env.example`, the README table, and the dummy env list in `.github/workflows/ci.yml`
- [ ] New migration? Grants, RLS, and rate limits reviewed (see below); privilege snapshots updated and explained if they changed
- [ ] Docs updated when behavior, schema, or setup changed

## Code conventions

**Structure.** Code is organized by feature under `src/features/<name>/` with `components/`, `lib/` (actions, queries, pure helpers), and `types.ts`. Shared code goes in `src/components` or `src/lib`. Do not import another feature's internals; promote shared code to `src/lib`.

**Server and client.** Files used by middleware or client components must not import `server-only` modules; keep them pure (see `lib/auth/access.ts`, `lib/entitlements/catalog.ts`, `notifications/lib/registry.ts`). Never import the service-role client from client code.

**Features, not plans.** Never write `plan === 'creator_plus'`. Use `hasFeature`, `requireFeature`, `getCapabilities`, or the database `has_feature`.

**Access control.** Add one line to `ACCESS` in `lib/auth/access.ts` for a protected route. Pages that need a role or feature must also call the gate in the page or layout, since middleware only checks that a session exists.

**Types.** TypeScript is strict. Prefer exhaustive `Record<Union, ...>` maps (as with `FEATURE_ICON` and `NOTIF_REGISTRY`) so adding a union member is a compile error wherever something is missing.

**i18n.** Add strings to both languages under `lib/i18n/<domain>/`. `lib/i18n/parity.test.ts` fails if one is missing. Article content keeps the author's language.

**Styling.** Use theme tokens and CSS variables, never hard-coded hex, so both themes work. Writer-facing text colors come from the six tokens in `lib/palette.ts`, which must stay in sync with the `--c-*` variables in `globals.css`.

**Rich text.** Article content is TipTap JSON rendered by our renderer. Do not render user content as raw HTML.

**Accessibility.** Icon-only values need screen-reader text, sections need accessible names, and interactive elements need visible focus and keyboard support.

**Comments.** Explain *why*, especially for security and database decisions. Thai or English is fine; match the surrounding file.

## Database changes

All schema changes are versioned SQL in `supabase/migrations/`.

1. **Never edit an applied migration.** Add `YYYYMMDDHHMMSS_short_description.sql`.
2. **Grant explicitly.** New tables and functions are not exposed to `anon` or `authenticated` by default.
3. **Enable RLS** on every new table and write policies, or deliberately none and revoke client `SELECT`.
4. **`SECURITY DEFINER` functions** must set `search_path`, derive the user from `auth.uid()`, never trust a caller-supplied user id, and revoke `EXECUTE` from roles that should not call them.
5. **Anonymous or server-triggered actions** go through a `service_role`-only `*_svc` wrapper, not a public function.
6. **Abuse limits.** Add database rate limits for anything a user can trigger repeatedly (`_rl_over`).
7. **Notifications.** A new type needs a registry entry, th/en messages, and a trigger whose push delay equals `windowSec`.
8. Test with `supabase db reset`, then `pnpm test:db`.

Template:

```sql
-- 20261231000000_example.sql
-- Why this exists, and what must be applied before or after it.
begin;

create table public.example (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references public.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.example enable row level security;
revoke all on public.example from anon, authenticated;
grant select, insert on public.example to authenticated;

create policy example_read   on public.example for select using (owner_id = (select auth.uid()));
create policy example_insert on public.example for insert with check (owner_id = (select auth.uid()));

commit;
```

Privilege snapshot tests (`tests/db/__snapshots__/`) fail when the set of client-executable functions or client-writable tables changes. Review the diff; if the change is intended, update the snapshot in the same pull request and explain why.

## Common recipes

**Add a Plus feature.** Follow [Adding a feature](docs/architecture.md#64-adding-a-feature): migration rows, `catalog.ts`, icon, copy, group or `NOT_IN_COMPARISON`, and a database enforcement point.

**Add a notification type.** Registry entry, th/en messages, and a trigger calling `_notify_safe` with a matching delay. The registry test reads the SQL to check emitted types; today it reads only `20261124000000_notifications.sql`, so a type emitted from a newer migration requires extending that test to read all migrations or listing the type as app-emitted.

**Add a protected page.** Route under `(protected)`, one line in `ACCESS`, and a gate call in the page for role or feature rules.

**Add an environment variable.** `.env.example`, README table, dummy value in `ci.yml` (so `next build` passes), and Vercel for production.

## Tests

- **`node` and `dom` projects** (`pnpm test`): fast, no database. Co-locate tests next to the code (`foo.ts` and `foo.test.ts`). The timezone is pinned to `Asia/Bangkok`.
- **`db` project** (`pnpm test:db`): `tests/db/*.db.test.ts` against a real local Supabase, run serially. Use `_helpers.ts` and `_act.ts`. Cover both the allowed path and the denied path.
- **Names:** tests carry stable IDs in titles (`UT-PLF-04`, `DB-BOOK-10`); follow the pattern of the file you extend.
- **Coverage gates:** logic folders must stay at 80% lines, functions, and statements, and 75% branches.
- **Known gaps:** a test marked `it.fails` documents a real open finding. When you fix it, remove the marker and update [`docs/test-findings.md`](docs/test-findings.md).
- A security or RLS fix should land with a test that fails without it.

## Security

- Never commit secrets. `.env*` is ignored except `.env.example`; the audit scans tracked files for keys and JWTs.
- Never expose a server secret through `NEXT_PUBLIC_*`.
- **Report vulnerabilities privately** to the maintainer (use GitHub's private vulnerability reporting on the repository, or contact the maintainer directly) instead of opening a public issue.
- `pnpm security:ci` fails on high severity in CI. Changes to `scripts/security-audit.allow.json` need a short justification in the pull request.

## Pull requests

A good description covers what changed, why, how you tested it, and screenshots for UI changes in both themes and both locales. Call out any migration, new environment variable, or cron change so it can be applied to production in the right order.

Reviewers look for: database enforcement behind every app check, negative tests, grant and RLS hygiene, th/en parity, accessibility, and docs.

## Releasing

Merges to `main` that pass CI trigger CD: a migration dry run, an approval-gated migration step (only when migrations are pending), then a Vercel production build and deploy. Production variables live in Vercel; Supabase and Vercel credentials live in GitHub secrets. Roll back application code by redeploying a previous build; roll back schema with a forward migration, never by editing history.
