'use client'
import { useEffect, useRef, useState, type CSSProperties, type DragEvent } from 'react'
import { ACCEPT, IMAGE_RULES, ImageError, openImage, type ImageKind } from '@/features/profile/lib/profile-image'
import { ImageCropModal } from './ImageCropModal'
import type { T } from '@/lib/i18n/t'

// สีเดียวกับ aurora ที่หน้าโปรไฟล์ใช้ตอนยังไม่มีปก
const AURORA = { '--a1': 'var(--c-accent)', '--a2': 'var(--c-plum)', '--a3': 'var(--c-indigo)' } as CSSProperties

/** null = ไม่เปลี่ยน, 'remove' = ลบรูปเดิม, object = รูปใหม่ที่รอ upload ตอนกด Save */
export type ImageChange = { blob: Blob; previewUrl: string } | 'remove' | null

type Props = {
  t: T
  displayName: string
  tagline?: string
  username?: string
  avatarUrl?: string | null // ค่าที่บันทึกแล้วใน DB
  coverUrl?: string | null
  changes: Record<ImageKind, ImageChange>
  onChange: (kind: ImageKind, v: ImageChange) => void
  disabled?: boolean
}
type Cropping = { kind: ImageKind; img: HTMLImageElement; url: string }

const ImageIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="3" y="3" width="18" height="18" rx="4" /><circle cx="9" cy="9" r="1.6" /><path d="m21 15-4.5-4.5L8 19" />
  </svg>
)
const PencilIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
)

export function ProfileImageEditor({ t, displayName, tagline, username, avatarUrl, coverUrl, changes, onChange, disabled = false }: Props) {
  const p = t.profileDict
  const [errors, setErrors] = useState<Record<ImageKind, string | null>>({ avatar: null, cover: null })
  const [cropping, setCropping] = useState<Cropping | null>(null)
  const [dragging, setDragging] = useState<ImageKind | null>(null)
  const [confirmRm, setConfirmRm] = useState<ImageKind | null>(null)
  const inputs = { avatar: useRef<HTMLInputElement>(null), cover: useRef<HTMLInputElement>(null) }

  const saved: Record<ImageKind, string | null> = { avatar: avatarUrl ?? null, cover: coverUrl ?? null }
  // รูปที่แสดง: ลบ → ไม่มี, มีรูปใหม่ → preview, ไม่งั้นใช้ของเดิม
  const show = (k: ImageKind) => {
    const c = changes[k]
    return c === 'remove' ? null : c ? c.previewUrl : saved[k]
  }
  const urls = { avatar: show('avatar'), cover: show('cover') }
  const locked = disabled

  const setError = (k: ImageKind, v: string | null) => setErrors((e) => ({ ...e, [k]: v }))
  const mb = (k: ImageKind) => String(IMAGE_RULES[k].maxBytes / 1024 / 1024)

  // ปุ่มลบ 2 จังหวะ: กดครั้งแรกให้ยืนยัน ถ้าไม่กดต่อใน 4 วินาทีกลับเป็นปกติ
  useEffect(() => {
    if (!confirmRm) return
    const id = setTimeout(() => setConfirmRm(null), 4000)
    return () => clearTimeout(id)
  }, [confirmRm])
  useEffect(() => () => { if (cropping) URL.revokeObjectURL(cropping.url) }, [cropping])

  const failText = (err: unknown) => {
    const detail = (err as { message?: string } | null)?.message
    return process.env.NODE_ENV !== 'production' && detail ? `${p.uploadFailed} (${detail})` : p.uploadFailed
  }
  const errorText = (kind: ImageKind, code: ImageError['code']) => {
    const r = IMAGE_RULES[kind]
    switch (code) {
      case 'type': return p.imageTypeError
      case 'size': return p.imageSizeError.replace('{max}', mb(kind))
      case 'dimensions': return p.imageDimError.replace('{w}', String(r.minW)).replace('{h}', String(r.minH))
      default: return p.imageDecodeError
    }
  }
  const kindLabel = (k: ImageKind) => (k === 'avatar' ? p.avatar : p.changeCover)

  async function pick(kind: ImageKind, file?: File | null) {
    if (!file || locked) return
    setError(kind, null)
    try {
      const { img, url } = await openImage(file, kind)
      setCropping({ kind, img, url })
    } catch (err) {
      setError(kind, err instanceof ImageError ? errorText(kind, err.code) : failText(err))
    }
  }

  // ไม่ยิงอะไรเลย แค่ส่ง blob ขึ้นไปให้หน้า settings เก็บไว้ รออัปโหลดตอนกด Save
  function confirmCrop(blob: Blob) {
    if (!cropping) return
    onChange(cropping.kind, { blob, previewUrl: URL.createObjectURL(blob) })
    setCropping(null)
  }

  function remove(kind: ImageKind) {
    if (confirmRm !== kind) { setConfirmRm(kind); return }
    setConfirmRm(null)
    setError(kind, null)
    const c = changes[kind]
    if (c && c !== 'remove') onChange(kind, null) // เป็นรูปที่เพิ่งเลือก → แค่ยกเลิกการเปลี่ยน
    else onChange(kind, saved[kind] ? 'remove' : null)
  }

  const drop = (kind: ImageKind) => ({
    onDragOver: (e: DragEvent) => { e.preventDefault(); setDragging(kind) },
    onDragLeave: () => setDragging(null),
    onDrop: (e: DragEvent) => { e.preventDefault(); setDragging(null); pick(kind, e.dataTransfer.files?.[0]) },
  })

  const open = (k: ImageKind) => inputs[k].current?.click()
  const overlayBtn = 'btn btn-ghost btn-sm touch-manipulation bg-surface/90 backdrop-blur hover:bg-surface max-sm:min-h-10'
  const initial = displayName.charAt(0).toUpperCase()
  const rmText = (k: ImageKind) => p.removeConfirm.replace('{kind}', kindLabel(k))

  return (
    <section aria-label={p.editProfileTitle} className="space-y-3">
      {/* ตัวอย่างหัวโปรไฟล์จริง: แก้อะไรแล้วเห็นผลตรงนี้ทันที */}
      <div className="relative">
        <div
          {...drop('cover')}
          style={{ ...AURORA, aspectRatio: String(IMAGE_RULES.cover.ratio) }}
          className={`aurora-cover relative w-full overflow-hidden rounded-3xl ring-1 ring-text/10 ${urls.cover ? '' : 'grain'} ${dragging === 'cover' ? 'ring-2 ring-[rgb(var(--c-accent))]' : ''}`}
        >
          {urls.cover && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={urls.cover} alt="" decoding="async" className="absolute inset-0 h-full w-full object-cover object-[50%_30%]" />
          )}
          <div aria-hidden className="aurora-wave" />
          <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-bg/70 to-transparent" />

          {!urls.cover && (
            <button
              type="button"
              onClick={() => open('cover')}
              disabled={locked}
              className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 px-6 text-center text-bg transition-colors hover:bg-black/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white motion-reduce:transition-none"
            >
              <span className="grid h-11 w-11 place-items-center rounded-full bg-black/30 backdrop-blur"><ImageIcon /></span>
              <span className="font-serif text-lg font-bold drop-shadow">{dragging === 'cover' ? p.dropRelease : p.addCover}</span>
              <span className="text-xs opacity-90 drop-shadow">{p.dropOrClick}</span>
            </button>
          )}

          {urls.cover && (
            <div className="absolute right-2.5 top-2.5 z-10 flex gap-2">
              <button type="button" className={overlayBtn} disabled={locked} onClick={() => open('cover')}>{p.changeCover}</button>
              <button type="button" className={`${overlayBtn} ${confirmRm === 'cover' ? '!text-[rgb(var(--danger-text))]' : ''}`} disabled={locked} onClick={() => remove('cover')}>
                {confirmRm === 'cover' ? rmText('cover') : p.removeImage}
              </button>
            </div>
          )}
        </div>
        <input ref={inputs.cover} type="file" accept={ACCEPT} hidden onChange={(e) => { pick('cover', e.target.files?.[0]); e.target.value = '' }} />

        {/* avatar ซ้อนขอบล่างปก เหมือนหน้าโปรไฟล์จริง: กดที่รูปเพื่อเปลี่ยน */}
        <div className="absolute -bottom-10 left-5 sm:-bottom-12" {...drop('avatar')}>
          <div className="avatar-ring rounded-full p-[3px] shadow-lg ring-4 ring-bg" style={AURORA}>
            <button
              type="button"
              onClick={() => open('avatar')}
              disabled={locked}
              aria-label={p.changeAvatar}
              className={`avatar-fallback group relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-full font-serif text-3xl font-bold text-bg sm:h-24 sm:w-24 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--accent-text))] ${dragging === 'avatar' ? 'ring-4 ring-[rgb(var(--c-accent))]' : ''}`}
            >
              {urls.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={urls.avatar} alt="" className="h-full w-full object-cover" />
              ) : <span aria-hidden>{initial}</span>}
              <span aria-hidden className="absolute inset-0 grid place-items-center bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 max-sm:opacity-0 motion-reduce:transition-none"><PencilIcon /></span>
            </button>
          </div>
          <span aria-hidden className="pointer-events-none absolute bottom-1 right-0 grid h-7 w-7 place-items-center rounded-full bg-primary text-primary-fg shadow ring-2 ring-bg"><PencilIcon /></span>
        </div>
        <input ref={inputs.avatar} type="file" accept={ACCEPT} hidden onChange={(e) => { pick('avatar', e.target.files?.[0]); e.target.value = '' }} />
      </div>

      {/* แถวใต้ปก: ชื่อ/แท็กไลน์สดตามที่พิมพ์ (ขวาของ avatar) */}
      <div className="flex min-h-14 gap-4 pl-5">
        <div className="w-20 shrink-0 sm:w-24" aria-hidden />
        <div className="min-w-0 flex-1 pt-1">
          <p className="truncate font-serif text-lg font-bold leading-tight">{displayName}</p>
          {username && <p className="font-mono text-xs text-text/70">@{username}</p>}
          {tagline && <p className="mt-1 text-sm text-text/85">{tagline}</p>}
          {urls.avatar && (
            <button type="button" disabled={locked} onClick={() => remove('avatar')}
              className={`mt-1.5 text-xs underline-offset-2 hover:underline ${confirmRm === 'avatar' ? 'text-[rgb(var(--danger-text))] font-semibold' : 'text-text/70'}`}>
              {confirmRm === 'avatar' ? rmText('avatar') : `${p.removeImage} (${p.avatar})`}
            </button>
          )}
        </div>
      </div>

      {/* hint/error อยู่นอกภาพ ไม่บังงานศิลป์ */}
      <p className="pl-5 text-xs text-text/70">{p.coverHint.replace('{max}', mb('cover'))} · {p.avatarHint.replace('{max}', mb('avatar'))}</p>
      {(errors.cover || errors.avatar) && (
        <p role="alert" className="pl-5 text-sm text-[rgb(var(--danger-text))]">{errors.cover ?? errors.avatar}</p>
      )}

      {cropping && (
        <ImageCropModal
          kind={cropping.kind}
          img={cropping.img}
          src={cropping.url}
          t={t}
          busy={false}
          onCancel={() => setCropping(null)}
          onConfirm={confirmCrop}
        />
      )}
    </section>
  )
}