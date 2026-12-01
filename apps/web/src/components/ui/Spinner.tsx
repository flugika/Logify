// ย้ายมาจาก PlayerCard.tsx (ที่นั่นให้ลบฟังก์ชัน Spinner เดิม แล้ว import จากที่นี่แทน)
export function Spinner({ size = 18 }: { size?: number }) {
    return (
        <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false"
            className="animate-spin motion-reduce:animate-none" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <circle cx="12" cy="12" r="9" strokeOpacity=".25" />
            <path d="M21 12a9 9 0 0 0-9-9" />
        </svg>
    )
}
