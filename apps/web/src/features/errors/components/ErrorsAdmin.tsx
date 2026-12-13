'use client'
import { useEffect, useId, useMemo, useState } from 'react'
import { SearchBox } from '@/components/ui/search/SearchBox'
import { Ago, Badge, Count, Empty, Segmented, isTyping, useUrlState } from '@/features/reports/components/parts'
import type { Locale } from '@/lib/i18n'
import { getErrorsAdminDict } from '@/lib/i18n/errors/admin'
import { ERROR_KINDS, errorTabOf, isLive, type ErrorItem, type ErrorKind, type ErrorTab } from '../types'
import { ErrorDetail } from './ErrorDetail'
import { Ei, Spark } from './parts'

type Sort = 'recent' | 'freq'
const TABS: readonly ErrorTab[] = ['open', 'resolved', 'ignored']
const KIND_TONE = { server: 'bad', client: 'info', action: 'warn', api: 'warn' } as const
const norm = (s: string) => s.toLocaleLowerCase().normalize('NFKC')

/** แท็บ "Errors" ในหน้า admin/support (admin เท่านั้น) · โหลดคิวรอบเดียว สลับแท็บ/กรอง/เรียงฝั่ง client */
export function ErrorsAdmin({ locale, items, setItems, focusId = null, onFocused }: {
  locale: Locale
  items: ErrorItem[]
  setItems: React.Dispatch<React.SetStateAction<ErrorItem[]>>
  /** เปิดกลุ่มนี้ทันที (เช่น กดมาจากบรรทัดใน logs) */
  focusId?: string | null
  onFocused?: () => void
}) {
  const t = getErrorsAdminDict(locale)
  const uid = useId()
  const { sp, set } = useUrlState()

  const urlTab = sp.get('es')
  const [tab, setTabState] = useState<ErrorTab>(TABS.find((x) => x === urlTab) ?? 'open')
  const [selId, setSelId] = useState<string | null>(null)
  const q = (sp.get('q') ?? '').trim()
  const kind: ErrorKind | 'all' = ERROR_KINDS.find((k) => k === sp.get('ek')) ?? 'all'
  const sort: Sort = sp.get('eo') === 'freq' ? 'freq' : 'recent'

  const rows = useMemo(() => {
    let base = items.filter((r) => errorTabOf(r.status) === tab)
    if (kind !== 'all') base = base.filter((r) => r.kind === kind)
    if (q) {
      const n = norm(q)
      base = base.filter((r) => norm(`${r.name ?? ''} ${r.message} ${r.last_url ?? ''} ${r.top_frame ?? ''}`).includes(n))
    }
    return [...base].sort((a, b) =>
      sort === 'freq' ? b.count - a.count || +new Date(b.last_seen) - +new Date(a.last_seen)
        : +new Date(b.last_seen) - +new Date(a.last_seen))
  }, [items, tab, kind, q, sort])

  // กระโดดมาจากมุมมอง logs: สลับไปแท็บของกลุ่มนั้นแล้วเลือกให้
  useEffect(() => {
    if (!focusId) return
    const it = items.find((r) => r.id === focusId)
    if (it) { setTabState(errorTabOf(it.status)); setSelId(it.id) }
    onFocused?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId])

  const sel = useMemo(() => items.find((r) => r.id === selId) ?? null, [items, selId])

  const counts = useMemo(() => ({
    open: items.filter((r) => errorTabOf(r.status) === 'open').length,
    resolved: items.filter((r) => r.status === 'resolved').length,
    ignored: items.filter((r) => r.status === 'ignored').length,
  }), [items])

  const stats = useMemo(() => ({
    open: counts.open,
    fresh: items.filter((r) => r.status === 'new').length,
    reopened: items.filter((r) => r.reopened_at && errorTabOf(r.status) === 'open').length,
    today: items.reduce((a, r) => a + (r.spark[r.spark.length - 1] ?? 0), 0),
  }), [items, counts.open])

  const scrollTop = () => {
    document.getElementById('errors-detail-panel')?.scrollTo({ top: 0 })
    window.scrollTo({ top: 0 })
  }
  const select = (id: string | null) => { setSelId(id); if (id) scrollTop() }
  const switchTab = (v: ErrorTab) => { setTabState(v); setSelId(null); set({ es: v === 'open' ? null : v }) }

  const patch = (it: ErrorItem) => setItems((p) => [it, ...p.filter((r) => r.id !== it.id)])

  const apply = (it: ErrorItem) => {
    const i = rows.findIndex((r) => r.id === it.id)
    patch(it)
    // หลุดจากแท็บปัจจุบัน -> เลือกเรื่องถัดไปให้ ทำงานต่อเนื่องได้
    if (i >= 0 && errorTabOf(it.status) !== tab) {
      const next = rows[i + 1] ?? rows[i - 1] ?? null
      select(next && next.id !== it.id ? next.id : null)
    }
  }
  const remove = (id: string) => {
    const i = rows.findIndex((r) => r.id === id)
    setItems((p) => p.filter((r) => r.id !== id))
    const next = rows[i + 1] ?? rows[i - 1] ?? null
    select(next && next.id !== id ? next.id : null)
  }

  // J/K เลื่อนรายการ · / โฟกัสช่องค้นหา
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return
      if (e.key === '/') {
        const el = document.querySelector<HTMLInputElement>('#errors-list input')
        if (el) { e.preventDefault(); el.focus() }
        return
      }
      const k = e.key.toLowerCase()
      if ((k !== 'j' && k !== 'k') || rows.length === 0) return
      e.preventDefault()
      const i = rows.findIndex((r) => r.id === selId)
      const to = k === 'j' ? Math.min(rows.length - 1, i + 1) : Math.max(0, i < 0 ? 0 : i - 1)
      const id = rows[to].id
      setSelId(id)
      document.getElementById(`${uid}-row-${id}`)?.scrollIntoView({ block: 'nearest' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [rows, selId, uid])

  const stat = (label: string, n: number, hot = false) => (
    <li key={label} className="flex min-h-[2.75rem] flex-col-reverse items-start px-3 py-2" aria-label={`${label}: ${n}`}>
      <span className="text-xs text-text/70">{label}</span>
      <span className={`font-serif text-xl font-bold tabular-nums leading-none ${n === 0 ? 'font-normal text-text/50' : hot ? 'text-danger-text' : ''}`}>{n.toLocaleString(locale === 'th' ? 'th-TH' : 'en-US')}</span>
    </li>
  )

  const tabItems: { v: ErrorTab; label: React.ReactNode }[] = [
    { v: 'open', label: <>{t.tabOpen}{counts.open > 0 && <Count n={counts.open} active={tab === 'open'} />}</> },
    { v: 'resolved', label: <>{t.tabResolved}</> },
    { v: 'ignored', label: <>{t.tabIgnored}</> },
  ]
  const filtered = !!q || kind !== 'all'

  return (
    <div className="space-y-5">
      <ul className="grid grid-cols-2 gap-1 border-y border-text/10 py-1 sm:grid-cols-4" aria-label={t.title}>
        {stat(t.statOpen, stats.open)}
        {stat(t.statNew, stats.fresh, true)}
        {stat(t.statReopened, stats.reopened, true)}
        {stat(t.statToday, stats.today)}
      </ul>

      <div className="grid gap-5 lg:grid-cols-[24rem_minmax(0,1fr)]">
        <div id="errors-list" className={`min-w-0 space-y-3 ${sel ? 'hidden lg:block' : ''}`}>
          <Segmented id={uid} label={t.tabs} value={tab} onChange={switchTab} items={tabItems} />

          <SearchBox initial={q} placeholder={t.search} clearLabel={t.clearSearch} className="w-full" />

          <div role="group" aria-label={t.filterKind} className="flex flex-wrap gap-1.5">
            <button type="button" aria-pressed={kind === 'all'} onClick={() => { setSelId(null); set({ ek: null }) }} className="ad-chip">{t.all}</button>
            {ERROR_KINDS.map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} title={t.kindHelp[k]} onClick={() => { setSelId(null); set({ ek: k }) }} className="ad-chip">{t.kinds[k]}</button>
            ))}
          </div>
          <div role="group" aria-label={t.sortLabel} className="flex flex-wrap gap-1.5">
            {(['recent', 'freq'] as const).map((s) => (
              <button key={s} type="button" aria-pressed={sort === s} onClick={() => set({ eo: s === 'recent' ? null : s })} className="ad-chip">
                {s === 'recent' ? t.sortRecent : t.sortFreq}
              </button>
            ))}
          </div>

          <p className="text-xs text-text/60" aria-live="polite">{t.shown(rows.length)}</p>

          <div role="tabpanel" id={`${uid}-panel`} aria-labelledby={`${uid}-tab-${tab}`}>
            {rows.length === 0 ? (
              tab === 'open' && counts.open === 0 && !filtered
                ? <Empty icon="ok" sub={t.emptyOpenSub}>{t.emptyOpen}</Empty>
                : <Empty>{filtered ? t.emptyFilter : t.emptyOther}</Empty>
            ) : (
              <ul aria-label={t.listLabel} className="-m-1 max-h-[68vh] space-y-2 overflow-y-auto p-1">
                {rows.map((r) => {
                  const active = selId === r.id
                  const open = errorTabOf(r.status) === 'open'
                  const live = open && isLive(r)
                  const total = r.spark.reduce((a, b) => a + b, 0)
                  return (
                    <li key={r.id}>
                      <button id={`${uid}-row-${r.id}`} type="button" onClick={() => select(r.id)} aria-current={active}
                        className="ad-row min-h-[2.75rem] overflow-hidden p-3 pl-4">
                        {r.status === 'new' && <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-danger" />}
                        <span className={`line-clamp-2 break-words font-mono text-[13px] leading-snug ${r.status === 'new' ? 'font-semibold' : 'font-medium'}`}>
                          {r.name && <span className="text-text/60">{r.name}: </span>}{r.message}
                        </span>
                        <span className="mt-0.5 block truncate font-mono text-xs text-text/70">{r.last_url ?? r.top_frame ?? '–'}</span>
                        <span className="mt-2 flex items-end justify-between gap-2">
                          <span className="flex min-w-0 flex-wrap items-center gap-1">
                            <Badge tone={KIND_TONE[r.kind]}>{t.kinds[r.kind]}</Badge>
                            {r.status !== 'new' && <Badge tone={r.status === 'ack' ? 'info' : r.status === 'resolved' ? 'ok' : 'mute'}>{t.status[r.status]}</Badge>}
                            {r.reopened_at && open && <Badge tone="bad">{t.reopened}</Badge>}
                            <Badge tone="mute"><span className="tabular-nums">{t.times(r.count)}</span></Badge>
                            {live && (
                              <span title={t.live} className="inline-flex items-center">
                                <span aria-hidden className="h-2 w-2 rounded-full bg-danger motion-safe:animate-pulse" />
                                <span className="sr-only">{t.live}</span>
                              </span>
                            )}
                          </span>
                          <span className="flex shrink-0 flex-col items-end gap-1">
                            <Spark data={r.spark} label={t.sparkLabel(total)} open={open} />
                            <span className="text-xs text-text/60"><Ago iso={r.last_seen} l={locale} /></span>
                          </span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>

        <div id="errors-detail-panel" data-lenis-prevent
          className={`min-w-0 rounded-2xl bg-surface shadow-sm ring-1 ring-text/15 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto ${sel ? '' : 'hidden lg:block'}`}>
          {sel
            ? <ErrorDetail key={sel.id} item={sel} locale={locale} onChange={apply} onRemove={remove} onBack={() => select(null)} />
            : <div className="px-6 py-20"><Empty icon="inbox" sub={`${t.pickSub} · ${t.shortcutHint}`}>{t.pick}</Empty></div>}
        </div>
      </div>
      <p className="flex items-center gap-1.5 text-xs text-text/60"><Ei n="pulse" size={12} />{t.privacy}</p>
    </div>
  )
}
