# Test findings — batch8 (30 พ.ย. 2026)

สถานะ: อ่านจากซอร์ส/SQL ที่ได้รับ · เทสต์ยัง **ไม่ได้รันใน repo จริง** · "ต้องยืนยัน" = รอผลเทสต์บน DB จริง

| ID | Severity | สรุป | หลักฐาน | เทสต์ | แนวทางแก้ถ้ายืนยัน |
| --- | --- | --- | --- | --- | --- |
| F-NEW-49 | P0 ต้องยืนยัน | `submit_music_suggestion` เชื่อ `p_user` | SQL ที่เห็นไม่มี revoke | DB-MSUG-01/02 | `revoke execute ... from public, anon, authenticated` ทุก signature |
| F-NEW-43 | P1 ต้องยืนยัน | cleanup 2 ชม. ลบ counter ทุก key | อ่านจาก SQL; อาร์กิวเมนต์ trigger ยังไม่เห็น | DB-RL-04 | ลบเฉพาะ prefix `like:/save:/follow:` หรือขยายช่วงให้เกิน window ยาวสุด |
| F-NEW-50 | P1 ต้องยืนยัน | limit สองชั้นอาจชนกัน | RPC insert ลงตารางที่มี trigger | DB-ENG-15..17 | เหลือชั้นเดียว หรือให้เพดาน trigger ไม่ต่ำกว่า RPC และใช้คนละ key |
| F-NEW-45 | P2 ต้องยืนยัน | moderator ไม่ได้รับการยกเว้นบน service path | ยังไม่เห็น `is_moderator()` | DB-MSUG-06 | ตรวจ role จาก `p_user` ทั้ง admin และ moderator |
| F-NEW-46 | P2 | `terms_version` ตรวจแค่รูปแบบ | อ่านจาก SQL | DB-TERMS-07 | เทียบกับรายการ version ที่ server รู้จัก |
| F-NEW-44 | P3 spec | ข้อยกเว้น staff ไม่ตรงกันระหว่างกลไก | อ่านจาก SQL | DB-ENG-26 | เจ้าของโปรเจกต์ตัดสิน |
| F-NEW-47 | P3 | `/favicon.ico` กับธีม `system` ได้ไอคอนสว่าง | `ThemeToggle.tsx` + คำอธิบาย route | IT-FAV-02 | ยอมรับได้ หรือใช้ client hint `Sec-CH-Prefers-Color-Scheme` |
| F-NEW-48 | P3 a11y | ปุ่มธีมไม่ประกาศค่าปัจจุบัน | `ThemeToggle.tsx` | CT-THEME-03 | `aria-label={`${labels.theme}: ${labels[theme]}`}` แล้วถอด `.fails` |

## ข้อสังเกตด้านนโยบาย (ให้เจ้าของโปรเจกต์/ฝ่ายกฎหมายตัดสิน)

ยกมาจากรีวิวรอบก่อนที่แนบมา · รอบนี้ไม่ได้เห็น `legal/content.ts` จึงยังไม่ได้ยืนยันเอง

1. นโยบายความเป็นส่วนตัวไม่ได้พูดถึง Web Push (`push_subscriptions`: endpoint, คีย์, user agent)
2. ตั๋ว support เก็บ `ip_hash` อัตโนมัติ แต่ข้อความระบุว่าเป็นข้อมูลที่ผู้ใช้เลือกแนบ
3. นโยบายคืนเงินยังไม่ได้ตัดสิน (ภาคผนวก ข้อ 5)

## อัปเดตรอบ billing

- F-NEW-35 ปิด: `billing_revoke_period` มีอยู่จริง (psql บน local)
- F-NEW-50 แก้แล้วบน local · F-NEW-49/45 ไม่พบบน local · staging/prod ยังไม่ตรวจ
- ใหม่: F-NEW-52..55 รายละเอียดใน Test Plan §15 · รันใน sandbox (SQL billing จริง, ตาราง auth/users จำลอง) ยังไม่ได้รันใน repo จริง
