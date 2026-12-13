'use client'
import { useEffect, useId, useMemo, useState } from 'react'
import { Count, useUrlState } from '@/features/reports/components/parts'
import type { ErrorItem } from '@/features/errors/types'
import { ErrorsAdmin } from '@/features/errors/components/ErrorsAdmin'
import type { Locale } from '@/lib/i18n'
import { getMonitorDict } from '@/lib/i18n/monitor/monitor'
import { fetchApiSummary } from '../lib/actions'
import { fmtMs, fmtNum, fmtPct, healthOf, rate, type Tone } from '../lib/format'
import type { ApiSummary } from '../types'
import { ApiPanel } from './ApiPanel'
import { LogStream } from './LogStream'
import { LiveDot, Tag, TermTabs } from './term'

type View = 'logs' | 'groups' | 'api'
const VIEWS: readonly View[] = ['logs', 'groups', 'api']
const HEALTH_TONE: Record<string, Tone> = { ok: 'ok', degraded: 'warn', down: 'err', idle: 'mute' }

/** ศูนย์ monitor ในหน้า admin/support: status line + 3 มุมมอง (logs สด · groups · api) ภายในสโคป .mon (โทน terminal) */
export function MonitorConsole({ locale, initial }: { locale: Locale; initial: ErrorItem[] }) {
  const t = getMonitorDict(locale)
  const uid = useId()
  const { sp, set } = useUrlState()
  const [items, setItems] = useState<ErrorItem[]>(initial)
  const mv = sp.get('mv')
  const [view, setView] = useState<View>(VIEWS.find((v) => v === mv) ?? 'logs')
  const [focusId, setFocusId] = useState<string | null>(null)
  const [sum, setSum] = useState<ApiSummary | null>(null)

  // status line: สรุป API 1 ชั่วโมงล่าสุด ทุก 30 วินาที (เงียบถ้ายังไม่มี migration)
  useEffect(() => {
    let alive = true
    const run = async () => {
      const r = await fetchApiSummary(60)
      if (alive) setSum(r.ok ? r.data : null)
    }
    void run()
    const id = setInterval(() => { if (document.visibilityState === 'visible') void run() }, 30000)
    return () => { alive = false; clearInterval(id) }
  }, [])

  const switchView = (v: View) => { setView(v); set({ mv: v === 'logs' ? null : v }) }
  const openGroup = (id: string) => { setFocusId(id); switchView('groups') }

  const open = useMemo(() => items.filter((e) => e.status === 'new' || e.status === 'ack').length, [items])
  const fresh = useMemo(() => items.filter((e) => e.status === 'new').length, [items])
  const h = healthOf(sum)
  const tot = sum?.totals

  return (
    <div className="mon space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1 font-mono text-xs" role="status" aria-live="polite">
        <span className="inline-flex flex-wrap items-center gap-2">
          <LiveDot on={h.level !== 'idle'} />
          <Tag tone={HEALTH_TONE[h.level]}>{t.health[h.level]}</Tag>
          {h.reasons.map((r) => <span key={r} className="text-text/65">{t.healthWhy[r]}</span>)}
        </span>
        <span className="inline-flex flex-wrap items-center gap-x-4 gap-y-1 text-text/75 tabular-nums">
          {tot ? (
            <>
              <span>{t.sl.req} <b className="text-text">{fmtNum(tot.n, locale)}</b>/{t.sl.last}</span>
              <span>5xx <b className={tot.s5xx ? 'text-[rgb(var(--c-wine))]' : 'text-text'}>{fmtPct(rate(tot.s5xx, tot.n))}</b></span>
              <span>p95 <b className="text-text">{fmtMs(tot.p95_ms)}</b></span>
            </>
          ) : <span className="text-text/50">{t.slUnavailable}</span>}
          <span>{t.sl.open} <b className="text-text">{open}</b></span>
          <span>{t.sl.fresh} <b className={fresh ? 'text-[rgb(var(--c-wine))]' : 'text-text'}>{fresh}</b></span>
        </span>
      </div>

      <TermTabs id={`${uid}-mv`} label={t.tabsLabel} value={view} onChange={switchView}
        items={VIEWS.map((v) => ({
          v, label: t.tabs[v], title: t.tabHelp[v],
          badge: v === 'groups' && open > 0 ? <Count n={open} active={view === v} /> : undefined,
        }))} />

      <div id={`${uid}-mv-panel`}>
        {view === 'logs' && <LogStream locale={locale} onOpen={openGroup} />}
        {view === 'groups' && <ErrorsAdmin locale={locale} items={items} setItems={setItems} focusId={focusId} onFocused={() => setFocusId(null)} />}
        {view === 'api' && <ApiPanel locale={locale} />}
      </div>
    </div>
  )
}
