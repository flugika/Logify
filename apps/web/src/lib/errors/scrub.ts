// ล้างข้อมูลส่วนตัว/ความลับออกจาก error ก่อนเก็บลง DB (pure)
// หลักคิด: เก็บ "อะไรพัง ที่ไหน" ไม่เก็บ "ใครเป็นคนทำ/ข้อมูลของใคร"
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi
const JWT = /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi
const PREFIXED = /\b(?:sk|pk|rk|whsec|sb|ghp|gho|xox[abp])[-_][A-Za-z0-9_-]{10,}/g
const SECRET_KV =
  /\b(token|access_token|refresh_token|apikey|api_key|key|secret|password|passwd|pwd|auth|authorization|code|sig|signature)=([^&\s"')]+)/gi
const LONG_TOKEN = /\b[A-Za-z0-9_-]{40,}\b/g
const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi
// Postgres เก็บ \u0000 ใน text ไม่ได้ · ตัด control char ที่ไม่ใช่ \t \n \r
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g

export function scrubText(s: unknown, max = 500): string {
  if (typeof s !== 'string') return ''
  return s
    .replace(CONTROL, '')
    .replace(JWT, '<jwt>')
    .replace(BEARER, 'Bearer <token>')
    .replace(PREFIXED, '<secret>')
    .replace(SECRET_KV, (_m, k: string) => `${k}=<redacted>`)
    .replace(EMAIL, '<email>')
    .replace(LONG_TOKEN, '<token>')
    .replace(IPV4, '<ip>')
    .trim()
    .slice(0, max)
}

/** เก็บเฉพาะ path (ไม่มี origin / query / hash) และแทน UUID ด้วย :id */
export function scrubUrl(u: unknown): string | null {
  if (typeof u !== 'string') return null
  const s = u.trim()
  if (!/^(\/|https?:\/\/)/i.test(s)) return null
  let path: string
  try { path = new URL(s, 'http://x').pathname } catch { return null }
  try { path = decodeURIComponent(path) } catch { /* คง path ที่ยังเข้ารหัสไว้ */ }
  const out = scrubText(path.replace(UUID, ':id'), 300)
  return out || null
}

/** stack: ตัด origin และ query ออก (เหลือ path ของไฟล์) · สูงสุด 40 บรรทัด / 4000 ตัวอักษร */
export function scrubStack(s: unknown): string | null {
  if (typeof s !== 'string') return null
  const out = s
    .split('\n')
    .slice(0, 40)
    .map((line) =>
      scrubText(
        line
          .replace(/https?:\/\/[^/\s)]+/gi, '')
          .replace(/\?[^\s):]*/g, ''),
        300,
      ),
    )
    .filter(Boolean)
    .join('\n')
    .slice(0, 4000)
  return out || null
}

const CTX_KEYS = ['source', 'digest', 'route', 'routeType', 'renderSource', 'method', 'viewport', 'theme', 'where'] as const

/** context: อนุญาตเฉพาะ key ที่ระบุ ค่าเป็นสตริงสั้นๆ เท่านั้น */
export function scrubCtx(o: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (!o || typeof o !== 'object' || Array.isArray(o)) return out
  const src = o as Record<string, unknown>
  for (const k of CTX_KEYS) {
    const v = src[k]
    if (typeof v !== 'string' && typeof v !== 'number') continue
    const clean = scrubText(String(v), 120)
    if (clean) out[k] = clean
  }
  return out
}
