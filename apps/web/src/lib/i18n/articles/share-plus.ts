// ข้อความฟีเจอร์ Plus ของ ShareSheet (th/en): เลย์เอาต์พิเศษ, หลายช่วง, 2×, พรีเซ็ต, สตูดิโอพื้นหลัง
export type SharePlusT = {
    layoutNames: { quote: string; record: string; paper: string; chat: string; polaroid: string }
    multi: string; multiHint: string; multiLimit: string; segments: string; multiTrim: string
    hd: string; hdHint: string
    presets: string; presetsHint: string; presetSave: string; presetName: string; presetSaved: string
    presetDelete: string; presetDeleted: string; presetEmpty: string; presetLimit: string; presetFail: string; presetLogin: string
    studio: string; studioHint: string; starts: string; startNames: Record<string, string>
    types: Record<'glow' | 'orb' | 'rings' | 'dots' | 'stripes' | 'grid' | 'frame', string>
    add: string; remove: string; moveUp: string; moveDown: string; maxElements: string; element: string
    size: string; strength: string; colorSlot: string; slots: [string, string, string, string]
    base: string; light1: string; light2: string; auto: string; stage: string; stageItem: string
    pickerArea: string; pickerAreaValue: (sat: number, bri: number) => string; pickerHue: string; pickerHex: string; pickerEye: string; pickerDone: string; toneAuto: string; pickerSwatches: string; extent: string
}

export const thPlus: SharePlusT = {
    layoutNames: { quote: 'คำคม', record: 'แผ่นเสียง', paper: 'กระดาษ', chat: 'แชท', polaroid: 'โพลารอยด์' },
    multi: 'เลือกหลายช่วง', multiHint: 'แตะทีละแถวเพื่อเลือกหรือยกเลิก ข้ามส่วนที่ไม่ต้องการได้ การ์ดจะคั่นด้วย “…”',
    multiLimit: 'เลือกได้สูงสุด 4 ช่วง', segments: 'ช่วง', multiTrim: 'ปิดโหมดหลายช่วงแล้ว เหลือเฉพาะช่วงแรก',
    hd: 'ความละเอียด 2×', hdHint: 'ไฟล์ขนาดสองเท่า คมชัดสำหรับพิมพ์หรือขึ้นจอใหญ่',
    presets: 'สไตล์ของฉัน', presetsHint: 'เก็บการตั้งค่าที่ชอบไว้ใช้ซ้ำกับทุกบทความ (ไม่รวมบรรทัดที่เลือก)',
    presetSave: 'บันทึกสไตล์นี้', presetName: 'ชื่อสไตล์', presetSaved: 'บันทึกสไตล์แล้ว',
    presetDelete: 'ลบสไตล์', presetDeleted: 'ลบสไตล์แล้ว',
    presetEmpty: 'ยังไม่มีสไตล์ที่บันทึกไว้ ตั้งค่าการ์ดให้ถูกใจแล้วกดบันทึก',
    presetLimit: 'บันทึกได้สูงสุด 12 สไตล์ ลบอันเก่าก่อน', presetFail: 'บันทึกไม่สำเร็จ ลองอีกครั้ง', presetLogin: 'เข้าสู่ระบบเพื่อบันทึกสไตล์',
    studio: 'จัดองค์ประกอบพื้นหลัง', studioHint: 'ลากจุดบนภาพเพื่อย้าย หรือเลือกแล้วใช้ปุ่มลูกศร',
    starts: 'เริ่มจากแบบสำเร็จรูป',
    startNames: { aurora: 'ออโรรา', orbit: 'วงโคจร', spotlight: 'สปอตไลต์', dots: 'จุด', stripes: 'ลายเฉียง', blueprint: 'พิมพ์เขียว' },
    types: { glow: 'แสงฟุ้ง', orb: 'วงกลม', rings: 'วงคลื่น', dots: 'จุด', stripes: 'ลายเฉียง', grid: 'ตาราง', frame: 'กรอบ' },
    add: 'เพิ่มองค์ประกอบ', remove: 'ลบองค์ประกอบ', moveUp: 'ยกขึ้นด้านบน', moveDown: 'ส่งไปด้านล่าง', maxElements: 'มีได้สูงสุด 6 ชิ้น', element: 'องค์ประกอบ',
    size: 'ขนาด', strength: 'ความเข้ม', colorSlot: 'สี', slots: ['แสง 1', 'แสง 2', 'ผสม', 'ตัวอักษร'],
    base: 'สีพื้น', light1: 'แสง 1', light2: 'แสง 2', auto: 'อัตโนมัติ', stage: 'ตัวอย่างพื้นหลัง', stageItem: 'องค์ประกอบที่',
    pickerArea: 'เลือกความอิ่มและความสว่างของสี', pickerAreaValue: (s, b) => `อิ่ม ${s}% สว่าง ${b}%`, pickerHue: 'เฉดสี', pickerHex: 'รหัสสี (hex)', pickerEye: 'ดูดสีจากหน้าจอ', pickerDone: 'เสร็จ', toneAuto: 'โทนตามสีพื้นที่เลือกไว้', pickerSwatches: 'สีที่แนะนำ', extent: 'ขอบเขตขนาดโดยประมาณ',
}

export const enPlus: SharePlusT = {
    layoutNames: { quote: 'Quote', record: 'Record', paper: 'Paper', chat: 'Chat', polaroid: 'Polaroid' },
    multi: 'Multiple ranges', multiHint: 'Tap rows one by one to add or remove them. Skipped parts are marked with “…” on the card.',
    multiLimit: 'Up to 4 ranges', segments: 'ranges', multiTrim: 'Multiple ranges turned off; kept the first one',
    hd: '2× resolution', hdHint: 'Double-size file, sharp for print or big screens',
    presets: 'My styles', presetsHint: 'Save a look and reuse it on any story (the picked lines are not included)',
    presetSave: 'Save this style', presetName: 'Style name', presetSaved: 'Style saved',
    presetDelete: 'Delete style', presetDeleted: 'Style deleted',
    presetEmpty: 'No saved styles yet. Set up a card you like, then save it.',
    presetLimit: 'You can save up to 12 styles. Delete one first.', presetFail: "Couldn't save. Try again.", presetLogin: 'Log in to save styles',
    studio: 'Arrange the background', studioHint: 'Drag a dot on the preview to move it, or select it and use the arrow keys.',
    starts: 'Start from a preset',
    startNames: { aurora: 'Aurora', orbit: 'Orbit', spotlight: 'Spotlight', dots: 'Dots', stripes: 'Stripes', blueprint: 'Blueprint' },
    types: { glow: 'Glow', orb: 'Circle', rings: 'Rings', dots: 'Dots', stripes: 'Stripes', grid: 'Grid', frame: 'Frame' },
    add: 'Add element', remove: 'Remove element', moveUp: 'Bring forward', moveDown: 'Send backward', maxElements: 'Up to 6 elements', element: 'Element',
    size: 'Size', strength: 'Strength', colorSlot: 'Color', slots: ['Light 1', 'Light 2', 'Blend', 'Text'],
    base: 'Base', light1: 'Light 1', light2: 'Light 2', auto: 'Auto', stage: 'Background preview', stageItem: 'Element',
    pickerArea: 'Saturation and brightness', pickerAreaValue: (s, b) => `Saturation ${s}%, brightness ${b}%`, pickerHue: 'Hue', pickerHex: 'Hex code', pickerEye: 'Pick from screen', pickerDone: 'Done', toneAuto: 'Tone follows your base color', pickerSwatches: 'Suggested colors', extent: 'Approximate size area',
}
