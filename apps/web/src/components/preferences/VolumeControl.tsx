'use client'
import { useVolume } from '@/components/preferences/use-volume'

// แถบเสียงสำหรับ UserMenu และ PlayerCard: ลากแล้วเปลี่ยนทันที และใช้ค่าเดียวกับ MusicPlayer
// แถบหดได้เมื่อที่แคบ (มือถือจอเล็ก) แต่ปุ่มกับตัวเลขไม่หด จึงไม่ล้นขอบ
export function VolumeControl({ label }: { label: string }) {
    const { vol, muted, setVol, toggleMute } = useVolume()
    const shown = muted ? 0 : vol
    return (
        <div className="flex min-w-0 items-center gap-1.5">
            <button
                type="button"
                onClick={toggleMute}
                aria-label={label}
                aria-pressed={muted}
                className="btn btn-ghost btn-icon h-7 w-7 shrink-0 border-transparent"
            >
                <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth="2"
                    strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M4 9v6h4l5 4V5L8 9z" />
                    {shown === 0 ? <path d="M17 9l4 6M21 9l-4 6" /> : <path d="M16 9a4 4 0 0 1 0 6" />}
                </svg>
            </button>
            <input
                type="range" min={0} max={100} value={shown} aria-label={label}
                onChange={(e) => setVol(Number(e.target.value))}
                style={{ background: `linear-gradient(to right, rgb(var(--primary)) ${shown}%, rgb(var(--text) / .15) ${shown}%)` }}
                className="h-1 w-24 min-w-10 shrink cursor-pointer appearance-none rounded-full
                    [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:appearance-none
                    [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-primary
                    [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:rounded-full
                    [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-primary"
            />
            <span className="w-7 shrink-0 text-right text-[11px] tabular-nums text-text/70">{shown}</span>
        </div>
    )
}