import { defineConfig } from '@playwright/test'
export default defineConfig({
    testDir: './e2e',
    testMatch: '**/*.e2e.ts', // ไม่ให้ Vitest หยิบไปรัน
    use: { baseURL: 'http://localhost:3000' },
    webServer: { command: 'pnpm dev', url: 'http://localhost:3000/th', reuseExistingServer: true },
})