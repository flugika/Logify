'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  useDeferredValue, useEffect, useId, useMemo, useRef, useState, useTransition,
  type CSSProperties, type FormEvent,
} from 'react'
import { Modal } from '@/components/ui/Modal'
import { Tooltip } from '@/components/ui/Tooltip'
import { guardedNavigate, useUnsavedChangesGuard } from '@/components/ui/UnsavedChangesGuard'
import { createImageUploader, ImageUploadError } from '@/lib/images/upload'
import { getT } from '@/lib/i18n/t'
import { getBooksDict } from '@/lib/i18n/books/books'
import type { Locale } from '@/lib/i18n'
import {
  createBook, deleteBook, requestBookDomain, updateBook,
  type BookErrorCode, type BookInput, type BookResult,
} from '../lib/actions'
import { checkLink, MAX_BOOK_LINKS, parsePrice, type Shop } from '../lib/shops'
import { useCoverPalette } from '../lib/coverPalette'
import { BookCard } from './BookCard'
import { BookStage } from './BookStage'
import { Book, BuyLink } from '../types'

type LinkRow = { key: string; url: string; label: string; price: string }
let seq = 0
const newRow = (p: Partial<LinkRow> = {}): LinkRow => ({ key: `r${++seq}`, url: '', label: '', price: '', ...p })

type Req = 'sending' | 'sent' | 'fail'

const preload = (u: string) =>
  new Promise<void>((res) => { const i = new Image(); i.onload = i.onerror = () => res(); i.src = u })

/** วงแหวนนับตัวอักษร: แทนตัวเลข 0/1000 เฉยๆ */
function CountRing({ value, max }: { value: number; max: number }) {
  const r = Math.min(value / max, 1)
  const warn = value / max >= 0.95
  return (
    <span className="inline-flex items-center gap-2 tabular-nums">
      <svg viewBox="0 0 20 20" width={18} height={18} aria-hidden="true" className="-rotate-90">
        <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeOpacity=".18" strokeWidth="2.5" />
        <circle
          cx="10" cy="10" r="8" fill="none" strokeWidth="2.5" pathLength={1}
          strokeLinecap={r > 0 ? 'round' : 'butt'} strokeDasharray={`${r} 1`}
          style={{ stroke: warn ? 'rgb(var(--danger-text))' : 'rgb(var(--m))' }}
        />
      </svg>
      <span className={warn ? 'c-danger' : ''}>{value}/{max}</span>
    </span>
  )
}

export function BookForm({ locale, book, shops }: { locale: Locale; book?: Book; shops: Shop[] }) {
  const t = getBooksDict(locale)
  const gt = getT(locale)
  const router = useRouter()
  const uid = useId()

  const initial = {
    title: book?.title ?? '',
    blurb: book?.blurb ?? '',
    price: book?.price_thb != null ? String(book.price_thb) : '',
    coverUrl: book?.cover_path ?? '',
    links: (book?.buy_links ?? []).map((l) => ({ url: l.url, label: l.label, price: l.price != null ? String(l.price) : '' })),
  }
  const baseline = useRef(JSON.stringify(initial))
  const [savedTick, setSavedTick] = useState(0)

  const [title, setTitle] = useState(initial.title)
  const [blurb, setBlurb] = useState(initial.blurb)
  const [price, setPrice] = useState(initial.price)
  const [coverUrl, setCoverUrl] = useState(initial.coverUrl)
  const [rows, setRows] = useState<LinkRow[]>(() => initial.links.map((l) => newRow(l)))
  const [coverBusy, setCoverBusy] = useState(false)
  const [coverErr, setCoverErr] = useState<string | null>(null)
  const [localCover, setLocalCover] = useState<string | null>(null) // รูปที่เพิ่งเลือก โชว์ทันทีระหว่างอัปโหลด
  const [landKey, setLandKey] = useState(0)
  const [err, setErr] = useState<string | null>(null)
  const [reqs, setReqs] = useState<Record<string, Req>>({})
  const [confirmDel, setConfirmDel] = useState(false)
  const [fresh, setFresh] = useState<string | null>(null)
  const [justSaved, setJustSaved] = useState(false)
  const [pending, start] = useTransition()
  const fileRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const previewRef = useRef<HTMLDivElement>(null)

  const payload = (): BookInput => ({
    title, blurb, price, coverUrl,
    links: rows.map(({ url, label, price: p }) => ({ url, label, price: p })),
  })
  
  const current = useMemo(() => JSON.stringify({
    title, blurb, price, coverUrl,
    links: rows.map(({ url, label, price: p }) => ({ url, label, price: p })),
  }), [title, blurb, price, coverUrl, rows])

  const dirty = useMemo(() => {
    void savedTick // baseline is a ref; bumping this after save forces dirty to recompute
    return current !== baseline.current
  }, [current, savedTick])

  const message = (r: Exclude<BookResult, { ok: true }>): string => {
    const m: Record<BookErrorCode, string> = {
      login: t.errLogin, title: t.errTitle, blurb: t.errBlurb, price: t.errPrice, cover: t.errCover,
      links: t.errLinks, link_url: t.errLinkUrl, domain: t.errDomain(r.detail),
      limit: t.errLimit(Number(r.detail) || 30), not_found: t.errNotFound, save: t.errSave,
    }
    return m[r.error]
  }

  const save = async (): Promise<BookResult> => {
    setErr(null)
    const r = await (book ? updateBook(book.id, payload()) : createBook(payload()))
    if (!r.ok) { setErr(message(r)); return r }
    baseline.current = current
    setSavedTick((n) => n + 1)
    return r
  }

  const guardModal = useUnsavedChangesGuard({
    dirty,
    canSave: !coverBusy && !pending,
    onSave: async () => (await save()).ok,
    t: gt,
  })

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (pending || coverBusy) return
    start(async () => {
      const r = await save()
      if (r.ok) {
        setJustSaved(true)
        router.push(`/${locale}/b/${r.id}`)
      }
    })
  }

  // ---- ปก ----
  const uploadCover = useMemo(() => createImageUploader({ bucket: 'book-covers', maxEdge: 1200 }), [])
  const onPick = async (f?: File | null) => {
    if (!f || coverBusy) return
    setCoverErr(null)
    setCoverBusy(true)
    const local = URL.createObjectURL(f)
    setLocalCover(local)
    setLandKey((k) => k + 1)
    try {
      const url = await uploadCover(f)
      await preload(url) // กันภาพกะพริบตอนสลับจาก blob เป็น URL จริง
      setCoverUrl(url)
    }
    catch (e) { setCoverErr(e instanceof ImageUploadError ? t.imgErrors[e.code] : t.imgErrors.upload) }
    finally {
      setCoverBusy(false)
      setLocalCover(null)
      URL.revokeObjectURL(local)
      if (fileRef.current) fileRef.current.value = ''
    }
  }
  const shownCover = localCover ?? (coverUrl || null)

  // ---- สีจากปก → ย้อมทั้งหน้า ----
  const palette = useCoverPalette(shownCover)
  const moodStyle = palette
    ? ({ '--mood-rgb': palette.a, '--mood-rgb-2': palette.b } as CSSProperties)
    : undefined
  useEffect(() => {
    if (!palette) return
    const root = document.documentElement
    root.style.setProperty('--ambient-color', `rgb(${palette.a})`)
    root.style.setProperty('--ambient-color-2', `rgb(${palette.b})`)
    return () => {
      root.style.removeProperty('--ambient-color')
      root.style.removeProperty('--ambient-color-2')
    }
  }, [palette])

  // ---- ลิงก์ซื้อ ----
  const patch = (key: string, p: Partial<LinkRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)))
  const addRow = (p?: Partial<LinkRow>) => {
    if (rows.length >= MAX_BOOK_LINKS) return
    const row = newRow(p)
    setRows((rs) => [...rs, row])
    setFresh(row.key)
  }
  useEffect(() => {
    if (fresh) document.getElementById(`${uid}-url-${fresh}`)?.focus()
  }, [fresh, uid])

  const ask = async (url: string, host: string) => {
    setReqs((s) => ({ ...s, [host]: 'sending' }))
    const r = await requestBookDomain(url)
    setReqs((s) => ({ ...s, [host]: r.ok ? 'sent' : 'fail' }))
  }

  const remove = () =>
    start(async () => {
      if (!book) return
      const r = await deleteBook(book.id)
      if (r.ok) {
        baseline.current = current
        setSavedTick((n) => n + 1)
        router.push(`/${locale}/books`)
      } else { setConfirmDel(false); setErr(t.errSave) }
    })

  // ---- Ctrl/⌘ + S ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 's') return
      e.preventDefault()
      if (document.querySelector('[aria-modal="true"]')) return
      formRef.current?.requestSubmit()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // ---- Esc = กลับหน้ารายการ (ตามที่ tooltip บอก) ----
  // ข้ามตอนพิมพ์ในช่องกรอก / มี modal เปิดอยู่ / กำลังใช้ IME; ถ้ามีข้อมูลค้าง guardedNavigate จะเปิด modal ถามเอง
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return
      const el = e.target
      if (el instanceof HTMLElement && el.matches('input, textarea, select, [contenteditable="true"]')) return
      if (document.querySelector('[aria-modal="true"]')) return
      guardedNavigate(() => router.push(`/${locale}/books`))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [router, locale])

  useEffect(() => { if (dirty) setJustSaved(false) }, [dirty])

  // ---- ตัวอย่างท้ายบทความ: ใช้ BookCard จริง อ่านค่าจาก state เดียวกัน ----
  useEffect(() => { previewRef.current?.setAttribute('inert', '') }, [])
  const previewBook = useMemo<Book>(() => {
    const links: BuyLink[] = rows.flatMap((r) => {
      const k = checkLink(r.url, shops)
      if (k.kind !== 'ok' && k.kind !== 'unsupported') return []
      const label = (r.label.trim() || (k.kind === 'ok' ? k.shop.label : k.host)).slice(0, 30)
      const p = parsePrice(r.price)
      return [{ label, url: k.url, price: p == null || Number.isNaN(p) ? null : p }]
    })
    const p = parsePrice(price)
    return {
      id: 'preview',
      owner_id: '',
      title: title.trim() || t.untitled,
      author_username: '',
      author_name: '',
      author_avatar: null,
      cover_path: shownCover,
      blurb: blurb.trim() || null,
      price_thb: p == null || Number.isNaN(p) ? null : p,
      buy_links: links,
    }
  }, [rows, shops, price, title, blurb, shownCover, t.untitled])
  const preview = useDeferredValue(previewBook)

  const status = dirty ? t.statusUnsaved : book ? t.statusSaved : t.statusNew
  const busy = pending || coverBusy
  const empty = rows.length === 0
  const shown = shops.slice(0, 12)

  return (
    <>
      <form ref={formRef} onSubmit={onSubmit} noValidate className="bleed bk-root pb-32" style={moodStyle}>
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <h1 className="font-serif text-3xl font-bold sm:text-4xl">{book ? t.editBook : t.newBook}</h1>

          <div className="mt-8 grid gap-10 md:grid-cols-[13rem_minmax(0,1fr)] md:gap-x-10 xl:grid-cols-[13rem_minmax(0,1fr)_28rem] xl:gap-x-8">
            {/* ปก */}
            <div className="space-y-3 md:sticky md:top-24 md:self-start">
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => onPick(e.target.files?.[0])} />
              <BookStage
                className="mx-auto w-44 md:w-full"
                title={title || t.untitled}
                src={shownCover}
                busy={coverBusy}
                chipLabel={shownCover ? t.coverChangeChip : t.coverAddChip}
                dropLabel={t.dropCover}
                busyLabel={t.uploading}
                ariaLabel={shownCover ? t.coverChange : t.coverAdd}
                landKey={landKey}
                onChoose={() => fileRef.current?.click()}
                onFile={onPick}
              />
              <div className="flex flex-wrap justify-center gap-2 pt-3">
                <button type="button" disabled={coverBusy} onClick={() => fileRef.current?.click()} className="btn btn-ghost btn-sm touch-manipulation">
                  {coverBusy ? t.uploading : coverUrl ? t.coverChange : t.coverAdd}
                </button>
                {coverUrl && !coverBusy && (
                  <button type="button" onClick={() => setCoverUrl('')} className="btn btn-ghost btn-sm touch-manipulation">{t.coverRemove}</button>
                )}
              </div>
              <p className="text-center text-xs text-text/70">{t.coverHint}</p>
              {coverErr && <p role="alert" className="text-center text-sm text-[rgb(var(--danger-text))]">{coverErr}</p>}
            </div>

            {/* ฟอร์ม: อยู่บนหน้ากระดาษเดียวกับ editor */}
            <div className="paper">
              <div className="bk-paper-in space-y-9">
                <div>
                  <label htmlFor={`${uid}-title`} className="mb-1 block text-sm font-medium text-text/80">{t.titleLabel}</label>
                  <input id={`${uid}-title`} name="title" value={title} maxLength={150} autoComplete="off" placeholder={t.titlePh}
                    onChange={(e) => setTitle(e.target.value)} className="bk-title" />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={`${uid}-blurb`} className="block text-sm font-medium text-text/80">{t.blurbLabel}</label>
                  <textarea id={`${uid}-blurb`} name="blurb" value={blurb} rows={5} maxLength={1000} autoComplete="off" placeholder={t.blurbPh}
                    onChange={(e) => setBlurb(e.target.value)} className="bk-field resize-y leading-relaxed" />
                  <div className="flex items-center justify-between gap-4 text-xs text-text/70">
                    <span className="min-w-0">{t.blurbHint}</span>
                    <CountRing value={blurb.length} max={1000} />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={`${uid}-price`} className="block text-sm font-medium text-text/80">{t.priceLabel}</label>
                  <div className="bk-affix max-w-[11rem]">
                    <span aria-hidden="true">฿</span>
                    <input id={`${uid}-price`} name="price" value={price} inputMode="decimal" autoComplete="off" placeholder="249"
                      onChange={(e) => setPrice(e.target.value)} className="bk-bare tabular-nums" />
                  </div>
                  <p className="text-xs text-text/70">{t.priceHint}</p>
                </div>

                <section role="group" aria-labelledby={`${uid}-links`} className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <h2 id={`${uid}-links`} className="text-sm font-medium text-text/80">{t.linksLabel}</h2>
                    <span className="inline-flex items-center gap-2 text-xs text-text/70">
                      <span aria-hidden="true" className="flex gap-1">
                        {Array.from({ length: MAX_BOOK_LINKS }, (_, i) => <i key={i} className="bk-pip" data-on={i < rows.length ? '' : undefined} />)}
                      </span>
                      <span className="tabular-nums">{t.linkCount(rows.length, MAX_BOOK_LINKS)}</span>
                    </span>
                  </div>
                  <p className="text-xs text-text/70">{t.linksHint(MAX_BOOK_LINKS)}</p>

                  {rows.map((r, i) => {
                    const k = checkLink(r.url, shops)
                    const host = k.kind === 'unsupported' ? k.host : ''
                    const state = k.kind === 'ok' ? 'ok' : k.kind === 'bad' || k.kind === 'unsupported' ? 'bad' : undefined
                    const detail = k.kind !== 'empty' || !!r.label || !!r.price
                    return (
                      <div key={r.key} data-state={state} className={`bk-row ${r.key === fresh ? 'bk-row-in' : ''}`}>
                        <div className="flex items-start gap-2">
                          <input
                            id={`${uid}-url-${r.key}`}
                            type="url" inputMode="url" autoComplete="off" spellCheck={false} placeholder="https://…"
                            aria-label={t.linkUrl(i + 1)} aria-invalid={k.kind === 'bad' || k.kind === 'unsupported'}
                            value={r.url} className="bk-field min-w-0 flex-1"
                            onChange={(e) => patch(r.key, { url: e.target.value })}
                            onBlur={() => { if (k.kind === 'ok') patch(r.key, { url: k.url, label: r.label || k.shop.label }) }}
                          />
                          <button type="button" aria-label={t.removeLink(i + 1)} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                            className="grid h-11 w-11 shrink-0 touch-manipulation place-items-center rounded-full text-text/70 transition-colors hover:bg-text/10 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transition-none">
                            <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
                          </button>
                        </div>

                        <div aria-live="polite">
                          {k.kind === 'ok' && (
                            <p key={k.shop.domain} className="bk-ok">
                              <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path className="draw-check" pathLength={1} d="M5 12.5 10 17.5 19 7" />
                              </svg>
                              {t.linkOk(k.shop.label)}
                            </p>
                          )}
                          {k.kind === 'empty' && r.label.trim() && (
                            <p className="text-sm text-text/70">
                              {t.linkPlaceholder(r.label)}
                            </p>
                          )}
                          {k.kind === 'bad' && <p className="text-sm text-[rgb(var(--danger-text))]">{t.badUrl}</p>}
                          {k.kind === 'unsupported' && (
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                              <span className="text-[rgb(var(--danger-text))]">{t.unsupportedShop(host)}</span>
                              {reqs[host] === 'sent' ? <span className="c-success">{t.requestSent}</span>
                                : reqs[host] === 'fail' ? <span className="text-[rgb(var(--danger-text))]">{t.requestFail}</span>
                                  : (
                                    <button type="button" disabled={reqs[host] === 'sending'} onClick={() => ask(k.url, host)}
                                      className="min-h-10 font-semibold underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                                      {reqs[host] === 'sending' ? t.requestSending : t.requestShop}
                                    </button>
                                  )}
                            </div>
                          )}
                        </div>

                        {detail && (
                          <div className="flex gap-2">
                            <input aria-label={t.linkShop(i + 1)} autoComplete="off" maxLength={30} value={r.label} placeholder={t.shopNamePh}
                              onChange={(e) => patch(r.key, { label: e.target.value })} className="bk-field bk-field-sm min-w-0 flex-1" />
                            <input aria-label={t.linkPrice(i + 1)} inputMode="decimal" autoComplete="off" placeholder={t.pricePh} value={r.price}
                              onChange={(e) => patch(r.key, { price: e.target.value })} className="bk-field bk-field-sm bk-w-price shrink-0 tabular-nums" />
                          </div>
                        )}
                      </div>
                    )
                  })}

                  {rows.length < MAX_BOOK_LINKS && (
                    <div className="bk-add" data-empty={empty ? '' : undefined}>
                      {empty && (
                        <div className="space-y-1.5">
                          <svg viewBox="0 0 24 24" width={28} height={28} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mx-auto text-text/60">
                            <path d="M4 9.5 5.5 4h13L20 9.5M4 9.5a2.75 2.75 0 0 0 5.5 0 2.75 2.75 0 0 0 5 0 2.75 2.75 0 0 0 5.5 0M5.5 12.5V20h13v-7.5M10 20v-4.5h4V20" />
                          </svg>
                          <p className="font-serif text-base font-bold">{t.linksEmptyTitle}</p>
                          <p className="mx-auto max-w-xs text-pretty text-sm leading-relaxed text-text/75">{t.linksEmptyBody}</p>
                        </div>
                      )}
                      <button type="button" onClick={() => addRow()} className="btn btn-ghost btn-sm touch-manipulation">+ {t.addLink}</button>
                      {shown.length > 0 && (
                        <div className="space-y-2">
                          <p id={`${uid}-shops`} className="text-xs text-text/70">{t.supportedShops}</p>
                          <ul aria-labelledby={`${uid}-shops`} className="flex flex-wrap justify-center gap-2">
                            {shown.map((s) => (
                              <li key={s.domain}>
                                <button type="button" aria-label={t.quickAdd(s.label)} onClick={() => addRow({ label: s.label })} className="bk-chip touch-manipulation">
                                  <span aria-hidden="true">+</span> {s.label}
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              </div>
            </div>

            {/* ตัวอย่างท้ายบทความ */}
            <aside aria-label={t.previewTitle} className="md:col-start-2 xl:col-start-3 xl:row-start-1 xl:sticky xl:top-24 xl:self-start">
              <p className="mb-3 text-sm font-medium text-text/80">{t.previewTitle}</p>
              <div ref={previewRef} className="bk-preview space-y-3">
                <h2 className="font-serif text-lg font-bold">{t.articleBooksTitle}</h2>
                <BookCard book={preview} locale={locale} />
              </div>
              <p className="mt-3 text-xs leading-relaxed text-text/70">{t.previewNote}</p>
            </aside>
          </div>
        </div>

        {/* แถบคำสั่งล่างจอ (หน้าตาเดียวกับฟอร์มเขียนบทความ) */}
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto max-w-3xl space-y-2">
            {err && (
              <p role="alert" className="pointer-events-auto rounded-2xl bg-[rgb(var(--danger)/.08)] px-4 py-3 text-sm text-[rgb(var(--danger-text))] ring-1 ring-[rgb(var(--danger)/.35)]">{err}</p>
            )}
            {/*
              ระยะขอบเท่ากันทุกด้าน: p-1.5 (6px) และปุ่มทุกตัวสูง h-9 (36px)
              → ปุ่มกลมซ้าย, ปุ่มบันทึกขวา, ขอบบน/ล่าง ห่างจากกรอบเท่ากัน 6px
              (รัศมีกรอบ 24px − 6px = 18px = รัศมีปุ่มพอดี จึงโค้งขนานกัน)
            */}
            <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-surface/90 p-1.5 shadow-[0_-10px_30px_-14px_rgb(var(--text)/.45)] ring-1 ring-text/10 backdrop-blur">
              <Tooltip content={`${t.back} (Esc)`} side="top" className="shrink-0">
                <Link
                  href={`/${locale}/books`}
                  aria-label={t.back}
                  className="grid h-9 w-9 shrink-0 touch-manipulation place-items-center rounded-full text-text/75 transition-colors hover:bg-text/10 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transition-none"
                >
                  <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
                </Link>
              </Tooltip>
              <span aria-live="polite" className="flex min-w-0 flex-1 items-center gap-2 text-xs text-text/70">
                <span className="bk-dot shrink-0" data-s={dirty ? 'dirty' : book ? 'saved' : 'new'} aria-hidden="true" />
                <span className="truncate">{status}</span>
                <span className="hidden shrink-0 tabular-nums sm:inline">{t.linkCount(rows.length, MAX_BOOK_LINKS)}</span>
              </span>
              {book && (
                <button type="button" disabled={busy} onClick={() => setConfirmDel(true)} className="btn btn-danger btn-sm h-9 shrink-0">{t.deleteBook}</button>
              )}
              <button type="submit" disabled={busy} className="btn btn-primary btn-sm h-9 shrink-0 px-5">
                {justSaved && !pending ? (
                  <>
                    <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path className="draw-check" pathLength={1} d="M5 12.5 10 17.5 19 7" />
                    </svg>
                    {t.statusSaved}
                  </>
                ) : pending ? t.saving : t.save}
              </button>
            </div>
          </div>
        </div>
      </form>

      <Modal
        isOpen={confirmDel}
        onClose={() => setConfirmDel(false)}
        title={t.deleteBook}
        description={t.confirmDelete}
        cancelText={t.keepEditing}
        secondaryText={pending ? '…' : t.deleteBook}
        secondaryTone="danger"
        onSecondary={remove}
        isLoading={pending}
      />
      {guardModal}
    </>
  )
}