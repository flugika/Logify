import Link from 'next/link'
import type { ReactNode } from 'react'

type Props<T> = {
    items: readonly T[]
    query: string
    getKey: (item: T) => string
    /** วาดแต่ละรายการ: ส่งการ์ด/แถวของหน้านั้นเข้ามา */
    renderItem: (item: T) => ReactNode
    /** ลิงก์กลับไปหน้าเดิมที่ไม่มีคำค้น (ใช้ buildHref) */
    clearHref: string
    labels: {
        summary: (count: number, query: string) => string
        empty: (query: string) => string
        emptyHint: string
        clear: string
    }
    /** คลาสของกลุ่มรายการ (ค่าเริ่มต้น: เรียงลงล่างเว้นระยะ) */
    listClassName?: string
}

/** ส่วนแสดงผลการค้นหา: หัวข้อสรุปจำนวน + รายการ + หน้าไม่พบผล ใช้ได้กับข้อมูลทุกชนิด */
export function SearchResults<T>({
    items, query, getKey, renderItem, clearHref, labels, listClassName = 'mt-4 space-y-4',
}: Props<T>) {
    if (items.length === 0) {
        return (
            <div className="flex flex-col items-center rounded-[28px] border-2 border-dashed border-text/15 px-6 py-16 text-center">
                <p className="max-w-[24rem] font-serif text-xl font-bold">{labels.empty(query)}</p>
                <p className="mt-2 max-w-[24rem] text-sm text-text/60">{labels.emptyHint}</p>
                <Link href={clearHref} className="btn btn-ghost mt-6">{labels.clear}</Link>
            </div>
        )
    }
    return (
        <section>
            <h2 className="font-serif text-xl font-bold">{labels.summary(items.length, query)}</h2>
            <div className={listClassName}>
                {items.map((item) => <div key={getKey(item)}>{renderItem(item)}</div>)}
            </div>
        </section>
    )
}