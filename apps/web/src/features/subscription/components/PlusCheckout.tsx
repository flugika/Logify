'use client'
import { useState } from 'react'
import Link from 'next/link'
import { getT, type Locale } from '@/lib/i18n'
import type { PlanOption } from '../lib/options'
import { fmtMoney } from '../lib/format'
import { PlusIcon } from './PlusIcons'
import { startCheckout } from '../lib/actions'

type Method = 'card' | 'promptpay'
type Period = 'month' | 'year'

/**
 * การ์ดชำระเงิน: 2 ขั้นชัดเจน (รอบจ่าย → วิธีจ่าย) เลือกด้วยการ์ดใหญ่ที่กดง่ายบนมือถือ
 * ใช้ radio จริง (<input type=radio>) จึงได้คีย์บอร์ด/โปรแกรมอ่านจอครบโดยไม่ต้องเขียน role เอง
 * ข้อความดึงจาก dict ในไฟล์นี้เอง (ไม่ส่ง object ที่มีฟังก์ชันจาก server ซึ่ง Next ไม่อนุญาต)
 */
export function PlusCheckout({ locale, loggedIn, amounts, currency }: {
  locale: Locale
  loggedIn: boolean
  amounts: Partial<Record<PlanOption, number>>
  currency: string
}) {
  const c = getT(locale).billing.plus
  const [method, setMethod] = useState<Method>('card')
  const [period, setPeriod] = useState<Period>('month')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  const option = `${method}_${period}` as PlanOption
  const amount = amounts[option]
  const money = (n: number) => fmtMoney(n, currency, locale)
  const priceText = amount != null ? money(amount) : null
  const unit = period === 'month' ? c.perMonth : c.perYear

  const summary =
    priceText == null
      ? ''
      : method === 'card'
        ? c.summaryAuto(priceText, period === 'month' ? c.everyMonth : c.everyYear)
        : c.summaryOnce(priceText, period === 'month' ? c.spanMonth : c.spanYear)

  async function go() {
    if (busy || amount == null) return
    setBusy(true)
    setMsg(null)
    try {
      const r = await startCheckout(option, locale)
      if (r.ok) {
        window.location.assign(r.url) // ค้างสถานะ busy ไว้ระหว่างเปลี่ยนหน้า
        return
      }
      setMsg(r.code === 'already' ? c.already : r.code === 'unavailable' ? c.unavailable : r.code === 'login' ? c.loginToSubscribe : c.error)
    } catch {
      setMsg(c.error)
    }
    setBusy(false)
  }

  const loginHref = `/${locale}/login?next=${encodeURIComponent(`/${locale}/plus`)}`

  const periods: { value: Period; title: string }[] = [
    { value: 'month', title: c.period.month },
    { value: 'year', title: c.period.year },
  ]
  const methods: { value: Method; title: string; desc: string; icon: 'card' | 'qr' }[] = [
    { value: 'card', title: c.method.card, desc: c.methodCardDesc, icon: 'card' },
    { value: 'promptpay', title: c.method.promptpay, desc: c.methodPpDesc, icon: 'qr' },
  ]

  return (
    <section aria-labelledby="pay-title" className="plus-pay space-y-5">
      <h2 id="pay-title" className="font-serif text-xl font-bold">{c.payTitle}</h2>

      <fieldset className="plus-fieldset">
        <legend className="plus-legend">{c.stepPeriod}</legend>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          {periods.map((p) => {
            const a = amounts[`${method}_${p.value}` as PlanOption]
            const m = amounts[`${method}_month` as PlanOption]
            const saving = p.value === 'year' && a != null && m != null ? m * 12 - a : 0
            return (
              <label key={p.value} className="plus-opt">
                <input
                  type="radio"
                  name="plus-period"
                  value={p.value}
                  checked={period === p.value}
                  onChange={() => setPeriod(p.value)}
                  disabled={a == null}
                  className="sr-only"
                />
                <span className="plus-opt-dot" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <b className="text-sm">{p.title}</b>
                    {saving > 0 && <span className="plus-save">{c.save(money(saving))}</span>}
                  </span>
                  <span className="plus-opt-price">
                    {a != null ? money(a) : '—'} <small>{p.value === 'month' ? c.perMonth : c.perYear}</small>
                  </span>
                  {p.value === 'year' && a != null && <span className="plus-opt-sub">{c.equiv(money(Math.round(a / 12)))}</span>}
                </span>
              </label>
            )
          })}
        </div>
      </fieldset>

      <fieldset className="plus-fieldset">
        <legend className="plus-legend">{c.stepMethod}</legend>
        <div className="grid gap-2">
          {methods.map((m) => (
            <label key={m.value} className="plus-opt">
              <input
                type="radio"
                name="plus-method"
                value={m.value}
                checked={method === m.value}
                onChange={() => setMethod(m.value)}
                className="sr-only"
              />
              <span className="plus-opt-dot" aria-hidden="true" />
              <span className="plus-opt-ico" aria-hidden="true"><PlusIcon name={m.icon} size={20} /></span>
              <span className="min-w-0 flex-1">
                <b className="block text-sm">{m.title}</b>
                <span className="block text-xs leading-snug text-text/70">{m.desc}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <p aria-live="polite" className="plus-summary">{summary}</p>

      {loggedIn ? (
        <button type="button" onClick={go} disabled={busy || amount == null} className="btn plus-cta plus-cta-lg">
          <span className="flex items-center gap-2">
            <PlusIcon name="star" size={18} className="plus-cta-star" />
            {busy ? c.redirecting : c.subscribe}
          </span>
          {priceText && <span className="plus-cta-price">{priceText} {unit}</span>}
        </button>
      ) : (
        <Link href={loginHref} className="btn plus-cta plus-cta-lg">
          <span className="flex items-center gap-2">
            <PlusIcon name="star" size={18} className="plus-cta-star" />
            {c.loginToSubscribe}
          </span>
          <PlusIcon name="arrow" size={18} />
        </Link>
      )}

      <p aria-live="polite" className="min-h-5 text-sm text-text/80">{msg}</p>

      <ul className="plus-trust">
        <li><PlusIcon name="lock" size={15} />{c.trustSecure}</li>
        <li><PlusIcon name="shield" size={15} />{c.trustNoStore}</li>
        <li><PlusIcon name="repeat" size={15} />{method === 'card' ? c.trustCancel : c.trustNoRenew}</li>
      </ul>
    </section>
  )
}
