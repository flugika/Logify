'use client'
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import Cropper, { type Area } from 'react-easy-crop'
import { Modal } from '@/components/ui/Modal'
import { COVER_ANCHOR_Y, COVER_VIEWS, IMAGE_RULES, cropToBlob, visibleBox, type CoverView, type CoverViewKey, type ImageKind } from '@/features/profile/lib/profile-image'
import type { T } from '@/lib/i18n/t'

type Props = {
  kind: ImageKind
  img: HTMLImageElement
  src: string
  t: T
  busy: boolean
  onCancel: () => void
  onConfirm: (blob: Blob) => void
}

const RANGE_CSS = `
.pi-range{-webkit-appearance:none;appearance:none;width:100%;height:6px;margin:0;border-radius:9999px;cursor:pointer;background:transparent;touch-action:manipulation}
.pi-range::-webkit-slider-runnable-track{height:6px;border-radius:9999px;background:linear-gradient(to right,rgb(var(--c-accent)) var(--fill,0%),rgb(var(--text)/.2) var(--fill,0%))}
.pi-range::-moz-range-track{height:6px;border-radius:9999px;background:linear-gradient(to right,rgb(var(--c-accent)) var(--fill,0%),rgb(var(--text)/.2) var(--fill,0%))}
.pi-range::-webkit-slider-thumb{-webkit-appearance:none;width:20px;height:20px;margin-top:-7px;border:0;border-radius:9999px;background:#fff;box-shadow:0 2px 8px rgb(0 0 0/.4),0 0 0 4px rgb(var(--c-accent)/.3)}
.pi-range::-moz-range-thumb{width:20px;height:20px;border:0;border-radius:9999px;background:#fff;box-shadow:0 2px 8px rgb(0 0 0/.4),0 0 0 4px rgb(var(--c-accent)/.3)}
.pi-range:focus-visible{outline:2px solid rgb(var(--accent-text));outline-offset:6px}
`

/* กรอบ "จอนี้เห็นส่วนไหน" + ตัวช่วยกันของสำคัญไปอยู่ใต้ avatar / แถบเฟด (ขนาดจริงอิงจากหน้าโปรไฟล์) */
function CoverGuides({ view, guides }: { view: CoverView; guides: boolean }) {
  const b = visibleBox(view.ratio)
  const { w: W, h: H } = view
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-10">
      <div
        className="absolute rounded-md transition-all duration-300 ease-out motion-reduce:transition-none"
        style={{
          left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%`,
          boxShadow: '0 0 0 9999px rgb(6 8 18 / .62)', outline: '2px solid rgb(var(--c-accent))',
        }}
      >
        {guides && (
          <div className="absolute inset-0 overflow-hidden rounded-md">
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent" style={{ height: `${Math.min(1, 80 / H) * 100}%` }} />
            <div
              className="absolute rounded-full border-2 border-dashed border-white/80 bg-white/10"
              style={{ left: `${(view.avatarX / W) * 100}%`, width: `${(view.d / W) * 100}%`, aspectRatio: '1', top: `${((H - view.ov) / H) * 100}%` }}
            />
          </div>
        )}
      </div>
    </div>
  )
}

export function ImageCropModal({ kind, img, src, t, busy, onCancel, onConfirm }: Props) {
  const p = t.profileDict
  const isCover = kind === 'cover'
  const ratio = IMAGE_RULES[kind].ratio

  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [area, setArea] = useState<Area | null>(null)
  const [viewKey, setViewKey] = useState<CoverViewKey>('desktop')
  const [guides, setGuides] = useState(true)
  const [preview, setPreview] = useState<string | null>(null)
  const prevRef = useRef<string | null>(null)

  const view = COVER_VIEWS.find((v) => v.key === viewKey)!
  const fit = img.naturalWidth / img.naturalHeight < ratio ? 'horizontal-cover' : 'vertical-cover'

  // พรีวิวสดจากภาพเล็ก (debounce) เบากว่าเข้ารหัสไฟล์เต็มทุกครั้งที่ขยับ
  useEffect(() => {
    if (!area) return
    let dead = false
    const id = setTimeout(async () => {
      try {
        const blob = await cropToBlob(img, area, kind, 480, 0.8)
        if (dead) return
        const url = URL.createObjectURL(blob)
        if (prevRef.current) URL.revokeObjectURL(prevRef.current)
        prevRef.current = url
        setPreview(url)
      } catch { /* ignore */ }
    }, 140)
    return () => { dead = true; clearTimeout(id) }
  }, [area, img, kind])
  useEffect(() => () => { if (prevRef.current) URL.revokeObjectURL(prevRef.current) }, [])

  const onComplete = useCallback((_: Area, px: Area) => setArea(px), [])
  const reset = () => { setCrop({ x: 0, y: 0 }); setZoom(1) }
  const confirm = async () => { if (area) onConfirm(await cropToBlob(img, area, kind)) }

  const b = visibleBox(view.ratio)
  const cutText = b.h < 0.995
    ? p.cutV.replace('{n}', String(Math.round((1 - b.h) * 100)))
    : b.w < 0.995 ? p.cutH.replace('{n}', String(Math.round((1 - b.w) * 100))) : p.cutNone
  const viewLabel: Record<CoverViewKey, string> = { mobile: p.viewMobile, tablet: p.viewTablet, desktop: p.viewDesktop }

  return (
    <Modal
      isOpen
      onClose={onCancel}
      size="2xl"
      title={isCover ? p.cropCoverTitle : p.cropAvatarTitle}
      description={p.cropDesc}
      closeLabel={p.cancel}
      confirmText={p.useCrop}
      cancelText={p.cancel}
      loadingText={p.uploading}
      onConfirm={confirm}
      closeOnConfirm={false}
      isLoading={busy}
      isConfirmDisabled={!area}
    >
      <style>{RANGE_CSS}</style>
      <div className="space-y-5">
        {/* เวทีครอป */}
        <div
          // สัดส่วนเวทีอิง IMAGE_RULES.cover.ratio (ตัวเดียวกับที่ครอปจริง) ไม่ฝังเลขไว้ที่นี่ เปลี่ยนสัดส่วนปกที่ profile-image.ts ที่เดียว
          style={isCover ? { aspectRatio: String(ratio) } : undefined}
          className={`relative w-full overflow-hidden bg-black ring-1 ring-white/10 ${isCover ? 'rounded-2xl' : 'mx-auto aspect-square max-w-xs rounded-3xl'}`}
        >
          <Cropper
            image={src}
            crop={crop}
            zoom={zoom}
            aspect={ratio}
            cropShape={isCover ? 'rect' : 'round'}
            showGrid={isCover}
            objectFit={fit}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={onComplete}
          />
          {isCover && <CoverGuides view={view} guides={guides} />}
        </div>

        {/* ซูม */}
        <div className="flex items-center gap-3 rounded-full bg-text/[0.06] py-2 pl-4 pr-2 ring-1 ring-text/10">
          <span className="text-sm text-text/70">{p.zoom}</span>
          <input
            type="range" min={1} max={3} step={0.01} value={zoom}
            aria-label={p.zoom} aria-valuetext={`${zoom.toFixed(1)}×`}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="pi-range min-w-0 flex-1"
            style={{ '--fill': `${((zoom - 1) / 2) * 100}%` } as CSSProperties}
          />
          <span className="w-9 text-right text-sm tabular-nums text-text/70">{zoom.toFixed(1)}×</span>
          <button type="button" onClick={reset} className="btn btn-ghost btn-sm shrink-0 touch-manipulation">{p.resetCrop}</button>
        </div>

        {isCover ? (
          <section className="space-y-3" aria-label={p.previewTitle}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-serif text-base font-bold">{p.previewTitle}</h4>
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-text/80">
                <input type="checkbox" checked={guides} onChange={(e) => setGuides(e.target.checked)} className="h-4 w-4 accent-[rgb(var(--c-accent))]" />
                {p.guides}
              </label>
            </div>
            {/* แตะจอไหน เวทีด้านบนจะมืดส่วนที่จอนั้นไม่เห็น */}
            <div role="group" className="flex items-end gap-3">
              {COVER_VIEWS.map((v) => {
                const on = v.key === viewKey
                return (
                  <button
                    key={v.key} type="button" aria-pressed={on} onClick={() => setViewKey(v.key)}
                    style={{ width: v.key === 'mobile' ? '24%' : v.key === 'tablet' ? '33%' : '43%' }}
                    className={`space-y-1.5 rounded-xl p-1.5 text-left transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transition-none ${on ? 'bg-text/[0.09] ring-2 ring-[rgb(var(--c-accent))]' : 'hover:bg-text/[0.06]'}`}
                  >
                    <span className="block w-full overflow-hidden rounded-md bg-text/10" style={{ aspectRatio: String(v.ratio) }}>
                      {preview && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={preview} alt="" className="h-full w-full object-cover" style={{ objectPosition: `50% ${COVER_ANCHOR_Y * 100}%` }} />
                      )}
                    </span>
                    <span className="block text-xs font-medium text-text/85">{viewLabel[v.key]}</span>
                  </button>
                )
              })}
            </div>
            <p aria-live="polite" className="text-sm text-text/70">{viewLabel[viewKey]} · {cutText}</p>
          </section>
        ) : (
          <section className="space-y-2" aria-label={p.previewTitle}>
            <h4 className="font-serif text-base font-bold">{p.previewTitle}</h4>
            <div className="flex items-end gap-6">
              {[96, 44, 28].map((s) => (
                <span key={s} className="block shrink-0 overflow-hidden rounded-full bg-text/10 ring-2 ring-chip" style={{ width: s, height: s }}>
                  {preview && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={preview} alt="" className="h-full w-full object-cover" />
                  )}
                </span>
              ))}
            </div>
          </section>
        )}
      </div>
    </Modal>
  )
}