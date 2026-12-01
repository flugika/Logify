// เพิ่มใน src/lib/i18n/article/article.ts — ใส่ key `share` ในทั้ง th และ en
// แล้วที่หน้า a/[slug] ส่ง `t.articles.share` ลงไปเป็น prop `shareT`
// ⚠️ ถ้าไม่มี Icon name="download" ให้เพิ่มใน Icon.tsx หรือเปลี่ยนใน ShareSheet.tsx

export const th_share = {
    title: 'แชร์บทความ', tabCard: 'การ์ดข้อความ', tabLink: 'ลิงก์',
    pick: 'เลือกบรรทัดที่จะแชร์', pickHint: 'แตะเพื่อเลือกต่อเนื่องกัน แตะขอบช่วงอีกครั้งเพื่อลดทีละบรรทัด',
    limit: 'ตัวอักษร', tooLong: 'ยาวเกินสำหรับขนาด/เลย์เอาต์นี้ ลองเลือกให้สั้นลงหรือเปลี่ยนขนาด', none: 'แตะบรรทัดทางซ้ายเพื่อเริ่มเลือก',
    layout: 'เลย์เอาต์', quote: 'คำคม', record: 'แผ่นเสียง', size: 'ขนาดรูป',
    theme: 'โทน', dark: 'มืด', light: 'สว่าง', bg: 'พื้นหลัง', bgMood: 'สีอารมณ์', bgCover: 'ภาพปก', bgPlain: 'เรียบ',
    font: 'ฟอนต์', serif: 'มีหัว', sans: 'ไม่มีหัว', align: 'จัดวาง', left: 'ชิดซ้าย', center: 'กึ่งกลาง',
    show: 'แสดงในการ์ด', showTitle: 'ชื่อเรื่อง', showAuthor: 'ผู้เขียน', showMusic: 'เพลง', showLogo: 'โลโก้',
    download: 'ดาวน์โหลด', share: 'แชร์', copyLink: 'คัดลอกลิงก์', linkCopied: 'คัดลอกลิงก์แล้ว', copyFailed: 'คัดลอกไม่สำเร็จ',
    loading: 'กำลังสร้างการ์ด…', error: 'สร้างการ์ดไม่สำเร็จ', retry: 'ลองอีกครั้ง', moreSoon: 'ตัวเลือกตกแต่งเพิ่มเติมกำลังมา',
} as const

export const en_share = {
    title: 'Share story', tabCard: 'Text card', tabLink: 'Link',
    pick: 'Pick the lines to share', pickHint: 'Tap to extend a continuous selection; tap an edge to trim one line',
    limit: 'chars', tooLong: 'Too long for this size/layout. Pick less or change the size.', none: 'Tap a line on the left to start',
    layout: 'Layout', quote: 'Quote', record: 'Record', size: 'Image size',
    theme: 'Tone', dark: 'Dark', light: 'Light', bg: 'Background', bgMood: 'Mood', bgCover: 'Cover', bgPlain: 'Plain',
    font: 'Font', serif: 'Serif', sans: 'Sans', align: 'Align', left: 'Left', center: 'Center',
    show: 'Show on card', showTitle: 'Title', showAuthor: 'Author', showMusic: 'Music', showLogo: 'Logo',
    download: 'Download', share: 'Share', copyLink: 'Copy link', linkCopied: 'Link copied', copyFailed: "Couldn't copy",
    loading: 'Creating card…', error: "Couldn't create the card", retry: 'Retry', moreSoon: 'More styling options are coming',
} as const
