export const COVER_RATIO = 16 / 9
export const COVER_OUT_W = 1600

// ความสูง hero = min(16:9 เต็มความกว้างจอ, 60vh) ไม่แตะความกว้าง ปล่อยให้ .bleed จัดการ
export const COVER_HERO_CLASS = 'h-[min(56.25vw,60vh)]'

export const COVER_VIEWS = [
    { key: 'mobile', th: 'มือถือ', en: 'Mobile', w: 390, h: 844, maxW: 220 },
    { key: 'tablet', th: 'แท็บเล็ต', en: 'Tablet', w: 820, h: 1180, maxW: 380 },
    { key: 'desktop', th: 'คอม', en: 'Desktop', w: 1920, h: 1080, maxW: 600 },
] as const

// อัตราส่วนที่ผู้อ่านเห็นจริง: กว้าง / min(กว้าง*9/16, 60% ของสูงจอ)
export const heroRatio = (w: number, h: number) =>
    w / Math.min(w / COVER_RATIO, h * 0.6)

// ปกหน้าโปรไฟล์: เตี้ยลงจาก 3:1/60vh เพื่อให้ Mood Orbit โผล่ในจอแรก (จอ 1920×1080 ปกสูง ~480px)
export const COVER_PROFILE_CLASS = 'aspect-[4/1] min-h-40 max-h-[40vh]'