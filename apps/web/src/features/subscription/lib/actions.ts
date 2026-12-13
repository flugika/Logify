// วางที่ src/features/subscription/actions.ts
'use server'

import { createHash } from 'node:crypto'
import type Stripe from 'stripe'
import { getAuthUser } from '@/lib/auth/session'
import { isLocale } from '@/lib/i18n'
import { createClient } from '@/lib/supabase/server'
import { getStripe, siteUrl } from '@/features/subscription/lib/stripe'
import { revalidatePath } from 'next/cache'
import { getOrCreateCustomer } from './customer'
import { isPlanOption, PROVIDER_PROMPTPAY, PROVIDER_CARD } from './options'
import { getPlusPrices } from './plans'
import { serviceClient } from './service-client'
import { getUpgradeHref } from './upgrade'
import { syncSubscription } from './webhook'

export type CheckoutResult =
  | { ok: true; url: string }
  | { ok: false; code: 'login' | 'already' | 'unavailable' | 'error' }

export type PortalResult =
  | { ok: true; url: string }
  | { ok: false; code: 'login' | 'unavailable' | 'error' }

export type SubResult =
  | { ok: true }
  | { ok: false; code: 'login' | 'unavailable' | 'error' }

/** สิทธิ์ที่ยังมีชีวิตอยู่จริง (หมดเวลาแล้วไม่นับ; past_due นับเพราะยังอยู่ในช่วงเกรซ) */
async function liveSubscription(userId: string): Promise<{ provider: string | null; status: string } | null> {
  const sb = await createClient()
  // มีได้สองแถว: สิทธิ์ที่ให้ด้วยมือ + สิทธิ์ที่จ่ายเงิน
  const { data, error } = await sb
    .from('subscriptions')
    .select('provider,status,current_period_end')
    .eq('user_id', userId)
    .in('status', ['active', 'trialing', 'past_due'])
  if (error) throw error
  const rows = (data ?? []) as { provider: string | null; status: string; current_period_end: string | null }[]
  const live = rows.filter((r) =>
    r.status === 'past_due' || r.current_period_end == null || new Date(r.current_period_end) > new Date())
  // แถวที่ไม่ใช่ PromptPay ต้องมาก่อน เพราะเป็นตัวที่ห้ามซื้อซ้ำ
  const hit = live.find((r) => r.provider !== PROVIDER_PROMPTPAY) ?? live[0]
  return hit ? { provider: hit.provider, status: hit.status } : null
}

const CHECKOUT_DEDUPE_MS = 60_000

/** กดซ้ำด้วยพารามิเตอร์เดิมภายในนาทีเดียวกัน = session เดียวกัน (ผูกกับเวลา ไม่ให้ได้ session เก่ากลับมาทั้งวัน) */
function checkoutKey(params: Stripe.Checkout.SessionCreateParams): string {
  const bucket = Math.floor(Date.now() / CHECKOUT_DEDUPE_MS)
  return `checkout:${createHash('sha256').update(JSON.stringify(params)).digest('hex')}:${bucket}`
}

/**
 * เริ่มชำระเงิน คืน URL ของหน้า Stripe Checkout
 * - บัตร → subscription ต่ออัตโนมัติ · PromptPay → จ่ายครั้งเดียวต่อเวลา
 * - มีสิทธิ์อยู่แล้ว: ซื้อ PromptPay เพิ่มได้ถ้าสิทธิ์เดิมก็มาจาก PromptPay (ต่อท้าย) นอกนั้นปฏิเสธ
 */
export async function startCheckout(option: string, locale: string): Promise<CheckoutResult> {
  if (!isPlanOption(option) || !isLocale(locale)) return { ok: false, code: 'error' }
  const user = await getAuthUser()
  if (!user) return { ok: false, code: 'login' }

  try {
    // ปิดขาย (plans.is_active = false) = สมัครใหม่ไม่ได้แม้เข้าหน้า /plus ตรงๆ หรือเรียก action นี้เอง (คนที่เป็นสมาชิกอยู่แล้วไม่กระทบ)
    if (!(await getUpgradeHref(locale))) return { ok: false, code: 'unavailable' }

    const price = (await getPlusPrices())[option]
    if (!price) return { ok: false, code: 'unavailable' }

    const isPromptPay = option === 'promptpay_month' || option === 'promptpay_year'
    const live = await liveSubscription(user.id)
    if (live && !(isPromptPay && live.provider === PROVIDER_PROMPTPAY)) return { ok: false, code: 'already' }

    const customer = await getOrCreateCustomer(user.id, user.email)
    const base = siteUrl()
    const common = {
      customer,
      client_reference_id: user.id,
      locale: locale === 'th' ? ('th' as const) : ('en' as const),
      success_url: `${base}/${locale}/settings/plan?checkout=success`,
      cancel_url: `${base}/${locale}/plus?checkout=cancel`,
    }
    const params: Stripe.Checkout.SessionCreateParams = isPromptPay
      ? {
        ...common,
        mode: 'payment',
        allowed_payment_method_types: ['promptpay'],
        line_items: [{ price: price.id, quantity: 1 }],
        metadata: { user_id: user.id, kind: 'promptpay', option },
        payment_intent_data: { metadata: { user_id: user.id, option } },
      }
      : {
        ...common,
        mode: 'subscription',
        allowed_payment_method_types: ['card'],
        line_items: [{ price: price.id, quantity: 1 }],
        metadata: { user_id: user.id, option },
        subscription_data: { metadata: { user_id: user.id } },
      }
    const session = await getStripe().checkout.sessions.create(params, { idempotencyKey: checkoutKey(params) })

    return session.url ? { ok: true, url: session.url } : { ok: false, code: 'error' }
  } catch (e) {
    console.error('[startCheckout]', e)
    return { ok: false, code: 'error' }
  }
}

/** เปิด Stripe Customer Portal (เปลี่ยนบัตร/ยกเลิก/ดูใบเสร็จ) ต้องตั้งค่า Portal ใน Stripe Dashboard ก่อน */
export async function openPortal(locale: string): Promise<PortalResult> {
  if (!isLocale(locale)) return { ok: false, code: 'error' }
  const user = await getAuthUser()
  if (!user) return { ok: false, code: 'login' }
  try {
    const { data, error } = await serviceClient()
      .from('billing_customers').select('stripe_customer_id').eq('user_id', user.id).maybeSingle()
    if (error) throw error
    const customer = data?.stripe_customer_id as string | undefined
    if (!customer) return { ok: false, code: 'unavailable' }

    const session = await getStripe().billingPortal.sessions.create({
      customer,
      return_url: `${siteUrl()}/${locale}/settings/plan`,
    })
    return { ok: true, url: session.url }
  } catch (e) {
    console.error('[openPortal]', e)
    return { ok: false, code: 'error' }
  }
}

/** ไอดี subscription ของบัตรที่ยังต่ออยู่ (อ่านฝั่ง server ตามเจ้าของเท่านั้น) */
async function ownCardSubscriptionId(userId: string): Promise<string | null> {
  const { data, error } = await serviceClient()
    .from('subscriptions')
    .select('provider_subscription_id')
    .eq('user_id', userId)
    .eq('provider', PROVIDER_CARD)
    .in('status', ['active', 'trialing'])
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw error
  return (data?.provider_subscription_id as string | null) ?? null
}

async function setCancelAtPeriodEnd(locale: string, cancel: boolean): Promise<SubResult> {
  if (!isLocale(locale)) return { ok: false, code: 'error' }
  const user = await getAuthUser()
  if (!user) return { ok: false, code: 'login' }
  try {
    const id = await ownCardSubscriptionId(user.id)
    if (!id) return { ok: false, code: 'unavailable' }
    const stripe = getStripe()
    await stripe.subscriptions.update(id, { cancel_at_period_end: cancel }) // ตั้งซ้ำได้ ไม่เสียหาย
    await syncSubscription(stripe, id)                                       // เห็นผลทันที ไม่รอ webhook
    revalidatePath(`/${locale}/settings/plan`)
    return { ok: true }
  } catch (e) {
    console.error('[setCancelAtPeriodEnd]', e)
    return { ok: false, code: 'error' }
  }
}

/** ยกเลิกแบบสิ้นสุดเมื่อครบรอบ: ใช้สิทธิ์ได้ถึงวันสิ้นรอบที่จ่ายไว้ */
export async function cancelSubscription(locale: string): Promise<SubResult> {
  return setCancelAtPeriodEnd(locale, true)
}

/** เปลี่ยนใจ: ยกเลิกการยกเลิก (ก่อนสิ้นรอบเท่านั้น) */
export async function resumeSubscription(locale: string): Promise<SubResult> {
  return setCancelAtPeriodEnd(locale, false)
}