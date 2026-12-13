export type Parsed = {
    artist: string;
    song: string;
    subSong?: string; // เพิ่มฟิลด์เก็บชื่อสำรอง (เช่น ชื่ออังกฤษหลังขีด |) กรณีต้องการเก็บไว้ใช้ต่อ
}

// ตัดส่วนเกินท้ายชื่อคลิป: [Official Video], (Lyrics), | Wish ฯลฯ (ระวังอย่าให้ไปทับกับ | ที่ใช้คั่นชื่อเพลง)
// คำต้องเป็นคำเต็ม (ไม่ตัด "(Ghost)", "(Alive)") และเก็บ "(Live at/from/in ...)" ไว้
const NOISE = /\s*[\[(【](?!\s*live\s+(?:at|from|in)\b)[^\])】]*\b(official|video|mv|m\/v|lyrics?|audio|visualizer|live|ost|hd|4k)\b[^\])】]*[\])】]\s*/gi
// "feat." ในชื่อเพลง: ในวงเล็บ หรือท้ายชื่อ (ท้ายชื่อต้องมีจุด กันคำว่า "ft" ที่แปลว่าฟุต)
const FEAT = /\s*[\[(]\s*(?:feat|ft)\.?\s+([^\])]+)[\])]|\s+(?:feat|ft)\.\s+([^()\[\]]+)$/i

export function parseTitle(rawTitle: string, channel?: string | null): Parsed {
    // 1. ทำความสะอาดพวกวงเล็บ [Official], (Lyrics) ก่อน
    const clean = rawTitle.replace(NOISE, ' ').replace(/\s+/g, ' ').trim()

    // 2. แยกชื่อศิลปินกับชื่อเพลงด้วยเครื่องหมายขีด (- – —)
    const m = clean.split(/\s+[-–—]\s+/)
    let artist = '', song = clean
    if (m.length >= 2) {
        artist = m[0].trim()
        song = m.slice(1).join(' - ').trim()
    } else if (channel) {
        artist = channel.replace(/\s*-\s*topic$/i, '').replace(/vevo$/i, '').trim()
    }

    // 3. จัดการเครื่องหมาย | (เช่น "ชื่อไทย | English Title")
    let subSong: string | undefined = undefined
    const bar = song.split(/\s*\|\s*/)
    if (bar.length >= 2) {
        song = bar[0].trim()         // ชื่อหลัก (เช่น ชื่อไทย)
        subSong = bar[1].trim()     // ชื่อรอง (เช่น ชื่ออังกฤษหลังขีด |)
    }

    // 4. ย้าย feat. จากชื่อเพลงไปไว้กับศิลปิน
    const feat = artist ? FEAT.exec(song) : null
    if (feat) {
        artist = `${artist} feat. ${(feat[1] ?? feat[2]).trim()}`
        song = song.replace(FEAT, '').trim()
    }

    return { artist, song, subSong }
}