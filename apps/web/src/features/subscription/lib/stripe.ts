import 'server-only'
import Stripe from 'stripe'

let client: Stripe | null = null

/** singleton; โยน error ชัดเจนถ้ายังไม่ตั้ง STRIPE_SECRET_KEY */
export function getStripe(): Stripe {
  if (client) return client
  const key = process.env.STRIPE_SECRET_KEY
  if (!key) throw new Error('STRIPE_SECRET_KEY is not set')
  client = new Stripe(key)
  return client
}

export const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '')
