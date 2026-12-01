'use client'
import Link from 'next/link'
import { useEffect, useId, useMemo, useState } from 'react'
import { SearchBox } from '@/components/ui/search/SearchBox'
import type { Locale } from '@/lib/i18n'
import { getT } from '@/lib/i18n/t'
import type { Kind, RFilter, RItem, RStatus } from '../types'
import { ReportDetail } from './ReportDetail'
import { Ago, Badge, Count, Empty, FLAG_AT, Ic, Segmented, isTyping, takenDown, useUrlState } from './parts'

type Lists = Record<RStatus, RItem[]>

const isFlagged = (r: RItem) => r.reporters - (r.new_reporters ?? 0) >= FLAG_AT || r.review_reasons.includes('reported')
const norm = (s: string) => s.toLocaleLowerCase().normalize('NFKC')

export function ReportsAdmin({ locale, initial, canDelete, me }: {
  locale: Locale; initial: Lists; canDelete: boolean; me: string | null
}) {
  const tx = getT(locale)
  const t = tx.reportsAdmin
  const uid = useId()
  const { sp, set } = useUrlState()

  const [lists, setLists] = useState<Lists>(initial)
  const urlTab = sp.get('st')
  const [tab, setTabState] = useState<RStatus>(urlTab === 'done' ? 'done' : 'pending')
  const [selId, setSelId] = useState<string | null>(sp.get('sel'))
  const [notice, setNotice] = useState('')
  const q = (sp.get('q') ?? '').trim()
  const urlF = sp.get('f')
  const f: RFilter = urlF === 'flag' || urlF === 'hidden' || urlF === 'cleared' ? urlF : 'all'

  const filters: { v: RFilter; label: string }[] = tab === 'pending'
    ? [{ v: 'all', label: t.fAll }, { v: 'flag', label: t.fFlag }, { v: 'hidden', label: t.fHidden }]
    : [{ v: 'all', label: t.fAll }, { v: 'cleared', label: t.fCleared }, { v: 'hidden', label: t.fHidden }]
  const activeF: RFilter = filters.some((x) => x.v === f) ? f : 'all'

  const rows = useMemo(() => {
    let base = lists[tab]
    if (activeF === 'flag') base = base.filter(isFlagged)
    else if (activeF === 'hidden') base = base.filter((r) => takenDown(r) === 'hidden')
    else if (activeF === 'cleared') base = base.filter((r) => r.outcome === 'dismissed')
    if (q) {
      const n = norm(q)
      base = base.filter((r) => norm(`${r.title} ${r.author?.pen_name ?? ''} ${r.author?.username ?? ''}`).includes(n))
    }
    return base
  }, [lists, tab, activeF, q])

  const sel = rows.find((r) => r.article_id === selId) ?? null

  const stats = useMemo(() => ({
    pending: lists.pending.length,
    flagged: lists.pending.filter(isFlagged).length,
    reports: lists.pending.reduce((n, r) => n + r.reporters, 0),
    hidden: [...lists.pending, ...lists.done].filter((r) => takenDown(r) === 'hidden').length,
  }), [lists])

  const scrollTop = () => {
    document.getElementById('reports-detail-panel')?.scrollTo({ top: 0 })
    window.scrollTo({ top: 0 })
  }
  const select = (id: string | null) => { setSelId(id); set({ sel: id }); if (id) scrollTop() }
  const switchTab = (st: RStatus, filter: RFilter | null = null) => {
    setTabState(st); setSelId(null); setNotice('')
    set({ st: st === 'pending' ? null : st, sel: null, f: filter === 'all' ? null : filter })
  }
  const setFilter = (v: RFilter) => { setSelId(null); set({ f: v === 'all' ? null : v, sel: null }) }

  /** อัปเดต list แบบ optimistic หลังเซิร์ฟเวอร์ตอบ ok แล้ว (ไม่ต้อง refetch) */
  const apply = (id: string, kind: Kind, note: string) => {
    const now = new Date().toISOString()
    setLists((p) => {
      const cur = p.pending.find((r) => r.article_id === id) ?? p.done.find((r) => r.article_id === id)
      if (!cur) return p
      const inPending = p.pending.some((r) => r.article_id === id)
      const patch = (r: RItem): RItem => r.article_id !== id ? r : kind === 'restore' ? { ...r, status: 'published' } : r
      if (kind === 'restore') return { pending: p.pending.map(patch), done: p.done.map(patch) }
      if (!inPending && kind === 'delete') {
        return { ...p, done: p.done.map((r) => r.article_id === id ? { ...r, deleted_at: now } : r) }
      }
      // dismiss / hide / delete จากแท็บรอตรวจ → ย้ายไปตรวจแล้ว
      const moved: RItem = {
        ...cur,
        status: kind === 'hide' ? 'hidden' : cur.status,
        deleted_at: kind === 'delete' ? now : cur.deleted_at,
        needs_review: false,
        review_reasons: cur.review_reasons.filter((x) => x !== 'reported'),
        outcome: kind === 'dismiss' ? 'dismissed' : 'resolved',
        resolution: note || null, handled_by: me, handled_at: now,
      }
      return { pending: p.pending.filter((r) => r.article_id !== id), done: [moved, ...p.done] }
    })
    setNotice(kind === 'dismiss' ? t.dismissedToast : kind === 'hide' ? t.hiddenToast : kind === 'restore' ? t.restoredToast : t.deletedToast)

    // เลือกรายการถัดไปอัตโนมัติเมื่อรายการนี้หลุดจากแท็บปัจจุบัน
    if (kind !== 'restore' && tab === 'pending') {
      const i = rows.findIndex((r) => r.article_id === id)
      const next = rows[i + 1] ?? rows[i - 1] ?? null
      select(next ? next.article_id : null)
    }
  }

  useEffect(() => {
    if (!notice) return
    const id = window.setTimeout(() => setNotice(''), 4000)
    return () => window.clearTimeout(id)
  }, [notice])

  // J/K เลื่อนรายการ · / โฟกัสช่องค้นหา
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return
      if (e.key === '/') {
        const el = document.querySelector<HTMLInputElement>('#reports-list input')
        if (el) { e.preventDefault(); el.focus() }
        return
      }
      if (e.key !== 'j' && e.key !== 'k' && e.key !== 'J' && e.key !== 'K') return
      if (rows.length === 0) return
      e.preventDefault()
      const i = rows.findIndex((r) => r.article_id === selId)
      const to = e.key.toLowerCase() === 'j' ? Math.min(rows.length - 1, i + 1) : Math.max(0, i < 0 ? 0 : i - 1)
      const id = rows[to].article_id
      setSelId(id); set({ sel: id })
      document.getElementById(`${uid}-row-${id}`)?.scrollIntoView({ block: 'nearest' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [rows, selId, set, uid])

  const stat = (label: string, n: number, go: () => void) => (
    <li key={label}>
      <button type="button" onClick={() => { go(); window.scrollTo({ top: 0 }) }} aria-label={`${label}: ${n}`}
        className={`flex w-full flex-col-reverse items-start rounded-lg px-3 py-2 text-left transition hover:bg-text/[0.07] ${n === 0 ? 'text-text/50' : ''}`}>
        <span className="text-xs text-text/70">{label}</span>
        <span className={`font-serif text-xl font-bold tabular-nums leading-none ${n > 0 ? '' : 'font-normal'}`}>{n}</span>
      </button>
    </li>
  )

  return (
    <div className="bleed">
      <div className="mx-auto max-w-[1200px] space-y-5 px-5 pb-10 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-serif text-2xl font-bold">{t.title}</h1>
            <p className="mt-1 text-sm text-text/70">{t.subtitle}</p>
          </div>
          <Link href={`/${locale}/admin/music`} className="btn btn-ghost btn-sm">{t.musicAdmin}</Link>
        </div>

        <ul className="grid grid-cols-2 gap-1 border-y border-text/10 py-1 sm:grid-cols-4" aria-label={t.title}>
          {stat(t.statPending, stats.pending, () => switchTab('pending'))}
          {stat(t.statFlagged, stats.flagged, () => switchTab('pending', 'flag'))}
          {stat(t.statReports, stats.reports, () => switchTab('pending'))}
          {stat(t.statHidden, stats.hidden, () => switchTab('done', 'hidden'))}
        </ul>

        <div className="grid gap-5 lg:grid-cols-[24rem_minmax(0,1fr)]">
          <div id="reports-list" className={`min-w-0 space-y-3 ${sel ? 'hidden lg:block' : ''}`}>
            <Segmented id={uid} label={t.tabs} value={tab} onChange={(v) => switchTab(v)} items={[
              { v: 'pending', label: <>{t.pending}{stats.pending > 0 && <Count n={stats.pending} active={tab === 'pending'} />}</> },
              { v: 'done', label: <>{t.done}<Count n={lists.done.length} active={tab === 'done'} /></> },
            ]} />

            <SearchBox initial={q} placeholder={t.search} clearLabel={t.clearSearch} className="w-full" />

            <div role="group" aria-label={t.filter} className="flex flex-wrap gap-1.5">
              {filters.map((x) => (
                <button key={x.v} type="button" onClick={() => setFilter(x.v)} aria-pressed={activeF === x.v}
                  className={`rounded-full px-3 py-1 text-xs ring-1 transition ${activeF === x.v ? 'bg-primary/10 font-medium ring-primary/60' : 'ring-text/20 hover:bg-text/[0.06]'}`}>
                  {x.label}
                </button>
              ))}
            </div>

            {notice && <p role="status" className="rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary">{notice}</p>}

            <div role="tabpanel" id={`${uid}-panel`} aria-labelledby={`${uid}-tab-${tab}`}>
              {rows.length === 0 ? (
                tab === 'pending' && lists.pending.length === 0
                  ? <Empty icon="ok" sub={t.emptyPendingSub}>{t.emptyPending}</Empty>
                  : <Empty>{q || activeF !== 'all' ? t.emptyFilter : t.emptyOther}</Empty>
              ) : (
                <ul aria-label={t.listLabel} className="-m-1 max-h-[68vh] space-y-2 overflow-y-auto p-1">
                  {rows.map((r) => {
                    const active = selId === r.article_id
                    const gone = takenDown(r)
                    return (
                      <li key={r.article_id}>
                        <button id={`${uid}-row-${r.article_id}`} type="button" onClick={() => select(r.article_id)} aria-current={active}
                          className={`relative block w-full overflow-hidden rounded-xl p-3 pl-4 text-left ring-1 transition
                            ${active ? 'bg-text/[0.08] ring-primary/60' : 'ring-text/15 hover:bg-text/[0.05]'}`}>
                          {tab === 'pending' && isFlagged(r) && <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-c-accent" />}
                          <span className="block truncate text-sm font-medium">{r.title || t.noTitle}</span>
                          <span className="block truncate text-xs text-text/70">
                            {r.author?.pen_name ?? t.noAuthor} · <Ago iso={tab === 'done' && r.handled_at ? r.handled_at : r.last_at} l={locale} />
                          </span>
                          <span className="mt-1.5 flex flex-wrap gap-1">
                            <Badge tone="info"><Ic n="flag" size={11} />{t.reporters(r.reporters)}</Badge>
                            {(r.new_reporters ?? 0) > 0 && <Badge tone="mute">{t.newReporters(r.new_reporters)}</Badge>}
                            {tab === 'pending' && isFlagged(r) && <Badge tone="warn">{t.flagged}</Badge>}
                            {gone === 'hidden' && <Badge tone="mute">{t.hidden}</Badge>}
                            {gone === 'deleted' && <Badge tone="bad">{t.deleted}</Badge>}
                            {tab === 'done' && r.outcome && (
                              <Badge tone={r.outcome === 'dismissed' ? 'ok' : 'mute'}>
                                {r.outcome === 'dismissed' ? t.outcomeDismissed : t.outcomeResolved}
                              </Badge>
                            )}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </div>

          <div id="reports-detail-panel" data-lenis-prevent
            className={`min-w-0 rounded-2xl bg-surface shadow-sm ring-1 ring-text/15 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto ${sel ? '' : 'hidden lg:block'}`}>
            {sel
              ? <ReportDetail key={sel.article_id} r={sel} tab={tab} locale={locale} tx={tx} canDelete={canDelete}
                onBack={() => select(null)} onDone={(kind, note) => apply(sel.article_id, kind, note)} />
              : <div className="px-6 py-20"><Empty icon="doc" sub={`${t.pickSub} · ${t.shortcutHint}`}>{t.pick}</Empty></div>}
          </div>
        </div>
      </div>
    </div>
  )
}
