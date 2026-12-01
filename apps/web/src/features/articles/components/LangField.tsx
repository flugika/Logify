'use client'

import { useDeferredValue, useMemo } from 'react'
import { Chip } from '@/components/ui/Chip'
import { detectLang, type ArticleLang } from '@/features/articles/lib/detect-lang'
import { T } from '@/lib/i18n/t'

export type LangValue = { lang: ArticleLang; source: 'auto' | 'author' }

const OPTIONS: ArticleLang[] = ['th', 'en', 'ja', 'ko', 'zh']

/**
 * เลือกภาษาแบบ segmented control (radio จริง: ลูกศรซ้าย-ขวาเลื่อนได้, screen reader อ่านเป็นกลุ่ม)
 * เห็นทุกตัวเลือกในคราวเดียว ไม่ต้องเปิด dropdown
 */
export function LangField({
    text, value, onChange, t
}: {
    text: string
    value: LangValue
    onChange: (v: LangValue) => void
    t: T
}) {
    const deferred = useDeferredValue(text)
    const detected = useMemo(() => detectLang(deferred, value.lang), [deferred, value.lang])
    const sel = value.source === 'auto' ? 'auto' : value.lang
    const entries = Object.entries(detected.mix) as [ArticleLang, number][]

    const choose = (v: string) =>
        onChange(v === 'auto' ? { lang: detected.lang, source: 'auto' } : { lang: v as ArticleLang, source: 'author' })

    const items: { key: string; label: string }[] = [
        { key: 'auto', label: t.articles.langAuto },
        ...OPTIONS.map((l) => ({ key: l, label: l.toUpperCase() })),
    ]

    return (
        <fieldset className="space-y-2.5">
            <legend className="mb-2 text-sm font-medium text-text/80">{t.articles.langLabel}</legend>

            <div className="inline-flex flex-wrap gap-1 rounded-full bg-text/[0.06] p-1">
                {items.map((o) => (
                    <label key={o.key} className="cursor-pointer">
                        <input
                            type="radio"
                            name="article-lang"
                            value={o.key}
                            checked={sel === o.key}
                            onChange={() => choose(o.key)}
                            className="peer sr-only"
                        />
                        <span className="flex h-8 min-w-[2.5rem] touch-manipulation select-none items-center justify-center rounded-full px-3 text-sm font-medium text-text/70 transition-colors duration-150 hover:text-text peer-checked:bg-text peer-checked:text-bg peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-bg motion-reduce:transition-none">
                            {o.label}
                        </span>
                    </label>
                ))}
            </div>

            {value.source === 'auto' && (
                <p className="flex flex-wrap items-center gap-1.5 text-sm text-text/70" aria-live="polite">
                    <span>{t.articles.langDetected}</span>
                    {detected.confidence === 0
                        ? <span aria-label="not enough text">—</span>
                        : entries.map(([k, v]) => (
                            <Chip key={k} outline>{k.toUpperCase()}{detected.mixed ? ` ${Math.round(v * 100)}%` : ''}</Chip>
                        ))}
                    {detected.mixed && <Chip>{t.articles.langMixed}</Chip>}
                </p>
            )}
        </fieldset>
    )
}