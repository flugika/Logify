'use client'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Locale } from '@/lib/i18n'
import { getMonitorDict } from '@/lib/i18n/monitor/monitor'
import { getErrorsAdminDict } from '@/lib/i18n/errors/admin'
import { ERROR_KINDS, type ErrorKind } from '@/features/errors/types'
import { fetchErrorTail } from '../lib/actions'
import { clock } from '../lib/format'
import type { TailLine } from '../types'
import { KindTag, LiveDot, TermWindow } from './term'

const MAX = 500
const norm = (s: string) => s.toLocaleLowerCase().normalize('NFKC')
type St = 'loading' | 'ok' | 'not_ready' | 'forbidden' | 'error'

/** `tail -f` ของ error: poll ทุก 5 วินาที (หยุดเองตอนแท็บถูกซ่อน) · บรรทัดใหม่ไหลเข้าล่างสุด · เลื่อนขึ้นอ่านแล้วจะไม่ถูกดึงกลับ */
export function LogStream({ locale, onOpen }: { locale: Locale; onOpen: (groupId: string) => void }) {
  const t = getMonitorDict(locale).log
  const te = getErrorsAdminDict(locale)
  const [lines, setLines] = useState<TailLine[]>([])
  const [fresh, setFresh] = useState<Set<number>>(new Set())
  const [st, setSt] = useState<St>('loading')
  const [live, setLive] = useState(true)
  const [q, setQ] = useState('')
  const [kinds, setKinds] = useState<ErrorKind[]>([])
  const [unseen, setUnseen] = useState(0)
  const last = useRef(0)
  const box = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const first = useRef(true)

  const poll = useCallback(async () => {
    const r = await fetchErrorTail(last.current)
    if (!r.ok) { setSt(r.error === 'not_ready' ? 'not_ready' : r.error === 'forbidden' ? 'forbidden' : 'error'); return }
    setSt('ok')
    const news = r.lines.filter((l) => l.id > last.current)
    if (news.length === 0) return
    last.current = Math.max(last.current, ...news.map((l) => l.id))
    setLines((p) => [...p, ...news].slice(-MAX))
    if (!first.current) setFresh(new Set(news.map((l) => l.id)))
    first.current = false
    if (!stick.current) setUnseen((u) => u + news.length)
  }, [])

  useEffect(() => { void poll() }, [poll])
  useEffect(() => {
    if (!live) return
    const id = setInterval(() => { if (document.visibilityState === 'visible') void poll() }, 5000)
    return () => clearInterval(id)
  }, [live, poll])

  useLayoutEffect(() => {
    if (stick.current && box.current) box.current.scrollTop = box.current.scrollHeight
  }, [lines])

  const onScroll = () => {
    const el = box.current
    if (!el) return
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
    if (stick.current) setUnseen(0)
  }
  const toBottom = () => {
    stick.current = true
    setUnseen(0)
    if (box.current) box.current.scrollTop = box.current.scrollHeight
  }
  const toggleKind = (k: ErrorKind) => setKinds((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]))

  const shown = useMemo(() => {
    const n = norm(q.trim())
    return lines.filter((l) =>
      (kinds.length === 0 || kinds.includes(l.kind)) &&
      (!n || norm(`${l.kind} ${l.name ?? ''} ${l.message} ${l.url ?? ''} ${l.fp}`).includes(n)))
  }, [lines, q, kinds])

  const right = (
    <>
      <span className="font-mono text-xs text-text/60 tabular-nums">{t.lines(shown.length)}</span>
      <span className="inline-flex items-center gap-1.5 font-mono text-xs">
        <LiveDot on={live && st === 'ok'} />{live ? t.live : t.paused}
      </span>
      <button type="button" className="ad-chip font-mono" onClick={() => setLive((v) => !v)}>{live ? t.pause : t.resume}</button>
      <button type="button" className="ad-chip font-mono" onClick={() => { setLines([]); setFresh(new Set()) }}>{t.clear}</button>
    </>
  )

  return (
    <TermWindow title={t.title} right={right}>
      <label className="mon-prompt">
        <span aria-hidden>❯ {t.prompt}</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.placeholder} aria-label={t.placeholder} autoComplete="off" spellCheck={false} />
      </label>
      <div role="group" aria-label={t.filterKind} className="flex flex-wrap gap-1.5 border-b border-text/10 px-3.5 py-2">
        {ERROR_KINDS.map((k) => (
          <button key={k} type="button" aria-pressed={kinds.includes(k)} onClick={() => toggleKind(k)} className="ad-chip font-mono" title={te.kindHelp[k]}>
            --{k}
          </button>
        ))}
      </div>

      <div ref={box} onScroll={onScroll} data-lenis-prevent className="mon-body" role="log" aria-live="off" aria-label={t.title}>
        <p className="mon-comment px-3.5 pt-2.5"># {t.header}</p>
        {st === 'not_ready' && <p role="alert" className="px-3.5 py-3 text-[rgb(var(--c-accent))]">! {t.notReady}</p>}
        {st === 'forbidden' && <p role="alert" className="px-3.5 py-3 text-[rgb(var(--c-wine))]">! {t.forbidden}</p>}
        {st === 'error' && <p role="alert" className="px-3.5 py-3 text-[rgb(var(--c-accent))]">! {t.loadFail}</p>}
        {st === 'ok' && lines.length === 0 && (
          <p className="px-3.5 py-3 text-text/80">
            <span className="text-[rgb(var(--c-teal))]">✓</span> {t.allClear}
          </p>
        )}
        <ul className="m-0 list-none p-0">
          {shown.map((l) => (
            <li key={l.id}>
              <button type="button" className="mon-ln" data-new={l.status === 'new' || undefined} data-fresh={fresh.has(l.id) || undefined}
                onClick={() => onOpen(l.group_id)} title={t.open}>
                <time className="mon-ts" dateTime={l.at}>{clock(l.at)}</time>
                <KindTag kind={l.kind} />
                <span className="mon-url" title={l.url ?? undefined}>{l.url ?? '–'}</span>
                <span className="mon-msg">{l.name && <b>{l.name}: </b>}{l.message}</span>
                {l.count > 1 && <span className="mon-x">×{l.count.toLocaleString()}</span>}
                <span className="mon-fp">#{l.fp}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="px-3.5 py-2.5 text-text/70" aria-hidden={st !== 'ok'}>
          <span className="text-[rgb(var(--c-teal))]">❯</span> {t.waiting}<span className="caret caret-blink" />
        </p>
        {unseen > 0 && (
          <button type="button" onClick={toBottom} className="btn btn-primary btn-sm mon-pill">{t.newLines(unseen)}</button>
        )}
      </div>
    </TermWindow>
  )
}
