# Logify2 (mockup)

Next.js 15 (App Router) + Tailwind 3 + Supabase + TipTap

## รัน
    pnpm install
    pnpm dev        # http://localhost:3000 → redirect ไป /th หรือ /en

ไม่ต้องตั้ง `.env.local` ก็รันได้ (ใช้ mock data ใน `src/lib/mock.ts`)

## ต่อ Supabase จริง
    cp .env.example .env.local
    npx supabase init            # ถ้ายังไม่มี
    npx supabase start
    npx supabase db reset        # รัน supabase/migrations/*_init_schema.sql
แล้วแก้ `src/lib/data.ts` ให้ query จริงแทน mock (มี TODO ใน getFeed)

## หน้าที่มี
/[th|en]            feed (trending/latest/following + filter ประเภท)
/[locale]/a/[slug]  อ่านบทความ + เพลง hook range + like/save/share
/[locale]/u/[user]  โปรไฟล์ (หรือ /th/@user ผ่าน rewrite)
/[locale]/write     editor (TipTap: "" → dialogue, สี token)
/[locale]/music/suggest  เสนอเพลง
/[locale]/admin/music    คิว admin
