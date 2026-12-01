'use client'
import Link from 'next/link'
import { useEffect, useRef, useState, useTransition } from 'react'
import { Modal } from '@/components/ui/Modal'
import { Select } from '@/components/ui/Select'
import { Tooltip } from '@/components/ui/Tooltip'
import { Ago, Badge, Ic } from '@/features/reports/components/parts'
import type { Locale } from '@/lib/i18n'
import { getSupportAdminDict } from '@/lib/i18n/support/admin'
import {
  addSupportNote, assignSupport, deleteSupport, fetchSupportDetail, markSupportRead,
  restoreSupport, revealSupportEmail, setSupportPriority, setSupportStatus,
} from '../lib/admin-actions'
import type { SR, Staff, SupportDetailData, SupportEvent, SupportItem, SupportPriority, SupportStatus } from '../types'

const FLOW: SupportStatus[] = ['acknowledged', 'in_progress', 'resolved', 'wontfix', 'spam']
const PRIORITIES: SupportPriority[] = ['low', 'normal', 'high']
const DOT: Record<string, string> = {
  acknowledged: 'bg-primary', in_progress: 'bg-c-accent', resolved: 'bg-success', wontfix: 'bg-text/40', spam: 'bg-danger',
}
const READ_AFTER_MS = 2000 // เปิดค้างไว้นานเท่านี้ถึงนับว่า "อ่านแล้ว" (ไม่ใช่ทันทีที่เปิด)

const CHIP = 'ad-chip'

const area = 'block w-full resize-y rounded-md border border-text/50 bg-surface px-3 py-2.5 leading-7 placeholder:text-text/45'

export function SupportDetail({ item, locale, isAdmin, meId, staff, onChange, onSync, onBack }: {
  item: SupportItem
  locale: Locale
  isAdmin: boolean
  meId: string | null
  staff: Staff[]
  /** หลังทีมงานทำรายการ: รายการอาจย้ายแท็บ (แม่เลือกเรื่องถัดไปให้) */
  onChange: (it: SupportItem) => void
  /** อัปเดตแถวเฉยๆ ไม่ย้ายหน้า (เช่น ติ๊กอ่านแล้ว) */
  onSync: (it: SupportItem) => void
  onBack: () => void
}) {
  const t = getSupportAdminDict(locale)
  const [data, setData] = useState<SupportDetailData | null>(null)
  const [email, setEmail] = useState<string | null>(null)
  const [revealing, setRevealing] = useState(false)
  const [loadErr, setLoadErr] = useState('')
  const [err, setErr] = useState('')
  const [saved, setSaved] = useState(false)
  const [note, setNote] = useState('')
  const [delOpen, setDelOpen] = useState(false)
  const [delNote, setDelNote] = useState('')
  const [pending, start] = useTransition()
  const syncRef = useRef(onSync)
  syncRef.current = onSync
  const savedTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(savedTimer.current), [])

  const load = () => fetchSupportDetail(item.id).then((r) => {
    if (r.ok) setData(r.data)
    else setLoadErr(t.errors[r.error] ?? t.errors.failed)
  })

  // อ่านอย่างเดียว: โหลดรายละเอียด (ไม่มีผลต่อสถานะ)
  useEffect(() => {
    let dead = false
    fetchSupportDetail(item.id).then((r) => {
      if (dead) return
      if (r.ok) setData(r.data)
      else setLoadErr(t.errors[r.error] ?? t.errors.failed)
    })
    return () => { dead = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id])

  // ติ๊ก "อ่านแล้ว" เมื่อเปิดค้างจริง + แท็บมองเห็นอยู่ (cleanup ทำให้ Strict Mode/สลับเรื่องเร็วๆ ไม่ยิง)
  useEffect(() => {
    if (item.status !== 'new' || item.deleted_at) return
    const id = window.setTimeout(() => {
      if (document.visibilityState !== 'visible') return
      markSupportRead(item.id).then((r) => { if (r.ok) syncRef.current(r.item) })
    }, READ_AFTER_MS)
    return () => window.clearTimeout(id)
  }, [item.id, item.status, item.deleted_at])

  const flash = () => {
    setSaved(true)
    window.clearTimeout(savedTimer.current)
    savedTimer.current = window.setTimeout(() => setSaved(false), 2500)
  }

  const run = (fn: () => Promise<SR>, after?: () => void) => {
    setErr('')
    start(async () => {
      const r = await fn()
      if (!r.ok) { setErr(t.errors[r.error] ?? t.errors.failed); return }
      after?.()
      flash()
      onChange(r.item)
      void load()
    })
  }

  const reveal = async () => {
    setErr(''); setRevealing(true)
    const r = await revealSupportEmail(item.id)
    setRevealing(false)
    if (r.ok) { setEmail(r.email); void load() }
    else setErr(t.errors[r.error] ?? t.errors.failed)
  }

  const trashed = !!item.deleted_at
  const mine = !!meId && item.assignee_id === meId
  const mailto = email
    ? `mailto:${email}?subject=${encodeURIComponent(`Re: [${item.ref}] ${item.subject}`)}`
    : null

  const evText = (e: SupportEvent) => {
    const who = e.actor_name ?? t.system
    const st = (v: string | null) => t.status[v ?? ''] ?? v ?? ''
    const pr = (v: string | null) => t.priority[v ?? ''] ?? v ?? ''
    switch (e.action) {
      case 'created': return t.ev.created
      case 'read': return t.ev.read(who)
      case 'view': return t.ev.view(who)
      case 'status': return t.ev.status(who, st(e.from_status), st(e.to_status))
      case 'priority': return t.ev.priority(who, pr(e.from_status), pr(e.to_status))
      case 'assign': return e.note ? t.ev.assign(who, e.note) : t.ev.unassign(who)
      case 'note': return t.ev.note(who)
      case 'delete': return t.ev.delete(who)
      case 'restore': return t.ev.restore(who)
      default: return e.action
    }
  }

  return (
    <div className="space-y-6 p-5 sm:p-6">
      <header className="space-y-3">
        <button type="button" onClick={onBack} className="btn btn-ghost btn-sm lg:hidden">
          <Ic n="back" size={14} />{t.back}
        </button>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="mute"><span className="tabular-nums">{item.ref}</span></Badge>
          <Badge tone="info">{t.kinds[item.kind]}</Badge>
          {item.priority === 'high' && <Badge tone="warn">{t.priority.high}</Badge>}
          {trashed && <Badge tone="bad">{t.trash}</Badge>}
          <span role="status" aria-live="polite" className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-success">
            {saved && <><Ic n="ok" size={13} />{t.saved}</>}
          </span>
        </div>
        <h2 className="text-balance font-serif text-2xl font-bold leading-snug [overflow-wrap:anywhere]">{item.subject || t.noSubject}</h2>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text/75">
          <Ago iso={item.created_at} l={locale} />
          {data && <span>{data.locale.toUpperCase()}</span>}
          {data?.author
            ? <span>{t.fromUser}: <Link href={`/${locale}/u/${data.author.username}`} className="font-medium underline underline-offset-4">{data.author.pen_name}</Link></span>
            : data && <span>{t.guest}</span>}
        </p>
      </header>

      {loadErr && <p role="alert" className="text-sm text-danger-text">{loadErr}</p>}
      {err && <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger-text">{err}</p>}

      {/* ข้อความ: อ่านก่อน ตอบทีหลัง */}
      <section aria-labelledby="sp-body-h" className="space-y-2">
        <h3 id="sp-body-h" className="text-sm font-semibold text-text/75">{t.bodyTitle}</h3>
        {data ? (
          <div className="whitespace-pre-wrap rounded-2xl bg-text/[0.04] p-4 text-[0.9375rem] leading-7 [overflow-wrap:anywhere]">{data.body}</div>
        ) : (
          <div role="status" aria-label={t.loadingBody} className="space-y-2 rounded-2xl bg-text/[0.04] p-4">
            {['w-11/12', 'w-full', 'w-3/5'].map((w) => <div key={w} className={`h-3 animate-pulse rounded bg-text/10 motion-reduce:animate-none ${w}`} />)}
          </div>
        )}
      </section>

      {/* ตอบกลับ: อีเมลซ่อนไว้จนกว่าจะกด (บันทึกประวัติ) แล้วได้ปุ่มตอบที่ใส่เลขอ้างอิงในหัวเรื่องให้ */}
      {data && !trashed && (
        <section className="flex flex-wrap items-center gap-3 rounded-2xl bg-text/[0.04] p-4">
          {!data.has_email ? (
            <p className="text-sm text-text/70">{t.noEmail}</p>
          ) : email && mailto ? (
            <>
              <a href={mailto} className="btn btn-primary"><Ic n="link" size={15} />{t.replyByEmail}</a>
              <span className="min-w-0 text-sm [overflow-wrap:anywhere]">{email}</span>
            </>
          ) : (
            <>
              <button type="button" onClick={reveal} disabled={revealing} className="btn btn-ghost btn-sm">
                <Ic n="eye" size={14} />{revealing ? t.revealing : t.revealEmail}
              </button>
              <p className="min-w-0 flex-1 text-xs leading-relaxed text-text/65">{t.emailHidden}</p>
            </>
          )}
        </section>
      )}

      {data && (
        <details className="rounded-2xl ring-1 ring-text/15">
          <summary className="flex min-h-[2.75rem] cursor-pointer items-center px-4 text-sm font-medium">{t.contextTitle}</summary>
          <div className="px-4 pb-4">
            {Object.keys(data.context).length === 0
              ? <p className="text-sm text-text/70">{t.noContext}</p>
              : (
                <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[8rem_minmax(0,1fr)]">
                  {Object.entries(data.context).map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="text-text/70">{t.ctx[k] ?? k}</dt>
                      <dd className="[overflow-wrap:anywhere]">{v}</dd>
                    </div>
                  ))}
                </dl>
              )}
          </div>
        </details>
      )}

      {trashed ? (
        isAdmin && (
          <button type="button" disabled={pending} onClick={() => run(() => restoreSupport({ id: item.id }))} className="btn btn-ghost">
            <Ic n="restore" size={15} />{t.restore}
          </button>
        )
      ) : (
        <section aria-labelledby="sp-act-h" className="space-y-5 rounded-2xl p-4 ring-1 ring-text/15">
          <h3 id="sp-act-h" className="font-serif text-lg font-bold">{t.actionsTitle}</h3>

          <div className="space-y-2.5">
            <h4 id="sp-status-h" className="text-sm font-semibold text-text/75">{t.statusLabel}</h4>
            <div role="group" aria-labelledby="sp-status-h" className="flex flex-wrap gap-2">
              {FLOW.map((s) => (
                <Tooltip key={s} content={t.statusHelp[s]} portal>
                  <button type="button" aria-pressed={item.status === s} disabled={pending}
                    onClick={() => item.status !== s && run(() => setSupportStatus({ id: item.id, status: s }))}
                    className={CHIP}>
                    <span aria-hidden className={`h-2 w-2 rounded-full ${DOT[s]}`} />
                    {t.status[s]}
                  </button>
                </Tooltip>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <h4 id="sp-prio-h" className="text-sm font-semibold text-text/75">{t.priorityLabel}</h4>
            <div role="group" aria-labelledby="sp-prio-h" className="flex flex-wrap gap-2">
              {PRIORITIES.map((p) => (
                <button key={p} type="button" aria-pressed={item.priority === p} disabled={pending}
                  onClick={() => item.priority !== p && run(() => setSupportPriority({ id: item.id, priority: p }))}
                  className={CHIP}>
                  {t.priority[p]}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <h4 className="text-sm font-semibold text-text/75">{t.assigneeLabel}</h4>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="text-sm">{item.assignee_name ?? <span className="text-text/60">{t.noAssignee}</span>}</span>
              {!mine && (
                <button type="button" disabled={pending || !meId} onClick={() => run(() => assignSupport({ id: item.id, assignee: meId }))} className="btn btn-ghost btn-sm">
                  {t.takeIt}
                </button>
              )}
              {(mine || (isAdmin && item.assignee_id)) && (
                <button type="button" disabled={pending} onClick={() => run(() => assignSupport({ id: item.id, assignee: null }))} className="btn btn-ghost btn-sm">
                  {t.release}
                </button>
              )}
            </div>
            {isAdmin && (
              <Select
                className="max-w-xs"
                label={t.assignTo}
                value={item.assignee_id ?? ''}
                onChange={(v) => run(() => assignSupport({ id: item.id, assignee: v || null }))}
                options={[{ value: '', label: t.noAssignee }, ...staff.map((s) => ({ value: s.id, label: s.pen_name }))]}
              />
            )}
          </div>
        </section>
      )}

      {!trashed && (
        <section aria-labelledby="sp-note-h" className="space-y-2.5">
          <h3 id="sp-note-h" className="text-sm font-semibold text-text/75">{t.noteTitle}</h3>
          <textarea
            value={note} onChange={(e) => setNote(e.target.value.slice(0, 1000))} rows={3} maxLength={1000}
            aria-label={t.noteTitle} placeholder={t.notePh} autoComplete="off" className={area}
          />
          <button type="button" disabled={pending || !note.trim()} onClick={() => run(() => addSupportNote({ id: item.id, note }), () => setNote(''))} className="btn btn-ghost btn-sm">
            {t.addNote}
          </button>
        </section>
      )}

      {data && data.events.length > 0 && (
        <section aria-labelledby="sp-tl-h" className="space-y-3">
          <h3 id="sp-tl-h" className="text-sm font-semibold text-text/75">{t.timelineTitle}</h3>
          <ol className="space-y-3 border-l border-text/15 pl-4">
            {data.events.map((e) => (
              <li key={e.id} className="text-sm">
                <p className={e.action === 'view' ? 'text-text/60' : ''}>{evText(e)}</p>
                {e.note && e.action !== 'assign' && (
                  <p className="mt-1 whitespace-pre-wrap rounded-lg bg-text/[0.05] px-3 py-2 text-text/90 [overflow-wrap:anywhere]">{e.note}</p>
                )}
                <p className="mt-0.5 text-xs text-text/60"><Ago iso={e.at} l={locale} /></p>
              </li>
            ))}
          </ol>
        </section>
      )}

      {isAdmin && !trashed && (
        <div className="border-t border-text/10 pt-5">
          <button type="button" onClick={() => { setDelNote(''); setDelOpen(true) }} className="btn btn-danger btn-sm">
            <Ic n="trash" size={14} />{t.del}
          </button>
        </div>
      )}

      <Modal
        isOpen={delOpen}
        onClose={() => setDelOpen(false)}
        title={t.delTitle}
        description={t.delDesc}
        icon={<Ic n="trash" size={18} />}
        tone="danger"
        isLoading={pending}
        closeLabel={t.close}
        footer={
          <>
            <button type="button" onClick={() => setDelOpen(false)} disabled={pending} className="btn btn-ghost w-full sm:w-auto">{t.cancel}</button>
            <button
              type="button"
              disabled={pending || delNote.trim().length < 3}
              onClick={() => run(() => deleteSupport({ id: item.id, note: delNote }), () => setDelOpen(false))}
              className="btn btn-danger-solid w-full sm:w-auto"
            >{t.delConfirm}</button>
          </>
        }
      >
        <textarea
          value={delNote} onChange={(e) => setDelNote(e.target.value.slice(0, 500))} rows={3} maxLength={500}
          aria-label={t.delNotePh} placeholder={t.delNotePh} autoComplete="off" className={area}
        />
      </Modal>
    </div>
  )
}