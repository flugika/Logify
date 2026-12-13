import type Stripe from 'stripe'
import { getStripe } from '@/features/subscription/lib/stripe'
import { handleStripeEvent } from '@/features/subscription/lib/webhook'

export const runtime = 'nodejs' // ต้องใช้ raw body + Node crypto
export const dynamic = 'force-dynamic'

/**
 * Stripe → เรา
 * - ตรวจลายเซ็นก่อนทำอะไรทั้งนั้น
 * - ประมวลผลล้มเหลว = ตอบ 500 เพื่อให้ Stripe ส่งซ้ำ (ทุกขั้นเป็น idempotent จึงปลอดภัย)
 * - middleware ข้าม /api อยู่แล้ว จึงไม่โดน redirect ล็อกอิน/locale
 */
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  const signature = req.headers.get('stripe-signature')
  if (!secret || !signature) return new Response('bad request', { status: 400 })

  const body = await req.text() // ห้ามใช้ req.json(): ลายเซ็นคำนวณจาก raw body
  let stripe: Stripe
  let event: Stripe.Event
  try {
    stripe = getStripe()
  } catch (e) {
    console.error('[stripe webhook] not configured', e) // แยกจากลายเซ็นผิด จะได้เห็นใน log
    return new Response('invalid signature', { status: 400 })
  }
  try {
    event = stripe.webhooks.constructEvent(body, signature, secret)
  } catch {
    return new Response('invalid signature', { status: 400 })
  }

  try {
    await handleStripeEvent(stripe, event)
  } catch (e) {
    console.error('[stripe webhook]', event.type, event.id, e)
    return new Response('processing error', { status: 500 })
  }
  return new Response(null, { status: 200 })
}
