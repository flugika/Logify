'use client'
import {
  useCallback, useEffect, useId, useLayoutEffect, useRef, useState,
  type CSSProperties, type KeyboardEvent,
} from 'react'
import { createPortal } from 'react-dom'

export type SelectOption = {
  value: string
  label: string
  /** ชื่อ color token ของจุดสีหน้ารายการ เช่น 'moss' (ใช้คลาส dot-* ชุดเดียวกับ Chip) */
  dot?: string
  disabled?: boolean
}

type Props = {
  value: string
  onChange: (value: string) => void
  options: SelectOption[]
  /** หัวช่อง (แสดงเหนือปุ่ม และใช้เป็นชื่อสำหรับ screen reader) */
  label?: string
  /** ถ้าไม่ใช้ label ให้ใส่ชื่อนี้แทน */
  ariaLabel?: string
  placeholder?: string
  disabled?: boolean
  /** ใส่เมื่ออยู่ใน <form> ที่ส่งค่าแบบ native */
  name?: string
  /** class ของกล่องห่อทั้งหมด */
  className?: string
}

const ITEM_H = 40 // ความสูงแถว "คงที่" เพื่อให้แถบไฮไลต์เลื่อนด้วย translateY ได้เป๊ะ
const PAD = 6
const MAX_H = 288
const GAP = 6
const TYPEAHEAD_MS = 600 // เว้นเกินนี้ = เริ่มคำค้นใหม่ (และ Space กลับมาเป็นปุ่มเลือกได้)

/** style ที่มี CSS variable (--xxx) ปนอยู่ โดยไม่ต้องใช้ any */
type CssVars = CSSProperties & Record<`--${string}`, string | number>

/* CSS เฉพาะคอมโพเนนต์นี้ (ไม่ต้องแตะ globals.css)
   animation ใช้เฉพาะ transform/opacity เพื่อให้เครื่องช้าก็ลื่น และปิดเองเมื่อผู้ใช้ตั้ง reduced motion */
const SELECT_CSS = `
@keyframes sel-in { from { opacity: 0; transform: translateY(var(--sel-dy, -6px)) scale(.97); } }
@keyframes sel-out { to { opacity: 0; transform: translateY(var(--sel-dy, -6px)) scale(.97); } }
@keyframes sel-item { from { opacity: 0; transform: translateY(var(--sel-dy, -4px)); } }
@keyframes sel-tick { 0% { transform: scale(.3); opacity: 0; } 60% { transform: scale(1.2); } 100% { transform: scale(1); opacity: 1; } }
.sel-pop { animation: sel-in .2s cubic-bezier(.2,.8,.2,1) both; }
.sel-pop[data-closing] { animation: sel-out .12s ease-in both; }
.sel-item { animation: sel-item .26s cubic-bezier(.2,.8,.2,1) backwards; animation-delay: calc(var(--i, 0) * 16ms + 30ms); }
.sel-tick { animation: sel-tick .3s cubic-bezier(.2,.8,.2,1) both; }
.sel-scroll { scrollbar-width: thin; scrollbar-color: rgb(var(--text) / .25) transparent; }
@media (prefers-reduced-motion: reduce) { .sel-pop, .sel-item, .sel-tick { animation: none; } }
`

const Chevron = ({ className = '' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={`h-4 w-4 ${className}`} aria-hidden="true">
    <path d="m6 9 6 6 6-6" />
  </svg>
)

/* ปุ่ม/ช่องเลือกเป็น pill (โค้งเต็มครึ่งวงกลม) ให้ตระกูลเดียวกับปุ่ม ชิป และช่องค้นหา
   px-4 (16px) ให้จุดสีและลูกศรพ้นปลายโค้ง
   `focus-visible:!rounded-full`: กฎกลาง `:focus-visible:not(.btn)` ตั้ง radius 8px จึงต้องบังคับคืนทรง pill ตอนโฟกัส */
const FIELD = 'h-11 w-full rounded-full border bg-[rgb(var(--bg))] px-4 text-sm focus-visible:!rounded-full'

export function Select({ value, onChange, options, label, ariaLabel, placeholder, disabled, name, className = '' }: Props) {
  const uid = useId()
  const labelId = `${uid}-label`
  const btnId = `${uid}-btn`
  const listId = `${uid}-list`

  const btnRef = useRef<HTMLButtonElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const closeTimer = useRef<number | undefined>(undefined)
  const typed = useRef({ s: '', t: 0 })

  const [mounted, setMounted] = useState(false)
  const [open, setOpen] = useState(false) // ตั้งใจเปิดอยู่
  const [render, setRender] = useState(false) // ยังอยู่ใน DOM (คงไว้ระหว่างเล่น animation ปิด)
  const [active, setActive] = useState(0)
  const [pos, setPos] = useState<{ left: number; width: number; y: number; maxH: number; up: boolean } | null>(null)

  const selIndex = options.findIndex((o) => o.value === value)
  const selected = selIndex >= 0 ? options[selIndex] : null
  const firstEnabled = Math.max(0, options.findIndex((o) => !o.disabled))

  useEffect(() => setMounted(true), [])
  useEffect(() => () => window.clearTimeout(closeTimer.current), [])

  const openMenu = () => {
    if (disabled || options.length === 0) return
    window.clearTimeout(closeTimer.current)
    setActive(selIndex >= 0 ? selIndex : firstEnabled)
    setRender(true)
    setOpen(true)
  }
  const closeMenu = (refocus = false) => {
    setOpen(false)
    window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(() => setRender(false), 130)
    if (refocus) btnRef.current?.focus()
  }
  const choose = (i: number) => {
    const o = options[i]
    if (!o || o.disabled) return
    onChange(o.value)
    closeMenu(true)
  }

  // วางตำแหน่ง: เปิดลงล่าง ถ้าที่ไม่พอและข้างบนกว้างกว่าให้เปิดขึ้นบน (ใช้ fixed + portal จึงไม่ถูกตัดด้วย overflow ของแถบข้าง)
  const place = useCallback(() => {
    const el = btnRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const need = options.length * ITEM_H + PAD * 2
    const below = window.innerHeight - r.bottom - GAP - 12
    const above = r.top - GAP - 12
    const up = below < Math.min(need, MAX_H) && above > below
    setPos({
      left: r.left,
      width: r.width,
      y: up ? window.innerHeight - r.top + GAP : r.bottom + GAP,
      maxH: Math.max(120, Math.min(MAX_H, up ? above : below)),
      up,
    })
  }, [options.length])

  useLayoutEffect(() => {
    if (!render) return
    place()
    let raf = 0
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(place) }
    window.addEventListener('resize', on)
    window.addEventListener('scroll', on, true)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', on)
      window.removeEventListener('scroll', on, true)
    }
  }, [render, place])

  // คลิกนอกกล่อง = ปิด
  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => {
      const n = e.target as Node
      if (btnRef.current?.contains(n) || popRef.current?.contains(n)) return
      closeMenu()
    }
    document.addEventListener('pointerdown', down)
    return () => document.removeEventListener('pointerdown', down)
  }, [open])

  // เลื่อนรายการให้เห็นแถวที่ active เสมอ (คำนวณเองเพราะแถวสูงคงที่ ไม่ใช้ scrollIntoView ที่อาจเลื่อนทั้งหน้า)
  useEffect(() => {
    const ul = listRef.current
    if (!open || !ul) return
    const top = PAD + active * ITEM_H
    const bottom = top + ITEM_H
    if (top - PAD < ul.scrollTop) ul.scrollTop = top - PAD
    else if (bottom + PAD > ul.scrollTop + ul.clientHeight) ul.scrollTop = bottom + PAD - ul.clientHeight
  }, [active, open, render])

  const move = (from: number, dir: 1 | -1) => {
    let i = from + dir
    while (i >= 0 && i < options.length && options[i].disabled) i += dir
    return i >= 0 && i < options.length ? i : from
  }

  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const last = options.length - 1
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        e.preventDefault()
        if (!open) openMenu()
        else setActive((a) => move(a, e.key === 'ArrowDown' ? 1 : -1))
        return
      }
      case 'Home':
      case 'End': {
        e.preventDefault()
        if (!open) openMenu()
        setActive(e.key === 'Home' ? firstEnabled : move(last + 1, -1))
        return
      }
      case 'Enter':
      case ' ': {
        // กำลังพิมพ์ค้นหาอยู่จริง (ยังไม่เว้นเกิน TYPEAHEAD_MS) ให้เว้นวรรคเป็นตัวอักษร
        // (เดิมเช็กแค่ typed.s ซึ่งไม่เคยถูกล้าง → หลังพิมพ์ค้นหาครั้งเดียว Space ใช้เปิด/เลือกไม่ได้อีกเลย)
        if (e.key === ' ' && typed.current.s && Date.now() - typed.current.t < TYPEAHEAD_MS) break
        e.preventDefault()
        if (open) choose(active)
        else openMenu()
        return
      }
      case 'Escape': {
        if (open) {
          e.preventDefault()
          e.stopPropagation() // ปิดแค่เมนู ไม่ให้ Modal ที่ครอบอยู่ปิดตาม
          closeMenu(true)
        }
        return
      }
      case 'Tab': {
        if (open) closeMenu()
        return
      }
    }
    // type-ahead: พิมพ์ตัวอักษรเพื่อกระโดดไปรายการที่ขึ้นต้นด้วยคำนั้น
    if (e.key.length === 1) {
      const now = Date.now()
      const tb = typed.current
      tb.s = now - tb.t > TYPEAHEAD_MS ? e.key.toLowerCase() : tb.s + e.key.toLowerCase()
      tb.t = now
      const start = tb.s.length === 1 ? active + 1 : active
      for (let k = 0; k < options.length; k++) {
        const i = (start + k) % options.length
        if (!options[i].disabled && options[i].label.toLowerCase().startsWith(tb.s)) {
          if (!open) openMenu()
          setActive(i)
          break
        }
      }
    }
  }

  const dy = pos?.up ? 6 : -6

  return (
    <div className={className}>
      <style>{SELECT_CSS}</style>
      {label && <span id={labelId} className="mb-1.5 block text-sm font-medium">{label}</span>}
      {name && <input type="hidden" name={name} value={value} />}

      {/* หน้าจอสัมผัส: ใช้ตัวเลือกของระบบ (ชีตล่าง/ตัวหมุนที่ผู้ใช้คุ้นมือ) แต่หน้าตาปุ่มเหมือนกัน */}
      <div className="relative hidden [@media(pointer:coarse)]:block">
        <select
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          aria-labelledby={label ? labelId : undefined}
          aria-label={label ? undefined : ariaLabel}
          className={`${FIELD} appearance-none border-text/20 pr-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--accent-text))] disabled:opacity-50`}
        >
          {options.map((o) => <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>)}
        </select>
        <Chevron className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-text/70" />
      </div>

      <div className="[@media(pointer:coarse)]:hidden">
        <button
          ref={btnRef}
          id={btnId}
          type="button"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={render ? listId : undefined}
          aria-activedescendant={open ? `${uid}-o${active}` : undefined}
          aria-labelledby={label ? `${labelId} ${btnId}` : undefined}
          aria-label={label ? undefined : ariaLabel}
          disabled={disabled}
          onClick={() => (open ? closeMenu() : openMenu())}
          onKeyDown={onKey}
          className={`${FIELD} flex touch-manipulation items-center gap-2.5 text-left transition-[border-color,box-shadow] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--accent-text))] disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none ${open ? 'border-text/60' : 'border-text/20 hover:border-text/40'}`}
        >
          {selected?.dot && <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full dot-${selected.dot}`} />}
          <span className={`min-w-0 flex-1 truncate ${selected ? '' : 'text-text/50'}`}>{selected?.label ?? placeholder ?? ''}</span>
          <Chevron className={`shrink-0 text-text/70 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {/* แผงตัวเลือก: ไม่ใช่ pill (รายการหลายแถว) ใช้ rounded-2xl 16px
          แถวข้างใน rounded-[10px] = 16 − padding 6 เป็นวงซ้อนที่ถูกต้องอยู่แล้ว */}
      {mounted && render && pos && createPortal(
        <div
          ref={popRef}
          data-closing={open ? undefined : ''}
          className="sel-pop fixed z-[10000] overflow-hidden rounded-2xl bg-surface shadow-[0_26px_60px_-22px_rgb(0_0_0/.65)] ring-1 ring-text/15"
          style={{
            left: pos.left,
            width: pos.width,
            ...(pos.up ? { bottom: pos.y } : { top: pos.y }),
            transformOrigin: pos.up ? 'bottom' : 'top',
            '--sel-dy': `${dy}px`,
            '--sel-max': `${pos.maxH}px`,
          } as CssVars}
        >
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            tabIndex={-1}
            aria-labelledby={label ? labelId : btnId}
            className="sel-scroll relative max-h-[var(--sel-max)] overflow-y-auto overscroll-contain p-1.5"
          >
            {/* แถบไฮไลต์ที่เลื่อนไหลตามแถวที่ชี้/เลือกด้วยคีย์บอร์ด (อยู่ก่อนรายการใน DOM จึงอยู่ใต้ตัวอักษร) */}
            <li
              role="presentation"
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-1.5 rounded-[10px] bg-text/[0.1] transition-transform duration-200 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none"
              style={{ top: PAD, height: ITEM_H, transform: `translateY(${active * ITEM_H}px)` }}
            />
            {options.map((o, i) => {
              const on = i === selIndex
              return (
                <li
                  key={o.value}
                  id={`${uid}-o${i}`}
                  role="option"
                  aria-selected={on}
                  aria-disabled={o.disabled || undefined}
                  data-i={i}
                  onMouseDown={(e) => e.preventDefault()} // ไม่ให้ปุ่มเสียโฟกัส
                  onPointerMove={() => { if (!o.disabled && active !== i) setActive(i) }}
                  onClick={() => choose(i)}
                  style={{ '--i': Math.min(i, 9), height: ITEM_H } as CssVars}
                  className={`sel-item relative flex cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 text-sm ${o.disabled ? 'cursor-not-allowed opacity-40' : ''} ${on ? 'font-semibold text-text' : 'text-text/85'}`}
                >
                  {o.dot && <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full dot-${o.dot}`} />}
                  <span className="min-w-0 flex-1 truncate">{o.label}</span>
                  {on && (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="sel-tick h-4 w-4 shrink-0 text-[rgb(var(--c-moss))]" aria-hidden="true">
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  )}
                </li>
              )
            })}
          </ul>
        </div>,
        document.body,
      )}
    </div>
  )
}