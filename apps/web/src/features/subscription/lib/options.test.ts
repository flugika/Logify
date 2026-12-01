import { describe, it, expect } from 'vitest'
import { LOOKUP, PLAN_OPTIONS, PROMPTPAY_MONTHS, PROVIDER_CARD, PROVIDER_PROMPTPAY, isPlanOption } from './options'

describe('plan options', () => {
    it.each(PLAN_OPTIONS)('UT-OPT-01 accepts %s', (o) => {
        expect(isPlanOption(o)).toBe(true)
    })

    it.each(['', 'CARD_MONTH', 'card_month ', 'price_123', 'constructor', '__proto__', null, undefined, 1, ['card_month']])(
        'UT-OPT-02 rejects %j', (v) => {
            expect(isPlanOption(v)).toBe(false)
        })

    it('UT-OPT-03 has one distinct Stripe lookup key per option', () => {
        expect(Object.keys(LOOKUP).sort()).toEqual([...PLAN_OPTIONS].sort())
        expect(new Set(Object.values(LOOKUP)).size).toBe(PLAN_OPTIONS.length)
    })

    it('UT-OPT-04 grants 1 and 12 months for PromptPay and nothing for card options', () => {
        expect(PROMPTPAY_MONTHS).toEqual({ promptpay_month: 1, promptpay_year: 12 })
    })

    it('UT-OPT-05 stores card and PromptPay under different providers', () => {
        expect(PROVIDER_CARD).not.toBe(PROVIDER_PROMPTPAY)
    })
})
