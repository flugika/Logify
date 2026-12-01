'use client'
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { Tooltip } from '@/components/ui/Tooltip'
import { ColorPicker } from './ColorPicker'
import {
    BG_DEFAULT, BG_NEW, BG_STARTS, BG_TYPES, MAX_BG_ELEMENTS, bgExtent, bgNodes, cleanElement, slotColor,
    type BgColors, type BgElement, type BgSlot, type BgType,
} from '@/features/articles/lib/share/share-bg'
import { SHARE_PALETTES, customPalette, type ShareStyle } from '@/features/articles/lib/share/share-options'
import { SIZE } from '@/features/articles/lib/share/share-fit'
import { ShareT } from '@/lib/i18n/articles/share'

/**
 * สตูดิโอพื้นหลัง (Plus): พาเลตต์ → สีพื้น/แสง → ชุดสำเร็จรูป → ลากวางองค์ประกอบบนภาพตัวอย่าง
 * ภาพตัวอย่างวาดจาก bgNodes() ตัวเดียวกับที่ server ใช้เรนเดอร์ จึงตรงกับไฟล์ที่ดาวน์โหลดเป๊ะ ๆ (ไม่ต้องรอเรนเดอร์)
 */
const ring = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--text))] focus-visible:ring-offset-2 focus-visible:ring-offset-[rgb(var(--bg))]'
const toHex = (rgb: string) => rgb.split(',').map((v) => Number(v).toString(16).padStart(2, '0')).join('').toUpperCase()
const S = (x: Record<string, string | number>) => x as CSSProperties

type Patch = Partial<ShareStyle>
type Props = { style: ShareStyle; onChange: (p: Patch) => void; t: ShareT }

/** องค์ประกอบ → ภาพ (วาดที่ขนาดการ์ดจริงแล้วย่อด้วย transform) */
function Composition({ items, colors, bg, kind, children, overlay }: { items: readonly BgElement[]; colors: BgColors; bg: string; kind: ShareStyle['kind']; children?: ReactNode; overlay?: ReactNode }) {
    const [W, H] = SIZE[kind]
    const box = useRef<HTMLDivElement>(null)
    const [k, setK] = useState(0.3)
    useEffect(() => {
        const el = box.current
        if (!el) return
        const ro = new ResizeObserver(() => setK(el.clientWidth / W))
        ro.observe(el); setK(el.clientWidth / W)
        return () => ro.disconnect()
    }, [W])
    const base = Math.min(W, H)
    const ink = colors.ink
    return (
        <div ref={box} className="relative w-full rounded-[inherit]" style={{ aspectRatio: `${W} / ${H}` }}>
            {/* ภาพถูกตัดขอบตามกรอบ ส่วนจุดจับ (children) อยู่นอกกรอบตัด จึงไม่โดนตัดครึ่งเมื่ออยู่ที่ขอบการ์ด */}
            <div aria-hidden className="absolute inset-0 overflow-hidden rounded-[inherit]" style={{ background: `rgb(${bg})` }}>
                <div style={{ position: 'absolute', left: 0, top: 0, width: W, height: H, transform: `scale(${k})`, transformOrigin: '0 0' }}>
                    {bgNodes(items, W, H, colors).map((n) => <div key={n.key} style={S(n.style)} />)}
                    {/* แถบข้อความจำลอง ไว้ดูว่าพื้นหลังกวนการอ่านไหม */}
                    <div style={{ position: 'absolute', left: Math.round(base * 0.085), top: Math.round(H * 0.36), display: 'flex', flexDirection: 'column', gap: Math.round(base * 0.03) }}>
                        {[0.62, 0.54, 0.34].map((w, i) => <div key={i} style={{ width: Math.round(W * w), height: Math.round(base * 0.034), borderRadius: 9999, background: `rgba(${ink},.78)` }} />)}
                    </div>
                </div>
                {overlay}
            </div>
            {children}
        </div>
    )
}

export function ShareBgStudio({ style, onChange, t }: Props) {
    const p = t.plusT
    const pal = customPalette(style.bc, style.bp, style.g1, style.g2)
    const colors: BgColors = { g1: pal.g1, g2: pal.g2, ink: pal.light ? '32,39,52' : '248,234,220' }
    const items = style.bx.length ? style.bx : BG_DEFAULT
    const [sel, setSel] = useState(0)
    const [adding, setAdding] = useState(false)
    const [picking, setPicking] = useState<null | 'bc' | 'g1' | 'g2'>(null)
    const at = Math.min(sel, items.length - 1)
    const cur = items[at]
    const [W, H] = SIZE[style.kind]
    const stageRef = useRef<HTMLDivElement>(null)
    /** กำลังลากอยู่: ชิ้นไหน / pointer ไหน / ระยะที่จับห่างจากจุดศูนย์กลาง (% ของการ์ด) */
    const drag = useRef<{ i: number; id: number; dx: number; dy: number } | null>(null)

    const set = (next: BgElement[]) => onChange({ bx: next.slice(0, MAX_BG_ELEMENTS).map(cleanElement) })
    const patch = (i: number, d: Partial<BgElement>) => set(items.map((e, k) => (k === i ? { ...e, ...d } : e)))
    const move = (i: number, to: number) => {
        if (to < 0 || to >= items.length) return
        const next = [...items]
        const [x] = next.splice(i, 1)
        next.splice(to, 0, x)
        set(next); setSel(to)
    }
    const remove = (i: number) => { if (items.length > 1) { set(items.filter((_, k) => k !== i)); setSel(Math.max(0, i - 1)) } }
    const add = (tp: BgType) => { if (items.length < MAX_BG_ELEMENTS) { set([...items, BG_NEW[tp]]); setSel(items.length); setAdding(false) } }

    const pct = (e: PointerEvent<HTMLElement>) => {
        const r = stageRef.current?.getBoundingClientRect()
        if (!r || !r.width || !r.height) return null
        return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 }
    }
    const onDown = (e: PointerEvent<HTMLButtonElement>, i: number) => {
        const at0 = pct(e)
        e.currentTarget.setPointerCapture(e.pointerId)
        // เก็บระยะที่จับไว้ จุดจึงไม่กระโดดมาอยู่ใต้เมาส์ทันที
        drag.current = { i, id: e.pointerId, dx: at0 ? items[i].x - at0.x : 0, dy: at0 ? items[i].y - at0.y : 0 }
        setSel(i)
    }
    const onMove = (e: PointerEvent<HTMLButtonElement>) => {
        const d = drag.current
        if (!d || d.id !== e.pointerId) return
        if (!e.buttons) { drag.current = null; return } // ปล่อยเมาส์นอกกรอบแล้วไม่ได้รับ pointerup → เลิกลากเอง ไม่งั้นจุดจะตามเมาส์ไปเฉย ๆ
        const at1 = pct(e)
        if (at1) patch(d.i, { x: at1.x + d.dx, y: at1.y + d.dy })
    }
    const endDrag = () => { drag.current = null }
    const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
        const d = e.shiftKey ? 5 : 1
        const m: Record<string, [number, number]> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }
        const v = m[e.key]
        if (!v) return
        e.preventDefault()
        patch(i, { x: items[i].x + v[0], y: items[i].y + v[1] })
    }

    const swatches = [...new Set([style.bc.toUpperCase(), toHex(pal.g1), toHex(pal.g2), ...SHARE_PALETTES.flatMap((x) => [x.g1, x.g2, x.bg])])].slice(0, 14)
    const fields = [
        { id: 'bc' as const, label: p.base, hex: style.bc.toUpperCase(), auto: false, set: (v: string) => onChange({ bc: v, bp: '' }) },
        { id: 'g1' as const, label: p.light1, hex: toHex(pal.g1), auto: !style.g1, set: (v: string) => onChange({ g1: v, bp: '' }), reset: () => onChange({ g1: '' }) },
        { id: 'g2' as const, label: p.light2, hex: toHex(pal.g2), auto: !style.g2, set: (v: string) => onChange({ g2: v, bp: '' }), reset: () => onChange({ g2: '' }) },
    ]
    const pf = fields.find((f) => f.id === picking)

    // กรอบเส้นประของชิ้นที่เลือก: บอกว่าขยายแล้วจะไปถึงไหน (ไม่ต้องเดาจากภาพที่จางหาย)
    const ext = cur ? bgExtent(cur, W, H) : null
    const outline = cur && ext && (
        <div aria-hidden className="pointer-events-none absolute inset-0">
            <div className={`absolute -translate-x-1/2 -translate-y-1/2 border border-dashed border-white/80 shadow-[0_0_0_1px_rgba(0,0,0,.35)] ${ext.round ? 'rounded-full' : 'rounded-[3px]'}`}
                style={{ left: `${cur.x}%`, top: `${cur.y}%`, width: `${(ext.w / W) * 100}%`, height: `${(ext.h / H) * 100}%` }} />
        </div>
    )

    return (
        <div className="mt-3 space-y-3 rounded-[32px] border border-text/15 p-3">
            {/* พาเลตต์สำเร็จรูป */}
            <Card title={t.palettes}>
                <div className="grid grid-cols-4 gap-2.5">
                    {SHARE_PALETTES.map((pl) => {
                        const on = style.bp === pl.id && style.bc.toUpperCase() === pl.bg && !style.g1 && !style.g2
                        const c = customPalette(pl.bg, pl.id)
                        const name = t.paletteNames[pl.id] ?? pl.id
                        return (
                            <Tooltip key={pl.id} content={name} describe={false} portal className="flex">
                                <button type="button" aria-pressed={on} aria-label={name}
                                    onClick={() => onChange({ bc: pl.bg, bp: pl.id, g1: '', g2: '' })}
                                    className={`relative h-9 w-full touch-manipulation overflow-hidden rounded-[8px] transition-shadow ${ring} ${on ? 'shadow-[0_0_0_2px_rgb(var(--bg)),0_0_0_4px_rgb(var(--text))]' : 'shadow-[0_0_0_1px_rgb(var(--text)/.2)] hover:shadow-[0_0_0_1px_rgb(var(--text)/.5)]'}`}
                                    style={{ background: `radial-gradient(70% 90% at 8% 0%, rgba(${c.g1},.7), transparent 70%), radial-gradient(60% 80% at 100% 90%, rgba(${c.g2},.6), transparent 70%), rgb(${c.bg})` }}>
                                    {on && <span className="absolute inset-0 grid place-items-center" style={{ color: c.light ? '#1f2734' : '#fff' }}><Tick /></span>}
                                </button>
                            </Tooltip>
                        )
                    })}
                </div>
            </Card>

            {/* สีเอง: พื้น + แสง 1 + แสง 2 (กดเพื่อเปิดตัวเลือกสี) */}
            <Card>
                <div className="grid grid-cols-3 gap-2.5">
                    {fields.map((f) => (
                        <div key={f.id} className="min-w-0">
                            <div className="mb-1 flex h-4 items-center justify-between gap-1 text-[11px] text-text/70">
                                <span className="truncate">{f.label}</span>
                                {'reset' in f && f.reset && !f.auto && <button type="button" onClick={f.reset} className="touch-manipulation rounded-[4px] px-1 underline underline-offset-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--text))]">{p.auto}</button>}
                            </div>
                            <button type="button" aria-expanded={picking === f.id} aria-label={`${f.label} #${f.hex}`} onClick={() => setPicking(picking === f.id ? null : f.id)}
                                className={`flex h-9 w-full touch-manipulation items-center gap-2 rounded-[8px] px-1.5 text-left transition-colors ${ring} ${picking === f.id ? 'bg-text/[0.14] shadow-[0_0_0_1px_rgb(var(--text)/.5)]' : 'bg-text/[0.07] shadow-[0_0_0_1px_rgb(var(--text)/.18)] hover:bg-text/[0.12]'}`}>
                                <i aria-hidden className="block h-6 w-6 shrink-0 rounded-[6px] shadow-[0_0_0_1px_rgba(0,0,0,.25)]" style={{ background: `#${f.hex}` }} />
                                <span className={`truncate text-[11px] tabular-nums text-text/75 ${f.auto ? "" : "font-mono uppercase"}`}>{f.auto ? p.auto : `#${f.hex}`}</span>
                            </button>
                        </div>
                    ))}
                </div>
                {pf && (
                    <div className="mt-3 border-t border-text/10 pt-3">
                        <ColorPicker key={pf.id} value={pf.hex} onChange={pf.set} swatches={swatches} p={p} />
                        <div className="mt-3 flex justify-end">
                            <button type="button" onClick={() => setPicking(null)} className={`touch-manipulation rounded-[8px] bg-text/[0.09] px-3 py-1.5 text-xs font-medium transition-colors hover:bg-text/[0.18] ${ring}`}>{p.pickerDone}</button>
                        </div>
                    </div>
                )}
            </Card>

            {/* ชุดสำเร็จรูป */}
            <Card title={p.starts}>
                <div className="grid grid-cols-3 gap-2.5">
                    {BG_STARTS.map((st) => {
                        const on = JSON.stringify(items) === JSON.stringify(st.items)
                        return (
                            <button key={st.id} type="button" aria-pressed={on} onClick={() => { set(st.items); setSel(0) }}
                                className={`touch-manipulation overflow-hidden rounded-[8px] text-[11px] font-medium transition-shadow ${ring} ${on ? 'shadow-[0_0_0_2px_rgb(var(--bg)),0_0_0_4px_rgb(var(--text))]' : 'shadow-[0_0_0_1px_rgb(var(--text)/.2)] hover:shadow-[0_0_0_1px_rgb(var(--text)/.5)]'}`}>
                                <Composition items={st.items} colors={colors} bg={pal.bg} kind="l43" />
                                <span className="block bg-text/[0.08] px-1 py-1.5">{p.startNames[st.id] ?? st.id}</span>
                            </button>
                        )
                    })}
                </div>
            </Card>

            {/* สตูดิโอ: ลากวางบนภาพตัวอย่าง */}
            <Card title={p.studio} hint={p.studioHint}>
                <div ref={stageRef} className="relative mx-auto w-full max-w-[22rem] rounded-[8px] shadow-[0_0_0_1px_rgb(var(--text)/.2)]" role="group" aria-label={p.stage}>
                    <Composition items={items} colors={colors} bg={pal.bg} kind={style.kind} overlay={outline}>
                        {items.map((e, i) => (
                            <button key={i} type="button" aria-label={`${p.stageItem} ${i + 1}: ${p.types[e.t]}`} aria-pressed={i === at}
                                onPointerDown={(ev) => onDown(ev, i)} onPointerMove={onMove} onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}
                                onKeyDown={(ev) => onKey(ev, i)} onFocus={() => setSel(i)}
                                className={`absolute grid h-6 w-6 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none place-items-center rounded-full text-[10px] font-bold tabular-nums active:cursor-grabbing ${ring} ${i === at ? 'z-20 bg-white text-black shadow-[0_0_0_2px_rgba(0,0,0,.55),0_2px_8px_rgba(0,0,0,.5)]' : 'z-10 bg-black/55 text-white shadow-[0_0_0_1.5px_rgba(255,255,255,.7)]'}`}
                                style={{ left: `${e.x}%`, top: `${e.y}%` }}>
                                {i + 1}
                            </button>
                        ))}
                    </Composition>
                </div>
            </Card>

            {/* รายการองค์ประกอบ + ตัวแก้ */}
            <Card>
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={p.element}>
                    {items.map((e, i) => (
                        <button key={i} type="button" aria-pressed={i === at} onClick={() => setSel(i)}
                            className={`touch-manipulation rounded-[8px] px-2 py-1 text-xs font-medium tabular-nums transition-colors ${ring} ${i === at ? 'bg-text text-[rgb(var(--bg))]' : 'bg-text/[0.09] text-text/80 hover:bg-text/[0.18]'}`}>
                            {i + 1} {p.types[e.t]}
                        </button>
                    ))}
                    <Tooltip content={items.length >= MAX_BG_ELEMENTS ? p.maxElements : undefined} portal>
                        <button type="button" disabled={items.length >= MAX_BG_ELEMENTS} aria-expanded={adding} onClick={() => setAdding((v) => !v)}
                            className={`touch-manipulation rounded-[8px] border border-dashed border-text/40 px-2 py-1 text-xs font-medium transition-colors hover:border-text/80 disabled:cursor-not-allowed disabled:opacity-40 ${ring}`}>
                            + {p.add}
                        </button>
                    </Tooltip>
                </div>
                {adding && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                        {BG_TYPES.map((tp) => (
                            <button key={tp} type="button" onClick={() => add(tp)} className={`touch-manipulation rounded-[8px] bg-text/[0.09] px-2 py-1 text-xs transition-colors hover:bg-text/[0.18] ${ring}`}>{p.types[tp]}</button>
                        ))}
                    </div>
                )}

                {cur && (
                    <div className="mt-3 space-y-3 border-t border-text/10 pt-3">
                        <div role="group" aria-label={p.element} className="flex flex-wrap gap-1">
                            {BG_TYPES.map((tp) => (
                                <button key={tp} type="button" aria-pressed={cur.t === tp} onClick={() => patch(at, { t: tp })}
                                    className={`touch-manipulation rounded-[8px] px-2 py-1 text-xs font-medium transition-colors ${ring} ${cur.t === tp ? 'bg-text text-[rgb(var(--bg))]' : 'text-text/70 hover:bg-text/[0.12]'}`}>{p.types[tp]}</button>
                            ))}
                        </div>
                        <Range label={p.size} min={5} max={150} value={cur.s} onChange={(v) => patch(at, { s: v })} />
                        <Range label={p.strength} min={5} max={100} value={cur.o} onChange={(v) => patch(at, { o: v })} />
                        <div>
                            <div className="mb-1.5 text-xs text-text/70">{p.colorSlot}</div>
                            <div role="group" aria-label={p.colorSlot} className="grid grid-cols-4 gap-1.5">
                                {([0, 1, 2, 3] as BgSlot[]).map((sl) => (
                                    <button key={sl} type="button" aria-pressed={cur.c === sl} onClick={() => patch(at, { c: sl })}
                                        className={`touch-manipulation flex items-center justify-center gap-1.5 rounded-[8px] px-1.5 py-1.5 text-[11px] font-medium transition-colors ${ring} ${cur.c === sl ? 'bg-text text-[rgb(var(--bg))]' : 'bg-text/[0.09] text-text/80 hover:bg-text/[0.18]'}`}>
                                        <i aria-hidden className="block h-3 w-3 shrink-0 rounded-full ring-1 ring-black/25" style={{ background: `rgb(${slotColor(sl, colors)})` }} />
                                        <span className="truncate">{p.slots[sl]}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div className="flex gap-1.5">
                            <IconBtn label={p.moveUp} disabled={at >= items.length - 1} onClick={() => move(at, at + 1)} d="M12 19V5M6 11l6-6 6 6" />
                            <IconBtn label={p.moveDown} disabled={at <= 0} onClick={() => move(at, at - 1)} d="M12 5v14M6 13l6 6 6-6" />
                            <IconBtn label={p.remove} disabled={items.length <= 1} onClick={() => remove(at)} d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" danger />
                        </div>
                    </div>
                )}
            </Card>
        </div>
    )
}

/** การ์ดย่อยในสตูดิโอ: กล่องนอก 32 = การ์ด 20 + ช่องไฟ 12 · การ์ด 20 = ปุ่ม/ภาพ 8 + ช่องไฟ 12 */
function Card({ title, hint, children }: { title?: string; hint?: string; children: ReactNode }) {
    return (
        <section className="rounded-[20px] bg-text/[0.05] p-3">
            {title && <h4 className={`${hint ? 'mb-0.5' : 'mb-2'} text-xs font-medium text-text/70`}>{title}</h4>}
            {hint && <p className="mb-2 text-xs text-text/60">{hint}</p>}
            {children}
        </section>
    )
}

function Range({ label, min, max, value, onChange }: { label: string; min: number; max: number; value: number; onChange: (v: number) => void }) {
    return (
        <label className="flex items-center gap-3 text-xs">
            <span className="w-14 shrink-0 text-text/70">{label}</span>
            <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))}
                className="h-1.5 flex-1 cursor-pointer touch-manipulation appearance-none rounded-full bg-text/20 accent-[rgb(var(--primary))]" />
            <span className="w-8 shrink-0 text-right tabular-nums text-text/70">{value}</span>
        </label>
    )
}

function IconBtn({ label, d, onClick, disabled, danger }: { label: string; d: string; onClick: () => void; disabled?: boolean; danger?: boolean }) {
    return (
        <Tooltip content={label} describe={false} portal>
            <button type="button" aria-label={label} onClick={onClick} disabled={disabled}
                className={`grid h-8 w-8 touch-manipulation place-items-center rounded-[8px] bg-text/[0.09] transition-colors hover:bg-text/[0.18] disabled:cursor-not-allowed disabled:opacity-35 ${danger ? 'text-[rgb(var(--danger-text))]' : ''} ${ring}`}>
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
            </button>
        </Tooltip>
    )
}

const Tick = () => <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m2.5 6.3 2.4 2.4 4.6-5" /></svg>
