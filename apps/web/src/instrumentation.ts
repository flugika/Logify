// Next 15: onRequestError ถูกเรียกทุกครั้งที่ server render / route handler / server action โยน error ที่ไม่ถูกจับ
// ไฟล์นี้ต้องอยู่ที่ src/instrumentation.ts (ข้างๆ src/app)
//
// สำคัญ: Next คอมไพล์ไฟล์นี้ให้ทั้ง nodejs และ edge ต้องใช้รูป `if (NEXT_RUNTIME === 'nodejs') { await import(...) }` เท่านั้น
// (ไม่ใช่ `!== ... return`) เพราะ Next ตัดกิ่งนี้ออกจาก bundle ของ edge ตอน build ถ้าเขียนแบบอื่น
// โมดูลฝั่ง node (node:crypto, server-only, supabase service role) จะถูกดึงเข้า edge แล้ว build ล้ม
type ReqInfo = { path: string; method: string }
type Ctx = { routerKind?: string; routePath?: string; routeType?: string; renderSource?: string }

export async function register() {}

export async function onRequestError(err: unknown, request: ReqInfo, context: Ctx) {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { reportRequestError } = await import('./instrumentation-node')
    await reportRequestError(err, request, context)
  }
}
