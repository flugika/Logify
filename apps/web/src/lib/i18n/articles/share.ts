// ข้อความของ ShareSheet (th/en) — ไม่ต้องแก้ article.ts
import { enPlus, thPlus } from './share-plus'

import type { Locale } from '@/lib/i18n'

export const shareDict = {
    th: {
        title: 'แชร์บทความ',
        pick: 'เลือกบรรทัดที่จะแชร์', pickHint: 'แตะหรือลากเพื่อเลือกต่อเนื่องกัน แตะขอบช่วงอีกครั้งเพื่อลดทีละบรรทัด',
        limit: 'ตัวอักษร', tooLong: 'ยาวเกินสำหรับขนาด/เลย์เอาต์นี้ ลองเลือกให้สั้นลงหรือเปลี่ยนขนาด', none: 'แตะบรรทัดทางซ้ายเพื่อเริ่มเลือก',
        layout: 'เลย์เอาต์', quote: 'คำคม', record: 'แผ่นเสียง', size: 'ขนาดรูป',
        theme: 'โทน', dark: 'มืด', light: 'สว่าง', bg: 'พื้นหลัง', bgMood: 'สีอารมณ์', bgCover: 'ภาพปก', bgPlain: 'เรียบ',
        font: 'ฟอนต์', serif: 'มีหัว', sans: 'ไม่มีหัว', align: 'จัดวาง', left: 'ชิดซ้าย', center: 'กึ่งกลาง',
        show: 'แสดงในการ์ด', showTitle: 'ชื่อเรื่อง', showAuthor: 'ผู้เขียน', showMusic: 'เพลง', showLogo: 'โลโก้',
        download: 'ดาวน์โหลด', share: 'แชร์', copyLink: 'คัดลอกลิงก์', linkCopied: 'คัดลอกลิงก์แล้ว', copyFailed: 'คัดลอกไม่สำเร็จ',
        loading: 'กำลังสร้างการ์ด…', error: 'สร้างการ์ดไม่สำเร็จ', retry: 'ลองอีกครั้ง', clear: 'ล้าง', fill: 'ใช้ความจุการ์ดแล้ว', blocks: 'บล็อก',
        viewRich: 'เหมือนบทความ', viewList: 'รายการย่อ', tooBig: 'บล็อกนี้ยาวเกินการ์ดขนาดนี้ ลองเปลี่ยนขนาดรูป', full: 'เต็มแล้ว',
        noMusic: 'บทความนี้ไม่มีเพลง', linkCard: 'แสดงท่อนที่เลือกเป็นรูปพรีวิวเมื่อแชร์ลิงก์', linkCardHint: 'LINE / Facebook / X จะโชว์การ์ดนี้แทนรูปปก',
        linkNeedPick: 'เลือกท่อนทางซ้ายก่อน', sentences: 'ประโยค',
        textSize: 'ขนาดตัวอักษร', sizeSmaller: 'ลดขนาดตัวอักษร', sizeLarger: 'เพิ่มขนาดตัวอักษร', tooBigPartial: 'ยาวเกินการ์ดนี้ — กดเพื่อเลือกบางประโยค',
        stale: 'บทความถูกแก้ไขแล้ว โหลดหน้าใหม่แล้วเลือกท่อนอีกครั้ง',
        paletteNames: { midnight: 'เที่ยงคืน', ember: 'ถ่านไฟ', forest: 'ป่าลึก', ocean: 'ทะเลลึก', plum: 'ลูกพลัม', sand: 'ทราย', rose: 'กุหลาบ', mist: 'หมอก' },
        by: 'โดย', readIn: 'มาอ่านกันบน Logify', close: 'ปิด', bgCustom: 'สีเอง', plus: 'Plus', plusHint: 'ฟีเจอร์นี้สำหรับสมาชิก Plus', pickColor: 'เลือกสี',
        palettes: 'พาเลตต์', musicNote: 'ชื่อเพลงใต้ชื่อผู้เขียน และภาพบนแผ่น', aa: 'อา',
        tooFast: 'ทำเร็วเกินไป รอสักครู่แล้วลองใหม่',
        plusT: thPlus,
        kinds: { paragraph: 'ย่อหน้า', heading: 'หัวข้อ', dialogue: 'บทพูด', pullQuote: 'คำคม', letter: 'จดหมาย', verse: 'กลอน', chat: 'แชท' },
        marks: { bold: 'ตัวหนา', italic: 'ตัวเอียง', strike: 'ขีดฆ่า', color: 'สีตัวอักษร', highlight: 'ไฮไลต์', dropcap: 'ตัวอักษรใหญ่' },
    },
    en: {
        title: 'Share story',
        pick: 'Pick the lines to share', pickHint: 'Tap or drag to extend a continuous selection; tap an edge to trim one line',
        limit: 'chars', tooLong: 'Too long for this size/layout. Pick less or change the size.', none: 'Tap a line on the left to start',
        layout: 'Layout', quote: 'Quote', record: 'Record', size: 'Image size',
        theme: 'Tone', dark: 'Dark', light: 'Light', bg: 'Background', bgMood: 'Mood', bgCover: 'Cover', bgPlain: 'Plain',
        font: 'Font', serif: 'Serif', sans: 'Sans', align: 'Align', left: 'Left', center: 'Center',
        show: 'Show on card', showTitle: 'Title', showAuthor: 'Author', showMusic: 'Music', showLogo: 'Logo',
        download: 'Download', share: 'Share', copyLink: 'Copy link', linkCopied: 'Link copied', copyFailed: "Couldn't copy",
        loading: 'Creating card…', error: "Couldn't create the card", retry: 'Retry', clear: 'Clear', fill: 'Card capacity used', blocks: 'blocks',
        viewRich: 'Like the story', viewList: 'Compact list', tooBig: 'This block is too long for this card size. Try another size.', full: 'Full',
        noMusic: 'This story has no music', linkCard: 'Show the picked lines as the link preview',
        linkCardHint: 'LINE / Facebook / X will show this card instead of the cover', linkNeedPick: 'Pick lines on the left first', sentences: 'Sentences',
        textSize: 'Text size', sizeSmaller: 'Smaller text', sizeLarger: 'Larger text', tooBigPartial: 'Too long for this card — tap to pick some sentences',
        stale: 'This story was edited. Reload the page and pick the lines again.',
        paletteNames: { midnight: 'Midnight', ember: 'Ember', forest: 'Forest', ocean: 'Ocean', plum: 'Plum', sand: 'Sand', rose: 'Rose paper', mist: 'Mist' },
        by: 'by', readIn: "Let's read on Logify", close: 'Close', bgCustom: 'Custom', plus: 'Plus', plusHint: 'This is a Plus perk', pickColor: 'Pick a color',
        palettes: 'Palettes', musicNote: 'Track name under the author, and art on the disc', aa: 'Aa',
        tooFast: 'Too many requests. Wait a moment and try again.',
        plusT: enPlus,
        kinds: { paragraph: 'Paragraph', heading: 'Heading', dialogue: 'Dialogue', pullQuote: 'Pull quote', letter: 'Letter', verse: 'Verse', chat: 'Chat' },
        marks: { bold: 'Bold', italic: 'Italic', strike: 'Strikethrough', color: 'Text color', highlight: 'Highlight', dropcap: 'Drop cap' },
    }
} as const

export type ShareT = (typeof shareDict)[Locale]
export const getShareDict = (l: Locale): ShareT => shareDict[l]