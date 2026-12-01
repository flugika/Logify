'use client'
import { useState, type CSSProperties, type PointerEvent } from 'react'

type Mood = { slug: string; token: string; name: string; pct: number; count: number }
type Props = {
    category?: { name: string; token: string }
    moods: Mood[]
    mostly: string // เช่น 'Writes mostly' / 'เขียนเรื่องแนว'
}

const R0 = 88 // รัศมีวงนอกสุด (viewBox 200)
const STEP = 12 // ระยะห่างระหว่างวง
const SW = 8 // ความหนาเส้น

const color = (token: string) => `rgb(var(--c-${token}))`

export function MoodPrint({ category, moods, mostly }: Props) {
    const [hover, setHover] = useState<string | null>(null)
    const [pinned, setPinned] = useState<string | null>(null)

    const focus = hover ?? pinned
    const current = moods.find((m) => m.slug === focus) ?? moods[0]

    // แต่ละวง: ความยาวส่วนโค้งตาม pct, จุดเริ่มต่อจากวงก่อนหน้า → เรียงเป็นเกลียว
    let cum = 0
    const rings = moods.map((m, i) => {
        const r = R0 - i * STEP
        const c = 2 * Math.PI * r
        const len = Math.max(1, (m.pct / 100) * c - SW) // หักหัวท้ายมนออก ไม่ให้วงชนกัน
        const rot = -90 + cum * 3.6 + ((SW / 2) / c) * 360
        cum += m.pct
        return { m, i, r: r.toFixed(2), c: c.toFixed(2), len: len.toFixed(2), rot: rot.toFixed(2) }
    })

    // พื้นที่ว่างตรงกลางวง (% ของความกว้างวง) ตามจำนวนวงที่มี: ใช้จำกัดความกว้างชื่อที่อยู่กลางวง
    const innerPct = Math.max(30, ((R0 - (moods.length - 1) * STEP - SW) * 2 / 200) * 100 - 4)
    // ชื่อยาว → ใช้ฟอนต์เล็กลง ไม่ให้ชนวงด้านใน
    const nameLen = current ? [...current.name].length : 0
    const nameSize = nameLen > 9 ? 'text-[9px] sm:text-[10px]' : nameLen > 7 ? 'text-[10px] sm:text-[11px]' : 'text-[11px] sm:text-xs'

    const bind = (slug: string) => ({
        onPointerEnter: (e: PointerEvent) => e.pointerType === 'mouse' && setHover(slug),
        onPointerLeave: () => setHover(null),
        onClick: () => setPinned(pinned === slug ? null : slug),
    })

    return (
        <section
            aria-label={category?.name}
            className="flex min-w-0 items-center gap-4 rounded-2xl bg-text/[0.06] p-4 ring-1 ring-text/10 sm:gap-6 sm:p-5"
        >
            <div className="relative aspect-square w-28 shrink-0 sm:w-32">
                {/* แสงเบลอหลังวง: เปลี่ยนสีตามอารมณ์ที่เลือก */}
                <span
                    aria-hidden
                    className="absolute inset-3 rounded-full opacity-25 blur-2xl transition-colors duration-500"
                    style={{ background: current ? color(current.token) : undefined }}
                />
                <svg viewBox="0 0 200 200" aria-hidden className="mp-orbit relative h-full w-full overflow-visible" data-focus={focus ? '' : undefined}>
                    {rings.map(({ m, r }) => (
                        <circle key={`t-${m.slug}`} cx="100" cy="100" r={r} fill="none" stroke="currentColor" strokeWidth={SW} className="text-text/[0.08]" />
                    ))}
                    {rings.map(({ m, i, r, c, len, rot }) => (
                        <circle
                            key={m.slug}
                            cx="100"
                            cy="100"
                            r={r}
                            fill="none"
                            stroke={color(m.token)}
                            strokeWidth={SW}
                            strokeLinecap="round"
                            strokeDasharray={`${len} ${c}`}
                            className="mp-ring"
                            data-on={focus === m.slug ? '' : undefined}
                            style={{
                                '--len': len,
                                '--c': color(m.token),
                                '--i': i,
                                transform: `rotate(${rot}deg)`,
                                transformOrigin: '50% 50%',
                                transformBox: 'view-box',
                            } as CSSProperties}
                            {...bind(m.slug)}
                        />
                    ))}
                </svg>
                {/* กลางวง: ชื่ออารมณ์ที่เลือก + สัดส่วน (เลข % เดี่ยวๆ ไม่บอกว่าเป็นของอะไร) */}
                {current && (
                    <p aria-live="polite" className="pointer-events-none absolute inset-0 grid place-items-center">
                        <span className="flex flex-col items-center text-center leading-tight" style={{ maxWidth: `${innerPct}%`, color: color(current.token) }}>
                            <span className={`w-full truncate font-serif font-bold ${nameSize}`}>{current.name}</span>
                            <span className="text-[10px] tabular-nums opacity-80 sm:text-[11px]">{current.pct}%</span>
                        </span>
                    </p>
                )}
            </div>

            <div className="min-w-0 flex-1 space-y-2">
                {category && (
                    <div className="min-w-0">
                        <p className="text-xs font-medium uppercase tracking-[0.14em] text-text/70">{mostly}</p>
                        <p className="mp-title truncate font-serif text-2xl font-bold leading-tight sm:text-3xl">{category.name}</p>
                    </div>
                )}

                {/* ความกว้างคอลัมน์จำกัด 14rem: ชื่อกับ % ไม่ห่างกันจนสายตาตามแถวไม่ทัน + เส้นประนำสายตา */}
                <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-x-6 gap-y-0.5">
                    {moods.map((m) => {
                        const on = focus === m.slug
                        return (
                            <li key={m.slug}>
                                <button
                                    type="button"
                                    aria-pressed={pinned === m.slug}
                                    onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(m.slug)}
                                    onPointerLeave={() => setHover(null)}
                                    onFocus={() => setHover(m.slug)}
                                    onBlur={() => setHover(null)}
                                    onClick={() => setPinned(pinned === m.slug ? null : m.slug)}
                                    className={`flex w-full touch-manipulation items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition-colors max-sm:min-h-10 ${on ? 'bg-text/10 text-text' : 'text-text/85 hover:bg-text/[0.06]'}`}
                                >
                                    <span aria-hidden className="h-3.5 w-3.5 shrink-0 rounded-full ring-2 ring-text/10" style={{ background: color(m.token), boxShadow: on ? `0 0 12px ${color(m.token)}` : undefined }} />
                                    <span className="min-w-0 truncate">{m.name}</span>
                                    <span aria-hidden className="h-px min-w-3 flex-1 border-b border-dotted border-text/25" />
                                    <span className="font-medium tabular-nums text-text/75">{m.pct}%</span>
                                </button>
                            </li>
                        )
                    })}
                </ul>
            </div>
        </section>
    )
}