import { dirname } from 'path'
import { fileURLToPath } from 'url'
import { FlatCompat } from '@eslint/eslintrc'

const __dirname = dirname(fileURLToPath(import.meta.url))
const compat = new FlatCompat({ baseDirectory: __dirname })

const config = [
    ...compat.extends('next/core-web-vitals', 'next/typescript'),
    {
        rules: {
            // พารามิเตอร์/ตัวแปรที่ขึ้นต้นด้วย _ = ตั้งใจไม่ใช้ (เช่น _r ใน handler ของเทสต์)
            '@typescript-eslint/no-unused-vars': ['warn', {
                argsIgnorePattern: '^_',
                varsIgnorePattern: '^_',
                caughtErrorsIgnorePattern: '^_',
            }],
        },
    },
    {
        ignores: [
            '.next/**',
            'node_modules/**',
            'scripts/**',
            'next-env.d.ts',
            'coverage/**'
        ],
    },
]

export default config