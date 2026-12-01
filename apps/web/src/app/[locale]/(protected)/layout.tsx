import { requireUser } from '@/lib/auth/guards'

// ด่านเสริมจาก middleware: path ที่มีจุด (เช่น /th/articles/abc.def/edit) ถูก matcher ข้าม จึงเช็กซ้ำที่นี่
// ข้อควรจำ: layout กับ page render ขนานกัน ไม่ใช่ตามลำดับ และ layout ไม่ render ใหม่ตอนนำทางในแอป
// ห้ามใช้ที่นี่เป็นด่านเดียวของข้อมูล ข้อมูลจริงถูกกันที่ RLS และการเช็กใน server action
export default async function ProtectedLayout({
    children,
    params,
}: {
    children: React.ReactNode
    params: Promise<{ locale: string }>
}) {
    const { locale } = await params
    await requireUser(locale, `/${locale}`)
    return <>{children}</>
}