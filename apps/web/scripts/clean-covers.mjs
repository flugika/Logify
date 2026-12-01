// Delete files in the article-covers bucket that no article references.
// Usage: pnpm clean:covers          (only lists them)
//        pnpm clean:covers:apply    (really deletes)
// Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local (never use on the client side)
import { createClient } from '@supabase/supabase-js'

const BUCKET = 'article-covers'
const MIN_AGE_MS = 24 * 60 * 60 * 1000 // grace period for files just uploaded whose article is not saved yet
const apply = process.argv.includes('--apply')

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY')
    process.exit(1)
}
const sb = createClient(url, key, { auth: { persistSession: false } })
const store = sb.storage.from(BUCKET)

// Walk every folder (uid/ and uid/inline/) page by page
async function walk(prefix = '') {
    const files = []
    for (let offset = 0; ; offset += 1000) {
        const { data, error } = await store.list(prefix, { limit: 1000, offset })
        if (error) throw error
        for (const e of data) {
            const path = prefix ? `${prefix}/${e.name}` : e.name
            if (e.id === null) files.push(...(await walk(path))) // folder
            else files.push({ path, created: new Date(e.created_at ?? 0).getTime() })
        }
        if (data.length < 1000) break
    }
    return files
}

// All content that may reference a file (soft-deleted articles included, because they can still be restored)
const refs = []
for (let from = 0; ; from += 500) {
    const { data, error } = await sb
        .from('articles')
        .select('cover_path, content')
        .range(from, from + 499)
    if (error) throw error
    for (const a of data) refs.push(`${a.cover_path ?? ''} ${JSON.stringify(a.content)}`)
    if (data.length < 500) break
}
const haystack = refs.join('\n')

const now = Date.now()
const orphans = (await walk()).filter((f) => !haystack.includes(f.path) && now - f.created > MIN_AGE_MS)

if (!orphans.length) {
    console.log('No orphan files')
    process.exit(0)
}
console.log(`Files that nothing references: ${orphans.length}`)
for (const f of orphans) console.log(' ', f.path)

if (!apply) {
    console.log('\n(dry run) add --apply or run pnpm clean:covers:apply to delete for real')
    process.exit(0)
}

let deleted = 0
for (let i = 0; i < orphans.length; i += 100) {
    const { data, error } = await store.remove(orphans.slice(i, i + 100).map((f) => f.path))
    if (error) throw error
    deleted += data.length
}
console.log(`\nDeleted ${deleted} files`)
