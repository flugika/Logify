'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Locale } from '@/lib/i18n'
import { getMonitorDict } from '@/lib/i18n/monitor/monitor'
import { clock, clockShort, fmtMs, fmtNum, fmtPct, latencyTone, rate, statusName, statusTone, type Tone } from '../lib/format'
import { fetchApiSummary } from '../lib/actions'
import { API_WINDOWS, type ApiBin, type ApiRoute, type ApiSummary, type ApiWindow } from '../types'
import { LiveDot, Tag, TermWindow } from './term'

type St = 'loading' | 'ok' | 'not_ready' | 'forbidden' | 'error'
type Sort = 'n' | 'err' | 'p95' | 'max'

const W = 600
const H = 112

/** แท่งซ้อน 2xx/3xx/4xx/5xx ต่อช่วงเวลา (5xx อยู่บนสุด) */
function Timeline({ bins, label }: { bins: ApiBin[]; label: string }) {
  const max = Math.max(1, ...bins.map((b) => b.n))
  const bw = W / Math.max(bins.length, 1)
  const gap = Math.min(2, bw * 0.2)
  return (
    <svg viewBox={`0 0 ${W} ${H + 16}`} role="img" aria-label={label} className="block h-auto w-full">
      <title>{label}</title>
      {[0.5, 1].map((f) => <line key={f} x1="0" x2={W} y1={H - H * f * 0.92} y2={H - H * f * 0.92} className="mon-grid" />)}
      {bins.map((b, i) => {
        let y = H
        const seg = (n: number, cls: string) => {
          const h = (n / max) * H * 0.92
          y -= h
          return h > 0 ? <rect key={cls} x={i * bw + gap / 2} y={y} width={Math.max(bw - gap, 1)} height={h} className={cls} /> : null
        }
        return (
          <g key={b.t}>
            <title>{`${clock(b.t).slice(0, 8)} · ${b.n} (2xx ${b.s2} · 3xx ${b.s3} · 4xx ${b.s4} · 5xx ${b.s5})`}</title>
            {seg(b.s2, 'mon-s2')}{seg(b.s3, 'mon-s3')}{seg(b.s4, 'mon-s4')}{seg(b.s5, 'mon-s5')}
          </g>
        )
      })}
      <text x="0" y={H + 12} className="mon-axis">{bins[0] ? clockShort(bins[0].t) : ''}</text>
      <text x={W} y={H + 12} textAnchor="end" className="mon-axis">{bins.length ? clockShort(bins[bins.length - 1].t) : ''}</text>
      <text x={W} y="10" textAnchor="end" className="mon-axis">{max.toLocaleString()}</text>
    </svg>
  )
}

const Tile = ({ label, value, tone = 'mute', dim = false }: { label: string; value: string; tone?: Tone; dim?: boolean }) => (
  <li className="mon-tile" data-tone={tone} data-zero={dim || undefined}><span>{label}</span><b>{value}</b></li>
)

const errScore = (r: ApiRoute) => rate(r.e4xx + r.e5xx, r.n) + rate(r.e5xx, r.n)

/** แท็บ api: สรุปจำนวนต่อรหัสสถานะ, latency p50/p95/p99, endpoint ที่พัง/ช้า, คำขอที่ช้า, alert */
export function ApiPanel({ locale }: { locale: Locale }) {
  const m = getMonitorDict(locale)
  const t = m.api
  const [win, setWin] = useState<ApiWindow>(60)
  const [data, setData] = useState<ApiSummary | null>(null)
  const [st, setSt] = useState<St>('loading')
  const [auto, setAuto] = useState(true)
  const [sort, setSort] = useState<Sort>('n')

  const load = useCallback(async () => {
    const r = await fetchApiSummary(win)
    if (r.ok) { setData(r.data); setSt('ok'); return }
    setSt(r.error === 'not_ready' ? 'not_ready' : r.error === 'forbidden' ? 'forbidden' : 'error')
  }, [win])

  useEffect(() => { setSt('loading'); void load() }, [load])
  useEffect(() => {
    if (!auto) return
    const id = setInterval(() => { if (document.visibilityState === 'visible') void load() }, 15000)
    return () => clearInterval(id)
  }, [auto, load])

  const routes = useMemo(() => {
    const r = [...(data?.routes ?? [])]
    r.sort((a, b) => sort === 'n' ? b.n - a.n : sort === 'err' ? errScore(b) - errScore(a) : sort === 'p95' ? (b.p95_ms ?? 0) - (a.p95_ms ?? 0) : b.max_ms - a.max_ms)
    return r
  }, [data, sort])

  const tot = data?.totals
  const maxP95 = Math.max(1, ...routes.map((r) => r.p95_ms ?? 0))
  const maxStatus = Math.max(1, ...(data?.by_status ?? []).map((s) => s.n))
  const empty = st === 'ok' && (!tot || tot.n === 0)

  const right = (
    <>
      <span className="inline-flex items-center gap-1.5 font-mono text-xs"><LiveDot on={auto && st === 'ok'} />{auto ? 'LIVE' : 'PAUSED'}</span>
      <button type="button" aria-pressed={auto} onClick={() => setAuto((v) => !v)} className="ad-chip font-mono">{t.auto}</button>
      <button type="button" onClick={() => void load()} className="ad-chip font-mono">{t.refresh}</button>
    </>
  )

  return (
    <div className="space-y-4">
      <TermWindow title={t.title} right={right}>
        <div role="group" aria-label={t.windowLabel} className="flex flex-wrap items-center gap-1.5 border-b border-text/10 px-3.5 py-2">
          <span className="mon-comment font-mono text-xs"># {t.windowLabel}</span>
          {API_WINDOWS.map((w) => (
            <button key={w} type="button" aria-pressed={win === w} onClick={() => setWin(w)} className="ad-chip font-mono">{t.windows[String(w)]}</button>
          ))}
        </div>

        {st === 'not_ready' && <p role="alert" className="m-0 p-4 font-mono text-sm text-[rgb(var(--c-accent))]">! {t.notReady}</p>}
        {st === 'forbidden' && <p role="alert" className="m-0 p-4 font-mono text-sm text-[rgb(var(--c-wine))]">! {t.forbidden}</p>}
        {st === 'error' && (
          <div role="alert" className="flex items-center gap-3 p-4 font-mono text-sm text-[rgb(var(--c-accent))]">
            <span>! {t.loadFail}</span><button type="button" onClick={() => void load()} className="ad-chip">{t.retry}</button>
          </div>
        )}
        {st === 'loading' && <p className="m-0 p-4 font-mono text-sm text-text/60" aria-live="polite">…</p>}

        {empty && (
          <div className="space-y-2 p-4 font-mono text-sm">
            <p className="m-0 text-text/80">{t.empty}</p>
            <p className="mon-comment m-0"># {t.emptyHow}</p>
            <pre className="m-0 overflow-x-auto rounded-lg bg-text/[0.06] p-3 text-xs"><code>{`export const GET = withApiMetrics(handler, '/api/your-route')`}</code></pre>
          </div>
        )}

        {st === 'ok' && tot && tot.n > 0 && data && (
          <div className="space-y-4 p-3.5">
            {data.alerts.length > 0 && (
              <ul role="alert" aria-label={t.alertsTitle} className="m-0 list-none space-y-1 rounded-lg p-3 font-mono text-xs"
                style={{ background: 'rgb(var(--c-wine) / .12)', boxShadow: 'inset 0 0 0 1px rgb(var(--c-wine) / .4)' }}>
                {data.alerts.map((a, i) => (
                  <li key={i}><span className="text-[rgb(var(--c-wine))]">! </span>
                    {a.type === '5xx_rate' ? t.alert5(`${a.method} ${a.route}`, fmtPct(a.rate ?? 0)) : t.alertSlow(`${a.method} ${a.route}`, fmtMs(a.p95_ms))}
                  </li>
                ))}
              </ul>
            )}

            <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-4 lg:grid-cols-7" aria-label={t.title}>
              <Tile label={t.tiles.req} value={fmtNum(tot.n, locale)} />
              <Tile label={t.tiles.ok} value={fmtNum(tot.s2xx, locale)} tone="ok" dim={tot.s2xx === 0} />
              <Tile label={t.tiles.redirect} value={fmtNum(tot.s3xx, locale)} tone="info" dim={tot.s3xx === 0} />
              <Tile label={t.tiles.client} value={fmtNum(tot.s4xx, locale)} tone="warn" dim={tot.s4xx === 0} />
              <Tile label={t.tiles.server} value={fmtNum(tot.s5xx, locale)} tone="err" dim={tot.s5xx === 0} />
              <Tile label={t.tiles.p50} value={fmtMs(tot.p50_ms)} tone={latencyTone(tot.p50_ms)} />
              <Tile label={t.tiles.p95} value={fmtMs(tot.p95_ms)} tone={latencyTone(tot.p95_ms)} />
            </ul>

            <section aria-label={t.timelineTitle} className="space-y-1">
              <h4 className="m-0 font-mono text-xs text-text/65"># {t.timelineTitle}</h4>
              <Timeline bins={data.timeline} label={t.timelineLabel(tot.n, data.bin_minutes)} />
            </section>

            <section aria-label={t.statusTitle} className="space-y-1.5">
              <h4 className="m-0 font-mono text-xs text-text/65"># {t.statusTitle}</h4>
              <ul className="m-0 grid list-none gap-1.5 p-0 font-mono text-[12.5px]">
                {data.by_status.map((s) => (
                  <li key={s.status} className="grid grid-cols-[3rem_minmax(0,9rem)_minmax(0,1fr)_4.5rem] items-center gap-2">
                    <Tag tone={statusTone(s.status)}>{s.status}</Tag>
                    <span className="truncate text-text/65">{statusName(s.status)}</span>
                    <span className="mon-meter" data-tone={statusTone(s.status) === 'ok' ? undefined : statusTone(s.status)} style={{ ['--w' as string]: `${(s.n / maxStatus) * 100}%` } as React.CSSProperties} aria-hidden />
                    <span className="text-right tabular-nums">{s.n.toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}
      </TermWindow>

      {st === 'ok' && data && tot && tot.n > 0 && (
        <>
          <TermWindow title={t.routesTitle}>
            <div className="overflow-x-auto" data-lenis-prevent>
              <table className="mon-table">
                <caption className="sr-only">{t.routesTitle}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t.cols.route}</th>
                    <th scope="col"><button type="button" className="mon-sort" aria-pressed={sort === 'n'} onClick={() => setSort('n')} title={t.sortBy}>{t.cols.n}{sort === 'n' && ' ↓'}</button></th>
                    <th scope="col">{t.cols.e4}</th>
                    <th scope="col">{t.cols.e5}</th>
                    <th scope="col"><button type="button" className="mon-sort" aria-pressed={sort === 'err'} onClick={() => setSort('err')} title={t.sortBy}>{t.cols.err}{sort === 'err' && ' ↓'}</button></th>
                    <th scope="col">{t.cols.avg}</th>
                    <th scope="col"><button type="button" className="mon-sort" aria-pressed={sort === 'p95'} onClick={() => setSort('p95')} title={t.sortBy}>{t.cols.p95}{sort === 'p95' && ' ↓'}</button></th>
                    <th scope="col"><button type="button" className="mon-sort" aria-pressed={sort === 'max'} onClick={() => setSort('max')} title={t.sortBy}>{t.cols.max}{sort === 'max' && ' ↓'}</button></th>
                  </tr>
                </thead>
                <tbody>
                  {routes.map((r) => {
                    const tone = latencyTone(r.p95_ms)
                    return (
                      <tr key={`${r.method} ${r.route}`}>
                        <td>
                          <span className="inline-flex items-center gap-2">
                            <Tag>{r.method}</Tag>
                            <span className="mon-route" title={r.route}>{r.route}</span>
                            {r.n >= 5 && rate(r.e5xx, r.n) >= 0.05 && <Tag tone="err">{t.flagErr}</Tag>}
                            {(r.p95_ms ?? 0) >= 1000 && <Tag tone={tone}>{t.flagSlow}</Tag>}
                          </span>
                        </td>
                        <td>{r.n.toLocaleString()}</td>
                        <td className={r.e4xx ? 'text-[rgb(var(--c-accent))]' : 'text-text/40'}>{r.e4xx}</td>
                        <td className={r.e5xx ? 'text-[rgb(var(--c-wine))]' : 'text-text/40'}>{r.e5xx}</td>
                        <td>{fmtPct(rate(r.e4xx + r.e5xx, r.n))}</td>
                        <td>{fmtMs(r.avg_ms)}</td>
                        <td>
                          <span className="inline-flex min-w-[6.5rem] flex-col items-end gap-1">
                            {fmtMs(r.p95_ms)}
                            <span className="mon-meter" data-tone={tone === 'ok' ? undefined : tone} style={{ ['--w' as string]: `${((r.p95_ms ?? 0) / maxP95) * 100}%` } as React.CSSProperties} aria-hidden />
                          </span>
                        </td>
                        <td>{fmtMs(r.max_ms)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </TermWindow>

          <TermWindow title={t.slowTitle}>
            <div className="mon-body" style={{ maxHeight: '18rem' }} data-lenis-prevent>
              {data.slow.length === 0 ? <p className="m-0 px-3.5 py-3 text-text/70">{t.noSlow}</p> : (
                <ul className="m-0 list-none p-0">
                  {data.slow.map((s, i) => (
                    <li key={`${s.at}-${i}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3.5 py-1.5">
                      <time className="mon-ts" dateTime={s.at}>{clock(s.at)}</time>
                      <Tag tone={latencyTone(s.ms)}>{fmtMs(s.ms)}</Tag>
                      <Tag>{s.method}</Tag>
                      <span className="mon-url" style={{ maxWidth: '24rem' }}>{s.route}</span>
                      <Tag tone={statusTone(s.status)}>{s.status}</Tag>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </TermWindow>
          <p className="mon-comment m-0 px-1 font-mono text-xs"># {t.footnote} · {t.updated} {clock(data.generated_at).slice(0, 8)}</p>
        </>
      )}
    </div>
  )
}
