'use client'
import Link from 'next/link'
import { useEffect, useState, useTransition } from 'react'
import { Modal } from '@/components/ui/Modal'
import { StoryRenderer } from '@/features/articles/components/StoryRenderer'
import type { Locale } from '@/lib/i18n'
import type { T } from '@/lib/i18n/t'
import { deleteArticle, fetchArticleContent, resolveReports, restoreArticle } from '../lib/admin'
import type { Kind, R, RItem, RStatus } from '../types'
import { Ago, Badge, FLAG_AT, Ic, isTyping, takenDown } from './parts'

const card = 'rounded-xl bg-text/[0.04] p-4 ring-1 ring-text/10'
const h = 'text-xs font-semibold uppercase tracking-wide text-text/60'
const ARM_MS = 3000 // กด D ครั้งแรก = เตรียมยืนยัน ต้องกดซ้ำภายในเวลานี้ (กันกดพลาดแล้วปิดรีพอร์ตไปเลย)

export function ReportDetail({ r, tab, locale, tx, canDelete, onBack, onDone }: {
  r: RItem; tab: RStatus; locale: Locale; tx: T; canDelete: boolean
  onBack: () => void; onDone: (kind: Kind, note: string) => void
}) {
  const t = tx.reportsAdmin
  const [busy, go] = useTransition()
  const [err, setErr] = useState('')
  const [note, setNote] = useState('')
  const [hiding, setHiding] = useState(false)
  const [armed, setArmed] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const [content, setContent] = useState<{ state: 'idle' | 'loading' | 'ok' | 'error'; doc?: unknown }>({ state: 'idle' })
  const [showContent, setShowContent] = useState(false)

  const gone = takenDown(r)
  // เกณฑ์ติดธงต้องตรงกับ SQL: ผู้รีพอร์ตบัญชีใหม่ (< 3 วัน) ไม่นับ
  const newN = r.new_reporters ?? 0
  const trusted = r.reporters - newN
  const flagged = trusted >= FLAG_AT || r.review_reasons.includes('reported')
  const pct = Math.min(100, Math.round((trusted / FLAG_AT) * 100))
  const maxTopic = Math.max(1, ...r.topics.map((x) => x.n))
  const topicName = (x: RItem['topics'][number]) => (locale === 'th' ? x.name_th : x.name_en)
  const otherFlags = r.review_reasons.filter((x) => x !== 'reported')
  const canAct = tab === 'pending' && !gone

  const run = (kind: Kind, fn: () => Promise<R>, n = note) => {
    setErr('')
    go(async () => {
      const res = await fn()
      if (res.ok) { setConfirmDel(false); onDone(kind, n.trim()) } else setErr(t.errors[res.error] ?? t.errors.failed)
    })
  }
  const dismiss = () => { setArmed(false); run('dismiss', () => resolveReports({ articleId: r.article_id, action: 'dismiss', note })) }
  const hide = () => run('hide', () => resolveReports({ articleId: r.article_id, action: 'hide', note }))
  const restore = () => run('restore', () => restoreArticle({ articleId: r.article_id, note }))
  const del = () => run('delete', () => deleteArticle({ articleId: r.article_id, note }))

  const loadContent = async () => {
    setShowContent(true)
    if (content.state === 'ok' || content.state === 'loading') return
    setContent({ state: 'loading' })
    const res = await fetchArticleContent(r.article_id)
    if (res.ok) setContent({ state: 'ok', doc: res.content })
    else { setContent({ state: 'error' }); setErr(t.errors[res.error] ?? t.errors.failed) }
  }

  // เตรียมยืนยันหมดเวลาเอง
  useEffect(() => {
    if (!armed) return
    const id = window.setTimeout(() => setArmed(false), ARM_MS)
    return () => window.clearTimeout(id)
  }, [armed])

  // ทางลัด: D = ไม่ผิด (กดสองครั้งเพื่อยืนยัน) · H = เริ่มซ่อน · Esc = ยกเลิก
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape') {
        if (armed) setArmed(false)
        else if (hiding) setHiding(false)
        return
      }
      if (isTyping(e.target) || confirmDel || busy || !canAct) return
      if (e.key === 'd' || e.key === 'D') {
        e.preventDefault()
        if (armed) dismiss()
        else setArmed(true)
      }
      if (e.key === 'h' || e.key === 'H') { e.preventDefault(); setArmed(false); setHiding(true) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hiding, armed, confirmDel, busy, canAct, note])

  return (
    <article className="flex min-h-0 flex-col">
      <div className="space-y-5 p-4 sm:p-6">
        <button type="button" onClick={onBack} className="btn btn-ghost btn-sm border-transparent lg:hidden">
          <Ic n="back" size={14} />{t.back}
        </button>

        {/* หัวเรื่อง */}
        <header className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {gone === 'deleted' && <Badge tone="bad"><Ic n="trash" size={11} />{t.deleted}</Badge>}
            {gone === 'hidden' && <Badge tone="mute"><Ic n="eyeOff" size={11} />{t.hidden}</Badge>}
            {flagged && tab === 'pending' && <Badge tone="warn"><Ic n="flag" size={11} />{t.flagged}</Badge>}
            {tab === 'done' && r.outcome && (
              <Badge tone={r.outcome === 'dismissed' ? 'ok' : 'info'}>
                {r.outcome === 'dismissed' ? t.outcomeDismissed : t.outcomeResolved}
              </Badge>
            )}
          </div>
          <h2 className="font-serif text-xl font-bold leading-snug sm:text-2xl">{r.title || t.noTitle}</h2>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text/70">
            <span>
              {t.by}{' '}
              {r.author
                ? <Link href={`/${locale}/u/${r.author.username}`} className="font-medium text-text underline-offset-2 hover:underline">{r.author.pen_name}</Link>
                : t.noAuthor}
            </span>
            {r.status === 'published' && !r.deleted_at && (
              <Link href={`/${locale}/a/${r.slug}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline">
                {t.open}<Ic n="link" size={12} />
              </Link>
            )}
          </p>
        </header>

        {/* สัญญาณจากผู้อ่าน */}
        <section className={card} aria-labelledby="sig-h">
          <div className="flex items-end justify-between gap-3">
            <h3 id="sig-h" className={h}>{t.signal}</h3>
            <span className="font-serif text-2xl font-bold tabular-nums leading-none">{r.reporters}</span>
          </div>
          {newN > 0 && <p className="mt-1 text-right text-xs text-text/70">{t.newReporters(newN)}</p>}
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-text/10" role="progressbar" aria-valuemin={0} aria-valuemax={FLAG_AT} aria-valuenow={Math.min(trusted, FLAG_AT)}>
            <div className={`h-full rounded-full transition-[width] motion-reduce:transition-none ${flagged ? 'bg-c-accent' : 'bg-primary'}`} style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 text-xs text-text/70">
            {flagged ? t.signalFlagged : t.signalProgress(Math.max(0, FLAG_AT - trusted))}
          </p>
          {r.topics.length > 0 && (
            <ul className="mt-4 space-y-2" aria-label={t.topics}>
              {r.topics.map((x) => (
                <li key={x.id} className="text-sm">
                  <div className="flex justify-between gap-2"><span>{topicName(x)}</span><span className="tabular-nums text-text/70">{x.n}</span></div>
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-text/10"><div className="h-full rounded-full bg-primary/70" style={{ width: `${(x.n / maxTopic) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text/60">
            <span>{t.firstReport}: <Ago iso={r.first_at} l={locale} /></span>
            <span>{t.lastReport}: <Ago iso={r.last_at} l={locale} /></span>
          </p>
        </section>

        {/* ข้อความของผู้รีพอร์ต (นิรนาม) */}
        <section aria-labelledby="rs-h" className="space-y-2">
          <h3 id="rs-h" className={h}>{t.reasons}</h3>
          {r.reasons.filter((x) => x.reason).length === 0
            ? <p className="text-sm text-text/60">{t.noReasons}</p>
            : (
              <ul className="space-y-2">
                {r.reasons.filter((x) => x.reason).map((x, i) => (
                  <li key={i} className="rounded-lg bg-text/[0.04] px-3 py-2 text-sm ring-1 ring-text/10">
                    <p className="whitespace-pre-wrap break-words">{x.reason}</p>
                    <p className="mt-1 text-xs text-text/60"><Ago iso={x.at} l={locale} /></p>
                  </li>
                ))}
              </ul>
            )}
          <p className="text-xs text-text/60">{t.reporterNote}</p>
        </section>

        {/* ระบบตรวจพบ + ประวัติผู้เขียน */}
        {(otherFlags.length > 0 || r.author) && (
          <div className="grid gap-3 sm:grid-cols-2">
            {otherFlags.length > 0 && (
              <section className={card}>
                <h3 className={h}>{t.flagsTitle}</h3>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {otherFlags.map((f) => <li key={f}><Badge tone="warn">{t.flags[f] ?? f}</Badge></li>)}
                </ul>
              </section>
            )}
            {r.author && (
              <section className={card}>
                <h3 className={h}>{t.authorTitle}</h3>
                <dl className="mt-2 flex gap-6 text-sm">
                  <div><dd className="font-serif text-xl font-bold tabular-nums">{r.author.published_count}</dd><dt className="text-xs text-text/70">{t.authorPublished}</dt></div>
                  <div><dd className={`font-serif text-xl font-bold tabular-nums ${r.author.hidden_count > 0 ? 'text-c-accent' : ''}`}>{r.author.hidden_count}</dd><dt className="text-xs text-text/70">{t.authorHidden}</dt></div>
                </dl>
              </section>
            )}
          </div>
        )}

        {/* เนื้อหา: โหลดเมื่อกดดูเท่านั้น */}
        <section aria-labelledby="ct-h" className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 id="ct-h" className={h}>{t.contentTitle}</h3>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => (showContent ? setShowContent(false) : loadContent())}>
              <Ic n={showContent ? 'eyeOff' : 'eye'} size={13} />{showContent ? t.hideContent : t.showContent}
            </button>
          </div>
          {showContent && (
            <div data-lenis-prevent className="max-h-[28rem] overflow-y-auto rounded-xl bg-bg p-4 ring-1 ring-text/10">
              {content.state === 'loading' && <p className="text-sm text-text/70" role="status">{t.loadingContent}</p>}
              {content.state === 'ok' && (content.doc ? <StoryRenderer doc={content.doc} /> : <p className="text-sm text-text/70">{t.emptyContent}</p>)}
            </div>
          )}
        </section>

        {/* ผลการตัดสิน (แท็บตรวจแล้ว) */}
        {tab === 'done' && (
          <section className={card}>
            <h3 className={h}>{t.decision}</h3>
            <p className="mt-2 text-sm">
              {r.outcome === 'dismissed' ? t.outcomeDismissed : t.outcomeResolved}
              {r.handled_by && <> · {t.decidedBy} {r.handled_by}</>}
              {r.handled_at && <> · <Ago iso={r.handled_at} l={locale} /></>}
            </p>
            <p className="mt-2 text-sm text-text/70"><span className="font-medium text-text">{t.note}:</span> {r.resolution || t.noNote}</p>
          </section>
        )}

        {err && <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger-text">{err}</p>}
      </div>

      {/* แถบคำสั่งติดล่าง */}
      <div className="sticky bottom-0 space-y-3 rounded-b-2xl border-t border-text/10 bg-surface/95 p-4 backdrop-blur sm:px-6">
        <p role="status" className="sr-only">{armed ? t.dismissArm : ''}</p>
        {hiding && canAct && (
          <div className="space-y-2">
            <p className="text-xs text-text/70">{t.hideHint}</p>
            <div className="flex flex-wrap gap-1.5">
              {t.hideReasons.map((x) => (
                <button key={x} type="button" onClick={() => setNote(x)} aria-pressed={note === x}
                  className={`rounded-full px-2.5 py-1 text-xs ring-1 transition ${note === x ? 'bg-primary/10 ring-primary/60' : 'ring-text/20 hover:bg-text/[0.06]'}`}>{x}</button>
              ))}
            </div>
            <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} placeholder={t.hideNotePh} maxLength={200}
              aria-label={t.note} className="w-full rounded-lg bg-bg px-3 py-2 text-sm ring-1 ring-text/20 focus:outline-none focus:ring-2 focus:ring-primary/60" />
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {canAct && !hiding && (
            <>
              <button type="button" onClick={dismiss} disabled={busy} className="btn btn-primary flex-1">
                <Ic n="ok" />{armed ? t.dismissArm : t.dismiss}<kbd className="ml-1 hidden text-[10px] opacity-60 sm:inline">D</kbd>
              </button>
              <button type="button" onClick={() => { setArmed(false); setHiding(true) }} disabled={busy} className="btn btn-danger flex-1">
                <Ic n="eyeOff" />{t.hide}<kbd className="ml-1 hidden text-[10px] opacity-60 sm:inline">H</kbd>
              </button>
            </>
          )}
          {canAct && hiding && (
            <>
              <button type="button" onClick={hide} disabled={busy} className="btn btn-danger-solid flex-1">{t.hideConfirm}</button>
              <button type="button" onClick={() => setHiding(false)} disabled={busy} className="btn btn-ghost">{t.cancel}</button>
            </>
          )}
          {!canAct && gone === 'hidden' && (
            <button type="button" onClick={restore} disabled={busy} className="btn btn-primary flex-1"><Ic n="restore" />{t.restore}</button>
          )}
          {canDelete && !r.deleted_at && !hiding && (
            <button type="button" onClick={() => { setNote(''); setConfirmDel(true) }} disabled={busy} className="btn btn-ghost text-danger-text">
              <Ic n="trash" />{t.del}
            </button>
          )}
        </div>
      </div>

      <Modal isOpen={confirmDel} onClose={() => setConfirmDel(false)} title={t.delTitle} description={t.delDesc} tone="danger"
        confirmText={t.delConfirm} cancelText={t.cancel} onConfirm={del} closeOnConfirm={false} isLoading={busy} size="sm">
        <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} placeholder={t.delNotePh} maxLength={200}
          aria-label={t.note} className="w-full rounded-lg bg-bg px-3 py-2 text-sm ring-1 ring-text/20 focus:outline-none focus:ring-2 focus:ring-primary/60" />
      </Modal>
    </article>
  )
}