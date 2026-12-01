import Link from 'next/link'
import { Tooltip } from '@/components/ui/Tooltip'
import type { AuthorViewStats } from '@/features/articles/lib/view-stats'
import { getT, type Locale } from '@/lib/i18n'

export function OwnerViews({ data, locale }: { data: AuthorViewStats; locale: Locale }) {
    const t = getT(locale).profileDict.ownerViews
    const tag = locale === 'th' ? 'th-TH' : 'en-US'
    const nf = new Intl.NumberFormat(tag)
    const fmt = new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'short', timeZone: 'UTC' })

    const all = data.days ?? []
    const prev = all.slice(0, 14)
    const cur = all.slice(-14)
    const sum = (xs: { views: number }[]) => xs.reduce((n, d) => n + d.views, 0)
    const v14 = sum(cur)
    const p14 = sum(prev)
    const reads14 = cur.reduce((n, d) => n + d.reads, 0)
    const delta = p14 > 0 ? Math.round(((v14 - p14) / p14) * 100) : null
    const peak = Math.max(1, ...cur.map((d) => d.views))
    const topMax = Math.max(1, ...data.top.map((s) => s.views))

    return (
        <section aria-labelledby="owner-views" className="rounded-3xl bg-surface/60 p-5 ring-1 ring-text/10 sm:p-7">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 id="owner-views" className="font-serif text-lg font-bold text-text">{t.title}</h2>
                <span className="text-xs text-text/70">{t.period}</span>
            </div>

            {v14 === 0 ? (
                <p className="mt-4 max-w-prose text-sm leading-relaxed text-text/75">{t.empty}</p>
            ) : (
                <div className="mt-5 grid gap-6 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] sm:items-end sm:gap-8">
                    <div>
                        <div className="font-serif text-6xl font-bold leading-none tabular-nums text-text">{nf.format(v14)}</div>
                        <div className="mt-2 text-sm text-text/80">{t.views}</div>
                        {delta !== null && delta !== 0 && (
                            <div className="mt-3 text-xs font-semibold tabular-nums text-text/80">{t.vs(delta)}</div>
                        )}
                        <div className="mt-3 text-xs tabular-nums text-text/65">
                            {nf.format(reads14)} {t.finished} · {nf.format(data.total)} {t.allTime}
                        </div>
                    </div>

                    <div>
                        <div role="img" aria-label={`${t.chart}: ${nf.format(v14)}`} className="flex h-28 items-end gap-1">
                            {cur.map((d, i) => (
                                <Tooltip
                                    key={d.day}
                                    content={`${fmt.format(new Date(d.day))}: ${nf.format(d.views)}`}
                                    describe={false}
                                    portal
                                    className="!flex h-full flex-1 flex-col justify-end"
                                >
                                    <div
                                        className="vbar w-full rounded-t-[4px] bg-[rgb(var(--primary))]"
                                        style={{
                                            ['--i' as string]: i,
                                            height: `${Math.max(d.views ? 6 : 2, (d.views / peak) * 100)}%`,
                                            opacity: d.views ? (i === cur.length - 1 ? 1 : 0.55) : 0.2,
                                        }}
                                    />
                                </Tooltip>
                            ))}
                        </div>
                        <div className="mt-1.5 flex justify-between text-[10px] tabular-nums text-text/60">
                            <span>{cur[0] ? fmt.format(new Date(cur[0].day)) : ''}</span>
                            <span>{cur.length ? fmt.format(new Date(cur[cur.length - 1].day)) : ''}</span>
                        </div>
                    </div>
                </div>
            )}

            {data.top.length > 0 && (
                <div className="mt-6 border-t border-text/10 pt-5">
                    <h3 className="text-sm font-semibold text-text/80">{t.top}</h3>
                    <ul className="mt-3 space-y-1.5">
                        {data.top.map((s) => (
                            <li key={s.id} className="relative overflow-hidden rounded-xl">
                                <span aria-hidden className="absolute inset-y-0 left-0 bg-primary/10" style={{ width: `${Math.max(8, (s.views / topMax) * 100)}%` }} />
                                <Link
                                    href={`/${locale}/a/${s.slug}`}
                                    className="relative flex items-baseline justify-between gap-4 rounded-xl px-3 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                                >
                                    <span className="truncate font-serif font-semibold text-text">{s.title}</span>
                                    <span className="shrink-0 text-sm tabular-nums text-text/75">{nf.format(s.views)} {t.viewsUnit}</span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </section>
    )
}