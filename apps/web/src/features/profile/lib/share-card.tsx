import { ImageResponse } from 'next/og'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getUser, getArticlesByUser, getCategories, getMoods } from '@/lib/data'
import { countArticlesByUser } from '@/features/articles/lib/queries'
import { computeProfileStats } from '@/features/profile/lib/stats'
import { getT } from '@/lib/i18n/t'
import { PALETTE } from '@/lib/palette'
import type { Locale } from '@/lib/i18n'

export const CARD_KINDS = ['og', 'square', 'p45', 'p34', 'story', 'l43'] as const
export type CardKind = (typeof CARD_KINDS)[number]
export const isCardKind = (v: string | null): v is CardKind => !!v && (CARD_KINDS as readonly string[]).includes(v)

// satori ใช้ rgb(var(--x)) ไม่ได้ จึงอ่านค่าโหมดมืดจาก lib/palette.ts (แหล่งเดียวกับที่ต้องตรงกับ globals.css)
const RGB: Record<string, string> = Object.fromEntries(
    Object.entries(PALETTE).map(([token, v]) => [token, v.dark]),
)
const rgb = (t: string, a = 1) => `rgba(${RGB[t] ?? RGB.accent},${a})`
const BG = '32,39,52'
const CREAM = '248,234,220'

// cv = สัดส่วนความสูงของรูปปกด้านบน · orb = เส้นผ่านศูนย์กลาง Mood Orbit (px) · cat/eye = หมวดหลัก (0 = ไม่แสดง)
const L = {
    og: { w: 1200, h: 630, pad: 56, cv: 0.4, av: 118, name: 60, handle: 26, sub: 28, cat: 0, eye: 0, orb: 120, stat: 44, statL: 20, logo: 30, gap: 20 },
    square: { w: 1080, h: 1080, pad: 72, cv: 0.3, av: 150, name: 72, handle: 32, sub: 36, cat: 48, eye: 22, orb: 250, stat: 56, statL: 22, logo: 36, gap: 22 },
    p45: { w: 1080, h: 1350, pad: 80, cv: 0.3, av: 170, name: 88, handle: 38, sub: 42, cat: 68, eye: 26, orb: 370, stat: 72, statL: 26, logo: 44, gap: 26 },
    p34: { w: 1080, h: 1440, pad: 84, cv: 0.3, av: 180, name: 92, handle: 40, sub: 44, cat: 72, eye: 26, orb: 390, stat: 74, statL: 26, logo: 44, gap: 28 },
    story: { w: 1080, h: 1920, pad: 88, cv: 0.33, av: 240, name: 108, handle: 42, sub: 46, cat: 88, eye: 30, orb: 460, stat: 96, statL: 32, logo: 48, gap: 34 },
    l43: { w: 1440, h: 1080, pad: 80, cv: 0.34, av: 170, name: 80, handle: 34, sub: 38, cat: 56, eye: 24, orb: 270, stat: 60, statL: 24, logo: 40, gap: 26 },
} as const

// next/og อ่านฟอนต์จาก next/font ไม่ได้ ต้องใช้ TTF แบบ static
// ลำดับ: ไฟล์ใน src/assets/fonts/ (ถ้าวางไว้) → ไม่มีก็ดึงจาก Google Fonts ตอนเรนเดอร์ครั้งแรกแล้วเก็บในหน่วยความจำ
const fontCache = new Map<string, Promise<ArrayBuffer | Buffer>>()

async function googleFont(family: string, weight: number): Promise<ArrayBuffer> {
    // ไม่ส่ง User-Agent → Google ตอบเป็น TTF (satori อ่าน woff2 ไม่ได้)
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family}:wght@${weight}`)).text()
    const url = css.match(/src:\s*url\((.+?)\)\s*format\('(?:opentype|truetype)'\)/)?.[1]
    if (!url) throw new Error(`font url not found: ${family} ${weight}`)
    const res = await fetch(url)
    if (!res.ok) throw new Error(`font download failed: ${family} ${weight}`)
    return res.arrayBuffer()
}

function loadFont(file: string, family: string, weight: number) {
    let p = fontCache.get(file)
    if (!p) {
        p = readFile(join(process.cwd(), 'src/assets/fonts', file)).catch(() => googleFont(family, weight))
        p.catch(() => fontCache.delete(file)) // พลาดครั้งนี้ ครั้งหน้าลองใหม่
        fontCache.set(file, p)
    }
    return p
}

const loadFonts = () =>
    Promise.all([
        loadFont('NotoSansThai-Regular.ttf', 'Noto+Sans+Thai', 400),
        loadFont('NotoSansThai-Bold.ttf', 'Noto+Sans+Thai', 700),
        loadFont('NotoSerifThai-Bold.ttf', 'Noto+Serif+Thai', 700),
    ])

export async function renderShareCard(username: string, locale: Locale, kind: CardKind) {
    const [u, list, categories, moods, [sans, sansB, serifB], total] = await Promise.all([
        getUser(username), getArticlesByUser(username), getCategories(), getMoods(), loadFonts(), countArticlesByUser(username),
    ])
    if (!u) return null

    const p = getT(locale).profileDict
    const s = computeProfileStats(list, categories, moods)
    const [c1, c2, c3] = s.palette
    const z = L[kind]
    const nm = (x: { name_th: string; name_en: string }) => (locale === 'th' ? x.name_th : x.name_en)
    const wide = z.w > z.h * 1.2 // og, 4:3 → ตัวตนเรียงแนวนอน
    const showCat = z.cat > 0 && !!s.topCategory
    const sub = u.tagline || (!showCat && s.topCategory ? p.signature(nm(s.topCategory)) : '')
    const tracking = locale === 'en' ? 4 : 0 // ไทยห้ามเว้นตัวอักษร สระ/วรรณยุกต์จะแตก
    const stats = [
        { n: total, label: p.stories },
        ...(s.totalMinutes > 0 ? [{ n: s.totalMinutes, label: p.minutes }] : []),
        ...(s.soundtrackCount > 0 ? [{ n: s.soundtrackCount, label: p.soundtrack }] : []),
    ]
    const numColors = [c1, c2, c3]

    // ---- เรขาคณิต: ให้ avatar คร่อมขอบล่างของปกพอดี ----
    const coverH = Math.round(z.h * z.cv)
    const logoRowH = Math.round(z.logo * 1.4)
    const ring = z.av + 12
    const topSpacer = Math.max(0, coverH - z.pad - logoRowH - Math.round(ring / 2))
    const hasCover = !!u.cover_path
    const tall = z.h > z.w * 1.5 // story: มีบรรทัดแบรนด์ท้ายการ์ด
    // ตั้ง NEXT_PUBLIC_SITE_URL (เช่น https://logify.example) เพื่อให้การ์ดแสดงลิงก์เต็ม ไม่ตั้ง = แสดงเฉพาะ @username
    const host = (process.env.NEXT_PUBLIC_SITE_URL ?? '').replace(/^https?:\/\//, '').replace(/\/$/, '')
    const profileUrl = host ? `${host}/u/${u.username}` : `@${u.username}`

    // ---- Mood Orbit: วงแหวนเกลียว ความยาวส่วนโค้ง = % จริง (พอร์ตจาก MoodPrint บนเว็บ) ----
    const OR0 = 88
    const OSTEP = 12
    const OSW = 8
    let cum = 0
    const rings = s.moodShares.map((m, i) => {
        const r = OR0 - i * OSTEP
        const c = 2 * Math.PI * r
        const len = Math.max(1, (m.pct / 100) * c - OSW)
        const rot = -90 + cum * 3.6 + (OSW / 2 / c) * 360
        cum += m.pct
        return { m, r, c, len, rot }
    })
    const topMood = s.moodShares[0]
    const legend = s.moodShares
    const legendFont = z.statL + 9
    const legendDot = Math.round(legendFont * 0.62) // จุดสีใหญ่พอแยกสีออกบนมือถือ
    // ชื่อยาว → ย่อฟอนต์ลงตามความยาว (ไม่ต่ำกว่า 55%) แล้วที่เหลือตัดเป็น 2 บรรทัด ไม่ให้ล้นไปชนวงหรือขอบการ์ด
    const catName = s.topCategory ? nm(s.topCategory) : ''
    const catSize = Math.max(Math.round(z.cat * 0.55), Math.round(z.cat * Math.min(1, 12 / Math.max(1, [...catName].length))))
    const moodName = topMood ? nm(topMood) : ''
    const orbNameSize = Math.max(Math.round(z.orb * 0.06), Math.round(z.orb * 0.095 * Math.min(1, 9 / Math.max(1, [...moodName].length))))

    // satori: ทุก div ที่มีลูกหลายตัวต้อง display:flex และข้อความต้องเป็นสตริงเดียว (ใช้ template string)
    const img = (
        <div
            style={{
                position: 'relative', width: z.w, height: z.h, display: 'flex', flexDirection: 'column',
                padding: z.pad, color: `rgb(${CREAM})`, fontFamily: 'Sans', backgroundColor: `rgb(${BG})`,
                backgroundImage: `radial-gradient(circle at 15% ${hasCover ? 45 : 12}%, ${rgb(c1, hasCover ? 0.22 : 0.7)}, transparent 55%), radial-gradient(circle at 92% 38%, ${rgb(c2, 0.4)}, transparent 50%), radial-gradient(circle at 35% 108%, ${rgb(c3, 0.55)}, transparent 55%)`,
            }}
        >
            {/* ปก: รูปของนักเขียน (ถ้ามี) + แสงสีประจำตัว ไล่เฟดลงพื้นหลัง */}
            {hasCover && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={u.cover_path!} width={z.w} height={coverH} style={{ position: 'absolute', left: 0, top: 0, objectFit: 'cover' }} alt="" />
            )}
            <div
                style={{
                    position: 'absolute', left: 0, top: 0, width: z.w, height: coverH + 2, display: 'flex',
                    backgroundImage: hasCover
                        ? `linear-gradient(to bottom, rgba(${BG},0.6), rgba(${BG},0.1) 28%, rgba(${BG},0.55) 65%, rgb(${BG})), linear-gradient(115deg, ${rgb(c1, 0.35)}, transparent 50%, ${rgb(c3, 0.35)})`
                        : `linear-gradient(to bottom, rgba(${BG},0), rgba(${BG},0.35))`,
                }}
            />

            <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', flexGrow: 1 }}>
                {/* โลโก้ */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, height: logoRowH }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, height: z.logo }}>
                        {[0.5, 1, 0.72].map((h, i) => (
                            <div key={i} style={{ display: 'flex', width: Math.round(z.logo * 0.16), height: Math.round(z.logo * h), borderRadius: 9999, background: rgb([c1, c2, c3][i]) }} />
                        ))}
                    </div>
                    <div style={{ display: 'flex', fontFamily: 'Serif', fontWeight: 700, fontSize: z.logo, letterSpacing: 1, textShadow: '0 2px 14px rgba(0,0,0,0.65)' }}>Logify</div>
                    <div style={{ display: 'flex', flexGrow: 1 }} />
                    <div style={{ display: 'flex', fontSize: Math.round(z.logo * 0.5), opacity: 0.92, textShadow: '0 2px 14px rgba(0,0,0,0.75)' }}>{profileUrl}</div>
                </div>

                <div style={{ display: 'flex', height: topSpacer }} />

                {/* ตัวตน */}
                <div style={{ display: 'flex', flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'center' : 'flex-start', gap: z.pad * 0.4 }}>
                    <div style={{ position: 'relative', display: 'flex', width: ring, height: ring }}>
                        {/* วงคลื่นเสียงแผ่ออกจาก avatar */}
                        {[1, 2].map((k) => (
                            <div
                                key={k}
                                style={{
                                    position: 'absolute', display: 'flex', borderRadius: 9999,
                                    left: -k * 30, top: -k * 30, width: ring + k * 60, height: ring + k * 60,
                                    border: `2px solid ${rgb(c2, 0.42 / k)}`,
                                }}
                            />
                        ))}
                        <div
                            style={{
                                display: 'flex', width: ring, height: ring, borderRadius: 9999, padding: 6,
                                backgroundImage: `linear-gradient(140deg, ${rgb(c1)}, ${rgb(c2)}, ${rgb(c3)})`,
                                boxShadow: `0 0 90px ${rgb(c2, 0.55)}`,
                            }}
                        >
                            {u.avatar_path ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={u.avatar_path} width={z.av} height={z.av} style={{ borderRadius: 9999, objectFit: 'cover' }} alt="" />
                            ) : (
                                <div style={{ display: 'flex', width: z.av, height: z.av, borderRadius: 9999, alignItems: 'center', justifyContent: 'center', background: `rgb(${BG})`, fontFamily: 'Serif', fontWeight: 700, fontSize: z.av * 0.45 }}>
                                    {u.pen_name[0]?.toUpperCase() ?? '?'}
                                </div>
                            )}
                        </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 12, ...(wide ? { flex: 1 } : {}) }}>
                        <div style={{ display: 'flex', fontFamily: 'Serif', fontWeight: 700, fontSize: z.name, lineHeight: 1.3 }}>{u.pen_name}</div>
                        <div style={{ display: 'flex', fontSize: z.handle, padding: '4px 20px', borderRadius: 9999, backgroundColor: `rgba(${CREAM},0.1)`, border: `2px solid rgba(${CREAM},0.16)` }}>{`@${u.username}`}</div>
                        {sub ? <div style={{ display: 'flex', fontSize: z.sub, lineHeight: 1.45, marginTop: 4, opacity: 0.92 }}>{sub}</div> : null}
                    </div>
                </div>

                <div style={{ display: 'flex', flexGrow: 1 }} />

                {/* ล่าง: Mood Orbit + หมวดหลัก + legend → สถิติ */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: z.gap }}>
                    {(rings.length > 0 || showCat) && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: z.pad * 0.55 }}>
                            {rings.length > 0 && topMood && (
                                <div style={{ position: 'relative', display: 'flex', width: z.orb, height: z.orb, flexShrink: 0 }}>
                                    {/* แสงเรืองหลังวง */}
                                    <div
                                        style={{
                                            position: 'absolute', display: 'flex', left: -z.orb * 0.15, top: -z.orb * 0.15,
                                            width: z.orb * 1.3, height: z.orb * 1.3,
                                            backgroundImage: `radial-gradient(circle, ${rgb(topMood.token as string, 0.28)}, transparent 62%)`,
                                        }}
                                    />
                                    <svg width={z.orb} height={z.orb} viewBox="0 0 200 200" style={{ position: 'absolute', left: 0, top: 0 }}>
                                        {rings.map(({ m, r }) => (
                                            <circle key={`t-${m.slug}`} cx="100" cy="100" r={r} fill="none" stroke={`rgba(${CREAM},0.09)`} strokeWidth={OSW} />
                                        ))}
                                        {rings.map(({ m, r, c, len, rot }) => (
                                            <circle
                                                key={m.slug}
                                                cx="100"
                                                cy="100"
                                                r={r}
                                                fill="none"
                                                stroke={rgb(m.token as string)}
                                                strokeWidth={OSW}
                                                strokeLinecap="round"
                                                strokeDasharray={`${len} ${c}`}
                                                transform={`rotate(${rot} 100 100)`}
                                            />
                                        ))}
                                    </svg>
                                    <div style={{ position: 'absolute', left: 0, top: 0, width: z.orb, height: z.orb, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: Math.round(z.orb * 0.5), color: rgb(topMood.token as string) }}>
                                            <div style={{ display: 'flex', justifyContent: 'center', textAlign: 'center', fontFamily: 'Serif', fontWeight: 700, fontSize: orbNameSize, lineHeight: 1.2, lineClamp: 1, wordBreak: 'break-word' }}>{moodName}</div>
                                            <div style={{ display: 'flex', fontSize: Math.round(z.orb * 0.065), lineHeight: 1.2, opacity: 0.8 }}>{`${topMood.pct}%`}</div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, gap: z.gap * 0.7 }}>
                                {showCat && s.topCategory && (
                                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                                        <div style={{ display: 'flex', fontSize: z.eye, letterSpacing: tracking, textTransform: 'uppercase', opacity: 0.75 }}>{p.writesMostly}</div>
                                        <div style={{ display: 'flex', fontFamily: 'Serif', fontWeight: 700, fontSize: catSize, lineHeight: 1.3, lineClamp: 2, wordBreak: 'break-word', color: rgb(s.topCategory.color_token ?? c1) }}>{catName}</div>
                                    </div>
                                )}
                                {legend.length > 0 && (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                        {legend.map((m) => (
                                            <div key={m.slug} style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: legendFont }}>
                                                <div style={{ display: 'flex', flexShrink: 0, width: legendDot, height: legendDot, borderRadius: 9999, background: rgb(m.token as string) }} />
                                                <div style={{ display: 'flex', minWidth: 0, lineClamp: 1, wordBreak: 'break-word' }}>{nm(m)}</div>
                                                <div style={{ display: 'flex', flexGrow: 1, height: 2, marginLeft: 4, marginRight: 4, marginTop: Math.round(legendFont * 0.25), backgroundColor: `rgba(${CREAM},0.16)` }} />
                                                <div style={{ display: 'flex', opacity: 0.8 }}>{`${m.pct}%`}</div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* สถิติ: ตัวเลขเด่นสีพาเลตต์ คั่นด้วยเส้นบาง ไม่มีกล่อง */}
                    <div style={{ display: 'flex', alignItems: 'flex-start', paddingTop: z.gap * 0.8, borderTop: `2px solid rgba(${CREAM},0.14)` }}>
                        {stats.map((x, i) => (
                            <div
                                key={x.label}
                                style={{
                                    display: 'flex', flexDirection: 'column',
                                    ...(i > 0 ? { marginLeft: z.pad * 0.45, paddingLeft: z.pad * 0.45, borderLeft: `2px solid rgba(${CREAM},0.16)` } : {}),
                                }}
                            >
                                <div style={{ display: 'flex', fontFamily: 'Serif', fontWeight: 700, fontSize: z.stat, lineHeight: 1.15, color: rgb(numColors[i % 3]) }}>{x.n.toLocaleString('en-US')}</div>
                                <div style={{ display: 'flex', fontSize: z.statL, opacity: 0.75 }}>{x.label}</div>
                            </div>
                        ))}
                    </div>

                    {tall && (
                        <div style={{ display: 'flex', justifyContent: 'center', marginTop: z.gap * 0.4, fontSize: z.statL, opacity: 0.55, letterSpacing: tracking }}>
                            {'Logify — stories with a soundtrack'}
                        </div>
                    )}
                </div>
            </div>
        </div>
    )

    return new ImageResponse(img, {
        width: z.w, height: z.h,
        fonts: [
            { name: 'Sans', data: sans, weight: 400, style: 'normal' },
            { name: 'Sans', data: sansB, weight: 700, style: 'normal' },
            { name: 'Serif', data: serifB, weight: 700, style: 'normal' },
        ],
        headers: {
            // dev: ไม่แคช (เดิม stale-while-revalidate 1 วัน ทำให้เบราว์เซอร์เสิร์ฟการ์ดเก่าค้าง)
            'Cache-Control': process.env.NODE_ENV === 'production'
                ? 'public, max-age=60, s-maxage=3600, stale-while-revalidate=600'
                : 'no-store',
        },
    })
}