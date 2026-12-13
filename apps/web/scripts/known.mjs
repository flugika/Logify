import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const lists = [
    ['known-bugs.txt', '(it|test)\\.fails'],
    ['known-todo.txt', '(it|test)\\.todo'],
]

for (const [file, pattern] of lists) {
    const r = spawnSync('git', ['grep', '-n', '--untracked', '-E', pattern, '--', 'src', 'tests'], { encoding: 'utf8' })
    // 0 = เจอ, 1 = ไม่เจอ, อย่างอื่น = error
    if (r.status !== 0 && r.status !== 1) {
        console.error(r.stderr || r.error)
        process.exit(1)
    }
    writeFileSync(file, r.stdout)
    console.log(`${file}: ${r.stdout.split('\n').filter(Boolean).length}`)
}