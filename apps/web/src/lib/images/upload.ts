import { createClient } from '@/lib/supabase/client'

export type ImageErrorCode = 'type' | 'size' | 'auth' | 'decode' | 'upload'
export class ImageUploadError extends Error {
    constructor(public code: ImageErrorCode, detail?: string) { super(detail ?? code) }
}

type Options = {
    bucket: string
    folder?: string          // ย่อยภายใต้ {uid}/ เช่น 'inline'
    maxInputBytes?: number
    maxEdge?: number         // ด้านยาวสุดหลังย่อ (px)
    quality?: number
}

const sha256 = async (b: Blob) =>
    [...new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))]
        .map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 32)

async function toWebp(file: File, maxEdge: number, quality: number): Promise<Blob> {
    let bmp: ImageBitmap
    try { bmp = await createImageBitmap(file) } catch { throw new ImageUploadError('decode') }
    const k = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas')
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
    const ctx = c.getContext('2d')
    if (!ctx) { bmp.close(); throw new ImageUploadError('decode') }
    ctx.drawImage(bmp, 0, 0, c.width, c.height)
    bmp.close()
    const out = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/webp', quality))
    if (!out) throw new ImageUploadError('decode')
    return out
}

export function createImageUploader({
    bucket, folder, maxInputBytes = 15 * 1024 * 1024, maxEdge = 1600, quality = 0.85,
}: Options) {
    return async (file: File): Promise<string> => {
        if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) throw new ImageUploadError('type')
        if (file.size > maxInputBytes) throw new ImageUploadError('size')

        const sb = createClient()
        const { data: { user } } = await sb.auth.getUser()
        if (!user) throw new ImageUploadError('auth')

        const blob = await toWebp(file, maxEdge, quality)
        const path = [user.id, folder, `${await sha256(blob)}.webp`].filter(Boolean).join('/')

        const { error } = await sb.storage.from(bucket).upload(path, blob, {
            contentType: 'image/webp', cacheControl: '31536000', upsert: false,
        })
        // ไฟล์เดียวกันมีอยู่แล้ว = ใช้ซ้ำได้ ไม่ใช่ error
        if (error && !/already exists|duplicate/i.test(error.message)) {
            throw new ImageUploadError('upload', error.message)
        }
        return sb.storage.from(bucket).getPublicUrl(path).data.publicUrl
    }
}