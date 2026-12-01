# Logify — Test Plan (Vitest + Playwright)

*v1.8 · 30 พ.ย. 2026 · มุมมอง Senior Dev / QA / UX Engineer · ออกแบบให้ AI หรือ Dev คนอื่นหยิบไปเขียนเทสต์ต่อได้ทันที*

> **v1.8** — อ่านซอร์ส/SQL เพิ่ม: `trg_rate_limit`, `submit_music_suggestion`, `handle_new_user` (terms), `engagement_rate_limit.sql`, `engagement.db.test.ts`, `ThemeFavicon`, `ThemeToggle`, `lib/i18n/{index,t}.ts`, `auth/callback/route.test.ts` · ผล `psql` บน DB local: `trg_rate_limit` ผูก 6 ตาราง และ `check_rate_limit` มีจริง · เพิ่มเทสต์ **batch8** 9 ไฟล์ (§15.3) และ **F-NEW-42..50** · แก้ตารางเสีย 3 แถวใน §4.4 และจุดล้าสมัยใน §3.1, §7.5, §10.4, PLUS-05, §14.1, §15 ข้อ 5, §16.2, ภาคผนวก · *batch8 รันกับ stub/DB จำลองเท่านั้น ยังไม่ได้รันใน repo จริง*
>
> **v1.7** — **P0 audit Stripe webhook** (อ่าน `webhook.ts`, `route.ts`, เทสต์เดิม 2 ไฟล์, `billing_stripe.sql`, guide, `package.json`, vitest config/setup/mock) · §7.1 เขียนใหม่ให้ตรง **ID และดีไซน์จริงใน repo** (ซิงก์จากสถานะล่าสุดของ Stripe ไม่ใช่ `invoice.*`) · เพิ่ม **F-NEW-35..41** (สำคัญสุด: `billing_revoke_period` ไม่อยู่ใน migration ที่เห็น) · เทสต์เพิ่ม 17 ข้อ (`webhook.gaps.test.ts`, `route.gaps.test.ts`) รันผ่านใน scratch (stub `options/customer/service-client/stripe`) · ตอบภาคผนวก ข้อ 1/2/3/7 จาก `package.json` (Tiptap, Next 15, Turnstile, Vitest 5)
>
> **v1.6** — เทียบแผนกับ tree จริง: ไฟล์เทสต์ 19 ไฟล์ที่ v1.5 ว่า "ยังไม่มี" **มีใน repo แล้ว**; `subscription/lib` ×13 + stripe webhook มีเทสต์แล้วเช่นกัน (WP-11 → "ตรวจ+เติมช่องว่าง") · **ยังไม่มีเลย**: component tests, Playwright/E2E, factories/fixtures/utils, i18n parity, DB tests ของ articles/music/support/profile/share · เพิ่ม **§14.1** (สถานะจริง · ลำดับงานถัดไป · รายการไฟล์ที่ต้องส่ง) · แก้ §0 (สถานะ), §3.2 (`vitest.config.mts`), §13.2 (reports/notifications), หัวข้อ 15.2, ภาคผนวก ข้อ 2 · *ไม่เห็นเนื้อหา/ผลรันของเทสต์ที่มีอยู่ — "มีไฟล์" ≠ ครอบคลุม*
>
> **v1.5** — อ่านซอร์สเพิ่ม 19 ไฟล์ที่ **ยังไม่มีเทสต์ใน repo**: `support/lib` ×3, `music/lib` ×4 (admin, queries, daily-vinyl, hook-limits), `profile/lib` ×9 (รวม `share-card.tsx`), `articles/lib` ×3 (queries, cover, mood-palette) · เพิ่ม **F-NEW-15..34** (§15.1) + **§15.2 สเปกเทสต์ที่เขียนจากซอร์สจริง** · ปรับ WP-16(ใหม่)/21/22/23/30 · **นอกขอบเขตแผนนี้: `notifications/lib`, `reports/lib` (AI อีกตัวรับผิดชอบ)** · ยังไม่ได้ตรวจ: ชุด P0 Stripe/Share (รอไฟล์)
>
> **v1.4** — ตรวจ `index.test.ts`, `catalog.test.ts`, `entitlements_core.sql`, `session.ts` · ปิด F-NEW-11, ยืนยัน F-NEW-12, ลด F-NEW-14 · แก้ DB-ENT-05/10/12/13/14 ให้ตรง resolver จริง (+15/16) · §15 ข้อ 5 แก้แล้ว · **ยึด ID เทสต์ที่ใช้ใน repo** (`IT-ENT-*`, `UT-ENT-12..19`) แทนตาราง 4.4.2
>
> **v1.3** — ตรวจกับซอร์ส `lib/entitlements/index.ts` + `catalog.ts` · **เขียน §4.4 ใหม่**: logic สิทธิ์ทั้งหมด (subscription/grace/override) อยู่ใน RPC `my_entitlements()` ที่ DB ไม่ใช่ใน TS → UT-ENT-01..11 เดิมย้ายไปเป็น DB-ENT (§10.4) · เพิ่ม F-NEW-11..14 (§15.1) · แยก WP-10 เป็น 10a/10b
>
> **v1.2** — ตรวจกับซอร์สเพิ่ม: `middleware.ts`, `lib/auth/access.ts`, `lib/auth/safe-next.ts`, `trend.test.ts` · แก้ §8.1 แถว 05/07/08 · เพิ่ม F-NEW-08..10 (ดู §15.1)
>
> **v1.1 (QA review)** — ยืนยันกับซอร์สจริงแล้ว 1 ไฟล์: `features/articles/lib/actions.ts` (§5.2 เขียนใหม่ให้ตรงโค้ด + พบ 7 ข้อสังเกต F-NEW-01..07 ใน §15.1) · เพิ่ม `db` project ใน §3.2 · แก้คำผิด/ประโยคเพี้ยนหลายจุด · ส่วนอื่นยังเป็นสมมติฐานเหมือนเดิม

## 0. อ่านก่อน: กติกาสำหรับ AI / Dev ที่รับช่วงต่อ

**ที่มาของเอกสาร** — จัดทำจาก (1) โครงสร้างไฟล์ `apps/web` + `supabase/migrations` และ (2) DB schema เท่านั้น **ยังไม่ได้อ่านซอร์สโค้ดจริงเกือบทั้งหมด** ดังนั้นชื่อฟังก์ชัน, signature และพฤติกรรมในเอกสารนี้เป็น *สมมติฐานจากชื่อไฟล์และ constraint ใน DB* ให้ถือเป็น "spec ที่ควรเป็น" ไม่ใช่ "สิ่งที่โค้ดเป็นอยู่"

**สถานะการยืนยันกับซอร์ส** (อัปเดตทุกครั้งที่ตรวจไฟล์ใหม่):

| ไฟล์ | สถานะ | หมายเหตุ |
| --- | --- | --- |
| `features/articles/lib/actions.ts` | ✅ ตรวจกับโค้ดจริงแล้ว (v1.1) | §5.2 ตรงโค้ด; เทสต์ `actions.test.ts` rev 2 ยัง **ไม่ได้รันใน repo จริง** |
| `middleware.ts` | ✅ (v1.2) | `middleware.test.ts` รันแล้ว เขียว (รวม `it.fails` 5 ตัว) ใน scratch project ด้วย Next 15 + vitest 3 จริง |
| `lib/auth/access.ts` | ✅ (v1.2) | เพิ่ม `access.test.ts` (UT-ACCESS-01..08) — ที่มาของไฟล์ที่ middleware test อ้างว่า "tested with access.ts" แต่ยังไม่มี |
| `lib/auth/safe-next.ts` | ✅ (v1.2) | `safe-next.test.ts` ครบและเขียว; หมายเหตุ F-01/02 แก้แล้ว |
| `lib/entitlements/index.ts` | ✅ (v1.3) | อ่านซอร์สแล้ว ยังไม่ได้รันเทสต์; ใน tree มี `index.test.ts`/`catalog.test.ts` อยู่แล้ว **ยังไม่ได้ตรวจเนื้อหา** — ต้องเทียบกับ §4.4 ใหม่ |
| `lib/entitlements/catalog.ts` | ✅ (v1.3) | บริสุทธิ์ (ไม่ import server-only) ตามคอมเมนต์ |
| `features/articles/lib/trend.ts` | ⚠️ ตรวจเฉพาะเทสต์ | ยังไม่ได้เห็นซอร์ส |
| `support/lib/{actions,admin-actions,queries}.ts` | ✅ (v1.5) | อ่านซอร์สแล้ว; (v1.6) **เทสต์มีใน repo แล้ว — ยังไม่ตรวจเนื้อหา** → §15.2 IT-SUP/IT-SUPA · ยังไม่เห็น `support.sql`, `support/types.ts` |
| `music/lib/{admin,queries,daily-vinyl,hook-limits}.ts` | ✅ (v1.5) | → §15.2 IT-MUSA/MUSQ/VINYL · ยังไม่เห็น SQL ของ hook/clip rules |
| `profile/lib/{queries,actions,profile-form,profile-mapper,social,stats,theme-clip,profile-image,share-card}` | ✅ (v1.5) | → §15.2 UT-PSTAT/SOC/IMG…, IT-PQ, OGC-PROF · ยังไม่เห็น trigger `users_links_t` / `profile_image.sql` |
| `articles/lib/{queries,cover,mood-palette}.ts` | ✅ (v1.5) | → §15.2 IT-ARTQ, UT-COVER, UT-MPAL · ต้องใช้ `lib/palette.ts` ตรวจ parity |
| `subscription/lib/*` + `api/stripe/webhook` | ⚠️ (v1.6) | **มีเทสต์ใน repo แล้ว แต่ยังไม่เคยอ่านซอร์ส/เทสต์** → WP-11 = audit |
| `trg_rate_limit` / `submit_music_suggestion` (SQL) | ✅ (v1.8) | อ่านซอร์สแล้ว · **ยังไม่เห็นตัว `check_rate_limit`, `is_moderator`, อาร์กิวเมนต์ของ trigger** → `rate-limit-triggers.db.test.ts`, `music-suggestion.db.test.ts` |
| `handle_new_user` + `terms_version` (SQL) | ✅ (v1.8) | → `terms.db.test.ts` |
| `engagement_rate_limit.sql` + `engagement.db.test.ts` | ✅ (v1.8) | like/follow ต่อนาที มีแล้ว (DB-ENG-05/09) → ส่วนที่ขาดอยู่ใน `engagement-limits.db.test.ts` |
| `ThemeFavicon.tsx`, `ThemeToggle.tsx`, `lib/i18n/{index,t}.ts` | ✅ (v1.8) | → CT-FAVICON, CT-THEME, UT-I18N · ยังไม่เห็น dictionary รายตัว |
| `legal/content.ts`, `favicon.ico/route.ts` | ⚠️ (v1.8) | **ยังไม่เห็นซอร์ส** เทสต์เขียนจากคำอธิบายพฤติกรรม ต้องยืนยันตอนรัน |
| ไฟล์อื่นทั้งหมด | ⚠️ สมมติฐาน | ต้องอ่านซอร์สก่อนเขียนเทสต์ตามกติกาข้อ 1 |

**กติกา (บังคับ)**

1. **อ่านซอร์สจริงก่อนเขียนเทสต์ทุกไฟล์** ถ้าพฤติกรรมจริงต่างจากแผน → ให้เทสต์ตาม business rule ที่ถูกต้อง ถ้าโค้ดผิดให้ใช้ `test.fails` / `test.fixme` + เขียนบันทึกใน `docs/test-findings.md` อย่าแก้เทสต์ให้ผ่านเฉยๆ
2. โครงเทสต์แบบ Arrange-Act-Assert, **1 test = 1 พฤติกรรม**, ชื่อเป็นประโยคพฤติกรรม เช่น `rejects slug longer than 80 chars`
3. **Mock เฉพาะ boundary**: network, DB (Supabase), Stripe, web-push, YouTube API, เวลา, random, Next runtime (`next/headers`, `next/navigation`, `server-only`) — ห้าม mock โค้ดที่กำลังทดสอบ
4. **Deterministic**: ใช้ `vi.useFakeTimers()` + `vi.setSystemTime()` ตรึง timezone เป็น `Asia/Bangkok` (`TZ=Asia/Bangkok`) และเทสต์ boundary UTC ด้วย
5. **ห้ามแก้ production code** เพื่อให้เทสต์ง่าย ยกเว้นเพิ่ม `data-testid` / export ฟังก์ชัน pure (ระบุใน PR แยกบรรทัด)
6. **ข้อมูลทดสอบต้องมี Thai + English + emoji + ข้อความผสม** เสมอ เพราะ product นี้เป็น th/en (default `th`) และ slug รองรับอักษรไทย
7. **Test ID**: `<LAYER>-<MODULE>-<NN>` — `UT` unit, `CT` component, `IT` integration (route/action), `DB` database/RLS, `E2E`, `A11Y`, `SEC`, `PERF` เช่น `UT-SLUG-03`
8. **Priority**: **P0** = เงิน/ความปลอดภัย/ข้อมูลรั่ว (ต้องผ่านก่อน release) · **P1** = flow หลักที่ผู้ใช้ทำทุกวัน · **P2** = ฟีเจอร์รอง · **P3** = polish/edge
9. **Definition of Done ต่อไฟล์เทสต์**: ผ่านใน CI 3 รอบติด, ไม่มี `.only`/`.skip` ที่ไม่มีเหตุผล, ครอบคลุม happy path + error path + boundary, branch coverage ไฟล์นั้น ≥ 90% (P0) / ≥ 80% (อื่นๆ)

## 1. ภาพรวมระบบ (inferred)

**Stack ที่อนุมานได้**: Next.js App Router (`middleware.ts`, route groups `(auth) (protected) (public)`, dynamic `[locale]`), TypeScript, Tailwind, Supabase (Postgres + RLS + Auth + Storage + RPC), Stripe (subscription "Plus"), Web Push (VAPID) + Vercel Cron, YouTube IFrame API สำหรับ "hook" เพลงประกอบบทความ, rich-text editor ที่เก็บเป็น JSON (`articles.content` = `{type:"doc",content:[]}` สไตล์ Tiptap/ProseMirror), i18n เขียนเองใน `lib/i18n` (th/en), Captcha ใน auth

**แนวคิดผลิตภัณฑ์**: แพลตฟอร์มเขียน/อ่านบทความที่จับคู่ "อารมณ์ (mood: valence/arousal)" + "เพลง (clip)" + "หนังสือ (books)" มี feed แบบ personalization, share card หลายสไตล์, ระบบสมาชิก Plus, แจ้งเตือน, รายงาน/ซัพพอร์ต, หลังบ้านสำหรับ staff

### 1.1 แผนที่ Domain และความเสี่ยง

| Domain | โฟลเดอร์หลัก | Risk | เหตุผล |
| --- | --- | --- | --- |
| Billing / Subscription | `features/subscription`, `api/stripe/webhook` | **P0** | เงิน, idempotency, สถานะ plan ผิด = เสียรายได้/ให้ฟรี |
| Entitlements | `lib/entitlements`, `features/subscription/lib/limits.ts` | **P0** | gate ฟีเจอร์ Plus ทั้งระบบ |
| Auth + Middleware + Guards | `features/auth`, `lib/auth`, `middleware.ts` | **P0** | open redirect, หน้าที่ต้อง login, admin guard |
| DB / RLS / RPC grants | `supabase/migrations` (มี sec\_p1–p3) | **P0** | ข้อมูลรั่ว, privilege escalation |
| Share (sign/links/entitlement) | `features/articles/lib/share` | **P0/P1** | HMAC signature, rate limit, Plus gate |
| Cron endpoints | `api/cron/*` | **P0** | ต้องมี auth, ห้ามถูกเรียกจากภายนอก |
| Articles (write/publish/draft) | `features/articles` | **P1** | core value, publish guard, content size |
| Image upload | `lib/images/upload.ts`, ProfileImageEditor | **P1** | mime spoofing, ขนาด, path |
| Music (clip/hook/suggest/admin) | `features/music` | **P1** | YouTube parsing/embeddable/availability |
| Engagement / View tracking | `features/engagement`, `article-view` | **P1** | counter ถูกต้อง, rate limit, anti-abuse |
| Reports / Support | `features/reports`, `features/support` | **P1** | abuse guard, workflow staff |
| Notifications / Push | `features/notifications` | **P1/P2** | grouping, prefs, dispatch |
| Profile / Follow | `features/profile` | **P2** | validation, username cooldown |
| Reading profile / For You | `features/reading` | **P2** | personalize, reset |
| Books | `features/books` | **P2** | domain whitelist ของ buy links |
| Legal / Terms gate | `features/legal` | **P2** | terms\_version |
| i18n / Theme / Layout | `lib/i18n`, `components/*` | **P2/P3** | key parity, a11y, responsive |

## 2. กลยุทธ์การทดสอบ (Test Pyramid)

| ชั้น | เครื่องมือ | สัดส่วนเป้าหมาย | ทดสอบอะไร | Mock อะไร |
| --- | --- | --- | --- | --- |
| Unit | Vitest (node) | \~55% | pure function, validators, mappers, calculators | เวลา, random |
| Integration (server) | Vitest (node) | \~15% | server actions, route handlers, webhook, middleware | Supabase client, Stripe SDK, fetch |
| Component | Vitest (jsdom) + Testing Library + user-event | \~15% | UI logic, form, a11y role, state | Next router, server actions, audio/YT |
| DB / RLS | Vitest + local Supabase (หรือ pgTAP) | \~5% | policy, trigger, RPC, constraint, rate-limit | ไม่ mock (DB จริงใน docker) |
| E2E | Playwright | \~10% | user journey จริงทั้ง stack | YouTube, Stripe Checkout redirect, Captcha, push |
| Non-functional | Playwright + axe + Lighthouse CI | — | a11y, responsive, perf, visual | — |

**หลักคิด**: เอา logic ลง unit ให้มากที่สุดเพราะเร็วและ debug ง่าย, E2E ใช้ยืนยัน "ต่อกันได้จริง" เฉพาะ journey สำคัญ ไม่ใช้ E2E เพื่อทดสอบ validation ทุกแบบ

## 3. Setup และ Convention

### 3.1 โครงสร้างไฟล์เทสต์

```
apps/web/
├─ vitest.config.mts         # projects: node + dom + db
├─ vitest.setup.ts           # jest-dom, fake env, polyfills
├─ playwright.config.ts
├─ tests/
│  ├─ factories/             # makeUser, makeArticle, makePlan, makeStripeEvent ...
│  ├─ mocks/                 # supabase.ts (chainable builder), next.ts, stripe.ts, youtube.ts, web-push.ts
│  ├─ fixtures/              # tiptap docs (th/en/mixed), stripe event JSON, YouTube oEmbed JSON
│  └─ utils/render.tsx       # render() พร้อม I18nProvider + Theme
├─ e2e/
│  ├─ fixtures/              # auth.setup.ts, roles.ts (guest/user/plus/staff), db.ts (seed/cleanup)
│  ├─ pages/                 # Page Objects
│  └─ specs/                 # *.spec.ts แยกตาม domain
└─ src/**/*.test.ts(x)       # co-located กับซอร์ส (unit/component/integration)
```

### 3.2 Vitest config (แนวทาง)

```ts
// apps/web/vitest.config.mts  (v1.6: repo ใช้นามสกุล .mts)
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'

export default defineConfig({
  plugins: [react(), tsconfigPaths()],
  test: {
    setupFiles: ['./vitest.setup.ts'],
    restoreMocks: true, // ระวัง: ต้อง reset implementation ของ vi.fn() ใน beforeEach เองเสมอ
    projects: [
      { extends: true, test: { name: 'node', environment: 'node',
        include: ['src/**/*.test.ts'] } }, // src/app/api/** อยู่ใน src/** อยู่แล้ว
      { extends: true, test: { name: 'dom', environment: 'jsdom',
        include: ['src/**/*.test.tsx'] } },
      // §10: DB/RLS ใช้ Supabase local จริง — แชร์ DB จึงรันทีละไฟล์
      { extends: true, test: { name: 'db', environment: 'node', pool: 'forks',
        fileParallelism: false, include: ['tests/db/**/*.test.ts'], testTimeout: 30_000 } },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      exclude: ['src/**/*.d.ts', 'src/**/types.ts', 'src/lib/i18n/**/*dict*'],
      thresholds: { lines: 80, branches: 75, functions: 80 },
    },
  },
})
```

สิ่งที่ต้อง mock ใน `vitest.setup.ts`: `server-only` (no-op), `next/navigation` (`redirect` ให้ throw เหมือนจริง, `notFound`, `useRouter`, `usePathname`, `useSearchParams`), `next/headers` (`cookies`, `headers`), `next/cache` (`revalidatePath`, `revalidateTag` เป็น spy), `matchMedia`, `IntersectionObserver`, `ResizeObserver`, `HTMLMediaElement.play`, `canvas.getContext`

**Supabase mock**: สร้าง chainable builder (`from().select().eq().maybeSingle()`) ที่ตอบตาม script ต่อ test และ assert ว่าถูกเรียกด้วย filter ที่ถูกต้อง (เช่น `deleted_at is null`, `status = published`) — ห้าม assert แค่ว่า "ถูกเรียก"

### 3.3 Playwright config (แนวทาง)

- `projects`: `setup` → `chromium`, `firefox`, `webkit`, `mobile-chrome` (Pixel 7), `mobile-safari` (iPhone 13) — P0/P1 ทุก browser, P2 chromium + mobile
- `use`: `baseURL`, `locale: 'th-TH'`, `timezoneId: 'Asia/Bangkok'`, `trace: 'on-first-retry'`, `video: 'retain-on-failure'`
- **Auth ด้วย `storageState` แยก role**: `guest`, `user`, `author`, `plus`, `staff` (admin/moderator) สร้างครั้งเดียวใน `auth.setup.ts` ผ่าน Supabase admin API ไม่ล็อกอินผ่าน UI ทุกเทสต์
- `webServer`: `next build && next start` ใน CI (ไม่ใช้ dev server เพราะ hydration/timing ต่างจาก prod)
- **DB**: `supabase start` local + apply migrations + `seed.sql` + seed เฉพาะ E2E (prefix `e2e_`) แล้ว cleanup หลังรัน, **ห้ามชี้ไป production**
- **External ที่ต้องควบคุม**: YouTube (`page.route` ตอบ oEmbed/Data API + stub `YT.Player`), Stripe (ใช้ Test mode + Stripe CLI `stripe listen` forward webhook; ส่วน Checkout hosted page ให้ assert แค่ redirect URL แล้ว trigger webhook เอง), Captcha (ใช้ test site key ที่ผ่านเสมอ), Web Push (stub `PushManager`/`Notification.permission`)
- **เสถียรภาพ**: ใช้ `getByRole`/`getByLabel` ก่อน `data-testid`, ห้าม `waitForTimeout`, ใช้ `expect.poll`/web-first assertion, `retries: 2` ใน CI, quarantine tag `@flaky` ห้ามเกิน 2 สัปดาห์
- **Tag**: `@smoke` (รันทุก PR ≤ 5 นาที), `@p0`, `@regression`, `@a11y`, `@visual`, `@mobile`

## 4. Unit Test — Core `src/lib` (Vitest, node)

> รูปแบบตาราง: **ID · กรณีทดสอบ · ผลที่คาดหวัง · Pri**. คำว่า "DB regex" หมายถึง CHECK constraint ใน schema ซึ่งเป็น source of truth ของกฎที่ client ต้องประกันก่อนส่ง

### 4.1 `lib/slug.ts` (สำคัญมากเพราะรองรับไทย)

| ID | Case | Expected | Pri |
| --- | --- | --- | --- |
| UT-SLUG-01 | `"Hello World"` | `hello-world` | P1 |
| UT-SLUG-02 | ไทยล้วน `"สวัสดีชาวโลก"` | คงอักษรไทย, ผ่าน DB regex `^[a-z0-9\u0E00-\u0E7F]+(-[a-z0-9\u0E00-\u0E7F]+)*$` | P0 |
| UT-SLUG-03 | วรรณยุกต์/สระบน-ล่าง (`น้ำ`, `ปี่`, `กิน`) | ไม่ถูกลบทิ้ง (U+0E31, 0E34–0E3A, 0E47–0E4E) | P0 |
| UT-SLUG-04 | input เป็น NFD | output เป็น NFC (DB: `slug = NORMALIZE(slug, NFC)`) | P0 |
| UT-SLUG-05 | ผสม `"รีวิว iPhone 16 Pro!!"` | `รีวิว-iphone-16-pro` | P1 |
| UT-SLUG-06 | emoji, ZWJ, zero-width space, เครื่องหมายพิเศษ | ถูกลบ, ไม่เหลืออักขระนอก regex | P1 |
| UT-SLUG-07 | เว้นวรรค/ขีดซ้ำหลายตัว, ขีดหัว-ท้าย | collapse เหลือ 1 ขีด, ไม่ขึ้น/ลงท้ายด้วย `-` | P1 |
| UT-SLUG-08 | ยาว > 80 | ≤ 80, ไม่ลงท้าย `-`, **ไม่ตัดกลาง grapheme** (สระ/วรรณยุกต์ไม่ลอย) | P0 |
| UT-SLUG-09 | เฉพาะสัญลักษณ์ / ว่าง | fallback ไม่ว่าง (DB min length 1) | P0 |
| UT-SLUG-10 | ชนกับ slug ที่มีแล้ว | ต่อ suffix (`-2`/short id) และยัง ≤ 80 | P1 |
| UT-SLUG-11 | เลขไทย `๑๒๓` | คงไว้ (อยู่ในช่วง 0E00–0E7F) | P2 |
| UT-SLUG-12 | idempotent `slug(slug(x))===slug(x)` + **property-based (fast-check)**: ทุก string สุ่ม → ผ่าน DB regex เสมอ | ผ่าน | P0 |

### 4.2 Utility อื่นๆ

| ไฟล์ | เคสหลักที่ต้องครอบ (ID prefix `UT-<NAME>-nn`) |
| --- | --- |
| `plain-text.ts` (**PLAIN**) | doc ว่าง → `""`; paragraph/heading/list/blockquote/codeBlock ซ้อนกัน; hardBreak → ช่องว่าง; marks (bold/link) ไม่ทำให้ตัวอักษรหาย; node ที่ไม่รู้จักไม่ throw; image/embed node ไม่เป็นข้อความ; ไทยไม่มีวรรคแล้วไม่พัง; doc ใหญ่ 500KB ไม่ stack overflow/ช้าเกิน 200ms; input null/undefined/malformed ไม่พัง |
| word count / reading minutes (อยู่ใน plain-text หรือ editor) (**WC**) | ไทยไม่แบ่งคำด้วยวรรค → ต้องใช้ `Intl.Segmenter('th')` หรือสูตรประมาณจากจำนวนอักษร; ผสม th/en; `reading_minutes` ≥ 1 (DB default 1, smallint); `word_count` ≥ 0 |
| `drop-cap.ts` (**DROP**) | พยัญชนะไทยตัวแรก; นำหน้าด้วย `เ แ โ ใ ไ` (ต้องเอาตัวที่ตามมาด้วย ไม่ใช่แค่สระ); สระบน/วรรณยุกต์ต้องติดไปด้วย; เปิดด้วยประกาศ/เลข/emoji/เครื่องหมายคำพูด → ข้ามหรือใช้ตัวถัดไปตาม spec; สตริงว่าง → null |
| `fuzzy.ts` / `use-fuzzy.ts` (**FUZ**) | query ว่าง → คืนทั้งหมด/ว่าง (ตาม spec); typo 1 ตัวอักษรยังเจอ; ไทย/อังกฤษ case-insensitive; อักขระ regex (`( [ * +`) ไม่ทำให้ throw; ranking คำตรงตัวอยู่บนสุด; hook debounce (fake timers); cleanup เมื่อ unmount |
| `search.ts` (**SRCH**) | **sanitize ก่อนสร้าง filter**: `%`, `_`, `\`, `,`, `(`, `)`, `.` ใน query ไม่ทำให้ PostgREST `.or()` แตก/inject; trim + จำกัดความยาว; ไทย/emoji; query เป็นช่องว่าง → ไม่ยิง DB (**P0** เรื่อง injection) |
| `daily.ts` (**DAILY**) | วันเดียวกัน → ผลเดิม; รอยต่อ 23:59:59 กับ 00:00:00 ของ **สอง timezone** (Bangkok vs UTC — DB `day` ใช้ UTC; ต้องรู้ว่าตัวไหนเป็นมาตรฐานและสอดคล้องกัน); ค่าที่ไม่คงที่ข้ามวัน; array ว่าง → null |
| `palette.ts` (**PAL**) | คืน hex/hsl ถูกรูปแบบ; token ไม่รู้จัก → fallback `accent`; deterministic; **contrast ratio** ของตัวอักษรบนสีพื้น ≥ 4.5:1 (light + dark) ทุก token |
| `taxonomy.ts` (**TAX**) | lookup category/mood ด้วย slug/id; ชื่อ th/en ตาม locale; `is_active=false` ถูกกรอง; valence/arousal อยู่ใน \[-1,1\] (DB CHECK) |
| `nav.ts` (**NAV**) | รายการเมนูแตกต่างตาม guest / user / staff; href มี locale prefix; active-state match แบบ prefix (`/books/new` active ที่ `/books`) |

### 4.3 Auth — `lib/auth/*` (**P0**)

**`safe-next.ts` (UT-NEXT)** — ตัวกัน open redirect เทสต์แบบ `it.each`

| อินพุต | ผล |
| --- | --- |
| `/me`, `/th/write?x=1`, `/a/สวัสดี` | ผ่าน (คงค่า) |
| `https://evil.com`, `http://evil.com` | ปฏิเสธ → default (`/`) |
| `//evil.com`, `///evil.com`, `/\evil.com`, `\\evil.com` | ปฏิเสธ |
| `javascript:alert(1)`, `data:text/html,..`, `vbscript:` | ปฏิเสธ |
| `%2F%2Fevil.com`, `/%2Fevil.com`, `/%5Cevil.com` (encoded) | ปฏิเสธ (decode แล้วตรวจด้วย) |
| `/\t/evil.com`, `/\n/evil.com`, `  //evil.com ` (ช่องว่าง/ตัวควบคุมนำหน้า) | ปฏิเสธ |
| `null`, `undefined`, `""`, array (`?next=a&next=b`), ยาว > 2000 | default |
| `/login` / `/signup` (วนลูป) | default (ตาม spec) |

**`session.ts` / `guards.ts` / `access.ts` (UT-GUARD)**: ไม่มี session → redirect `/login?next=<เพจเดิม, encode แล้ว>`; session แต่ `users.deleted_at != null` → ถือว่าไม่มีสิทธิ์; role `user` เข้า `/admin/*` → ปฏิเสธ; role staff (ตาม enum `user_role` จริง) ผ่าน; role ที่ไม่รู้จัก → deny-by-default; `getUser()` error/timeout → ไม่เปิดสิทธิ์ (fail closed); `staff-badges.ts` แสดง badge เฉพาะ staff

### 4.4 Entitlements — `lib/entitlements/*` (UT-ENT + DB-ENT, **P0**)

**สถาปัตยกรรมจริง (v1.3, จากซอร์ส)**: TS ไม่ได้คำนวณสิทธิ์เอง — `getEntitlements()` เรียก RPC `my_entitlements()` (ใช้ `auth.uid()` ใน DB) แล้วคืน `{ plan, features: { [key]: { enabled, value } } }` · ดังนั้น **กฎ subscription/grace/override/หลาย sub ต้องเทสต์ที่ DB (DB-ENT, §10.4)** ส่วน unit test ฝั่ง TS ตรวจแค่ "การแปลงผลจาก RPC + fail closed + helper"

กฎจาก schema (สำหรับ DB-ENT): `plans` → `plan_features(enabled,value)` → `features(value_type: boolean|limit|config)` + `user_entitlement_overrides(enabled,value,expires_at)` + `subscriptions(status,current_period_end,cancel_at_period_end,grace_until)`

#### 4.4.1 DB-ENT — เรียก `my_entitlements()` ด้วย JWT ของผู้ใช้จริง (ย้ายมาจาก UT-ENT-01..11 เดิม)

| ID | Case | Expected |
| --- | --- | --- |
| DB-ENT-01 | ไม่มี subscription | plan free |
| DB-ENT-02 | `active` / `trialing` | ใช้ plan ของ sub |
| DB-ENT-03 | `past_due` + `grace_until` ยังไม่ถึง | ยังได้สิทธิ์ Plus |
| DB-ENT-04 | `past_due` + `grace_until` เลยแล้ว | กลับ free |
| DB-ENT-05 | `active` + `cancel_at_period_end=true` | ยังได้สิทธิ์จนถึง `current_period_end` แล้วเป็น free (ทดสอบ ±1 วินาที) · **`status='canceled'` = free ทันที** (resolver ไม่นับ canceled) |
| DB-ENT-06 | `expired` | free |
| DB-ENT-07 | override `enabled=true` ยังไม่หมดอายุ | ชนะ plan |
| DB-ENT-08 | override `enabled=false` ยังไม่หมด | ปิดแม้มี Plus |
| DB-ENT-09 | override `expires_at` ผ่านแล้ว | ถูกเมิน |
| DB-ENT-10 | ไม่มีทางมี 2 live sub ต่อ user (`subscriptions_one_live_per_user`) | INSERT ตัวที่สองต้องล้ม (23505); `provider_subscription_id` ซ้ำต้องล้ม · เทสต์ expired/canceled + active ใหม่ → ได้ plan ของ active; เลือกด้วย `started_at desc` (**ไม่ใช่ "สิทธิ์สูงสุด"**) |
| DB-ENT-11 | plan `staff` | ได้สิทธิ์ตามกำหนด ไม่ผูก Stripe |
| DB-ENT-12 | เรียก `my_entitlements()` ด้วย **anon** | **permission denied (42501)** เพราะ revoke จาก anon — ไม่ใช่ผล guest · สาขา `auth.uid() is null` เข้าถึงได้แค่ service_role · `has_feature/feature_limit/can_add` เช่นกัน; `_plan_of/_entitlement` ต้องเรียกไม่ได้จาก authenticated |
| DB-ENT-13 | feature `is_active=false` | key หายจาก `my_entitlements().features` (TS จึง deny) |
| DB-ENT-14 | limit: ตัวเลข n-1/n/n+1 | ผ่าน `can_add`; `-1` ไม่จำกัด; `0` = ไม่ได้สิทธิ์; trigger ปฏิเสธ `null`/string/`-2`/`1.5` ตอน `enabled=true` · `can_add(key, null)` คืน NULL ไม่ใช่ false (ตัดสินว่ายอมรับไหม) · parity กับ `withinLimit` ฝั่ง TS |
| DB-ENT-15 | user ที่ถือ plan `is_active=false` (creator_plus) ยังได้สิทธิ์ตามเดิม | ผ่าน (resolver ไม่เช็ก `plans.is_active`) |
| DB-ENT-16 | `active`/`trialing` ที่ `current_period_end IS NULL` | ได้สิทธิ์ไม่มีวันหมด — ตัดสินว่าตั้งใจหรือไม่ (webhook ที่ไม่ส่ง period_end = ให้ฟรีตลอด) · `past_due` + `grace_until IS NULL` → free |

> **v1.4**: เทสต์ใน repo ใช้ ID ชุดของตัวเอง (`IT-ENT-01..17`, `UT-ENT-12/18/19` ใน `index.test.ts`; `UT-ENT-13/14a/14b/15` ใน `catalog.test.ts`) — ให้ยึดชุดนั้น ตารางด้านล่างใช้เป็น checklist ความครอบคลุมเท่านั้น

#### 4.4.2 UT-ENT — ฝั่ง TS (`index.test.ts`, mock `@/lib/supabase/server`, `@/lib/auth/session`, `server-only`; ต้อง mock/จัดการ `react` `cache` ด้วย)

| ID | Case | Expected |
| --- | --- | --- |
| UT-ENT-01 | guest (`getAuthUser()` → null) | คืน `{plan:'guest', features:{}}` และ **ไม่เรียก** `createClient`/`rpc` |
| UT-ENT-02 | login แล้ว RPC สำเร็จ | คืนข้อมูลตามที่ RPC ส่ง; `rpc` ถูกเรียกด้วย `'my_entitlements'` **ไม่มี argument** (ไม่ส่ง user id) |
| UT-ENT-03 | RPC คืน `error` | fail closed → NONE + `console.error` ถูกเรียก |
| UT-ENT-04 | RPC คืน `data = null` / `{}` / `{features: null}` | NONE |
| UT-ENT-05 | `hasFeature`: `enabled:true` / `false` / key ไม่มี / `enabled:'true'` (string) | true เฉพาะกรณีแรก ที่เหลือ false (ต้องเป็น `=== true` เท่านั้น) |
| UT-ENT-06 | `featureLimit`: enabled + `value=5` | 5; `-1` → -1 |
| UT-ENT-07 | `featureLimit`: `enabled:false` + value 5 | 0 |
| UT-ENT-08 | `featureLimit`: value เป็น `null` / string `"5"` / `NaN` / undefined | 0 (ล็อกพฤติกรรมปัจจุบันไว้ + F-NEW-11) |
| UT-ENT-09 | `withinLimit(-1, 9999)` | true |
| UT-ENT-10 | `withinLimit(0, 0)` | false (0 = ไม่ได้สิทธิ์) |
| UT-ENT-11 | `withinLimit(3, 2/3/4)` | true / false / false (n-1, n, n+1) |
| UT-ENT-12 | `getCapabilities(['a','b'])` | boolean ล้วนทุก key ที่ขอ, key ที่ไม่อยู่ในผล = false, ไม่มี key เกิน |
| UT-ENT-13 | `requireFeature` ผ่าน / ไม่ผ่าน | `{ok:true}` / `{ok:false,error:'feature_required',feature:key}` |
| UT-ENT-14 | `featureFromDbError('feature_required:article.schedule')` | `'article.schedule'` |
| UT-ENT-15 | `featureFromDbError`: key ไม่รู้จัก / undefined / `''` / `'other error'` | null |
| UT-ENT-16 | `featureFromDbError` ข้อความหลายบรรทัดหรือมี prefix (`'feature_required:x\nDETAIL'`, `'ERROR: feature_required:x'`) | **ปัจจุบันได้ null** — ล็อกด้วย `it.fails`/`test.fixme` + F-NEW-14 |
| UT-ENT-17 | RPC / `getAuthUser` throw (network) | spec: fail closed ไม่ throw — **ปัจจุบัน throw** → `it.fails` + F-NEW-12 |
| UT-ENT-18 | memoize ต่อ request: เรียกสองครั้งใน request เดียว → `rpc` 1 ครั้ง | `cache` ของ React ที่ไม่อยู่ใน RSC runtime ไม่ memoize → ต้อง mock `react` ให้ memoize หรือทดสอบที่ E2E/integration; อย่าเขียนเทสต์ที่ผ่านเพราะไม่ได้ทดสอบอะไร |

#### 4.4.3 `catalog.ts` (`catalog.test.ts`)

| ID | Case | Expected |
| --- | --- | --- |
| UT-CAT-01 | `isFeatureKey` ของทุก key ใน `FEATURES` | true |
| UT-CAT-02 | `isFeatureKey('toString' / '__proto__' / 'constructor' / '')` | false (ใช้ `hasOwnProperty` — ยืนยันด้วยการรันแล้ว) |
| UT-CAT-03 | ทุก key ตรง regex `^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$` | ผ่าน |
| UT-CAT-04 | type test (`expectTypeOf`): `LimitKey` = `'collection.max_count' \| 'workspace.max_count'` เท่านั้น | ผ่าน |
| UT-CAT-05 | static: `catalog.ts` ไม่มี `import 'server-only'` และไม่ import module ที่มี (middleware/client ใช้ไฟล์นี้) | ผ่าน |
| DB-CAT-01 | **Contract**: ทุก key ใน `FEATURES` มีใน `public.features` และ `value_type` ตรง (`boolean`/`limit`) และไม่มี key ใน DB ที่ไม่อยู่ใน catalog (ยกเว้นที่ตั้งใจ) | ไม่หลุด |
| UT-CAT-06 | ทุก key มีคำแปล th+en ใน `i18n/billing/entitlements.ts` | ไม่หลุด |

**กฎโค้ด**: ห้ามเช็กชื่อ plan ตรงๆ — เพิ่มเทสต์ static (grep) หา `plan === '` / `plan ==` ใน `src/**` ยกเว้น `lib/entitlements` และหน้า billing

### 4.5 i18n — `lib/i18n/*` (UT-I18N)

- **Key parity**: ทุก dictionary ในโฟลเดอร์ย่อย (`articles, auth, billing, books, engagement, legal, library, music, notifications, profile, reading, reports, support`) ต้องมี key ชุดเดียวกันทั้ง `th` และ `en` — รายงานแบบ diff อ่านง่าย (**P1**, รันแบบ loop อัตโนมัติ ไม่เขียนทีละ key)
- ไม่มีค่าว่าง/`TODO`/`undefined`/`[object Object]`; placeholder (`{n}`, `{name}`) **ตรงกันทุกภาษา**; ไม่มีไทยปนใน `en` และกลับกัน (ยกเว้น allowlist ชื่อแบรนด์)
- `t()`: interpolation, key หาย → fallback locale และไม่ throw, locale ไม่ถูกต้อง → `th`, จำนวนเท่า 0/1/หลาย (plural การใช้งานจริง), escape HTML ของค่าที่ interpolate (XSS)
- ระบุ locale: URL prefix > cookie > `user_settings.locale` > Accept-Language > default `th`
- (v1.8) `lib/i18n/parity.test.ts` (UT-I18N-01..07) เดินผล `getT('th')` เทียบ `getT('en')` จึงครอบทุก dictionary ที่ต่อใน `t.ts` อัตโนมัติ · dictionary ที่ไม่ได้ต่อใน `t.ts` ไม่ถูกตรวจ

### 4.6 `lib/images/upload.ts` (UT-UPL, **P1**)

mime whitelist (jpeg/png/webp; ปฏิเสธ svg/gif และ html ปลอมนามสกุล `.jpg`) · ตรวจ magic bytes ไม่ใช้แค่ `file.type` · ขนาดไฟล์ไม่เกินลิมิต (n-1/n/n+1) · สร้าง path ขึ้นต้นด้วย `userId/` ไม่ใช้ชื่อไฟล์ผู้ใช้ (กัน `../`) · ชื่อไฟล์ไทย/emoji · ลบ EXIF/GPS (ถ้ามี) · ล้มเหลวกลางทางไม่ทิ้ง orphan file · แทนที่ไฟล์เก่าสำเร็จแล้วลบเก่า

### 4.7 `lib/og/*`

`fonts.ts` โหลดฟอนต์ไทย+ลาตินได้, cache ไม่โหลดซ้ำ, โหลดพลาดไม่ทำให้ทั้ง route 500 (fallback font) · `logo-full.ts` คืน data-URI/SVG ถูกต้องทั้ง light/dark

## 5. Unit/Integration — `features/articles` (**P0/P1**)

### 5.1 `lib/detect-lang.ts` (UT-LANG)

ไทยล้วน → `th` · อังกฤษล้วน → `en` · ผสม 70/30 → `lang_mix` สัดส่วนรวม≈ 1 + ภาษาหลักถูก · ตัวเลข/เครื่องหมาย/emoji ล้วน → confidence ต่ำ ไม่เดาสุ่ม · ข้อความสั้นมาก · `lang_confidence` อยู่ใน \[0,1\] · `lang_source='author'` ไม่ถูก auto ทับ (ตรงกับ migration `article_lang_detect`) · lang ผ่าน regex `^[a-z]{2}(-[A-Z]{2})?$`

### 5.2 `lib/actions.ts` — server actions (IT-ART, **P0/P1**) ✅ ตรวจกับซอร์สจริงแล้ว

ไฟล์เทสต์: `apps/web/src/features/articles/lib/actions.test.ts` (rev 2, ID **IT-ART-01..58**) — mock เฉพาะ session, Supabase client (`from`/`rpc`) และ `next/navigation`; **ใช้ของจริง** สำหรับ i18n, `makeSlug`, `docToPlainText`, `MAX_BOOKS_PER_ARTICLE`

**ข้อเท็จจริงจากโค้ด (ต่างจากร่างแรกของแผน)**

- ขีดจำกัดเนื้อหาฝั่งแอป = **450,000 bytes** (วัดด้วย `Buffer.byteLength` ไม่ใช่จำนวนตัวอักษร) เผื่อจาก DB constraint 500,000 — ร่างเดิมเขียน 500,000
- ลำดับ guard: login → ขนาด → `JSON.parse` → `type==='doc'` → รูป (เฉพาะ node `figure`) → lookup สถานะ (เฉพาะมี `id`) → title → category → กฎ publish (empty/ownership/mood) → ต้นฉบับหนังสือ ≤ MAX → cover → hook → บันทึก
- `publish = mode==='publish' || live` — บทความที่ publish แล้วจะกลับเป็น draft ผ่านแอปไม่ได้ และถูกตรวจกฎ publish ซ้ำทุกครั้งที่แก้
- **ไม่มี** `revalidatePath`/`revalidateTag` ในไฟล์นี้ (ร่างเดิมสมมติว่ามี) → F-NEW-07
- ข้อ "series / episode_no / needs_review / rate limit / entitlement limit" ในร่างเดิม **ไม่ได้อยู่ในไฟล์นี้** — ย้ายไปทดสอบที่ DB (§10.4) ไม่ใช่ที่ action

| ID | Case | Expected | Pri |
| --- | --- | --- | --- |
| 01 | ไม่ login | `errLogin`, ไม่แตะ DB | P0 |
| 02–03 | doc 450,001 / 450,000 bytes; ไทย 150,001 / 150,000 ตัว (3 B/ตัว) | เกิน → `errTooLarge`; พอดี → ผ่านด่านขนาด (ไปล้มที่ parse) | P0 |
| 04 | doc ไม่ใช่ JSON / array / type ผิด / null / ไม่ใช่ string | error, ไม่ยิง RPC | P0 |
| 05–07 | `figure.src` เป็น data URL / URL ภายนอก / โฟลเดอร์ inline ของคนอื่น / uid ที่ prefix ซ้อนกัน (`uid-10`) / ไม่อยู่ใน `/inline/` / ว่าง / ไม่ใช่ string (รวมซ้อนใน blockquote) | `errImage`; `src=null` และของตัวเองผ่าน | P0 |
| 08–09 | title ว่าง/ช่องว่าง; ไม่มี category | `errTitle` / `errCategory` | P1 |
| 10 | title ยาว 200 | trim แล้วตัดที่ 150 | P1 |
| 11–12 | publish: เนื้อหาว่าง / ไม่ติ๊กเจ้าของ / ไม่มี mood — draft ผ่านได้ | `errEmpty`/`errOwnership`/`errMood` เฉพาะ publish | P0 |
| 13 | หนังสือ > MAX; ซ้ำถูกยุบก่อนนับ | `errArticleLimit(MAX)`; `p_book_id` = เล่มแรก | P1 |
| 14 | mood ซ้ำ/เกิน 3 | dedupe + ตัดที่ 3 คงลำดับ | P1 |
| 15 🔴 | title ตัดกลาง emoji | ต้องไม่เหลือ high surrogate ท้ายสตริง (**F-31**) | P1 |
| 16–20 | word_count / reading_minutes (200 คำ/นาที, ขอบ 200/201/400/401), excerpt, lang, visibility, ownership timestamp | ตามโค้ด | P1 |
| 21–22 | cover: ของตัวเอง `webp/jpg/jpeg/png` ผ่าน; ภายนอก/คนอื่น/นามสกุลอื่น/`../`/subfolder/ว่าง → `cover_path=null` | ตามโค้ด | P1 |
| 23–26 | hook: ขอบ 3s/120s/จบเพลง/ติดลบ/ทศนิยม/start>end/ไม่มี clip/clip ไม่พบ/ไม่ใช่ตัวเลข | เก็บเมื่อถูกต้อง ไม่งั้น `null` | P1 |
| 27–32 | create: คืน id+slug; slug ชน `23505` retry (slug ใหม่ทุกครั้ง) สูงสุด 3; error อื่นหยุดทันที; map รหัส DB → ข้อความ (8 แบบ); publish ใหม่ → redirect `/<locale>/a/<slug encode>` | ตามโค้ด | P0/P1 |
| 33–38 | update: lookup scope `id`+`author_id`+`deleted_at is null`; ใช้ `update_article`; ไม่พบ/ของคนอื่น → ปล่อยให้ RPC ตัดสิน; live คงสถานะ + ตรวจกฎซ้ำ; live ไม่ redirect; draft→publish redirect | ตามโค้ด | P0 |
| 39 | `set_article_books` error → `errBookMissing` / `errArticleLimit` / `errSave` | ตามโค้ด | P1 |
| 40–43 | `deleteDraft`/`deleteArticle`: ไม่ login/id ผิด → `{ok:false}` ไม่ยิง RPC; `p_only_draft` true/false; ok เฉพาะ `data===true` | ตามโค้ด | P0 |
| 44–47 | `reportArticle`: ส่งค่า/ reason null / map รหัส / RPC error → `'error'` | ตามโค้ด | P1 |
| 48 | todo: `report_article` ไม่ตรวจอะไรในแอป → ทดสอบที่ DB | | P0 |
| 49 | slug จริงจาก `makeSlug` (ไทย/ผสม/emoji ล้วน/สัญลักษณ์ล้วน/150 ตัว/NFD/วรรณยุกต์) ตรง DB regex, ≤ 80, NFC | แดง = บั๊กใน `makeSlug` (UT-SLUG) | P0 |
| 50–51 | `bookIds` ไม่ใช่ array / มีค่าไม่ใช่ string; ลบหนังสือทั้งหมดตอนแก้ | `[]` / กรองเหลือ string / `p_book_id=null` | P1 |
| 52–53 | `set_article_books` ล้มหลัง create: บทความถูกบันทึกแล้วแต่ error ไม่มี `id` (**F-NEW-03**) | characterization + todo ตัดสินสัญญา | P1 |
| 54 🔴 | `figure.src` มี `../` / `%2e%2e` หลุดโฟลเดอร์ (**F-NEW-01**) | `errImage` | P2 |
| 55 🔴 | input จาก client รูปร่างผิด (title ไม่ใช่ string / ไม่มี lang / publish+moods=null) (**F-NEW-02**) | `{ok:false}` ไม่ throw | P1 |
| 56 🔴 | excerpt ตัดกลาง emoji (**F-NEW-04**) | ไม่มี lone surrogate | P1 |
| 57 🔴 | doc ซ้อนลึก 30,000 ชั้น (≈ 420 KB) (**F-NEW-05**) | ปฏิเสธเรียบร้อย ไม่ stack overflow | P3 |
| 58 | todo: ไม่มี `revalidatePath` (**F-NEW-07**) | ยืนยันว่าหน้าเป็น dynamic หรือเพิ่ม revalidate | P1 |

🔴 = `it.fails` (บั๊กที่ยืนยันแล้ว เทสต์อธิบายพฤติกรรมที่ถูกต้อง) — แก้โค้ดแล้วเทสต์จะแดง ให้ถอด `.fails` ออก

### 5.3 `lib/queries.ts` / `search.ts` / `trend.ts` / `view-stats.ts` / `cover.ts` / `mood-palette.ts`

- **queries** (IT-ARTQ): feed ต้องกรอง `status=published AND visibility=public AND deleted_at IS NULL` เสมอ; sort new/trend/for-you; filter category/mood/lang; cursor pagination (หน้าสุดท้าย ไม่ซ้ำ/ไม่ตกหล่น เมื่อ `published_at` ซ้ำกัน); mapper row→view-model จัดการ null (`cover_path`, `excerpt`, `valence`); บทความคนอื่นที่เป็น draft/unlisted/private ไม่เห็นแม้เดา id
- **trend** (UT-TREND): score เท่าเดิม → "คงที่" (deadband ตาม migration `trend_deadband`) · เพิ่ม/ลดเกินเกณฑ์ → ลูกศรขึ้น/ลง · ค่าใกล้เกณฑ์ไม่กะพริบ · NaN/null/ติดลบ ไม่พัง
- **view-stats**: รวม views/unique/completed; ฟอร์แมตตัวเลข (`999`, `1.2K`, `1M`) th/en; dwell เป็นนาที; หารศูนย์ไม่เกิด NaN
- **cover**: สร้าง URL จาก `cover_path`; ไม่มี cover → gradient จาก mood; path ผิดรูปไม่ throw
- **mood-palette**: valence/arousal (-1..1) → สี ครบ 4 ควอดรันต์ + จุดกึ่งกลาง `(0,0)` + ขอบ `±1` + null → สี neutral

### 5.4 `lib/share/*` (**P0 ส่วน sign/entitlement**)

| ไฟล์ | เคส |
| --- | --- |
| `share-sign.ts` (**SIGN**) | sig = 24 hex (DB: `^[0-9a-f]{24}$`); input เดียวกัน → sig เดิม; เปลี่ยน param 1 ตัว → verify ไม่ผ่าน; **ลำดับ param สลับไม่ทำให้ sig เปลี่ยน** (canonicalize); ใช้ constant-time compare (`timingSafeEqual`); sig ยาวผิด/ไม่ใช่ hex → false ไม่ throw; secret หาย → throw ตอนสร้าง (ไม่ใช้ secret ว่างเงียบๆ); secret หมุนเวียนได้ (ถ้าออกแบบรองรับ) |
| `share-links.ts` (**LINK**) | code = 8 hex (DB regex); ชนกัน → retry จำกัดจำนวนครั้ง; query ≤ 700 chars; resolve code ที่ไม่มี → 404/หน้าบทความเปล่า; บทความถูกลบ/เป็น draft → ไม่รั่ว |
| `share-options.ts` (**OPT**) | parse/serialize round-trip; key ที่ไม่รู้จักถูกทิ้ง; ค่านอก enum → default; ผ่านเฉพาะอักขระ `[A-Za-z0-9=&._%-]` (ตรง `share_presets.q`); ยาว ≤ 700; option ของ Plus ถูกตัดออกเมื่อ user ไม่มีสิทธิ์ |
| `share-entitlement.ts` (**SENT**) | free: preset/พื้นหลัง/ไม่มี watermark ตาม matrix; plus: เปิดครบ; จำนวน preset ที่บันทึกได้เท่า limit (n-1/n/n+1); หมด Plus → preset เก่ายังอยู่แต่ใช้ไม่ได้ (ตาม `share_presets_gate`) |
| `share-fit.ts` (**FIT**) | ข้อความไทยยาวไม่ตัดกลางสระ/วรรณยุกต์; ลดขนาดตามขั้นจนพอดีกล่อง; ยาวเกินไปใส่ `…`; ข้อความว่าง/สั้นมาก |
| `share-units.ts` (**UNIT**) | แปลงอัตราส่วน story 1080×1920 / square / 4:5 ถูกต้อง, ปัดเศษไม่เกิดช่องว่าง 1px |
| `share-bg.ts` (**BG**) | เลือกพื้นหลัง gradient/ภาพ/สีจาก mood; ภาพที่อัปโหลดต้องผ่าน validation เหมือน `upload.ts`; ไม่มีภาพ → fallback |
| `share-actor.ts` (**ACT**) | `actor_key` ยาว 3–80 (DB); user → อิง user id (แบบ hash ไม่เปิดเผย id จริงถ้าเป็นเจตนา); anon → cookie id คงที่ต่อเนื่อง; login แล้วไม่ทำ stat เพี้ยน |
| `share-actions.ts` (**SACT**) | `action` ∈ {link, card\_share, download} อื่น → ปฏิเสธ; `meta` ≤ 512 bytes; rate limit (`share_rate_hits`) ตาม bucket; บทความไม่มี/ไม่ public → ปฏิเสธ |

## 6. Unit/Integration — Books, Music, Profile, Reading

### 6.1 Books (UT-BOOK, **P2** ยกเว้น shops = **P1 security**)

- `shops.ts`: ตรวจโดเมนจาก `book_link_domains` — `https://www.amazon.com/x` ผ่าน, **`https://amazon.com.evil.com`** ไม่ผ่าน, **`https://evil.com/amazon.com`** ไม่ผ่าน, `https://user@evil.com@amazon.com`, `javascript:`/`data:`/`http:` (ตาม spec), punycode/IDN หลอกตา, ตัวพิมพ์ใหญ่, subdomain (`m.`, `www.`), ไม่เกิน 5 ลิงก์ (DB), ซ้ำกันถูก dedupe, `is_active=false` ถูกปฏิเสธ, label จาก DB, โดเมนไม่รู้จัก → ส่ง `book_domain_requests`
- `actions.ts`: title 1..150, blurb ≤ 1000, `price_thb` 0..100000 (null ได้), owner เท่านั้นแก้/ลบ, จำกัดจำนวนเล่มตาม plan, ลบเล่มที่ผูกบทความอยู่ (FK `article_books`), จำกัดหนังสือต่อบทความ, `position` เรียงถูก
- `coverPalette.ts`: สีเด่นจากภาพ (mock canvas), ภาพขาว/ดำล้วน/โปร่ง → fallback, CORS-tainted canvas → fallback ไม่ throw

### 6.2 Music (UT-MUS, **P1**)

| ไฟล์ | เคส |
| --- | --- |
| `youtube.ts` (**YT**) | แยก videoId (11 ตัว) จาก `youtu.be/ID`, `watch?v=ID&t=30s&list=..`, `/shorts/ID`, `/embed/ID`, `/live/ID`, `music.youtube.com`, `m.youtube.com`, มี/ไม่มี `https://`, มีช่องว่างหัวท้าย; ปฏิเสธ playlist ล้วน, โดเมนอื่นที่ปลอม (`youtube.com.evil.com`), ID ยาวผิด |
| `youtube-meta.ts` / `yt-api.ts` (**META**) | ISO-8601 duration (`PT3M25S`, `PT1H`, `PT45S`, `P0D` live) → วินาที (DB `duration_sec > 0`); `embeddable=false` / วิดีโอ private/ถูกลบ / region-block → availability ถูกต้อง; HTTP 403 (quota)/404/5xx/timeout → error ที่แยกประเภท ไม่ crash; retry/backoff; API key ไม่รั่วใน error message |
| `parse-title.ts` (**TITLE**) | `Artist - Song (Official MV)` → artist/song; `【】`, `\|`, `feat.`/`ft.`, `[Lyrics]`, `(Audio)`, ชื่อไทย `ศิลปิน - ชื่อเพลง`, ไม่มีขีดคั่น → artist=null title=เต็ม, ขีดหลายตัว, ชื่อเพลงมี `-` ภายใน |
| `hook-limits.ts` (**HOOK**) | ความยาว hook min/max (n-1/n/n+1); `start<end`; `end ≤ duration`; ตามเพดาน plan; `start_ms≥0`; ค่าเศษ/ติดลบ/NaN |
| `suggest.ts` (**SUG**) | url เป็น YouTube เท่านั้น; `clip_end>clip_start`; mood 1..3 รายการ (DB); note ≤ 200; เพลงซ้ำ (มี track แล้ว → โยงให้ไม่สร้างซ้ำ); ส่งซ้ำเพลงเดิมของ user เดิม; rate limit; ไม่ login → unauthorized |
| `admin.ts` (**MADM**) | เฉพาะ staff: approve/reject/delete/update meta/approve hook; สถานะ transition ถูกต้อง (pending→approved/rejected ไม่ย้อนมั่ว); บันทึก `reviewed_by/at`; rate limit admin (`music_admin_rate_limit`); ลบ track ที่มีบทความใช้อยู่ → จัดการตาม rule |
| `daily-vinyl.ts` (**VIN**) | วันเดียวกันได้แถบเดิม; ไม่เลือก track `availability!=available`/`embeddable=false`/`status!=approved`; ไม่มี track เลย → null ไม่ crash |
| `wave-mask.ts` | deterministic จาก seed; จำนวนแท่งตรง; ค่าอยู่ในช่วงที่ถูกต้อง |
| `use-youtube-clip.ts` / `use-vinyl-player.ts` / `use-ambient-follow.ts` (**HOOKS**, ใช้ `renderHook` + YT stub) | เล่นที่ `start_ms`, หยุด/วนที่ `end_ms`; seek; volume 0..1 จำค่าใน `use-volume`; autoplay ถูกบล็อก → แสดงปุ่ม play ไม่ error; `onError` (101/150 ไม่ให้ฝัง) → skip/แจ้ง; หลาย player พร้อมกันหยุดอันเก่า; unmount → destroy player + clear interval/timeout; tab hidden → pause; ปรับในแท็บเดียวกัน `ambient-follow` ตามบทความที่กำลังอ่าน |

### 6.3 Profile (UT-PROF, **P2**)

- `profile-form.ts`: `username` `^[a-z0-9_]{3,20}$` (บน 2/3/20/21, ตัวใหญ่, ไทย, `-`, ช่องว่าง), `pen_name` 2..40 และ `=btrim`, `tagline` ≤ 50, `bio` ≤ 500, `links` ≤ 6 และทุก url `^https?://`, social urls, ชื่ออยู่ใน `reserved_names`/`user_name_history` → ปฏิเสธ, **cooldown เปลี่ยน username** (`username_changed_at` บนขอบวัน), pen\_name ซ้ำ (unique), คงค่าเดิมไม่ชนตัวเอง, dirty-state และ reset
- `profile-mapper.ts`: row→VM เมื่อ field เป็น null เป็นส่วนใหญ่; รวม `links[]` กับ field เก่า (`twitter_url` vs `x_url`) ไม่ซ้ำ; ผู้ใช้ `deleted_at` → แสดง placeholder
- `social.ts`: แปลง URL→แพลตฟอร์ม/ไอคอน, `x.com` = `twitter.com`, handle `@name` → URL, โดเมนปลอม
- `profile-image.ts`: คำนวณ crop (ภาพผืนผ้า/แนวตั้ง/zoom/อยู่นอกขอบ), output ขนาดคงที่, ไม่เกินลิมิตไฟล์
- `stats.ts`: พิกัด activity grid (สัปดาห์เริ่มอาทิตย์/จันทร์, ปีอธิกสุทิน, timezone), streak, หารศูนย์
- `actions.ts`: follow/unfollow idempotent, **followตัวเองไม่ได้**, ตัวนับ `follower_count/following_count` ไม่ติดลบ, ตั้ง `theme_clip_id` ได้เฉพาะ clip ที่ active+approved

### 6.4 Reading profile (UT-READ, **P2**)

`insights.ts`: `mass_long/mass_recent` → สัดส่วน mood/category รวม ≈ 1, ยังไม่พอข้อมูล (cold start → แสดง `ForYouNotice`), `personalize=false` → ไม่ใช้/ไม่แสดง insight, `profile_reset_at` ตัด event ก่อนหน้าออก, long vs recent แยกถูก, ค่าติดลบไม่พัง · `actions.ts`: reset profile (ล้าง affinity และตั้ง `profile_reset_at`), toggle personalize, ต้อง login

## 7. Unit/Integration — Billing, Notifications, Reports, Support, Engagement, Legal, Auth

### 7.1 Subscription / Stripe (**P0 ทั้งหมด**)

**`features/subscription/lib/webhook.ts` + `api/stripe/webhook/route.ts` (IT-HOOK)** — ใช้ fixture event JSON จาก Stripe จริง (เก็บใน `tests/fixtures/stripe/`), สร้าง signature จริงด้วย `stripe.webhooks.generateTestHeaderString`

> (v1.7) ตารางเดิมเขียนจากสมมติฐาน ดีไซน์จริงคือ: ทุก event ที่เกี่ยวกับ subscription → `retrieve` สถานะล่าสุดจาก Stripe แล้วเรียก RPC `billing_upsert_subscription` (ไม่เชื่อ payload, ไม่มี handler `invoice.*`, webhook ไม่เขียน `billing_customers`) · PromptPay → `billing_grant_period` / `billing_revoke_period` · **ID ด้านล่างคือ ID ที่ใช้ใน repo**

| ID | Case | ไฟล์ / สถานะ |
| --- | --- | --- |
| 01 / 01b / 01c | ไม่มี/ว่าง header, ไม่ตั้ง secret → 400 ไม่ประมวลผล | route ✅ (01c ใน gaps) |
| 02 / b / c / d | secret ผิด, body ถูกแก้ 1 ตัว, timestamp > 300 วิ, header พัง → 400 | route ✅ |
| 02e / 02f | หลาย `v1` (หมุน secret) ผ่านถ้ามีตัวถูก · body ลายเซ็นถูกแต่ไม่ใช่ JSON → 400 | route gaps |
| 03 / 03b | ใช้ raw body (เว้นวรรคแปลก + ไทย/emoji) · 200 body ว่าง ประมวลผล 1 ครั้ง | route ✅ / gaps |
| 04 | `checkout.session.completed` (บัตร) → sync subscription ทันที (id เป็น string/object) | webhook ✅ |
| 05 / 05b | ส่งซ้ำ → argument เดิม (**ไม่ใช่ idempotency จริง** → DB-BILL ต้องมี) · ref = session id | webhook ✅ / gaps · **DB ❌** |
| 06 | `subscription.created/updated/deleted` เขียน "สถานะที่ดึงจาก Stripe" ไม่ใช่ payload (ครอบเคส event สลับลำดับตามดีไซน์) | webhook ✅ |
| 07 / 07b | map status ครบ (unpaid/incomplete_expired/paused → expired) · incomplete/ไม่รู้จัก → ไม่เขียน | webhook ✅ |
| 08 / 09 / 31 | `cancel_at_period_end` · canceled/expired ไม่มี period end เขียนได้ | webhook ✅ / gaps |
| 10 / 10b–d / 26 | refund เต็ม → revoke · บางส่วน/ไม่มี PI/ไม่ใช่ PromptPay → ไม่ revoke · dispute → revoke | webhook ✅ · RPC อยู่ใน migration sec P2 |
| 12 | event ไม่รู้จัก (รวม `invoice.*`) → no-op | webhook ✅ |
| 13 / 13b / 20 / 29 | ไม่รู้ user → log + ไม่ให้สิทธิ์ · หา user จาก customer เมื่อ metadata ว่าง/null/undefined | webhook ✅ / gaps |
| 14 / b / c / d / e | DB/Stripe ล้ม → throw/500 ให้ Stripe retry · log type+id ไม่รั่ว error | webhook ✅ · route ✅ / gaps |
| 15 / 21 / 22 / 23 / 24 / 25 / 32 / 34 | PromptPay: months ต่อ option, async succeeded, ไม่จ่าย/ไม่ใช่ PromptPay → ไม่ให้, option ผิด → throw, user_id จาก metadata, `unapplied` log, `duplicate` เงียบ, amount/currency null → 0/thb | webhook ✅ / gaps |
| 16 / 16b | metadata user ไม่ตรง customer / session ไม่ตรง subscription (`it.fails`, F-NEW-40) | webhook ✅ / gaps |
| 17 / 28 | export เฉพาะ `POST`; `runtime=nodejs`, `dynamic=force-dynamic` (405 จริงยืนยันใน E2E) | route ✅ |
| 18 / 19 | period จาก subscription (API เก่า) · active/trialing/past_due ไม่มี period end → throw | webhook ✅ |
| 27 / 27c | `getStripe()` ล้ม → 400 ไม่ประมวลผล · **ควร log** (`it.fails`, F-NEW-39) | route ✅ / gaps |
| 30 / 30b | period บน item มาก่อนบน subscription, ผสมได้ | webhook gaps |
| 35 / 36 | dispute กับ charge ที่ไม่ใช่ PromptPay → ไม่ revoke · retrieve ล้ม → throw | webhook gaps |
| DB-BILL-01..33 | 01..24 = `billing.db.test.ts` (มีอยู่เดิม) · 25..33 = `billing-gaps.db.test.ts`: ref ข้ามผู้ใช้, PromptPay คู่กับแถวช่องทางอื่น, refund รายการเก่า, จ่ายพร้อมกัน · F-NEW-37/52..55 | `tests/db/billing*.db.test.ts` |

**ไฟล์อื่นใน `subscription/lib`**

| ไฟล์ | เคส |
| --- | --- |
| `plans.ts` | key → plan, ราคาตรง `plans.price_thb`, interval month/year/lifetime, plan ไม่รู้จัก → free |
| `limits.ts` | รายการ limit ทุกตัว: ต่ำกว่า/เท่ากับ/เกิน, null=ไม่จำกัด, ผลคืนพร้อม `remaining` ไม่ติดลบ |
| `format.ts` | สกุลเงิน THB (ไม่ปัดสตางค์ผิด), วันที่ th (พ.ศ.?) / en, "ต่ออายุวันที่ …" ตาม timezone, null date |
| `offer.ts` | ส่วนลด/โปรโมชัน: ช่วงเวลาเริ่ม/สิ้น (ขอบวัน), ผู้ใช้เคยใช้แล้ว, ยอดสุทธิไม่ติดลบ |
| `upgrade.ts` / `options.ts` | ผู้ใช้ free→plus, monthly→yearly, ไม่มีทาง downgrade ผ่าน UI ถ้า spec บอกอย่างนั้น, ปุ่มสถานะต่างๆ (subscribe/cancel/resume/manage) แสดงตาม status ครบทุกสถานะ |
| `stripe.ts` | env หาย → throw ชัดเจนตอนเริ่มใช้, ไม่ import ฝั่ง client (secret ไม่หลุดใน bundle — ทดสอบด้วย grep build output) |
| `customer.ts` | get-or-create: มีแล้วใช้เดิม; ยิงพร้อมกัน 2 request → customer เดียว (UNIQUE `stripe_customer_id`); Stripe error → ส่งต่อ error ที่เข้าใจได้ |
| `service-client.ts` | ใช้ service-role เฉพาะฝั่ง server (`server-only`), ไม่ถูก import จาก `'use client'` (ทดสอบด้วย ESLint rule/สคริปต์สแกน import graph) |
| `actions.ts` | checkout: ต้อง login, plan ที่อนุญาตเท่านั้น (ไม่รับ price id จาก client), `success_url/cancel_url` สร้างจาก origin ที่เชื่อถือได้ + locale, มี sub active แล้ว → ไม่สร้างซ้ำ; cancel/resume เฉพาะของตัวเอง (IDOR); portal link ต้องมี customer; double-click ไม่สร้าง session สองอัน (idempotency key) |

### 7.2 Notifications + Push (IT-NOT)

- `registry.ts`: ทุก `type` มี icon, priority, `push_window_sec`, template i18n ครบ th+en, type regex `^[a-z_]{2,40}$`; type ที่ emit ในโค้ดทุกตัวอยู่ใน registry (สแกนโค้ดหา `notify('...')`)
- `notify.ts` (**สำคัญ**): เหตุการณ์เดียวกัน `group_key` → รวมแถวเดียว `event_count++`; `actors` ≤ 3 (เก็บล่าสุด, ไม่ซ้ำคนเดิม); **ไม่แจ้งตัวเอง**; คนเดิม like/unlike/like รัวๆ → ไม่เพิ่ม count ซ้ำ (`notification_seen`); prefs `in_app=false` → ไม่สร้าง, `push=false` → ไม่ตั้ง `push_due_at`; `push_due_at = now + push_window_sec`; priority high → ส่งทันที; payload ≤ 1024 bytes (ตัดข้อความยาวไทยอย่างปลอดภัย ไม่ตัดกลาง grapheme); ผู้รับถูกลบ (`deleted_at`) → ข้าม
- `push.ts`: ส่งสำเร็จ → `last_ok_at`, `pushed_count++`; ตอบ 404/410 → **ลบ subscription นั้น**; 429/5xx → ไม่ลบ, retry ครั้งถัดไป; หลายอุปกรณ์ต่อ user (ส่งทุกตัว, ตัวพังไม่กระทบตัวอื่น); VAPID ไม่ครบ → ปิดฟีเจอร์ไม่ throw ทั้ง route
- `api/cron/dispatch-push`: ไม่มี/ผิด `Authorization: Bearer CRON_SECRET` → 401; เลือกเฉพาะ `push_due_at <= now AND pushed_at IS NULL (หรือ updated_at>pushed_at)`; รันซ้ำไม่ส่งซ้ำ; มีไม่เกิน batch size; timeout ไม่ทิ้งคิวค้าง; **staff queue** (`staff_push_state`): throttle ไม่แจ้งซ้ำถ้า count ไม่เปลี่ยน
- `actions.ts`/`queries.ts`/`useNotifications`: mark read (เฉพาะของตัวเอง), read-all, unread count, prefs upsert, pagination, optimistic update + rollback เมื่อ fail, polling/subscribe cleanup ตอน unmount, แท็บ hidden หยุด poll

### 7.3 Reports (IT-REP, **P1**)

สร้าง report: ต้อง login; `topic_id` ต้องใช้กับ `target_type` นั้นได้ (`applies_to`) · `reason` ≤ 200 · **รายงานตัวเอง/บทความตัวเองไม่ได้** · รายงานซ้ำ (target+reporter) ถูกปฏิเสธ · abuse guard (migration `report_abuse_guards`): รายงานถี่เกิน/บัญชีใหม่สแปม → rate limit · target ไม่มีจริง → error · staff: เปลี่ยนสถานะตาม enum `report_status`, ตั้ง `handled_by/at/resolution`, เขียน `moderation_log` ทุกการกระทำ, การซ่อนบทความ/ลบทำผ่าน action ที่ตรวจสิทธิ์ staff · `user` ธรรมดาเรียก admin action → forbidden

### 7.4 Support (IT-SUP, **P1**)

- สร้าง ticket (guest และ user): `kind` ∈ {bug, feedback, question, billing}; `subject` 3..120; `body` 10..4000; `email` ฟอร์แมต + ≤ 254 (guest ต้องมี email ถ้า spec กำหนด); `context` ≤ 2048 bytes (ตัดทิ้ง PII/ประกอบเกิน); `body_hash` จับซ้ำภายในช่วงเวลา; `ip_hash` เป็น hash ไม่ใช่ IP ดิบ; rate limit ต่อ IP/user; honeypot/captcha (ถ้ามี); `ref` ไม่ซ้ำ, ฟอร์แมตคงที่, ผู้ใช้ดูได้เฉพาะ ticket ของตัวเอง (แยก read-split `support_read_split`); XSS ใน subject/body ถูก escape ทุกจุดแสดงผล
- staff: transition สถานะที่แตกต่างได้ (new→read→acknowledged→in\_progress→resolved/wontfix/spam), เขียน `support_events` ทุกครั้ง (`from_status/to_status`), note ≤ 1000, assign ให้ staff เท่านั้น, soft delete/restore, เปิดอ่านไม่ตั้ง `read_at` ซ้ำ

### 7.5 Engagement / View tracking (IT-ENG, **P1**)

- like/save/follow: ส่ง **สถานะที่ต้องการ** (`p_on`) ไม่ใช่ toggle จึง idempotent, PK `(user_id, article_id)` กันซ้ำ, ตัวนับตรงกับจำนวนแถวจริง (DB layer; race = F-B4-09 ใน DB-ENG-14), draft/ลบ/ไม่ public → `not_found`, rate limit สองชั้น (RPC `_rl_over` + trigger `*_rl`, F-NEW-50), ไม่ login → `code:'login'` แล้ว UI พาไป login พร้อม `next` ที่ปลอดภัย
- `api/article-view` (POST): body validate — `dwell_ms` 0..1,800,000, `scroll_pct` 0..100, `completed` boolean; 1 แถวต่อ `(article, day, actor_key)` (upsert, ไม่เพิ่ม view\_count ซ้ำในวันเดียว); dwell/scroll เป็น max ไม่ใช่ค่าล่าสุดที่ต่ำกว่า; draft/ที่ไม่มี → 404/ignore; บอท (UA) ไม่นับ; **เจ้าของบทความเปิดเองไม่นับ** (ถ้า spec กำหนด — migration `record_view_noop`); body ใหญ่เกิน → 413; `sendBeacon` content-type `text/plain` ยัง parse ได้
- `ViewTracker`: เก็บเฉพาะเมื่อแท็บ visible, ส่งตอน `visibilitychange/pagehide`, ไม่ส่งถ้า `analytics_consent_at` ยังไม่ให้ (ถ้า spec กำหนด), debounce

### 7.6 Legal / Terms (UT-LEGAL)

`content.ts`: มีเนื้อหา th+en ครบ, ค่า version ล่าสุดรูปแบบ `YYYY-MM-DD` (ตรง CHECK `user_settings.terms_version`) · `LegalGate`: `terms_version` null หรือเก่ากว่า → แสดง dialog และบล็อกการใช้งาน; ส่งยอมรับแล้วเขียน `terms_accepted_at` + version ล่าสุด; เท่ากันแล้วไม่แสดง; หน้า `/privacy` `/terms` `/support` ไม่ถูกบล็อกด้วย gate

### 7.7 Auth feature (`features/auth/lib`, UT/IT-AUTH, **P0**)

| ไฟล์ | เคส |
| --- | --- |
| `password-policy.ts` | ขั้นต่ำ/สูง (bcrypt 72 bytes — ไทย 1 ตัว = 3 bytes!), อักขระพิเศษ/ไทย/emoji, ช่องว่างหัวท้าย, รหัสยอดนิยม (`password123`), ซ้ำกับ username/email, ข้อความแนะนำทุกข้อผูกกับ rule จริง |
| `auth.ts` (actions) | signup: username/pen\_name ไม่ผ่าน rule/ซ้ำ/เป็น reserved, email ซ้ำ; Captcha token หาย/ผิด → ปฏิเสธ; **login error ไม่บอกว่า email ไหนมีในระบบ** (ข้อความเดียวกันทั้งผิด email/ผิดรหัส); forgot-password ตอบเหมือนกันทุก email; email ยังไม่ยืนยัน → ข้อความเฉพาะ; Supabase rate-limit error → ข้อความให้รอ; signup สำเร็จสร้างแถว `users` + `user_settings` (locale ตามหน้าที่สมัคร) |
| `auth-href.ts` | สร้างลิงก์ `/{locale}/login?next=` พร้อม encode, next ที่ไม่ปลอดภัยถูกตัด |
| `reset.ts` | อ่าน token จาก hash/query, token หมดอายุ/ใช้แล้ว/ไม่มี → state ผิดปกติ + ลิงก์ขอใหม่, ล้าง token จาก URL หลังใช้ |
| `focus-invalid.ts` | โฟกัสช่อง `aria-invalid=true` อันแรกตามลำดับ DOM, ไม่มี → ไม่ throw, scroll เข้า view |

## 8. Route Handlers, Middleware, Server Actions (Integration, node)

### 8.1 `middleware.ts` (IT-MW, **P0**)

ทดสอบด้วย `NextRequest` จริง + mock Supabase session

| ID | Case | Expected |
| --- | --- | --- |
| 01 | `/` ไม่มี locale cookie, `Accept-Language: en` | redirect `/en` (ตามลำดับเลือกที่กำหนด) |
| 02 | `/` ไม่มีอะไรเลย | `/th` (default) |
| 03 | `/en/login` มี prefix แล้ว | ไม่ redirect ซ้ำซ้อน (ไม่เกิด `/en/en`) |
| 04 | `/xx/foo` locale ไม่รู้จัก | ตีเป็น path ปกติหรือ 404 ตาม spec (ไม่ loop) |
| 05 | `/api/*`, `/_next/*`, `/favicon.ico`, ไฟล์ static, `/auth/callback` | ข้าม locale rewrite (ทดสอบ regex `matcher`) — **แต่** path ที่มีจุดใน segment กลาง (`/th/articles/a.b/edit`) ก็ถูกข้ามด้วย = F-NEW-08 |
| 06 | เข้า `(protected)` โดยไม่ login | redirect login + `next` (ผ่าน safe-next) ส่ง query เดิมไปด้วย |
| 07 | login แล้วเข้า `/login` `/signup` | **โค้ดจริง: middleware ไม่ redirect** (ปล่อยให้หน้า login จัดการ) — ตัดสิน spec แล้วครอบด้วย E2E-AUTH-07 |
| 08 | role `user` เข้า `/admin/*` | **โค้ดจริง: middleware เช็กแค่ login** (role อยู่ที่ layout/gatePage ตาม `access.ts`) — ครอบด้วย E2E-ADM-04 + DB tests |
| 09 | path ไทย `/th/a/สวัสดี` (percent-encoded) | ไม่ส่งผลเปลี่ยน path/query |
| 10 | refresh session cookie | คุกกี้ใหม่ถูก set บน response ที่คืนจริง (ไม่หายเมื่อ redirect) |
| 11 | Supabase ล่ม | fail closed สำหรับ protected, หน้า public ยังเปิดได้ |
| 12 | trailing slash, query string, hash | คงค่า |

### 8.2 Route handlers

| Route | เคสหลัก |
| --- | --- |
| `api/article-card/[slug]` (**OGC**) | 200 + `content-type: image/png` สำหรับบทความ public; slug ไทย (encoded/NFD) หาเจอ; draft/ลบ/private/ไม่มี → 404 (**ไม่รั่วเนื้อหา draft**); query options ผ่าน `share-options` + ลายเซ็น `sig` ต้องตรง (ผิด → ตัด option Plus หรือ 403); ไทยยาวมาก/มี emoji ไม่ทำให้ render ล้ม; cache headers ถูกต้อง (public แต่สั้นถ้ามีแก้ได้); ขนาดภาพตาม preset; ระยะเวลา < เกณฑ์ (กัน abuse กิน CPU) |
| `api/profile-card/[username]` | เช่นเดียวกับข้างบน; username เก่าใน `user_name_history` → redirect ไปชื่อใหม่; ผู้ใช้ถูกลบ → 404 |
| `api/article-view` | ดู 7.5 |
| `api/cron/purge-articles` | ต้อง Bearer secret; ลบจริงเฉพาะ `deleted_at` เก่ากว่า N วัน; **ไม่แตะบทความที่ไม่ถูกลบ**; dry-run/preview ตาม migration `purge_preview`; ทำซ้ำได้ (idempotent); ลบไฟล์ cover ใน storage ด้วย และทน storage ล้ม |
| `api/stripe/webhook` | ดู 7.1 |
| `auth/callback` | `code` ถูกแลก session; `code` ผิด/หมดอายุ → redirect login พร้อม error; `next` ผ่าน safe-next; email confirm แล้วไปหน้าถูก locale |
| `favicon.ico/route.ts` | IT-FAV-01..05: คุกกี้ `dark` → ไอคอนมืด, ค่าอื่น/`system`/ไม่มี → สว่าง (F-NEW-47), 307, `no-store`, origin ตาม request |
| `[...rest]/page.tsx` + `not-found.tsx` | path ที่ไม่มี → 404 + ลิงก์กลับบ้าน ใน locale ถูกต้อง, status code = 404 จริง (ไม่ใช่ 200) |

**ทุก route ที่เปิดสาธารณะ**: method ผิด → 405, body พัง/ใหญ่ → 4xx ไม่ใช่ 500, error ไม่เผย stack/SQL, ไม่ส่ง secret ใน response

## 9. Component Tests (Vitest jsdom + Testing Library)

ใช้ `userEvent` (ไม่ใช้ `fireEvent`), query ด้วย role/label เท่านั้น (บังคับ a11y ไปในตัว), render ผ่าน `tests/utils/render.tsx` ทุกครั้งทดสอบ **ทั้ง th และ en** (`describe.each(['th','en'])`)

| กลุ่ม | Component | พฤติกรรมที่ต้องทดสอบ | Pri |
| --- | --- | --- | --- |
| Auth | `LoginForm`, `SignupForm`, `ForgotPasswordForm`, `ResetPasswordForm`, `PasswordField`, `Field`, `Captcha`, `CheckEmailPanel` | แสดง error รายช่อง + `aria-invalid`/`aria-describedby`; โฟกัสช่องแรกที่ผิด; submit ซ้ำไม่ได้ระหว่าง pending (ปุ่ม disabled + spinner); ปุ่มแสดง/ซ่อนรหัสผ่านอ่านได้ด้วย screen reader; strength meter ตรง policy; Enter submit; autocomplete attr (`username`, `new-password`, `current-password`); Captcha ยังไม่ผ่าน → submit ถูกบล็อก; หลัง error รีเซ็ต captcha; แสดงคำเตือนถ้า Caps Lock | P0 |
| Editor | `Editor`, `WriteForm`, `WritingGoal`, `LangField`, `ColorPicker`, `ArticleCoverField`, `SongSearch`, `HookEditor`, `RangeBar`, `SoundtrackPicker` | พิมพ์ไทยผ่าน IME (composition events ไม่ทำให้ autosave/slug กระตุก); autosave debounce + สถานะ "กำลังบันทึก/บันทึกแล้ว/ล้มเหลว" และ retry; นับคำ/เวลาอ่านอัปเดต; วางข้อความจาก Word/web ไม่พา style ขยะ + ไม่อนุญาต `<script>`/`onerror` (sanitize); undo/redo; เกินขนาด 500KB → เตือนก่อนส่ง; mood เลือกได้ตาม limit + primary 1 อัน; SongSearch: debounce, ไม่พบผล, loading, error, เลือกด้วยคีย์บอร์ด (↑↓ Enter Esc), race condition (ผลคำค้นเก่ามาทับใหม่ไม่ได้); RangeBar: ลาก คีย์บอร์ด จำกัด min/max | P1 |
| Save/Guard | `SaveBar`, `UnsavedChangesGuard`, `SubmitProgress` | มีงานไม่บันทึก → `beforeunload` + บล็อก navigation ภายใน; บันทึกแล้วปลดล็อก; reset กลับ clean | P1 |
| Share | `ShareSheet`, `SharePresets`, `ShareBgStudio`, `ShareStats`, `SharePlusBadge`, `ShareCardLoader` | free เห็น option Plus แต่ล็อก + CTA ไป `/plus`; บันทึก preset เกิน limit → แจ้ง; เปลี่ยน option → preview อัปเดต (debounce) + loading skeleton + error fallback; `navigator.share` มี/ไม่มี (สำรอง clipboard); copy link → toast; download ยิง action เก็บสถิติ 1 ครั้ง | P1 |
| Billing UI | `PlusCheckout`, `PlusCta`, `PlusFeatureList`, `SubscriptionPanel`, `CancelPlanButton`, `ResumePlanButton`, `ManageBillingButton`, `FeatureGate`, `LockedFeature`, `AutoRefresh` | แต่ละสถานะ (`free/active/trialing/past_due/canceled-at-period-end/expired`) แสดงข้อความ+ปุ่มถูกต้อง (snapshot ทุกสถานะ); ยกเลิกแพลนต้องมี confirm ก่อน; double-click ไม่ยิงซ้ำ; error จาก action → toast+ปุ่มกลับปกติ; `FeatureGate` ไม่ flash เนื้อหา Plus ให้ free เห็นชั่วครู่; `AutoRefresh` poll เฉพาะหลังจ่ายเงินและหยุดเมื่อสถานะเปลี่ยน/ครบเวลา | P0/P1 |
| Music UI | `MusicPlayer`, `PlayerCard`, `Vinyl`, `ScratchVinyl`, `ThemeVinyl`, `MusicHome`, `SuggestForm`, `MusicAdmin`, `TrackNameFields`, `Segmented`, `VolumeControl`, `AutoplayToggle` | play/pause/seek/volume ทำงานด้วยคีย์บอร์ดและมี `aria-label`/`aria-pressed`; `prefers-reduced-motion` → ปิดอนิเมชันหมุน; เพลง error → ข้อความ + ข้ามได้; autoplay toggle จำค่า; SuggestForm validate ครบ; MusicAdmin แสดงเฉพาะ staff, ยืนยันก่อนลบ | P1/P2 |
| Profile | `ProfileImageEditor`, `ImageCropModal`, `Avatar`, `FollowButton`, `ActivityGrid`, `ProfileStats`, `CountUp`, `ThemeSongField`, `OwnerViews`, `MoodPrint` | เลือกไฟล์ผิดชนิด/ใหญ่เกิน → error ชัด; crop modal ปิดด้วย Esc + คืนโฟกัส; `FollowButton` optimistic + rollback, ตัวเองไม่แสดง; `ActivityGrid` สีไม่พึ่งสีอย่างเดียว (มี `title`/aria); `CountUp` เคารพ reduced-motion; Avatar fallback ตัวอักษรแรกของ pen\_name ไทย (ระวังสระนำหน้า) | P2 |
| Notifications | `NotificationBell`, `NotificationList`, `NotificationItem`, `NotificationsPage`, `PushToggle`, `StaffQueueBar`, `RefreshButton`, `Tip` | badge จำนวน (99+), อ่านแล้วลด badge, ข้อความรวม "A, B และอีก N คน" (th/en, จำนวน 1/2/3/>3), empty state, `PushToggle` ครบ `default/granted/denied/unsupported`, denied → อธิบายวิธีเปิดในเบราว์เซอร์, คีย์บอร์ด | P1/P2 |
| Core UI | `Modal`, `Select`, `Tooltip`, `Toast`, `Chip`, `Spinner`, `Icon`, `Logo`, `PageScrollbar` | `Modal`: focus trap, Esc, คลิก backdrop, คืนโฟกัส, `aria-modal`, scroll lock; `Select`: คีย์บอร์ด/typeahead ไทย, `aria-expanded`; `Tooltip`: โผล่ตาม hover+focus, Esc ปิด; `Toast`: `role=status/alert`, แสดงซ้อน, auto-dismiss + pause on hover; `Logo`: สลับ light/dark ไม่ flash | P2 |
| Layout | `TopBar`, `NavLinks`, `NavGroup`, `GuestMenu`, `UserMenu`, `LangSwitch`, `LangSegment`, `ThemeToggle`, `ThemeSegment`, `ThemeFavicon`, `Footer`, `BackToTop`, `LoadingOverlay`, `SearchBox`, `SearchResults` | เมนูตามสถานะ guest/user/staff; สลับภาษาคง path+query และอัปเดต `user_settings.locale`; theme system/light/dark ทำงาน + ฟาวอิคอนสลับตาม (ตาม `public/favicon/icon-*.png`); ไม่มี hydration mismatch จาก theme; SearchBox sync กับ URL (`use-url-query`), debounce, Esc, ไทย; `BackToTop` โผล่เมื่อ scroll; `UserMenu` ปิดด้วย outside click/Esc (`use-dropdown-presence`) | P2 |
| Articles/Books/Reports/Support | `ArticleActions`, `ReportButton`, `DraftActions`, `DraftParts`, `FeedNav`, `Hero`, `LibraryItem`, `NameCard`, `BookForm`, `BookPicker`, `BuyLinks`, `StickyBuy`, `SupportForm`, `SupportAdmin`, `ReportsAdmin` | ปุ่ม like/save optimistic+rollback+ไม่ login พาไป login; ReportButton เลือก topic ตาม target, ช่องเหตุผลนับ 200, ส่งแล้วปิดซ้ำไม่ได้; DraftActions ลบต้อง confirm; BuyLinks เปิดในแท็บใหม่ `rel="noopener noreferrer nofollow sponsored"`; BookForm จำกัด 5 ลิงก์ + แจ้งโดเมนที่ไม่อนุญาต + ปุ่มขอเพิ่มโดเมน; Admin tables: กรอง/เรียง/หน้า, เปลี่ยนสถานะแล้ว UI อัปเดต | P1/P2 |

## 10. DB / RLS / RPC Tests (ความปลอดภัยชั้นสุดท้าย — **P0**)

เหตุผล: โปรเจกต์มี migration ซีเรียส `sec_p1/p2/p3`, `revoke_table_wide_article_grants`, `revoke_client_rpc` ซึ่งแสดงว่าความปลอดภัยฝั่ง DB เป็นการป้องกันหลัก — **ต้องมีเทสต์กัน regression** ไม่งั้น migration ใหม่เปิดช่องโหว่ได้โดยไม่มีใครรู้ (ไฟล์ `snippets/99_verify_rls.sql` และ `99_verify_support.sql` คือต้นแบบที่ดี ให้แปลงเป็นเทสต์อัตโนมัติ)

### 10.1 วิธีรัน

- `supabase start` (docker) → `supabase db reset` (migrations + `seed.sql`) → Vitest project `db` (environment node, `pool: 'forks'`, `fileParallelism: false` เพราะแชร์ DB)
- สร้าง client 4 แบบ: **anon**, **userA**, **userB**, **staff**, **service\_role** (สร้าง user ผ่าน `auth.admin.createUser` แล้ว `signInWithPassword` เอา JWT)
- หรือใช้ **pgTAP** (`supabase test db`, ไฟล์ใน `supabase/tests/database/*.sql`) สำหรับ policy/constraint ล้วน ๆ และใช้ Vitest สำหรับ flow ที่ต้องใช้ JWT/หลาย client/concurrency (แนะนำใช้คู่กัน)
- ทุกเทสต์ผูก `BEGIN; ... ROLLBACK;` หรือ cleanup ด้วย prefix `dbtest_`

### 10.2 RLS Matrix (ต้องทดสอบครบ SELECT/INSERT/UPDATE/DELETE × anon/ownerA/otherB/staff/service)

| ตาราง | ความคาดหวังหลัก (ปรับให้ตรง policy จริง และบันทึกความต่าง) |
| --- | --- |
| `users` | อ่านได้เฉพาะฟิลด์สาธารณะ และ `deleted_at IS NULL`; แก้ได้เฉพาะแถวตัวเอง; **แก้ `role`, `follower_count`, `following_count`, `username_changed_at` ไม่ได้ แม้แก้แถวตัวเอง**; ลบไม่ได้ (soft delete ผ่าน RPC) |
| `user_settings` | อ่าน/แก้เฉพาะของตัวเอง; anon ไม่เห็น; ค่านอก CHECK (`locale`, `theme`, `terms_version`) ถูกปฏิเสธ |
| `articles` | anon/B เห็นเฉพาะ `published+public+deleted_at null`; draft/private/unlisted/ลบแล้ว เห็นเฉพาะเจ้าของ (+staff ถ้า spec); **`needs_review`, `review_reasons` อ่านไม่ได้จาก client** (`sec_p3_hide_review_flags`); INSERT/UPDATE ตรงไม่ได้ถ้าสิทธิ์ถูกถอนแล้ว (ต้องผ่าน `create_article`/`update_article`); แก้ `like_count/save_count/share_count/view_count/published_at/status` ตรงๆไม่ได้; สร้างโดยใส่ `author_id` คนอื่นไม่ได้ |
| `article_moods`, `article_books` | เจ้าของบทความเท่านั้นแก้; source `ai`/`system` ไม่ใช่ owner สร้างเองได้; **ผูกหนังสือของคนอื่นไม่ได้** |
| `books`, `series` | owner เท่านั้น CRUD; คนอื่นเห็นเฉพาะ `status='active'`/ที่ผูกกับบทความ public |
| `music_tracks`, `music_clips`, `music_track_moods` | คนทั่วไปอ่านเฉพาะ approved/active; เขียน = staff/RPC เท่านั้น |
| `music_suggestions` | ผู้เสนอเห็นของตัวเอง; staff เห็นทั้งหมด; แก้ `status/ai_verdict/reviewed_*` ไม่ได้จาก client |
| `likes`, `saves`, `follows` | เขียน/ลบเฉพาะแถวของตัวเอง; ใส่ `user_id` คนอื่นไม่ได้; อ่านของคนอื่นไม่ได้ (ยกเว้น policy ที่ตั้งใจให้เห็นจำนวน); ไลค์บทความ draft ไม่ได้; **follow ตัวเองไม่ได้** (ถ้ามี CHECK/trigger) |
| `reports`, `moderation_log`, `report_topics` | user สร้างผ่าน `report_article` เท่านั้น, อ่านของตัวเองได้หรือไม่ได้ตาม spec; **`moderation_log` staff เท่านั้น**; user แก้ `status/handled_*` ไม่ได้ |
| `events`, `article_views`, `article_daily_stats`, `article_trend` | client เขียน events ได้ตามที่อนุญาตเท่านั้น, **อ่านไม่ได้**; stats/trend อ่านเฉพาะที่อนุญาต (เจ้าของบทความเห็น stats ตัวเอง) |
| `user_mood_affinity`, `user_category_affinity`, `user_reading_profile` | เจ้าของอ่านได้, **เขียนไม่ได้จาก client** (คำนวณฝั่ง server) |
| `plans`, `features`, `plan_features` | อ่านอย่างเดียว (หรือไม่เห็นถ้าตั้งใจ), เขียนไม่ได้ |
| `subscriptions`, `billing_customers`, `billing_payments`, `user_entitlement_overrides` | อ่านของตัวเองได้ (บางตารางไม่ให้เห็นเลย), **เขียน/แก้/ลบไม่ได้จาก client ทุกกรณี** — ทดลอง `INSERT subscriptions(plan=plus)` ด้วย JWT ตัวเอง ต้องล้ม (**เทสต์สำคัญที่สุดของระบบเงิน**) |
| `support_tickets`, `support_events` | guest สร้างได้เฉพาะผ่านทางที่อนุญาต; อ่านได้เฉพาะของตัวเอง/staff; `ip_hash`, `assignee`, `deleted_*` ไม่เผยให้ owner; user แก้ `status/priority` ไม่ได้ |
| `notifications`, `notification_seen`, `notification_prefs`, `push_subscriptions` | เฉพาะ recipient/เจ้าของ; `staff_push_state`, `rate_limits`, `share_rate_hits`, `ai_cache`: **client เข้าไม่ได้เลย** |
| `share_events`, `share_links`, `share_presets` | presets เฉพาะเจ้าของและตาม gate Plus/limit; events/links สร้างผ่าน RPC |
| `reserved_names`, `user_name_history`, `book_link_domains`, `book_domain_requests`, `categories`, `moods` | reference data อ่านได้ตาม spec, เขียนไม่ได้; `book_domain_requests` เจ้าของ/staff |

### 10.3 Privilege & RPC (DB-PRIV)

- **ทุก function ใน schema `public`**: สคริปต์ดึงรายการจาก `pg_proc` + `has_function_privilege('anon'|'authenticated', ...)` แล้วเทียบกับ **allowlist** ที่เขียนไว้ในไฟล์เทสต์ — function ใหม่ที่ไม่อยู่ใน allowlist ต้องทำให้ CI แดง (กันลืม `REVOKE`; Postgres ให้ `EXECUTE` แก่ `PUBLIC` โดย default)
- ทุก `SECURITY DEFINER` function: ต้องตั้ง `search_path` คงที่ (ตรวจจาก `proconfig`), ไม่เชื่อ `user_id` จาก argument แทน `auth.uid()`
- Admin RPC (`admin_*`: music, approve hooks, update track meta, delete tracks, reports): เรียกด้วย user/anon → error; staff → สำเร็จ + เขียน `moderation_log`
- Service wrapper (`sec_p2_service_wrappers`): `authenticated` เรียกไม่ได้, `service_role` เรียกได้
- `grant_login` / `revoke_login_resolver`: login resolver (username→email?) **ไม่เปิดให้ anon enumerate email/username** (ทดสอบว่าถูก revoke จริง)

### 10.4 Constraint / Trigger / RPC behavior (DB-RULE)

**สร้างเทสต์ boundary อัตโนมัติจาก CHECK ทุกตัวใน schema** (เขียนตาราง `{table, column, valid[], invalid[]}` แล้ว `it.each`): username `^[a-z0-9_]{3,20}$`, pen\_name 2..40/btrim, tagline ≤ 50, bio ≤ 500, links ≤ 6, url `^https?://`, slug (ไทย/อังกฤษ/NFC/≤ 80), title 1..150, content ≤ 500,000 bytes, excerpt ≤ 300, `word_count ≥ 0`, `episode_no > 0`, `lang` regex, `lang_confidence` 0..1, valence/arousal −1..1, weight (0,1\], `price_thb` 0..100000, `buy_links` ≤ 5, `notes/reason` length, `dwell_ms` ≤ 1,800,000, `scroll_pct` 0..100, `share_events.meta` ≤ 512 bytes, `payload` ≤ 1024 bytes, `notifications.actors` ≤ 3, `support_tickets` (subject/body/email/context), `share_links.code/sig` regex, `share_presets.q` regex+≤ 700, `book_link_domains.domain` regex

**Trigger / RPC (พฤติกรรม)**

| หัวข้อ | เคสหลัก |
| --- | --- |
| `create_article` / `update_article` / `delete_article` | สร้างโดยใช้ `auth.uid()` เสมอ; คำนวณ `plain_text/word_count/reading_minutes/content_hash` ถูก; แก้ของคนอื่นล้ม; delete = soft delete + ไม่นับใน feed; ใช้ไม่ผ่านถ้าเกิน entitlement limit |
| `articles_guard_publish_checks` | publish โดยขาด title/content/ownership/mood → ล้ม; ย้ายสถานะจาก published กลับ draft ตาม rule; `published_at` ตั้งครั้งแรกและไม่ถูกทับเมื่อแก้ภายหลัง |
| lang detect trigger | อัปเดต `lang/lang_mix/lang_confidence` เฉพาะ `lang_source='auto'` |
| mood triggers (`fix_article_mood_triggers`) | primary ได้ 1 อัน, mood ไม่เกินจำนวน, คำนวณ `valence/arousal` ของบทความเฉลี่ยถ่วงน้ำหนักถูก, ลบ mood สุดท้ายไม่ทำให้ค่าเสีย |
| username change | เปลี่ยน → เก็บ `user_name_history`, ตั้ง `username_changed_at`, cooldown, ชื่อเก่าคนอื่นแย่งไม่ได้, reserved, case-insensitive (citext) |
| engagement | like/save/follow ปรับ counter ถูก, ยกเลิกลดถูก, **ไม่ติดลบ**, rate limit เกิน → การปฏิเสธชัด, พร้อมกัน 50 คน → `like_count = 50` (race) |
| `record_view` / views / trend | นับวันละ 1 ครั้งต่อ actor; `view_count` = ผลรวม distinct; `trend_v2` + deadband คำนวณตามสูตรด้วย fixture ที่รู้คำตอบ; บทความเก่าคะแนนลดตามเวลา |
| `report_article` + abuse guards | ซ้ำ/ท่วม/รายงานตัวเอง/บัญชีใหม่เกินโควตา → ปฏิเสธ; จำนวนรายงานถึงเกณฑ์ไม่ซ่อนบทความอัตโนมัติเว้นแต่ spec กำหนด (`admin_reports_new_reporters`) |
| purge (`purge_deleted_articles`, `purge_music_suggestions`) | ลบเฉพาะที่เก่ากว่า N วันและถูกลบจริง; cascade แถวลูก (likes/moods/books/views) ไม่เหลือ orphan; preview คืนจำนวนไม่ลบ |
| `daily_vinyl` | 1 แถวต่อวัน, รันซ้ำไม่เปลี่ยนผล |
| Rate-limit | กลไกที่ยืนยันแล้ว: `_rl_over` (RPC engagement), `trg_rate_limit` + `check_rate_limit` (likes, saves, follows, reports, music_clips, book_domain_requests), นับ inline ใน `submit_music_suggestion` · ที่ยังไม่ได้ตรวจ: share, music admin, support · ต้องครอบ: เกินเพดาน → ปฏิเสธ, window ใหม่ → ผ่าน, คนละ key/ผู้ใช้ไม่กระทบกัน, ข้อยกเว้น staff, **การล้าง `rate_limits` ต้องไม่ลบ window ที่ยังใช้อยู่ (F-NEW-43)** |
| Notification triggers/cron SQL | `snippets/notifications_cron.sql` ทำงานถูกตามกำหนด (pg\_cron/net) |
| `my_entitlements()` (**DB-ENT-01..14, §4.4.1**) | ดู §4.4.1 — กฎ plan/grace/override ทั้งหมดทดสอบที่นี่ ไม่ใช่ที่ TS |
| Entitlement enforcement (`entitlements_enforcement`) | เกิน limit (บทความ/หนังสือ/preset) ถูกบล็อกที่ DB แม้ UI ถูกข้าม; หมด Plus แล้วของเก่าไม่ถูกลบ แต่สร้างใหม่ไม่ได้ |

### 10.5 Migration integrity (DB-MIG)

- `supabase db reset` จากศูนย์ผ่าน 100% + `seed.sql` ไม่ error; รันซ้ำได้
- `supabase db diff` หลัง reset = ว่าง (ไม่มี drift ระหว่าง migration กับที่ควบคุมด้วยมือ)
- ลำดับ timestamp ไม่ชนกัน; **ตรวจช่องว่างลำดับ** (ขาด `...021000002/3`, `...025000002`) ว่าตั้งใจหรือไฟล์หาย
- ทุกตารางใน `public` **เปิด RLS** (query `pg_class.relrowsecurity` — ตารางใหม่ที่ลืมเปิด RLS ต้องทำให้ CI แดง)
- ทุก FK ที่ใช้ join บ่อยมี index (perf\_indexes); `EXPLAIN` ของ feed/trend/notification-list/search เห็น Index Scan บนข้อมูล 10k แถว (สคริปต์ seed ขนาดใหญ่เฉพาะ perf suite)
- Storage: bucket `image` — อัปโหลดได้เฉพาะ path `userId/*` ของตัวเอง, mime/ขนาดถูกจำกัด, ลบไฟล์คนอื่นไม่ได้, อ่านสาธารณะตาม spec, ทับไฟล์ชื่อเดิมไม่ได้ถ้าไม่ใช่เจ้าของ

## 11. E2E — Playwright

### 11.1 Persona & Test Data

| Persona | คุณสมบัติ | ใช้ทดสอบ |
| --- | --- | --- |
| `guest` | ไม่ login | อ่าน, gate, redirect |
| `reader` | login, free, ไม่มีบทความ | like/save/follow/report |
| `author` | free, มีบทความครบทุกสถานะ + series + books | เขียน/แก้/ลบ |
| `plus` | subscription active | ฟีเจอร์ Plus |
| `plus_cancelling` | active + `cancel_at_period_end` | banner/resume |
| `plus_pastdue` | `past_due` + grace | banner/grace |
| `expired` | expired | สิทธิ์ถูกถอน |
| `mod` / `admin` | role staff | `/admin/*` |
| `deleted` | `deleted_at` set | เข้าไม่ได้ |

**บทความ fixture** (ทุกอันมี `e2e_` prefix): ไทยล้วน · อังกฤษล้วน · ผสม · ยาวมาก (\~500KB) · มีเพลง+hook · มีหนังสือ 5 เล่ม · ทุก mood · draft · unlisted · private · ถูกลบ · `needs_review` · อยู่ใน series พร้อม episode

### 11.2 สเปค (แยกไฟล์ตามกลุ่ม; ทุกข้อเป็นสเปคสั้น ๆ ที่เป็นอิสระจากกัน)

**E2E-AUTH** (`auth.spec.ts`, **P0**, ทุก browser)

| ID | สเปค |
| --- | --- |
| 01 | สมัครสำเร็จ (th) → หน้า "ตรวจอีเมล" → อ่านอีเมลจาก **Mailpit** (local Supabase) → คลิกลิงก์ → `/auth/callback` → เข้าสู่ระบบ + ผ่าน terms gate |
| 02 | สมัคร: username สั้น/ตัวใหญ่/ซ้ำ/reserved, รหัสอ่อน, email ผิดรูปแบบ → error แต่ละช่อง + โฟกัสช่องแรก |
| 03 | login ถูก/ผิด → ข้อความผิดเหมือนกันทุกกรณี (ไม่ enumerate) |
| 04 | เข้า `/write` ขณะเป็น guest → `/login?next=/th/write` → login → กลับ `/th/write` |
| 05 | `?next=https://evil.com` / `//evil.com` → หลัง login อยู่บนโดเมนเราเสมอ |
| 06 | forgot password → Mailpit → reset → login ด้วยรหัสใหม่; ลิงก์เก่า/ใช้ซ้ำ → error + ขอใหม่ได้ |
| 07 | login แล้วเข้า `/login` → redirect; logout → เข้า protected ไม่ได้ + logout ในแท็บหนึ่ง แท็บอื่นหลุดสถานะ |
| 08 | ผู้ใช้ถูกลบ (`deleted`) login ไม่ได้/ไม่เห็นโปรไฟล์สาธารณะ |
| 09 | Captcha ยังไม่ผ่าน → submit ถูกบล็อก |
| 10 | session หมดอายุกลางการเขียน → ไม่สูญเนื้อหา (เก็บ local และคืนหลัง login) |

**E2E-WRITE** (`write.spec.ts`, **P1**)

| ID | สเปค |
| --- | --- |
| 01 | เขียนบทความไทย (`keyboard.insertText` จำลอง IME) → autosave → ปรากฏใน `/drafts` พร้อมจำนวนคำ/เวลาอ่าน |
| 02 | เลือก mood (primary+secondary), category, ภาษา (auto-detect และแก้เอง → `lang_source=author`) |
| 03 | ค้นเพลง (YT stub) → เลือก → ตั้ง hook (ลาก RangeBar) → preview เล่นตรงช่วง |
| 04 | แนบหนังสือ (สร้างใหม่ + เลือกจากที่มี) → ปรากฏในหน้าบทความหลัง publish |
| 05 | อัปโหลด cover (ถูก/ใหญ่เกิน/ผิดชนิด) |
| 06 | publish โดยไม่ติ๊กยืนยันความเป็นเจ้าของ → ถูกบล็อก; ติ๊กแล้ว publish → `/a/<slug-ไทย>` เปิดได้จาก guest |
| 07 | แก้บทความที่ publish แล้ว → เปลี่ยนทันที + `updated_at`; เปลี่ยน visibility เป็น private → guest เห็น 404 |
| 08 | ลบบทความ → confirm → หายจาก feed/โปรไฟล์; URL เดิม → 404 |
| 09 | ปิดแท็บขณะมีงานไม่บันทึก → มี `beforeunload`; เปิดใหม่แล้ว draft ยังอยู่ |
| 10 | free ถึง limit (บทความ/หนังสือ/mood) → แสดง `LockedFeature` + CTA ไป `/plus` ไม่บันทึก |
| 11 | แก้บทความเดียวกัน 2 แท็บ → ไม่ทับกันแบบเงียบ (แจ้ง conflict หรือ last-write-wins ตาม spec) |
| 12 | ออฟไลน์ระหว่าง autosave (`context.setOffline`) → แจ้ง + retry เมื่อกลับมา ไม่สูญเนื้อหา |
| 13 | วาง HTML อันตราย (`<img onerror>`, `<script>`) → ถูก sanitize ทั้งใน editor และหน้าอ่าน (ไม่มี dialog/alert) |

**E2E-READ** (`read.spec.ts`, **P1**)

| ID | สเปค |
| --- | --- |
| 01 | หน้าแรก guest โหลด feed, Hero, ไม่มี console error, ไม่มี request ล้ม |
| 02 | กรอง mood / category / ภาษา / sort → URL อัปเดต + รีโหลดแล้วคงค่า + back/forward ถูก |
| 03 | scroll โหลดเพิ่ม (cursor) ไม่ซ้ำ/ไม่ขาดใบใด + สถานะสุดท้าย |
| 04 | ค้นหาไทย (พิมพ์ผิด 1 ตัวยังเจอ), ไม่พบผล → empty state, อักขระพิเศษ `%_'"<` ไม่พัง |
| 05 | เปิดบทความ: เนื้อหา/drop-cap/สี mood/เพลง ambient เล่นเมื่อกด play (autoplay ถูกบล็อกตามเบราว์เซอร์) หยุดที่ `end_ms` |
| 06 | อ่านจนจบ → ได้ request `article-view` พร้อม `completed=true`; รีโหลดในวันเดียวไม่เพิ่ม view\_count |
| 07 | guest กด like → ไป login → กลับมาหน้าเดิม; reader like/unlike/save จำนวนอัปเดต + รีโหลดคงค่า + กดรัวๆ ค่าไม่เพี้ยน |
| 08 | follow author → จำนวนอัปเดต; ตัวเองไม่เห็นปุ่ม follow |
| 09 | report บทความ (เลือกหัวข้อ+เหตุผล) → สำเร็จ; รายงานซ้ำ → แจ้งว่ารายงานแล้ว; บทความตัวเองไม่มีปุ่ม |
| 10 | ลิงก์ซื้อหนังสือเปิดแท็บใหม่ + `rel` ถูกต้อง; `StickyBuy` ไม่บังเนื้อหาบนมือถือ |
| 11 | series: ตอนก่อน/ถัดไปถูกลำดับ `episode_no` |
| 12 | URL ของ draft/private/deleted/`needs_review` จากคนอื่น → 404 เหมือนกันทุกกรณี (ไม่เผยว่ามีอยู่) |
| 13 | `/b/[id]` หน้าหนังสือ, `/u/[username]` หลายรูปแบบ username เก่า → redirect ชื่อใหม่ |
| 14 | share sheet: คัดลอกลิงก์ (อ่าน clipboard), ดาวน์โหลดการ์ด (ไฟล์ PNG ขนาดถูก), ตัวเลือก Plus ถูกล็อกให้ free; ลิงก์สั้นที่แชร์เปิดแล้วได้การ์ดตรงที่เลือก (OG meta) |

**E2E-LIB / PROFILE / SETTINGS** (**P2**)

| ID | สเปค |
| --- | --- |
| LIB-01 | `/library` แสดงที่ save/like; unsave แล้วหายทันที; บทความที่ถูกลบ/เปลี่ยนเป็น private แสดงเป็น "ไม่พร้อมใช้งาน" ไม่ crash; empty state |
| PRO-01 | `/me` → โปรไฟล์ตัวเอง; `/u/x` สาธารณะ: stats, activity grid, theme song เล่นได้, OG image โหลดได้ |
| PRO-02 | `/settings/profile`: แก้ pen\_name/tagline/bio/links → validation ครบ + บันทึกแล้วสะท้อนทันที; เปลี่ยน username สำเร็จครั้งแรก, ครั้งที่สองใน cooldown ถูกปฏิเสธ, URL เก่า redirect |
| PRO-03 | อัปโหลด avatar/cover + crop (ลาก/ซูม/ยกเลิก Esc) → ผลแสดงทั้งแอป; ไฟล์ผิด → error |
| SET-01 | `/settings/reading`: ปิด personalize → feed For You ไม่ปรับตามพฤติกรรม; reset profile → insights กลับเป็น cold start |
| SET-02 | เปลี่ยน theme/ภาษา → คงหลังรีโหลด/ออก-เข้าใหม่/ต่างอุปกรณ์; ฟาวอิคอนสลับตาม |

**E2E-MUSIC / PLUS / NOTIF** (**P0 สำหรับ PLUS**, อื่น P1–P2)

| ID | สเปค |
| --- | --- |
| MUS-01 | `/music`: daily vinyl แสดง, กด play/pause, scratch vinyl ตอบสนอง pointer + คีย์บอร์ด, reduced-motion ปิดอนิเมชัน |
| MUS-02 | `/music/suggest`: ใส่ลิงก์ YouTube (ทุกรูปแบบ) → ดึง meta (stub) → เลือกช่วง+mood → ส่ง → สถานะ pending; ลิงก์ผิด/embed ไม่ได้ → error ชัด |
| MUS-03 | admin approve → track ปรากฏใน SongSearch ของทุกคน; reject พร้อมเหตุผล → ผู้เสนอได้รับแจ้งเตือน |
| PLUS-01 | guest เปิด `/plus` เห็นราคา/ฟีเจอร์; กดสมัคร → login → กลับมาหน้า plus |
| PLUS-02 | free กด checkout → ถูก redirect ไป `checkout.stripe.com` (assert URL และ `success_url/cancel_url` ชี้โดเมนเรา+locale ถูก) — **ไม่กรอกบัตรบน Stripe จริง** |
| PLUS-03 | จำลองจ่ายเงินสำเร็จ: `stripe trigger`/POST event ที่เซ็นไว้ไปที่ webhook → `/settings/plan` เปลี่ยนเป็น Plus (AutoRefresh ทำงาน ไม่ต้องรีโหลดเอง) + ฟีเจอร์ปลดล็อกทันที (share presets, limit เพิ่ม) |
| PLUS-04 | กดยกเลิก → confirm → สถานะ "ใช้ได้ถึง …" + ปุ่ม Resume; ยังใช้ฟีเจอร์ได้; Resume → กลับ active |
| PLUS-05 | ส่ง `customer.subscription.updated` ที่ทำให้สถานะล่าสุดจาก Stripe เป็น `past_due` (webhook ไม่มี handler `invoice.*`) → banner + วัน grace; หลัง grace หมด (ปรับเวลาใน DB) → ฟีเจอร์ถูกล็อก + ข้อความอย่างสุภาพ |
| PLUS-06 | `expired` → ของที่สร้างไว้ไม่หาย แต่เกิน limit สร้างใหม่ไม่ได้; preset Plus เก่าใช้ไม่ได้ |
| PLUS-07 | ปุ่ม Manage billing → redirect portal (assert URL) เฉพาะคนที่มี customer |
| PLUS-08 | **ผู้ใช้ free ยิง server action/URL ของฟีเจอร์ Plus ตรงๆ** (เรียก `/api/article-card/...?bg=plus`) → ถูกปฏิเสธฝั่ง server ไม่ใช่แค่ซ่อนปุ่ม |
| NOT-01 | A like บทความ B → B เห็น badge+รายการ; คนอื่น like เพิ่ม → รวมกลุ่ม ("A, B และอีก N"); B ไม่ได้รับแจ้งจากการ like ตัวเอง; คลิกแจ้งเตือน → ไปปลายทาง + mark read |
| NOT-02 | prefs: ปิด in-app เฉพาะชนิด → ไม่ได้รับชนิดนั้น; mark all read; refresh button |
| NOT-03 | Push: จำลอง permission granted + stub PushManager → subscribe บันทึก `push_subscriptions`; ยิง `/api/cron/dispatch-push` ด้วย secret → stub ได้ payload; denied → คำอธิบาย; ยิงเรียก cron โดยไม่มี secret → 401 |

**E2E-SUPPORT / ADMIN / LEGAL / I18N** (**P1–P2**)

| ID | สเปค |
| --- | --- |
| SUP-01 | `/support`: guest และ user ส่ง ticket (ทุก kind) → แสดง `ref`; validation ครบ; ส่งเร็วเกิน → rate limit ข้อความชัด |
| ADM-01 | staff เปิด `/admin/support`: กรอง/เรียง/เปิดรายละเอียด (ตั้ง read), เปลี่ยนสถานะ/priority/assign/note, ลบ-กู้คืน, timeline `support_events` ครบ |
| ADM-02 | `/admin/reports`: ดูรายงาน, เปิดบทความอ้างอิง, ดำเนินการ (ซ่อน/ยกเว้น) + เหตุผล, ผู้รายงานใหม่ถูกทำเครื่องหมาย (`new_reporters`), ผลเป็น `moderation_log` |
| ADM-03 | `/admin/music`: คิว suggestion, approve/reject, แก้ meta, approve hook, ลบ track |
| ADM-04 | **reader/author เข้า `/admin/*` ทุกหน้า → ถูกปฏิเสธแบบเดียวกัน**; guest → login |
| LEG-01 | เพิ่ม version ข้อกำหนดใหม่ → user เก่าเจอ `LegalGate` บล็อก → ยอมรับ → ใช้งานต่อ; `/privacy` `/terms` อ่านได้โดยไม่ต้อง login |
| I18N-01 | สลับ th↔en บนหน้าบทความ/โปรไฟล์/ฟอร์ม → path/query คงที่, `<html lang>` ถูก, `hreflang`/canonical ถูก, ไม่มีสตริงสลับภาษาค้าง (สแกน DOM หา key ดิบเช่น `auth.login.title`) |
| I18N-02 | เนื้อหาไทยยาว: ตัดคำ/ขึ้นบรรทัดใหม่ถูก (`overflow-wrap`/`word-break`), ไม่มีสี่เหลี่ยมทึบ (tofu), วรรณยุกต์ไม่ถูกตัดใน card/OG |

**E2E-SEC / RESIL** (**P0–P1**, รันชุด `@security` ทุก PR)

| ID | สเปค |
| --- | --- |
| SEC-01 | XSS payload (`"><img src=x onerror=...>`) ใส่ title/pen\_name/bio/tagline/support body/ชื่อหนังสือ/note เพลง → ไม่มี dialog/ไม่มี DOM อันตรายทุกหน้าที่แสดง (รวม admin, OG image, notification) |
| SEC-02 | IDOR: เปิด `/articles/<id ของคนอื่น>/edit`, `/books/<id>/edit`, `/drafts/<id>` → 404/403 ไม่เผยข้อมูล |
| SEC-03 | ยิง server action/RPC ด้วย id คนอื่น (ผ่าน `page.request`) → ถูกปฏิเสธ |
| SEC-04 | cookie session: `HttpOnly`, `Secure` (prod), `SameSite=Lax`; header: CSP, `X-Content-Type-Options`, `Referrer-Policy`, `frame-ancestors`/`X-Frame-Options`, HSTS |
| SEC-05 | CSRF: POST server action จาก origin อื่น → ถูกปฏิเสธ |
| SEC-06 | brute-force login/forgot-password/support/like → rate limit ตอบ 429/ข้อความ (ไม่ได้ล็อกผู้ใช้จริงถาวร) |
| SEC-07 | `service_role` key / `STRIPE_SECRET` / `CRON_SECRET` **ไม่ปรากฏใน JS bundle** (grep `.next/static`) และไม่ใน HTML/response |
| SEC-08 | upload: `.html` เปลี่ยนนามสกุลเป็น `.png`, SVG มี script, ไฟล์ยักษ์ → ปฏิเสธ |
| RES-01 | API 500 ทุก route (`page.route`) → error boundary/toast ที่เข้าใจได้ ไม่ขาวอยู่ |
| RES-02 | YouTube ถูกบล็อก (`abort`) → บทความยังอ่านได้, ปุ่มเพลงแสดงสถานะ unavailable |
| RES-03 | Slow 3G + CPU 4× throttle → แสดง skeleton/`LoadingOverlay` ไม่ layout shift, กดซ้ำไม่ส่งสองครั้ง |
| RES-04 | back/forward หลัง publish/login/logout → ไม่แสดงหน้าที่ควรถูกบล็อก (bfcache) |

## 12. Non-functional Tests

### 12.1 Accessibility (A11Y, `@a11y`)

- **axe-core** (`@axe-core/playwright`) ทุกหน้าสำคัญ × th/en × light/dark × desktop/mobile: home, article, write, login, signup, profile, settings/*, plus, music, library, notifications, support, admin/* — ไม่มี violation ระดับ serious/critical (อนุญาต allowlist พร้อมเหตุผล)
- **Keyboard-only journey**: login → เขียน → publish → like → share sheet ทำได้ครบด้วย Tab/Shift+Tab/Enter/Space/Esc/ลูกศร; ลำดับโฟกัสสมเหตุสมผล; focus ring เห็นชัดทุกองค์ประกอบ (รวมปุ่มบนพื้นหลังสี mood); ไม่มี keyboard trap (ยกเว้น modal ที่ออกด้วย Esc ได้); skip-to-content link
- **Contrast**: สีจาก mood palette ทุก mood × light/dark ≥ 4.5:1 (บทความ), ≥ 3:1 (UI) — คำนวณใน unit (`UT-PAL`) และยืนยันบนหน้าจริง
- **Motion**: `prefers-reduced-motion` → Vinyl/Reveal/TiltArticle/CountUp/SmoothScroll/Spotlight/`AtmosphereBar` หยุดหรือลดลง; เสียงไม่ autoplay โดยไม่ได้ขอ (WCAG 1.4.2) มีปุ่มหยุดชัดเจน
- **Screen reader semantics**: landmark (`header/nav/main/footer`), heading ลำดับ h1→h2, `aria-live` ของ toast/ผลค้นหา/จำนวน like, `alt` ของ cover/avatar (ออกแบบ decorative ให้ `alt=""`), ปุ่ม icon-only มีชื่อ, `lang` ของเนื้อหาบทความตาม `articles.lang`
- Zoom 200% / text-only 200% ไม่เสีย layout; touch target ≥ 44px บนมือถือ

### 12.2 Responsive & Cross-browser

- Viewport: 320, 375, 414, 768, 1024, 1280, 1536, 1920 — ไม่มี horizontal scroll (`scrollWidth <= clientWidth`), ไม่มีองค์ประกอบทับกัน, `StickyBuy`/`SaveBar`/คีย์บอร์ดมือถือไม่บังปุ่มส่ง
- แนวนอน + safe-area (iOS notch), `100dvh`, อุปกรณ์ทัชไม่มี hover-only UI (Tooltip/Spotlight/TiltArticle ต้องใช้ได้ด้วยการแตะ)
- Browser: Chromium/Firefox/WebKit สำหรับ P0/P1; WebKit แยกเข้มเพราะ autoplay/audio/IndexedDB/`backdrop-filter`/ฟอนต์ไทย/`Intl.Segmenter` แตกต่าง

### 12.3 Performance (PERF)

| ตัวชี้วัด | เกณฑ์เริ่มต้น (ปรับตาม baseline) |
| --- | --- |
| LCP / CLS / INP (หน้าหลัก, บทความ, โปรไฟล์ — mobile 4G) | ≤ 2.5s / ≤ 0.1 / ≤ 200ms |
| JS bundle ของหน้าอ่าน (initial) | ตั้ง budget จากค่าปัจจุบัน +10% (`size-limit`/`next build` output) — Editor/YouTube/Stripe/เครื่องมือ crop ต้อง lazy-load |
| บทความยาว 500KB | แสดงผล < 3s, scroll ลื่น (ไม่ตกเกณฑ์ long task > 200ms เกิน 3 ครั้ง) |
| Feed 100 ใบ / แจ้งเตือน 500 รายการ | virtualize หรือ paginate, memory ไม่พุ่งเมื่อเปิด-ปิดซ้ำ |
| OG image route | p95 < 1.5s, ไม่ timeout ใน serverless limit |
| DB (EXPLAIN) | ดู 10.5 |
| Memory leak | เปลี่ยนหน้า 100 ครั้งที่มี player/รายการเสียง → heap ไม่พุ่งเกินเกณฑ์ (ตรวจ listener/interval ไม่ค้าง) |

เครื่องมือ: Lighthouse CI (ราย PR), Playwright `trace` + `page.metrics`, k6 สำหรับ API/OG (nightly, **ไม่ยิง production**)

### 12.4 Visual Regression (`@visual`, เฉพาะ Chromium บน Docker image เดียวกันทุกครั้ง)

Hero, FeedNav, ArticleCard (ทุก mood), หน้าบทความ (3 mood × th/en × light/dark), share card ทุก preset/สัดส่วน, NameCard, โปรไฟล์, Plus page, Footer/FooterWave, หน้า error/404. **กฎ**: mask ส่วนที่เปลี่ยนได้ (วันที่, ตัวเลข view, vinyl หมุน, daily vinyl), ปิด animation (`animations: 'disabled'`), รอฟอนต์ไทยโหลด (`document.fonts.ready`), threshold 0.2%

### 12.5 SEO / Meta

`generateMetadata` ของบทความ/โปรไฟล์/หนังสือ: title, description (จาก `excerpt`), canonical, `hreflang`, OG/Twitter image (ชี้ route card), JSON-LD `Article`; บทความ draft/private/unlisted มี `noindex`; `robots.txt`/sitemap ไม่ใส่ URL ที่ไม่ควร index; slug ไทยใน canonical ถูก encode สอดคล้องกับ URL จริง

## 13. CI/CD, Coverage และนโยบายคุณภาพ

### 13.1 Pipeline (GitHub Actions หรือเทียบเท่า)

| Job | เมื่อไหร่ | ทำอะไร | Gate |
| --- | --- | --- | --- |
| `static` | ทุก PR | `tsc --noEmit`, ESLint (+ `jsx-a11y`, rule ห้าม import service-client จาก client), `forceConsistentCasingInFileNames`, i18n key parity | ต้องผ่าน |
| `unit` | ทุก PR | `vitest run --coverage` (node+dom), shard 2–4 ส่วน | ต้องผ่าน + coverage ไม่ลดลง |
| `db` | PR ที่แตะ `supabase/**` หรือ `lib/entitlements`+billing; nightly ทุกครั้ง | `supabase start` → reset → RLS/RPC/constraint/migration tests | ต้องผ่าน |
| `e2e-smoke` | ทุก PR | `@smoke` บน Chromium + mobile-chrome (≤ 5 นาที) | ต้องผ่าน |
| `e2e-p0` | ทุก PR ที่แตะ auth/billing/middleware/supabase | `@p0 @security` บน 3 browser | ต้องผ่าน |
| `e2e-full` | nightly + ก่อน release | regression ทั้งชุด 5 projects, shard 4 | แจ้ง Slack/อีเมล ไม่ block PR |
| `a11y-visual-perf` | nightly + release | axe, visual, Lighthouse CI, bundle size | block release |
| `security-scan` | nightly | `npm audit`/OSV, gitleaks, grep secret ใน `.next` | block release |

**Artifact** เก็บ: Playwright report + trace/video เฉพาะที่ล้ม, coverage lcov, screenshot diff

### 13.2 Coverage Targets

| พื้นที่ | Lines | Branches |
| --- | --- | --- |
| P0: `lib/auth`, `lib/entitlements`, `subscription/lib` (รวม webhook), `share-sign`, `middleware.ts`, cron routes | ≥ 95% | ≥ 90% |
| P1: articles/music/engagement/support lib+actions (reports/notifications: AI อีกตัวรับผิดชอบ) | ≥ 85% | ≥ 80% |
| P2: profile/reading/books/legal/ui | ≥ 75% | ≥ 70% |
| Components (jsdom) | ≥ 70% | — |

**คำเตือน**: coverage ไม่ใช่เป้าหมาย — ใช้ **mutation testing (Stryker)** กับไฟล์ P0 เพื่อยืนยันว่า assertion จับบั๊กจริง (mutation score ≥ 70% ที่ `entitlements`, `webhook`, `safe-next`, `share-sign`)

### 13.3 Flaky Policy และ Data Hygiene

- เทสต์ flaky → ติด `@flaky`, ย้ายออกจาก gate, เปิด issue, แก้ภายใน 2 สัปดาห์ มิฉะนั้นลบ
- ห้ามพึ่งลำดับไฟล์/เทสต์; แต่ละเทสต์ E2E สร้าง user/บทความของตัวเองด้วย `crypto.randomUUID()` ในชื่อ (`e2e_<uuid>`) เพื่อรันขนานได้
- global teardown ลบทุกแถวที่ขึ้นต้น `e2e_` / `dbtest_`; ตรวจอย่างเข้มว่า `SUPABASE_URL` ไม่ใช่ production ก่อนรัน (abort หากโดเมนไม่ใช่ `localhost`/`127.0.0.1`/allowlist)
- สเปคที่ใช้เวลา (grace, cooldown, วันหมดอายุ) ห้ามรอจริง — ปรับเวลาใน DB ผ่าน helper หรือใช้ `page.clock`

## 14. Roadmap การลงมือทำ (Work Packages)

แต่ละ WP เหมาะกับส่งให้ AI 1 ตัว/1 PR (เล็กพอรีวิวได้) — WP ที่ไม่พึ่งกันทำขนานได้

| WP | งาน | อ้างอิง | พึ่ง | เกณฑ์เสร็จ |
| --- | --- | --- | --- | --- |
| **Phase 0 — พื้นฐาน (1–2 วัน)** |  |  |  |  |
| WP-00 | ติดตั้ง Vitest/RTL/Playwright/fast-check, config, setup, mocks, factories, scripts `test`, `test:unit`, `test:db`, `test:e2e` | §3 | — | เทสต์ smoke 1 ตัวผ่านทั้ง node/dom/e2e |
| WP-01 | CI pipeline + local Supabase + seed E2E + `auth.setup.ts` สร้าง storageState ทุก persona | §13, §11.1 | WP-00 | รันบน CI เขียว |
| **Phase 1 — P0: เงิน + ความปลอดภัย (1 สัปดาห์)** |  |  |  |  |
| WP-10a | Unit: `safe-next`, `guards/session/access` | §4.3 | WP-00 | ครบทุกแถวตาราง (safe-next/access เขียวแล้วตาม v1.2) |
| WP-10b | Unit: `entitlements/index.ts` + `catalog.ts` (UT-ENT-01..18, UT-CAT-01..06) — **ตรวจ `index.test.ts`/`catalog.test.ts` ที่มีอยู่แล้วก่อน** แล้วเติมช่องว่าง | §4.4.2–4.4.3 | WP-00 | ครบ + mutation score ≥ 70% |
| WP-11 | Integration: Stripe webhook + `subscription/lib` + actions — **(v1.7) webhook+route audit แล้ว; เหลือ actions/customer/plans/limits/offer/upgrade/stripe/service-client + DB-BILL** | §7.1 | WP-00 | ครบทุกไฟล์ + F-NEW-35 ปิด |
| WP-12 | Integration: `middleware.ts`, cron routes, `auth/callback` | §8 | WP-00 | IT-MW-01..12 |
| WP-13 | DB: RLS matrix + privilege/RPC allowlist + constraints + **DB-ENT-01..14 / DB-CAT-01** (สคริปต์ generate จาก schema) | §10, §4.4.1 | WP-01 | ตาราง `public` ทุกตัวมีเทสต์ RLS |
| WP-14 | Unit: `share-sign/options/entitlement/links`, `search sanitize` | §5.4, 4.2 | WP-00 | ครบ |
| WP-15 | E2E: AUTH + PLUS + SEC (P0) | §11.2 | WP-01, 11, 12 | ผ่าน 3 browser |
| WP-16 | (v1.5) Security/ข้อมูลจากซอร์สใหม่: IT-PQ-03..05/09/12, IT-ARTQ-03/08, OGC-PROF-09, DB-PROF-01..05 | §15.1–15.2 | WP-13 | ปิด F-NEW-15/17/18/19/20 หรือบันทึก `it.fails` พร้อมเหตุผล |
| **Phase 2 — P1: core product (1–2 สัปดาห์)** |  |  |  |  |
| WP-20 | Unit: slug, plain-text, detect-lang, drop-cap, trend, view-stats, palette | §4.1–4.2, 5 | WP-00 | ครบ |
| WP-21 | Integration: articles actions/queries, engagement, article-view | §5.2, 7.5, **§15.2 IT-ARTQ** | WP-00 | ครบ |
| WP-22 | Unit/IT: music (youtube, meta, suggest, admin, hooks) | §6.2, **§15.2 IT-MUSA/MUSQ/VINYL** | WP-00 | ครบ |
| WP-23 | IT: support (**§15.2 IT-SUP/IT-SUPA**) · ~~reports, notifications~~ → AI อีกตัวรับผิดชอบ (ข้ามในแผนนี้) | §7.4 | WP-00 | ครบเฉพาะ support |
| WP-24 | Component: Auth forms, Editor/WriteForm, Share, Billing UI | §9 | WP-00 | ครบ P0/P1 ในตาราง |
| WP-25 | E2E: WRITE, READ, MUSIC, NOTIF, SUP/ADM | §11.2 | WP-01 | ผ่าน Chromium+WebKit |
| WP-26 | DB: triggers/RPC behavior, concurrency, purge, rate-limit | §10.4 | WP-13 | ครบ |
| **Phase 3 — P2 (1 สัปดาห์)** |  |  |  |  |
| WP-30 | profile, reading, books, legal, i18n parity, upload | §4.5–4.6, 6, 7.6, **§15.2 UT-PSTAT/SOC/PMAP/TCLIP/IMG/COVER/MPAL, IT-PQ, OGC-PROF** | WP-00 | ครบ |
| WP-31 | Component: layout/core UI/profile/notifications/music UI | §9 | WP-00 | ครบ |
| WP-32 | E2E: LIB/PRO/SET/LEG/I18N/RES | §11.2 | WP-01 | ผ่าน |
| **Phase 4 — Non-functional (1 สัปดาห์)** |  |  |  |  |
| WP-40 | a11y (axe + keyboard + reduced motion) | §12.1 | WP-25 | ไม่มี serious/critical |
| WP-41 | responsive matrix + visual regression | §12.2, 12.4 | WP-25 | baseline นิ่ง |
| WP-42 | perf budgets + Lighthouse CI + k6 | §12.3 | WP-25 | ตั้ง budget |
| WP-43 | mutation testing P0 + security scan | §13.2 | WP-10,11,14 | ≥ 70% |

**Exit criteria ต่อ Phase**: ทุก test ID ของ Phase เขียว · coverage ตามเป้า · `docs/test-findings.md` สรุป bug ที่พบ (severity + วิธีแก้แนะนำ) · ไม่มี `.only`

### 14.1 สถานะจริงใน repo + งานถัดไป (v1.6, เทียบกับ tree วันที่ 29 พ.ย. 2026)

> **ข้อจำกัด**: ยืนยันได้แค่ว่า "มีไฟล์ `*.test.ts` อยู่" จาก tree — **ยังไม่เห็นเนื้อหา ไม่ได้รัน ไม่ทราบ coverage** · "มีไฟล์" ≠ "ครอบคลุม test ID ในแผน" · ไฟล์ที่มีอยู่แล้วไม่ต้องเขียนซ้ำ ให้ *ตรวจ + เติมช่องว่าง* เท่านั้น

#### 14.1.1 ตารางสถานะ

| กลุ่ม | มีไฟล์เทสต์แล้ว | ยังไม่มีเลย | สถานะ WP |
| --- | --- | --- | --- |
| `lib/auth`, `lib/entitlements`, `lib/supabase`, `lib/images/upload`, `middleware` | ครบทุกไฟล์ | — | WP-10a/10b/12: ✅ (v1.2–1.4 ตรวจแล้ว) |
| `api/*` + `auth/callback` | 8 route มี `route.test.ts` (รวม `auth/callback`, IT-CB-01..16) | — (v1.8: `favicon.ico/route.test.ts` อยู่ใน batch8) | WP-12: ครบเมื่อ batch8 เขียว |
| `subscription/lib` (13 ไฟล์) + `api/stripe/webhook` | มีทุกไฟล์ | — | **WP-11: (v1.7) `webhook.ts`+`route.ts` audit แล้ว (+17 เทสต์, F-NEW-35..41)** · เหลือ `actions/customer/plans/limits/offer/upgrade/stripe/service-client` (DB-BILL เขียนแล้ว) |
| `articles/lib` + `share/*` | ครบ (รวม queries/cover/mood-palette ที่ v1.5 ว่าไม่มี) | — | WP-14/20/21: ตรวจเนื้อหา |
| `support/lib`, `music/lib` (admin/queries/daily-vinyl/hook-limits/parse-title/search/suggest/youtube), `profile/lib` ×9 | มีแล้ว (= งาน §15.2 ถูกลงมือแล้ว) | `music/lib`: `youtube-meta`, `yt-api`, `wave-mask`, 3 hooks (`use-*`) | WP-16/22/23/30: ตรวจ `it.fails` ว่าตรงกับ F-NEW-15..34 |
| `books/lib`, `reading/lib`, `engagement/lib`, `auth/lib` | มีแล้ว | `books/lib/coverPalette.ts` | WP-21/30 |
| `notifications/lib`, `reports/lib` | มี | — | นอกขอบเขตแผนนี้ (AI อีกตัว) |
| `lib/i18n/*` (UT-I18N key parity) | batch8: `parity.test.ts` | — | WP-30: รอผลรันจริง |
| `legal/content.ts`, `lib/palette.ts`, `fuzzy.ts`, `taxonomy.ts`, `nav.ts`, `lib/og/*` | batch8: `features/legal/content.test.ts` | ที่เหลือ | WP-30/20 |
| `scripts/*.mjs` (`clean-covers`, `stripe-setup`, `check-embeds`) | — | ไม่มี (§15 ข้อ 15) | เพิ่มใน WP-43 |
| `tests/db` | billing, books, engagement, integrity, notifications, privileges(+extra), reading-profile, reports, rls, sec-extra + snapshots · batch8: rate-limit-triggers, engagement-limits, music-suggestion, terms | **articles (publish guard/purge), music admin/daily-vinyl, support, profile (DB-PROF-01..05), share (rate limit/entitlement)** | WP-13/16/26: ทำต่อ |
| Component (`*.test.tsx`, project `dom`) | batch8: `ThemeFavicon`, `ThemeToggle` | ที่เหลือใน §9 (P0: Auth forms, Billing UI) | WP-31 เริ่มแล้ว · WP-24 ยังไม่เริ่ม |
| `tests/factories`, `fixtures`, `utils/render.tsx` | — | ไม่มี (มีแค่ `tests/mocks/supabase.ts`) | ต้องทำก่อน WP-24 |
| Playwright: `playwright.config.ts`, `e2e/**` | — | **ไม่มีเลย** | WP-01(ส่วน E2E)/15/25/32/40–42 ยังไม่เริ่ม |
| CI (`.github/workflows`) | ไม่เห็นใน tree | — | WP-01: ต้องยืนยัน |
| `docs/test-findings*.md` | batch5/6/7 | ไฟล์รวม `test-findings.md` ตามกติกา §0 | รวมไฟล์ + ปิด F-NEW ที่แก้แล้ว |

#### 14.1.2 ลำดับงานถัดไป (ทำจากบนลงล่าง)

| # | งาน | ทำไมก่อน | ผลลัพธ์ |
| --- | --- | --- | --- |
| 0 | รัน batch8 ใน repo จริง (§15.3) แล้วรัน baseline: `vitest run --coverage`, project `db`, `tsc --noEmit`, ESLint | ยืนยันสมมติฐานของ batch8 และได้ตัวเลขจริง | รายการเทสต์แดง + coverage ต่อไฟล์ |
| 1 | ปิดผล F-NEW-49, 43, 50, 45 จากเทสต์ batch8 และรัน query ตรวจ trigger/ฟังก์ชันบน staging/prod | สิทธิ์เรียก RPC และ rate limit เป็นด่านความปลอดภัย | สถานะ F-NEW |
| 2 | **P0** `subscription/lib` ที่เหลือ + ตัดสิน/แก้ F-NEW-52..55 | เงิน | รายการ ID ที่ขาด + บั๊ก |
| 3 | DB tests ที่ยังขาด: profile → articles publish guard → share rate limit → support → music admin | F-NEW-17/18/19 | `*.db.test.ts` |
| 4 | โครง Playwright: config, `auth.setup.ts`, db seed/cleanup + guard กัน production | WP-15/25/32 รออยู่ | smoke 3 ข้อ |
| 5 | Component P0: Auth forms + Billing UI | P0 ฝั่ง UI ยังว่าง | `*.test.tsx` |
| 6 | ช่องว่าง unit: `lib/palette` parity, `youtube-meta`/`yt-api`, `coverPalette` | เร็ว | 3–4 ไฟล์ |
| 7 | รวม `test-findings*.md` → `test-findings.md` | Exit criteria | 1 ไฟล์ |

#### 14.1.3 สถานะไฟล์ (v1.8) — ได้รับแล้วไม่ต้องส่งซ้ำ

**ได้รับ/ตรวจแล้ว**: `articles/lib/actions.ts`, `middleware.ts`, `access.ts`, `safe-next.ts`, `entitlements/*`, `session.ts`, ไฟล์ใน §15.2, `webhook.ts` + `api/stripe/webhook/route.ts`, `billing_stripe.sql`, `package.json`, vitest config/setup/mock, SQL ของ `trg_rate_limit` / `submit_music_suggestion` / `handle_new_user`, `20261113000005_engagement_rate_limit.sql`, `engagement.db.test.ts`, `auth/callback/route.test.ts`, `ThemeFavicon.tsx`, `ThemeToggle.tsx`, `lib/i18n/{index,t}.ts`

**ไม่ต้องสร้าง**: ไฟล์เทสต์ที่ §14.1.1 ระบุว่ามีแล้ว ให้ตรวจและเติมช่องว่างเท่านั้น · `notifications/lib`, `reports/lib` อยู่นอกขอบเขต

**ยังไม่เคยเห็น (เปิดอ่านจาก repo เมื่อถึงงานนั้น)**

| ใช้ในงาน | ไฟล์ |
| --- | --- |
| ยืนยัน batch8 | `tests/db/_helpers.ts`, `legal/content.ts`, `favicon.ico/route.ts`, นิยาม `check_rate_limit` / `is_moderator` |
| #2 | `subscription/lib/{actions,customer,plans,limits,offer,upgrade,stripe}.ts` |
| #3 | migrations ของ profile image, publish guard, share, support, purge |
| #4 | `seed.sql`, หน้า login/write, `PlusCheckout.tsx` |

## 15. ข้อสังเกตจาก Structure/Schema → เทสต์ที่ต้องเขียนเป็นพิเศษ

สิ่งเหล่านี้เห็นจากการอ่านโครงสร้าง/schema เท่านั้น **ยังไม่ยืนยันด้วยโค้ดจริง** ให้ AI ผู้รับช่วงตรวจที่สุด แล้วบันทึกผลใน `docs/test-findings.md`

| # | ข้อสังเกต | ความเสี่ยง | เทสต์ที่ควรเขียน |
| --- | --- | --- | --- |
| 1 | `features/articles/components` มี `article-card.tsx` คู่กับ `ArticleCard.tsx` — **ชื่อต่างกันแค่ตัวพิมพ์เล็ก-ใหญ่** (`article-card` vs `ArticleCard`) | บน macOS/Windows (case-insensitive) import ชนกัน, บน Linux CI/Vercel ต่างไฟล์กัน → build พังเฉพาะบางเครื่อง | เปิด `forceConsistentCasingInFileNames`, สคริปต์ตรวจชื่อซ้ำแบบ case-insensitive ใน `static` job; รัน CI บน Linux |
| 2 | `users.tagline` เป็น CHECK แบบ `NOT VALID` (สังเกตจาก migration `user_tagline_length` + dump ที่แตก) | ข้อมูลเก่าอาจเกิน 50 ตัว → UI/การแก้ไขพัง | DB: แถวเก่ายาว > 50 อ่านได้/แก้ field อื่นได้หรือไม่; component: แสดงค่ายาวไม่ทะล้น layout |
| 3 | `articles` มี FK ชื่อซ้ำ `articles_series_fk` สองตัว (`series_id`→`series.id` และ `author_id`→`series.author_id`) — น่าจะเป็น composite FK ที่ dump แตกเป็นสองแถว | ถ้าไม่ใช่ composite จริง → ผูกบทความกับ series ของคนอื่นได้ | DB: `series_id` ของคนอื่น → ต้องล้ม (รวมใน DB-RULE) |
| 4 | `follows` ไม่มี CHECK `follower_id <> following_id` ใน dump | follow ตัวเองทำให้ตัวนับเพี้ยน | DB + IT-PROF: self-follow ต้องถูกปฏิเสธ |
| 5 | ✅ แก้แล้วใน migration `entitlements_core`: มี `subscriptions_one_live_per_user` และ `subscriptions_provider_ref_key` (partial unique) — dump เดิมไม่แสดง index | เหลือยืนยันว่า prod มี index ทั้งสอง และ webhook รับ 23505 แบบ idempotent (F-NEW-36) | DB-MIG + IT-HOOK-05 + DB-ENT-10 |
| 6 | `reports` ไม่มี UNIQUE(reporter,target) ใน dump | รายงานซ้ำท่วมคิว staff ถ้าการกันอยู่แค่ RPC | DB-RULE `report_article` ซ้ำ + ยิงพร้อมกัน |
| 7 | `likes`/`saves` ไม่ตรวจว่าบทความ published ที่ระดับ schema | like draft/private ของคนอื่นได้ถ้า RLS หลวม | RLS matrix `likes` |
| 8 | `notification_seen` ไม่มี FK/มี PK 3 คอลัมน์ และ `rate_limits`/`share_rate_hits` เติบโตโดยไม่เห็นงานล้าง | ตารางบวม ช้าลง | DB: งานล้างข้อมูลเก่ามีหรือไม่; perf test แถวบวม 1M |
| 9 | `article_daily_stats`, `ai_cache`, `music_suggestions.ai_verdict`, `user_*_affinity` มีตาราง แต่ใน tree **มองไม่เห็น writer** (อาจอยู่ใน RPC/cron/Edge Function) | สถิติ/แนะนำไม่เคยอัปเดต | ค้นหาว่าใครเขียน; เขียน DB/E2E ยืนยันว่าหลังอ่านบทความแล้วค่าเปลี่ยนจริง |
| 10 | `user_name_history.old_username` เป็น PK → username เก่าถูกจองถาวร แม้เจ้าของเดิมกลับไปใช้? | ผู้ใช้เปลี่ยนกลับชื่อเดิมไม่ได้ / ชน PK เมื่อเปลี่ยนไป-กลับ-ไป | DB + E2E PRO-02: A→B→A ต้องมีพฤติกรรมที่ตัดสินใจไว้ชัด |
| 11 | `users` มีทั้ง `links jsonb` และคอลัมน์ `website_url/facebook_url/instagram_url/twitter_url/x_url` | ข้อมูลซ้ำซ้อน แสดงซ้ำ/หาย | UT `profile-mapper`: ไม่ซ้ำ, `twitter`=`x` |
| 12 | `share_events.day`/`article_views.day` ใช้ **UTC** แต่ผู้ใช้ส่วนใหญ่อยู่ UTC+7 | วันกลางคืนไทยนับผิดวัน / กราฟกิจกรรมเพี้ยน | `UT-DAILY`, `UT-PROF stats`: เวลา 00:30 ไทย → วันไหน |
| 13 | มี `app/[locale]/loading/page.tsx` คู่กับ `loading.tsx` และ `app/favicon.ico/route.ts` (โฟลเดอร์ชื่อ `.ico`) | route ซ้อน/พฤติกรรมไม่ชัด | IT: `/favicon.ico`, `/th/loading` ตอบตามที่ตั้งใจ |
| 14 | Migration ขาดเลข (`...021000002/3`, `...025000002`) และมี snippet SQL นอก migration | ความไม่แน่นอนว่า prod ตรง repo | DB-MIG |
| 15 | `scripts/*.mjs` (`check-embeds`, `clean-covers`, `stripe-setup`) ทำงานกับของจริง | `clean-covers` ลบไฟล์ผิด / `stripe-setup` สร้าง product ซ้ำ | เทสต์แบบ `--dry-run` + idempotent บน sandbox |
| 16 | ยังมี `Hero`, `AmbientFeed`, `TiltArticle`, `Spotlight` ภาพ/เสียง/อนิเมชันหนัก | ปัญหา perf/a11y บนมือถือรุ่นกลาง-ล่าง | §12.1–12.3 |

### 15.1 ข้อค้นพบที่ยืนยันกับซอร์สแล้ว (`features/articles/lib/actions.ts`)

ยืนยันด้วยการรันโค้ด JS จริงสำหรับ F-NEW-01/02/04/05 (surrogate, `new URL()` normalise `..`, stack overflow ที่ลึก 30,000 ชั้น, ลำดับการประเมิน argument) — รายละเอียดเต็มใน `docs/test-findings.md`

| ID | Severity | ข้อค้นพบ | เทสต์ |
| --- | --- | --- | --- |
| F-31 | P1 | `title.slice(0,150)` ตัดกลาง emoji → lone surrogate → Postgres/JSON ปฏิเสธ → ผู้ใช้เห็น "บันทึกไม่สำเร็จ" | IT-ART-15 |
| F-NEW-01 | P2 | `hasForeignImage` ใช้ `startsWith` อย่างเดียว → `.../<uid>/inline/../../คนอื่น/…` ผ่าน แล้วเบราว์เซอร์ normalise ไปโฟลเดอร์คนอื่น (cover ตรวจ regex แต่ inline ไม่ตรวจ) และตรวจเฉพาะ node ชื่อ `figure` | IT-ART-54 |
| F-NEW-02 | P1 | คอมเมนต์ว่า "ฝั่ง server ไม่เชื่อ client" แต่ `input.title.trim()`, `input.lang.lang`, `input.moods.length` (ตอน publish) throw `TypeError` เมื่อ shape ผิด → 500 แทน `{ok:false}` | IT-ART-55 |
| F-NEW-03 | P1 | `create_article` สำเร็จแต่ `set_article_books` ล้ม → คืน error **ไม่มี id** → ผู้ใช้กดบันทึกซ้ำ = สร้าง draft ซ้ำ; คอมเมนต์เขียนว่า "atomic" แต่ขั้นแนบหนังสือแยก RPC | IT-ART-52/53 |
| F-NEW-04 | P1 | `excerpt.slice(0,160)` มีปัญหา surrogate เดียวกับ F-31 (และอาจตัดกลาง grapheme ไทย) | IT-ART-56 |
| F-NEW-05 | P3 | `hasForeignImage` (และ `docToPlainText` ถ้าเป็น recursive) ล้ม stack ที่ doc ลึก ~30k ชั้น ซึ่งยังอยู่ใต้ 450 KB → `RangeError` ไม่ถูกจับ | IT-ART-57 |
| F-NEW-06 | P2 (UX) | บทความของคนอื่น/ไม่พบ → RPC `42501` ถูก map เป็น `errLogin` ("กรุณาเข้าสู่ระบบ") ทั้งที่ login อยู่ | IT-ART-35 (หมายเหตุ) |
| F-NEW-07 | P1 | ไม่มี `revalidatePath/Tag` หลังสร้าง/แก้/ลบ — ถ้าหน้า `/drafts`, feed, หน้าบทความถูก cache จะเห็นข้อมูลเก่า (ต้องยืนยันว่าเป็น dynamic) | IT-ART-58 (todo) |
| F-NEW-08 | P1/P2 | ✅ matcher `.*\\..*` เจอจุดที่ไหนก็ข้าม middleware ทั้ง path → หน้าที่ต้อง login แบบ dynamic ที่ param มีจุด (`/th/articles/a.b/edit`) ไม่ถูก redirect (ยืนยันด้วย path-to-regexp ของ Next) · แก้: `.*\\.[^/]+$` | IT-MW-05c |
| F-07 | P1 | ✅ `getUser()` ไม่มี try/catch → exception ทำให้หน้า public ที่มี cookie ล่มด้วย | IT-MW-11c |
| F-NEW-09 | P3 | ดูแค่ tag แรกของ Accept-Language, ไม่สน q (`fr,en` → th) | IT-MW-01c |
| F-NEW-10 | P2 | `setAll` ไม่รับ headers (Cache-Control) จาก @supabase/ssr เวอร์ชันใหม่ → response ที่มี Set-Cookie อาจถูก CDN cache (ต้องเช็กเวอร์ชันที่ใช้) · **(v1.7) `@supabase/ssr ^0.5.2` = 0.5.x → ยังไม่เกิด จะเกิดเมื่ออัปเกรด** | IT-MW-10d (todo) |
| F-NEW-11 | ✅ ปิด | `featureLimit` คืน 0 เมื่อ value ไม่ใช่ number — **ตรงกับ DB** (`feature_limit()` ทำเหมือนกัน, ไม่จำกัด = `-1`, trigger บังคับตัวเลขตอน enabled) ไม่ใช่บั๊ก · เหลือแค่คอมเมนต์คอลัมน์ `plan_features.value` ที่เขียน "0 / -1 = ไม่จำกัด" ขัดกับหัวไฟล์ (0 = ไม่ได้สิทธิ์) | UT-ENT-12 ✅ |
| F-NEW-12 | P2 | ✅ ยืนยันจาก `session.ts`: `getAuthUser` ไม่มี try/catch (และทิ้ง `error` ของ `getUser()`) → `createClient()`/cookies throw แล้ว gate ล้มทั้งหน้า · `IT-ENT-06` ล็อกพฤติกรรมนี้เป็น "ถูก" — ตามกติกาข้อ 1 ควรเป็น `it.fails` ถ้า spec คือ fail closed | IT-ENT-06 |
| F-NEW-13 | P3 | `NONE` เป็น object เดียวที่ใช้ซ้ำและ mutable (`features` เขียนทับได้) → caller ที่แก้ผลลัพธ์ทำให้ทุก request ต่อมาเพี้ยน · ควร `Object.freeze` หรือคืน object ใหม่; และไม่ได้ validate `plan` เป็น string | UT-ENT-04 (+ เทสต์ frozen) |
| F-NEW-14 | P3 (obs) | regex `featureFromDbError` ยึด `^…$` — ข้อความหลายบรรทัด/มี prefix คืน null (ยืนยันด้วยการรัน) · แต่ `raise exception` ใน Postgres ส่ง DETAIL แยกฟิลด์ และ supabase-js ให้ `message` เปล่าๆ → ความเสี่ยงต่ำ · ต้องดู `20261106000001_entitlements_enforcement.sql` ว่า raise ข้อความอะไรจริง · เทสต์ UT-ENT-19 ล็อกเป็น null อยู่แล้ว | UT-ENT-19 |
| F-NEW-15 | P1 | `getFeed(tab:'following')`: `followingIds()` ไม่มี limit (PostgREST `max-rows` ตัดเงียบที่ ~1000) แล้วส่งทั้งก้อนเข้า `.in('author_id', …)` → URL ยาวเกินเพดาน gateway เมื่อติดตามหลายร้อยคน (โค้ด `getForYou` จำกัด 100 ด้วยเหตุผลนี้เอง แต่ following ไม่จำกัด) → ฟีดล้ม/ขาดเงียบ | IT-ARTQ-03 ⚙ |
| F-NEW-16 | P1 | `getArticlesByUser` cap 200 (`USER_LIMIT`) แต่ `share-card.tsx` ใช้ `list.length` เป็นจำนวน "stories" และ `computeProfileStats(list)` คิด นาที/mood/หมวด จากก้อนเดียวกัน → ผู้เขียน 201+ เรื่องเห็นเลขต่ำกว่าจริง (หน้าโปรไฟล์น่าจะใช้ list เดียวกัน — ยืนยันที่ `u/[username]/page.tsx`) | OGC-PROF-05, UT-PSTAT-13 |
| F-NEW-17 | P1 (ต้องยืนยัน DB) | `renderShareCard` ให้ satori **ดึง `cover_path`/`avatar_path` ฝั่ง server** → ถ้าค่าชี้ host ภายในได้ = SSRF · ด่านเดียวที่เห็นคือ `isOwnImage` (ใน server action) กับ trigger `users_links_t` (ยังไม่เห็นซอร์ส) · ผู้ใช้ยิง PostgREST ตรงด้วย JWT ตัวเอง (ข้าม action) ได้หรือไม่ ต้องพิสูจน์ที่ DB | DB-PROF-01, OGC-PROF-09 |
| F-NEW-18 | P1 (ต้องยืนยัน) | ผู้เขียนที่ถูก soft-delete: `getUser` กรอง `deleted_at` แต่ `getFeed/getArticle/getArticlesByUser/getLibrary` ไม่กรอง `author.deleted_at` → บทความอาจยังโผล่ ถ้ากระบวนการลบผู้ใช้ไม่ซ่อนบทความตาม | DB-PROF-05, IT-ARTQ-08 |
| F-NEW-19 | P2 | `isOwnImage` ใช้ `startsWith` → `…/profile-images/<uid>/../<อื่น>/x.jpg` ผ่าน (แบบเดียวกับ F-NEW-01) แล้วเบราว์เซอร์/satori normalise ไปที่อื่นบน host เดียวกัน · ผูกกับ `NEXT_PUBLIC_SUPABASE_URL` (มี `/` ท้าย = ปฏิเสธทุกรูป) และ migration `media_base_url` บอกว่าอาจมี base/CDN อื่น | IT-PQ-04/05 |
| F-NEW-20 | P2 | `changePassword` เช็ค `> 72` ด้วย `.length` (หน่วย UTF-16) ไม่ใช่ **ไบต์** ทั้งที่คอมเมนต์บอก bcrypt 72 ไบต์ → รหัสผ่านไทย 30 ตัว (90 ไบต์) ผ่านด่านนี้ แล้วถูก Auth ปฏิเสธ/ตัด (แล้วแต่เวอร์ชัน) → ได้แค่ `password_failed` · ตรวจ signup/reset ด้วย | IT-PQ-12 |
| F-NEW-21 | P2 | (กลุ่ม F-NEW-02) `updateProfile` เรียก `normalize(form)` ก่อนตรวจ shape → `{}`/ไม่ใช่ string = TypeError 500 · เช่นเดียวกับ `updateTrackMeta` (`a.title.trim()`, `a.moods.map`) และ `approveSuggestion` (`a.hooks.length`) · ตัวอย่างที่ทำถูก: `submitSupport` (`cut()` ทนทุก shape) | IT-PQ-09, IT-MUSA-04/06, IT-SUP-13 |
| F-NEW-22 | P2 | `updateProfile` ไม่ตรวจจำนวนแถวที่ถูกแก้ → RLS/`deleted_at` ทำให้ 0 แถว ได้ `{ok:true}` เงียบ | IT-PQ-10 ⚙ |
| F-NEW-23 | P2 | ไม่มี `revalidatePath/Tag` หลัง `updateProfile` และหลัง music admin สำหรับหน้าสาธารณะ (`/u/…`, `/music`, feed) — มีแค่ `revalidatePath(admin)` + tag `daily-vinyl` · การ์ดโปรไฟล์ cache CDN 1 ชม. (`s-maxage=3600`) → เปลี่ยน avatar แล้วแชร์ได้ภาพเก่า (ตัดสินเป็น spec) · **(v1.7) `next ^15` → `revalidateTag` 1 อาร์กิวเมนต์ถูกต้อง; คอมเมนต์ที่อ้าง Next 16 ล้าสมัย** | IT-MUSA-03, E2E PRO |
| F-NEW-24 | P2 | `getTrackOptions` ไม่กรอง `status='approved'`/`availability` และไม่มี limit (ดึงทั้งคลัง) ขณะที่ `listThemeClips` กรองครบ · `getClip` ไม่เช็คสถานะ clip/track → ผู้เขียนเลือก/ผู้อ่านเล่นเพลงที่ถูกปิดได้ (ถ้า RLS ไม่กัน) | IT-MUSQ-03/04 ⚙ |
| F-NEW-25 | P2 | music admin: `approveSuggestion` ไม่ validate (moods 1–3, title trim/ว่าง, hooks shape/NaN/start<end) ต่างจาก `updateTrackMeta` ที่ตรวจ moods · **`hook-limits.ts` (5–60 วินาที) ไม่ถูกใช้ฝั่ง server เลย** → กฎอยู่ที่ DB อย่างเดียว · `map(Number)` ปล่อย NaN/ทศนิยม · พารามิเตอร์ `videoId` ไม่ถูกใช้ · ข้อความ error ภาษาอังกฤษล้วน ('Admin only','No hook','Title required') ในแอปที่ default ไทย | IT-MUSA-04..06, DB-MUS |
| F-NEW-26 | P2 | `submitSupport`: ไม่ตั้ง `SUPPORT_HASH_SALT` **และ** ไม่มี service key → salt = `''` → แฮช IP แบบไม่มีเกลือ (IPv4 ไล่ย้อนได้) แต่เงียบ · ไว้ใจ `x-forwarded-for` ตัวแรก (ปลอมได้ถ้าไม่ผ่าน proxy ที่เขียนทับ → rate limit ต่อ IP หลบได้เมื่อ self-host) | IT-SUP-08 |
| F-NEW-27 | P2 | `share-card.tsx` ไม่ทนความล้มเหลว: ฟอนต์ fallback ไป Google ด้วย `fetch` **ไม่มี timeout** และ CSS เปลี่ยนรูป = throw · รูปปก/avatar โหลดไม่ได้ → satori throw → 500 ทั้งใบ (ควรถอยเป็นไม่มีรูป) · ฟอนต์อ่านจาก `process.cwd()/src/assets/fonts` ซึ่งบน serverless ต้องถูก trace เข้า bundle | OGC-PROF-07/08 |
| F-NEW-28 | P2 (UX) | `COVER_VIEWS` ใน `profile-image.ts` จำลองปกสูงคงที่ (176/240px → อัตราส่วน ~2.2/3.2/6.0) แต่ `COVER_PROFILE_CLASS` ปัจจุบัน = `aspect-[4/1] min-h-40 max-h-[40vh]` (desktop ควรเป็น ~4:1) → ภาพ preview ตอนครอปไม่ตรงปกจริง · ชื่อ `COVER_VIEWS` ซ้ำกับ `articles/lib/cover.ts` คนละความหมาย | E2E PRO-cover, UT-IMG-09 |
| F-NEW-29 | P2 | `getMyDraft/getMyArticle/getArticlesByBook` ส่ง id ที่ไม่ใช่ UUID เข้า PostgREST → 22P02 → `throw` → 500 แทน null/404 (`/th/drafts/xyz`, `/th/b/xyz`) — ต้องดูว่า page ตรวจก่อนหรือไม่ | IT-ARTQ-11/14 |
| F-NEW-30 | P2 (perf) | `getMyDrafts` ดึง `plain_text` **เต็มของ 60 เรื่อง** เพื่อเอาท้าย 160 ตัวอักษร (เรื่องละ ~100 KB ≈ 6 MB/request) และไม่มี pagination เกิน 60 | IT-ARTQ-09 |
| F-NEW-31 | P3 | กลุ่มเดียวกับ F-31/F-NEW-04 (ตัดกลาง surrogate/วรรณยุกต์): `cut()` ใน support actions (120/4000), `note()` ใน admin-actions, `truncate()` ใน `social.ts`, `tailOf` `.slice(-160)`, `pen_name[0]` ใน share-card → ทำ util กลาง `sliceByCodePoint` แล้วเทสต์แบบ table-driven ที่เดียว | UT-SOC-09, IT-SUP-14, OGC-PROF-07 |
| F-NEW-32 | P3 | `moodPalette`: `real` นับ token ซ้ำ (`['wine','wine','wine']` → real=3 ทั้งที่มีสีจริง 1) → ลดความเข้มสีสังเคราะห์ผิด · `WHEEL` hardcode ต้องตรง `COLOR_TOKENS`/ลำดับ hue ใน `lib/palette.ts` | UT-MPAL-05/07 |
| F-NEW-33 | P3 | `daily-vinyl`: ไม่มี clip + `duration_sec` 0/null → ช่วงเล่นยาว 0 วินาที · floor/ceil ขยายฮุคได้สูงสุด ~2 วินาที (เกิน `HOOK_MAX_MS`) · env หาย → คืน `track:null` เงียบ | IT-VINYL-04/07 |
| F-NEW-34 | P3 | `admin-actions`: ลำดับ validate/guard ไม่คงที่ (`setSupportStatus` คืน `not_found` ให้คนนอกทีมเมื่อ id ผิดรูป แต่ 404 เมื่อ id ถูกรูป ขณะที่ `fetchSupportDetail`/`reveal` guard ก่อน) · `item()` ไม่เช็ค `data` null (ได้ `ok:true, item:null`) · `bad` เป็น object ร่วม | IT-SUPA-10/11 |
| F-NEW-35 | ปิดแล้ว (ไม่ใช่บั๊ก) | ข้อกังวลเดิมไม่จริง: `billing_revoke_period` และ kind `refunded` อยู่ใน migration sec P2 (ยืนยันด้วย psql บน local) | DB-BILL (มีใน billing.db.test.ts) |
| F-NEW-36 | P2 | บัตร: ผู้ใช้มีแถว live จากช่องทางอื่น → `subscriptions_one_live_per_user` ชน 23505 → webhook 500 ซ้ำทั้งที่จ่ายแล้ว (PromptPay มี `unapplied` แต่บัตรไม่มี) | DB-BILL |
| F-NEW-37 | P2 (ยืนยันพฤติกรรมใน sandbox) | บัตร live ทับ PromptPay live → PromptPay ถูก `canceled` เวลาที่จ่ายไว้หาย ไม่มีเครดิต | DB-BILL |
| F-NEW-38 | P2 (spec) | ไม่มี `charge.dispute.closed` (ชนะแล้วไม่คืนสิทธิ์) · คืนเงินบัตรไม่ถอนสิทธิ์ | ภาคผนวก ข้อ 5 |
| F-NEW-39 | P3 | `getStripe()` ล้ม → 400 "invalid signature" ไม่มี log | IT-HOOK-27c (`it.fails`) |
| F-NEW-40 | P3 | `metadata.user_id` ไม่เทียบกับ customer/session ที่ผูก | IT-HOOK-16/16b (`it.fails`) |
| F-NEW-41 | P3 | `syncSubscription` อ่าน-แล้ว-เขียนไม่มี lock → event ขนานอาจเขียนสถานะเก่าทับใหม่ | WP-26 |
| F-NEW-42 | ✅ (local) | `trg_rate_limit` ผูก `likes, saves, follows, reports, music_clips, book_domain_requests` และ `check_rate_limit(text,int,int)` มีอยู่จริง (psql บน DB local, 30 พ.ย.) · plpgsql ไม่ตรวจฟังก์ชันที่เรียกตอนสร้าง จึง **ต้องรันตรวจบน staging/prod ด้วย** | DB-RL-01..03 |
| F-NEW-43 | P1 (local: ไม่พบ trigger window > 7200 วิ · limiter อื่นยังไม่ตรวจ) | `_rl_over` และท้าย migration engagement ลบ `rate_limits` ที่เก่ากว่า 2 ชม. **ทุก key** → ตัวนับที่ window ยาวกว่านั้นและใช้ตารางเดียวกันถูกล้างก่อนเวลา = หลบ limit ได้ | DB-RL-04 |
| F-NEW-44 | P3 (spec) | `trg_rate_limit` และ `submit_music_suggestion` ยกเว้น staff แต่ `set_article_like/save` และ `set_follow` ไม่ยกเว้น | DB-ENG-26 (ล็อกพฤติกรรมปัจจุบัน) |
| F-NEW-45 | P2 (ไม่พบบน local) | `submit_music_suggestion` ตรวจ admin จาก `p_user` แต่ moderator ผ่าน `is_moderator()` ซึ่งน่าจะอิง `auth.uid()` → เรียกผ่าน service role แล้ว moderator ยังถูกจำกัด | DB-MSUG-06 |
| F-NEW-46 | P2 | `handle_new_user`/CHECK ตรวจแค่รูปแบบ `terms_version` → client บันทึก `2999-01-01` หรือ `2026-99-99` ได้ · ถ้า `LegalGate` เช็กแบบ "เก่ากว่า" จะไม่ถูกถามอีก | DB-TERMS-07 |
| F-NEW-47 | P3 | คุกกี้ `theme` มีค่า `system/light/dark` → `/favicon.ico` ให้ไอคอนสว่างเมื่อเป็น `system` แม้ OS มืด (`ThemeFavicon` แก้ให้เฉพาะในหน้าที่รัน JS) | IT-FAV-02 |
| F-NEW-48 | P3 (a11y) | `ThemeToggle`: `aria-label` ทับข้อความบนปุ่ม screen reader จึงไม่ได้ยินธีมปัจจุบัน (WCAG 2.5.3) | CT-THEME-03 (`it.fails`) |
| F-NEW-49 | P0 (ไม่พบบน local · staging/prod ยังไม่ตรวจ) | `submit_music_suggestion` เป็น `security definer` และเชื่อ `p_user` · SQL ที่เห็นไม่มี `revoke` → ถ้า client execute ได้ (หรือมี overload ใหม่ที่ได้สิทธิ์ default) จะส่งแทนคนอื่นและใช้สิทธิ์ admin หลบ limit ได้ | DB-MSUG-01/02 |
| F-NEW-50 | แก้แล้วบน local (20261130000001) | like/save/follow ถูกจำกัดสองชั้น (RPC + trigger) · ถ้า trigger เข้มกว่าหรือใช้ key เดียวกัน ผู้ใช้ถึงเพดานก่อนกำหนด และ RPC จะ **throw** แทนคืน `{ok:false,code:'rate_limited'}` | DB-ENG-15..17 |
| F-NEW-51 | ปิดแล้ว | คำ placeholder ใน `editor-dict.ts` (อยู่ในส่วนที่ไม่ถูกใช้) ถูกลบแล้ว | UT-I18N-05 |
| F-NEW-52 | P1 (sandbox) | `billing_grant_period` อ่าน `current_period_end` โดยไม่ล็อก → จ่ายพร้อมกัน 2 รายการ บันทึกครบแต่ต่ออายุแค่รายการเดียว · แก้: `pg_advisory_xact_lock` ต่อผู้ใช้ตอนต้นฟังก์ชัน | DB-BILL-32/33 |
| F-NEW-53 | P1 (sandbox) | มีแถวช่องทางอื่น `past_due`/`active` ที่หมดสิทธิ์แล้ว → จ่าย PromptPay แล้วยังเป็น Free (grant ดูแค่ status แต่ตัวคิดสิทธิ์ดูวันที่ด้วย) | DB-BILL-27/28 |
| F-NEW-54 | P2 (sandbox) | `billing_upsert_subscription` ไม่เทียบ `user_id` ตอน conflict → ส่ง ref ของ A ให้ B แล้วแถวของ B ถูกยกเลิกและแถว A ถูกแก้ (เรียกได้จาก server เท่านั้นตามดีไซน์) | DB-BILL-25 |
| F-NEW-55 | P2 spec (sandbox) | refund รายการที่ใช้หมดอายุแล้ว หักเวลาจากรายการที่ซื้อทีหลัง | DB-BILL-31 |
| obs (v1.5) | P3 | `profile/lib/queries.ts` เป็น `'use server'` และ `actions.ts` ห่อซ้ำ → ทุก export (`getUser`, `getMyProfile`, `listThemeClips`…) เป็น endpoint · `support ctx.from` เป็นค่าจาก client ไม่ตรวจ origin → UI ทีมงานห้ามใช้เป็น `href` ตรงๆ · `getFeed` รับ `limit`=NaN, `getLibrary(kind)` รับค่านอก enum ถ้า page ไม่ validate · `toArticle` fix `editors_pick:false`/`reads_completed:0` · ฟีดกรอง `lang` แบบ `eq` → บทความ mixed ไม่โผล่ใต้ตัวกรองภาษา (ยืนยัน spec) | — |
| obs | P3 | `cover_path` เก็บ **URL เต็ม** ไม่ใช่ path ใน bucket → ผูกกับโดเมน Supabase; `music_clip_id` ที่ไม่พบยังถูกส่งไป DB (ทิ้งเฉพาะ hook) → ล้มที่ FK เป็น `errSave` ทั่วไป; `lang.lang` ไม่ตรวจ regex ฝั่งแอป | — |

### 15.2 สเปกเทสต์จากซอร์สจริง (v1.5) — ไฟล์ที่ ณ v1.5 ยังไม่มีเทสต์ (ปัจจุบันมีแล้ว ดู §14.1.1)

**ธรรมเนียม**: `it.fails` = โค้ดปัจจุบันผิดตามกติกาข้อ 1 (เมื่อแก้โค้ดแล้วให้เปลี่ยนเป็น `it`) · ⚙ = mock ไม่รู้ไวยากรณ์/พฤติกรรม PostgREST ต้องมี DB test คู่ (local Supabase) · Mock เฉพาะ `@/lib/supabase/server|admin`, `@/lib/auth/session|guards`, `next/headers|cache`, `server-only`, `react` `cache` (ใช้ `tests/mocks/supabase.ts` — ยังไม่ได้ตรวจ API) · ฟังก์ชัน pure ทดสอบสองรอบ `TZ=Asia/Bangkok` และ `TZ=UTC`

### A. Pure (UT, node) — P2

**UT-SOC `profile/lib/social.ts`**

| ID | Case | Expected |
| --- | --- | --- |
| 01 | `instagram` `https://instagram.com/chukitana/` | `@chukitana` |
| 02 | `x` `https://x.com/chukitana?s=20` / `twitter.com/chukitana` / path `/@chukitana` | `@chukitana` (ไม่เป็น `@@`) |
| 03 | `instagram.com/p/ABC`, `x.com/intent/follow`, `x.com/i/status/1` | ชื่อโดเมน (`instagram.com`, `x.com`) |
| 04 | `facebook.com/profile.php?id=1` / `facebook.com/chuki.tana` | `facebook.com` / `@chuki.tana` |
| 05 | `website` `https://www.mysite.com/` / `…/path/` | `mysite.com` / `mysite.com/path` |
| 06 | handle ไทย percent-encoded / `%E0%B8` เสีย | ถอดเป็นไทย / ไม่ throw คืนค่าดิบ |
| 07 | ไม่ใช่ URL (`abc`, ว่าง, `facebook.com/x` ไม่มี scheme) | ตัด scheme/slash ท้าย, ไม่ throw |
| 08 | ยาว > 40 | 39 ตัว + `…` |
| 09 | emoji/สระไทยคร่อมจุดตัด | `it.fails` ไม่มี lone surrogate (F-NEW-31) |
| 10 | lock พฤติกรรม: `m.facebook.com/foo`, `localhost:3000`, IDN | บันทึกผลปัจจุบัน (obs) |

**UT-PSTAT `profile/lib/stats.ts`** (`vi.setSystemTime('2026-11-26T05:00:00Z')`)

| ID | Case | Expected |
| --- | --- | --- |
| 01 | list ว่าง | moodShares `[]`, topCategory undefined, palette 3 สีไม่ซ้ำ/ห่าง ≥ MIN_GAP, firstPublishedAt undefined, activity ทุกช่อง 0 |
| 02 | ขนาด/จุดเริ่ม activity ที่วันพฤหัส 26 พ.ย. 2026 | **180 ช่อง**, ช่องแรก `2026-05-31` (อาทิตย์), ช่องสุดท้าย `2026-11-26` |
| 03 | ขอบวันไทย: `2026-11-25T16:59:59.999Z` vs `17:00:00.000Z` | ตกคนละวัน (25 / 26 ไทย) ทั้ง TZ=UTC และ Bangkok |
| 04 | `published_at` อนาคต / เก่ากว่าหน้าต่าง / `null` / `''` / `'abc'` | ไม่นับ ไม่ throw |
| 05 | `activeWeeks`, `activityTotal` | นับเฉพาะในหน้าต่าง; สัปดาห์ละ ≥ 1 เรื่อง |
| 06 | moodShares | ตัด mood ที่ไม่รู้จักก่อนหาร, top 5, `pct` ปัดตาม count/total (ผลรวมอาจ ≠ 100 — lock), เสมอกัน → ลำดับคงที่ |
| 07 | topCategory | หมวดที่พบมากสุด; slug ไม่อยู่ใน categories → undefined |
| 08 | palette | ข้ามสีเฉดใกล้ (< 35°), เติมจาก FALLBACK ไม่ซ้ำ, token ไม่รู้จักไม่ทำให้ซ้ำ |
| 09 | langs | `lang_mix` → key ตัวพิมพ์ใหญ่ไม่ซ้ำ; ไม่ mix → `lang` |
| 10 | totals | `reading_minutes`/`save_count` null/0 ไม่ NaN; `soundtrackCount` นับ `clip_id` truthy |
| 11 | firstPublishedAt | เก่าสุด (ISO); ข้ามค่า NaN |
| 12 | ไม่ mutate input (`Object.freeze` list) | ผ่าน |
| 13 | ส่ง draft (`published_at` null) เข้ามา | ยังถูกนับใน moods/นาที/saves → lock + IT ที่ page ว่าส่งเฉพาะ published/public (F-NEW-16) |

**UT-PFORM / UT-PMAP / UT-TCLIP / UT-IMG / UT-COVER / UT-MPAL / UT-HOOK**

| ID | Case | Expected |
| --- | --- | --- |
| PFORM-01 | `normalize` | trim ทุกช่อง; `isDirty` ไม่ dirty เมื่อต่างแค่ช่องว่างท้าย |
| PFORM-02 | `TAGLINE_MAX` | = 50 ตรง DB (DB-PROF-03); emoji 26 ตัว = 52 หน่วย UTF-16 → JS ปฏิเสธแต่ DB (char_length) อาจผ่าน — บันทึกเป็น obs |
| PFORM-03 | `SOCIALS` | key ครบ 4 ตรง `ProfileForm`, `id` ไม่ซ้ำ |
| PMAP-01 | `userToForm` | null → `''` ทุกช่อง |
| PMAP-02 | `formToUpdate` | `''` → `null` (tagline/bio/social/themeClipId) ยกเว้น `pen_name`; ไม่มี `id/username/follower_count` |
| PMAP-03 | `ImagePaths` | undefined → ไม่มีคีย์; `null` → คีย์เป็น null (ลบรูป); string → ส่งค่า |
| TCLIP-01 | `toThemeClip` | null/undefined/`[]` → null; array → ตัวแรก; track null/`[]` → null |
| TCLIP-02 | `playable` | true เฉพาะ `status=active ∧ embeddable ∧ availability=available` (ตาราง 4 ชุด); `video_id`=`provider_track_id` |
| TCLIP-03 | `themeClipSelect(false/true)` | `!inner` เฉพาะ true; `USER_THEME_CLIP_EMBED` อ้าง FK `users_theme_clip_id_fkey` → DB-MIG ยืนยันว่ามีจริง ⚙ |
| IMG-01 | `visibleBox(3)` | `{0,0,1,1}` |
| IMG-02 | `visibleBox(6)` | `h=0.5`, `y=0.15` (anchor 0.3) |
| IMG-03 | `visibleBox(390/176)` | `w≈0.739`, `x=(1-w)/2`, `y=0` |
| IMG-04 | property: ทุก view | `x+w ≤ 1`, `y+h ≤ 1`, ค่า ≥ 0 |
| IMG-05 | `openImage` (mock Image/URL) | type นอก ALLOWED → `ImageError('type')`; size = maxBytes ผ่าน, +1 ล้ม; ต่ำกว่า min → `dimensions` + revoke URL; decode ล้ม → `decode` + revoke |
| IMG-06 | `cropToBlob` (mock canvas) | `w=min(outW, round(a.width))`, `h=round(w/ratio)`; `toBlob` null → `ImageError('decode')` |
| IMG-07 | E2E fixture รูป EXIF หมุน / PNG โปร่งใส | ครอปถูกทิศ / พื้นหลังขาวใน JPEG (Chromium+WebKit) |
| IMG-09 | drift: ปกจริงที่ 390/768/1440 px (วัดด้วย Playwright) เทียบ `COVER_VIEWS.ratio` | ต่างไม่เกิน ±5% — **คาดว่าล้ม** (F-NEW-28) |
| COVER-01 | `heroRatio(1920,1080)` / `(390,844)` | ≈ 2.963 / 16:9 |
| COVER-02 | `COVER_HERO_CLASS` | `56.25vw` = 100/`COVER_RATIO` (parity) |
| MPAL-01 | `moodPalette(['wine'])` | `['wine','accent','plum']`, real=1 |
| MPAL-02 | 2 mood `['wine','accent']` | `['wine','accent','olive']`; 3+ → 3 ตัวแรก |
| MPAL-03 | `[]`/token ไม่รู้จัก/fallback ไม่รู้จัก | base=`accent`, real=1 |
| MPAL-04 | property (fast-check ทุกการเรียง WHEEL ∪ unknown) | ได้ 3 สี **ไม่ซ้ำ** เสมอ (ยกเว้นกรณีสีเดียวทั้งหมด — ไม่ควรเกิด) |
| MPAL-05 | `['wine','wine']` | `it.fails` real ต้อง = 1 (ปัจจุบัน 2) |
| MPAL-07 | parity กับ `lib/palette.ts` | `WHEEL` = เซ็ตเดียวกับ `COLOR_TOKENS` และเรียงตาม hue วน ⚙ ต้องการ `palette.ts` |
| HOOK-01 | `HOOK_MIN_MS < HOOK_MAX_MS`; ค่าตรง DB (DB-MUS-02) | ผ่าน |

### B. Integration (IT, node)

**IT-SUP `support/lib/actions.ts#submitSupport` (P1)**

| ID | Case | Expected |
| --- | --- | --- |
| 01 | input `null`/ไม่ใช่ object | `invalid`, ไม่แตะ DB |
| 02 | honeypot `website` มีค่า | `ok:true` + ref `/^LG-\d{4}-[A-HJKMNP-Z2-9]{4}$/`; **ไม่เรียก RPC และไม่เรียก `getAuthUser`** |
| 03 | `kind` นอก enum / subject < 3 / body < 10 (หลัง trim) | `invalid`; ขอบ 3/10 ผ่าน, 2/9 ล้ม |
| 04 | ไม่ login (ข้อมูลถูกต้อง) | `login`; ข้อมูลผิด+ไม่ login → `invalid` (ลำดับ — lock) |
| 05 | subject/body เกินความยาว | ตัดที่ 120/4000 ก่อนส่ง |
| 06 | locale ไม่ใช่ `'en'` | `'th'` |
| 07 | การเรียก RPC | `createAdminClient().rpc('support_submit_svc')` เท่านั้น; `p_user=user.id`, `p_email=user.email` |
| 08 | IP/hash | ใช้ `x-forwarded-for` ตัวแรก → `x-real-ip` → ไม่มี = `p_ip_hash:null`; args ไม่มี IP ดิบ; hash 32 hex; เกลือต่าง → hash ต่าง; ไม่ตั้ง env ทั้งคู่ → `it.fails` ต้อง warn/throw (F-NEW-26) |
| 09 | context | `attach=false` → เฉพาะ `request_id`(uuid)+`locale`; `attach=true` → whitelist `from/viewport/theme/ua`, theme นอกรายการถูกทิ้ง, คีย์แปลกไม่ถูกส่ง |
| 10 | RPC error | `error`, ไม่รั่ว message, `console.error` |
| 11 | RPC data | `{ok,ref}` → ok; `rate_limited/login/invalid` → map ตรง; code แปลก/null → `error` |
| 12 | `getAuthUser` throw | `error` ไม่ throw ออกนอกฟังก์ชัน |
| 13 | subject เป็น number/object/array | `invalid` ไม่ throw (pattern อ้างอิงของ F-NEW-21) |
| 14 | emoji คร่อมตำแหน่งตัด 120/4000 | `it.fails` ไม่มี lone surrogate (F-NEW-31) |

**IT-SUPA `support/lib/admin-actions.ts` (P1)**

| ID | Case | Expected |
| --- | --- | --- |
| 01 | ไม่ใช่ทีมงาน (ทั้ง 9 action) | `requireModerator` throw notFound; **ไม่ยิง RPC** |
| 02 | id ไม่ใช่ UUID / status/priority นอก enum / assignee ไม่ใช่ UUID | `{ok:false,error:'not_found'}` ไม่ยิง RPC; `assignee:null` ผ่าน |
| 03 | `STATUSES`/`PRIORITIES` | parity กับ `support/types.ts` และ CHECK ใน DB ⚙ (DB-MIG) |
| 04 | note | trim + ตัด 500/1000; setStatus note ว่าง → `p_note:null`; addNote ว่าง → ส่ง `''` ให้ RPC (RPC ตอบ `note_required`) |
| 05 | `mapError` | `42501`→forbidden; ข้อความมี `ticket_not_found/bad_status/bad_assignee/note_required` → ตามรหัส; อื่น → failed |
| 06 | สำเร็จ / ล้ม | revalidate `'/[locale]/admin/support','page'` เฉพาะสำเร็จ |
| 07 | `revealSupportEmail` | guard ก่อน; คืน string/null; ล้ม → error code; (บันทึกประวัติทำที่ SQL → DB-SUP) |
| 08 | `fetchSupportDetail` | เรียก `admin_support_get` เท่านั้น ไม่เรียก RPC เขียน |
| 09 | moderator (ไม่ใช่ admin) ลบ/กู้ | RPC 42501 → `forbidden` ⚙ |
| 10 | RPC คืน data null | `it.fails` ไม่ควร `ok:true,item:null` (F-NEW-34) |
| 11 | non-staff + id ผิดรูป | `it.fails` ต้อง notFound เหมือน id ถูกรูป (F-NEW-34) |
| DB-SUP | ⚙ §10.4 | `_support_guard`, read-split, rate limit 3 ระดับ (IP/ผู้ใช้/ระบบ), reveal email ถูก log, `admin_support_get` ไม่เปลี่ยนสถานะ, queue ไม่คืน email/เนื้อหาเต็ม |

**IT-PQ `profile/lib/queries.ts` + `actions.ts` (P1: 04/05/09/12 เป็น security/ข้อมูล)**

| ID | Case | Expected |
| --- | --- | --- |
| 01 | `updateProfile` validate | penName ว่าง/41, tagline 51, bio 501, URL `javascript:`/`ftp:`/`abc` → `invalid_input`; ขอบผ่าน |
| 02 | ไม่ login | `unauthenticated` (หลัง validate) |
| 03 | `isOwnImage` | URL ใน bucket+uid ตัวเองผ่าน; uid อื่น/bucket อื่น/host อื่น/`''` ล้ม; `null` (ลบ) และ `undefined` ผ่าน |
| 04 | traversal `…/<uid>/../<อื่น>/a.jpg`, `?x`, `#` | `it.fails` ต้อง `invalid_input` (F-NEW-19) |
| 05 | env `NEXT_PUBLIC_SUPABASE_URL` | ไม่ตั้ง → ทุกรูปที่ไม่ใช่ null/undefined ล้ม (fail closed); มี `/` ท้าย → lock/แก้ |
| 06 | `themeClipId` | ไม่ใช่ UUID → invalid; เท่าค่าเดิม → ผ่านโดยไม่ query clip; clip ไม่ active/track ไม่ approved/embeddable/available → invalid ⚙ (filter ผ่าน alias `track.`); `''` → ล้างเป็น null |
| 07 | error mapping | `P0001/23514`→invalid_input; อื่น→`update_failed`; ไม่รั่ว error ให้ client |
| 08 | payload | = `formToUpdate(normalize)`; `.eq('id', uid)` เท่านั้น (กัน mass-assignment) |
| 09 | form `{}`/ไม่ใช่ string | `it.fails` ต้อง `invalid_input` (F-NEW-21) |
| 10 | 0 แถวถูกแก้ | `it.fails` ไม่ควร `ok:true` ⚙ (F-NEW-22) |
| 11 | `changePassword` | < MIN → `password_too_short`; > 72 → `invalid_input`; ไม่ login → `unauthenticated`; ปกติเรียก `updateUser` (มี nonce → ส่ง nonce); `reauthentication_needed/_not_valid` → `reauth_required`; อื่น → `password_failed` |
| 12 | `'ก'.repeat(30)` (90 ไบต์), 72/73 ไบต์ | `it.fails` ต้อง `invalid_input` (F-NEW-20) |
| 13 | `sendReauthCode` | ไม่ login → unauthenticated; error → `password_failed` |
| 14 | `listThemeClips` | ไม่ login `[]`; error → throw `list_failed`; กรอง null; limit 200; เรียง `use_count` desc ⚙ |
| 15 | `getUser`/`getMyProfile` | กรอง `deleted_at`; ไม่พบ → null; error → throw; `getMyProfile` ไม่ login null |
| 16 | select | `PROFILE_COLS` ไม่มี email/คอลัมน์ลับ (snapshot string) |
| 17 | `actions.ts` wrapper | ส่งต่อ args ตรง (1 test/ฟังก์ชัน) |

**IT-MUSA `music/lib/admin.ts` (P1)**

| ID | Case | Expected |
| --- | --- | --- |
| 01 | ไม่ใช่ mod (ทุก export + `fetchQueue`) | notFound ก่อนยิง RPC |
| 02 | error | 42501 → `'Admin only'`; อื่น → `'rpc_failed'`; ไม่ revalidate |
| 03 | `VINYL_FNS` | สำเร็จ → `revalidatePath(admin)` + `revalidateTag('daily-vinyl')` ครบ 5 ฟังก์ชัน; `reject` → path เท่านั้น; signature `revalidateTag` ตามเวอร์ชัน Next |
| 04 | `approveSuggestion` | hooks ว่าง → `'No hook'`; ปัดเศษ start/end; ส่ง `p_mood_ids/p_title/p_artist` ตรง · `it.fails`: moods 0 หรือ > 3, title ว่าง, `hooks` undefined |
| 05 | `saveClip` | `p_clip:null` = สร้างใหม่; `it.fails`: NaN/ติดลบ/`end ≤ start`/นอก `HOOK_MIN..MAX` ต้องถูกปฏิเสธ (หรือ DB-MUS ยืนยันว่า DB ปฏิเสธ) |
| 06 | `updateTrackMeta` | trim title; ว่าง → `'Title required'`; dedupe moods; 0/> 3 → `'Pick 1-3 moods'`; `it.fails` NaN/ทศนิยม |
| 07 | `setTrackEnabled`/`deleteTracks` | boolean ถูกส่ง; ids ว่าง → ok ไม่ยิง RPC; ids จำนวนมาก → rate limit ⚙ |
| 08 | `fetchQueue` | guard แล้ว delegate `getAdminQueue(status)` |
| 09 | CT: UI แปลงข้อความ error ตามภาษา | ไม่โชว์ข้อความอังกฤษดิบในหน้าไทย |
| DB-MUS | ⚙ §10.4 | `admin_*` ทั้งหมดคนนอก → 42501; ขอบฮุค `4999/5000/60000/60001`, `end ≤ start`, `end > duration`; default hook rules; `admin_approve_suggestion_hooks` atomic (ฮุคที่ 2 ผิด → rollback ทั้งก้อน); ลบ track ลบ clip; rate limit |

**IT-MUSQ `music/lib/queries.ts` (P1)**

| ID | Case | Expected |
| --- | --- | --- |
| 01 | `getPublicTracks` | `music_library_public` `p_limit:200`; error → throw; null → `[]` |
| 02 | `getMySuggestions` | ไม่ login `[]` (ไม่ query); `suggested_by=uid`; limit 100; `duplicate` → `pending`; ไม่คืน `ai_verdict` |
| 03 | `getClip` | null id → null; ไม่มี track → null; `embeddable=false` → `unavailable`; artist null → `''` · `it.fails` clip/track ถูกปิด/ไม่ approved ต้องไม่เล่น ⚙ |
| 04 | `getTrackOptions` | ตัด `embeddable=false` และเพลงไม่มีฮุค active; ฮุค default ก่อนแล้ว `start_ms`; label ว่าง → `Hook n` · `it.fails` ต้องกรอง approved/available + มี limit ⚙ |
| 05 | `getAdminQueue/Library` | RPC; คนนอก → 42501 ⚙ |

**IT-VINYL `music/lib/daily-vinyl.ts` (P1)** — mock `@supabase/supabase-js`, `next/cache` (`unstable_cache` pass-through ที่ไม่เก็บผล throw)

| ID | Case | Expected |
| --- | --- | --- |
| 01 | `pick_daily_vinyl` คืน null | `{day, track:null}`, **ไม่** `console.error` (NoTrackError) |
| 02 | RPC/DB error | `track:null` + `console.error` |
| 03 | เลือก clip | default ก่อน → `start_ms` น้อยสุด; ตัด `status≠active` และ `end ≤ start`; วินาที floor/ceil |
| 04 | ไม่มี clip | `0..min(duration,60)`; duration 0/null → `it.fails` ไม่ควรช่วงยาว 0 (F-NEW-33) |
| 05 | `day = thaiDay(now)` | `2026-11-25T16:59:59Z` → `2026-11-25`; `17:00:00Z` → `2026-11-26` (TZ=UTC และ Bangkok) |
| 06 | ผล throw ไม่ถูกแคช | เรียกซ้ำ → ยิง DB ใหม่ |
| 07 | env หาย | ไม่ throw ออกนอกฟังก์ชัน → `track:null` |
| DB-VINYL | ⚙ | `pick_daily_vinyl`: วันเดียวกัน → id เดิม; pool = approved ∧ embeddable ∧ available ∧ enabled; anon เรียกได้ + RLS ของตารางที่ anon อ่าน |

**IT-ARTQ `articles/lib/queries.ts` (P0/P1 — เส้นทางอ่านของทุกคน)**

| ID | Case | Expected |
| --- | --- | --- |
| 01 | `getFeed` latest | `match(LIVE)`, `deleted_at null`, order `published_at desc`; limit clamp: 0→1, 999→200, undefined→200; NaN → `it.fails` |
| 02 | ตัวกรอง | category → inner join `cat_filter`; mood slug ไม่มี → `[]` โดยไม่ query articles; lang → `eq` |
| 03 | following | ไม่ login `[]`; ไม่ติดตามใคร `[]`; ปกติ `in('author_id')` · `it.fails` ติดตาม 500 คน ต้องไม่ล้ม/ไม่ถูกตัดเงียบ ⚙ (F-NEW-15) |
| 04 | foryou | ไม่ login/RPC error (+`console.error`)/ids ว่าง → fallback trending; เรียงตามลำดับ ids; `slice(limit)`; mood ไม่มี → `[]` (ไม่ fallback) |
| 05 | trending | order `article_trend(score)` ⚙ ว่า PostgREST รับจริง; error → fallback เรียงใน JS (score desc → published_at desc; null = 0) |
| 06 | `toArticle` | primary mood ก่อน + dedupe; book = position น้อยสุด; null → default (`lang_mix {}`, excerpt `''`, counts 0, content `EMPTY_DOC`, music null); author ไม่มี email |
| 07 | `getArticle` | decodeURI + NFC (ไทย NFD = NFC ได้ผลเดียวกัน); `%` เสียไม่ throw; draft/private/ลบ → null; `cache()` dedupe (เรียก 2 ครั้ง ยิง DB ครั้งเดียว) |
| 08 | `getArticlesByUser` | inner join `author.username`; limit ≤ 200; `it.fails` นับจริงเมื่อ > 200 (F-NEW-16); author soft-delete → `it.fails` ต้องไม่คืน ⚙ (F-NEW-18) |
| 09 | `getMyDrafts` | ไม่ login `[]`; เฉพาะ `author_id=uid ∧ draft ∧ ไม่ลบ`; limit 60; `it.fails` ไม่ select `plain_text` เต็ม (F-NEW-30) |
| 10 | `tailOf` (export pure ใน PR แยก) | ว่าง → `''`; ≤ 4 บรรทัด ≤ 160; บรรทัดท้ายยาว > 160 → ตัดท้าย 160 (`it.fails` ไม่ขึ้นต้นด้วยสระ/วรรณยุกต์/ครึ่ง surrogate); รวมช่องว่าง, ข้ามบรรทัดว่าง |
| 11 | `getMyDraft/getMyArticle` | ไม่ login/ของคนอื่น → null; draft-only vs draft+published; moods เฉพาะ `source='owner'` (⚙ ข้อมูลเก่า `source` null ต้องไม่หาย); `hookRange` ต้องมีทั้งคู่; `owned=ownership_confirmed_at`; id ไม่ใช่ UUID → `it.fails` null |
| 12 | `getReportTopics` | th/en เลือกชื่อ+คำอธิบาย; `is_active ∧ applies_to∋article`; เรียง `sort_order` |
| 13 | `getLibrary/Counts` | ไม่ login `[]`/`{0,0}`; เรียงตามเวลาที่กด; กรอง status/visibility/deleted; count ตรง list (ยกเว้นเกิน 200); `kind` นอก enum → `it.fails` |
| 14 | `getArticlesByBook` | limit ≤ 200; bookId ไม่ใช่ UUID → `it.fails` null/404 (F-NEW-29) |
| DB-FEED | ⚙ §10.2 | anon/คนอื่นเห็นเฉพาะ published+public+ไม่ลบ; `content` ไม่หลุดจาก select แบบลิสต์; `likes/saves` เห็นเฉพาะของตัวเอง |

**OGC-PROF `profile/lib/share-card.tsx` + `api/profile-card/[username]` + `u/[username]/opengraph-image` (P1)**

| ID | Case | Expected |
| --- | --- | --- |
| 01 | `isCardKind` | 6 ค่า true; `null`/`''`/`'__proto__'`/`'toString'` false; route ไม่ส่งค่าไม่ผ่านเข้า `L[kind]` |
| 02 | ขนาด/ชนิด | PNG IHDR = `L[kind].w×h` ทั้ง 6 kind; `content-type: image/png` |
| 03 | ผู้ใช้ไม่พบ/ถูกลบ | `null` → route 404 |
| 04 | `Cache-Control` | production = `public, max-age=60, s-maxage=3600, stale-while-revalidate=600`, dev = `no-store` (ตัดสิน stale หลังเปลี่ยน avatar กับ PO) |
| 05 | ข้อมูล | stats มาจาก published/public เท่านั้น (ไม่รั่ว draft); 201 เรื่อง → `it.fails` แสดง 201 (F-NEW-16) |
| 06 | locale | label ตามภาษา; `tracking=0` ในไทย; ชื่อไทยยาว/สระวรรณยุกต์ไม่ tofu (visual) |
| 07 | รูป | ไม่มีรูป → ตัวอักษรแรก (emoji นำหน้า → `it.fails` lone surrogate); cover/avatar 404/timeout → `it.fails` ต้องถอยแบบไม่มีรูป (F-NEW-27) |
| 08 | ฟอนต์ | ไฟล์ local → ไม่ fetch; ไม่มี → `googleFont` (mock fetch) แล้วแคช; ล้ม → ครั้งหน้าลองใหม่; CSS ไม่พบ url → throw ชัด; `it.fails` timeout |
| 09 | SSRF | `cover_path`/`avatar_path` host นอก Supabase (ข้อมูลเก่า/ใส่ตรง) → `it.fails` ต้องไม่ถูก fetch (F-NEW-17) |
| 10 | Mood Orbit | ส่วนโค้งรวมไม่เกินวง; `len ≥ 1`; 0 mood ไม่วาด orb; ชื่อยาวย่อฟอนต์ ≥ 55% (แนะนำ export `orbitRings()` เป็น pure ใน PR แยก) |
| 11 | `@visual` | kind × locale × {มี/ไม่มีปก} × {0,1,5 mood} (Chromium/Docker เดียวกัน) |

**DB-PROF ⚙ (เพิ่มใน §10.4 — ต้องการ migration `profile_image`/`init_schema` ส่วน `users_links_t`)**

| ID | Case | Expected |
| --- | --- | --- |
| 01 | PostgREST ด้วย JWT ตัวเอง: `avatar_path/cover_path` เป็น URL นอก bucket/โฟลเดอร์ตัวเอง/มี `..`/host อื่น | ล้ม (trigger) — F-NEW-17/19 |
| 02 | `x_url/facebook_url/…` | trigger sync `links`; ไม่ใช่ http(s)/ยาวเกิน → `P0001`; `twitter_url` vs `x_url` (ข้อ 11 ใน §15) |
| 03 | `tagline` ขอบ 50/51 (`char_length`), emoji; แถวเก่า > 50 (NOT VALID) | อ่านได้/แก้ฟิลด์อื่นได้ |
| 04 | UPDATE โดยคนอื่น/คอลัมน์ต้องห้าม (`follower_count`, `username`…) | 0 แถวหรือปฏิเสธ |
| 05 | soft-delete user | บทความ/ฟีด/การ์ด/ไลบรารีของเขาไม่โผล่ (F-NEW-18) |

### 15.3 Batch8 (v1.8) — เทสต์ใหม่

| ไฟล์ (`apps/web/…`) | ID | จุดที่ต้องยืนยันตอนรันจริง |
| --- | --- | --- |
| `tests/db/rate-limit-triggers.db.test.ts` | DB-RL-01..10 | ลำดับพารามิเตอร์ `check_rate_limit` = (key, max, วินาที); enum role มี `moderator` |
| `tests/db/engagement-limits.db.test.ts` | DB-ENG-15..26 | API ของ `useDb()` |
| `tests/db/music-suggestion.db.test.ts` | DB-MSUG-01..12 | seed มี mood active ≥ 4 |
| `tests/db/terms.db.test.ts` | DB-TERMS-01..07 | insert `auth.users` ตรงได้; `TERMS_VERSION` อยู่ใต้ `features/legal` |
| `src/lib/i18n/parity.test.ts` | UT-I18N-01..07 | allowlist ข้อความที่ตั้งใจให้เหมือนกัน/มีไทยใน `en` |
| `src/features/legal/content.test.ts` | UT-LEGAL-01..05 | ตำแหน่งไฟล์และรูปทรง `{th,en}` |
| `src/app/favicon.ico/route.test.ts` | IT-FAV-01..05 | path ไอคอนและวิธีอ่านคุกกี้ |
| `src/components/preferences/ThemeFavicon.test.tsx` | CT-FAVICON-01..09 | project `dom` + `jsdom` |
| `src/components/preferences/ThemeToggle.test.tsx` | CT-THEME-01..05 | เหมือนข้างบน |

## 16. คู่มือส่งต่อให้ AI ตัวอื่น (Prompt Templates)

### 16.1 Master prompt (วางก่อนทุกงาน)

```
คุณคือ Senior QA/SDET ทำงานกับ repo "Logify" (Next.js App Router + Supabase + Stripe, ภาษา th/en).
เอกสารแผนทดสอบอยู่ที่ docs/test-plan.md (หรือแนบมา). งานของคุณคือ Work Package: <WP-XX>.

กฎเหล็ก:
1. อ่านซอร์สจริงของไฟล์ที่จะทดสอบก่อนเสมอ แผนเขียนจากชื่อไฟล์/schema อาจไม่ตรงกับโค้ด.
2. เทสต์ตาม business rule ที่ถูกต้อง. ถ้าโค้ดผิด ให้ใช้ test.fails/test.fixme แล้วเขียนลง docs/test-findings.md อย่าแก้เทสต์ให้ผ่านเฉย ๆ.
3. ห้ามแก้ production code (ยกเว้นเพิ่ม data-testid/export ฟังก์ชัน pure และระบุในสรุป).
4. mock เฉพาะ boundary (network/DB/Stripe/web-push/YouTube/เวลา/random/next runtime). ห้าม mock สิ่งที่กำลังทดสอบ.
5. ใช้ข้อมูล ไทย+อังกฤษ+emoji+ผสม; TZ=Asia/Bangkok; fake timers.
6. รูปแบบ: AAA, 1 test = 1 พฤติกรรม, ชื่อเทสต์ขึ้นต้นด้วย test ID จากแผน เช่น it('UT-SLUG-04: ...').
7. ทำทีละไฟล์: เขียน -> รัน -> แก้ -> รันซ้ำ 3 ครั้ง -> ตรวจ coverage -> ค่อยไฟล์ถัดไป.
8. ส่งมอบเป็น PR: รายการไฟล์เทสต์, test ID ที่ครอบ, ID ที่ข้าม (พร้อมเหตุผล), ตัวเลข coverage, บัคที่พบ.
```

### 16.2 Prompt ราย WP (ตัวอย่าง — แทนค่าใน `<>`)

```
งาน: WP-11 (Stripe webhook + subscription/lib)
อ่าน: §7.1 ของแผน, §15 ข้อ 5, schema ตาราง subscriptions/billing_*/plans/plan_features
ไฟล์ซอร์ส: apps/web/src/features/subscription/lib/{webhook,stripe,customer,plans,limits,format,offer,upgrade,actions}.ts, apps/web/src/app/api/stripe/webhook/route.ts
ผลลัพธ์: *.test.ts วางข้างไฟล์ซอร์ส + tests/fixtures/stripe/*.json + tests/factories/stripe-event.ts
เกณฑ์: ID ตามตาราง §7.1 ครบ, branch coverage ของ webhook.ts >= 90%, fixture ตรงกับ event ที่โค้ดจัดการจริง (ไม่มี handler invoice.*), ทดสอบด้วย signature จริงจาก stripe.webhooks.generateTestHeaderString
ห้าม: ยิง Stripe จริง, อ่าน .env.production
```

```
งาน: WP-13 (DB RLS matrix)
อ่าน: §10 ทั้งหมด, supabase/migrations/*, supabase/snippets/99_verify_rls.sql, schema dump
ทำ: (1) สคริปต์สร้าง matrix จาก pg_policies/pg_class/has_function_privilege (2) helper สร้าง anon/userA/userB/staff/service client (3) เทสต์รายตาราง (4) allowlist function ที่ client เรียกได้
เกณฑ์: ตาราง public ทุกตัวมี RLS เปิดและมีเทสต์ครบ 4 operation × 5 role; เทสต์ที่พบช่องโหว่ให้เขียนเป็น test.fails + แจ้งทันทีในสรุป (severity P0)
```

```
งาน: WP-25 (E2E WRITE/READ)
อ่าน: §3.3, §11.1, §11.2 (E2E-WRITE, E2E-READ), e2e/fixtures/*
ทำ: Page Objects (WritePage, ArticlePage, FeedPage, ShareSheet) + สเปคใน e2e/specs/{write,read}.spec.ts
กฎ: getByRole/getByLabel ก่อน testid, ห้าม waitForTimeout, stub YouTube ด้วย page.route, แต่ละเทสต์สร้างข้อมูลของตัวเอง, ติด @p1 @regression, รันผ่าน chromium+webkit+mobile-chrome อย่างน้อย 3 รอบ
```

### 16.3 รูปแบบที่ควรคงที่ในการเขียน (ประหยัด token + ให้ AI ทุกตัวเขียนสไตล์เดียวกัน)

```ts
// Unit — table-driven
describe('safeNext', () => {
  it.each([
    ['UT-NEXT-02', 'https://evil.com', '/'],
    ['UT-NEXT-03', '//evil.com', '/'],
  ])('%s rejects %s', (_id, input, expected) => {
    expect(safeNext(input)).toBe(expected)
  })
})

// Property-based — slug ต้องผ่าน DB regex เสมอ
it('UT-SLUG-12: output always satisfies DB check', () => {
  fc.assert(fc.property(fc.string({ unit: 'binary' }), (s) => {
    const out = toSlug(s)
    expect(out).toMatch(/^[a-z0-9\u0E00-\u0E7F]+(-[a-z0-9\u0E00-\u0E7F]+)*$/)
    expect(out.length).toBeLessThanOrEqual(80)
    expect(out).toBe(out.normalize('NFC'))
  }))
})
```

```ts
// E2E — Page Object + web-first assertion
test('E2E-AUTH-05: next param cannot redirect off-site @p0 @security', async ({ page }) => {
  await page.goto('/th/login?next=https://evil.com')
  await loginAs(page, 'reader')
  await expect(page).toHaveURL(new RegExp(`^${baseURL}`))
  expect(new URL(page.url()).hostname).toBe(new URL(baseURL).hostname)
})
```

## 17. Checklist ก่อน Release (Go / No-Go)

- [ ] `static`, `unit`, `db`, `e2e-smoke`, `e2e-p0` เขียวบน commit ที่จะ release
- [ ] E2E-PLUS-01..08 ผ่านบน Stripe Test mode + webhook จริงผ่าน Stripe CLI
- [ ] allowlist function/ตาราง RLS เทสต์ผ่าน (ไม่มี function ใหม่อยู่นอก allowlist)
- [ ] ไม่มี secret ใน `.next/static` (SEC-07)
- [ ] axe: ไม่มี serious/critical ในหน้าหลัก บทความ เขียน login plus
- [ ] Lighthouse mobile: Performance ≥ 85, Accessibility ≥ 95 หน้าหลัก+บทความ
- [ ] ทดสอบมือบนอุปกรณ์จริง: iPhone (Safari) + Android (Chrome) — เสียง autoplay, คีย์บอร์ดไทย, share sheet, push
- [ ] `docs/test-findings.md` ไม่มีข้อ P0/P1 ค้าง
- [ ] migration ใหม่ทุกไฟล์มีเทสต์คู่กัน (RLS/constraint/rollback plan)

## ภาคผนวก: คำถามที่ควรตอบก่อนเริ่มลงมือ

1. ✅ (v1.7) Tiptap `^2.10` (ตาม package.json) — เหลือแค่วิธี simulate IME ·  ~~`articles.content` ใช้ editor ตัวอะไรจริง?~~ → กำหนด fixture JSON และวิธี simulate IME
2. ✅ บางส่วน (v1.7) Next `^15` ตาม `package.json` — เหลือยืนยันสัดส่วน Server Actions กับ API routes
3. ✅ (v1.7) Cloudflare Turnstile (`@marsidev/react-turnstile`) — ใช้ test site key `1x00000000000000000000AA` · ~~Captcha คือผู้ให้บริการรายไหน~~ (Turnstile/hCaptcha/reCAPTCHA) → ใช้ test key ของค่ายนั้น
4. การตรวจไม่เหมาะสมของบทความ (`needs_review`, `ai_verdict`) ทำที่ไหน (Edge Function/cron/trigger) — ถ้าเรียกโมเดล AI ต้อง mock + เทสต์กรณี timeout/ผลผิดรูปแบบ
5. นโยบายเรื่อง Plus ที่แน่นอน: ราคา, ช่วง grace กี่วัน, refund แล้วถอนสิทธิ์ทันทีหรือไม่, ตาราง feature×plan จริง — **ต้องได้ spec จาก product owner ก่อนเขียน UT-ENT / IT-HOOK**
6. ✅ (v1.4) "ไม่จำกัด" = `-1` (F-NEW-11 ปิด) และ `getAuthUser()` ไม่จับ exception (F-NEW-12 ยืนยันแล้ว เหลือตัดสิน spec)
7. (v1.5) ✅ Next 15 (v1.7) · `visibility` มีค่าอะไรบ้าง (unlisted เปิดผ่านลิงก์ได้ไหม) · นโยบายลบบัญชี: ซ่อนบทความด้วยหรือไม่ (F-NEW-18) · การ์ดโปรไฟล์ยอม stale หลังเปลี่ยนรูปได้นานแค่ไหน
8. แผนโดยรวมประมาณ **\~400+ test case ID** แยกเป็น unit/integration \~250, component \~60, DB \~50, E2E \~90 — ส่งมอบทีละ WP ตาม §14
