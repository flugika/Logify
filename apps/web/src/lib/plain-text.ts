// แปลง TipTap JSON เป็นข้อความล้วน (บล็อกคั่นด้วยบรรทัดใหม่)
import { TipTapNode } from "@/features/articles/types"

// ใช้ได้ทั้งตรวจภาษาใน editor และเติม articles.plain_text ตอนบันทึก
export function docToPlainText(node: unknown): string {
    const n = node as TipTapNode | null
    if (!n) return ''
    if (n.type === 'text') return n.text ?? ''
    if (n.type === 'hardBreak') return ' '
    const parts = (n.content ?? []).map((c) => docToPlainText(c))
    return n.type === 'doc' ? parts.join('\n') : parts.join('')
}