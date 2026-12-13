// (public)/plus/page.tsx — หน้าสมัคร Creator Plus
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getAuthUser } from '@/lib/auth/session'
import { getEntitlements } from '@/lib/entitlements'
import { getStatusMap } from '@/lib/feature-status'
import { featureCopy } from '@/lib/i18n/billing/entitlements'
import { getT, isLocale } from '@/lib/i18n'
import { PlusCheckout } from '@/features/subscription/components/PlusCheckout'
import { FeatureGroups } from '@/features/subscription/components/PlusFeatureList'
import { PlusIcon } from '@/features/subscription/components/PlusIcons'
import { fmtMoney } from '@/features/subscription/lib/format'
import { getPlanMatrix } from '@/features/subscription/lib/limits'
import { PLAN_OPTIONS, type PlanOption } from '@/features/subscription/lib/options'
import { getPlusPrices } from '@/features/subscription/lib/plans'
import { getUpgradeHref } from '@/features/subscription/lib/upgrade'
import { FEATURE_ICON, HIGHLIGHTS } from '@/features/subscription/lib/plus-features'

export default async function PlusPage({ params, searchParams }: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ checkout?: string }>
}) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  const { checkout } = await searchParams

  const [user, ent, prices, matrix, onSale, status] = await Promise.all([
    getAuthUser(), getEntitlements(), getPlusPrices(), getPlanMatrix(), getUpgradeHref(locale), getStatusMap(),
  ])
  const t = getT(locale)
  const c = t.billing.plus
  const isMember = ent.plan !== 'free' && ent.plan !== 'guest'
  // ไม่โชว์ของที่ยังไม่เปิดเป็นจุดขายเด่น
  const highlights = HIGHLIGHTS.filter((k) => !status[k])

  const amounts: Partial<Record<PlanOption, number>> = {}
  for (const k of PLAN_OPTIONS) {
    const p = prices[k]
    if (p) amounts[k] = p.amount
  }
  const currency = Object.values(prices)[0]?.currency ?? 'thb'
  // เปิดรับสมัครเมื่อ (1) แพ็กเกจเปิดขายใน DB (plans.is_active) และ (2) มีราคาใน Stripe แล้ว
  const open = !!onSale && Object.keys(amounts).length > 0
  const monthly = amounts.card_month ?? amounts.promptpay_month

  return (
    <div className="bleed">
      <div className="plus-page mx-auto max-w-[1100px] px-5 pb-20 sm:px-8">
        <header className="plus-hero">
          <p className="plus-eyebrow"><PlusIcon name="star" size={14} />{c.title}</p>
          <h1 className="font-serif text-4xl font-bold leading-[1.35] sm:text-6xl">
            <span className="text-aurora">{c.heroTitle}</span>
          </h1>
          <p className="max-w-[36rem] text-base leading-[1.85] text-text/80 sm:text-lg">{c.heroSub}</p>

          {highlights.length > 0 && (
            <ul className="plus-chips">
              {highlights.map((k) => (
                <li key={k} className="plus-chip">
                  <PlusIcon name={FEATURE_ICON[k]} size={16} />
                  {featureCopy(locale, k).name}
                </li>
              ))}
            </ul>
          )}
          {monthly != null && <p className="text-sm font-medium text-text/75">{c.fromPrice(fmtMoney(monthly, currency, locale))}</p>}
        </header>

        {checkout === 'cancel' && (
          <p role="status" className="mx-auto mb-6 max-w-xl rounded-2xl bg-text/[.06] px-4 py-3 text-center text-sm ring-1 ring-text/10">{c.cancelled}</p>
        )}

        <div className="plus-grid">
          <div className="min-w-0 space-y-8">
            <section className="space-y-4">
              <h2 className="font-serif text-2xl font-bold">{c.compareTitle}</h2>
              <FeatureGroups locale={locale} mode={{ kind: 'compare', matrix, status }} />
            </section>

            <section className="plus-faq space-y-2" aria-labelledby="faq-title">
              <h2 id="faq-title" className="mb-3 font-serif text-2xl font-bold">{c.faqTitle}</h2>
              <details><summary>{c.q1}</summary><p>{c.a1}</p></details>
              <details><summary>{c.q2}</summary><p>{c.a2}</p></details>
              <details><summary>{c.q3}</summary><p>{c.a3}</p></details>
            </section>
          </div>

          <div className="plus-pay-wrap max-lg:order-first">
            {isMember ? (
              <div className="plus-pay space-y-3 text-center">
                <span className="plan-ico mx-auto" style={{ background: 'linear-gradient(135deg, rgb(var(--c-accent)), rgb(var(--c-plum)))', color: 'rgb(var(--primary-fg))' }}>
                  <PlusIcon name="check" size={22} />
                </span>
                <p className="font-serif text-xl font-bold">{c.member}</p>
                <p className="text-sm text-text/75">{c.memberSub}</p>
                <Link href={`/${locale}/settings/plan`} className="btn btn-primary">{c.goPlan}</Link>
              </div>
            ) : open ? (
              <PlusCheckout locale={locale} loggedIn={!!user} amounts={amounts} currency={currency} />
            ) : (
              <p className="plus-pay text-sm">{c.unavailable}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
