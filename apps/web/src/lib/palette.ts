// แก้ที่นี่ที่เดียว (ค่า RGB ต้องตรงกับ --c-* ใน globals.css)
export const PALETTE = {
    accent: { hue: 31, dark: '227,168,105' },
    plum: { hue: 296, dark: '212,160,222' },
    indigo: { hue: 229, dark: '150,170,235' },
    teal: { hue: 176, dark: '112,200,190' },
    olive: { hue: 74, dark: '193,202,110' },
    wine: { hue: 351, dark: '246,148,156' },
} as const

export type ColorToken = keyof typeof PALETTE
export const COLOR_TOKENS = Object.keys(PALETTE) as ColorToken[] // ลำดับ = ลำดับพาเลตต์
export const tokenVar = (t: string) => `--c-${t}`
export const NEXT_TOKEN = Object.fromEntries(
    COLOR_TOKENS.map((t, i) => [t, COLOR_TOKENS[(i + 1) % COLOR_TOKENS.length]]),
) as Record<ColorToken, ColorToken>