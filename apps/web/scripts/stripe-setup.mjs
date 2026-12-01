// Create the "Creator Plus" product and its 4 prices in Stripe (safe to re-run: nothing is created twice)
//   node --env-file=.env.local scripts/stripe-setup.mjs
// The code finds each Price by its lookup_key, so no price id has to be copied into env.
// To change a price later: create a new Price in the Dashboard with the same lookup_key and tick "Transfer lookup key".
import Stripe from 'stripe'

const key = process.env.STRIPE_SECRET_KEY
if (!key) {
  console.error('STRIPE_SECRET_KEY not found (put it in apps/web/.env.local and run with --env-file=.env.local)')
  process.exit(1)
}
const stripe = new Stripe(key)
console.log(key.startsWith('sk_live') ? '⚠️  LIVE mode' : 'test mode')

// Amounts are in satang: 9900 = 99 THB · yearly 99000 = 990 THB (the same as paying for 10 months)
const MONTH = 9900
const YEAR = 99000
const PRICES = [
  { lookup_key: 'plus_monthly_card',    unit_amount: MONTH, recurring: { interval: 'month' }, nickname: 'Plus monthly (card, auto-renew)' },
  { lookup_key: 'plus_yearly_card',     unit_amount: YEAR,  recurring: { interval: 'year' },  nickname: 'Plus yearly (card, auto-renew)' },
  { lookup_key: 'plus_month_promptpay', unit_amount: MONTH, nickname: 'Plus 1 month (PromptPay, one-time payment)' },
  { lookup_key: 'plus_year_promptpay',  unit_amount: YEAR,  nickname: 'Plus 12 months (PromptPay, one-time payment)' },
]

const products = await stripe.products.list({ active: true, limit: 100 })
let product = products.data.find((p) => p.metadata?.app === 'logify-plus')
if (!product) {
  product = await stripe.products.create({
    name: 'Creator Plus',
    description: 'Logify Creator Plus',
    metadata: { app: 'logify-plus' },
  })
  console.log('Created product', product.id)
} else {
  console.log('Using existing product', product.id)
}

for (const p of PRICES) {
  const found = await stripe.prices.list({ lookup_keys: [p.lookup_key], active: true, limit: 1 })
  if (found.data.length) {
    console.log('Already exists', p.lookup_key, found.data[0].unit_amount / 100, 'THB')
    continue
  }
  const created = await stripe.prices.create({
    product: product.id,
    currency: 'thb',
    unit_amount: p.unit_amount,
    lookup_key: p.lookup_key,
    nickname: p.nickname,
    ...(p.recurring ? { recurring: p.recurring } : {}),
  })
  console.log('Created', p.lookup_key, created.id, p.unit_amount / 100, 'THB')
}
console.log('Done')
