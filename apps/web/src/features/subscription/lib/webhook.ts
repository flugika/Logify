import 'server-only'
import type Stripe from 'stripe'
import { serviceClient } from './service-client'
import { userIdForCustomer } from './customer'
import { PLAN_KEY, PROMPTPAY_MONTHS, PROVIDER_CARD, isPlanOption } from './options'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const iso = (s: number | null | undefined) => (typeof s === 'number' ? new Date(s * 1000).toISOString() : null)

type DbStatus = 'active' | 'trialing' | 'past_due' | 'canceled' | 'expired'

function mapStatus(s: Stripe.Subscription.Status): DbStatus | null {
  switch (s) {
    case 'active': return 'active'
    case 'trialing': return 'trialing'
    case 'past_due': return 'past_due'
    case 'canceled': return 'canceled'
    case 'unpaid':
    case 'incomplete_expired':
    case 'paused': return 'expired'
    default: return null // incomplete = ยังไม่จ่าย ยังไม่ให้สิทธิ์
  }
}

/**
 * ซิงก์ subscription จาก "สถานะล่าสุดใน Stripe" (ดึงใหม่ทุกครั้ง ไม่เชื่อ payload ของ event)
 * จึงไม่กลัว event มาสลับลำดับหรือซ้ำ: เรียกกี่ครั้งผลก็เหมือนกัน
 */
export async function syncSubscription(stripe: Stripe, subscriptionId: string, expectedUserId?: string): Promise<void> {
  const sub = await stripe.subscriptions.retrieve(subscriptionId)
  const status = mapStatus(sub.status)
  if (!status) return

  const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer.id
  const fromMetadata = sub.metadata?.user_id ?? ''
  const bound = (await userIdForCustomer(customerId)) ?? ''
  const userId = UUID.test(fromMetadata) ? fromMetadata : bound
  if (!UUID.test(userId)) {
    console.error('[stripe] subscription without known user', sub.id)
    return
  }
  // metadata, customer ที่ผูกไว้ และผู้ใช้จาก checkout ต้องเป็นคนเดียวกัน ขัดกัน = ไม่ให้สิทธิ์ใคร ต้องตรวจเอง
  // (ไม่ throw เพราะให้ Stripe ส่งซ้ำก็ไม่หาย)
  if ((bound && bound !== userId) || (expectedUserId && expectedUserId !== userId)) {
    console.error('[stripe] USER MISMATCH — check manually', sub.id, customerId)
    return
  }

  // Stripe รุ่นใหม่ย้ายช่วงรอบบิลไปอยู่ที่ item; รุ่นเก่าอยู่ที่ตัว subscription — รองรับทั้งสอง
  const item = sub.items.data[0] as unknown as { current_period_start?: number; current_period_end?: number } | undefined
  const legacy = sub as unknown as { current_period_start?: number; current_period_end?: number }
  const start = item?.current_period_start ?? legacy.current_period_start
  const end = item?.current_period_end ?? legacy.current_period_end
  if ((status === 'active' || status === 'trialing' || status === 'past_due') && typeof end !== 'number') {
    // ไม่มีวันสิ้นสุด = สิทธิ์จะไม่หมดอายุ: ปฏิเสธแล้วให้ Stripe ลองส่งใหม่ ดีกว่าให้สิทธิ์ไม่จำกัด
    throw new Error(`subscription ${sub.id} has no period end`)
  }

  const { error } = await serviceClient().rpc('billing_upsert_subscription', {
    p_user: userId,
    p_provider: PROVIDER_CARD,
    p_ref: sub.id,
    p_plan_key: PLAN_KEY,
    p_status: status,
    p_started: iso(sub.start_date),
    p_period_start: iso(start),
    p_period_end: iso(end),
    p_cancel_at_period_end: sub.cancel_at_period_end,
  })
  if (error) throw error
}

export async function handleCheckout(stripe: Stripe, session: Stripe.Checkout.Session): Promise<void> {
  const userId = session.client_reference_id ?? session.metadata?.user_id ?? ''
  if (!UUID.test(userId)) {
    console.error('[stripe] checkout without known user', session.id)
    return
  }

  // บัตร: ซิงก์ทันที ผู้ใช้ที่เด้งกลับมาจะได้สิทธิ์โดยไม่ต้องรอ customer.subscription.* มาถึง
  if (session.mode === 'subscription' && session.subscription) {
    const id = typeof session.subscription === 'string' ? session.subscription : session.subscription.id
    await syncSubscription(stripe, id, userId)
    return
  }

  // PromptPay: จ่ายสำเร็จเท่านั้น ระยะเวลากำหนดจากฝั่งเราเอง (ตาม option ที่เราใส่ไว้ตอนสร้าง session)
  if (session.mode === 'payment' && session.metadata?.kind === 'promptpay' && session.payment_status === 'paid') {
    const option = session.metadata.option
    if (!isPlanOption(option) || !(option in PROMPTPAY_MONTHS)) throw new Error(`bad option on ${session.id}`)
    const months = PROMPTPAY_MONTHS[option as keyof typeof PROMPTPAY_MONTHS]

    const { data, error } = await serviceClient().rpc('billing_grant_period', {
      p_user: userId,
      p_plan_key: PLAN_KEY,
      p_ref: session.id,
      p_months: months,
      p_amount: session.amount_total ?? 0,
      p_currency: session.currency ?? 'thb',
    })
    if (error) throw error
    if ((data as { unapplied?: boolean } | null)?.unapplied) {
      // เงินเข้าแต่ให้สิทธิ์ไม่ได้ (ผู้ใช้มีสิทธิ์จากช่องทางอื่นอยู่) ต้องคืนเงินเอง ดู billing_payments.kind = 'unapplied'
      console.error('[stripe] PAYMENT NOT APPLIED — refund manually', session.id, userId)
    }
  }
}

/** คืนเงินเต็มจำนวน / ข้อพิพาท PromptPay -> ถอนสิทธิ์ที่ซื้อด้วยรายการนั้น (บัตรเครดิตจัดการผ่าน customer.subscription.*) */
async function handleRefund(stripe: Stripe, charge: Stripe.Charge): Promise<void> {
  if (!charge.refunded) return // คืนบางส่วน = ไม่ถอนสิทธิ์
  const pi = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id
  if (!pi) return
  const { data } = await stripe.checkout.sessions.list({ payment_intent: pi, limit: 1 })
  const s = data[0]
  if (!s || s.metadata?.kind !== 'promptpay') return
  const { error } = await serviceClient().rpc('billing_revoke_period', { p_ref: s.id })
  if (error) throw error
}

export async function handleStripeEvent(stripe: Stripe, event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      return handleCheckout(stripe, event.data.object)
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      return syncSubscription(stripe, event.data.object.id)
    case 'charge.refunded':
      return handleRefund(stripe, event.data.object)
    case 'charge.dispute.created': {
      const d = event.data.object
      const ch = await stripe.charges.retrieve(typeof d.charge === 'string' ? d.charge : d.charge.id)
      return handleRefund(stripe, { ...ch, refunded: true })
    }
    default:
      return
  }
}