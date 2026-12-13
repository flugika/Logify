import { describe, it, expect } from 'vitest'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { SITE_SWITCHES, isSiteSwitch, disabledKeyFromDbError } from './catalog'
import { SWITCH_NAMES } from './copy'
import { ACCESS } from '../auth/access'

const supabaseDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../../supabase')

describe('feature-status catalog', () => {
    it.each(SITE_SWITCHES)('%s matches the key format and has th/en names', (k) => {
        expect(k).toMatch(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/)
        expect(SWITCH_NAMES[k].th && SWITCH_NAMES[k].en).toBeTruthy()
        expect(isSiteSwitch(k)).toBe(true)
    })
    it('rejects unknown keys', () => { expect(isSiteSwitch('constructor')).toBe(false) })
    it('parses the DB error', () => {
        expect(disabledKeyFromDbError('feature_disabled:engage.like')).toBe('engage.like')
        expect(disabledKeyFromDbError('nope')).toBeNull()
    })
    it('every ACCESS switch is a site switch', () => {
        for (const a of Object.values(ACCESS)) if (a.switch) expect(isSiteSwitch(a.switch)).toBe(true)
    })
    it.skipIf(!existsSync(supabaseDir))('every site switch has a DB guard in a migration', () => {
        const dir = resolve(supabaseDir, 'migrations')
        const sql = readdirSync(dir).map((f) => readFileSync(resolve(dir, f), 'utf8')).join('\n')
        expect(SITE_SWITCHES.filter((k) => !sql.includes(`trg_feature_guard('${k}')`))).toEqual([])
    })
})
