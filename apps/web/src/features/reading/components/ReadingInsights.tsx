import { MoodPrint } from '@/features/profile/components/MoodPrint'
import type { ReadingProfile } from '../types'
import { nameOf, pct, shifts, topBy } from '../lib/insights'
import { getT, Locale } from '@/lib/i18n';

const color = (token: string) => `rgb(var(--c-${token}))`

/** ภาพรวม + ช่วงนี้ (reuse MoodPrint) + การเปลี่ยนแปลง + หมวดที่อ่านบ่อย */
export function ReadingInsights({ profile, locale }: { profile: ReadingProfile; locale: Locale }) {
  const c = getT(locale).reading.page

  const ring = (key: 'long' | 'recent') =>
    topBy(profile.moods, key, 5)
      .map((m) => ({ slug: m.slug, token: m.token, name: nameOf(m, locale), pct: pct(m[key]), count: pct(m[key]) }))
      .filter((m) => m.pct >= 1)
  const topCat = (key: 'long' | 'recent') => {
    const r = topBy(profile.categories, key, 1)[0]
    return r ? { name: nameOf(r, locale), token: r.token } : undefined
  }

  const longRing = ring('long')
  const recentRing = ring('recent')
  const { rising, fading } = shifts(profile.moods, profile.massRecent)
  const cats = topBy(profile.categories, 'long', 6)

  return (
    <div className="space-y-10">
      <p className="text-sm text-text/75">{c.stats(profile.articles30d, profile.completed30d)}</p>

      <div className="grid gap-4 lg:grid-cols-2">
        {longRing.length > 0 && (
          <div className="min-w-0 space-y-2">
            <h2 className="font-serif text-lg font-bold">{c.overall}</h2>
            <MoodPrint category={topCat('long')} moods={longRing} mostly={c.mostly} />
          </div>
        )}
        {recentRing.length > 0 && (
          <div className="min-w-0 space-y-2">
            <h2 className="font-serif text-lg font-bold">{c.recent}</h2>
            <MoodPrint category={topCat('recent')} moods={recentRing} mostly={c.mostly} />
          </div>
        )}
      </div>

      {(rising.length > 0 || fading.length > 0) && (
        <div className="grid gap-4 sm:grid-cols-2">
          {([[c.rising, rising, '↑'], [c.fading, fading, '↓']] as const).map(([label, rows, arrow]) =>
            rows.length ? (
              <div key={label} className="rounded-2xl bg-text/[.06] p-4 ring-1 ring-text/10">
                <p className="text-xs font-medium uppercase tracking-[0.14em] text-text/70">{label}</p>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {rows.map((m) => (
                    <li key={m.slug} className="inline-flex items-center gap-1.5 rounded-full bg-text/[.07] px-3 py-1 text-sm">
                      <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: color(m.token) }} />
                      {nameOf(m, locale)}
                      <span aria-hidden className="text-text/60">{arrow}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null,
          )}
        </div>
      )}

      {cats.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-serif text-lg font-bold">{c.categories}</h2>
            <p className="flex items-center gap-3 text-xs text-text/70">
              <span className="inline-flex items-center gap-1.5"><i aria-hidden className="h-1.5 w-4 rounded-full bg-text/35" />{c.legendLong}</span>
              <span className="inline-flex items-center gap-1.5"><i aria-hidden className="h-1.5 w-4 rounded-full bg-primary" />{c.legendRecent}</span>
            </p>
          </div>
          <ul className="space-y-3">
            {cats.map((r) => (
              <li key={r.slug}>
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span className="inline-flex items-center gap-2">
                    <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: color(r.token) }} />
                    {nameOf(r, locale)}
                  </span>
                  <span className="tabular-nums text-text/75">{pct(r.long)}%</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-text/10">
                  <div className="h-full rounded-full bg-text/35" style={{ width: `${pct(r.long)}%` }} />
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-text/10">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${pct(r.recent)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
