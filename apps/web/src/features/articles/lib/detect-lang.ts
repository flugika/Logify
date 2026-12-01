export type ArticleLang = 'th' | 'en' | 'ja' | 'ko' | 'zh'
export type LangMix = Partial<Record<ArticleLang, number>>
export type LangResult = { lang: ArticleLang; mix: LangMix; mixed: boolean; confidence: number }

export const MIXED_BELOW = 0.7 // ภาษาหลักต่ำกว่านี้ = mixed
const MIN_SHARE = 0.05 // ตัดเศษต่ำกว่า 5%

const SCRIPTS: Record<ArticleLang, RegExp> = {
    th: /[\u0E01-\u0E59]/g,
    en: /[A-Za-z]/g,
    ja: /[\u3040-\u30FF]/g,
    ko: /[\uAC00-\uD7AF\u1100-\u11FF]/g,
    zh: /[\u4E00-\u9FFF]/g,
}

export const isMixed = (mix: LangMix | undefined | null) => {
    const v = Object.values(mix ?? {})
    return v.length > 1 && Math.max(...v) < MIXED_BELOW
}

export function detectLang(text: string, fallback: ArticleLang = 'th'): LangResult {
    const s = text.slice(0, 20000)
    const n = {} as Record<ArticleLang, number>
    for (const k of Object.keys(SCRIPTS) as ArticleLang[]) n[k] = (s.match(SCRIPTS[k]) ?? []).length
    if (n.ja > 0) { n.ja += n.zh; n.zh = 0 } // มีคานะ = ญี่ปุ่น
    const total = Object.values(n).reduce((a, b) => a + b, 0)
    if (total < 20) return { lang: fallback, mix: {}, mixed: false, confidence: 0 }

    const mix: LangMix = {}
    const ranked = (Object.entries(n) as [ArticleLang, number][]).sort((a, b) => b[1] - a[1])
    for (const [k, c] of ranked) if (c / total >= MIN_SHARE) mix[k] = +(c / total).toFixed(2)
    const [lang, top] = Object.entries(mix)[0] as [ArticleLang, number]
    return { lang, mix, mixed: top < MIXED_BELOW, confidence: top }
}