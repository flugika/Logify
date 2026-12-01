'use client'
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { getT, type Locale } from '@/lib/i18n'
import type { BookOption } from '../types'
import { MAX_BOOKS_PER_ARTICLE } from '../lib/shops'
import { useDropdownPresence } from '@/lib/use-dropdown-presence'
import { SelectedShelf } from './SelectedShelf'

/**
 * เลือกหนังสือที่แนบกับบทความ (สูงสุด 3, ลำดับที่เลือก = ลำดับแสดง)
 *
 * โครง: ช่องค้นหา (pill) → dropdown ลอยใต้ช่อง (absolute) → "ชั้นหนังสือ" เล่มที่เลือก (SelectedShelf)
 * ชั้นเล่มที่เลือกจัดลำดับได้ด้วย ◀ ▶ และลบด้วย ✕
 *
 * ดีไซน์ตัวเลือก: book-picker.css · ชั้นหนังสือ: book-shelf.css (วางต่อท้าย globals.css ทั้งคู่)
 *
 * ภาษารูปทรง: R_นอก = R_ใน + gap (gap 6px)
 *   แผง dropdown rounded-2xl 16 → แถว rounded-[10px] 10 → ปก 4
 *   ตัวควบคุมบรรทัดเดียว = pill → .input-pill ใน globals.css
 *
 * หมายเหตุ CSS: globals.css มี `:focus-visible:not(.btn)` ที่ตั้ง radius 8px ให้ทุก element
 * จึงใช้ `!` กับ radius ในที่ที่ต้องการทรงเดิม
 */

// สีโฟกัส/เน้น: ตามอารมณ์ของเรื่อง (--mood-rgb ที่ WriteForm ตั้ง) ไม่มี = accent ของแบรนด์
const MOOD = {
  '--pm': 'var(--mood-rgb, var(--c-accent))',
  '--pm2': 'var(--mood-rgb-2, var(--c-plum))',
} as CSSProperties

type IconProps = { size?: number; className?: string }
const svg = (size: number, className?: string) => ({
  viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
  strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const,
  'aria-hidden': true as const, className,
})
const SearchIcon = ({ size = 16, className }: IconProps) => <svg {...svg(size, className)}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
const PlusIcon = ({ size = 14, className }: IconProps) => <svg {...svg(size, className)}><path d="M12 5v14M5 12h14" /></svg>
const CheckIcon = ({ size = 14, className }: IconProps) => <svg {...svg(size, className)}><path pathLength={1} className="draw-check" d="m5 12.5 4.5 4.5L19 7.5" /></svg>

/** ปกมีสันพับ 2:3 (สไตล์ .bp-cover / .bp-book ใน book-picker.css) ใช้ในรายการ dropdown · rib = เลขลำดับบนปก */
function Cover({ src, className, rib }: { src?: string | null; className: string; rib?: number }) {
  return (
    <span className={`bp-book ${className}`}>
      <span className="bp-cover">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" width={48} height={72} loading="lazy" decoding="async" className="h-full w-full object-cover" />
        ) : (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="absolute inset-0 m-auto h-1/2 w-1/2 text-text/40">
            <path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5v-15Z" /><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3" />
          </svg>
        )}
        {rib ? <span aria-hidden="true" className="bp-rib">{rib}</span> : null}
      </span>
    </span>
  )
}

export function BookPicker({ locale, books, value, onChange, max = MAX_BOOKS_PER_ARTICLE }: {
  locale: Locale; books: BookOption[]; value: string[]; onChange: (ids: string[]) => void; max?: number
}) {
  const t = getT(locale).book
  const router = useRouter()
  const uid = useId()
  const opened = useRef(false)
  const root = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const { render: showList, closing } = useDropdownPresence(open) // คงรายการไว้เล่น animation ปิด

  // เปิดหน้าสร้างหนังสือในแท็บใหม่ กลับมาแล้วโหลดรายการใหม่ (state ของฟอร์มเขียนไม่หาย)
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible' && opened.current) { opened.current = false; router.refresh() }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [router])

  const byId = useMemo(() => new Map(books.map((b) => [b.id, b])), [books])
  const picked = value.map((id) => byId.get(id)).filter((b): b is BookOption => !!b)
  const full = value.length >= max

  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase()
    return n ? books.filter((b) => b.title.toLowerCase().includes(n)) : books
  }, [books, q])
  const cur = Math.min(active, Math.max(filtered.length - 1, 0))
  const optId = (id: string) => `${uid}-opt-${id}`

  useEffect(() => {
    if (!open || !filtered[cur]) return
    document.getElementById(optId(filtered[cur].id))?.scrollIntoView({ block: 'nearest' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur, open, filtered])

  const toggle = (id: string) => {
    if (value.includes(id)) { onChange(value.filter((v) => v !== id)); return }
    if (full) return
    onChange([...value, id])
    setQ('')
    setActive(0)
    if (value.length + 1 >= max) setOpen(false) // ครบแล้วปิดเอง
    else input.current?.focus()
  }

  // สลับลำดับ (ลำดับ = ลำดับที่แสดงท้ายบทความ)
  const move = (from: number, to: number) => {
    if (to < 0 || to >= value.length) return
    const next = [...value]
    const [x] = next.splice(from, 1)
    next.splice(to, 0, x)
    onChange(next)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return // กำลังพิมพ์ด้วย IME (ไทย/ญี่ปุ่น/เกาหลี)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) { setOpen(true); return }
      const n = filtered.length
      if (n) setActive((cur + (e.key === 'ArrowDown' ? 1 : -1) + n) % n)
    } else if (e.key === 'Enter') {
      e.preventDefault() // อยู่ใน <form> ต้องไม่ submit
      if (open && filtered[cur]) toggle(filtered[cur].id)
      else setOpen(true)
    } else if (e.key === 'Escape') {
      if (open) { e.preventDefault(); e.stopPropagation(); setOpen(false) }
    } else if (e.key === 'Backspace' && !q && value.length) {
      onChange(value.slice(0, -1))
    }
  }

  const listId = `${uid}-list`
  const labelId = `${uid}-label`

  return (
    <div
      ref={root}
      style={MOOD}
      className="space-y-3"
      onBlur={(e) => { if (!root.current?.contains(e.relatedTarget as Node | null)) setOpen(false) }}
    >
      <div className="space-y-1">
        <div className="flex items-baseline justify-between gap-3">
          <label id={labelId} htmlFor={`${uid}-input`} className="text-sm font-medium text-text/80">{t.pickerLabel}</label>
          <span aria-hidden="true" className={`text-xs font-semibold tabular-nums ${full ? 'text-[rgb(var(--pm))]' : 'text-text/60'}`}>{value.length}/{max}</span>
        </div>
        <p className="text-pretty text-xs text-text/65">{t.pickerHint(max)}</p>
        <span className="sr-only" aria-live="polite">{t.pickerCount(value.length, max)}</span>
      </div>

      {books.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-text/25 px-4 py-4 text-sm text-text/75">{t.pickerEmpty}</p>
      ) : (
        <>
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-text/50" />
            <input
              ref={input}
              id={`${uid}-input`}
              name="book-search"
              type="text"
              role="combobox"
              aria-expanded={open}
              aria-controls={open ? listId : undefined}
              aria-autocomplete="list"
              aria-activedescendant={open && filtered[cur] ? optId(filtered[cur].id) : undefined}
              autoComplete="off"
              spellCheck={false}
              value={q}
              placeholder={t.search}
              onChange={(e) => { setQ(e.target.value); setActive(0); setOpen(true) }}
              onFocus={() => setOpen(true)}
              onClick={() => setOpen(true)}
              onKeyDown={onKeyDown}
              className="input-pill pl-11 pr-4"
            />

            {showList && (
              <div
                data-closing={closing ? '' : undefined}
                className="dd-pop bp-pop absolute z-20 mt-1.5 w-full rounded-2xl p-1.5"
              >
                <ul
                  id={listId}
                  role="listbox"
                  aria-multiselectable="true"
                  aria-labelledby={labelId}
                  data-lenis-prevent
                  data-fx-scroll
                  data-sb-inset="-1"
                  data-sb-pad-y="4"
                  className="wf-scroll sp-list max-h-72 space-y-1 overflow-y-auto overscroll-contain"
                >
                  {filtered.length === 0 ? (
                    <li role="presentation" className="px-3 py-6 text-center text-sm text-text/70">{t.none}</li>
                  ) : filtered.map((b, idx) => {
                    const i = value.indexOf(b.id)
                    const on = i >= 0
                    const off = !on && full
                    const hot = idx === cur && !off
                    return (
                      <li
                        key={b.id}
                        id={optId(b.id)}
                        role="option"
                        aria-selected={on}
                        aria-disabled={off || undefined}
                        data-hot={hot ? '' : undefined}
                        style={{ '--i': Math.min(idx, 9) } as CSSProperties}
                        onMouseDown={(e) => e.preventDefault()} // ไม่ให้ช่องค้นหาเสียโฟกัสตอนคลิก
                        onMouseEnter={() => setActive(idx)}
                        onMouseMove={(e) => {
                          const r = e.currentTarget.getBoundingClientRect()
                          e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`)
                          e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`)
                        }}
                        onClick={() => { if (!off) toggle(b.id) }}
                        className={`bp-opt dd-item flex items-center gap-3.5 rounded-[10px] p-1.5 ${off ? 'cursor-not-allowed opacity-45' : 'cursor-pointer'}`}
                      >
                        {(hot || on) && b.cover_path && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={b.cover_path} alt="" aria-hidden="true" width={48} height={72} decoding="async" className="bp-glow" />
                        )}
                        <Cover src={b.cover_path} className="w-10" rib={on ? i + 1 : undefined} />
                        <span className="line-clamp-2 min-w-0 flex-1 text-pretty font-serif text-base font-semibold leading-snug">{b.title}</span>
                        <span aria-hidden="true" className="bp-act">
                          {on ? <CheckIcon size={14} /> : <PlusIcon size={13} />}
                        </span>
                      </li>
                    )
                  })}
                </ul>
                <div aria-hidden="true" className="bp-foot">
                  <kbd className="bp-kbd">↑↓</kbd>
                  <kbd className="bp-kbd">↵</kbd>
                  <kbd className="bp-kbd">esc</kbd>
                </div>
              </div>
            )}
          </div>

          {/* ชั้นเล่มที่เลือก: ลำดับตรงกับที่จะแสดงท้ายบทความ */}
          {picked.length > 0 && (
            <SelectedShelf
              books={picked}
              max={max}
              onRemove={toggle}
              onMove={move}
              onAdd={() => { input.current?.focus(); setOpen(true) }}
              labels={{
                shelf: t.pickerLabel,
                remove: t.remove,
                earlier: t.moveEarlier,
                later: t.moveLater,
                add: t.search,
                order: (n) => `${n}`,
              }}
            />
          )}
        </>
      )}

      <Link
        href={`/${locale}/books/new`}
        target="_blank"
        onClick={() => { opened.current = true }}
        className="inline-flex min-h-10 touch-manipulation items-center gap-1.5 rounded-full border border-text/25 px-3.5 text-[13px] font-semibold transition-colors hover:border-text/50 hover:bg-text/10 focus-visible:!rounded-full motion-reduce:transition-none"
      >
        <PlusIcon size={13} />
        {t.pickerCreate}
      </Link>
    </div>
  )
}