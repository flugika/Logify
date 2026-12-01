# เทสต์ระบบชำระเงินและยกเลิก Plus ด้วย Stripe (ครบวงจร)

ทำทั้งหมดใน **Test mode** ของ Stripe (สวิตช์มุมขวาบนใน Dashboard) จะไม่มีเงินจริงเข้าออก

## 0. เตรียมของ (ครั้งเดียว)

**ติดตั้ง Stripe CLI** แล้วรัน `stripe login`

**ตั้ง `.env.local`**
```
STRIPE_SECRET_KEY=sk_test_...          # Dashboard → Developers → API keys
STRIPE_WEBHOOK_SECRET=whsec_...        # ได้จากขั้น 2
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

**ตั้ง Customer Portal** ที่ Dashboard → Settings → Billing → Customer portal (ฝั่ง test) ให้เปิด:
- Cancel subscriptions แบบ at end of billing period
- Update payment method
- Invoice history

ถ้าไม่ตั้ง ปุ่ม "Manage plan & card" จะ error

**สร้าง Price**: รัน `node apps/web/scripts/stripe-setup.mjs`
ตรวจให้ว่าสร้าง 4 lookup key ตรงกับ `options.ts` และใช้ key ฝั่ง test:
`plus_monthly_card`, `plus_yearly_card`, `plus_month_promptpay`, `plus_year_promptpay`

## 1. เปิดขายและเคลียร์บัญชีทดสอบ

รันใน Supabase SQL editor:
```sql
update public.plans set is_active = true, price_thb = 99 where key = 'creator_plus';
```
แล้วรัน `test_cancel_flow.sql` ข้อ 1–2 เพื่อปลดสิทธิ์ที่ให้ด้วยมือ
ไม่งั้น `startCheckout` จะตอบ `already`

## 2. เปิด webhook ในเครื่อง

เปิด terminal แยกไว้ตลอดการเทสต์:
```
stripe listen --forward-to localhost:3000/api/stripe/webhook
```
คัดลอก `whsec_...` ที่พิมพ์ออกมาใส่ `STRIPE_WEBHOOK_SECRET` แล้ว **restart `next dev`**

ใน terminal นี้จะเห็นทุก event และ status code ที่ตอบกลับ ต้องเป็น `200`
ถ้าเห็น `500` ให้ดู log ฝั่ง Next

## 3. เทสต์จ่ายด้วยบัตร

1. เข้า `/en/plus` เลือกบัตร + รายเดือน แล้วกดสมัคร
2. บัตรทดสอบ: `4242 4242 4242 4242`, วันหมดอายุในอนาคตใดก็ได้, CVC อะไรก็ได้
3. จ่ายเสร็จจะเด้งกลับ `/settings/plan?checkout=success`

**ต้องเห็น**
- แผงเขียนว่า "Renews automatically on ..." มีปุ่ม **Cancel plan** และ **Manage plan & card**
- ใน SQL:
  ```sql
  select provider, status, current_period_end, cancel_at_period_end
    from subscriptions order by started_at desc limit 1;
  ```
  ได้ `provider = 'stripe'`, `status = 'active'`
- `billing_customers` มีแถวของคุณ
- `stripe listen` แสดง `checkout.session.completed` และ `customer.subscription.created` ตอบ 200

## 4. เทสต์ยกเลิก

1. กด **Cancel plan** → โมดัล → **Yes, cancel**
2. ต้องเห็น:
   - แผงเปลี่ยนเป็น "Cancelled. You keep access until ..." มีปุ่ม **Keep renewing**
   - DB: `cancel_at_period_end = true`, `status` ยัง `active`
   - ฟีเจอร์ Plus ยังใช้ได้
3. กด **Keep renewing** → กลับเป็น `cancel_at_period_end = false`
4. กด **Manage plan & card** → เข้า Portal → ลองยกเลิกจากฝั่ง Portal แล้วกลับมา
   ต้องเห็นสถานะตรงกัน (ผ่าน webhook `customer.subscription.updated`)

## 5. เทสต์ "หมดรอบ" (ต้องใช้ Test Clock)

แอปสร้าง customer เองจึงไม่มี clock ผูกอยู่ วิธีเลี่ยง:

1. Dashboard → Billing → Test clocks → สร้าง clock ใหม่
2. สร้าง Customer ใหม่ผูกกับ clock นั้น แล้วคัดลอก `cus_...`
3. ใส่ให้ผู้ใช้ทดสอบ **ก่อน** ไปหน้า checkout:
   ```sql
   insert into public.billing_customers (user_id, stripe_customer_id)
   values ('<uuid ผู้ใช้>', 'cus_...');
   ```
   (ถ้ามีแถวเดิมอยู่ให้ลบก่อน) `getOrCreateCustomer` จะหยิบ customer นี้ไปใช้
4. สมัครบัตรตามข้อ 3 แล้วกดยกเลิกตามข้อ 4
5. กลับไปที่ test clock กด **Advance time** ข้ามไปหลังสิ้นรอบ (เช่น +1 เดือนกับ 1 วัน)

**ต้องเห็น**: Stripe ส่ง `customer.subscription.deleted`, DB เป็น `status = 'canceled'`,
หน้า plan กลับเป็น Free และฟีเจอร์ Plus ถูกล็อก

**เทสต์ตัดเงินไม่สำเร็จ (`past_due`)**: ใช้บัตร `4000 0000 0000 0341` (ผูกได้แต่ตัดไม่ผ่าน)
กับ customer ที่มี clock แล้ว advance ข้ามรอบต่ออายุ
ต้องเห็นแผงสีเตือน และ `grace_until` = ตอนนี้ + 5 วัน

## 6. เทสต์ PromptPay

บัญชี Stripe ต้องเปิดใช้ PromptPay (บัญชีประเทศไทย) แล้ว

1. `/en/plus` เลือก PromptPay → ใน Checkout แบบ test จะมีหน้าจำลองการชำระ ให้กดยืนยันว่าจ่ายแล้ว
2. ต้องเห็น:
   - `subscriptions.provider = 'stripe_promptpay'`, `provider_subscription_id = 'user:<uuid>'`
   - `billing_payments` มีแถว `kind = 'period'`
   - แผงบอก "Access until ... (no auto-renewal)" ไม่มีปุ่มยกเลิก มีปุ่ม Extend
3. ซื้อซ้ำก่อนหมด → `current_period_end` ต้องต่อท้ายจากเดิม
4. **เทสต์คืนเงิน**: Dashboard → Payments → เลือกรายการ → Refund เต็มจำนวน
   ต้องเห็น webhook `charge.refunded`, `billing_payments.kind = 'refunded'` และสิทธิ์ถูกถอน
5. ซื้อ PromptPay ตอนมีสิทธิ์จากบัตรอยู่ ควรโดนกันที่ `already`
   ถ้าหลุดถึง DB จะเป็น `unapplied`

## 7. เทสต์ความทนทาน

- **Webhook ซ้ำ**: `stripe events resend evt_...` ผลต้องเหมือนเดิม ไม่มีแถวซ้ำ
- **Webhook ล้ม**: ปิด `next dev` สักพักแล้วจ่ายเงิน เปิดใหม่ Stripe จะ retry (หรือกด resend) ต้องได้สิทธิ์ครบ
- **ลายเซ็นผิด**: ยิง POST เปล่าๆ ไป `/api/stripe/webhook` ต้องได้ 400
- **ข้อพิพาท PromptPay**: `stripe trigger charge.dispute.created` ดูว่า handler ไม่ crash
  (ข้อมูลจำลองไม่ผูกกับ session ของคุณ จึงไม่ถอนสิทธิ์ใคร)
- **ปิดขายระหว่างมีสมาชิก**: `update plans set is_active=false ...`
  คนที่เป็นสมาชิกแล้วต้องไม่กระทบ คนใหม่สมัครไม่ได้

## 8. ก่อนขึ้นจริง

- สร้าง webhook endpoint จริงใน Dashboard (Live mode) ชี้ไป `https://โดเมนคุณ/api/stripe/webhook`
  เลือก events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
  `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`,
  `charge.refunded`, `charge.dispute.created`
- ใส่ key ฝั่ง live, `whsec_` ตัวใหม่ และ `NEXT_PUBLIC_SITE_URL` จริงใน Vercel
- รัน `stripe-setup.mjs` ซ้ำกับ key live และตั้ง Customer Portal ฝั่ง live ให้เหมือนกัน
- ตรวจเรื่องกฎหมาย/ภาษีของราคา 99 บาท (ตอนนี้เป็น placeholder)
- ตรวจ `stripe-setup.mjs` และ `plans.ts` ว่า lookup key ตรงกัน ไม่งั้น `getPlusPrices` จะหา Price ไม่เจอ
