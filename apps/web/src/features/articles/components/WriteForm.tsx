'use client'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState, useTransition, type CSSProperties, type ReactNode } from 'react'
import { LangField, type LangValue } from './LangField'
import { docToPlainText } from '@/lib/plain-text'
import { SoundtrackPicker, type HookRange } from '@/features/music/components/SoundtrackPicker'
import type { BookOption, DraftFull, Taxonomy, TrackOption } from '@/lib/data'
import type { Locale } from '@/lib/i18n'
import { deleteDraft, saveArticle } from '@/features/articles/lib/actions'
import { SubmitProgress } from '@/components/ui/SubmitProgress'
import { Modal } from '@/components/ui/Modal'
import { Select } from '@/components/ui/Select'
import { Tooltip } from '@/components/ui/Tooltip'
import { BookPicker } from '@/features/books/components/BookPicker'
import { useUnsavedChangesGuard } from '@/components/ui/UnsavedChangesGuard'
import { getT } from '@/lib/i18n/t'
import { ArticleCoverField } from './ArticleCoverField'
import { createImageUploader, ImageUploadError } from '@/lib/images/upload'
import { NEXT_TOKEN, type ColorToken } from '@/lib/palette'
import { useToast } from '@/components/ui/Toast'

type Props = {
  locale: Locale
  categories: Taxonomy[]
  moods: Taxonomy[]
  books: BookOption[]
  tracks: TrackOption[]
  draft?: DraftFull // ฉบับร่างหรือบทความที่เผยแพร่แล้ว (ดู draft.status)
}

const Editor = dynamic(() => import('./Editor').then((m) => m.Editor), {
  ssr: false,
  loading: () => (
    <div className="space-y-3 py-2" aria-hidden="true">
      <div className="h-4 w-11/12 animate-pulse rounded bg-text/10" />
      <div className="h-4 w-full animate-pulse rounded bg-text/10" />
      <div className="h-4 w-4/5 animate-pulse rounded bg-text/10" />
      <div className="h-4 w-2/3 animate-pulse rounded bg-text/10" />
    </div>
  ),
})

/* CSS เฉพาะหน้านี้: การ์ดข้างลอยขึ้นทีละใบ + เครื่องหมายถูกเด้ง (ปิดเองเมื่อผู้ใช้ตั้ง reduced motion) */
const FORM_CSS = `
@keyframes wf-rise { from { opacity: 0; transform: translateY(14px); } }
@keyframes wf-tick { 0% { transform: scale(.4); opacity: 0; } 60% { transform: scale(1.18); } 100% { transform: scale(1); opacity: 1; } }
.wf-rise { animation: wf-rise .6s cubic-bezier(.2,.8,.2,1) backwards; animation-delay: calc(var(--i, 0) * 70ms); }
.wf-tick { animation: wf-tick .35s cubic-bezier(.2,.8,.2,1) both; }
.wf-scroll { scrollbar-width: thin; scrollbar-color: rgb(var(--text) / .25) transparent; }
@media (prefers-reduced-motion: reduce) { .wf-rise, .wf-tick { animation: none; } }
`

/* ---------- ไอคอนเล็กประจำการ์ด ---------- */
const sv = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const
const ICON = {
  cover: <svg {...sv} className="h-4 w-4"><rect x="3" y="3" width="18" height="18" rx="4" /><circle cx="9" cy="9" r="1.6" /><path d="m21 15-4.5-4.5L8 19" /></svg>,
  details: <svg {...sv} className="h-4 w-4"><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></svg>,
  mood: <svg {...sv} className="h-4 w-4"><path d="M9 18V5l11-2v13" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="17.5" cy="16" r="2.5" /></svg>,
  ready: <svg {...sv} className="h-4 w-4"><path d="M20 6 9 17l-5-5" /></svg>,
}

function BackIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
      <path d="M19 12H5" />
      <path d="m11 6-6 6 6 6" />
    </svg>
  )
}

/** การ์ดการตั้งค่าในแถบข้าง: ไอคอน + หัวข้อ serif (ลอยขึ้นทีละใบตอนเข้าหน้า) */
function Card({ icon, title, hint, i, children }: { icon: ReactNode; title: string; hint?: string; i: number; children: ReactNode }) {
  return (
    <section
      style={{ '--i': i } as CSSProperties}
      className="wf-rise relative rounded-3xl bg-surface/80 p-4 ring-1 ring-text/10 focus-within:z-20 sm:p-5"
    >
      <div className="mb-4 flex items-start gap-3">
        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-text/[0.07] text-text/80">{icon}</span>
        <div className="min-w-0">
          <h2 className="font-serif text-lg font-bold leading-snug">{title}</h2>
          {hint && <p className="mt-0.5 text-pretty text-sm text-text/70">{hint}</p>}
        </div>
      </div>
      {children}
    </section>
  )
}

/** วงแหวนความคืบหน้า: ส้มระหว่างทาง เขียวเมื่อครบ */
function Ring({ value, size = 40, stroke = 4, children }: { value: number; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity=".15" strokeWidth={stroke} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round"
          stroke={value >= 1 ? 'rgb(var(--success))' : 'rgb(var(--c-accent))'}
          strokeDasharray={c} strokeDashoffset={c * (1 - value)}
          className="transition-[stroke-dashoffset,stroke] duration-500 motion-reduce:transition-none"
        />
      </svg>
      {children && <span className="absolute text-[11px] font-semibold tabular-nums">{children}</span>}
    </span>
  )
}

const TickIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="wf-tick h-3 w-3" aria-hidden="true">
    <path d="M20 6 9 17l-5-5" />
  </svg>
)

/** วงกลมสถานะของรายการเช็ก */
const Dot = ({ ok }: { ok: boolean }) => (
  <span
    aria-hidden="true"
    className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ring-1 transition-colors duration-200 motion-reduce:transition-none ${ok ? 'bg-[rgb(var(--success))] text-[rgb(var(--bg))] ring-transparent' : 'bg-transparent ring-text/30'}`}
  >
    {ok && <TickIcon />}
  </span>
)

export function WriteForm({ locale, categories, moods, books, tracks, draft }: Props) {
  const t = getT(locale)
  const ta = t.articles // ข้อความทั้งหมดของหน้านี้อยู่ใน articlesDict (ไม่มีข้อความฝังในโค้ดแล้ว)
  const router = useRouter()
  const { showToast } = useToast()
  const isLive = draft?.status === 'published' // บทความที่เผยแพร่แล้ว: ปุ่มเป็น "อัปเดต" ไม่ย้อนเป็นร่าง

  const initial = {
    title: draft?.title ?? '',
    doc: (draft?.content ?? null) as unknown,
    categorySlug: draft?.categorySlug || (categories[0]?.slug ?? ''),
    bookIds: draft?.bookIds ?? ([] as string[]),
    clipId: draft?.clipId ?? '',
    hookRange: draft?.hookRange ?? null,
    coverUrl: draft?.coverUrl ?? '',
    owned: draft?.owned ?? false,
    picked: draft?.moods ?? ([] as string[]),
    lang: (draft?.lang ?? { lang: locale, source: 'auto' }) as LangValue,
  }
  const baseline = useRef(initial) // สถานะ "ที่บันทึกล่าสุด" ใช้เป็นจุดย้อนกลับของ Discard
  const createdId = useRef<string | undefined>(undefined)
  const [formKey, setFormKey] = useState(0)
  const [savedTick, setSavedTick] = useState(0) // baseline เป็น ref จึงใช้ตัวนี้บังคับให้ dirty คำนวณใหม่

  const [action, setAction] = useState<'draft' | 'publish' | null>(null)
  const [pending, start] = useTransition()
  const [confirming, setConfirming] = useState<'discard' | 'delete' | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  // n = ตัวนับไว้ให้กล่องแจ้งเตือนเล่นอนิเมชันซ้ำ เมื่อ error เดิมเกิดขึ้นอีกครั้ง
  const [msg, setMsg] = useState<{ ok: boolean; text: string; n?: number } | null>(null)
  const [title, setTitle] = useState(initial.title)
  const [doc, setDoc] = useState<unknown>(initial.doc)
  const [categorySlug, setCategorySlug] = useState(initial.categorySlug)
  const [bookIds, setBookIds] = useState<string[]>(initial.bookIds)
  const [clipId, setClipId] = useState(initial.clipId)
  const [hookRange, setHookRange] = useState<HookRange | null>(initial.hookRange)
  const [coverUrl, setCoverUrl] = useState(initial.coverUrl)
  const [coverBusy, setCoverBusy] = useState(false)
  const [owned, setOwned] = useState(initial.owned)
  const [picked, setPicked] = useState<string[]>(initial.picked)
  const [lang, setLang] = useState<LangValue>(initial.lang)
  const [mounted, setMounted] = useState(false)
  const [shaking, setShaking] = useState(false) // ช่องชื่อเรื่องสั่นตอน error
  const plainText = useMemo(() => docToPlainText(doc), [doc])
  const titleRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => setMounted(true), [])

  // มาจากการบันทึกครั้งแรก (/write → /drafts/[id]?saved=1): แสดงกล่องสำเร็จ แล้วล้างพารามิเตอร์ออกจาก URL
  // อ่านจาก location โดยตรงเพื่อไม่ต้องพึ่ง useSearchParams (ไม่ต้องมี Suspense boundary)
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search)
    if (sp.get('saved') !== '1') return
    setMsg({ ok: true, text: ta.draftSaved, n: Date.now() })
    sp.delete('saved')
    const qs = sp.toString()
    window.history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : ''))
  }, [ta.draftSaved])

  // ข้อความสำเร็จหายเอง 4 วิ (ตรงกับเส้นนับถอยหลัง .msg-bar ใน CSS)
  // error ค้างไว้จนผู้ใช้ปิดหรือแก้ไข ไม่ตัดเวลาอ่านของผู้ใช้
  useEffect(() => {
    if (!msg?.ok) return
    const id = setTimeout(() => setMsg(null), 4000)
    return () => clearTimeout(id)
  }, [msg])

  // ช่องชื่อเรื่องขยายตามความยาว ชื่อยาวไม่ถูกตัด
  useEffect(() => {
    const el = titleRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [title, formKey])

  // นับคำด้วย Intl.Segmenter เพราะภาษาไทยไม่มีช่องว่างคั่นคำ
  const words = useMemo(() => {
    if (!plainText.trim()) return 0
    try {
      const seg = new Intl.Segmenter(locale === 'th' ? 'th' : 'en', { granularity: 'word' })
      let n = 0
      for (const s of seg.segment(plainText)) if (s.isWordLike) n++
      return n
    } catch {
      return plainText.trim().split(/\s+/).length
    }
  }, [plainText, locale])

  const nm = (x: Pick<Taxonomy, 'name_th' | 'name_en'>) => (locale === 'th' ? x.name_th : x.name_en)
  const toggle = (s: string) =>
    setPicked((p) => (p.includes(s) ? p.filter((x) => x !== s) : p.length >= 3 ? p : [...p, s]))
  const field =
    'w-full rounded-xl border border-text/20 bg-[rgb(var(--bg))] px-3.5 py-2.5 text-sm transition-colors hover:border-text/40 focus:border-text/60'

  // ทั้งหน้าเรืองสีตามความรู้สึกหลักที่เลือก (ใช้ระบบ ambient เดิมของเว็บ: ไหลเปลี่ยนสีนุ่มๆ ผ่าน @property)
  useEffect(() => {
    const root = document.documentElement
    const tone = (slug?: string) => moods.find((m) => m.slug === slug)?.color_token as string | undefined
    const first = tone(picked[0])
    if (first) {
      const second = tone(picked[1]) ?? (NEXT_TOKEN as Record<string, ColorToken | undefined>)[first] ?? first
      root.style.setProperty('--ambient-color', `rgb(var(--c-${first}))`)
      root.style.setProperty('--ambient-color-2', `rgb(var(--c-${second}))`)
    } else {
      root.style.removeProperty('--ambient-color')
      root.style.removeProperty('--ambient-color-2')
    }
    return () => {
      root.style.removeProperty('--ambient-color')
      root.style.removeProperty('--ambient-color-2')
    }
  }, [picked, moods])

  const dirty = useMemo(() => {
    void savedTick
    const b = baseline.current
    return (
      title !== b.title || categorySlug !== b.categorySlug ||
      JSON.stringify(bookIds) !== JSON.stringify(b.bookIds) ||
      clipId !== b.clipId || coverUrl !== b.coverUrl || owned !== b.owned ||
      JSON.stringify(hookRange) !== JSON.stringify(b.hookRange) ||
      JSON.stringify(picked) !== JSON.stringify(b.picked) ||
      JSON.stringify(lang) !== JSON.stringify(b.lang) ||
      JSON.stringify(doc) !== JSON.stringify(b.doc)
    )
  }, [title, categorySlug, bookIds, clipId, coverUrl, owned, hookRange, picked, lang, doc, savedTick])

  // เช็กลิสต์ก่อนเผยแพร่: ตรงกับที่ saveArticle ตรวจฝั่ง server (ชื่อเรื่อง, เนื้อหา, ความรู้สึก, ความเป็นเจ้าของ)
  const checks = [
    { key: 'title', ok: title.trim().length > 0, label: ta.readyItems.title },
    { key: 'story', ok: plainText.trim().length > 0, label: ta.readyItems.story },
    { key: 'mood', ok: picked.length > 0, label: ta.readyItems.mood },
  ]
  const done = checks.filter((c) => c.ok).length + (owned ? 1 : 0)
  const total = checks.length + 1
  const ready = done === total

  const buildInput = (mode: 'draft' | 'publish' | 'update') => ({
    id: draft?.id ?? createdId.current,
    mode, locale, title,
    doc: JSON.stringify(doc ?? { type: 'doc', content: [] }),
    categorySlug, bookIds, clipId, coverUrl,
    hookStartMs: clipId && hookRange ? Math.floor(hookRange.start) : null,
    hookEndMs: clipId && hookRange ? Math.floor(hookRange.end) : null,
    moods: picked, lang, owned,
  })
  const markSaved = () => {
    baseline.current = { title, doc, categorySlug, bookIds, clipId, hookRange, coverUrl, owned, picked, lang }
    setSavedTick((n) => n + 1)
  }

  // บันทึกแบบ promise (ใช้ใน modal "บันทึกแล้วออก") คืน true ถ้าสำเร็จ
  // บทความที่เผยแพร่แล้วใช้ mode 'update' (server คงสถานะ published ไว้)
  const saveDraftAndWait = async (): Promise<boolean> => {
    setMsg(null)
    const r = await saveArticle(buildInput(isLive ? 'update' : 'draft'))
    if (!r.ok) {
      if (r.id) createdId.current = r.id
      setMsg({ ok: false, text: r.error, n: Date.now() }); return false
    }
    markSaved()
    return true
  }

  const guardModal = useUnsavedChangesGuard({
    dirty,
    canSave: !coverBusy && !pending,
    onSave: saveDraftAndWait,
    t,
  })

  const uploadInline = useMemo(() => {
    const up = createImageUploader({ bucket: 'article-covers', folder: 'inline' })
    return async (f: File) => {
      try { return await up(f) }
      catch (e) {
        if (e instanceof ImageUploadError) throw new Error(ta.imgErrors[e.code])
        throw e
      }
    }
  }, [ta])

  const submit = (mode: 'draft' | 'publish') => {
    setMsg(null)
    // ชื่อเรื่องว่าง: แจ้งทันทีโดยไม่ต้องรอ server แล้วพาเคอร์เซอร์ไปที่ช่องที่ต้องแก้
    if (!title.trim()) {
      setMsg({ ok: false, text: ta.errTitle, n: Date.now() })
      titleRef.current?.focus()
      setShaking(true)
      setTimeout(() => setShaking(false), 450)
      titleRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      return
    }
    setAction(isLive ? 'publish' : mode)
    start(async () => {
      const r = await saveArticle(buildInput(isLive ? 'update' : mode))
      if (r && !r.ok) {
        if (r.id && !isLive && (!draft || mode === 'publish')) {
          // บทความถูกบันทึกแล้ว: ย้ายไปหน้าแก้ไขที่เปิดได้ตามสถานะ
          // publish = สถานะ published แล้ว ซึ่ง /drafts/[id] เปิดไม่ได้
          showToast(r.error, 'error')
          setAction(null)
          createdId.current = r.id
          markSaved()
          router.replace(mode === 'publish' ? `/${locale}/articles/${r.id}/edit` : `/${locale}/drafts/${r.id}`)
          return
        }
        setMsg({ ok: false, text: r.error, n: Date.now() })
      }
      else if (r?.ok) {
        markSaved()
        // กด Save ครั้งแรกจาก /write → ย้ายไปหน้าแก้ไข ไม่งั้นกดซ้ำจะได้ draft ใหม่ทุกครั้ง
        // ส่ง ?saved=1 ไปด้วย: หน้าใหม่เป็นฟอร์มใหม่ทั้งก้อน state ข้อความเดิมจะหายไปกับการย้ายหน้า
        if (!draft) { setAction(null); router.replace(`/${locale}/drafts/${r.id}?saved=1`); return }
        setMsg({ ok: true, text: isLive ? ta.articleUpdated : ta.draftSaved, n: Date.now() })
      }
      setAction(null)
    })
  }

  // Ctrl/Cmd + S = บันทึก (ผูกใหม่ทุก render เพื่อให้ submit เห็น state ล่าสุด)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (!pending && !coverBusy) submit('draft')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // ปิดเมนู ⋯ เมื่อคลิกข้างนอกหรือกด Esc
  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  const discard = () => {
    const b = baseline.current
    setTitle(b.title); setDoc(b.doc); setCategorySlug(b.categorySlug); setBookIds(b.bookIds)
    setClipId(b.clipId); setHookRange(b.hookRange); setCoverUrl(b.coverUrl)
    setOwned(b.owned); setPicked(b.picked); setLang(b.lang)
    setMsg(null)
    setConfirming(null)
    setFormKey((k) => k + 1) // remount ลูกทั้งหมด (Editor, SoundtrackPicker) ให้อ่านค่าใหม่
  }

  const remove = () => {
    if (!draft || isLive) return // deleteDraft ลบได้เฉพาะ status = draft
    start(async () => {
      const r = await deleteDraft(draft.id)
      if (r.ok) {
        // ล้างสถานะ dirty ก่อน เพื่อไม่ให้ guard ขวางตอนออกจากหน้า
        markSaved()
        // ToastProvider อยู่ใน layout จึงไม่หายไปตอนย้ายหน้า toast จะค้างโชว์ที่หน้า My drafts
        showToast(ta.draftDeleted((draft.title || title).trim() || ta.untitled), 'success')
        router.push(`/${locale}/drafts`)
      } else {
        setConfirming(null)
        setMsg({ ok: false, text: ta.errSave, n: Date.now() })
      }
    })
  }

  const stage = (p: number) =>
    p < 30 ? ta.stageChecking
      : p < 70 ? (action === 'publish' ? ta.stagePublishing : ta.stageSaving)
        : ta.stageAlmost

  const status = dirty
    ? { dot: 'bg-accent', text: ta.statusUnsaved }
    : isLive
      ? { dot: 'dot-success', text: ta.statusPublished }
      : draft
        ? { dot: 'dot-success', text: ta.statusSaved }
        : { dot: 'bg-text/30', text: ta.statusNew }

  const backHref = isLive && draft ? `/${locale}/a/${encodeURIComponent(draft.slug)}` : `/${locale}/drafts`
  const backLabel = isLive ? ta.viewArticle : ta.myDrafts

  const busy = pending || coverBusy
  const readyHint = isLive ? ta.readyHintUpdate : ta.readyHintPublish

  return (
    <>
      <form key={formKey} className="bleed" data-dirty={dirty ? '1' : undefined} onSubmit={(e) => e.preventDefault()}>
        <style>{FORM_CSS}</style>

        <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_23rem] lg:items-start lg:gap-10">
            {/* ===== พื้นที่เขียน: โล่งแบบหน้ากระดาษ ชื่อเรื่องกับเนื้อหาเป็นพระเอก ===== */}
            <section className="min-w-0 space-y-6">
              <div className={`border-l-4 border-transparent pl-4 transition-colors focus-within:border-[rgb(var(--c-accent))] ${shaking ? 'tshake' : ''}`}>
                <textarea
                  ref={titleRef}
                  rows={1}
                  className="block w-full resize-none overflow-hidden bg-transparent py-1 font-serif text-4xl font-bold leading-snug placeholder:text-text/30 focus-visible:outline-none sm:text-5xl"
                  placeholder={t.title}
                  aria-label={t.title}
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value.replace(/\n/g, ' '))
                    // เริ่มพิมพ์ชื่อเรื่องแล้ว = error เรื่องชื่อเรื่องหายเอง
                    if (msg && !msg.ok && msg.text === ta.errTitle) setMsg(null)
                  }}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault() }}
                />
              </div>
              {/* ส่ง locale ให้ Editor ด้วย ไม่งั้นข้อความในตัวเขียนจะค้างเป็นภาษาไทย (ค่า default) เสมอ */}
              <Editor locale={locale} initial={baseline.current.doc} onChange={setDoc} onUploadImage={uploadInline} />
            </section>

            {/* ===== แถบตั้งค่าข้างๆ: เลื่อนเฉพาะแถบนี้ ไม่ต้องเลื่อนทั้งหน้าไปหาปุ่ม ===== */}
            <aside
              data-lenis-prevent
              aria-label={ta.detailsTitle}
              className="wf-scroll space-y-4 lg:sticky lg:top-20 lg:-mr-2 lg:max-h-[calc(100dvh-11rem)] lg:overflow-y-auto lg:overscroll-contain lg:pr-2"
            >
              <Card i={1} icon={ICON.details} title={ta.detailsTitle}>
                <ArticleCoverField
                  locale={locale}
                  value={coverUrl}
                  onChange={(v) => setCoverUrl(v ?? '')}
                  onBusyChange={setCoverBusy}
                />
              </Card>

              <Card i={1} icon={ICON.details} title={ta.detailsTitle}>
                <div className="space-y-4">
                  <Select
                    label={ta.category}
                    value={categorySlug}
                    onChange={setCategorySlug}
                    options={categories.map((c) => ({ value: c.slug, label: nm(c), dot: c.color_token }))}
                  />
                  <BookPicker locale={locale} books={books} value={bookIds} onChange={setBookIds} />
                  <LangField text={plainText} value={lang} onChange={setLang} t={t} />
                </div>
              </Card>

              <Card i={2} icon={ICON.mood} title={ta.moodMusicTitle} hint={ta.moodMusicHint}>
                <div className="space-y-6">
                  <SoundtrackPicker
                    locale={locale}
                    label={ta.music}
                    noneLabel={ta.noMusic}
                    tracks={tracks}
                    value={clipId}
                    onChange={setClipId}
                    range={hookRange}
                    onRangeChange={setHookRange}
                    fieldClass={field}
                  />

                  <fieldset>
                    <legend className="text-sm font-medium text-text/80">{ta.moodLabel}</legend>
                    <p className="mt-0.5 text-pretty text-xs text-text/70">
                      {ta.moodPickHint} <span className="tabular-nums">({picked.length}/3)</span>
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {moods.map((m) => {
                        const i = picked.indexOf(m.slug)
                        const on = i >= 0
                        const full = !on && picked.length >= 3
                        return (
                          <button
                            type="button"
                            key={m.slug}
                            aria-pressed={on}
                            disabled={full}
                            onClick={() => toggle(m.slug)}
                            style={{ '--tint': `var(--c-${m.color_token})` } as CSSProperties}
                            className={`inline-flex h-8 touch-manipulation items-center gap-1.5 rounded-full px-3 text-[13px] font-medium ring-1 transition-[background-color,box-shadow,transform] duration-200 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none ${on
                              ? 'bg-[rgb(var(--tint)/.2)] text-text ring-[rgb(var(--tint)/.75)]'
                              : 'bg-transparent text-text/80 ring-text/20 hover:bg-[rgb(var(--tint)/.1)] hover:ring-[rgb(var(--tint)/.5)]'}`}
                          >
                            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[rgb(var(--tint))]" />
                            {i === 0 ? '★ ' : ''}{nm(m)}
                            {i > 0 && <span className="text-[11px] tabular-nums opacity-60">{i + 1}</span>}
                          </button>
                        )
                      })}
                      {/* <button type="button" className="btn btn-ghost btn-sm border-dashed">
                        ✦ {ta.aiSuggest}
                      </button> */}
                    </div>
                  </fieldset>
                </div>
              </Card>

              {/* เช็กลิสต์ก่อนเผยแพร่: บอกชัดว่าขาดอะไร (เดิมปุ่มกดไม่ได้โดยไม่รู้สาเหตุ) */}
              <Card i={3} icon={ICON.ready} title={isLive ? ta.beforeUpdateTitle : ta.beforePublishTitle}>
                <div className="mb-4 flex items-center gap-3.5">
                  <Ring value={done / total} size={44} stroke={4}>{done}/{total}</Ring>
                  <p aria-live="polite" className={`text-sm ${ready ? 'font-medium c-success' : 'text-text/70'}`}>
                    {ready ? ta.readyDone : readyHint}
                  </p>
                </div>

                <ul className="space-y-2.5">
                  {checks.map((c) => (
                    <li key={c.key} className="flex items-start gap-3 px-1 text-sm">
                      <Dot ok={c.ok} />
                      <span className={`transition-colors ${c.ok ? 'text-text/55' : 'text-text'}`}>{c.label}</span>
                    </li>
                  ))}
                  <li>
                    <label
                      className={`flex cursor-pointer items-start gap-3 rounded-2xl p-3 ring-1 transition-colors ${owned
                        ? 'bg-[rgb(var(--success)/.12)] ring-[rgb(var(--success)/.4)]'
                        : 'bg-[rgb(var(--bg))] ring-text/15 hover:ring-text/30'}`}
                    >
                      <input
                        type="checkbox"
                        className="peer sr-only"
                        checked={owned}
                        onChange={(e) => setOwned(e.target.checked)}
                        aria-describedby={!ready ? 'publish-hint' : undefined}
                      />
                      <span className="rounded-full peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[rgb(var(--accent-text))]">
                        <Dot ok={owned} />
                      </span>
                      <span className="text-pretty text-sm leading-relaxed">{ta.ownership}</span>
                    </label>
                  </li>
                </ul>
                {!ready && <p id="publish-hint" className="sr-only">{readyHint}</p>}
              </Card>
            </aside>
          </div>
        </div>

        {/* แถบคำสั่งล่างจอ: บันทึก/เผยแพร่เอื้อมถึงตลอด ไม่บังพื้นที่เขียน */}
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 isolate px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto max-w-3xl space-y-2">
            {/*
              กล่องแจ้งเตือน: แคปซูลพี่น้องของแถบล่าง (สไตล์อยู่ใน form-message.css → globals.css)
              กฎ outer = inner + gap: padding 6px + วงกลมใน 36px (r18) = r นอก 24px เท่ากับแถบล่าง
            */}
            {msg && (
              <div
                key={`${msg.n ?? 0}-${msg.text}`}
                role={msg.ok ? 'status' : 'alert'}
                data-tone={msg.ok ? 'ok' : 'err'}
                className="msg pointer-events-auto"
              >
                <span className="msg-ico" aria-hidden="true">
                  {msg.ok ? (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="msg-draw h-4 w-4">
                      <path pathLength={1} d="M20 6 9 17l-5-5" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                      <path d="M12 7v6" />
                      <path d="M12 17.01v.01" />
                    </svg>
                  )}
                </span>
                <p className="msg-text">{msg.text}</p>
                <button
                  type="button"
                  onClick={() => setMsg(null)}
                  aria-label={ta.dismiss}
                  className="msg-x"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="h-4 w-4" aria-hidden="true">
                    <path d="M6 6l12 12M18 6 6 18" />
                  </svg>
                </button>
                {msg.ok && <span className="msg-bar" aria-hidden="true" />}
              </div>
            )}
            {/*
              ระยะขอบเท่ากันทุกด้าน: p-1.5 (6px) + ปุ่มทุกตัวสูง h-9 (เหมือนแถบของ BookForm)
              tooltip ใช้ <Tooltip> กลางของเว็บแทน title= ของเบราว์เซอร์ทั้งหมด
            */}
            <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-surface/90 p-1.5 shadow-[0_-10px_30px_-14px_rgb(var(--text)/.45)] ring-1 ring-text/10 backdrop-blur">
              <Tooltip content={backLabel} className="shrink-0">
                <Link
                  href={backHref}
                  aria-label={backLabel}
                  className="btn btn-ghost btn-icon shrink-0 border-transparent"
                >
                  <BackIcon />
                </Link>
              </Tooltip>

              <div className="flex min-w-0 flex-1 items-center gap-2 text-xs text-text/70" aria-live="polite">
                <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${status.dot}`} />
                <span className="truncate">{status.text}</span>
                <span className="hidden shrink-0 text-text/50 sm:inline">
                  {mounted ? words.toLocaleString(locale === 'th' ? 'th-TH' : 'en-US') : '–'} {ta.wordsUnit}
                </span>
                {/* ห่อ div ที่ซ่อนบนมือถือ แล้วให้ Tooltip อยู่ข้างใน (ไม่ให้ class display ชนกัน) */}
                <div className="hidden shrink-0 sm:block">
                  <Tooltip content={ready ? ta.readyDone : readyHint} describe={false}>
                    <span className="inline-flex items-center gap-1.5 text-text/60">
                      <Ring value={done / total} size={18} stroke={2.5} />
                      <span className="tabular-nums">{done}/{total}</span>
                    </span>
                  </Tooltip>
                </div>
                <SubmitProgress active={pending} label={stage} />
              </div>

              {draft && (
                <div ref={menuRef} className="relative shrink-0">
                  {/* เมนูเปิดอยู่ = ปิด tooltip ไม่ให้ซ้อนกับแผงเมนู */}
                  <Tooltip content={ta.draftMenu} disabled={menuOpen} describe={false}>
                    <button
                      type="button"
                      aria-haspopup="menu"
                      aria-expanded={menuOpen}
                      aria-label={ta.draftMenu}
                      onClick={() => setMenuOpen((o) => !o)}
                      className={`btn btn-ghost btn-icon btn-sm border-transparent ${menuOpen ? 'bg-text/10' : ''}`}
                    >
                      <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4" aria-hidden="true">
                        <circle cx="5" cy="12" r="1.8" />
                        <circle cx="12" cy="12" r="1.8" />
                        <circle cx="19" cy="12" r="1.8" />
                      </svg>
                    </button>
                  </Tooltip>
                  {menuOpen && (
                    <div
                      role="menu"
                      className="absolute bottom-full right-0 mb-3 w-[17rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-3xl bg-surface p-2 shadow-[0_22px_48px_-18px_rgb(var(--text)/.6)] ring-1 ring-text/15"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        disabled={pending || !dirty}
                        onClick={() => { setMenuOpen(false); setConfirming('discard') }}
                        className="flex w-full items-center gap-3 rounded-2xl p-1.5 pr-3 text-left transition-colors hover:bg-text/10 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent"
                      >
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-text/10" aria-hidden="true">
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                            <path d="M9 14 4 9l5-5" />
                            <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
                          </svg>
                        </span>
                        <span className="min-w-0">
                          <span className="block whitespace-nowrap text-sm font-semibold">{ta.discardChanges}</span>
                          <span className="block text-xs leading-snug text-text/60">
                            {dirty ? ta.discardHint : ta.discardHintNone}
                          </span>
                        </span>
                      </button>

                      {!isLive && (
                        <>
                          <div className="mx-2.5 my-1.5 h-px bg-text/10" aria-hidden="true" />

                          <button
                            type="button"
                            role="menuitem"
                            disabled={pending}
                            onClick={() => { setMenuOpen(false); setConfirming('delete') }}
                            className="flex w-full items-center gap-3 rounded-2xl p-1.5 pr-3 text-left transition-colors hover:bg-[rgb(var(--danger)/.12)] disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-[rgb(var(--danger)/.14)] text-[rgb(var(--danger-text))]" aria-hidden="true">
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                                <path d="M3 6h18" />
                                <path d="M8 6V4h8v2" />
                                <path d="m6 6 1 14h10l1-14" />
                              </svg>
                            </span>
                            <span className="min-w-0">
                              <span className="block whitespace-nowrap text-sm font-semibold text-[rgb(var(--danger-text))]">{ta.deleteDraft}</span>
                              <span className="block text-xs leading-snug text-text/60">{ta.deleteHint}</span>
                            </span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}

              {isLive ? (
                <Tooltip content={ready ? 'Ctrl/⌘ + S' : readyHint} describe={false} className="shrink-0">
                  <button
                    type="button"
                    disabled={!ready || busy || !dirty}
                    onClick={() => submit('publish')}
                    aria-describedby={!ready ? 'publish-hint' : undefined}
                    className="btn btn-sm btn-primary h-9 px-5"
                  >
                    {pending ? '…' : ta.updateArticle}
                  </button>
                </Tooltip>
              ) : (
                <>
                  <Tooltip content="Ctrl/⌘ + S" describe={false} className="shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => submit('draft')}
                      className="btn btn-sm btn-ghost h-9"
                    >
                      {pending && action === 'draft' ? '…' : ta.saveDraft}
                    </button>
                  </Tooltip>
                  {/* พร้อมเผยแพร่แล้ว = ไม่มี tooltip (content ว่าง Tooltip ปิดตัวเอง); ยังไม่พร้อม = บอกว่าขาดอะไร */}
                  <Tooltip content={ready ? undefined : readyHint} describe={false} className="shrink-0">
                    <button
                      type="button"
                      disabled={!ready || busy}
                      onClick={() => submit('publish')}
                      aria-describedby={!ready ? 'publish-hint' : undefined}
                      className="btn btn-sm btn-primary h-9 px-5"
                    >
                      {pending && action === 'publish' ? '…' : ta.publish}
                    </button>
                  </Tooltip>
                </>
              )}
            </div>
          </div>
        </div>

        {/* เครื่องมือ debug แสดงเฉพาะตอนพัฒนา */}
        {process.env.NODE_ENV === 'development' && (
          <details className="mx-auto mt-8 max-w-[1200px] px-5 text-sm text-text/70 sm:px-8">
            <summary>TipTap JSON</summary>
            <pre className="mt-2 max-h-64 overflow-auto rounded-md bg-surface p-3 text-xs">{JSON.stringify(doc, null, 2)}</pre>
          </details>
        )}
      </form>

      {/* modal ยืนยัน: ทิ้งการแก้ไข */}
      <Modal
        isOpen={confirming === 'discard'}
        onClose={() => setConfirming(null)}
        title={ta.discardChanges}
        description={ta.confirmDiscard}
        cancelText={ta.keepEditing}
        secondaryText={ta.discardChanges}
        secondaryTone="danger"
        onSecondary={discard}
      />

      {/* modal ยืนยัน: ลบฉบับร่าง (เฉพาะ draft) */}
      <Modal
        isOpen={confirming === 'delete'}
        onClose={() => setConfirming(null)}
        title={ta.deleteDraft}
        description={ta.confirmDelete}
        cancelText={ta.keepEditing}
        secondaryText={pending ? '…' : ta.deleteDraft}
        secondaryTone="danger"
        onSecondary={remove}
        isLoading={pending}
      />

      {/* modal กันออกจากหน้าโดยยังไม่บันทึก */}
      {guardModal}
    </>
  )
}