'use client'
import Link from 'next/link'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Ago, Badge, Ic } from '@/features/reports/components/parts'
import type { Locale } from '@/lib/i18n'
import { getErrorsAdminDict } from '@/lib/i18n/errors/admin'
import { addErrorNote, deleteErrorGroup, fetchErrorDetail, setErrorStatus } from '../lib/admin-actions'
import { formatReport } from '../lib/report'
import { isLive, type ErrorDetailData, type ErrorErr, type ErrorItem, type ErrorStatus } from '../types'
import { CopyButton, Ei, Spark } from './parts'

type Msg = { tone: 'ok' | 'bad'; text: string }

const KIND_TONE = { server: 'bad', client: 'info', action: 'warn', api: 'warn' } as const
const STATUS_TONE = { new: 'warn', ack: 'info', resolved: 'ok', ignored: 'mute' } as const

export function ErrorDetail({ item, locale, onChange, onRemove, onBack }: {
  item: ErrorItem
  locale: Locale
  onChange: (it: ErrorItem) => void
  onRemove: (id: string) => void
  onBack: () => void
}) {
  const t = getErrorsAdminDict(locale)
  const uid = useId()
  const [data, setData] = useState<ErrorDetailData | null>(null)
  const [loadErr, setLoadErr] = useState<ErrorErr | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<Msg | null>(null)
  const [noteText, setNoteText] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [delNote, setDelNote] = useState('')
  const alive = useRef(true)

  const load = useCallback(async () => {
    const r = await fetchErrorDetail(item.id)
    if (!alive.current) return
    if (r.ok) { setData(r.data); setLoadErr(null) } else setLoadErr(r.error)
  }, [item.id])

  useEffect(() => {
    alive.current = true
    void load()
    return () => { alive.current = false }
  }, [load])

  const fail = (e: ErrorErr) => setMsg({ tone: 'bad', text: t.errors[e] ?? t.errors.failed })

  const setStatus = async (status: ErrorStatus) => {
    setBusy(true); setMsg(null)
    const r = await setErrorStatus({ id: item.id, status })
    setBusy(false)
    if (!r.ok) return fail(r.error)
    onChange(r.item); setMsg({ tone: 'ok', text: t.saved }); void load()
  }

  const addNote = async () => {
    if (!noteText.trim()) return fail('note_required')
    setBusy(true); setMsg(null)
    const r = await addErrorNote({ id: item.id, note: noteText })
    setBusy(false)
    if (!r.ok) return fail(r.error)
    setNoteText(''); onChange(r.item); setMsg({ tone: 'ok', text: t.saved }); void load()
  }

  const remove = async () => {
    setBusy(true); setMsg(null)
    const r = await deleteErrorGroup({ id: item.id, note: delNote })
    setBusy(false)
    if (!r.ok) return fail(r.error)
    onRemove(r.id)
  }

  const live = isLive(item)
  const total = item.spark.reduce((a, b) => a + b, 0)
  const open = item.status === 'new' || item.status === 'ack'
  const full = `${item.name ? `${item.name}: ` : ''}${item.message}${data?.stack ? `\n${data.stack}` : ''}`

  const btn = 'inline-flex min-h-[2.75rem] items-center justify-center gap-1.5 rounded-full px-4 text-sm font-medium transition active:scale-95 disabled:opacity-50'
  const primary = `${btn} bg-primary text-primary-fg`
  const ghost = `${btn} bg-text/10 text-text hover:bg-text/[0.16]`

  const actions: { s: ErrorStatus; label: string; primary?: boolean }[] =
    item.status === 'new' ? [{ s: 'ack', label: t.ack, primary: true }, { s: 'resolved', label: t.resolve }, { s: 'ignored', label: t.ignore }]
      : item.status === 'ack' ? [{ s: 'resolved', label: t.resolve, primary: true }, { s: 'ignored', label: t.ignore }]
        : [{ s: 'new', label: t.reopen, primary: true }]

  return (
    <article className="space-y-6 p-5 sm:p-6" aria-labelledby={`${uid}-h`}>
      <button type="button" onClick={onBack} className="inline-flex min-h-[2.75rem] items-center gap-1 text-sm text-text/70 hover:text-text lg:hidden">
        <Ic n="back" size={16} />{t.back}
      </button>

      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={KIND_TONE[item.kind]}><Ei n="bug" size={12} />{t.kinds[item.kind]}</Badge>
          <Badge tone={STATUS_TONE[item.status]}>{t.status[item.status]}</Badge>
          {item.reopened_at && open && <Badge tone="bad"><Ic n="warn" size={12} />{t.reopened}</Badge>}
          {live && open && (
            <Badge tone="warn">
              <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-danger motion-safe:animate-pulse" />{t.live}
            </Badge>
          )}
        </div>
        <h2 id={`${uid}-h`} className="break-words font-mono text-[15px] font-semibold leading-snug">
          {item.name && <span className="text-text/60">{item.name}: </span>}{item.message}
        </h2>
        <p className="text-xs text-text/60">{t.kindHelp[item.kind]} · {t.statusHelp[item.status]}</p>
      </header>

      <section aria-label={t.sparkTitle} className="flex flex-wrap items-end justify-between gap-4 border-y border-text/10 py-4">
        <div>
          <p className="font-serif text-4xl font-bold leading-none tabular-nums">{item.count.toLocaleString(locale === 'th' ? 'th-TH' : 'en-US')}</p>
          <p className="mt-1 text-sm text-text/70">{t.unit(item.count)}</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <Spark data={item.spark} label={t.sparkLabel(total)} open={open} width={196} height={44} />
          <span className="text-xs text-text/60">{t.sparkTitle}</span>
        </div>
        <dl className="grid w-full grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
          <div><dt className="text-xs text-text/60">{t.firstSeen}</dt><dd><Ago iso={item.first_seen} l={locale} /></dd></div>
          <div><dt className="text-xs text-text/60">{t.lastSeen}</dt><dd><Ago iso={item.last_seen} l={locale} /></dd></div>
          <div className="min-w-0"><dt className="text-xs text-text/60">{t.release}</dt><dd className="truncate font-mono text-xs">{item.last_release ?? '–'}</dd></div>
          <div className="min-w-0"><dt className="text-xs text-text/60">{t.page}</dt><dd className="truncate font-mono text-xs" title={item.last_url ?? undefined}>{item.last_url ?? '–'}</dd></div>
        </dl>
      </section>

      <section aria-label={t.actionsTitle} className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {actions.map((a) => (
            <button key={a.s} type="button" disabled={busy} onClick={() => setStatus(a.s)} className={a.primary ? primary : ghost}>
              {a.s === 'ignored' && <Ei n="ban" size={14} />}{a.label}
            </button>
          ))}
        </div>
        <p role="status" aria-live="polite" className={`min-h-[1.25rem] text-sm ${msg?.tone === 'bad' ? 'text-danger-text' : 'text-success'}`}>{msg?.text}</p>
      </section>

      {loadErr ? (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger-text">
          <span>{t.loadFail}</span>
          <button type="button" onClick={() => { setLoadErr(null); void load() }} className={ghost}>{t.retry}</button>
        </div>
      ) : !data ? (
        <p className="text-sm text-text/60" aria-live="polite">{t.loading}</p>
      ) : (
        <>
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">{t.stackTitle}</h3>
              <span className="inline-flex items-center gap-1" title={t.copyReportHelp}>
                <CopyButton text={formatReport(item, data.stack)} label={t.copyReport} doneLabel={t.copied} failLabel={t.copyFail} />
                <CopyButton text={full} label={t.copy} doneLabel={t.copied} failLabel={t.copyFail} />
              </span>
            </div>
            {data.stack ? (
              <pre tabIndex={0} data-lenis-prevent aria-label={t.stackTitle}
                className="max-h-72 overflow-auto whitespace-pre rounded-xl bg-text/[0.06] p-3 font-mono text-xs leading-relaxed">{data.stack}</pre>
            ) : <p className="text-sm text-text/60">{t.noStack}</p>}
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">{t.occTitle}</h3>
            {data.occurrences.length === 0 ? <p className="text-sm text-text/60">{t.noOcc}</p> : (
              <ul className="divide-y divide-text/10 rounded-xl ring-1 ring-text/10">
                {data.occurrences.map((o) => {
                  const ctx = Object.entries(o.ctx).filter(([, v]) => v)
                  return (
                    <li key={o.id} className="space-y-1 px-3 py-2.5 text-sm">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-xs text-text/70"><Ago iso={o.at} l={locale} /></span>
                        <span className="min-w-0 flex-1 truncate font-mono text-xs" title={o.url ?? undefined}>{o.url ?? '–'}</span>
                        {o.locale && <Badge tone="mute">{o.locale.toUpperCase()}</Badge>}
                        {o.release && <Badge tone="mute">{o.release}</Badge>}
                        {o.user
                          ? <Link href={`/${locale}/u/${encodeURIComponent(o.user.username)}`} title={t.openProfile} className="text-xs text-primary underline-offset-2 hover:underline">{o.user.pen_name}</Link>
                          : <span className="text-xs text-text/60">{t.visitor}</span>}
                      </div>
                      {ctx.length > 0 && (
                        <p className="break-words text-xs text-text/60">
                          {ctx.map(([k, v]) => `${t.ctx[k] ?? k}: ${v}`).join(' · ')}
                        </p>
                      )}
                      {o.ua && <p className="truncate text-xs text-text/50" title={o.ua}>{t.ua}: {o.ua}</p>}
                    </li>
                  )
                })}
              </ul>
            )}
            <p className="text-xs text-text/60">{t.occNote} · {t.privacy}</p>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">{t.noteTitle}</h3>
            <label htmlFor={`${uid}-note`} className="sr-only">{t.noteTitle}</label>
            <textarea id={`${uid}-note`} value={noteText} onChange={(e) => setNoteText(e.target.value)} maxLength={1000} rows={3}
              placeholder={t.notePh} autoComplete="off"
              className="w-full resize-y rounded-xl bg-surface px-3 py-2 text-sm ring-1 ring-text/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" />
            <button type="button" disabled={busy || !noteText.trim()} onClick={addNote} className={ghost}>{t.addNote}</button>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">{t.timelineTitle}</h3>
            {data.events.length === 0 ? <p className="text-sm text-text/60">–</p> : (
              <ol className="space-y-3 border-l border-text/15 pl-4">
                {data.events.map((e) => {
                  const who = e.actor_name ?? t.system
                  const line = e.action === 'status'
                    ? t.ev.status(who, t.status[e.from_status ?? ''] ?? e.from_status ?? '', t.status[e.to_status ?? ''] ?? e.to_status ?? '')
                    : e.action === 'note' ? t.ev.note(who) : t.ev.reopen
                  return (
                    <li key={e.id} className="relative text-sm">
                      <span aria-hidden className="absolute -left-[1.3rem] top-1.5 h-2 w-2 rounded-full bg-text/40" />
                      <p>{line}</p>
                      {e.note && <p className="mt-0.5 whitespace-pre-wrap break-words text-text/80">{e.note}</p>}
                      <p className="text-xs text-text/60"><Ago iso={e.at} l={locale} /></p>
                    </li>
                  )
                })}
              </ol>
            )}
          </section>
        </>
      )}

      <section className="border-t border-text/10 pt-4">
        {!confirming ? (
          <button type="button" onClick={() => setConfirming(true)}
            className="inline-flex min-h-[2.75rem] items-center gap-1.5 rounded-full px-3 text-sm text-danger-text transition hover:bg-danger/10">
            <Ic n="trash" size={14} />{t.del}
          </button>
        ) : (
          <div role="group" aria-label={t.delTitle} onKeyDown={(e) => { if (e.key === 'Escape') setConfirming(false) }}
            className="space-y-3 rounded-xl bg-danger/10 p-4">
            <p className="text-sm font-semibold">{t.delTitle}</p>
            <p className="text-sm text-text/80">{t.delDesc}</p>
            <label htmlFor={`${uid}-del`} className="sr-only">{t.delNotePh}</label>
            <input id={`${uid}-del`} value={delNote} onChange={(e) => setDelNote(e.target.value)} maxLength={500} autoFocus autoComplete="off"
              placeholder={t.delNotePh}
              className="w-full rounded-xl bg-surface px-3 py-2 text-sm ring-1 ring-text/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" />
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy || delNote.trim().length < 3} onClick={remove}
                className={`${btn} bg-danger text-white`}>{t.delConfirm}</button>
              <button type="button" onClick={() => { setConfirming(false); setDelNote('') }} className={ghost}>{t.cancel}</button>
            </div>
          </div>
        )}
      </section>
    </article>
  )
}
