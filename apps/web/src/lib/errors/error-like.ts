// แปลงค่าอะไรก็ตามที่ถูก throw ให้เป็นรูปเดียว (pure: ใช้ได้ทั้ง server และ browser)
export type ErrorLike = { name: string; message: string; stack?: string }

export function toErrorLike(e: unknown): ErrorLike {
  if (e instanceof Error) return { name: e.name || 'Error', message: e.message || '', stack: e.stack }
  if (typeof e === 'string') return { name: 'Error', message: e }
  if (e && typeof e === 'object') {
    const o = e as { name?: unknown; message?: unknown; stack?: unknown }
    return {
      name: typeof o.name === 'string' && o.name ? o.name : 'Error',
      message: typeof o.message === 'string' ? o.message : safeJson(e),
      stack: typeof o.stack === 'string' ? o.stack : undefined,
    }
  }
  return { name: 'Error', message: String(e) }
}

function safeJson(v: unknown): string {
  try { return JSON.stringify(v) ?? '' } catch { return '' }
}
