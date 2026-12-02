const supabaseHost = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://example.supabase.co').host
const dev = process.env.NODE_ENV !== 'production'

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${dev ? "'unsafe-eval' " : ''}https://www.youtube.com https://s.ytimg.com https://challenges.cloudflare.com`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https://${supabaseHost} https://i.ytimg.com https://*.ytimg.com`,
  "font-src 'self' data:",
  `connect-src 'self' https://${supabaseHost} wss://${supabaseHost} https://challenges.cloudflare.com`,
  'frame-src https://www.youtube.com https://www.youtube-nocookie.com https://challenges.cloudflare.com',
  "media-src 'self' blob: data:",
  "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ')

// เริ่มด้วย Report-Only: เบราว์เซอร์จะ "ไม่บล็อก" แต่รายงาน violation ใน DevTools Console
// ใช้งานจริงสัก 1 สัปดาห์ ถ้าไม่มี violation ของหน้าหลัก ให้เปลี่ยนเป็น 'Content-Security-Policy'
const CSP_HEADER = 'Content-Security-Policy-Report-Only'

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false, // HDR-powered-by: ไม่ส่ง X-Powered-By: Next.js
  // ตัววาดการ์ดแบบ native (SHARE_RENDERER=native): โมดูล .node ต้องไม่ถูก bundle — ปลอดภัยแม้ยังไม่เปิดใช้ (ไม่มีผลถ้าไม่ได้ import)
  serverExternalPackages: ['@resvg/resvg-js'],
  async rewrites() {
    return [{ source: '/:locale(th|en)/@:username', destination: '/:locale/u/:username' }]
  },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
        { key: CSP_HEADER, value: csp },
        { key: 'X-Frame-Options', value: 'DENY' },
      ],
    }]
  },
}
export default nextConfig