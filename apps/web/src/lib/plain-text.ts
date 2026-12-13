// แปลง TipTap JSON เป็นข้อความล้วน (บล็อกคั่นด้วยบรรทัดใหม่)
import { TipTapNode } from "@/features/articles/types"

// ใช้ได้ทั้งตรวจภาษาใน editor และเติม articles.plain_text ตอนบันทึก
// บล็อกที่ลูกเป็นบล็อกอีกชั้น: คั่นลูกด้วยบรรทัดใหม่ (ไม่งั้นรายการ/ย่อหน้าใน blockquote ติดกัน "onetwo")
const BLOCK_PARENTS = new Set(['doc', 'bulletList', 'orderedList', 'listItem', 'blockquote', 'taskList', 'taskItem'])

export function docToPlainText(node: unknown): string {
    const n = node as TipTapNode | null
    if (!n) return ''
    if (n.type === 'text') return n.text ?? ''
    if (n.type === 'hardBreak') return ' '
    const parts = (n.content ?? []).map((c) => docToPlainText(c))
    return BLOCK_PARENTS.has(n.type) ? parts.join('\n') : parts.join('')
}