// นโยบายรหัสผ่านกลางของแอป — ให้ตรงกับ Supabase Dashboard -> Authentication -> Minimum password length
export const MIN_PASSWORD = 10

const MSG = {
    th: {
        tooShort: 'รหัสผ่านต้องยาวอย่างน้อย 10 ตัวอักษร',
        hint: 'อย่างน้อย 10 ตัวอักษร',
        reauthSent: 'ส่งรหัสยืนยัน 6 หลักไปที่อีเมลแล้ว กรอกรหัสแล้วกดเปลี่ยนรหัสผ่านอีกครั้ง',
        reauthLabel: 'รหัสยืนยันจากอีเมล',
        reauthInvalid: 'รหัสไม่ถูกต้องหรือหมดอายุ',
    },
    en: {
        tooShort: 'Password must be at least 10 characters',
        hint: 'At least 10 characters',
        reauthSent: 'We emailed you a 6-digit code. Enter it and press change password again.',
        reauthLabel: 'Verification code from email',
        reauthInvalid: 'The code is invalid or expired',
    },
} as const

export const passwordMsgs = (locale: string) => (locale === 'en' ? MSG.en : MSG.th)
