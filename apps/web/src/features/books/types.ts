/** ตัวเลือกในฟอร์มเขียนบทความ (เบา: ไม่ดึงคำโปรย/ลิงก์) */
export type BookOption = { id: string; title: string; cover_path: string | null }

/** แถวในหน้า "หนังสือของฉัน" */
export type MyBookRow = BookOption & {
    status: 'active' | 'hidden'
    price_thb: number | null
    link_count: number
}

export type BuyLink = { label: string; url: string; price?: number | null }
export type Book = {
    id: string
    title: string
    author_username: string
    owner_id?: string
    author_name?: string
    author_avatar?: string | null
    cover_path?: string | null
    blurb?: string | null
    price_thb?: number | null
    buy_links?: BuyLink[]
}