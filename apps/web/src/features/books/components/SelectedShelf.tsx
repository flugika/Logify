'use client'
import { useRef, type CSSProperties, type PointerEvent } from 'react'
import type { BookOption } from '../types'

/**
 * ชั้นหนังสือที่เลือก (ใช้ในฟอร์มเขียนเท่านั้น) — "เล่มจริงบนแท่นแสง"
 * ไม่เกี่ยวกับ BookShelf ของโปรไฟล์ (คนละไฟล์ คนละหน้าที่)
 * - เล่ม 3D มีความหนา เอียงตามเมาส์ + แสงสะท้อนผิวปก
 * - แสงสีปกเบลอเต็มชั้น (สลับตามเล่มที่ชี้) + เงาสะท้อนบนแท่น
 * - แถบควบคุม ◀ ✕ ▶ โผล่ใต้เล่มตอน hover/โฟกัส (ทัช = แสดงตลอด)
 * - ช่องว่างเป็นกรอบประ กดแล้วโฟกัสช่องค้นหา
 * สไตล์: book-shelf.css (วางต่อท้าย globals.css) · สีอ่านจาก --pm/--pm2 ที่ BookPicker ตั้ง
 */

type Labels = { shelf: string; remove: string; earlier: string; later: string; add: string; order: (n: number) => string }

const ico = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const

function tilt(e: PointerEvent<HTMLElement>) {
    if (e.pointerType !== 'mouse') return
    const el = e.currentTarget
    const r = el.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width
    const y = (e.clientY - r.top) / r.height
    el.style.setProperty('--rx', `${((0.5 - y) * 14).toFixed(2)}deg`)
    el.style.setProperty('--ry', `${((x - 0.5) * 16).toFixed(2)}deg`)
    el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`)
    el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`)
}
function untilt(e: PointerEvent<HTMLElement>) {
    const s = e.currentTarget.style
    for (const k of ['--rx', '--ry', '--mx', '--my']) s.removeProperty(k)
}

export function SelectedShelf({ books, max, labels, onRemove, onMove, onAdd }: {
    books: BookOption[]; max: number; labels: Labels
    onRemove: (id: string) => void
    onMove: (from: number, to: number) => void
    onAdd: () => void
}) {
    const stage = useRef<HTMLDivElement>(null)
    const empty = Math.max(0, max - books.length)

    const focusBook = (i: number | null) => {
        if (i === null) stage.current?.removeAttribute('data-hover')
        else stage.current?.setAttribute('data-hover', String(i))
    }

    return (
        <div ref={stage} className="bs" style={{ '--n': max } as CSSProperties} data-full={books.length >= max ? '' : undefined}>
            <div className="bs-aura" aria-hidden="true">
                {books.map((b, i) => b.cover_path && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={b.id} src={b.cover_path} alt="" width={48} height={72} decoding="async" data-i={i} />
                ))}
            </div>

            <div className="bs-pips" role="img" aria-label={`${books.length}/${max}`}>
                {Array.from({ length: max }, (_, i) => <i key={i} data-on={i < books.length ? '' : undefined} />)}
            </div>

            <ol className="bs-row" aria-label={labels.shelf}>
                {books.map((b, i) => (
                    <li
                        key={b.id}
                        className="bs-slot"
                        style={{ '--i': i } as CSSProperties}
                        onPointerEnter={() => focusBook(i)}
                        onPointerLeave={() => focusBook(null)}
                        onFocus={() => focusBook(i)}
                        onBlur={() => focusBook(null)}
                    >
                        <div className="bs-book" onPointerMove={tilt} onPointerLeave={untilt}>
                            <div className="bs-obj">
                                <span className="bs-pages" aria-hidden="true" />
                                <span className="bs-face">
                                    {b.cover_path ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img src={b.cover_path} alt="" width={96} height={144} decoding="async" />
                                    ) : (
                                        <svg {...ico} strokeWidth={1.6} className="bs-noimg"><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5v-15Z" /><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3" /></svg>
                                    )}
                                    <span className="bs-sheen" aria-hidden="true" />
                                    <span className="bs-order" aria-label={labels.order(i + 1)}>{i + 1}</span>
                                </span>
                            </div>
                            {b.cover_path && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img className="bs-reflect" src={b.cover_path} alt="" aria-hidden="true" width={48} height={72} decoding="async" />
                            )}
                        </div>

                        <p className="bs-title">{b.title}</p>

                        <div className="bs-bar" role="group" aria-label={b.title}>
                            <button type="button" disabled={i === 0} aria-label={`${labels.earlier}: ${b.title}`} onClick={() => onMove(i, i - 1)}>
                                <svg {...ico}><path d="m15 6-6 6 6 6" /></svg>
                            </button>
                            <button type="button" data-danger="" aria-label={`${labels.remove}: ${b.title}`} onClick={() => onRemove(b.id)}>
                                <svg {...ico}><path d="M6 6l12 12M18 6 6 18" /></svg>
                            </button>
                            <button type="button" disabled={i === books.length - 1} aria-label={`${labels.later}: ${b.title}`} onClick={() => onMove(i, i + 1)}>
                                <svg {...ico}><path d="m9 6 6 6-6 6" /></svg>
                            </button>
                        </div>
                    </li>
                ))}

                {Array.from({ length: empty }, (_, k) => (
                    <li key={`e${k}`} className="bs-slot">
                        <button type="button" className="bs-empty" aria-label={labels.add} onClick={onAdd}>
                            <svg {...ico} strokeWidth={2}><path d="M12 5v14M5 12h14" /></svg>
                        </button>
                    </li>
                ))}
            </ol>

        </div>
    )
}