import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

/**
 * วางที่ src/app/favicon.ico/route.ts (และต้องลบไฟล์ src/app/favicon.ico เดิมออก ไม่งั้นชื่อชนกัน)
 * แท็บ/บุ๊กมาร์ก/เบราว์เซอร์ที่ขอ /favicon.ico ตรงๆ จะถูกส่งต่อไปไอคอนตามธีมที่เลือกไว้ (คุกกี้ theme)
 * ไม่แคชถาวร ไม่งั้นเบราว์เซอร์จะจำไอคอนผิดธีมไปนาน
 */
export async function GET(req: Request) {
    const c = (await cookies()).get('theme')?.value
    const file = c === 'dark' ? 'icon-dark.png' : 'icon-light.png'
    const res = NextResponse.redirect(new URL(`/favicon/${file}`, req.url), 307)
    res.headers.set('Cache-Control', 'no-store')
    return res
}