import type { ReactNode } from 'react'

/**
 * โครงหน้า auth
 * - ไม่มี aside: คอลัมน์เดียว กว้าง ~384px (login / forgot / reset)
 * - มี aside (signup): ใช้ .bleed ทะลุความกว้างของ layout หลักที่แคบ (ของเดิมที่ใช้กับปกเต็มจอ)
 *   แล้วจัดกลางที่ max 70rem เดสก์ท็อปแบ่งฟอร์ม 26rem + แผงตัวอย่างที่เหลือ
 *   มือถือ: คอลัมน์เดียว โชว์ intro บรรทัดเดียวเหนือฟอร์ม
 */
export function AuthShell({ children, aside, intro }: { children: ReactNode; aside?: ReactNode; intro?: ReactNode }) {
    if (!aside) {
        return <div className="mx-auto w-full max-w-sm px-4 py-10 sm:py-16">{children}</div>
    }
    return (
        <div className="bleed">
            <div className="mx-auto grid w-full max-w-[70rem] px-4 py-10 sm:px-6 sm:py-16 lg:grid-cols-[26rem_minmax(0,1fr)] lg:items-center lg:gap-16 xl:gap-24">
                <div className="mx-auto w-full max-w-sm lg:mx-0 lg:max-w-none">
                    {intro && <div className="mb-6 lg:hidden">{intro}</div>}
                    {children}
                </div>
                <div className="hidden lg:block">{aside}</div>
            </div>
        </div>
    )
}