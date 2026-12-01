import type { IconType } from 'react-icons'
import { FaBookmark, FaClock, FaHeart, FaLanguage, FaMusic, FaRegCalendar, FaUserGroup } from 'react-icons/fa6'
import { CountUp } from './CountUp'

export type ExtraStat = { key: 'likes' | 'followers' | 'saves' | 'minutes' | 'soundtrack'; n: number; label: string }

type Props = {
    locale: string
    stories: { n: number; label: string }
    extra: ExtraStat[]
    langs: string[]
    sinceLabel: string | null
}

const ICONS: Record<ExtraStat['key'], IconType> = {
    likes: FaHeart,
    followers: FaUserGroup,
    saves: FaBookmark,
    minutes: FaClock,
    soundtrack: FaMusic,
}

// เขียนคลาสเต็มเพื่อให้ Tailwind เก็บไปใช้
const SPAN = ['', 'sm:row-span-1', 'sm:row-span-2', 'sm:row-span-3', 'sm:row-span-4', 'sm:row-span-5']

function langName(code: string, locale: string) {
    try {
        return new Intl.DisplayNames(locale === 'th' ? 'th' : 'en', { type: 'language' }).of(code.toLowerCase()) ?? code
    } catch {
        return code
    }
}

export function ProfileStats({ locale, stories, extra, langs, sinceLabel }: Props) {
    const hasMeta = langs.length > 0 || !!sinceLabel

    return (
        <section className="flex min-w-0 flex-col justify-between gap-3 rounded-2xl bg-text/[0.06] p-4 ring-1 ring-text/10">
            <dl className={`grid gap-x-4 gap-y-2.5 ${extra.length ? 'sm:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]' : ''}`}>
                {/* ตัวเอก: จำนวนเรื่อง */}
                <div
                    className={`flex flex-col justify-between gap-4 rounded-xl px-4 py-3 ring-1 ring-text/10 ${SPAN[Math.max(1, extra.length)]}`}
                    style={{ background: 'linear-gradient(135deg, rgb(var(--a1) / .26), rgb(var(--a2) / .1) 70%, transparent)' }}
                >
                    <dt className="text-xs font-semibold uppercase tracking-wider text-text/75">{stories.label}</dt>
                    <dd className="font-serif text-5xl font-bold leading-none tabular-nums text-text">
                        <CountUp value={stories.n} locale={locale} />
                    </dd>
                </div>

                {/* ตัวเลขรอง: แถว label ซ้าย / ค่า ขวา */}
                {extra.map(({ key, n, label }, i) => {
                    const Icon = ICONS[key]
                    return (
                        <div
                            key={key}
                            className={`flex items-center justify-between gap-3 py-2 ${i > 0 ? 'border-t border-text/10' : ''}`}
                        >
                            <dt className="flex min-w-0 items-center gap-2 text-[13px] text-text/80">
                                <Icon className="h-3.5 w-3.5 shrink-0 text-text/60" aria-hidden />
                                <span className="truncate">{label}</span>
                            </dt>
                            <dd className="font-serif text-xl font-bold tabular-nums text-text">
                                <CountUp value={n} locale={locale} />
                            </dd>
                        </div>
                    )
                })}
            </dl>

            {hasMeta && (
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-text/10 pt-3 text-[13px] text-text/75">
                    {langs.length > 0 && (
                        <span className="flex items-center gap-2">
                            <FaLanguage className="h-4 w-4 text-text/60" aria-hidden />
                            <span className="flex gap-1.5">
                                {langs.map((l) => (
                                    <abbr
                                        key={l}
                                        title={langName(l, locale)}
                                        className="rounded-md bg-text/10 px-2 py-0.5 text-xs font-semibold tracking-wide text-text/85 no-underline"
                                    >
                                        {l}
                                    </abbr>
                                ))}
                            </span>
                        </span>
                    )}
                    {sinceLabel && (
                        <span className="flex items-center gap-1.5">
                            <FaRegCalendar className="h-3.5 w-3.5 text-text/60" aria-hidden />
                            {sinceLabel}
                        </span>
                    )}
                </div>
            )}
        </section>
    )
}