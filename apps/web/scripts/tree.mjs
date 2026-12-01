#!/usr/bin/env node
// Create / update the project tree in README.md — works for any git repo, no configuration needed
//
//  • Finds the root from git itself. The root name (e.g. "Logify") is the first line of the tree.
//  • In the README it finds the code block whose first line is the root name and edits ONLY the inside of that block
//    (you never delete the ``` fences by hand). If there is no such block yet, one is appended to the file
//    (the next run will update that block).
//  • Reports what changed (+/-). If nothing changed, the file is not written.
//  • Hides whatever .gitignore hides (via git ls-files) plus node_modules/.next/.git always.
//  • Asset folders (images, video, public ...) show 3 files and then "..."; code files are shown in full.
//
//   node scripts/tree.mjs
//   --out=README.md        target file (relative to the root)
//   --match=OldName        if you renamed the root folder, edit the existing block that starts with the old name
//   --assets=3             number of files shown in an assets folder
//   --depth=10             maximum depth
//   --dirs=images,video    folder names treated as assets (replaces the default list)
//   --hide=a,b             extra folder/file names to leave out
//   --dry                  show what would change without writing the file
//   --check                exit 1 if the tree is out of date (for CI / pre-commit)
import { execSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const flag = (k) => process.argv.includes(`--${k}`)
const arg = (k, d) => process.argv.find((x) => x.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const list = (s) => s.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)

const MAX_ASSETS = +arg('assets', 3)
const MAX_DEPTH = +arg('depth', 10)
const OUT = arg('out', 'README.md')
const ASSET_DIRS = new Set(list(arg('dirs', 'image,images,img,imgs,icon,icons,video,videos,media,asset,assets,audio,font,fonts,public,uploads,static,photos')))
const HIDE_DIRS = new Set(['node_modules', '.git', '.next', '.turbo', '.vercel', '.temp', '.branches', 'coverage', '.idea', ...list(arg('hide', ''))])
const HIDE_FILES = /^(pnpm-lock\.yaml|package-lock\.json|yarn\.lock|\.DS_Store|Thumbs\.db|desktop\.ini|next-env\.d\.ts|tsconfig\.tsbuildinfo|\.gitkeep)$/

let top
try { top = execSync('git rev-parse --show-toplevel', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() }
catch { console.error('✗ Must be run inside a git repository (run git init first)'); process.exit(2) }
process.chdir(top)
const NAME = path.basename(top)

/* ---------- 1) build the tree ---------- */
// Files git knows about (tracked + untracked that are not ignored)
const listed = execSync('git ls-files --cached --others --exclude-standard -z', { maxBuffer: 1 << 28 })
  .toString().split('\0').filter((f) => f && existsSync(f))

// Files that were committed earlier are not ignored by ls-files — check them against .gitignore with check-ignore --no-index as a second layer
const ig = spawnSync('git', ['check-ignore', '--no-index', '-z', '--stdin'], { input: listed.join('\0'), maxBuffer: 1 << 28 })
const ignored = new Set(ig.stdout.toString().split('\0').filter(Boolean))

const files = listed.filter((f) => {
  if (ignored.has(f)) return false
  const parts = f.split('/')
  return !parts.slice(0, -1).some((p) => HIDE_DIRS.has(p.toLowerCase())) && !HIDE_FILES.test(parts.at(-1)) && !HIDE_DIRS.has(parts.at(-1).toLowerCase())
})
console.log(`tree: root=${top}\n      files=${files.length} (hidden by .gitignore: ${ignored.size}) → ${path.resolve(OUT)}`)

const mk = () => ({ dirs: new Map(), files: [] })
const root = mk()
for (const f of files) {
  const parts = f.split('/')
  const name = parts.pop()
  let n = root
  for (const p of parts) { if (!n.dirs.has(p)) n.dirs.set(p, mk()); n = n.dirs.get(p) }
  n.files.push(name)
}

const by = (a, b) => a.localeCompare(b, 'en', { numeric: true })
const tree = [NAME]
function walk(node, prefix, depth, inAssets) {
  const items = [...node.dirs.keys()].sort(by).map((name) => ({ name, dir: node.dirs.get(name) }))
  const names = node.files.sort(by)
  if (inAssets && names.length > MAX_ASSETS) {
    names.slice(0, MAX_ASSETS).forEach((name) => items.push({ name }))
    items.push({ name: '...' })
  } else names.forEach((name) => items.push({ name }))

  items.forEach((it, i) => {
    const last = i === items.length - 1
    tree.push(`${prefix}${last ? '└─ ' : '├─ '}${it.name}`)
    if (!it.dir) return
    const next = prefix + (last ? '   ' : '│  ')
    if (depth + 1 >= MAX_DEPTH) tree.push(`${next}└─ ...`)
    else walk(it.dir, next, depth + 1, inAssets || ASSET_DIRS.has(it.name.toLowerCase()))
  })
}
walk(root, '', 0, false)

/* ---------- 2) find the block in the README ---------- */
const raw = existsSync(OUT) ? readFileSync(OUT, 'utf8') : ''
const EOL = raw.includes('\r\n') ? '\r\n' : '\n'
const src = raw.split(/\r?\n/)
const want = new Set([NAME, arg('match', NAME)].map((s) => s.replace(/\/$/, '')))

// code block = opening ``` / ~~~ line ... closing line with the same fence; pick the block whose first line is the root name
function findBlock() {
  for (let i = 0; i < src.length; i++) {
    const m = /^\s*(`{3,}|~{3,})/.exec(src[i])
    if (!m) continue
    const fence = m[1]
    let j = i + 1
    while (j < src.length && !new RegExp(`^\\s*${fence[0]}{${fence.length},}\\s*$`).test(src[j])) j++
    if (j >= src.length) return null // unclosed block: leave it alone
    if (want.has((src[i + 1] ?? '').trim().replace(/\/$/, ''))) return { open: i, start: i + 1, end: j } // content is [start, end)
    i = j
  }
  return null
}
const blk = findBlock()
const old = blk ? src.slice(blk.start, blk.end) : []
// If the block opens with ```text, change it to a plain ``` (so the word "text" does not show)
const fenceFix = blk && /^(\s*(?:`{3,}|~{3,}))\s*text\s*$/i.exec(src[blk.open])

/* ---------- 3) diff (LCS) ---------- */
function diff(a, b) {
  const n = a.length, m = b.length
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const out = []
  let i = 0, j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) { i++; j++ }
    else if (dp[i + 1][j] >= dp[i][j + 1]) out.push(`- ${a[i++]}`)
    else out.push(`+ ${b[j++]}`)
  }
  while (i < n) out.push(`- ${a[i++]}`)
  while (j < m) out.push(`+ ${b[j++]}`)
  return out
}
const changes = blk ? diff(old, tree) : tree.map((l) => `+ ${l}`)

if (blk && changes.length === 0 && !fenceFix) { console.log(`✓ ${OUT}: the tree is already up to date`); process.exit(0) }

if (fenceFix) console.log('  ~ changed the opening fence from ```text to ``` ')
const add = changes.filter((c) => c[0] === '+').length, del = changes.length - add
console.log(`${blk ? '~' : '+'} ${OUT}: ${blk ? 'updated' : 'added a new block'} (+${add} −${del})`)
changes.slice(0, 40).forEach((c) => console.log('  ' + c))
if (changes.length > 40) console.log(`  … ${changes.length - 40} more lines`)

if (flag('check')) { console.log('✗ The tree is out of date (--check)'); process.exit(1) }
if (flag('dry')) { console.log('— --dry mode: nothing was written; remove --dry to write the file'); process.exit(0) }

/* ---------- 4) write back (only the block is edited; the rest of the README is untouched) ---------- */
let next
if (blk) next = [...src.slice(0, blk.open), fenceFix ? fenceFix[1] : src[blk.open], ...tree, ...src.slice(blk.end)]
else {
  const base = raw.replace(/\s+$/, '')
  next = [...(base ? base.split(/\r?\n/).concat(['']) : []), '```', ...tree, '```', '']
}
writeFileSync(OUT, next.join(EOL))
console.log(`✓ Written: ${path.resolve(OUT)}`)
