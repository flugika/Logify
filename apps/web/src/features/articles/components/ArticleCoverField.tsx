'use client'
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type HTMLAttributes } from 'react'
import Cropper, { type Area } from 'react-easy-crop'
import { createClient } from '@/lib/supabase/client'
import type { Locale } from '@/lib/i18n'
import { COVER_RATIO, COVER_OUT_W, COVER_VIEWS, heroRatio } from '../lib/cover'
import { Modal } from '@/components/ui/Modal'
import { getT } from '@/lib/i18n/t'

type Props = {
  locale: Locale
  value: string
  onChange: (v: string) => void
  onBusyChange?: (b: boolean) => void
}
type View = (typeof COVER_VIEWS)[number]
type ViewLabels = Record<View['key'], string>
type ArticlesT = ReturnType<typeof getT>['articles']

const MAX_BYTES = 10 * 1024 * 1024
const MOCK_W: Record<View['key'], number> = { mobile: 88, tablet: 156, desktop: 260 }
// พรีวิวสดตอนขยับ crop ใช้ภาพเล็ก: เบากว่าเข้ารหัสไฟล์เต็มขนาดทุกครั้ง (เครื่องช้าก็ยังลื่น)
const PREVIEW_W = 640

/* ---------- CSS เฉพาะส่วนนี้ (ไม่ต้องแตะ globals.css) ----------
   - @property: ให้สีแสงเรือง "ไหลเปลี่ยน" นุ่มๆ ตอนครอป (เบราว์เซอร์เก่าจะเปลี่ยนสีทันที ไม่พัง)
   - animation ใช้เฉพาะ transform/opacity เพื่อให้เครื่องช้าก็ลื่น และปิดเองเมื่อผู้ใช้ตั้ง reduced motion */
const COVER_CSS = `
@property --cv-g1 { syntax: '<color>'; inherits: true; initial-value: rgb(0 0 0 / 0); }
@property --cv-g2 { syntax: '<color>'; inherits: true; initial-value: rgb(0 0 0 / 0); }
@keyframes cv-rise { from { opacity: 0; transform: translateY(16px) scale(.95); } }
@keyframes cv-pop { from { opacity: 0; transform: scale(.92); } }
@keyframes cv-flow { to { background-position: 300% 0; } }
.cv-rise { animation: cv-rise .6s cubic-bezier(.2,.8,.2,1) backwards; animation-delay: calc(var(--i, 0) * 60ms); }
.cv-pop { animation: cv-pop .22s cubic-bezier(.2,.8,.2,1) backwards; }
.cv-ring {
  padding: 2px;
  background: linear-gradient(100deg, rgb(var(--c-accent)), rgb(var(--c-rose)), rgb(var(--c-dusk)), rgb(var(--c-moss)), rgb(var(--c-accent)));
  background-size: 300% 100%;
  animation: cv-flow 6s linear infinite;
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  mask-composite: exclude;
}
.cv-range {
  -webkit-appearance: none; appearance: none; width: 100%; height: 6px; margin: 0;
  border-radius: 9999px; cursor: pointer; background: transparent; touch-action: manipulation;
}
.cv-range::-webkit-slider-runnable-track {
  height: 6px; border-radius: 9999px;
  background: linear-gradient(to right, rgb(var(--c-accent)) var(--fill, 0%), rgb(var(--text) / .2) var(--fill, 0%));
}
.cv-range::-moz-range-track {
  height: 6px; border-radius: 9999px;
  background: linear-gradient(to right, rgb(var(--c-accent)) var(--fill, 0%), rgb(var(--text) / .2) var(--fill, 0%));
}
.cv-range::-webkit-slider-thumb {
  -webkit-appearance: none; width: 20px; height: 20px; margin-top: -7px; border: 0; border-radius: 9999px; background: #fff;
  box-shadow: 0 2px 8px rgb(0 0 0 / .4), 0 0 0 4px rgb(var(--c-accent) / .3); transition: transform .15s;
}
.cv-range::-moz-range-thumb {
  width: 20px; height: 20px; border: 0; border-radius: 9999px; background: #fff;
  box-shadow: 0 2px 8px rgb(0 0 0 / .4), 0 0 0 4px rgb(var(--c-accent) / .3); transition: transform .15s;
}
.cv-range:active::-webkit-slider-thumb { transform: scale(1.18); }
.cv-range:active::-moz-range-thumb { transform: scale(1.18); }
.cv-range:focus-visible { outline: 2px solid rgb(var(--accent-text)); outline-offset: 6px; }
@media (prefers-reduced-motion: reduce) {
  .cv-rise, .cv-pop, .cv-ring { animation: none; }
}
`

const loadImg = (src: string) =>
  new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image()
    i.onload = () => res(i)
    i.onerror = rej
    i.src = src
  })

async function cropToBlob(img: HTMLImageElement, a: Area, outW = COVER_OUT_W, quality = 0.85): Promise<Blob> {
  const w = Math.min(outW, Math.round(a.width))
  const h = Math.round(w / COVER_RATIO)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  c.getContext('2d')!.drawImage(img, a.x, a.y, a.width, a.height, 0, 0, w, h)
  return new Promise((res, rej) =>
    c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob'))), 'image/webp', quality),
  )
}

/* สีเฉลี่ยครึ่งบน/ครึ่งล่างของภาพที่ครอป (ย่อเหลือ 16×9 ก่อนอ่าน: เบามาก) ใช้ทำแสงเรืองทั้ง modal
   ภาพขาวดำ/สีจาง → ใช้สีพาเลตต์ของเว็บแทน (dusk/rose) แสงจึงไม่เทาหม่น */
type Glow = [string, string]
const PALETTE_GLOW: Glow = ['rgb(var(--c-dusk))', 'rgb(var(--c-rose))']
function sampleGlow(img: HTMLImageElement, a: Area): Glow {
  const W = 16, H = 9
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const x = c.getContext('2d', { willReadFrequently: true })
  if (!x) return PALETTE_GLOW
  x.drawImage(img, a.x, a.y, a.width, a.height, 0, 0, W, H)
  const d = x.getImageData(0, 0, W, H).data
  const avg = (y0: number, y1: number): [number, number, number] => {
    let r = 0, g = 0, b = 0, n = 0
    for (let y = y0; y < y1; y++) for (let xx = 0; xx < W; xx++) {
      const i = (y * W + xx) * 4
      r += d[i]; g += d[i + 1]; b += d[i + 2]; n++
    }
    return [Math.round(r / n), Math.round(g / n), Math.round(b / n)]
  }
  const sat = (c: number[]) => { const mx = Math.max(...c); return mx === 0 ? 0 : (mx - Math.min(...c)) / mx }
  const pick = (c: [number, number, number], fallback: string) =>
    sat(c) < 0.16 ? fallback : `rgb(${c[0]} ${c[1]} ${c[2]})`
  return [pick(avg(0, 4), PALETTE_GLOW[0]), pick(avg(5, 9), PALETTE_GLOW[1])]
}

/* ---------- สัดส่วนจริงของทุกจุดที่ปกถูกใช้ ---------- */
// COVER_VIEWS/heroRatio (lib/cover.ts) = หน้าอ่านบทความแต่ละอุปกรณ์ ตรงกับ COVER_HERO_CLASS ที่หน้าอ่านใช้จริง
const toNum = (x: unknown): number => {
  if (typeof x === 'number') return x
  const m = String(x).match(/([\d.]+)\s*\/\s*([\d.]+)/)
  return m ? Number(m[1]) / Number(m[2]) : Number(x) || COVER_RATIO
}
const NICE: [number, string][] = [
  [16 / 9, '16:9'], [21 / 9, '21:9'], [2, '2:1'], [3, '3:1'], [3 / 2, '3:2'],
  [4 / 3, '4:3'], [5 / 4, '5:4'], [1, '1:1'], [4 / 5, '4:5'], [3 / 4, '3:4'],
]
const fmtRatio = (r: number) => NICE.find(([v]) => Math.abs(v - r) / v < 0.015)?.[1] ?? `${r.toFixed(2)}:1`

// หน้าจอแนวนอนที่พบบ่อย: hero สูงสุด 60vh จึงแบนกว่า 16:9 มาก
const EXTRA_VIEWS = [
  { key: 'tabletL', w: 1180, h: 820, width: 208 },
  { key: 'laptop', w: 1440, h: 900, width: 240 },
] as const

// พื้นผิวอื่นที่ใช้ปก (อ้างอิง ArticleCard.tsx / generateMetadata)
//  featured ≥lg = lg:aspect-square (ต่ำกว่า lg เป็น 4:3) · fill = ใบเล็กที่ยืดตามใบกว้างข้างๆ ≈0.94 ที่จอ 1280+
//  list = ปกเล็กท้ายแถว (More stories, ค้นหา, โปรไฟล์) · share = รูปตอนแชร์ลิงก์ (Open Graph ~1.91:1)
type CardKey = 'featured' | 'portrait' | 'wide' | 'fill' | 'list' | 'share'
type CardSurface = { key: CardKey; ratio: number; w: number; row?: boolean }
const CARD_SURFACES: CardSurface[] = [
  { key: 'featured', ratio: 1, w: 138 },
  { key: 'portrait', ratio: 4 / 5, w: 108 },
  { key: 'wide', ratio: 4 / 3, w: 132 },
  { key: 'fill', ratio: 0.94, w: 112 },
  { key: 'list', ratio: 3 / 4, w: 200, row: true },
  { key: 'share', ratio: 1.91, w: 240 },
]
const FEED_KEYS: CardKey[] = ['featured', 'portrait', 'wide', 'fill', 'list']

type TabKey = 'page' | 'feed' | 'share'
const TABS: TabKey[] = ['page', 'feed', 'share']

/* ---------- ชี้/แตะตัวอย่าง → วาดกรอบบนรูปครอปว่าตัวอย่างนั้นแสดงส่วนไหน ---------- */
type Hint = { key: string; ratio: number; label: string }
type Interact = { onHint: (h: Hint | null) => void; pinned: Hint | null; onPin: (h: Hint | null) => void }

// ทุกจุดใช้ object-cover จัดกึ่งกลาง: กว้างกว่า 16:9 เสียบน-ล่าง, แคบกว่าเสียซ้าย-ขวา
const visibleBox = (ratio: number) =>
  ratio >= COVER_RATIO ? { w: 1, h: COVER_RATIO / ratio } : { w: ratio / COVER_RATIO, h: 1 }

const interactProps = (x: Interact | undefined, h: Hint): HTMLAttributes<HTMLElement> => {
  if (!x) return {}
  const on = x.pinned?.key === h.key
  const toggle = () => x.onPin(on ? null : h)
  return {
    role: 'button',
    tabIndex: 0,
    'aria-pressed': on,
    onPointerEnter: (e) => { if (e.pointerType === 'mouse') x.onHint(h) }, // มือถือไม่มี hover: ใช้แตะเพื่อปักแทน
    onPointerLeave: (e) => { if (e.pointerType === 'mouse') x.onHint(null) },
    onFocus: () => x.onHint(h),
    onBlur: () => x.onHint(null),
    onClick: toggle,
    onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle() } },
  }
}
const INTERACT_CLS =
  'cursor-pointer rounded-2xl p-2.5 -m-2.5 transition-[transform,background-color,box-shadow] duration-200 hover:-translate-y-1 hover:bg-text/[0.07] aria-pressed:bg-text/[0.09] aria-pressed:ring-2 aria-pressed:ring-[rgb(var(--c-accent))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transition-none motion-reduce:hover:translate-y-0'

const rise = (i: number) => ({ '--i': i }) as CSSProperties

const Cap = ({ label, ratio }: { label: string; ratio: number }) => (
  <figcaption className="text-center text-xs leading-tight text-text/70">
    <span className="block font-medium text-text/85">{label}</span>
    <span className="block tabular-nums">{fmtRatio(ratio)}</span>
  </figcaption>
)

const Lines = () => (
  <div className="space-y-1">
    <div className="h-1 w-3/4 rounded bg-text/45" />
    <div className="h-1 w-1/2 rounded bg-text/20" />
    <div className="h-1 w-full rounded bg-text/10" />
  </div>
)

/* หน้าอ่านบทความ: อุปกรณ์มีขอบเครื่อง ปกซ้อนการ์ดเนื้อหาเหมือนหน้าจริง (w×h = ขนาดหน้าจอจริง, width = ความกว้างตัวจำลอง) */
function Mock({ id, w, h, width, src, label, i, interact }: {
  id: string; w: number; h: number; width: number; src: string; label: string; i: number; interact?: Interact
}) {
  const r = toNum(heroRatio(w, h))
  const phone = w < 500
  const tablet = !phone && w < 1000
  const outer = phone ? 17 : tablet ? 12 : 8
  const bezel = 3
  return (
    <figure {...interactProps(interact, { key: id, ratio: r, label })} style={rise(i)}
      className={`cv-rise flex flex-col items-center gap-2.5 ${interact ? INTERACT_CLS : ''}`}>
      <div className="flex flex-col items-center">
        <div
          className="relative bg-[#0b0e17] shadow-[0_22px_40px_-16px_rgb(0_0_0/.75)] ring-1 ring-white/15"
          style={{ width, padding: bezel, borderRadius: outer }}
        >
          <div className="relative overflow-hidden bg-bg" style={{ aspectRatio: `${w} / ${h}`, borderRadius: outer - bezel }}>
            <div className="w-full overflow-hidden bg-primary" style={{ aspectRatio: String(r) }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" decoding="async" className="h-full w-full object-cover" />
            </div>
            <div className="relative -mt-2 mx-1.5 space-y-1 rounded-md bg-surface p-1.5 shadow">
              <div className="h-1 w-3/4 rounded bg-text/45" />
              <div className="h-1 w-1/2 rounded bg-text/20" />
              <div className="h-1 w-full rounded bg-text/10" />
              <div className="h-1 w-5/6 rounded bg-text/10" />
            </div>
            {phone && <span aria-hidden className="absolute left-1/2 top-[3px] h-[3px] w-4 -translate-x-1/2 rounded-full bg-black/60" />}
          </div>
        </div>
        {id === 'laptop' && (
          <div aria-hidden className="h-1.5 rounded-b-xl bg-gradient-to-b from-text/45 to-text/15" style={{ width: width + 26 }} />
        )}
        {id === 'desktop' && (
          <>
            <div aria-hidden className="h-2 w-5 bg-text/25" />
            <div aria-hidden className="h-1 w-14 rounded-full bg-text/25" />
          </>
        )}
      </div>
      <Cap label={label} ratio={r} />
    </figure>
  )
}

/* การ์ดในฟีด / ลิงก์ที่แชร์: ใช้ object-cover กรอบสัดส่วนเดียวกับของจริง */
function CardMock({ s, src, t, i, interact }: { s: CardSurface; src: string; t: ArticlesT; i: number; interact?: Interact }) {
  const label = t.coverCards[s.key]
  return (
    <figure {...interactProps(interact, { key: s.key, ratio: s.ratio, label })} style={rise(i)}
      className={`cv-rise flex flex-col items-center gap-2.5 ${interact ? INTERACT_CLS : ''}`}>
      <div
        style={{ width: s.w }}
        className={`overflow-hidden bg-surface shadow-[0_18px_34px_-14px_rgb(0_0_0/.6)] ring-1 ring-text/15 ${s.key === 'featured' ? 'rounded-[22px]' : 'rounded-2xl'}`}
      >
        {s.row ? (
          <div className="flex items-start gap-2.5 p-2.5">
            <div className="min-w-0 flex-1 pt-0.5"><Lines /></div>
            <div className="w-10 shrink-0 overflow-hidden rounded-lg" style={{ aspectRatio: String(s.ratio) }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" decoding="async" className="h-full w-full object-cover" />
            </div>
          </div>
        ) : (
          <>
            <div className="w-full overflow-hidden" style={{ aspectRatio: String(s.ratio) }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" decoding="async" className="h-full w-full object-cover" />
            </div>
            <div className="p-2.5"><Lines /></div>
          </>
        )}
      </div>
      <Cap label={label} ratio={s.ratio} />
    </figure>
  )
}

/* แผงพรีวิวแบบแท็บ: หน้าอ่าน · ฟีด · แชร์ลิงก์ (เห็นทีละกลุ่ม ไม่ต้องเลื่อนยาว) */
function CoverPreviews({ src, labels, t, interact }: {
  src: string; labels: ViewLabels; t: ArticlesT; interact?: Interact
}) {
  const uid = useId()
  const [tab, setTab] = useState<TabKey>('page')
  const idx = TABS.indexOf(tab)

  const choose = (k: TabKey) => {
    if (k === tab) return
    interact?.onHint(null)
    interact?.onPin(null)
    setTab(k)
  }

  const pageViews = [
    ...COVER_VIEWS.map((v) => ({ key: v.key as string, w: v.w, h: v.h, width: MOCK_W[v.key], label: labels[v.key] })),
    ...EXTRA_VIEWS.map((v) => ({ key: v.key as string, w: v.w, h: v.h, width: v.width, label: t.coverViewsExtra[v.key] })),
  ].sort((a, b) => a.w - b.w)
  const feed = CARD_SURFACES.filter((s) => FEED_KEYS.includes(s.key))
  const share = CARD_SURFACES.filter((s) => s.key === 'share')

  return (
    <div className="relative overflow-hidden rounded-3xl bg-text/[0.04] px-3 pb-5 pt-4 ring-1 ring-text/10">
      {/* แสงพื้นเวที: ให้อุปกรณ์ดูลอยอยู่บนพื้น */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-3/5"
        style={{ background: 'radial-gradient(60% 90% at 50% 100%, rgb(var(--text) / .12), transparent)' }}
      />

      <div role="tablist" aria-label={t.coverTabsLabel} className="relative mx-auto grid w-full max-w-[19rem] grid-cols-3 rounded-full bg-text/[0.08] p-1">
        <span
          aria-hidden
          className="absolute bottom-1 left-1 top-1 rounded-full bg-[rgb(var(--primary))] shadow-md transition-transform duration-300 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none"
          style={{ width: 'calc((100% - 0.5rem) / 3)', transform: `translateX(${idx * 100}%)` }}
        />
        {TABS.map((k) => {
          const on = tab === k
          return (
            <button
              key={k}
              type="button"
              role="tab"
              id={`${uid}-tab-${k}`}
              aria-selected={on}
              aria-controls={`${uid}-panel`}
              onClick={() => choose(k)}
              className={`relative z-10 h-8 touch-manipulation rounded-full px-3 text-sm font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transition-none ${on ? 'text-[rgb(var(--primary-fg))]' : 'text-text/70 hover:text-text'}`}
            >
              {t.coverTabs[k]}
            </button>
          )
        })}
      </div>

      <div
        key={tab}
        role="tabpanel"
        id={`${uid}-panel`}
        aria-labelledby={`${uid}-tab-${tab}`}
        className="relative flex min-h-[17rem] flex-wrap items-end justify-center gap-x-7 gap-y-6 px-1 pt-8"
      >
        {tab === 'page' && pageViews.map((v, n) => (
          <Mock key={v.key} id={v.key} w={v.w} h={v.h} width={v.width} src={src} label={v.label} i={n} interact={interact} />
        ))}
        {tab === 'feed' && feed.map((s, n) => <CardMock key={s.key} s={s} src={src} t={t} i={n} interact={interact} />)}
        {tab === 'share' && share.map((s, n) => <CardMock key={s.key} s={s} src={src} t={t} i={n} interact={interact} />)}
      </div>
    </div>
  )
}

const UploadIcon = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="3" y="3" width="18" height="18" rx="4" />
    <circle cx="9" cy="9" r="1.6" />
    <path d="m21 15-4.5-4.5L8 19" />
  </svg>
)
const CropIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M6 2v14a2 2 0 0 0 2 2h14" /><path d="M18 22V8a2 2 0 0 0-2-2H2" />
  </svg>
)
const StepBtn = ({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) => (
  <button
    type="button"
    aria-label={label}
    onClick={onClick}
    className="grid h-8 w-8 shrink-0 touch-manipulation place-items-center rounded-full text-text/70 transition-colors hover:bg-text/10 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transition-none"
  >
    {children}
  </button>
)

// ตัวบอกส่วนที่เห็น: กรอบเล็กๆ ที่ช่องในเป็นส่วนที่แสดงจริง
const MiniFrame = ({ box }: { box: { w: number; h: number } }) => (
  <span aria-hidden className="relative block h-4 w-7 shrink-0 overflow-hidden rounded-[4px] bg-text/20 ring-1 ring-text/30">
    <span
      className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-[2px] bg-[rgb(var(--c-accent))]"
      style={{ width: `${box.w * 100}%`, height: `${box.h * 100}%` }}
    />
  </span>
)

// มุมกรอบแบบช่องมองภาพ (viewfinder) แทนเส้นขอบเต็ม
const BRACKET = 'linear-gradient(#fff,#fff)'
const CROP_AREA_STYLE: CSSProperties = {
  border: 'none',
  borderRadius: 12,
  backgroundImage: Array(8).fill(BRACKET).join(','),
  backgroundSize: '28px 3px, 3px 28px, 28px 3px, 3px 28px, 28px 3px, 3px 28px, 28px 3px, 3px 28px',
  backgroundPosition:
    'left 12px top 12px, left 12px top 12px, right 12px top 12px, right 12px top 12px, left 12px bottom 12px, left 12px bottom 12px, right 12px bottom 12px, right 12px bottom 12px',
  backgroundRepeat: 'no-repeat',
}

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg'

export function ArticleCoverField({ locale, value, onChange, onBusyChange }: Props) {
  const t = getT(locale).articles
  const [src, setSrc] = useState<string | null>(null)
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [fit, setFit] = useState<'horizontal-cover' | 'vertical-cover'>('horizontal-cover')
  const [area, setArea] = useState<Area | null>(null)
  const [live, setLive] = useState<string | null>(null)
  const [glow, setGlow] = useState<Glow | null>(null)
  const [drag, setDrag] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [hover, setHover] = useState<Hint | null>(null)
  const [pinned, setPinned] = useState<Hint | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const imgRef = useRef<HTMLImageElement | null>(null) // decode ครั้งเดียว ใช้ซ้ำตอนพรีวิว/อัปโหลด
  const liveRef = useRef<string | null>(null)

  const setBusyBoth = (b: boolean) => { setBusy(b); onBusyChange?.(b) }

  const dropLive = useCallback(() => {
    if (liveRef.current) URL.revokeObjectURL(liveRef.current)
    liveRef.current = null
    setLive(null)
    setGlow(null)
  }, [])

  // พรีวิวสด (debounce) ตอนขยับ crop
  useEffect(() => {
    const img = imgRef.current
    if (!src || !area || !img) return
    let dead = false
    const id = setTimeout(async () => {
      try {
        const blob = await cropToBlob(img, area, PREVIEW_W, 0.8)
        if (dead) return
        const url = URL.createObjectURL(blob)
        if (liveRef.current) URL.revokeObjectURL(liveRef.current)
        liveRef.current = url
        setLive(url)
        setGlow(sampleGlow(img, area))
      } catch { /* ignore */ }
    }, 160)
    return () => { dead = true; clearTimeout(id) }
  }, [src, area])

  useEffect(() => () => { if (src) URL.revokeObjectURL(src) }, [src])
  useEffect(() => () => { if (liveRef.current) URL.revokeObjectURL(liveRef.current) }, [])

  const cancel = useCallback(() => {
    setSrc(null); setArea(null); setHover(null); setPinned(null); dropLive()
    imgRef.current = null
    if (inputRef.current) inputRef.current.value = ''
  }, [dropLive])

  const onPick = async (f?: File | null) => {
    setErr(null)
    if (!f) return
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return setErr(t.coverErrType)
    if (f.size > MAX_BYTES) return setErr(t.coverErrSize)
    const url = URL.createObjectURL(f)
    try {
      const img = await loadImg(url)
      imgRef.current = img
      // แคบกว่า 16:9 → ให้รูปเต็มความกว้าง, กว้างกว่า → ให้รูปเต็มความสูง
      setFit(img.width / img.height < COVER_RATIO ? 'horizontal-cover' : 'vertical-cover')
    } catch {
      URL.revokeObjectURL(url)
      return setErr(t.coverErrOpen)
    }
    dropLive()
    setSrc(url)
    setCrop({ x: 0, y: 0 })
    setZoom(1)
  }

  const onCropComplete = useCallback((_: Area, px: Area) => setArea(px), [])

  const resetCrop = () => { setCrop({ x: 0, y: 0 }); setZoom(1) }
  const stepZoom = (d: number) => setZoom((z) => Math.min(3, Math.max(1, Math.round((z + d) * 100) / 100)))

  const confirm = async () => {
    const img = imgRef.current
    if (!src || !area || !img) return
    setBusyBoth(true)
    setErr(null)
    try {
      const sb = createClient()
      const { data: u } = await sb.auth.getUser()
      if (!u.user) throw new Error('login')
      const blob = await cropToBlob(img, area)
      const path = `${u.user.id}/${crypto.randomUUID()}.webp`
      const { error } = await sb.storage.from('article-covers').upload(path, blob, {
        contentType: 'image/webp', cacheControl: '31536000',
      })
      if (error) throw error
      const { data } = sb.storage.from('article-covers').getPublicUrl(path)
      onChange(data.publicUrl)
      cancel()
    } catch (e) {
      console.error('[cover upload]', e)
      setErr(t.coverErrUpload)
    } finally {
      setBusyBoth(false)
    }
  }

  const open = () => inputRef.current?.click()

  // ชี้ (เมาส์) ก่อน ถ้าไม่มีใช้ที่ปักไว้ (แตะ/คลิก)
  const focus = hover ?? pinned
  const lastFocus = useRef<Hint | null>(null)
  if (focus) lastFocus.current = focus
  const shown = focus ?? lastFocus.current // เก็บค่าล่าสุดไว้ให้กรอบเลื่อนจางหายนุ่มๆ แทนที่จะหายวับ
  const box = shown ? visibleBox(shown.ratio) : { w: 1, h: 1 }
  const cutText = (h: Hint) => {
    const b = visibleBox(h.ratio)
    if (b.h < 0.995) return t.coverCutV(Math.round((1 - b.h) * 100))
    if (b.w < 0.995) return t.coverCutH(Math.round((1 - b.w) * 100))
    return t.coverFull
  }
  const interact: Interact = { onHint: setHover, pinned, onPin: setPinned }

  // พื้นหลังทั้ง modal เรืองสีจากภาพที่ครอป (ยังไม่มีภาพ = สีพาเลตต์ของเว็บ) สีไหลเปลี่ยนนุ่มๆ ผ่าน @property
  const g = glow ?? PALETTE_GLOW
  const modalStyle = {
    '--cv-g1': g[0],
    '--cv-g2': g[1],
    transition: '--cv-g1 900ms ease, --cv-g2 900ms ease',
    backgroundImage:
      'radial-gradient(70% 60% at 6% 0%, color-mix(in srgb, var(--cv-g1) 40%, transparent), transparent 72%), radial-gradient(65% 60% at 100% 100%, color-mix(in srgb, var(--cv-g2) 34%, transparent), transparent 72%)',
  } as CSSProperties

  const fill = `${((zoom - 1) / 2) * 100}%`

  return (
    <div className="space-y-3">
      <style>{COVER_CSS}</style>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" hidden
        onChange={(e) => onPick(e.target.files?.[0])} />

      {!value ? (
        /* ---------- ยังไม่มีรูป: dropzone 16:9 (รูปร่างเดียวกับปกที่ผู้อ่านจะเห็น) ---------- */
        <button
          type="button"
          onClick={open}
          onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); onPick(e.dataTransfer.files?.[0]) }}
          className={`flex aspect-video w-full touch-manipulation flex-col items-center justify-center gap-4 rounded-3xl border-2 border-dashed px-6 text-center transition-colors duration-200 motion-reduce:transition-none ${FOCUS}
            ${drag ? 'border-primary bg-primary/[0.07]' : 'border-text/20 bg-text/[0.03] hover:border-text/40 hover:bg-text/[0.05]'}`}
        >
          <span className="grid h-14 w-14 place-items-center rounded-full bg-surface text-text shadow-sm ring-1 ring-text/10">
            <UploadIcon />
          </span>
          <span className="space-y-1.5">
            <span className="block text-balance font-serif text-lg font-bold">
              {drag ? t.coverDropRelease : t.coverDropHere}
            </span>
            {/* coverSpec มีรูปแบบไฟล์ ขนาด และสัดส่วนครบอยู่แล้ว */}
            <span className="block text-pretty text-sm text-text/70">{t.coverSpec}</span>
          </span>
        </button>
      ) : (
        /* ---------- มีรูปแล้ว ---------- */
        <div className="space-y-4">
          <div className="aspect-video w-full overflow-hidden rounded-3xl bg-text/5 ring-1 ring-text/10">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={value} alt="" decoding="async" className="h-full w-full object-cover" />
          </div>

          {/* ปุ่มอยู่ใต้รูปเสมอ (ไม่ซ่อนตอนไม่ hover: ใช้บนมือถือ/คีย์บอร์ดได้) และไม่บังงานภาพ */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm text-text/70">{t.coverBadge}</span>
            <div className="flex gap-2">
              <button type="button" onClick={open} className="btn btn-ghost btn-sm touch-manipulation">
                {t.coverChange}
              </button>
              <button type="button" onClick={() => onChange('')}
                className="btn btn-ghost btn-sm touch-manipulation text-[rgb(var(--c-brick))]">
                {t.coverRemove}
              </button>
            </div>
          </div>

          <section className="space-y-2">
            <p className="text-pretty text-center text-sm text-text/70">{t.coverDevicesHint}</p>
            <CoverPreviews src={value} labels={t.coverViews} t={t} />
          </section>
        </div>
      )}

      {err && <p role="alert" className="text-sm text-[rgb(var(--c-brick))]">{err}</p>}

      {/* ---------- modal ปรับ crop ---------- */}
      <Modal
        isOpen={!!src}
        onClose={cancel}
        size="2xl"
        style={modalStyle}
        title={t.coverAdjust}
        description={t.coverAdjustDesc}
        icon={<CropIcon />}
        closeLabel={t.coverCancel}
        confirmText={t.coverUseCrop}
        cancelText={t.coverCancel}
        loadingText={t.coverUploading}
        onConfirm={confirm}
        closeOnConfirm={false}
        isLoading={busy}
        isConfirmDisabled={!area}
        footerStart={t.coverExportNote}
      >
        {src && (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start lg:gap-8">
            {/* ซ้าย: เวทีครอป (ค้างอยู่กับที่ตอนเลื่อนดูตัวอย่างฝั่งขวา) */}
            <div className="cv-rise space-y-3.5 lg:sticky lg:top-0">
              <div
                className="relative aspect-video w-full overflow-hidden rounded-3xl bg-black ring-1 ring-white/10"
                style={{ boxShadow: '0 44px 80px -38px color-mix(in srgb, var(--cv-g1) 90%, transparent), 0 26px 48px -30px rgb(0 0 0 / .7)' }}
              >
                <Cropper
                  image={src}
                  crop={crop}
                  zoom={zoom}
                  aspect={COVER_RATIO}
                  onCropChange={setCrop}
                  onZoomChange={setZoom}
                  onCropComplete={onCropComplete}
                  objectFit={fit}
                  showGrid
                  style={{ cropAreaStyle: CROP_AREA_STYLE }}
                />
                {/* กรอบ "ส่วนที่ตัวอย่างนี้แสดงจริง": ไหลเปลี่ยนขนาดระหว่างตัวอย่าง ขอบไล่สีพาเลตต์ ส่วนที่มืดคือส่วนที่ถูกตัด */}
                <div
                  aria-hidden
                  className={`pointer-events-none absolute inset-0 z-10 grid place-items-center transition-opacity duration-200 motion-reduce:transition-none ${focus ? 'opacity-100' : 'opacity-0'}`}
                >
                  <div
                    style={{ width: `${box.w * 100}%`, height: `${box.h * 100}%` }}
                    className="relative rounded-lg transition-[width,height] duration-[380ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none"
                  >
                    <div className="absolute inset-0 rounded-lg shadow-[0_0_0_9999px_rgb(6_8_18/.68)]" />
                    <div className="cv-ring absolute inset-0 rounded-lg" />
                    {shown && (
                      <span className="absolute left-2.5 top-2.5 max-w-[calc(100%-1.25rem)] truncate rounded-full bg-black/70 px-2.5 py-0.5 text-xs font-medium tabular-nums text-white">
                        {shown.label} {fmtRatio(shown.ratio)}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* สถานะ: ตัวอย่างที่ชี้ตัดไปกี่ % (ความสูงคงที่ ไม่ให้หน้ากระตุก) */}
              <div aria-live="polite" className="flex min-h-11 items-center justify-center">
                {focus ? (
                  <div
                    key={focus.key}
                    className="cv-pop inline-flex max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-full bg-text/[0.07] py-1.5 pl-3 pr-4 text-sm ring-1 ring-text/10"
                  >
                    <MiniFrame box={visibleBox(focus.ratio)} />
                    <span className="font-medium text-text">{focus.label}</span>
                    <span className="tabular-nums text-text/70">{fmtRatio(focus.ratio)}</span>
                    <span className="text-text/70">{cutText(focus)}</span>
                  </div>
                ) : (
                  <span className="text-pretty px-2 text-center text-sm text-text/70">{t.coverHoverHint}</span>
                )}
              </div>

              {/* แถบซูมแบบแคปซูล: − สไลเดอร์ไล่สี + รีเซ็ต */}
              <div className="flex items-center gap-1.5 rounded-full bg-text/[0.06] py-1.5 pl-2 pr-2 ring-1 ring-text/10">
                <StepBtn label={`${t.coverZoom} −`} onClick={() => stepZoom(-0.25)}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M5 12h14" /></svg>
                </StepBtn>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.01}
                  value={zoom}
                  aria-label={t.coverZoom}
                  aria-valuetext={`${zoom.toFixed(1)}×`}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="cv-range min-w-0 flex-1"
                  style={{ '--fill': fill } as CSSProperties}
                />
                <StepBtn label={`${t.coverZoom} +`} onClick={() => stepZoom(0.25)}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
                </StepBtn>
                <span className="w-10 shrink-0 text-right text-sm tabular-nums text-text/70">{zoom.toFixed(1)}×</span>
                <button type="button" onClick={resetCrop} className="btn btn-ghost btn-sm shrink-0 touch-manipulation">
                  {t.coverReset}
                </button>
              </div>
            </div>

            {/* ขวา: ตัวอย่างจริงทุกจุดที่ใช้ปก */}
            <section className="cv-rise space-y-3" style={rise(1)}>
              <h4 className="font-serif text-base font-bold">{t.coverLivePreview}</h4>
              {live
                ? <CoverPreviews src={live} labels={t.coverViews} t={t} interact={interact} />
                : <div className="h-80 animate-pulse rounded-3xl bg-text/10 motion-reduce:animate-none" />}
            </section>
          </div>
        )}
      </Modal>
    </div>
  )
}