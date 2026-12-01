/**
 * แยก "ท่อนที่เลือกแชร์ได้" ออกจากเอกสาร TipTap (เก็บ format ครบ เพื่อให้การ์ด/ตัวเลือกหน้าตาเหมือน StoryRenderer)
 * - 1 บล็อก = 1 ท่อน (ย่อหน้า, หัวข้อ, บทพูด, คำคม, จดหมาย, กลอน, ฟองแชท)
 * - ข้าม sceneBreak / figure / บล็อกว่าง
 * - ไฟล์นี้บริสุทธิ์ (ไม่มี server-only) ใช้ได้ทั้ง server, route และ client
 * - ดัชนี i = ตำแหน่งในลิสต์นี้ ไม่ใช่ตำแหน่งในเอกสาร
 */
export type ShareKind = 'paragraph' | 'heading' | 'dialogue' | 'pullQuote' | 'letter' | 'verse' | 'chat'

/** ข้อความหนึ่งช่วงที่ format เหมือนกัน (b=หนา i=เอียง s=ขีดฆ่า c=สีตัวอักษร h=สีไฮไลต์ — c/h เป็นชื่อ token) */
export type Run = { t: string; b?: 1; i?: 1; s?: 1; c?: string; h?: string }

export type ShareUnit = {
    i: number
    kind: ShareKind
    /** ข้อความล้วน (ใช้คิดความยาว/แฮช/aria) */
    text: string
    runs: Run[]
    /** จำนวนตัวอักษร (code point) ของข้อความเต็ม แม้ runs จะถูกย่อสำหรับพรีวิวแล้ว */
    n: number
    /** hash ของข้อความเต็ม ไว้เช็กว่าบทความถูกแก้หลังผู้ใช้เลือกไหม */
    h: string
    /** จำนวนตัวอักษรที่กินพื้นที่จริงต่อบรรทัด (ไม่นับสระ/วรรณยุกต์ที่ซ้อนบน) ใช้ประมาณความสูงบนการ์ด */
    ln: number[]
    side?: 'in' | 'out' // chat
    align?: 'center' | 'right' // paragraph / heading
    dropcap?: 1
    level?: 3 // heading (ไม่มี = h2)
    /** ประโยคในบล็อก (เฉพาะย่อหน้า/คำคมบรรทัดเดียวที่มี ≥ 2 ประโยค): [เริ่ม, จบ) เป็นตำแหน่งในข้อความเต็ม + จำนวนตัวอักษรที่กินพื้นที่ */
    sent?: [number, number, number][]
}

type M = { type?: string; attrs?: Record<string, unknown> }
type N = { type?: string; attrs?: Record<string, unknown>; content?: N[]; text?: string; marks?: M[] }

const KINDS: ReadonlySet<string> = new Set(['paragraph', 'heading', 'dialogue', 'pullQuote', 'letter', 'verse', 'chat'])
const tok = (v: unknown) => (typeof v === 'string' && /^[a-z]{2,12}$/.test(v) ? v : 'accent')

/** FNV-1a 32 บิต: เร็ว สั้น พอสำหรับตรวจว่า "เปลี่ยนไหม" (ไม่ใช่งานความปลอดภัย) */
export function hashText(s: string): string {
    let h = 0x811c9dc5
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i)
        h = Math.imul(h, 0x01000193)
    }
    return (h >>> 0).toString(36)
}

/** hash ของช่วงที่เลือก (ต่อ hash ของแต่ละท่อน ใช้ได้แม้ฝั่ง client มีแค่ข้อความย่อ) */
export function rangeHash(units: readonly ShareUnit[], s: number, e: number): string {
    return hashText(units.slice(s, e + 1).map((u) => u.h).join('|'))
}

/** hash ของท่อนที่เลือกหลายช่วง (ต่อ hash ของทุกบล็อกในทุกช่วงตามลำดับ) */
export function selectionHash(units: readonly ShareUnit[], segs: readonly (readonly [number, number])[]): string {
    return hashText(segs.flatMap(([s, e]) => units.slice(s, e + 1).map((u) => u.h)).join('|'))
}

function collect(n: N, out: Run[]) {
    if (n.type === 'text') {
        if (!n.text) return
        const r: Run = { t: n.text }
        for (const m of n.marks ?? []) {
            if (m.type === 'bold') r.b = 1
            else if (m.type === 'italic') r.i = 1
            else if (m.type === 'strike') r.s = 1
            else if (m.type === 'tokenColor') r.c = tok(m.attrs?.token)
            else if (m.type === 'highlight') r.h = tok(m.attrs?.token)
        }
        out.push(r)
        return
    }
    if (n.type === 'hardBreak') { out.push({ t: '\n' }); return }
    for (const c of n.content ?? []) collect(c, out)
}

function trimRuns(runs: Run[]): Run[] {
    const r = runs.map((x) => ({ ...x }))
    while (r.length) {
        r[0].t = r[0].t.replace(/^\s+/, '')
        if (r[0].t) break
        r.shift()
    }
    while (r.length) {
        const k = r.length - 1
        r[k].t = r[k].t.replace(/\s+$/, '')
        if (r[k].t) break
        r.pop()
    }
    return r
}

const THAI = /[\u0E00-\u0E7F]/
const SENT_MIN = 8 // ท่อนสั้นกว่านี้ (ตัวอักษร) รวมเข้ากับท่อนข้างเคียง ไม่แยกเป็นประโยคเอง

/**
 * แยกประโยค (heuristic — ไม่ใช้ Intl.Segmenter เพราะภาษาไทยไม่มีจุดจบประโยค):
 * • ตัดหลัง . ! ? … ที่ตามด้วยช่องว่าง
 * • ข้อความที่มีอักษรไทย: ตัดที่ช่องว่างด้วย (คนไทยใช้เว้นวรรคแทนจบประโยค) แล้วรวมท่อนที่สั้นเกิน SENT_MIN เข้ากับท่อนข้างเคียง
 * คืน [] ถ้าได้ไม่ถึง 2 ประโยค; เป็นฟังก์ชันบริสุทธิ์ ผลเหมือนกันทั้ง client/server
 */
export function splitSentences(text: string): [number, number, number][] {
    const re = THAI.test(text) ? /(?:[.!?…]+["'”’)\]]*\s+|\s+)/g : /[.!?…]+["'”’)\]]*\s+/g
    const cuts: number[] = []
    for (let m = re.exec(text); m; m = re.exec(text)) cuts.push(m.index + m[0].length)
    const segs: [number, number][] = []
    let start = 0
    for (const c of [...cuts, text.length]) {
        const end = start + text.slice(start, c).replace(/\s+$/, '').length
        if (end > start) segs.push([start, end])
        start = c
    }
    const out: [number, number][] = []
    for (const sg of segs) {
        const prev = out[out.length - 1]
        if (prev && glyphs(text.slice(sg[0], sg[1])) < SENT_MIN) prev[1] = sg[1]
        else out.push([sg[0], sg[1]])
    }
    if (out.length > 1 && glyphs(text.slice(out[0][0], out[0][1])) < SENT_MIN) { out[1][0] = out[0][0]; out.shift() }
    return out.length >= 2 ? out.map(([a, b]) => [a, b, glyphs(text.slice(a, b))] as [number, number, number]) : []
}

/** ตัด runs ตามตำแหน่งตัวอักษร [start, end) ของข้อความเต็ม (คง format ของแต่ละช่วง) */
export function sliceRuns(runs: Run[], start: number, end: number): Run[] {
    const out: Run[] = []
    let pos = 0
    for (const r of runs) {
        const a = Math.max(start, pos), b = Math.min(end, pos + r.t.length)
        if (b > a) out.push({ ...r, t: r.t.slice(a - pos, b - pos) })
        pos += r.t.length
    }
    return out
}

/** ท่อนที่เหลือเมื่อเลือกประโยค a..b (นับจาก 0) ของบล็อกนี้ — ค่าที่ใช้ประมาณพื้นที่เปลี่ยนตาม; ไม่มีข้อมูลประโยค = คืนบล็อกเดิม */
export function subUnit(u: ShareUnit, a: number, b: number): ShareUnit {
    const sent = u.sent
    if (!sent || a < 0 || b >= sent.length || a > b) return u
    let g = b - a // ช่องว่างระหว่างประโยค
    for (let k = a; k <= b; k++) g += sent[k][2]
    const runs = sliceRuns(u.runs, sent[a][0], sent[b][1])
    return { ...u, runs, text: runs.map((r) => r.t).join(''), n: g, ln: [g], dropcap: a === 0 ? u.dropcap : undefined, sent: undefined }
}

const glyphs = (t: string) => [...t].filter((ch) => !/\p{Mn}/u.test(ch)).length

export function extractUnits(doc: unknown): ShareUnit[] {
    const root = doc as N | null
    const list = root && Array.isArray(root.content) ? root.content : []
    const out: ShareUnit[] = []
    for (const n of list) {
        if (!n.type || !KINDS.has(n.type)) continue
        const raw: Run[] = []
        collect(n, raw)
        const runs = trimRuns(raw)
        const text = runs.map((r) => r.t).join('')
        if (!text) continue
        const u: ShareUnit = { i: out.length, kind: n.type as ShareKind, text, runs, n: [...text].length, h: hashText(text), ln: text.split('\n').map(glyphs) }
        if (n.type === 'chat') u.side = n.attrs?.side === 'out' ? 'out' : 'in'
        const ta = n.attrs?.textAlign
        if ((n.type === 'paragraph' || n.type === 'heading') && (ta === 'center' || ta === 'right')) u.align = ta
        if (n.type === 'paragraph' && n.attrs?.dropcap) u.dropcap = 1
        if (n.type === 'heading' && n.attrs?.level === 3) u.level = 3
        if ((n.type === 'paragraph' || n.type === 'pullQuote') && u.ln.length === 1) {
            const sent = splitSentences(text)
            if (sent.length) u.sent = sent
        }
        out.push(u)
    }
    return out
}

function cut(runs: Run[], max: number): Run[] {
    let left = max
    const out: Run[] = []
    for (const r of runs) {
        if (left <= 0) break
        const cp = [...r.t]
        if (cp.length <= left) { out.push(r); left -= cp.length }
        else { out.push({ ...r, t: cp.slice(0, left).join('').trimEnd() + '…' }); break }
    }
    return out
}

/** ย่อสำหรับส่งไป client (ลด payload ของ RSC): n และ h ยังเป็นของข้อความเต็ม */
export function previewUnits(units: readonly ShareUnit[], max = 320): ShareUnit[] {
    return units.map((u) => {
        if (u.n <= max) return u
        const runs = cut(u.runs, max)
        return { ...u, runs, text: runs.map((r) => r.t).join('') }
    })
}
