'use client'
import Link from 'next/link'
import { useEffect, useId, useMemo, useState } from 'react'
import { SearchBox } from '@/components/ui/search/SearchBox'
import { MonitorConsole } from '@/features/monitor/components/MonitorConsole'
import { Ei } from '@/features/errors/components/parts'
import type { ErrorItem } from '@/features/errors/types'
import { Ago, Badge, Count, Empty, Ic, Segmented, isTyping, useUrlState } from '@/features/reports/components/parts'
import type { Locale } from '@/lib/i18n'
import { getErrorsAdminDict } from '@/lib/i18n/errors/admin'
import { getSupportAdminDict } from '@/lib/i18n/support/admin'
import { SUPPORT_KINDS, tabOf, type Staff, type SupportItem, type SupportKind, type SupportTab } from '../types'
import { SupportDetail } from './SupportDetail'

type Lists = { live: SupportItem[]; trash: SupportItem[] }
type Owner = 'all' | 'mine' | 'unassigned'
type View = 'messages' | 'errors'

const RANK = { high: 0, normal: 1, low: 2 } as const
const norm = (s: string) => s.toLocaleLowerCase().normalize('NFKC')
const inTab = (r: SupportItem, tab: SupportTab) =>
  tab === 'trash' ? !!r.deleted_at : !r.deleted_at && tabOf(r.status) === tab

export function SupportAdmin({ locale, initial, staff, isAdmin, meId, errors = null }: {
  locale: Locale
  initial: Lists
  staff: Staff[]
  isAdmin: boolean
  meId: string | null
  /** กลุ่ม error (admin เท่านั้น) · null = ไม่แสดงแท็บ Errors */
  errors?: ErrorItem[] | null
}) {
  const t = getSupportAdminDict(locale)
  const te = getErrorsAdminDict(locale)
  const uid = useId()
  const { sp, set } = useUrlState()

  const [lists, setLists] = useState<Lists>(initial)
  const [view, setViewState] = useState<View>(sp.get('v') === 'errors' && errors ? 'errors' : 'messages')
  const urlTab = sp.get('st')
  const [tab, setTabState] = useState<SupportTab>(
    urlTab === 'progress' || urlTab === 'done' || (urlTab === 'trash' && isAdmin) ? urlTab : 'inbox',
  )
  const [selId, setSelId] = useState<string | null>(null) // ไม่เปิดเรื่องเองจาก URL: เปิดเมื่อผู้ใช้คลิกเท่านั้น
  const q = (sp.get('q') ?? '').trim()
  const kind: SupportKind | 'all' = SUPPORT_KINDS.find((k) => k === sp.get('k')) ?? 'all'
  const uo = sp.get('o')
  const owner: Owner = uo === 'mine' || uo === 'unassigned' ? uo : 'all'

  const rows = useMemo(() => {
    let base = (tab === 'trash' ? lists.trash : lists.live).filter((r) => inTab(r, tab))
    if (kind !== 'all') base = base.filter((r) => r.kind === kind)
    if (owner === 'mine') base = base.filter((r) => !!meId && r.assignee_id === meId)
    else if (owner === 'unassigned') base = base.filter((r) => !r.assignee_id)
    if (q) {
      const n = norm(q)
      base = base.filter((r) => norm(`${r.ref} ${r.subject} ${r.preview}`).includes(n))
    }
    // ใหม่: เรื่องด่วนขึ้นก่อน แล้วใหม่สุดก่อน · แท็บอื่น: อัปเดตล่าสุดก่อน
    return [...base].sort((a, b) =>
      tab === 'inbox' && a.priority !== b.priority
        ? RANK[a.priority] - RANK[b.priority]
        : +new Date(tab === 'inbox' ? b.created_at : b.updated_at) - +new Date(tab === 'inbox' ? a.created_at : a.updated_at))
  }, [lists, tab, kind, owner, q, meId])

  const sel = useMemo(
    () => [...lists.live, ...lists.trash].find((r) => r.id === selId) ?? null,
    [lists, selId],
  )

  const counts = useMemo(() => ({
    inbox: lists.live.filter((r) => tabOf(r.status) === 'inbox').length,
    progress: lists.live.filter((r) => tabOf(r.status) === 'progress').length,
    done: lists.live.filter((r) => tabOf(r.status) === 'done').length,
    trash: lists.trash.length,
  }), [lists])

  const stats = useMemo(() => ({
    unread: lists.live.filter((r) => r.status === 'new').length,
    progress: counts.progress,
    mine: lists.live.filter((r) => !!meId && r.assignee_id === meId && tabOf(r.status) !== 'done').length,
    bugs: lists.live.filter((r) => r.kind === 'bug' && tabOf(r.status) !== 'done').length,
  }), [lists, counts.progress, meId])

  const newErrors = useMemo(() => (errors ?? []).filter((e) => e.status === 'new').length, [errors])

  const scrollTop = () => {
    document.getElementById('support-detail-panel')?.scrollTo({ top: 0 })
    window.scrollTo({ top: 0 })
  }
  const select = (id: string | null) => { setSelId(id); if (id) scrollTop() }
  const switchTab = (st: SupportTab, patch: Record<string, string | null> = {}) => {
    setTabState(st); setSelId(null)
    set({ st: st === 'inbox' ? null : st, ...patch })
  }
  /** สลับมุมมอง: ล้าง filter ของอีกมุมมองทิ้ง ไม่ให้คำค้น/ตัวกรองข้ามไปมา */
  const switchView = (v: View) => {
    setViewState(v); setSelId(null)
    set({ v: v === 'errors' ? 'errors' : null, st: null, k: null, o: null, q: null, es: null, ek: null, eo: null })
  }

  /** ใส่รายการที่เซิร์ฟเวอร์ตอบกลับลงลิสต์ (ไม่ต้อง refetch ทั้งคิว) */
  const patch = (it: SupportItem) => setLists((p) => {
    const live = p.live.filter((r) => r.id !== it.id)
    const trash = p.trash.filter((r) => r.id !== it.id)
    return it.deleted_at ? { live, trash: [it, ...trash] } : { live: [it, ...live], trash }
  })

  const apply = (it: SupportItem) => {
    const i = rows.findIndex((r) => r.id === it.id)
    patch(it)
    // รายการหลุดจากแท็บปัจจุบัน -> เลือกเรื่องถัดไปให้ ทำงานต่อเนื่องได้
    if (i >= 0 && !inTab(it, tab)) {
      const next = rows[i + 1] ?? rows[i - 1] ?? null
      select(next && next.id !== it.id ? next.id : null)
    }
  }

  // J/K เลื่อนรายการ · / โฟกัสช่องค้นหา (เฉพาะมุมมองข้อความ: มุมมอง Errors มีตัวจัดการของตัวเอง)
  useEffect(() => {
    if (view !== 'messages') return
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return
      if (e.key === '/') {
        const el = document.querySelector<HTMLInputElement>('#support-list input')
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
  }, [view, rows, selId, set, uid])

  const stat = (label: string, n: number, go: () => void) => (
    <li key={label}>
      <button type="button" onClick={() => { go(); window.scrollTo({ top: 0 }) }} aria-label={`${label}: ${n}`}
        className={`ad-stat flex min-h-[2.75rem] w-full flex-col-reverse items-start px-3 py-2 text-left ${n === 0 ? 'text-text/50' : ''}`}>
        <span className="text-xs text-text/70">{label}</span>
        <span className={`font-serif text-xl font-bold tabular-nums leading-none ${n > 0 ? '' : 'font-normal'}`}>{n}</span>
      </button>
    </li>
  )

  const tabItems: { v: SupportTab; label: React.ReactNode }[] = [
    { v: 'inbox', label: <>{t.inbox}{counts.inbox > 0 && <Count n={counts.inbox} active={tab === 'inbox'} />}</> },
    { v: 'progress', label: <>{t.progress}{counts.progress > 0 && <Count n={counts.progress} active={tab === 'progress'} />}</> },
    { v: 'done', label: <>{t.done}</> },
    ...(isAdmin ? [{
      v: 'trash' as SupportTab,
      label: <span className="inline-flex h-6 items-center justify-center gap-1"><Ic n="trash" size={14} /><span className="sr-only">{t.trash}</span>{counts.trash > 0 && <span className="tabular-nums">{counts.trash}</span>}</span>,
    }] : []),
  ]

  const viewItems: { v: View; label: React.ReactNode }[] = [
    { v: 'messages', label: <span className="inline-flex items-center gap-1.5">{te.viewMessages}{stats.unread > 0 && <Count n={stats.unread} active={view === 'messages'} />}</span> },
    { v: 'errors', label: <span className="inline-flex items-center gap-1.5"><Ei n="bug" size={14} />{te.viewErrors}{newErrors > 0 && <Count n={newErrors} active={view === 'errors'} />}</span> },
  ]

  return (
    <div className="bleed">
      <div className="mx-auto max-w-[1200px] space-y-5 px-5 pb-10 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-serif text-2xl font-bold">{view === 'errors' ? te.title : t.title}</h1>
            <p className="mt-1 max-w-2xl text-sm text-text/70">{view === 'errors' ? te.subtitle : t.subtitle}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href={`/${locale}/admin/reports`} className="btn btn-ghost btn-sm">{t.reportsAdmin}</Link>
            <Link href={`/${locale}/admin/music`} className="btn btn-ghost btn-sm">{t.musicAdmin}</Link>
          </div>
        </div>

        {errors && (
          <div className="max-w-sm">
            <Segmented id={`${uid}-view`} label={te.viewLabel} value={view} onChange={switchView} items={viewItems} />
          </div>
        )}

        {view === 'errors' && errors ? (
          <div role="tabpanel" id={`${uid}-view-panel`} aria-labelledby={`${uid}-view-tab-errors`}>
            <MonitorConsole locale={locale} initial={errors} />
          </div>
        ) : (
          <div role={errors ? 'tabpanel' : undefined} id={errors ? `${uid}-view-panel` : undefined}
            aria-labelledby={errors ? `${uid}-view-tab-messages` : undefined} className="space-y-5">
            <ul className="grid grid-cols-2 gap-1 border-y border-text/10 py-1 sm:grid-cols-4" aria-label={t.title}>
              {stat(t.statNew, stats.unread, () => switchTab('inbox', { k: null, o: null }))}
              {stat(t.statProgress, stats.progress, () => switchTab('progress', { k: null, o: null }))}
              {stat(t.statMine, stats.mine, () => switchTab('progress', { k: null, o: 'mine' }))}
              {stat(t.statBugs, stats.bugs, () => switchTab('inbox', { k: 'bug', o: null }))}
            </ul>

            <div className="grid gap-5 lg:grid-cols-[24rem_minmax(0,1fr)]">
              <div id="support-list" className={`min-w-0 space-y-3 ${sel ? 'hidden lg:block' : ''}`}>
                <Segmented id={uid} label={t.tabs} value={tab} onChange={(v) => switchTab(v)} items={tabItems} />

                <SearchBox initial={q} placeholder={t.search} clearLabel={t.clearSearch} className="w-full" />

                <div role="group" aria-label={t.filterKind} className="flex flex-wrap gap-1.5">
                  <button type="button" aria-pressed={kind === 'all'} onClick={() => { setSelId(null); set({ k: null }) }} className="ad-chip">{t.all}</button>
                  {SUPPORT_KINDS.map((k) => (
                    <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setSelId(null); set({ k }) }} className="ad-chip">{t.kinds[k]}</button>
                  ))}
                </div>
                <div role="group" aria-label={t.filterOwner} className="flex flex-wrap gap-1.5">
                  {(['all', 'mine', 'unassigned'] as const).map((o) => (
                    <button key={o} type="button" aria-pressed={owner === o} onClick={() => { setSelId(null); set({ o: o === 'all' ? null : o }) }} className="ad-chip">
                      {o === 'all' ? t.all : o === 'mine' ? t.mine : t.unassigned}
                    </button>
                  ))}
                </div>

                <p className="text-xs text-text/60" aria-live="polite">{t.shown(rows.length)}</p>

                <div role="tabpanel" id={`${uid}-panel`} aria-labelledby={`${uid}-tab-${tab}`}>
                  {rows.length === 0 ? (
                    tab === 'inbox' && counts.inbox === 0
                      ? <Empty icon="ok" sub={t.emptyInboxSub}>{t.emptyInbox}</Empty>
                      : <Empty>{q || kind !== 'all' || owner !== 'all' ? t.emptyFilter : t.emptyOther}</Empty>
                  ) : (
                    <ul aria-label={t.listLabel} className="-m-1 max-h-[68vh] space-y-2 overflow-y-auto p-1">
                      {rows.map((r) => {
                        const active = selId === r.id
                        const unread = r.status === 'new'
                        return (
                          <li key={r.id}>
                            <button id={`${uid}-row-${r.id}`} type="button" onClick={() => select(r.id)} aria-current={active}
                              className="ad-row min-h-[2.75rem] overflow-hidden p-3 pl-4">
                              {r.priority === 'high' && <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-c-accent" />}
                              <span className={`block truncate text-sm ${unread ? 'font-semibold' : 'font-medium'}`}>{r.subject || t.noSubject}</span>
                              <span className="block truncate text-xs text-text/70">{r.preview}</span>
                              <span className="mt-1.5 flex flex-wrap items-center gap-1">
                                {unread && <Badge tone="info">{t.status.new}</Badge>}
                                <Badge tone="mute">{t.kinds[r.kind]}</Badge>
                                {r.priority === 'high' && <Badge tone="warn">{t.priority.high}</Badge>}
                                {tab !== 'inbox' && tab !== 'trash' && <Badge tone={tab === 'done' ? 'ok' : 'info'}>{t.status[r.status]}</Badge>}
                                {r.assignee_name && <Badge tone="mute">{r.assignee_name}</Badge>}
                                <span className="ml-auto text-xs text-text/60"><Ago iso={r.created_at} l={locale} /></span>
                              </span>
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              </div>

              <div id="support-detail-panel" data-lenis-prevent
                className={`min-w-0 rounded-2xl bg-surface shadow-sm ring-1 ring-text/15 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto ${sel ? '' : 'hidden lg:block'}`}>
                {sel
                  ? <SupportDetail key={sel.id} item={sel} locale={locale} isAdmin={isAdmin} meId={meId} staff={staff}
                    onChange={apply} onSync={patch} onBack={() => select(null)} />
                  : <div className="px-6 py-20"><Empty icon="inbox" sub={`${t.pickSub} · ${t.shortcutHint}`}>{t.pick}</Empty></div>}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
