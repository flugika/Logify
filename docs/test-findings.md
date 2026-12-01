# Test findings (consolidated) — updated 29 Nov 2026

Convention: **Open** = DB/app differs from the rule in the test title (test is `it.fails` or red). **Closed** = fixed or disproved.

## Closed / resolved
| ID | What | How |
| --- | --- | --- |
| F-NEW-35 | `billing_revoke_period` "not in a migration" | Exists in the DB: `billing.db.test.ts` DB-BILL-18..22 run green against a freshly reset database. |
| (test bugs) | DB-BOOK-10/11, DB-SEC-17 | `as()` rolls back; side effects were checked after the rollback. Use `act()` (books) / one `as()` callback (sec-extra). |
| (test bug) | DB-BOOK-17 | Supabase forbids raw DELETE on `storage.objects`; test accepts "0 rows" or that error and checks the file still exists. |
| (test bug) | DB-NOTIF-14 | Rows share `now()` inside one transaction, order is undefined; compare unordered. |
| (test bug) | DB-REP-15 | Fixtures counted toward the 3-reports-per-author-per-day limit; fixtures are now created 45 days ago. |
| (test bug) | plans.test.ts | Mocked `./options` with old keys (`monthly`/`yearly`); now uses the real `PLAN_OPTIONS` / `LOOKUP`. |

## Fixed by migration `20261129000000_test_findings_fixes.sql` (run `supabase db reset`; tests already flipped)
- F-B8-01 support_events: the append-only trigger now lets the FK action actor_id -> null through (DB-SUP-43).
- F-B8-05 save_share_preset: `btrim(left(...))` (DB-SHR-11b).
- F-B8-06 purgeable_articles: `order by deleted_at` (DB-ART-21).

## Open
| ID | Sev | Finding | Test | Suggested fix |
| --- | --- | --- | --- | --- |
| F-B5-04 | P3 | After `record_view_svc(userA)` returns, `auth.uid()` is still userA for the rest of the transaction (`_as_user` is never restored). Harmless via PostgREST (1 RPC per tx), wrong for any SQL caller chaining `*_svc` calls. | DB-SEC-03 (`it.fails`) | Restore the previous `request.jwt.claims` at the end of each `*_svc` wrapper. |
| F-B8-02 | P3 | `share_rate_hit` returns 0 ("allowed") for malformed key/limit/window: a caller bug silently disables the limiter. | DB-SHR-04 (documents the behaviour) | Fail closed, or validate in the server route. |
| F-NEW-18 | P1 (**confirmed**) | Articles of a soft-deleted user (`users.deleted_at`) are still readable by anon and other users (the profile row itself is hidden, DB-PROF-04). | DB-PROF-05 (`it.fails`) | Add `author.deleted_at is null` to the article read policy or hide articles in the account-deletion flow. |
| F-B8-04 | P2 | `articles_guard` rejects empty text on UPDATE (DB-ART-02) but an INSERT as `published` with empty `plain_text` is accepted. | DB-ART-01b (`it.fails`) | Check why the INSERT path skips `empty_content` (another trigger rewriting `plain_text`, or a later migration replacing the function). |
| F-B9-01 | P4 | `use-volume.ts`: when `localStorage.setItem` throws (Safari private mode / quota), the next read sees `getItem() === null` and resets to the default, so the slider snaps back to 80 although the code comment promises the in-memory value. | UT-VOL-08 (`it.fails`) | In `read()`, keep `cache` when storage returns null but `write()` just set `raw` in memory (e.g. skip the reset when `raw` was written by this tab). |
| F-B9-02 | P3 | `useNotifications.markRead`: `was` is assigned inside the `setItems` updater (run later by React) but read right after, so the unread badge is not lowered until the realtime refresh arrives (~400 ms). | UT-UNT-09b (`it.fails`) | Find the item in `items` first: `const target = items.find(n => n.id === id); if (target && !target.read) setUnread(u => Math.max(0, u - 1))`. |
| F-B8-03 | P3 | `admin_save_clip` accepts a 100 s hook (a table CHECK `clip_len` only rejects very short ones, e.g. 1 ms); the 5–60 s rule (hook-limits.ts) is not enforced upper-bound by the DB. | DB-MUS-22, DB-INT-06 (also: clips longer than the track are refused, "clip exceeds track duration") | Enforce in SQL if the rule is real. |

## Decisions needed (product owner)
- **DB-REP-02**: `authenticated` has table-level SELECT on `reports` (policy `reports_read`, see DB-SEC-15). The test now checks that RLS limits rows to the reporter. If the intent is "no direct reads", revoke SELECT in a migration and restore the original assertion.
- Appendix questions 5 and 7 of the plan (prices / grace / refund, account-deletion policy): DB-PROF-04/05 assume a soft-deleted user's profile and articles are hidden from anon and other users.

## Notes from the first run of the batch-8 files
- `articles_publish_needs_ownership` is a table CHECK (23514), so legacy published rows without ownership cannot exist (DB-ART-05 documents it).
- `track_status` has no `pending` value; music fixtures need a track duration (set from the `*duration*` column).

## If something else goes red
`support`, `profile`, `articles`, `share`, `music` `.db.test.ts`. Red = read the message: either the test guessed a column/enum wrong (music fixtures are generated from `information_schema`, see the header of `music.db.test.ts`) or it is a finding; then switch to `it.fails` and add a row above.

## Batch 9 (unit / hook tests)
New: nav, palette, fuzzy, taxonomy, data (barrel), use-fuzzy, use-dropdown-presence, og/fonts, og/logo-full (src/lib); coverPalette; useNotifications; useProfileForm; use-volume; use-url-query; use-ambient-follow; use-vinyl-player; use-youtube-clip; yt-api; wave-mask; youtube-meta. The hook tests are `.test.tsx` so they run in the `dom` project.
