import type { Locale } from '@/lib/i18n'

/**
 * ⚠️ ร่างเบื้องต้น: ต้องให้เจ้าของโปรเจกต์/ที่ปรึกษากฎหมายตรวจก่อนใช้จริง
 * (โดยเฉพาะ PDPA, ระยะเวลาเก็บข้อมูล, นโยบายคืนเงิน, ผู้ประมวลผลข้อมูลร่วม)
 * แก้เนื้อหาแล้วเปลี่ยน TERMS_VERSION เป็นวันที่ใหม่ (YYYY-MM-DD): ค่านี้ถูกบันทึกไว้กับผู้สมัครแต่ละคน
 */
export const TERMS_VERSION = '2026-11-23'

export type LegalDoc = 'terms' | 'privacy'
type Section = { h: string; p: string[] }
type Doc = { title: string; updated: string; intro: string; sections: Section[] }

export const LEGAL: Record<Locale, Record<LegalDoc, Doc>> = {
  th: {
    terms: {
      title: 'ข้อกำหนดการใช้งาน',
      updated: 'ปรับปรุงล่าสุด 23 พฤศจิกายน 2569',
      intro: 'ข้อกำหนดนี้อธิบายกติกาการใช้ Logify พื้นที่ของนักเขียนที่ทุกเรื่องมีเสียง การใช้บริการหมายความว่าคุณยอมรับข้อกำหนดนี้',
      sections: [
        { h: 'บัญชีของคุณ', p: ['ให้ข้อมูลที่ถูกต้องเท่าที่จำเป็นตอนสมัคร ดูแลรหัสผ่านของคุณเอง และรับผิดชอบกิจกรรมที่เกิดขึ้นในบัญชี'] },
        { h: 'เนื้อหาของคุณ', p: ['ผลงานที่คุณเขียนยังเป็นของคุณ คุณให้สิทธิ์ Logify แสดง จัดเก็บ และแชร์ผลงานตามฟังก์ชันของบริการ เช่น หน้าอ่าน การ์ดแชร์ และผลการค้นหา', 'ก่อนเผยแพร่ คุณต้องยืนยันว่าเป็นเจ้าของผลงานหรือมีสิทธิ์ใช้ ห้ามคัดลอกงานของผู้อื่นและห้ามลงเนื้อเพลงฉบับเต็มโดยไม่ได้รับอนุญาต'] },
        { h: 'สิ่งที่ห้ามทำ', p: ['ห้ามสแปม โฆษณาที่ไม่เกี่ยวข้อง ลิงก์หลอกลวง การคุกคามหรือล่วงละเมิดผู้อื่น เนื้อหาผิดกฎหมาย และการเปิดเผยข้อมูลส่วนตัวของผู้อื่น', 'ทีมงานอาจซ่อนหรือลบเนื้อหาที่ฝ่าฝืน และระงับบัญชีที่ฝ่าฝืนซ้ำ'] },
        { h: 'เพลงประกอบ', p: ['เพลงในเรื่องเล่นผ่านบริการของผู้ให้บริการเพลงภายนอก (เช่น YouTube) สิทธิ์ในเพลงยังเป็นของเจ้าของเพลง Logify ไม่ได้รับโอนสิทธิ์เหล่านั้น'] },
        { h: 'Creator Plus และการชำระเงิน', p: ['การชำระเงินดำเนินการผ่าน Stripe แพ็กเกจที่ชำระด้วยบัตรต่ออายุอัตโนมัติและยกเลิกได้ทุกเมื่อ ส่วน PromptPay เป็นการจ่ายครั้งเดียวและไม่ต่ออัตโนมัติ', 'หากมีปัญหาเรื่องการชำระเงินหรือขอคืนเงิน ติดต่อทีมงานผ่านหน้าติดต่อทีมงาน เราจะพิจารณาเป็นรายกรณีตามกฎหมายที่เกี่ยวข้อง'] },
        { h: 'การเปลี่ยนแปลงข้อกำหนด', p: ['เราอาจปรับข้อกำหนดนี้เป็นระยะ ฉบับล่าสุดจะแสดงในหน้านี้พร้อมวันที่ปรับปรุง'] },
        { h: 'ติดต่อเรา', p: ['มีคำถามเกี่ยวกับข้อกำหนด ติดต่อทีมงานได้ที่หน้า ติดต่อทีมงาน ท้ายเว็บ'] },
      ],
    },
    privacy: {
      title: 'นโยบายความเป็นส่วนตัว',
      updated: 'ปรับปรุงล่าสุด 23 พฤศจิกายน 2569',
      intro: 'นโยบายนี้อธิบายว่า Logify เก็บ ใช้ และดูแลข้อมูลของคุณอย่างไร',
      sections: [
        { h: 'ข้อมูลที่เราเก็บ', p: ['ข้อมูลบัญชี เช่น อีเมล ชื่อผู้ใช้ นามปากกา รูปโปรไฟล์ (รหัสผ่านถูกจัดการโดยระบบยืนยันตัวตน)', 'เนื้อหาที่คุณเขียนและตั้งค่า รวมถึงการใช้งาน เช่น เรื่องที่อ่าน ถูกใจ เก็บไว้ ติดตาม แชร์ และเวลาที่ใช้อ่าน', 'ข้อมูลที่คุณส่งเมื่อติดต่อทีมงาน เช่น ข้อความ อีเมล และข้อมูลเทคนิคที่คุณเลือกแนบ'] },
        { h: 'เราใช้ข้อมูลเพื่ออะไร', p: ['เพื่อให้บริการและรักษาความปลอดภัย แนะนำเรื่องที่เหมาะกับคุณ แสดงสถิติแก่ผู้เขียน ดำเนินการชำระเงิน และตอบเรื่องที่คุณส่งถึงทีมงาน'] },
        { h: 'ผู้ให้บริการที่เกี่ยวข้อง', p: ['เราใช้ผู้ให้บริการภายนอกในการประมวลผลบางส่วน ได้แก่ Supabase (ฐานข้อมูลและการยืนยันตัวตน) Stripe (ชำระเงิน เราไม่เก็บข้อมูลบัตรของคุณ) Cloudflare Turnstile (ตรวจสอบบอท) YouTube (เล่นเพลงประกอบ) และผู้ให้บริการโฮสต์เว็บ'] },
        { h: 'คุกกี้และข้อมูลในเครื่อง', p: ['เราใช้คุกกี้และที่เก็บข้อมูลในเบราว์เซอร์สำหรับการเข้าสู่ระบบ ภาษา และธีมที่คุณเลือก'] },
        { h: 'การเก็บรักษา', p: ['เราเก็บข้อมูลเท่าที่จำเป็นต่อการให้บริการหรือเท่าที่กฎหมายกำหนด'] },
        { h: 'สิทธิของคุณ', p: ['คุณมีสิทธิขอเข้าถึง แก้ไข ลบ หรือคัดค้านการใช้ข้อมูลส่วนบุคคลของคุณตามกฎหมายคุ้มครองข้อมูลส่วนบุคคล ติดต่อได้ที่หน้า ติดต่อทีมงาน'] },
        { h: 'การเปลี่ยนแปลงนโยบาย', p: ['เราอาจปรับนโยบายนี้เป็นระยะ ฉบับล่าสุดจะแสดงในหน้านี้พร้อมวันที่ปรับปรุง'] },
      ],
    },
  },
  en: {
    terms: {
      title: 'Terms of Use',
      updated: 'Last updated November 23, 2026',
      intro: 'These terms set the ground rules for using Logify, a home for writers where every story has a sound. By using the service you accept them.',
      sections: [
        { h: 'Your account', p: ['Give accurate information when you sign up, look after your own password, and take responsibility for what happens in your account.'] },
        { h: 'Your content', p: ['You keep ownership of what you write. You grant Logify the right to display, store and share it as the service works, for example on reading pages, share cards and in search.', 'Before publishing you must confirm you own the work or have the right to use it. Don’t copy other people’s work, and don’t post full song lyrics without permission.'] },
        { h: 'What not to do', p: ['No spam, unrelated advertising, scam links, harassment or abuse, illegal content, or sharing other people’s private information.', 'The team may hide or remove content that breaks these rules, and suspend accounts that break them repeatedly.'] },
        { h: 'Soundtracks', p: ['Music in stories is played through an outside music provider (such as YouTube). Rights in the music stay with its owners; Logify doesn’t receive them.'] },
        { h: 'Creator Plus and payments', p: ['Payments are handled by Stripe. Card plans renew automatically and can be cancelled any time. PromptPay is a one-time payment and doesn’t renew.', 'For payment problems or refund requests, contact the team through the contact page. We review each case under applicable law.'] },
        { h: 'Changes to these terms', p: ['We may update these terms from time to time. The latest version is shown here with its update date.'] },
        { h: 'Contact', p: ['Questions about these terms? Reach the team from the Contact us page in the footer.'] },
      ],
    },
    privacy: {
      title: 'Privacy Policy',
      updated: 'Last updated November 23, 2026',
      intro: 'This policy explains how Logify collects, uses and looks after your information.',
      sections: [
        { h: 'What we collect', p: ['Account details such as email, username, pen name and profile picture (passwords are handled by the authentication system).', 'What you write and your settings, plus usage such as stories read, likes, saves, follows, shares and reading time.', 'What you send when you contact the team: your message, email and any technical details you choose to attach.'] },
        { h: 'How we use it', p: ['To run the service and keep it secure, recommend stories, show writers their stats, process payments, and reply to what you send the team.'] },
        { h: 'Providers we use', p: ['Some processing is done by outside providers: Supabase (database and authentication), Stripe (payments; we don’t store your card details), Cloudflare Turnstile (bot checks), YouTube (soundtrack playback) and our web hosting provider.'] },
        { h: 'Cookies and local storage', p: ['We use cookies and browser storage for signing in and for the language and theme you choose.'] },
        { h: 'Retention', p: ['We keep data as long as it’s needed to provide the service or as the law requires.'] },
        { h: 'Your rights', p: ['Under personal data protection law you can ask to access, correct, delete or object to the use of your personal data. Reach us from the Contact us page.'] },
        { h: 'Changes to this policy', p: ['We may update this policy from time to time. The latest version is shown here with its update date.'] },
      ],
    },
  },
}
