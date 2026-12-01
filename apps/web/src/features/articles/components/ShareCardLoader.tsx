/**
 * สถานะกำลังสร้างการ์ด: โครงการ์ด (ข้อความเทียม + โลโก้) มีแสงไล่ผ่าน และป้ายเล็กกลางภาพ
 * - first = ยังไม่มีภาพเก่า → วาดโครงเต็ม · ไม่ใช่ first = มีภาพเก่าอยู่ใต้ → วาดแค่ป้ายกับเส้นความคืบหน้า
 * - reduce motion: ไม่เคลื่อนไหว (โครงนิ่ง + ป้ายยังบอกสถานะ)
 */
const CSS = `
@keyframes sl-sweep{0%{transform:translateX(-120%)}100%{transform:translateX(220%)}}
@keyframes sl-spin{to{transform:rotate(360deg)}}
@keyframes sl-bar{0%{transform:translateX(-100%)}100%{transform:translateX(250%)}}
.sl-sweep{animation:sl-sweep 1.6s cubic-bezier(.4,0,.2,1) infinite}
.sl-spin{animation:sl-spin .8s linear infinite}
.sl-bar{animation:sl-bar 1.2s cubic-bezier(.4,0,.2,1) infinite}
@media (prefers-reduced-motion:reduce){.sl-sweep,.sl-spin,.sl-bar{animation:none}}
`

const bar = 'rounded-full bg-text/[0.11]'

export function ShareCardLoader({ first, label }: { first: boolean; label: string }) {
    return (
        <div className="pointer-events-none absolute inset-0">
            <style>{CSS}</style>

            {first && (
                <div aria-hidden className="absolute inset-0 overflow-hidden bg-text/[0.05]">
                    <div className="absolute inset-0 flex flex-col justify-between p-[9%]">
                        <div>
                            <div className="mb-[7%] h-[11%] w-[9%] min-h-[14px] min-w-[14px] rounded-[6px] bg-text/[0.14]" />
                            <div className="space-y-[3.2%]">
                                <div className={`h-[6px] w-[88%] ${bar}`} />
                                <div className={`mt-2 h-[6px] w-[72%] ${bar}`} />
                                <div className={`mt-2 h-[6px] w-[80%] ${bar}`} />
                                <div className={`mt-2 h-[6px] w-[46%] ${bar}`} />
                            </div>
                        </div>
                        <div className="flex items-end justify-between">
                            <div className="space-y-1.5">
                                <div className={`h-[6px] w-14 ${bar}`} />
                                <div className={`h-[5px] w-9 ${bar} opacity-70`} />
                            </div>
                            <div className="h-4 w-14 rounded-[6px] bg-text/[0.1]" />
                        </div>
                    </div>
                    {/* แสงไล่ผ่านโครง */}
                    <div className="sl-sweep absolute inset-y-0 left-0 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-text/[0.1] to-transparent" />
                </div>
            )}

            {!first && (
                <div aria-hidden className="absolute inset-x-0 top-0 h-[3px] overflow-hidden bg-text/[0.08]">
                    <div className="sl-bar h-full w-2/5 rounded-full bg-[rgb(var(--primary))]" />
                </div>
            )}

            {/* ป้ายสถานะ (ประกาศให้ screen reader ด้วย) */}
            <div className="absolute inset-0 grid place-items-center p-3">
                <div role="status" className="inline-flex items-center gap-2 rounded-full bg-[rgb(var(--bg))]/85 py-1.5 pl-2.5 pr-3.5 text-xs font-medium text-text shadow-[0_6px_20px_-6px_rgb(0_0_0/.45),0_0_0_1px_rgb(var(--text)/.12)] backdrop-blur-sm">
                    <span aria-hidden className="sl-spin h-3.5 w-3.5 rounded-full border-2 border-text/25 border-t-[rgb(var(--primary))]" />
                    {label}
                </div>
            </div>
        </div>
    )
}
