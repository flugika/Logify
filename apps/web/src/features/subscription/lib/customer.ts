import 'server-only'
import { getStripe } from '@/features/subscription/lib/stripe'
import { serviceClient } from './service-client'

/** Stripe customer ของผู้ใช้ (สร้างครั้งแรกแล้วจำไว้ใน billing_customers) */
export async function getOrCreateCustomer(userId: string, email?: string | null): Promise<string> {
  const db = serviceClient()
  const sel = () => db.from('billing_customers').select('stripe_customer_id').eq('user_id', userId).maybeSingle()

  const found = await sel()
  if (found.error) throw found.error
  if (found.data?.stripe_customer_id) return found.data.stripe_customer_id as string

  const customer = await getStripe().customers.create({
    email: email ?? undefined,
    metadata: { user_id: userId },
  })
  const ins = await db.from('billing_customers').insert({ user_id: userId, stripe_customer_id: customer.id })
  if (ins.error) {
    // สองคำขอพร้อมกัน: อีกฝั่งสร้างไปก่อน ใช้ของเขา
    const again = await sel()
    if (again.data?.stripe_customer_id) return again.data.stripe_customer_id as string
    throw ins.error
  }
  return customer.id
}

export async function userIdForCustomer(customerId: string): Promise<string | null> {
  const { data, error } = await serviceClient()
    .from('billing_customers').select('user_id').eq('stripe_customer_id', customerId).maybeSingle()
  if (error) throw error
  return (data?.user_id as string | undefined) ?? null
}
