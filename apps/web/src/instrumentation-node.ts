import { captureServerError } from '@/lib/errors/capture'

// โค้ดฝั่ง Node ของ instrumentation.ts (แยกไฟล์ตามคู่มือ Next เพื่อไม่ให้ถูกดึงเข้า edge bundle)
export type ReqInfo = { path: string; method: string }
export type Ctx = { routerKind?: string; routePath?: string; routeType?: string; renderSource?: string }

export async function reportRequestError(err: unknown, request: ReqInfo, context: Ctx): Promise<void> {
  // notFound() / redirect() ไม่ใช่ error จริง
  const digest = (err as { digest?: unknown } | null)?.digest
  if (typeof digest === 'string' && digest.startsWith('NEXT_')) return

  await captureServerError(err, {
    kind: context.routeType === 'action' ? 'action' : context.routeType === 'route' ? 'api' : 'server',
    url: request.path,
    ctx: {
      source: 'instrumentation',
      route: context.routePath,
      routeType: context.routeType,
      renderSource: context.renderSource,
      method: request.method,
      digest: typeof digest === 'string' ? digest : undefined,
    },
  })
}
