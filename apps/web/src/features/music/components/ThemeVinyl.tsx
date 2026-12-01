// แผ่นเสียงของเพลงประจำตัว: ใช้คลาส vinyl-* เดิม · thumbnail เป็นป้ายกลางแผ่น
// หมุนเฉพาะตอน spinning (ใช้ animation-play-state เพื่อไม่ให้แผ่นดีดกลับมุมเดิมตอนหยุด)
// reduced-motion: .vinyl-spin ถูกปิดใน globals.css อยู่แล้ว
export function ThemeVinyl({ thumb, spinning = false, className = '' }: { thumb?: string | null; spinning?: boolean | 'hover'; className?: string }) {
  const hover = spinning === 'hover' // หมุนเมื่อ hover/โฟกัส แถวที่ครอบต้องมีคลาส group
  return (
    <div aria-hidden className={`relative aspect-square shrink-0 ${className}`}>
      <div
        className={`vinyl-disc vinyl-spin absolute inset-0 rounded-full ${hover ? '[animation-play-state:paused] group-hover:[animation-play-state:running] group-focus-visible:[animation-play-state:running]' : ''}`}
        style={{ ...(hover ? null : { animationPlayState: spinning ? 'running' : 'paused' }), boxShadow: '0 12px 22px -12px rgb(0 0 0 / .6), inset 0 0 0 2px rgb(255 255 255 / .07)' }}
      >
        <div className="vinyl-grooves absolute inset-0 rounded-full" />
        <div className="vinyl-label absolute inset-[28%] overflow-hidden rounded-full">
          {thumb && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumb} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
          )}
        </div>
        <div className="vinyl-sheen absolute inset-0 rounded-full" />
        <span className="absolute left-1/2 top-1/2 h-[7%] w-[7%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-bg" />
      </div>
    </div>
  )
}