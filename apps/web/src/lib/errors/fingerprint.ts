import { createHash } from 'node:crypto'

// ลายนิ้วมือของ error: error ต้นเหตุเดียวกันต้องได้ค่าเดิมแม้เลข id / เวอร์ชัน build เปลี่ยน
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi

export function normalizeMessage(m: string): string {
  return m
    .replace(UUID, '<id>')
    .replace(/https?:\/\/\S+/gi, '<url>')
    .replace(/\b0x[0-9a-f]+\b/gi, '<hex>')
    .replace(/\b[0-9a-f]{12,}\b/gi, '<hex>')
    .replace(/\d{3,}/g, '<n>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300)
}

function parseFrame(line: string): string | null {
  let fn = ''
  let loc = ''
  const v8 = line.match(/^\s*at\s+(?:async\s+)?(.*?)\s+\((.*)\)\s*$/)
  if (v8) { fn = v8[1]; loc = v8[2] }
  else {
    const bare = line.match(/^\s*at\s+(?:async\s+)?(.+)$/)
    if (bare) loc = bare[1]
    else {
      const ff = line.match(/^\s*(.*?)@(.+)$/) // Firefox / Safari
      if (!ff) return null
      fn = ff[1]; loc = ff[2]
    }
  }
  loc = loc
    .replace(/:\d+(?::\d+)?$/, '')                       // บรรทัด:คอลัมน์ เปลี่ยนทุก build
    .replace(/^[a-z-]+:\/\/\/?[^/]*/i, '')               // origin / webpack-internal:///
    .replace(/[?#].*$/, '')
    .replace(/[-.][0-9a-f]{8,}(?=\.[a-z]+$)/i, '')       // hash ในชื่อไฟล์ chunk
  return `${fn} @ ${loc}`.trim().slice(0, 200)
}

/** เฟรมบนสุดที่เป็นโค้ดของเรา (ข้าม node: และ node_modules ถ้ามีเฟรมอื่น) แล้ว normalize */
export function topFrame(stack?: string | null): string | null {
  if (!stack) return null
  let fallback: string | null = null
  for (const line of stack.split('\n')) {
    const f = parseFrame(line)
    if (!f) continue
    fallback ??= f
    if (!/node:|node_modules/.test(line)) return f
  }
  return fallback
}

export type FingerprintInput = { kind: string; name?: string | null; message: string; stack?: string | null }

export function fingerprintOf(i: FingerprintInput): string {
  const parts = [i.kind, i.name ?? '', normalizeMessage(i.message), topFrame(i.stack) ?? '']
  return createHash('sha256').update(parts.join('\n')).digest('hex').slice(0, 32)
}
