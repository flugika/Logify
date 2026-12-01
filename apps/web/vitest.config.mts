import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// Fix the timezone for every worker (plan rule 4). Set before workers fork so they inherit it.
process.env.TZ = 'Asia/Bangkok'

// Coverage targets from plan §13.2 are applied to LOGIC only. UI (tsx), pages/layouts and i18n dictionaries are excluded
// until component / E2E tests exist (WP-24/31), otherwise one global number mixes tested logic with untested UI.
const LOGIC = { lines: 80, functions: 80, branches: 75, statements: 80 }

export default defineConfig({
    plugins: [react()],
    resolve: { tsconfigPaths: true },
    test: {
        setupFiles: ['./vitest.setup.ts'],
        restoreMocks: true,
        projects: [
            {
                extends: true,
                test: {
                    name: 'node',
                    environment: 'node',
                    include: ['src/**/*.test.ts', 'src/app/api/**/*.test.ts', 'tests/**/*.test.ts'],
                    exclude: ['tests/db/**', '**/node_modules/**'],
                },
            },
            {
                extends: true,
                test: {
                    name: 'dom',
                    environment: 'jsdom',
                    include: ['src/**/*.test.tsx'],
                },
            },
            {
                extends: true,
                test: {
                    name: 'db',
                    environment: 'node',
                    include: ['tests/db/**/*.db.test.ts'],
                    // fails loudly when SUPABASE_DB_URL is set but the DB is unreachable / not local / not migrated
                    globalSetup: ['./tests/db/_global-setup.ts'],
                    fileParallelism: false,
                    testTimeout: 30_000,
                    hookTimeout: 30_000,
                },
            },
        ],
        coverage: {
            provider: 'v8',
            reportsDirectory: 'coverage',
            reporter: ['text-summary', 'html', 'lcov'],
            include: ['src/**/*.{ts,tsx}'],
            exclude: [
                '**/*.test.{ts,tsx}', '**/*.d.ts', 'src/**/types.ts', 'src/types/**',
                'src/**/*.tsx',                                   // UI: back in once the dom project has tests
                'src/lib/i18n/**', 'src/features/legal/content.ts', // dictionaries / static copy
            ],
            thresholds: {
                'src/lib/**': LOGIC,
                'src/features/**/lib/**': LOGIC,
                'src/app/api/**': LOGIC,
                'src/middleware.ts': LOGIC,
            },
        },
    },
})
