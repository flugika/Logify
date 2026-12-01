'use client'
import { useEffect, useRef, useState, type DragEvent, type PointerEvent } from 'react'
import { BookCover } from './BookCover'

type Props = {
  title: string
  src: string | null
  busy: boolean
  /** ข้อความบนชิป (เพิ่มปก / เปลี่ยนปก) */
  chipLabel: string
  dropLabel: string
  busyLabel: string
  /** aria-label ของปุ่มที่ครอบทั้งปก */
  ariaLabel: string
  /** เพิ่มค่าทุกครั้งที่เลือกไฟล์ใหม่ → เล่นอนิเมชันปกวางลงที่ */
  landKey: number
  onChoose: () => void
  onFile: (file: File) => void
  className?: string
}

const isFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')

/** เวทีปกหนังสือ: เอียงตามเมาส์ + แสงสะท้อน + ลากรูปมาวางได้ (ทุกอย่างมีปุ่มคีย์บอร์ดสำรองอยู่แล้วในฟอร์ม) */
export function BookStage({ title, src, busy, chipLabel, dropLabel, busyLabel, ariaLabel, landKey, onChoose, onFile, className = '' }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const land = useRef<HTMLDivElement>(null)
  const canTilt = useRef(false)
  const [drag, setDrag] = useState(false)

  useEffect(() => {
    canTilt.current = window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches
  }, [])

  // ปกวางลงที่ครั้งเดียว ตอบการเลือกไฟล์ของผู้ใช้
  useEffect(() => {
    if (!landKey) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    land.current?.animate(
      [
        { transform: 'perspective(700px) translateY(-16px) rotateY(-28deg) scale(.95)', opacity: 0 },
        { transform: 'perspective(700px) none', opacity: 1 },
      ],
      { duration: 650, easing: 'cubic-bezier(.2,.8,.2,1)' },
    )
  }, [landKey])

  const move = (e: PointerEvent<HTMLDivElement>) => {
    const el = root.current
    if (!el || !canTilt.current || e.pointerType !== 'mouse') return
    const r = el.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width
    const y = (e.clientY - r.top) / r.height
    el.dataset.active = ''
    el.style.setProperty('--ry', `${((x - 0.5) * 14).toFixed(2)}deg`)
    el.style.setProperty('--rx', `${((0.5 - y) * 10).toFixed(2)}deg`)
    el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`)
    el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`)
  }

  const leave = () => {
    const el = root.current
    if (!el) return
    delete el.dataset.active
    for (const p of ['--rx', '--ry', '--mx', '--my']) el.style.removeProperty(p)
  }

  const over = (e: DragEvent<HTMLDivElement>) => {
    if (busy || !isFiles(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    setDrag(true)
  }
  const out = (e: DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false)
  }
  const drop = (e: DragEvent<HTMLDivElement>) => {
    if (!isFiles(e)) return
    e.preventDefault()
    setDrag(false)
    const f = e.dataTransfer.files?.[0]
    if (f && !busy) onFile(f)
  }

  return (
    <div
      ref={root}
      className={`bk3d ${className}`}
      data-cover={src ? '' : undefined}
      data-drag={drag ? '' : undefined}
      onPointerMove={move}
      onPointerLeave={leave}
      onDragEnter={over}
      onDragOver={over}
      onDragLeave={out}
      onDrop={drop}
    >
      <span className="bk3d-shadow" aria-hidden="true" />
      <div className="bk3d-tilt">
        <div ref={land} className="bk3d-land">
          <span className="bk3d-pages" aria-hidden="true" />
          <BookCover title={title} src={src} />
          <span className="bk3d-sheen" aria-hidden="true" />
          <span className="bk3d-chip" aria-hidden="true">
            <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
              <path d="M12 16V4M7 9l5-5 5 5M5 20h14" />
            </svg>
            <span className="min-w-0 truncate">{drag ? dropLabel : chipLabel}</span>
          </span>
          {busy && <span className="bk3d-busy" aria-hidden="true" />}
          <button type="button" className="bk3d-hit touch-manipulation" aria-label={ariaLabel} disabled={busy} onClick={onChoose} />
        </div>
      </div>
      <span className="bk3d-ring" aria-hidden="true" />
      <span className="sr-only" aria-live="polite">{busy ? busyLabel : ''}</span>
    </div>
  )
}
