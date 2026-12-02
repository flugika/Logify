'use client'
/* eslint-disable @next/next/no-img-element */
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'
import { Icon } from '@/components/ui/Icon'
import { DROPCAP_MIN, dropCapLen } from '@/lib/drop-cap'
import { selectionHash, type Run, type ShareKind, type ShareUnit } from '@/features/articles/lib/share/share-units'
import {
    ARTICLE_CARD_V, DEFAULT_STYLE, ogQuery, KIND_META, PLUS_LAYOUTS, SHARE_LAYOUTS, customPalette, defaultRange, fitRange, gapsOf, makeFits, makePartFits, partialStart, pickUnits, rangeFill, segCount, segsFit, segsOf, toQuery, toggleRow, toggleRowMulti, toggleSentence,
    type Range, type ShareLayout, type ShareOptions, type ShareStyle,
} from '@/features/articles/lib/share/share-options'
import { createShareLink } from '@/features/articles/lib/share/share-actions'
import type { ShareEntitlements } from '@/features/articles/lib/share/share-entitlement'
import { fillOf, planFit, SIZE_STEPS } from '@/features/articles/lib/share/share-fit'
import { Tooltip } from '@/components/ui/Tooltip'
import { SharePlusBadge } from './SharePlusBadge'
import { ShareCardLoader } from './ShareCardLoader'
import { ShareBgStudio } from './ShareBgStudio'
import { SharePresets } from './SharePresets'
import { ShareT } from '@/lib/i18n/articles/share'

type Props = {
    open: boolean
    onClose: () => void
    slug: string
    url: string
    title: string
    author: string
    units: ShareUnit[]
    locale: string
    t: ShareT
    hasMusic?: boolean
    plus: ShareEntitlements // สิทธิ์ Plus ของผู้ใช้ (พื้นหลัง/หลายช่วง/layout/2×/พรีเซ็ต)
    loggedIn?: boolean
    onTrack?: (action: 'link' | 'card_share' | 'download', meta?: { kind?: string; layout?: string }) => void
}

const cardUrl = (slug: string, o: ShareOptions, extra = '') =>
    `/api/article-card/${encodeURIComponent(slug)}?${toQuery(o)}&v=${ARTICLE_CARD_V}${extra}`

/* ---------- แสดงบล็อกด้วยคลาสเดียวกับ StoryRenderer ---------- */
const tk = (v?: string) => (v && /^[a-z]{2,12}$/.test(v) ? v : 'accent')

function runEl(r: Run, k: string, first: boolean, drop: boolean): ReactNode {
    let out: ReactNode = r.t
    if (drop && first) {
        const len = dropCapLen(r.t)
        out = <><span className="dc-first">{r.t.slice(0, len)}</span>{r.t.slice(len)}</>
    }
    if (r.b) out = <strong>{out}</strong>
    if (r.i) out = <em>{out}</em>
    if (r.s) out = <s>{out}</s>
    if (r.c) out = <span data-token={tk(r.c)} className={`c-${tk(r.c)}`}>{out}</span>
    if (r.h) out = <mark data-token={tk(r.h)} className={`hl hl-${tk(r.h)}`}>{out}</mark>
    return <span key={k} style={{ display: 'contents' }}>{out}</span>
}

function blockEl(u: ShareUnit): ReactNode {
    const dc = u.kind === 'paragraph' && !!u.dropcap && u.n >= DROPCAP_MIN
    const kids = u.runs.flatMap((r, i) =>
        r.t.split('\n').flatMap((part, j) => [
            ...(j > 0 ? [<br key={`br${i}.${j}`} />] : []),
            ...(part ? [runEl({ ...r, t: part }, `${i}.${j}`, i === 0 && j === 0, dc)] : []),
        ]))
    switch (u.kind) {
        case 'heading': { const H = u.level === 3 ? 'h3' : 'h2'; return <H data-align={u.align}>{kids}</H> }
        case 'dialogue': return <div data-dialogue="" className="dialogue">{kids}</div>
        case 'pullQuote': return <div data-block="pullQuote" className="pullquote">{kids}</div>
        case 'letter': return <div data-block="letter" className="letter">{kids}</div>
        case 'verse': return <div data-block="verse" className="verse">{kids}</div>
        case 'chat': return <div data-block="chat" data-side={u.side ?? 'in'} className="chat">{kids}</div>
        default: return <p data-align={u.align} data-dropcap={u.dropcap ? '' : undefined} className={dc ? 'dc-on' : undefined}>{kids}</p>
    }
}

/* ---------- ไอคอนชนิดบล็อก + format ---------- */
const KIND_PATH: Record<ShareKind, string> = {
    paragraph: 'M4 6h16M4 11h16M4 16h10',
    heading: 'M7 19 12 5l5 14M9 14h6',
    dialogue: 'M7 17c-2 0-3-1-3-3 0-3 2-5 5-6M17 17c-2 0-3-1-3-3 0-3 2-5 5-6',
    pullQuote: 'M5 5v14M10 8h9M10 12h9M10 16h5',
    letter: 'M3 6h18v12H3zM3 7l9 6 9-6',
    chat: 'M5 5h14v10h-9l-5 4z',
    verse: 'M9 18V5l10-2v13M9 18a3 3 0 1 1-3-3M19 16a3 3 0 1 1-3-3',
}
const CHIP = 'inline-flex h-5 min-w-5 items-center justify-center rounded-[6px] bg-text/10 px-1 text-[11px] font-bold leading-none text-text/80'

function Badges({ u, t, vertical }: { u: ShareUnit; t: ShareT; vertical?: boolean }) {
    const f = { b: false, i: false, s: false }
    const colors = new Set<string>()
    const marks = new Set<string>()
    for (const r of u.runs) {
        if (r.b) f.b = true
        if (r.i) f.i = true
        if (r.s) f.s = true
        if (r.c) colors.add(tk(r.c))
        if (r.h) marks.add(tk(r.h))
    }
    const chip = (key: string, label: string, child: ReactNode) => (
        <Tooltip key={key} content={label} describe={false} portal><span className={CHIP} role="img" aria-label={label}>{child}</span></Tooltip>
    )
    return (
        <span className={`flex gap-1 ${vertical ? 'flex-col items-center' : 'flex-wrap items-center'}`}>
            {u.kind !== 'paragraph' && chip('k', t.kinds[u.kind], (
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={KIND_PATH[u.kind]} /></svg>
            ))}
            {f.b && chip('b', t.marks.bold, 'B')}
            {f.i && chip('i', t.marks.italic, <i className="font-serif">I</i>)}
            {f.s && chip('s', t.marks.strike, <s>S</s>)}
            {colors.size > 0 && chip('c', t.marks.color, (
                <span className="flex -space-x-1" aria-hidden>
                    {[...colors].slice(0, 3).map((c) => <i key={c} className="block h-2.5 w-2.5 rounded-full ring-1 ring-surface" style={{ background: `rgb(var(--c-${c}))` }} />)}
                </span>
            ))}
            {marks.size > 0 && chip('h', t.marks.highlight, (
                <span className="flex -space-x-1" aria-hidden>
                    {[...marks].slice(0, 3).map((c) => <i key={c} className="block h-2.5 w-3 rounded-[2px] ring-1 ring-surface" style={{ background: `rgb(var(--c-${c}) / .65)` }} />)}
                </span>
            ))}
            {u.dropcap && u.n >= DROPCAP_MIN && chip('d', t.marks.dropcap, <span className="font-serif text-[13px]">A</span>)}
        </span>
    )
}

// ทำให้บล็อกตกแต่งหนัก ๆ (บทพูด จดหมาย กลอน) กะทัดรัดในตัวเลือก — รูปทรงเดิม แต่ไม่กินที่
const PICK_CSS = `
.share-pick .pick-body{font-size:1rem;line-height:1.7}
.share-pick .pick-body>*{margin:0}
.share-pick .pick-body.is-long{max-height:7.25rem;overflow:hidden;-webkit-mask-image:linear-gradient(#000 68%,transparent);mask-image:linear-gradient(#000 68%,transparent)}
.share-pick h2{font-size:1.4rem;line-height:1.35}
.share-pick h2::after{margin-top:.35rem}
.share-pick h3{font-size:1.1rem}
.share-pick .dialogue{margin:.1rem auto;padding:0 .5rem}
.share-pick .dialogue::before,.share-pick .dialogue::after{height:1.7rem;font-size:2.4rem;background:linear-gradient(currentColor,currentColor) left .9rem/calc(50% - 1.5rem) 2px no-repeat,linear-gradient(currentColor,currentColor) right .9rem/calc(50% - 1.5rem) 2px no-repeat}
.share-pick .dialogue::before{margin-bottom:0}
.share-pick .dialogue::after{margin-top:0}
.share-pick .pullquote{font-size:1.2rem;padding:.1rem 0 .1rem 1rem}
.share-pick .letter{margin:.6rem 0 .2rem;transform:none}
.share-pick .letter::after{top:-.5rem;height:.9rem;width:3.5rem}
.share-pick .verse{margin:.1rem auto}
.share-pick .chat{max-width:90%}
@media (prefers-reduced-motion:reduce){.share-pick *{transition:none!important}}
`

// เนื้อหาแถว: render ใหม่เฉพาะเมื่อ unit/มุมมองเปลี่ยน — ไม่ใช่ทุกครั้งที่ busy/shown/range เปลี่ยน (เดิมบทความยาวถูกวาดทั้งรายการซ้ำทุกพรีวิว)
const RowBadges = memo(Badges)
const RowBody = memo(function RowBody({ u, rich }: { u: ShareUnit; rich: boolean }) {
    return rich ? (
        <div className={`story story-read pick-body ${u.n > 170 || u.kind === 'verse' || u.kind === 'letter' ? 'is-long' : ''}`} style={{ maxWidth: 'none', margin: 0 }}>{blockEl(u)}</div>
    ) : (
        <p className="truncate py-0.5 text-sm">{u.text.split('\n')[0]}</p>
    )
})

export function ShareSheet({ open, onClose, slug, url, title, author, units, locale, t, hasMusic = true, plus, loggedIn = false, onTrack }: Props) {
    const { showToast } = useToast()
    const [style, setStyle] = useState<ShareStyle>(DEFAULT_STYLE)
    const [view, setView] = useState<'rich' | 'list'>(units.length > 60 ? 'list' : 'rich') // บทความยาว: เริ่มที่รายการย่อ
    const fits = useMemo(() => makeFits(units, style.kind, style.layout), [units, style.kind, style.layout])
    const fitsSegs = useMemo(() => (sg: [number, number][]) => segsFit(units, sg, style.kind, style.layout), [units, style.kind, style.layout])
    const [multi, setMulti] = useState(false) // โหมดหลายช่วง (Plus)
    const [hd, setHd] = useState(false) // ดาวน์โหลด 2× (Plus)
    const p = t.plusT
    const [range, setRange] = useState<Range>(() => defaultRange(units, makeFits(units, DEFAULT_STYLE.kind, DEFAULT_STYLE.layout)))
    const [shown, setShown] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)
    const [failed, setFailed] = useState(false)
    const [failText, setFailText] = useState('')
    const listRef = useRef<HTMLDivElement>(null)
    const rows = useRef(new Map<number, HTMLElement>())

    // แถวไหนยาวเกินการ์ดขนาดนี้ (ทั้งแถวเดียวก็ไม่พอดี) → เลือกไม่ได้
    const tooBig = useMemo(
        () => units.map((u) => fillOf([u], style.kind, style.layout) > 1),
        [units, style.kind, style.layout],
    )
    const fill = rangeFill(units, range, style.kind, style.layout)
    // ขนาดตัวอักษร: ขั้นที่ใช้จริง + ขั้นใหญ่สุดที่ยังพอดี (ตัวประมาณเดียวกับ server)
    const plan = useMemo(() => planFit(pickUnits(units, range), style.kind, style.layout, style.z, gapsOf(range)), [units, range, style.kind, style.layout, style.z])
    const step = plan?.step ?? style.z
    const fitsRef = useRef(fits); fitsRef.current = fits
    const segs = range ? segsOf(range) : []
    const count = segCount(segs)

    const opts: ShareOptions | null = useMemo(
        () => (range ? { ...style, s: range.s, e: range.e, ps: range.ps, pe: range.pe, more: range.more, h: selectionHash(units, segsOf(range)) } : null),
        [style, range, units],
    )
    const key = opts ? toQuery(opts) : ''

    useEffect(() => {
        setRange((r) => {
            // เปลี่ยนเป็นการ์ดที่เล็กลงแล้วย่อหน้าเดียวที่เลือกไว้ไม่พอดี: ตัดเป็นประโยคแรก ๆ ที่พอดีแทนการล้างทิ้ง
            if (r && r.ps == null && !r.more?.length && r.s === r.e && !fits(r.s, r.e)) {
                const u = units[r.s]
                if (u.sent) return partialStart(r.s, u.sent.length, makePartFits(u, style.kind, style.layout))
            }
            return fitRange(r, fits, (i) => makePartFits(units[i], style.kind, style.layout), fitsSegs)
        })
    }, [fits, fitsSegs]) // eslint-disable-line react-hooks/exhaustive-deps

    // เปิดแล้วเลื่อนรายการไปที่ช่วงที่เลือก (บทความยาว)
    useEffect(() => {
        if (!open) return
        const el = range ? rows.current.get(range.s) : null
        const box = listRef.current
        if (el && box) box.scrollTop = Math.max(0, el.offsetTop - box.clientHeight / 3)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open])

    // ---- พรีวิว (ลดการยิงให้น้อยที่สุด โดยไม่ให้รู้สึกหน่วง) ----
    // • เลือกบรรทัดรัว ๆ: รอ 300ms หลังกดครั้งสุดท้าย / เปลี่ยนสไตล์ (กดทีเดียวจบ): รอ 120ms
    // • คำขอที่ค้างอยู่ถูกยกเลิกทันทีที่ค่าเปลี่ยน (AbortController)
    // • ภาพที่เคยสร้างแล้วเก็บไว้ (8 ใบล่าสุด) สลับกลับมาแสดงทันที ไม่ยิงซ้ำ
    // • ภาพเก่าค้างจนภาพใหม่พร้อม; จางลง/ขึ้นข้อความ "กำลังสร้าง" เมื่อรอเกิน 0.5 วินาทีเท่านั้น
    const cache = useRef(new Map<string, string>()) // url → blob URL
    const shownRef = useRef<string | null>(null)
    const prevKey = useRef('')
    const [slow, setSlow] = useState(false)
    shownRef.current = shown
    useEffect(() => () => { cache.current.forEach((v) => URL.revokeObjectURL(v)); cache.current.clear() }, [])

    useEffect(() => {
        if (!open || !opts) return
        const url = cardUrl(slug, opts, `&locale=${locale}&pv=1`) // pv=1: พรีวิวย่อ — มีผลเฉพาะเมื่อเซิร์ฟเวอร์ตั้ง SHARE_RENDERER=native
        const stripRange = (k: string) => k.replace(/(^|&)(r|h|p)=[^&]*/g, '')
        const rangeOnly = prevKey.current !== '' && stripRange(prevKey.current) === stripRange(key)
        prevKey.current = key

        const hit = cache.current.get(url)
        if (hit) { setShown(hit); setBusy(false); setSlow(false); setFailed(false); return }

        const ctl = new AbortController()
        setBusy(true); setFailed(false)
        const slowT = setTimeout(() => setSlow(true), 500)
        const wait = setTimeout(async () => {
            try {
                const res = await fetch(url, { signal: ctl.signal })
                if (!res.ok) { setFailText(res.status === 409 ? t.stale : res.status === 403 ? t.plusHint : res.status === 429 ? t.tooFast : t.error); throw new Error(String(res.status)) }
                const obj = URL.createObjectURL(await res.blob())
                cache.current.set(url, obj)
                for (const [k, v] of cache.current) { // เก็บ 8 ใบล่าสุด (ไม่ revoke ใบที่กำลังแสดง)
                    if (cache.current.size <= 8) break
                    if (v === shownRef.current || v === obj) continue
                    URL.revokeObjectURL(v); cache.current.delete(k)
                }
                setShown(obj); setBusy(false); setSlow(false)
            } catch {
                if (ctl.signal.aborted) return
                setFailed(true); setBusy(false); setSlow(false)
            }
        }, rangeOnly ? 300 : 120)
        return () => { ctl.abort(); clearTimeout(wait); clearTimeout(slowT) }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, key, slug, locale])

    const toggle = (i: number) => {
        if (multi) {
            if (tooBig[i]) { showToast(t.tooBig, 'error'); return }
            const r = toggleRowMulti(range, i, fitsSegs)
            if (r.blocked) showToast(r.blocked === 'limit' ? p.multiLimit : t.tooLong, 'error')
            else setRange(r.range)
            return
        }
        if (tooBig[i]) {
            // บล็อกยาวเกินการ์ด: ถ้าแบ่งเป็นประโยคได้ ให้เริ่มที่ประโยคแรก ๆ ที่พอดี
            const u = units[i]
            const part = u.sent ? partialStart(i, u.sent.length, makePartFits(u, style.kind, style.layout)) : null
            if (part) setRange(part)
            else showToast(t.tooBig, 'error')
            return
        }
        const r = toggleRow(range, i, fits)
        if (r.blocked) showToast(t.tooLong, 'error')
        else setRange(r.range)
    }
    const togglePart = (u: ShareUnit, k: number) => {
        if (!range || range.s !== u.i || range.e !== u.i || !u.sent || range.more?.length) return
        const r = toggleSentence(range, k, u.sent.length, makePartFits(u, style.kind, style.layout))
        if (r.blocked) showToast(t.tooLong, 'error')
        else setRange(r.range)
    }

    // ---- ลากเลือกช่วงบนเดสก์ท็อป (เมาส์เท่านั้น; มือถือใช้แตะ) ----
    const drag = useRef<{ anchor: number; moved: boolean } | null>(null)
    const suppressClick = useRef(false)
    const tooBigRef = useRef(tooBig); tooBigRef.current = tooBig
    const onListPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        if (multi || e.pointerType !== 'mouse' || e.button !== 0) return
        const el = (e.target as HTMLElement).closest<HTMLElement>('[data-i]')
        if (!el || (e.target as HTMLElement).closest('button')) return
        const anchor = Number(el.dataset.i)
        if (tooBigRef.current[anchor]) return
        drag.current = { anchor, moved: false }
        const move = (ev: PointerEvent) => {
            const d = drag.current
            if (!d) return
            const box = listRef.current
            if (box) { // เลื่อนรายการเมื่อลากใกล้ขอบบน/ล่าง
                const r = box.getBoundingClientRect()
                if (ev.clientY < r.top + 36) box.scrollTop -= 14
                else if (ev.clientY > r.bottom - 36) box.scrollTop += 14
            }
            const hit = document.elementFromPoint(ev.clientX, Math.min(Math.max(ev.clientY, (box?.getBoundingClientRect().top ?? 0) + 4), (box?.getBoundingClientRect().bottom ?? 0) - 4))?.closest<HTMLElement>('[data-i]')
            if (!hit) return
            const idx = Number(hit.dataset.i)
            if (idx === d.anchor && !d.moved) return
            d.moved = true
            let s0 = Math.min(d.anchor, idx), e0 = Math.max(d.anchor, idx)
            while ((s0 < e0) && !fitsRef.current(s0, e0)) { if (idx > d.anchor) e0--; else s0++ } // ไม่ให้เกินพื้นที่การ์ด
            setRange((r) => (r && r.ps == null && r.s === s0 && r.e === e0 ? r : { s: s0, e: e0 }))
        }
        const up = () => {
            window.removeEventListener('pointermove', move)
            if (drag.current?.moved) { suppressClick.current = true; setTimeout(() => { suppressClick.current = false }, 0) }
            drag.current = null
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up, { once: true })
        window.addEventListener('pointercancel', up, { once: true })
    }
    const set = <K extends keyof ShareStyle>(k: K, v: ShareStyle[K]) => setStyle((s) => ({ ...s, [k]: v }))

    // นับเมื่อทำสำเร็จจริงเท่านั้น; กันยิงซ้ำในหน้านี้ (DB กันซ้ำรายวันอีกชั้น)
    const tracked = useRef(new Set<string>())
    const track = (a: 'link' | 'card_share' | 'download') => {
        if (!onTrack || tracked.current.has(a)) return
        tracked.current.add(a)
        onTrack(a, { kind: style.kind, layout: style.layout })
    }
    // ---- ลิงก์สั้น: ?c=รหัส จำท่อนที่เลือก (ทำให้รูปพรีวิวตอนแชร์เป็นการ์ดที่เลือก) ----
    const [withCard, setWithCard] = useState(true)
    // กันกดรัว/ยิง API ซ้ำ: (1) ระหว่างทำงานไม่รับคลิกใหม่ (2) ตัวเลือกเดิม = ใช้รหัสลิงก์ที่ได้แล้ว ไม่เรียกเซิร์ฟเวอร์ซ้ำ (3) พักปุ่มสั้น ๆ หลังเสร็จ
    const linkCodes = useRef(new Map<string, string>())
    const [copying, setCopying] = useState(false)
    const cool = useRef({ copy: 0, dl: 0 })
    const buildMessage = async () => {
        let link = url
        if (withCard && opts) {
            const key = ogQuery(opts)
            let code = linkCodes.current.get(key) ?? null
            if (!code) {
                const r = await createShareLink(slug, key).catch(() => ({ code: null as string | null, limited: false }))
                code = r.code
                if (code) linkCodes.current.set(key, code)
                else if ('limited' in r && r.limited) showToast(t.tooFast, 'error')
            }
            if (code) {
                try { const u = new URL(url, location.origin); u.searchParams.set('c', code); link = u.toString() } catch { /* ใช้ลิงก์หน้าบทความเปล่า */ }
            }
        }
        // "ชื่อเรื่อง - โดย ผู้เขียน / มาอ่านกันบน Logify / ลิงก์"
        return `${title} - ${t.by} ${author}\n${t.readIn}\n${link}`
    }
    const copy = async () => {
        if (copying || Date.now() < cool.current.copy) return
        setCopying(true)
        try {
            // Safari ต้องเริ่มเขียนคลิปบอร์ดทันทีที่กด จึงส่ง Promise เข้าไปแทนการ await ก่อน
            if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
                await navigator.clipboard.write([new ClipboardItem({ 'text/plain': buildMessage().then((m) => new Blob([m], { type: 'text/plain' })) })])
            } else await navigator.clipboard.writeText(await buildMessage())
            showToast(t.linkCopied, 'success'); track('link')
        } catch { showToast(t.copyFailed, 'error') } finally {
            cool.current.copy = Date.now() + 1200
            setTimeout(() => setCopying(false), 1200)
        }
    }
    const [saving, setSaving] = useState(false) // ทำงานอยู่/พักปุ่ม — ระหว่างนี้ไม่รับคลิกใหม่
    const files = useRef(new Map<string, Blob>()) // ตัวเลือกเดิม = ใช้ไฟล์ที่เพิ่งได้ ไม่เรียกเซิร์ฟเวอร์ซ้ำ (เก็บแค่ 3 ไฟล์ล่าสุด)
    const download = async () => {
        if (!opts || saving || Date.now() < cool.current.dl) return
        setSaving(true)
        let wait = 1500
        try {
            const x2 = hd && plus.hd
            const reqUrl = cardUrl(slug, opts, `&locale=${locale}&dl=1${x2 ? '&hd=1' : ''}`)
            let blob = files.current.get(reqUrl)
            if (!blob) {
                const res = await fetch(reqUrl)
                if (!res.ok) {
                    if (res.status === 429) wait = Math.max(wait, (Number(res.headers.get('Retry-After')) || 10) * 1000)
                    showToast(res.status === 409 ? t.stale : res.status === 403 ? t.plusHint : res.status === 429 ? t.tooFast : t.error, 'error')
                    return
                }
                blob = await res.blob()
                files.current.set(reqUrl, blob)
                if (files.current.size > 3) files.current.delete(files.current.keys().next().value!)
                wait = x2 ? 4000 : 2500
            }
            const href = URL.createObjectURL(blob)
            const a = document.createElement('a')
            a.href = href
            a.download = `logify-${slug.replace(/[^\w\u0E00-\u0E7F-]+/g, '-').slice(0, 60) || 'story'}-${style.kind}${x2 ? '@2x' : ''}.png`
            document.body.appendChild(a); a.click(); a.remove()
            setTimeout(() => URL.revokeObjectURL(href), 10_000)
            track('download')
        } catch { showToast(t.error, 'error') } finally {
            cool.current.dl = Date.now() + wait
            setTimeout(() => setSaving(false), wait)
        }
    }
    const lockedToast = () => showToast(t.plusHint, 'error')
    const toggleMulti = () => {
        if (!plus.multi) { lockedToast(); return }
        if (multi) { // ปิด: เหลือช่วงแรกช่วงเดียว
            if (range?.more?.length) { setRange({ s: range.s, e: range.e }); showToast(p.multiTrim, 'success') }
            setMulti(false)
        } else setMulti(true)
    }
    const pickLayout = (l: ShareLayout) => {
        if (PLUS_LAYOUTS.includes(l) && !plus.layouts) { lockedToast(); return }
        set('layout', l)
    }

    const ratio = KIND_META.find((k) => k.k === style.kind)?.r ?? 1
    const pct = Math.round(Math.min(fill, 1) * 100)
    const meterTone = fill > 0.85 ? 'bg-[rgb(var(--danger-text))]' : 'bg-[rgb(var(--text))]'
    const musicOn = hasMusic && style.music
    const ring = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--text))] focus-visible:ring-offset-2 focus-visible:ring-offset-[rgb(var(--bg))]'

    // ปุ่มท้ายกล่อง (ชิดขวา): คัดลอกลิงก์ · ดาวน์โหลด
    const footer = (
        <>
            <button type="button" onClick={copy} disabled={copying} aria-busy={copying} className={`${BTN_LINE} w-full sm:w-auto disabled:opacity-60 ${ring}`}>
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>
                {t.copyLink}
            </button>
            <Tooltip content={p.hdHint} describe={false} portal className="!flex w-full sm:!inline-flex sm:w-auto">
                <button type="button" role="switch" aria-checked={hd && plus.hd} onClick={() => (plus.hd ? setHd((v) => !v) : lockedToast())}
                    className={`${BTN_LINE} w-full gap-2 sm:w-auto ${ring}`}>
                    <span aria-hidden className={`relative h-[18px] w-8 shrink-0 rounded-full transition-colors motion-reduce:transition-none ${hd && plus.hd ? 'bg-[rgb(var(--primary))]' : 'bg-text/25'}`}>
                        <span className={`absolute top-0.5 h-3.5 w-3.5 rounded-full bg-[rgb(var(--bg))] shadow transition-[left] motion-reduce:transition-none ${hd && plus.hd ? 'left-[16px]' : 'left-0.5'}`} />
                    </span>
                    {p.hd}
                    {!plus.hd && <SharePlusBadge label={t.plus} />}
                </button>
            </Tooltip>
            <button type="button" onClick={download} disabled={!opts || saving} aria-busy={saving} className={`${BTN_SOLID} w-full sm:w-auto disabled:opacity-40 ${ring}`}>
                <Icon name="download" size={16} /> {t.download}
            </button>
        </>
    )

    /** ภาพตัวอย่าง: h = ความสูงสูงสุด (กำหนดความกว้างตามอัตราส่วนการ์ด) */
    const preview = (h: string) => (
        <div className="mx-auto" style={{ aspectRatio: String(ratio), width: `min(100%, calc(${h} * ${ratio}))` }}>
            <div className="relative h-full w-full overflow-hidden rounded-[8px] bg-chip/50 shadow-[0_0_0_1px_rgb(var(--text)/.12)]">
                {shown && opts && <img src={shown} alt={t.title} width={1080} height={Math.round(1080 / ratio)} className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-200 motion-reduce:transition-none ${busy && slow ? 'opacity-50' : 'opacity-100'}`} />}
                {!opts && <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-text/70">{t.none}</p>}
                {opts && busy && (slow || !shown) && <ShareCardLoader first={!shown} label={t.loading} />}
                {opts && failed && <p className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-[rgb(var(--danger-text))]" role="alert">{failText || t.error}</p>}
            </div>
        </div>
    )

    return (
        <Modal isOpen={open} onClose={onClose} size="2xl" title={t.title} hideCancel closeLabel={t.close} footer={footer}>
            <style>{PICK_CSS}</style>
            {(
                <div className="grid gap-5 md:h-[calc(90dvh-14.5rem)] md:max-h-[780px] md:min-h-[24rem] md:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)_minmax(0,1.2fr)]">
                    {/* ซ้าย: เลือกบรรทัด */}
                    <section aria-label={t.pick} className="share-pick flex min-h-0 flex-col md:h-full">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-sm font-semibold">{t.pick}</h3>
                            <Seg small label={t.viewRich + ' / ' + t.viewList} value={view} onChange={setView} items={[['rich', t.viewRich], ['list', t.viewList]]} />
                        </div>
                        <button type="button" role="switch" aria-checked={multi} onClick={toggleMulti}
                            className={`mb-2 flex w-full touch-manipulation items-center gap-2.5 rounded-[16px] border px-3.5 py-2.5 text-left text-sm transition-colors ${multi ? 'border-[rgb(var(--primary))] bg-text/[0.05]' : 'border-text/15 hover:border-text/40'} ${ring}`}>
                            <span aria-hidden className={`relative h-[18px] w-8 shrink-0 rounded-full transition-colors motion-reduce:transition-none ${multi ? 'bg-[rgb(var(--primary))]' : 'bg-text/25'}`}>
                                <span className={`absolute top-0.5 h-3.5 w-3.5 rounded-full bg-[rgb(var(--bg))] shadow transition-[left] motion-reduce:transition-none ${multi ? 'left-[16px]' : 'left-0.5'}`} />
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="font-medium">{p.multi}</span>
                                <span className="block text-xs text-text/65">{multi ? p.multiHint : p.multiLimit}</span>
                            </span>
                            {!plus.multi && <SharePlusBadge label={t.plus} />}
                        </button>

                        <div className="mb-2 rounded-[16px] border border-text/15 px-3.5 py-2.5">
                            <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                                <span className="text-text/75">{t.fill}</span>
                                <span className="flex items-center gap-2 tabular-nums">
                                    <span>{count} {t.blocks}{segs.length > 1 ? ` · ${segs.length} ${p.segments}` : ''} · {fill > 0.97 ? t.full : `${pct}%`}</span>
                                    <button type="button" onClick={() => setRange(null)} disabled={!range}
                                        className={`touch-manipulation rounded-[6px] px-2 py-0.5 font-medium underline decoration-text/40 underline-offset-2 transition-opacity hover:decoration-text disabled:no-underline disabled:opacity-35 ${ring}`}>
                                        {t.clear}
                                    </button>
                                </span>
                            </div>
                            <div role="progressbar" aria-label={t.fill} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-1 overflow-hidden rounded-full bg-text/10">
                                <div className={`h-full rounded-full transition-[width] duration-200 motion-reduce:transition-none ${meterTone}`} style={{ width: `${pct}%` }} />
                            </div>
                        </div>
                        {!multi && <p className="mb-2 text-xs text-text/70">{t.pickHint}</p>}

                        <div ref={listRef} data-lenis-prevent onPointerDown={onListPointerDown} className="relative max-h-[50vh] min-h-0 select-none space-y-1 overflow-y-auto overscroll-contain pr-1 md:max-h-none md:flex-1">
                            {units.map((u) => {
                                const sg = segs.find(([a, b]) => u.i >= a && u.i <= b)
                                const on = !!sg
                                const first = !!sg && u.i === sg[0]
                                const last = !!sg && u.i === sg[1]
                                const partial = !multi && tooBig[u.i] && !!u.sent
                                const blocked = tooBig[u.i] && !partial
                                // แถบต่อเนื่อง: แถวที่เลือกติดกันหลอมเป็นริบบิ้นเดียว มีรางด้านซ้ายหนา
                                const single = first && last
                                const state = blocked ? 'cursor-not-allowed opacity-45 rounded-[16px]'
                                    : partial && !on ? 'rounded-[16px] opacity-75 hover:bg-text/[0.06]'
                                        : on ? `bg-text/[0.06] ${single ? 'rounded-[16px]' : first ? 'rounded-t-[16px]' : last ? 'rounded-b-[16px]' : 'rounded-none'} `
                                            : 'rounded-[16px] hover:bg-text/[0.06]'
                                return (
                                    <Tooltip key={u.i} content={blocked ? t.tooBig : partial ? t.tooBigPartial : undefined} describe={false} portal className={`!block ${on && !first ? '!mt-0' : ''}`}>
                                        <div
                                            ref={(el) => { if (el) rows.current.set(u.i, el); else rows.current.delete(u.i) }}
                                            role="button"
                                            tabIndex={0}
                                            aria-pressed={on}
                                            aria-disabled={blocked || undefined}
                                            data-i={u.i}
                                            onClick={() => { if (suppressClick.current) { suppressClick.current = false; return } toggle(u.i) }}
                                            onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(u.i) } }}
                                            className={`relative touch-manipulation flex cursor-pointer gap-2 py-1.5 pl-7 pr-2 transition-colors [content-visibility:auto] ${ring} ${state}`}
                                            style={{ containIntrinsicSize: view === 'list' ? 'auto 2.25rem' : 'auto 4.5rem' }}
                                        >
                                            {on && <Ribbon first={first} last={last} />}
                                            <div className="w-7 shrink-0 pt-1"><RowBadges u={u} t={t} vertical /></div>
                                            <div className="min-w-0 flex-1">
                                                <RowBody u={u} rich={view === 'rich'} />
                                                {on && first && last && u.sent && segs.length === 1 && (() => {
                                                    const pa = range!.ps ?? 0, pb = range!.pe ?? u.sent.length - 1
                                                    return (
                                                        <div className="mt-2 flex flex-wrap items-center gap-1" role="group" aria-label={t.sentences}>
                                                            <span className="mr-1 text-[11px] text-text/65">{t.sentences}</span>
                                                            {u.sent.map((_, k) => {
                                                                const sel = k >= pa && k <= pb
                                                                return (
                                                                    <button key={k} type="button" aria-pressed={sel} onClick={(e) => { e.stopPropagation(); togglePart(u, k) }}
                                                                        className={`h-6 min-w-6 touch-manipulation rounded-[6px] px-1.5 text-[11px] font-medium tabular-nums transition-colors ${ring} ${sel ? 'bg-text text-[rgb(var(--bg))]' : 'bg-text/[0.1] text-text/70 hover:bg-text/[0.2]'}`}>
                                                                        {k + 1}
                                                                    </button>
                                                                )
                                                            })}
                                                        </div>
                                                    )
                                                })()}
                                            </div>
                                        </div>
                                    </Tooltip>
                                )
                            })}
                        </div>
                    </section>

                    {/* ขวา: พรีวิว + ตัวเลือก */}
                    <section data-lenis-prevent className="flex min-h-0 flex-col gap-4 md:h-full md:overflow-y-auto md:overscroll-contain md:px-2">
                        {/* มือถือ: ภาพอยู่บนสุดของแผงตั้งค่า · md: ติดบนสุดแบบย่อ (ไม่ต้องเลื่อนกลับมาดู) · lg ขึ้นไป: อยู่แผงขวาสุด */}
                        <div className="md:hidden">{preview('46vh')}</div>
                        <div className="sticky top-0 z-10 -mx-2 hidden bg-surface px-2 pb-2 md:block lg:hidden">{preview('26vh')}</div>

                        <Field label={t.size}>
                            <div role="group" aria-label={t.size} className="flex gap-1.5">
                                {KIND_META.map((k) => {
                                    const on = style.kind === k.k
                                    const h = 26, w = Math.round(h * k.r)
                                    return (
                                        <Tooltip key={k.k} content={k.px} describe={false} portal className="!flex flex-1">
                                            <button type="button" aria-pressed={on} onClick={() => set('kind', k.k)}
                                                className={`touch-manipulation flex flex-1 flex-col items-center justify-end gap-1 rounded-[12px] px-1 pb-1.5 pt-2 text-[11px] font-medium tabular-nums transition-colors ${ring} ${on ? 'bg-text text-[rgb(var(--bg))]' : 'bg-text/[0.07] text-text/75 hover:bg-text/[0.12]'}`}>
                                                <span aria-hidden className={`block rounded-[3px] border-[1.5px] ${on ? 'border-[rgb(var(--bg))] bg-[rgb(var(--bg))]/25' : 'border-text/60'}`} style={{ width: w, height: h }} />
                                                {RATIO[k.k]}
                                            </button>
                                        </Tooltip>
                                    )
                                })}
                            </div>
                        </Field>

                        <Field label={t.layout}>
                            <div role="group" aria-label={t.layout} className="grid grid-cols-3 gap-2">
                                {SHARE_LAYOUTS.map((l) => {
                                    const on = style.layout === l
                                    const locked = PLUS_LAYOUTS.includes(l) && !plus.layouts
                                    return (
                                        <Tooltip key={l} content={locked ? t.plusHint : undefined} describe={false} portal className="!flex">
                                            <button type="button" aria-pressed={on} onClick={() => pickLayout(l)}
                                                className={`relative touch-manipulation flex w-full flex-col items-center gap-1.5 rounded-[14px] px-1.5 pb-2 pt-2.5 text-xs font-medium transition-colors ${ring} ${on ? 'bg-text text-[rgb(var(--bg))]' : 'bg-text/[0.07] hover:bg-text/[0.12]'}`}>
                                                <LayoutGlyph kind={l} on={on} />
                                                {p.layoutNames[l]}
                                                {locked && <SharePlusBadge label={t.plus} className="absolute right-1 top-1 !px-1.5 !py-0 !text-[9px]" />}
                                            </button>
                                        </Tooltip>
                                    )
                                })}
                            </div>
                        </Field>

                        <div className="grid grid-cols-2 gap-x-3 gap-y-3">
                            <Field label={t.theme}>
                                <div className={style.bg === 'custom' ? 'pointer-events-none opacity-40' : ''} aria-disabled={style.bg === 'custom' || undefined}><Seg label={t.theme} value={style.theme} onChange={(v) => set('theme', v)} items={[['dark', t.dark], ['light', t.light]]} /></div>
                                {style.bg === 'custom' && <p className="mt-1 text-[11px] leading-snug text-text/65">{t.plusT.toneAuto}</p>}
                            </Field>
                            <Field label={t.align}><Seg label={t.align} value={style.align} onChange={(v) => set('align', v)} items={[['left', t.left], ['center', t.center]]} /></Field>
                            <Field label={t.font} className="col-span-2">
                                <Seg label={t.font} value={style.font} onChange={(v) => set('font', v)} items={[['serif', t.serif], ['sans', t.sans]]}
                                    render={(v, lbl) => <span className={v === 'serif' ? 'font-serif' : 'font-sans'}>{t.aa} <span className="text-[0.85em]">{lbl}</span></span>} />
                            </Field>
                            <Field label={t.textSize} className="col-span-2">
                                <div className="flex items-center gap-2">
                                    <button type="button" aria-label={t.sizeSmaller} disabled={!plan || step <= -2} onClick={() => set('z', step - 1)}
                                        className={`relative h-9 w-9 shrink-0 touch-manipulation rounded-[12px] bg-text/[0.08] font-serif font-bold leading-none transition-colors hover:bg-text/[0.16] disabled:opacity-35 ${ring}`}><span aria-hidden className="absolute left-[9px] bottom-[7px] text-[13px]">A</span><span aria-hidden className="absolute right-[7px] top-[7px] font-sans text-[11px]">−</span></button>
                                    <div className="flex flex-1 items-center gap-1" role="img" aria-label={`${Math.round(SIZE_STEPS[2 + step] * 100)}%`}>
                                        {SIZE_STEPS.map((_, k) => <span key={k} className={`h-1.5 flex-1 rounded-full transition-colors ${k - 2 <= step ? 'bg-text' : 'bg-text/20'} ${k - 2 === step ? 'scale-y-150' : ''}`} />)}
                                    </div>
                                    <button type="button" aria-label={t.sizeLarger} disabled={!plan || step >= plan.maxStep} onClick={() => set('z', step + 1)}
                                        className={`relative h-9 w-9 shrink-0 touch-manipulation rounded-[12px] bg-text/[0.08] font-serif font-bold leading-none transition-colors hover:bg-text/[0.16] disabled:opacity-35 ${ring}`}><span aria-hidden className="absolute left-[7px] bottom-[6px] text-[20px]">A</span><span aria-hidden className="absolute right-[7px] top-[7px] font-sans text-[11px]">+</span></button>
                                    <span className="w-10 shrink-0 text-right text-xs tabular-nums text-text/70">{Math.round(SIZE_STEPS[2 + step] * 100)}%</span>
                                </div>
                            </Field>
                        </div>

                        <Field label={t.show}>
                            <div role="group" aria-label={t.show} className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                                {([['title', t.showTitle], ['author', t.showAuthor], ['music', t.showMusic], ['logo', t.showLogo]] as const).map(([k, label]) => {
                                    const disabled = k === 'music' && !hasMusic
                                    const on = k === 'music' ? musicOn : style[k]
                                    return (
                                        <Tooltip key={k} content={k === 'music' && !disabled ? t.musicNote : undefined} describe={false} portal className="!flex min-w-0">
                                            <button type="button" role="checkbox" aria-checked={on} disabled={disabled}
                                                onClick={() => set(k, !style[k])}
                                                className={`touch-manipulation flex w-full items-center gap-2 rounded-[6px] py-1 text-left text-sm transition-opacity ${ring} disabled:cursor-not-allowed disabled:opacity-40`}>
                                                <span aria-hidden className={`grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[5px] border-[1.5px] transition-colors ${on ? 'border-[rgb(var(--text))] bg-text text-[rgb(var(--bg))]' : 'border-text/40'}`}>{on && <Tick />}</span>
                                                <span className="min-w-0">{label}{disabled && <span className="block text-[11px] leading-tight text-text/60">{t.noMusic}</span>}</span>
                                            </button>
                                        </Tooltip>
                                    )
                                })}
                            </div>
                        </Field>

                        <Field label={t.bg}>
                            <div role="group" aria-label={t.bg} className="grid grid-cols-4 gap-2">
                                {(['mood', 'cover', 'plain', 'custom'] as const).map((b) => {
                                    const on = style.bg === b
                                    const locked = b === 'custom' && !plus.customBg
                                    return (
                                        <Tooltip key={b} content={locked ? t.plusHint : undefined} describe={false} portal className="!flex">
                                            <button type="button" aria-pressed={on}
                                                onClick={() => { if (locked) { showToast(t.plusHint, 'error'); return } set('bg', b) }}
                                                className={`group touch-manipulation flex w-full flex-col overflow-hidden rounded-[12px] text-xs font-medium transition-shadow ${ring} ${on ? 'shadow-[0_0_0_2px_rgb(var(--bg)),0_0_0_4px_rgb(var(--text))]' : 'shadow-[0_0_0_1px_rgb(var(--text)/.18)] hover:shadow-[0_0_0_1px_rgb(var(--text)/.5)]'}`}>
                                                <span aria-hidden className="relative block h-11 w-full" style={swatch(b, style.theme, style.bc, style.bp, style.g1, style.g2)}>
                                                    {on && <span className="absolute right-1.5 top-1.5 grid h-4 w-4 place-items-center rounded-full bg-[rgb(var(--bg))] text-text"><Tick /></span>}
                                                    {locked && <span className="absolute inset-0 grid place-items-center bg-black/35"><SharePlusBadge label={t.plus} className="!bg-white/90 !text-black !border-transparent" /></span>}
                                                </span>
                                                <span className="grid flex-1 place-items-center bg-text/[0.1] px-1.5 py-2">{b === 'mood' ? t.bgMood : b === 'cover' ? t.bgCover : b === 'plain' ? t.bgPlain : t.bgCustom}</span>
                                            </button>
                                        </Tooltip>
                                    )
                                })}
                            </div>

                            {style.bg === 'custom' && plus.customBg && <ShareBgStudio style={style} onChange={(patch) => setStyle((x) => ({ ...x, ...patch }))} t={t} />}
                        </Field>

                        <div className="space-y-4 border-t border-text/10 pt-4">
                            <SharePresets open={open} enabled={plus.presets} loggedIn={loggedIn} style={style} onApply={(st) => setStyle(st)} onLocked={lockedToast} t={t} />

                            <button type="button" role="checkbox" aria-checked={withCard && !!opts} disabled={!opts} onClick={() => setWithCard((v) => !v)}
                                className={`touch-manipulation flex items-start gap-2 rounded-[6px] py-1 text-left text-sm ${ring} disabled:opacity-50`}>
                                <span aria-hidden className={`mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[5px] border-[1.5px] transition-colors ${withCard && opts ? 'border-[rgb(var(--text))] bg-text text-[rgb(var(--bg))]' : 'border-text/40'}`}>{withCard && opts && <Tick />}</span>
                                <span>{t.linkCard}<span className="block text-xs text-text/65">{opts ? t.linkCardHint : t.linkNeedPick}</span></span>
                            </button>
                        </div>
                    </section>

                    {/* ขวาสุด: ภาพตัวอย่าง (เฉพาะจอกว้าง) */}
                    <aside aria-label={t.title} className="hidden min-h-0 lg:flex lg:h-full lg:flex-col lg:justify-center lg:rounded-[20px] lg:bg-text/[0.04] lg:p-3">
                        {preview('min(90dvh - 16.5rem, 756px)')}
                    </aside>
                </div>
            )}
        </Modal>
    )
}

const BTN_SOLID = 'touch-manipulation inline-flex items-center justify-center gap-1.5 rounded-[12px] bg-[rgb(var(--primary))] px-4 py-2.5 text-sm font-semibold text-[rgb(var(--primary-fg))] transition-[filter,transform] hover:brightness-110 active:scale-[.98] motion-reduce:transition-none'
const BTN_LINE = 'touch-manipulation inline-flex items-center justify-center gap-1.5 rounded-[12px] border border-text/30 px-4 py-2.5 text-sm font-semibold transition-colors hover:border-text/70'
const RATIO: Record<string, string> = { square: '1:1', p45: '4:5', p34: '3:4', story: '9:16', l43: '4:3' }

/** ตัวอย่างสีของพื้นหลังแต่ละแบบ (สอดคล้องกับ aurora ในการ์ดจริง) */
function swatch(b: 'mood' | 'cover' | 'plain' | 'custom', theme: 'dark' | 'light', bc = 'F3E6D3', bp = '', g1 = '', g2 = ''): React.CSSProperties {
    const dk = theme === 'dark'
    const base = dk ? '32,39,52' : '248,234,220'
    if (b === 'plain') return { background: `rgb(${base})` }
    if (b === 'custom') {
        const c = customPalette(bc, bp, g1, g2)
        return { background: `radial-gradient(70% 90% at 8% 0%, rgba(${c.g1},.7), transparent 70%), radial-gradient(60% 80% at 100% 90%, rgba(${c.g2},.6), transparent 70%), rgb(${c.bg})` }
    }
    if (b === 'cover') return { background: `linear-gradient(160deg, rgba(${base},.1), rgba(${base},.75)), radial-gradient(120% 90% at 20% 10%, #c98a5a, transparent 60%), radial-gradient(90% 90% at 90% 90%, #3b4f7a, transparent 65%), rgb(${base})` }
    return { background: `radial-gradient(70% 90% at 8% 0%, rgba(165,87,4,${dk ? .6 : .4}), transparent 70%), radial-gradient(60% 80% at 100% 35%, rgba(62,80,158,${dk ? .5 : .32}), transparent 70%), radial-gradient(70% 80% at 20% 110%, rgba(24,116,110,${dk ? .55 : .35}), transparent 70%), rgb(${base})` }
}

/**
 * ริบบิ้นบอกช่วงที่เลือก: หัว = จุดทึบ + ป้าย "เริ่ม", กลาง = เส้นต่อเนื่อง, ท้าย = วงกลวง + ป้าย "จบ"
 * (แถวที่เลือกติดกันถูกหลอมเป็นกล่องเดียวด้วยมุมโค้งเฉพาะหัว/ท้าย)
 */
function Ribbon({ first, last }: { first: boolean; last: boolean }) {
    const line = 'bg-[rgb(var(--primary))]'
    return (
        <>
            <span aria-hidden className={`pointer-events-none absolute left-[11px] w-[2px] rounded-full ${line} ${first ? 'top-[18px]' : 'top-0'} ${last ? 'bottom-[18px]' : 'bottom-0'}`} />
            {first && (
                <>
                    <span aria-hidden className="pointer-events-none absolute left-[6px] top-[13px] h-[12px] w-[12px] rounded-full bg-[rgb(var(--primary))] shadow-[0_0_0_3px_rgb(var(--bg)),0_0_0_4.5px_rgb(var(--primary)/.45)]" />
                </>
            )}
            {last && (
                <>
                    <span aria-hidden className="pointer-events-none absolute bottom-[13px] left-[6px] h-[12px] w-[12px] rounded-[4px] border-2 border-[rgb(var(--primary))] bg-[rgb(var(--bg))] shadow-[0_0_0_3px_rgb(var(--bg))]" />
                </>
            )}
        </>
    )
}

const Tick = () => <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m2.5 6.3 2.4 2.4 4.6-5" /></svg>

function LayoutGlyph({ kind, on }: { kind: ShareLayout; on: boolean }) {
    const line = { stroke: 'currentColor', strokeOpacity: 0.6, strokeWidth: 1.8, strokeLinecap: 'round' as const }
    return (
        <svg viewBox="0 0 40 30" width="40" height="30" aria-hidden className="shrink-0">
            <rect x=".75" y=".75" width="38.5" height="28.5" rx="4" fill="none" stroke="currentColor" strokeOpacity={on ? .5 : .35} strokeWidth="1.5" />
            {kind === 'quote' && (
                <>
                    <path d="M7 12c0-3 1.5-4.5 3.5-5M12.5 12c0-3 1.5-4.5 3.5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
                    <path d="M7 17h24M7 21h24M7 25h14" {...line} />
                </>
            )}
            {kind === 'record' && (
                <>
                    <circle cx="12" cy="15" r="7.5" fill="currentColor" fillOpacity=".85" />
                    <circle cx="12" cy="15" r="2.2" fill={on ? 'rgb(var(--text))' : 'rgb(var(--bg))'} />
                    <path d="M24 11h10M24 15h10M24 19h6" {...line} />
                </>
            )}
            {kind === 'paper' && (
                <>
                    <rect x="7" y="5" width="26" height="20" rx="2" fill="currentColor" fillOpacity=".16" stroke="currentColor" strokeOpacity=".5" strokeWidth="1.2" transform="rotate(-3 20 15)" />
                    <path d="M11 12h18M11 16h18M11 20h11" {...line} transform="rotate(-3 20 15)" />
                    <rect x="16" y="3" width="8" height="3.5" rx=".6" fill="currentColor" fillOpacity=".55" transform="rotate(-3 20 15)" />
                </>
            )}
            {kind === 'chat' && (
                <>
                    <rect x="6" y="6" width="19" height="8" rx="4" fill="currentColor" fillOpacity=".3" />
                    <rect x="15" y="17" width="19" height="8" rx="4" fill="currentColor" fillOpacity=".85" />
                </>
            )}
            {kind === 'polaroid' && (
                <g transform="rotate(-4 20 15)">
                    <rect x="10" y="4" width="20" height="23" rx="1.5" fill="currentColor" fillOpacity=".16" stroke="currentColor" strokeOpacity=".55" strokeWidth="1.2" />
                    <rect x="12.5" y="6.5" width="15" height="11" fill="currentColor" fillOpacity=".7" />
                    <path d="M13 21.5h14M13 24h8" {...line} />
                </g>
            )}
        </svg>
    )
}

/** ตัวเลือกแบบแถบเดียว: ช่องที่เลือก = กลับสี (พื้นตัวอักษร / ตัวอักษรสีพื้น) */
function Seg<T extends string>({ label, value, onChange, items, small, render }: {
    label: string; value: T; onChange: (v: T) => void; items: readonly (readonly [T, string])[]; small?: boolean
    render?: (v: T, label: string) => ReactNode
}) {
    return (
        <div role="group" aria-label={label} className="flex w-full gap-1 rounded-[12px] bg-text/[0.08] p-1">
            {items.map(([v, l]) => {
                const on = v === value
                return (
                    <button key={v} type="button" aria-pressed={on} onClick={() => onChange(v)}
                        className={`touch-manipulation flex-1 whitespace-nowrap rounded-[8px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--text))] ${small ? 'px-2.5 py-0.5 text-xs' : 'px-3 py-1.5 text-sm'} ${on ? 'bg-text text-[rgb(var(--bg))]' : 'text-text/70 hover:text-text'}`}>
                        {render ? render(v, l) : l}
                    </button>
                )
            })}
        </div>
    )
}

function Field({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
    return (
        <div className={className}>
            <div className="mb-1.5 text-xs font-medium text-text/70">{label}</div>
            {children}
        </div>
    )
}