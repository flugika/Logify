import { createAdminClient } from '@/lib/supabase/admin'
import { fingerprintOf, topFrame } from './fingerprint'
import { scrubCtx, scrubStack, scrubText, scrubUrl } from './scrub'

export const ERROR_KINDS = ['server', 'client', 'action', 'api'] as const
export type ErrorKind = (typeof ERROR_KINDS)[number]

export type RawError = {
  kind: ErrorKind
  name?: unknown
  message?: unknown
  stack?: unknown
  url?: unknown
  ctx?: unknown
}

export type NormalizedError = {
  fingerprint: string
  kind: ErrorKind
  name: string | null
  message: string
  stack: string | null
  topFrame: string | null
  url: string | null
  locale: 'th' | 'en' | null
  ctx: Record<string, string>
}

export type IngestMeta = { userId?: string | null; ipHash?: string | null; ua?: string | null }
export type IngestResult = 'ok' | 'invalid' | 'limited' | 'error'

export const releaseId = (): string | null =>
  (process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || process.env.NEXT_PUBLIC_RELEASE || '').slice(0, 40) || null

const MALFORMED_BODY = /^(Unexpected (token|non-whitespace character|end of JSON input)|.+ is not valid JSON)/
/** ล้างข้อมูล + คำนวณ fingerprint (pure) · null = ไม่มีอะไรให้เก็บ */
export function normalizeError(raw: RawError): NormalizedError | null {
  if (!(ERROR_KINDS as readonly string[]).includes(raw.kind)) return null
  const name = scrubText(raw.name, 100) || null
  let message = scrubText(raw.message, 500) || name
  if (!message) return null
  let stack = scrubStack(raw.stack)
  if (raw.kind === 'action' && name === 'SyntaxError' && MALFORMED_BODY.test(message)) {
    message = 'Malformed Server Action request body'
    stack = null
  }
  const url = scrubUrl(raw.url)
  const loc = url?.match(/^\/(th|en)(\/|$)/)?.[1]
  if (raw.kind === 'action' && name === 'SyntaxError' && MALFORMED_BODY.test(message)) return null
  return {
    fingerprint: fingerprintOf({ kind: raw.kind, name, message, stack }),
    kind: raw.kind,
    name,
    message,
    stack,
    topFrame: topFrame(stack),
    url,
    locale: loc === 'th' || loc === 'en' ? loc : null,
    ctx: scrubCtx(raw.ctx),
  }
}

/** เขียนลง DB ผ่าน service role · ไม่ throw (error monitor พังต้องไม่ทำให้เว็บพัง) */
export async function ingestNormalized(n: NormalizedError, meta: IngestMeta = {}): Promise<IngestResult> {
  try {
    const { data, error } = await createAdminClient().rpc('error_ingest_svc', {
      p_fingerprint: n.fingerprint,
      p_kind: n.kind,
      p_name: n.name,
      p_message: n.message,
      p_stack: n.stack,
      p_top_frame: n.topFrame,
      p_url: n.url,
      p_locale: n.locale,
      p_release: releaseId(),
      p_user: meta.userId ?? null,
      p_ua: meta.ua ? scrubText(meta.ua, 200) : null,
      p_ip_hash: meta.ipHash ?? null,
      p_ctx: n.ctx,
    })
    if (error) { console.error('[error_ingest]', error.message); return 'error' }
    const r = data as { ok?: boolean; code?: string } | null
    if (r?.ok) return 'ok'
    return r?.code === 'rate_limited' ? 'limited' : 'invalid'
  } catch (e) {
    console.error('[error_ingest]', e)
    return 'error'
  }
}

export async function ingestError(raw: RawError, meta: IngestMeta = {}): Promise<IngestResult> {
  const n = normalizeError(raw)
  return n ? ingestNormalized(n, meta) : 'invalid'
}
