import type { CSSProperties } from 'react'
import { Icon } from '@/components/ui/Icon'
import { WAVE_MASK } from '@/features/music/lib/wave-mask'
import { getT } from '@/lib/i18n/t'
import type { Locale } from '@/lib/i18n'

/** มือถือ: คำพูดบรรทัดเดียวเหนือฟอร์มสมัคร */
export function SampleLine({ locale }: { locale: Locale }) {
    const s = getT(locale).auth.sample
    return <p className="font-serif text-lg italic leading-relaxed text-text/80">“{s.quote}”</p>
}

/**
 * เดสก์ท็อป: ตัวอย่างเรื่องหนึ่งท่อน + แถบเพลง (static ไม่โหลด YouTube ไม่ query DB)
 * - คำพูดใช้ .pullquote เดิมของระบบ (แถบไล่สีอารมณ์ด้านซ้าย + serif) แทน .dialogue ที่ต้องการพื้นที่กว้าง
 * - แถบเพลงใช้ .wave-seek เดิม เดินหนึ่งรอบตอนแสดงผล (ดู auth-additions.css)
 */
export function SamplePanel({ locale }: { locale: Locale }) {
    const s = getT(locale).auth.sample
    // .pullquote อ่านสีจาก --m/--m2 ซึ่งปกติถูกตั้งโดย .story/.paper จึงต้องตั้งเองที่นี่
    const mood = { ['--m' as string]: 'var(--c-accent)', ['--m2' as string]: 'var(--c-plum)' } as CSSProperties
    const bar = {
        ['--wave-mask' as string]: WAVE_MASK,
        ['--m1' as string]: '35%',
        ['--m2' as string]: '49%',
    } as CSSProperties

    return (
        <figure className="rounded-3xl bg-surface p-10 xl:p-12">
            <blockquote className="pullquote !my-0" style={mood}>{s.quote}</blockquote>
            <figcaption className="mt-5 pl-7 text-sm text-text/75">{s.pen}</figcaption>

            <div className="mt-12 flex items-center gap-4" aria-hidden="true">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[rgb(var(--primary))] text-[rgb(var(--primary-fg))]">
                    <Icon name="play" filled size={16} />
                </span>
                <div className="min-w-0 flex-1">
                    <div className="wave-seek sample-seek !h-14" style={bar}>
                        <div className="wave-seek__bars" />
                        <div className="wave-seek__fill" />
                        <div className="wave-seek__hook" />
                    </div>
                    <div className="mt-1.5 flex justify-between gap-4 text-xs text-text/70">
                        <span className="truncate">{s.track}</span>
                        <span className="shrink-0">{s.hook}</span>
                    </div>
                </div>
            </div>

            <p className="mt-10 text-sm text-text/65">{s.caption}</p>
        </figure>
    )
}