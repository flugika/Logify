import { notFound } from 'next/navigation'

// จับทุก URL ใต้ /[locale]/... ที่ไม่มีหน้าจริง แล้วส่งไปหน้า not-found ที่มี TopBar/Footer ครอบ
export default function CatchAll() {
    notFound()
}