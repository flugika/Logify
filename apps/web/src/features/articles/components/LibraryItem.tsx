'use client'
// src/features/articles/components/LibraryItem.tsx
import { createContext, useContext, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { setLike, setSave } from '@/features/engagement/lib/actions'
import { useToast } from '@/components/ui/Toast'
import { Tooltip } from '@/components/ui/Tooltip' // ปรับ path ให้ตรงโปรเจกต์

type Ctx = { remove: () => void; kind: 'saved' | 'liked'; label: string }
const ItemCtx = createContext<Ctx | null>(null)

/**
 * ห่อการ์ดในคลัง: ถือสถานะ "เอาออก" (optimistic) แล้วแชร์ให้ LibraryRemoveButton
 * - tile: ปุ่มอยู่ในปกที่เอียง (จึงเอียงตามปก)
 * - featured: ปุ่มอยู่มุมขวาบนของการ์ดทั้งใบ ไม่บังรูป
 * - กดแล้วการ์ดหายทันที ถ้าเซิร์ฟเวอร์ปฏิเสธจะกลับมาและแจ้ง
 * - ส่งสถานะ "ปิด" ไม่ใช่ toggle จึงกดซ้ำไม่เพี้ยน
 *
 * จำ "id ที่ถูกเอาออก" ไม่ใช่ boolean:
 * ใบเด่นอยู่ตำแหน่งเดิมเสมอ พอใบเด่นถูกลบแล้วหน้า refresh เรื่องถัดไปจะเลื่อนขึ้นมาแทน
 * React ใช้ component ตัวเดิมซ้ำ ถ้าเป็น boolean เรื่องใหม่จะติดสถานะ "หาย" ไปด้วย
 */
export function LibraryItem({
    articleId, kind, label, doneText, failText, children,
}: {
    articleId: string
    kind: 'saved' | 'liked'
    label: string
    doneText: string
    failText: string
    children: ReactNode
}) {
    const router = useRouter()
    const { showToast } = useToast()
    const [goneId, setGoneId] = useState<string | null>(null)
    const busy = useRef(false)

    if (goneId === articleId) return null

    const remove = async () => {
        if (busy.current) return
        busy.current = true
        setGoneId(articleId)
        // คืนการ์ดกลับมาเฉพาะเรื่องนี้ (ถ้าระหว่างรอมีเรื่องอื่นมาแทนที่แล้วก็ไม่ไปแตะ)
        const restore = () => setGoneId((id) => (id === articleId ? null : id))
        try {
            const r = await (kind === 'saved' ? setSave : setLike)(articleId, false)
            if (r.ok) {
                showToast(doneText, 'info')
                router.refresh() // ให้ใบเด่น รายการ จำนวนบนแท็บ และกองปก ตามค่าจริง
            } else {
                restore()
                showToast(failText, 'info')
            }
        } catch {
            restore()
            showToast(failText, 'info')
        } finally {
            busy.current = false
        }
    }

    return (
        <ItemCtx.Provider value={{ remove, kind, label }}>
            <div className="group/item relative h-full">{children}</div>
        </ItemCtx.Provider>
    )
}

/**
 * ปุ่มเอาออก — ส่งเป็น cornerAction ให้ StoryTile / FeaturedArticle
 * tile = ใต้ป้ายภาษาในปก (ปกเป็น pointer-events-none จึงต้องคืนให้กดได้)
 * featured = มุมขวาบนของการ์ด
 */
export function LibraryRemoveButton({ placement }: { placement: 'tile' | 'featured' }) {
    const ctx = useContext(ItemCtx)
    if (!ctx) return null
    const { remove, kind, label } = ctx

    return (
        <span
            className={`absolute z-20 ${placement === 'featured'
                ? 'right-5 top-5'
                : 'pointer-events-auto right-3 top-14'}`}
        >
            <Tooltip content={label} portal describe={false} side="bottom">
                <button
                    type="button"
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); remove() }}
                    aria-label={label}
                    className="grid h-10 w-10 touch-manipulation place-items-center rounded-full bg-black/60 text-white shadow-[0_8px_20px_-8px_rgb(0_0_0/.7)] ring-1 ring-white/15 backdrop-blur-md transition-[opacity,background-color,transform,box-shadow] duration-200 ease-[cubic-bezier(.2,.8,.2,1)] hover:scale-110 hover:bg-[rgb(var(--danger))] hover:text-[rgb(var(--danger-fg))] hover:shadow-[0_10px_24px_-8px_rgb(var(--danger)/.9)] focus-visible:opacity-100 focus-visible:scale-100 active:scale-90 motion-reduce:transition-none motion-reduce:hover:scale-100 motion-reduce:active:scale-100 [@media(hover:hover)]:scale-75 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/item:scale-100 [@media(hover:hover)]:group-hover/item:opacity-100 [@media(hover:hover)]:group-focus-within/item:scale-100 [@media(hover:hover)]:group-focus-within/item:opacity-100"
                >
                    <svg viewBox="0 0 24 24" width={16} height={16} fill="currentColor" aria-hidden="true">
                        {kind === 'saved'
                            ? <path d="M6 4h12v17l-6-4-6 4V4Z" />
                            : <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" />}
                    </svg>
                </button>
            </Tooltip>
        </span>
    )
}