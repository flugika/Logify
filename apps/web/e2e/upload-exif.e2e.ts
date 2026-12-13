// UT-UPL-18: รัน createImageUploader ตัวจริงใน Chromium กับ JPEG ที่มี EXIF แล้วตรวจไฟล์ที่จะถูกอัปโหลด
// ไม่ต้องใช้ Supabase (stub) และไม่ต้องใช้หน้าเว็บของแอป
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test, expect } from '@playwright/test'
import ts from 'typescript'

test('UT-UPL-18 EXIF/GPS is stripped by the canvas re-encode', async ({ page }) => {
    const src = readFileSync(join(process.cwd(), 'src/lib/images/upload.ts'), 'utf8')
        .replace(/^import \{ createClient \}.*$/m, 'const createClient = () => (window as any).__sb')
    const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText

    // origin https ปลอม: crypto.subtle ใช้ได้เฉพาะ secure context
    await page.route('https://upload.test/**', (r) => r.request().url().endsWith('upload.js')
        ? r.fulfill({ contentType: 'text/javascript', body: js })
        : r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://upload.test/')

    const res = await page.evaluate(async () => {
        const MARK = 'GPS-SECRET-13.7563,100.5018'
        const c = document.createElement('canvas'); c.width = 40; c.height = 20
        c.getContext('2d')!.fillRect(0, 0, 20, 20)
        const jpg = new Uint8Array(await (await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/jpeg'))).arrayBuffer())

        // APP1: "Exif\0\0" + TIFF (little-endian) 1 tag: ImageDescription = MARK
        const bytes = (s: string) => [...s].map((x) => x.charCodeAt(0))
        const le = (n: number, len: number) => Array.from({ length: len }, (_, i) => (n >> (8 * i)) & 255)
        const value = [...bytes(MARK), 0]
        const tiff = [...bytes('II'), ...le(42, 2), ...le(8, 4), ...le(1, 2),
        ...le(0x010e, 2), ...le(2, 2), ...le(value.length, 4), ...le(26, 4), ...le(0, 4), ...value]
        const body = [...bytes('Exif'), 0, 0, ...tiff]
        const size = body.length + 2
        const input = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, size >> 8, size & 255, ...body, ...jpg.slice(2)])

        let out: Blob | undefined
            ; (window as unknown as { __sb: unknown }).__sb = {
                auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
                storage: {
                    from: () => ({
                        upload: async (_p: string, b: Blob) => { out = b; return { error: null } },
                        getPublicUrl: () => ({ data: { publicUrl: 'x' } }),
                    })
                },
            }
        const url = '/upload.js'
        const { createImageUploader } = await import(url)
        await createImageUploader({ bucket: 'image' })(new File([input], 'gps.jpg', { type: 'image/jpeg' }))

        const text = async (b: Blob) => new TextDecoder('latin1').decode(await b.arrayBuffer())
        return { MARK, type: out!.type, before: await text(new Blob([input])), after: await text(out!) }
    })

    expect(res.before).toContain(res.MARK) // control: ไฟล์ต้นทางมีข้อมูลจริง
    expect(res.type).toBe('image/webp')
    expect(res.after.slice(8, 12)).toBe('WEBP')
    expect(res.after).not.toContain(res.MARK)
    expect(res.after).not.toContain('EXIF')
})
