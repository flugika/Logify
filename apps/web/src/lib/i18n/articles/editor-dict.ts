import type { Locale } from '@/lib/i18n'

/**
 * ข้อความของ Editor + AtmosphereBar + WritingGoal + tooltip ของ RangeBar
 * ไฟล์: lib/i18n/articles/editor-dict.ts · ต่อเข้า getT ใน lib/i18n/t.ts เป็น editorA: getEditorDict(locale)
 * items.*.kw: ใส่คำค้นตามภาษาของฝั่งนั้นก็พอ เพราะ Editor ค้นจาก th และ en รวมกันเสมอ
 */
export const ITEM_IDS = [
  'text', 'h2', 'h3', 'dialogue', 'pull', 'letter', 'chat',
  'verse', 'scene', 'image', 'dropcap',
] as const
export type ItemId = (typeof ITEM_IDS)[number]

export const editorDict = {
  th: {
    label: 'พื้นที่เขียนเรื่อง', toolbar: 'เครื่องมือเขียน',
    phDoc: 'เริ่มเขียนเรื่องของคุณ… พิมพ์ / เพื่อเลือกบล็อก หรือ " เพื่อเริ่มบทพูด',
    phLine: 'พิมพ์ / เพื่อเลือกบล็อก', phHeading: 'ชื่อตอน', phCaption: 'คำบรรยายภาพ (ไม่ใส่ก็ได้)', phChat: 'พิมพ์ข้อความ…',
    para: 'ย่อหน้าปกติ', h2: 'ชื่อตอน (หัวข้อใหญ่)', h3: 'หัวข้อย่อย', bold: 'ตัวหนา', italic: 'ตัวเอียง', strike: 'ขีดฆ่า',
    colors: 'สีตัวอักษรและไฮไลต์', textColor: 'สีตัวอักษร', highlight: 'ไฮไลต์', clear: 'ล้าง',
    left: 'ชิดซ้าย', center: 'จัดกึ่งกลาง', right: 'ชิดขวา', dialogue: 'บทพูด',
    insert: 'แทรก', insertTip: 'แทรกบล็อก (หรือพิมพ์ / ในบรรทัดว่าง)', zen: 'โหมดโฟกัส', zenTip: 'ซ่อนทุกอย่าง หรี่ย่อหน้าอื่น เหลือแต่สิ่งที่กำลังเขียน (Esc เพื่อออก)', zenExit: 'ออกจากโหมดโฟกัส',
    hintClose: 'ซ่อนคำแนะนำนี้',
    lineNumbers: 'เลขบรรทัด', lineNumbersTip: 'แสดง/ซ่อนเลขบรรทัดด้านซ้าย',
    noMatch: 'ไม่พบบล็อกที่ตรงกัน', uploading: 'กำลังใส่รูป…', imgBig: 'รูปใหญ่เกิน 1.5 MB ลองย่อรูปก่อนนะ', imgFail: 'ใส่รูปไม่สำเร็จ ลองใหม่อีกครั้ง',
    sideIn: 'ฝั่งเขา', sideOut: 'ฝั่งฉัน', variant: 'ลายคั่นฉาก', stars: 'ดาว', wave: 'คลื่น', line: 'เส้น',
    hDialogue: 'บล็อกคำพูด · Enter ขึ้นบรรทัดใหม่ · Enter ซ้ำที่ท้ายบล็อกเพื่อออกไปย่อหน้าใหม่ · Backspace ที่ต้นบล็อกเพื่อกลับเป็นข้อความปกติ',
    hChat: 'แชท · Enter ส่งข้อความถัดไป · Tab สลับฝั่งเขา/ฉัน · Enter บนข้อความว่างเพื่อจบแชท',
    hVerse: 'กลอน/เนื้อเพลง · Enter ขึ้นบรรทัดใหม่ · Enter ซ้ำที่ท้ายบล็อกเพื่อออก',
    hLetter: 'จดหมาย · Enter ขึ้นบรรทัดใหม่ · Enter ซ้ำที่ท้ายบล็อกเพื่อออก',
    hPull: 'คำคมเด่น · ใช้กับประโยคทองประโยคเดียว · Enter ซ้ำที่ท้ายบล็อกเพื่อออก',
    hFigure: 'รูปภาพ · พิมพ์คำบรรยายได้ · กด Backspace ในคำบรรยายที่ว่างเพื่อลบรูป',
    hScene: 'ตัวคั่นฉาก · เลือกลายจากแถบลอย หรือกด Tab เพื่อสลับ · Backspace เพื่อลบ',
    hDropcap: 'ตัวอักษรแรกใหญ่ · ต้องมีอย่างน้อย {n} ตัวอักษร ตอนนี้มี {len}',
    colorNames: { accent: 'ส้มอำพัน', teal: 'เขียวน้ำทะเล', indigo: 'น้ำเงินคราม', wine: 'แดงไวน์', olive: 'เขียวมะกอก', plum: 'ม่วงพลัม' },
    stats: {
      chars: 'ตัวอักษร', words: 'คำ', lines: 'บรรทัด', block: 'บรรทัดที่', noSpace: 'ไม่รวมเว้นวรรค',
      tip: 'นับสระ วรรณยุกต์ และเว้นวรรคด้วย ไม่นับการขึ้นบรรทัดใหม่ เส้นคั่นฉาก และรูป (คำบรรยายภาพนับ)',
      lnTip: 'เลขบรรทัดนับทีละย่อหน้า/บล็อก ข้ามเส้นคั่น รูป และบรรทัดว่าง',
    },
    items: {
      text: { label: 'ย่อหน้า', hint: 'ข้อความปกติ', kw: 'text paragraph normal ย่อหน้า ข้อความ' },
      h2: { label: 'ชื่อตอน', hint: 'หัวข้อใหญ่แบ่งบท', kw: 'heading title chapter ชื่อตอน หัวข้อ บท' },
      h3: { label: 'หัวข้อย่อย', hint: 'แบ่งช่วงในตอน', kw: 'subheading หัวข้อย่อย' },
      dialogue: { label: 'บทพูด', hint: 'บล็อกคำพูดตรงกลางหน้า', kw: 'dialogue quote speech บทพูด คำพูด บทสนทนา' },
      pull: { label: 'คำคมเด่น', hint: 'ประโยคทองตัวใหญ่', kw: 'pull quote highlight คำคม ประโยคเด่น' },
      letter: { label: 'จดหมาย', hint: 'กระดาษมีเส้นบรรทัด ลายมือ', kw: 'letter note จดหมาย โน้ต กระดาษ' },
      chat: { label: 'แชท', hint: 'ฟองซ้าย/ขวา สลับฝั่งได้ด้วยปุ่ม Tab', kw: 'chat bubble message reply them me แชท ข้อความ ฟอง ตอบ ฉัน เขา' },
      verse: { label: 'กลอน / เนื้อเพลง', hint: 'โน้ตเปิดปิด คงทุกบรรทัด', kw: 'verse poem lyrics กลอน กวี เนื้อเพลง เพลง' },
      scene: { label: 'ตัวคั่นฉาก', hint: 'ดาว คลื่น หรือเส้น เปลี่ยนแบบได้ภายหลัง', kw: 'scene break divider stars wave line ตัวคั่น คั่นฉาก เส้น ดาว คลื่น' },
      image: { label: 'รูปภาพ', hint: 'พร้อมคำบรรยาย', kw: 'image photo picture รูป ภาพ' },
      dropcap: { label: 'ตัวอักษรแรกใหญ่', hint: 'ย่อหน้าต้องยาวอย่างน้อย {n} ตัวอักษร', kw: 'drop cap initial ตัวแรกใหญ่ ตัวอักษรแรก' },
    },
    goal: { unit: 'คำ', tip: 'กดเพื่อตั้งเป้าหมายจำนวนคำ' },
    atmo: { musicEmpty: 'ยังไม่ได้เลือกเพลง', moodEmpty: 'เลือกความรู้สึก แล้วหน้านี้จะเปลี่ยนสีตาม', change: 'ไปที่การตั้งค่าเพลง' },
    range: { startTip: 'ลากเพื่อปรับจุดเริ่ม · ลูกศรซ้าย/ขวา ปรับทีละ 0.5 วิ · Shift = ทีละ 5 วิ', endTip: 'ลากเพื่อปรับจุดจบ · ลูกศรซ้าย/ขวา ปรับทีละ 0.5 วิ · Shift = ทีละ 5 วิ' },
  },
  en: {
    label: 'Story editor', toolbar: 'Writing tools',
    phDoc: 'Start your story… type / for blocks, or " to begin dialogue',
    phLine: 'Type / for blocks', phHeading: 'Chapter title', phCaption: 'Add a caption (optional)', phChat: 'Type a message…',
    para: 'Paragraph', h2: 'Chapter title (large heading)', h3: 'Subheading', bold: 'Bold', italic: 'Italic', strike: 'Strikethrough',
    colors: 'Text color & highlight', textColor: 'Text color', highlight: 'Highlight', clear: 'Clear',
    left: 'Align left', center: 'Center', right: 'Align right', dialogue: 'Dialogue',
    insert: 'Insert', insertTip: 'Insert a block (or type / on an empty line)', zen: 'Focus mode', zenTip: 'Hides everything and dims other paragraphs. Esc to leave', zenExit: 'Exit focus mode',
    hintClose: 'Hide this tip',
    lineNumbers: 'Line numbers', lineNumbersTip: 'Show or hide line numbers',
    noMatch: 'No matching block', uploading: 'Adding image…', imgBig: 'Image is over 1.5 MB. Try a smaller one.', imgFail: 'Could not add the image. Try again.',
    sideIn: 'Them', sideOut: 'Me', variant: 'Break style', stars: 'Stars', wave: 'Wave', line: 'Line',
    hDialogue: 'Dialogue block · Enter adds a line · Enter again at the end to leave · Backspace at the start to turn back into text',
    hChat: 'Chat · Enter sends the next message · Tab switches Them/Me · Enter on an empty bubble ends the chat',
    hVerse: 'Verse · Enter adds a line · Enter again at the end to leave',
    hLetter: 'Letter · Enter adds a line · Enter again at the end to leave',
    hPull: 'Pull quote · for one golden sentence · Enter again at the end to leave',
    hFigure: 'Image · write a caption · Backspace in an empty caption removes the image',
    hScene: 'Scene break · pick a style from the floating bar, or press Tab to cycle · Backspace to remove',
    hDropcap: 'Drop cap · needs at least {n} characters, this paragraph has {len}',
    colorNames: { accent: 'Amber', teal: 'Teal', indigo: 'Indigo', wine: 'Wine', olive: 'Olive', plum: 'Plum' },
    stats: {
      chars: 'characters', words: 'words', lines: 'lines', block: 'Line', noSpace: 'without spaces',
      tip: 'Counts vowels, tone marks and spaces. Ignores line breaks, scene breaks and images (captions count).',
      lnTip: 'Line numbers count one per paragraph/block, skipping breaks, images and empty lines.',
    },
    items: {
      text: { label: 'Paragraph', hint: 'Plain text', kw: 'text paragraph normal' },
      h2: { label: 'Chapter title', hint: 'Big heading', kw: 'heading title chapter' },
      h3: { label: 'Subheading', hint: 'Split a chapter', kw: 'subheading' },
      dialogue: { label: 'Dialogue', hint: 'Centered spoken lines', kw: 'dialogue quote speech' },
      pull: { label: 'Pull quote', hint: 'One golden sentence', kw: 'pull quote highlight' },
      letter: { label: 'Letter', hint: 'Ruled paper, handwritten', kw: 'letter note' },
      chat: { label: 'Chat', hint: 'Left or right bubble, Tab switches side', kw: 'chat bubble message reply them me' },
      verse: { label: 'Verse / lyrics', hint: 'Music-note bookends, every line kept', kw: 'verse poem lyrics' },
      scene: { label: 'Scene break', hint: 'Stars, wave or line, change style later', kw: 'scene break divider stars wave line separator' },
      image: { label: 'Image', hint: 'With a caption', kw: 'image photo picture' },
      dropcap: { label: 'Drop cap', hint: 'Paragraph needs at least {n} characters', kw: 'drop cap initial' },
    },
    goal: { unit: 'words', tip: 'Click to set a word goal' },
    atmo: { musicEmpty: 'No soundtrack yet', moodEmpty: 'Pick a mood and this page will take its color', change: 'Go to soundtrack settings' },
    range: { startTip: 'Drag to set the start · ←/→ nudge 0.5s · Shift = 5s', endTip: 'Drag to set the end · ←/→ nudge 0.5s · Shift = 5s' },
  },
} as const

export type EditorT = (typeof editorDict)[Locale]
export const getEditorDict = (l: Locale): EditorT => editorDict[l]