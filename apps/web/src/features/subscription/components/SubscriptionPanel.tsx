import { createClient } from '@/lib/supabase/server'
import { getT, type Locale } from '@/lib/i18n'
import { fmtDate } from '../lib/format'
import { PROVIDER_CARD, PROVIDER_PROMPTPAY } from '../lib/options'
import { ManageBillingButton } from './ManageBillingButton'
import { CancelPlanButton } from './CancelPlanButton'
import { ResumePlanButton } from './ResumePlanButton'
import { PlusCta } from './PlusCta'
import { PlusIcon, type IconName } from './PlusIcons'
import Link from 'next/link'

type Row = {
  provider: string | null
  status: string
  current_period_end: string | null
  cancel_at_period_end: boolean
  grace_until: string | null
}

type Tone = 'free' | 'plus' | 'warn'

function Panel({ tone, icon, title, line, children }: {
  tone: Tone
  icon: IconName
  title: string
  line?: string
  children?: React.ReactNode
}) {
  return (
    <div className="plan-panel" data-tone={tone}>
      <span className="plan-ico"><PlusIcon name={icon} size={22} /></span>
      <div className="plan-body">
        <p className="font-serif text-lg font-bold leading-snug">{title}</p>
        {line && <p className="mt-0.5 text-sm leading-relaxed text-text/80">{line}</p>}
      </div>
      {children && <div className="plan-act">{children}</div>}
    </div>
  )
}

/**
 * สถานะสมาชิกของฉัน
 * - บัตร (active/trialing): จัดการบัตร + ยกเลิก (สิ้นสุดเมื่อครบรอบ) · ยกเลิกแล้ว: ต่ออายุต่อ + จัดการบัตร
 * - บัตรที่ past_due: จัดการบัตรอย่างเดียว (ปัญหาคือบัตร ไม่ใช่การยกเลิก)
 * - PromptPay: ต่ออายุได้ ไม่มีอะไรให้ยกเลิก
 * - สิทธิ์ที่ให้ด้วยมือ (provider อื่น/ว่าง): ไม่มีปุ่ม แต่แสดงวันหมดสิทธิ์ถ้ามี
 * - ปุ่มทุกอันชิดขวาเสมอ (.plan-act ใช้ margin-left:auto)
 */
export async function SubscriptionPanel({ locale, plan, upgradeHref }: {
  locale: Locale
  plan: string
  upgradeHref: string | null
}) {
  const t = getT(locale)
  const c = t.billing.panel
  const isPlus = plan !== 'free' && plan !== 'guest'

  if (!isPlus) {
    return (
      <Panel tone="free" icon="sparkles" title={c.freeTitle} line={upgradeHref ? c.freeSub : c.soon}>
        {upgradeHref && <PlusCta href={upgradeHref} label={t.plusCTA} />}
      </Panel>
    )
  }

  const sb = await createClient()
  const { data: rows, error } = await sb
    .from('subscriptions')
    .select('provider,status,current_period_end,cancel_at_period_end,grace_until')
    .in('status', ['active', 'trialing', 'past_due'])
    .order('started_at', { ascending: false })
  if (error) console.error('[SubscriptionPanel]', error.message)

  // แถวที่จ่ายเงินมาก่อน ไม่งั้นสิทธิ์ที่ให้ด้วยมือจะบังปุ่มยกเลิกบัตร
  const live = ((rows ?? []) as Row[]).filter((r) =>
    r.status === 'past_due' || !r.current_period_end || new Date(r.current_period_end) > new Date())
  const data = live.find((r) => r.provider === PROVIDER_CARD)
    ?? live.find((r) => r.provider === PROVIDER_PROMPTPAY)
    ?? live[0]

  // สิทธิ์มาจากช่องทางอื่น (ให้ด้วยมือ/สตาฟ/ผู้ทดสอบ) ไม่มีอะไรให้จัดการ แต่บอกวันหมดสิทธิ์ถ้ามี
  if (!data || (data.provider !== PROVIDER_CARD && data.provider !== PROVIDER_PROMPTPAY)) {
    const until = data?.current_period_end
    return (
      <Panel
        tone="plus"
        icon="star"
        title={c.activeTitle}
        line={until ? c.validUntil(fmtDate(until, locale)) : c.granted}
      />
    )
  }

  const end = data.current_period_end
  if (data.provider === PROVIDER_PROMPTPAY) {
    return (
      <Panel tone="plus" icon="star" title={c.activeTitle} line={end ? c.validUntil(fmtDate(end, locale)) : c.granted}>
        <Link href={`/${locale}/plus`} className="btn btn-sm btn-ghost px-4">{c.extend}</Link>
      </Panel>
    )
  }

  const manage = <ManageBillingButton locale={locale} label={c.manage} error={c.manageError} />

  const past = data.status === 'past_due' && !!data.grace_until
  if (past) {
    return (
      <Panel tone="warn" icon="alert" title={c.activeTitle} line={c.pastDue(fmtDate(data.grace_until!, locale))}>
        {manage}
      </Panel>
    )
  }

  // ยกเลิกแล้วแต่ยังอยู่ในรอบที่จ่ายไว้: เสนอ "ต่ออายุต่อ" เป็นปุ่มหลัก
  if (data.cancel_at_period_end && end) {
    return (
      <Panel tone="plus" icon="star" title={c.activeTitle} line={c.endsOn(fmtDate(end, locale))}>
        <div className="flex flex-wrap items-start justify-end gap-2">
          <ResumePlanButton locale={locale} label={c.resume} done={c.resumeDone} error={c.subError} />
          {manage}
        </div>
      </Panel>
    )
  }

  const endText = end ? fmtDate(end, locale) : null
  return (
    <Panel tone="plus" icon="star" title={c.activeTitle} line={endText ? c.renewsOn(endText) : c.granted}>
      <div className="flex flex-wrap items-start justify-end gap-2">
        {endText && (
          <CancelPlanButton
            locale={locale}
            labels={{
              open: c.cancel,
              title: c.cancelTitle,
              body: c.cancelBody(endText),
              keep: c.cancelKeep,
              confirm: c.cancelConfirm,
              done: c.cancelDone,
              error: c.subError,
            }}
          />
        )}
        {manage}
      </div>
    </Panel>
  )
}