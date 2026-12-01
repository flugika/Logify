import { describe, it, expect } from 'vitest'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { FEATURES, isFeatureKey } from './catalog'

const keys = Object.keys(FEATURES)

describe('feature catalog', () => {
    it.each(keys)('UT-ENT-14a %s matches the features.key format', (key) => {
        expect(key).toMatch(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/)
    })

    it.each(keys)('UT-ENT-15 isFeatureKey accepts %s', (key) => {
        expect(isFeatureKey(key)).toBe(true)
    })

    it.each(['', 'article', 'ARTICLE.SERIES', 'article.series ', 'constructor', '__proto__', 'toString'])(
        'UT-ENT-13 isFeatureKey rejects %j', (key) => {
            expect(isFeatureKey(key)).toBe(false)
        })

    // apps/web/src/lib/entitlements -> repository root is 5 levels up
    const supabaseDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../../supabase')

    it.skipIf(!existsSync(supabaseDir))('UT-ENT-14b every key appears in a migration or seed.sql', () => {
        const migrations = resolve(supabaseDir, 'migrations')
        const files = readdirSync(migrations).map((f) => resolve(migrations, f))
        const seed = resolve(supabaseDir, 'seed.sql')
        if (existsSync(seed)) files.push(seed)
        const sql = files.map((f) => readFileSync(f, 'utf8')).join('\n')
        expect(keys.filter((k) => !sql.includes(`'${k}'`))).toEqual([])
    })
})
