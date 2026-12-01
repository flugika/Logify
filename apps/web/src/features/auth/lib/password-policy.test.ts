import { describe, it, expect } from 'vitest'
import { MIN_PASSWORD, passwordMsgs } from './password-policy'

describe('password policy', () => {
    it('UT-PASS-01 requires at least 10 characters (must match the Supabase dashboard)', () => {
        expect(MIN_PASSWORD).toBe(10)
    })

    it.each(['th', 'en'])('UT-PASS-02 states the real minimum in the %s messages', (locale) => {
        const m = passwordMsgs(locale)
        expect(m.tooShort).toContain(String(MIN_PASSWORD))
        expect(m.hint).toContain(String(MIN_PASSWORD))
    })

    it('UT-PASS-03 has the same message keys in th and en', () => {
        expect(Object.keys(passwordMsgs('en')).sort()).toEqual(Object.keys(passwordMsgs('th')).sort())
    })

    it.each(['th', 'en'])('UT-PASS-04 has no empty %s message', (locale) => {
        for (const text of Object.values(passwordMsgs(locale))) expect(text.trim()).not.toBe('')
    })

    it('UT-PASS-05 has no Thai text in the English messages', () => {
        expect(Object.values(passwordMsgs('en')).join(' ')).not.toMatch(/[฀-๿]/)
    })

    it.each(['', 'fr', 'EN', 'en-US', '__proto__'])('UT-PASS-06 falls back to Thai for locale %j', (locale) => {
        expect(passwordMsgs(locale)).toBe(passwordMsgs('th'))
    })
})
