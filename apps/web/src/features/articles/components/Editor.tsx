'use client'
/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  Extension, InputRule, Mark, Node, mergeAttributes, textblockTypeInputRule,
  type Editor as TipEditor, type JSONContent,
} from '@tiptap/core'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Node as PMNode } from '@tiptap/pm/model'
import type { Locale } from '@/lib/i18n'
import { Tooltip } from '@/components/ui/Tooltip'
import { DROPCAP_MIN, dropCapLen } from '@/lib/drop-cap'
import type { EditorT, ItemId } from '@/lib/i18n/articles/editor-dict'
import { getT } from '@/lib/i18n/t'
import { COLOR_TOKENS } from '@/lib/palette'

type Copy = EditorT

const TH = getT('th').editorA
const EN = getT('en').editorA

/** บล็อกที่นับเป็น "บรรทัด" (ไม่รวมเส้นคั่นฉากและรูป) */
const NUMBERED = new Set(['paragraph', 'heading', 'dialogue', 'pullQuote', 'letter', 'verse', 'chat'])

/* ============================================================
   2) ไอคอน
   ============================================================ */
const PATHS: Record<string, string> = {
  para: 'M13 4v16M17 4v16M13 4H9a4 4 0 0 0 0 8h4',
  alignL: 'M4 6h16M4 12h10M4 18h14', alignC: 'M4 6h16M7 12h10M5 18h14', alignR: 'M4 6h16M10 12h10M6 18h14',
  plus: 'M12 5v14M5 12h14', focus: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  quote: 'M7 17c-2 0-3-1-3-3 0-3 2-5 5-6M17 17c-2 0-3-1-3-3 0-3 2-5 5-6',
  pull: 'M5 5v14M10 8h9M10 12h9M10 16h5', letter: 'M3 6h18v12H3zM3 7l9 6 9-6',
  chat: 'M5 5h14v10h-9l-5 4z', verse: 'M9 18V5l10-2v13M9 18a3 3 0 1 1-3-3M19 16a3 3 0 1 1-3-3',
  scene: 'M4 12h5M15 12h5M12 8.5l1.2 3.5-1.2 3.5-1.2-3.5z', image: 'M4 5h16v14H4zM8.5 10a1.5 1.5 0 1 0 0-.01M20 16l-5-5-9 8',
  marker: 'M4 21h16M8 17l8-8 3 3-8 8H8z', cap: 'M7 19 12 5l5 14M9 14h6', x: 'M6 6l12 12M18 6 6 18', hash: 'M5 9h14M5 15h14M10 4 8 20M16 4l-2 16',
}
function Ico({ n, size = 16 }: { n: string; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[n]} /></svg>
  )
}

/* ============================================================
   3) ส่วนขยาย TipTap
   ============================================================ */

// ---- Enter แบบ "บล็อกนุ่ม": Enter = ขึ้นบรรทัด, Enter ซ้ำที่ท้าย/ต้น = ออกไปย่อหน้าใหม่ ----
const softEnter = (name: string) => ({ editor }: { editor: TipEditor }) => {
  const { $from, empty } = editor.state.selection
  if (!empty || $from.parent.type.name !== name) return false
  const parent = $from.parent
  if (parent.content.size === 0) return editor.commands.setNode('paragraph')

  const atStart = $from.parentOffset === 0
  const atEnd = $from.parentOffset === parent.content.size
  const first = parent.firstChild?.type.name === 'hardBreak'
  const last = parent.lastChild?.type.name === 'hardBreak'

  if (atEnd && last) {
    const after = $from.after() - 1
    return editor.chain()
      .deleteRange({ from: $from.pos - 1, to: $from.pos })
      .insertContentAt(after, { type: 'paragraph' })
      .setTextSelection(after + 1)
      .run()
  }
  if (atStart && first) {
    const start = $from.before()
    return editor.chain()
      .deleteRange({ from: $from.pos, to: $from.pos + 1 })
      .insertContentAt(start, { type: 'paragraph' })
      .setTextSelection(start + 1)
      .run()
  }
  if (atStart) {
    const pos = $from.pos
    return editor.chain().insertContent({ type: 'hardBreak' }).setTextSelection(pos).run()
  }
  return editor.commands.setHardBreak()
}
const backspaceOut = (name: string) => ({ editor }: { editor: TipEditor }) => {
  const { $from, empty } = editor.state.selection
  if (!empty || $from.parent.type.name !== name || $from.parentOffset !== 0) return false
  return editor.commands.setNode('paragraph')
}

// ---- บทพูด (ของเดิม ไม่เปลี่ยนชื่อ node/คลาส เพื่อให้บทความเก่ายังเปิดได้) ----
const Dialogue = Node.create({
  name: 'dialogue', group: 'block', content: 'inline*', defining: true,
  parseHTML: () => [{ tag: 'div[data-dialogue]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-dialogue': '', class: 'dialogue' }), 0],
  addInputRules() { return [textblockTypeInputRule({ find: /^["“]$/, type: this.type })] },
  addKeyboardShortcuts() { return { Enter: softEnter('dialogue'), Backspace: backspaceOut('dialogue') } },
})

// ---- บล็อกข้อความสไตล์ต่างๆ ใช้ logic Enter เดียวกับบทพูด ----
const softBlock = (name: string, cls: string) => Node.create({
  name, group: 'block', content: 'inline*', defining: true,
  parseHTML: () => [{ tag: `div[data-block="${name}"]` }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-block': name, class: cls }), 0],
  addKeyboardShortcuts() { return { Enter: softEnter(name), Backspace: backspaceOut(name) } },
})
const PullQuote = softBlock('pullQuote', 'pullquote')
const Letter = softBlock('letter', 'letter')
const Verse = softBlock('verse', 'verse')

// ---- ฟองแชท: side = in (ซ้าย) / out (ขวา) ----
const flipChat = ({ editor }: { editor: TipEditor }) => {
  const { $from } = editor.state.selection
  if ($from.parent.type.name !== 'chat') return false
  return editor.chain().updateAttributes('chat', { side: $from.parent.attrs.side === 'in' ? 'out' : 'in' }).run()
}
const Chat = Node.create({
  name: 'chat', group: 'block', content: 'inline*', defining: true,
  addAttributes: () => ({
    side: { default: 'in', parseHTML: (el: HTMLElement) => el.getAttribute('data-side') || 'in', renderHTML: (a: any) => ({ 'data-side': a.side }) },
  }),
  parseHTML: () => [{ tag: 'div[data-block="chat"]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-block': 'chat', class: 'chat' }), 0],
  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const { $from, empty } = editor.state.selection
        if (!empty || $from.parent.type.name !== 'chat') return false
        if ($from.parent.content.size === 0) return editor.commands.setNode('paragraph')
        if ($from.parentOffset === $from.parent.content.size) {
          const at = $from.after()
          return editor.chain()
            .insertContentAt(at, { type: 'chat', attrs: { side: $from.parent.attrs.side } })
            .setTextSelection(at + 1)
            .run()
        }
        return editor.commands.splitBlock()
      },
      Tab: flipChat,
      'Shift-Tab': flipChat,
      Backspace: backspaceOut('chat'),
    }
  },
})

// ---- ตัวคั่นฉาก ----
const SceneBreak = Node.create({
  name: 'sceneBreak', group: 'block', atom: true, selectable: true, draggable: true,
  addAttributes: () => ({
    variant: { default: 'stars', parseHTML: (el: HTMLElement) => el.getAttribute('data-scene') || 'stars', renderHTML: (a: any) => ({ 'data-scene': a.variant }) },
  }),
  parseHTML: () => [{ tag: 'div[data-scene]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { class: 'scene', role: 'separator' })],
  addKeyboardShortcuts() {
    const cycle = ({ editor }: { editor: TipEditor }) => {
      if (!editor.isActive('sceneBreak')) return false
      const order = ['stars', 'wave', 'line']
      const cur = editor.getAttributes('sceneBreak').variant ?? 'stars'
      return editor.chain().updateAttributes('sceneBreak', { variant: order[(order.indexOf(cur) + 1) % order.length] }).run()
    }
    return { Tab: cycle, 'Shift-Tab': cycle }
  },
  addInputRules() {
    const name = this.name
    return [
      new InputRule({
        find: /^(?:\*\*\*|---)\s$/,
        handler: ({ state, range, chain }) => {
          const $f = state.doc.resolve(range.from)
          if ($f.parent.type.name !== 'paragraph' || $f.parent.content.size !== range.to - range.from) return null
          const start = $f.before()
          chain()
            .insertContentAt({ from: start, to: $f.after() }, [{ type: name, attrs: { variant: 'stars' } }, { type: 'paragraph' }])
            .setTextSelection(start + 2)
            .run()
          return undefined
        },
      }),
    ]
  },
})

// ---- รูปภาพ + คำบรรยาย (caption คือเนื้อหา inline ของ figure) ----
const Figure = Node.create({
  name: 'figure', group: 'block', content: 'inline*', draggable: true, isolating: true,
  addAttributes: () => ({
    src: { default: null, parseHTML: (el: HTMLElement) => el.querySelector('img')?.getAttribute('src') ?? null, renderHTML: () => ({}) },
  }),
  parseHTML: () => [{ tag: 'figure[data-figure]', contentElement: 'figcaption' }],
  renderHTML: ({ node }) => [
    'figure', { 'data-figure': '', class: 'figure' },
    ['img', { src: node.attrs.src, alt: '', loading: 'lazy', draggable: 'false' }],
    ['figcaption', 0],
  ],
  addKeyboardShortcuts() {
    return {
      Backspace: ({ editor }) => {
        const { $from, empty } = editor.state.selection
        if (!empty || $from.parent.type.name !== 'figure' || $from.parent.content.size !== 0) return false
        return editor.chain().deleteRange({ from: $from.before(), to: $from.after() }).run()
      },
    }
  },
})

// ---- สีเก็บเป็น token ไม่ใช่ hex (ของเดิม) ----
const TokenColor = Mark.create({
  name: 'tokenColor',
  addAttributes: () => ({ token: { default: 'accent' } }),
  parseHTML: () => [{ tag: 'span[data-token]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', { 'data-token': HTMLAttributes.token, class: `c-${HTMLAttributes.token}` }, 0],
})

// ---- ปากกาไฮไลต์ ----
const Highlight = Mark.create({
  name: 'highlight',
  addAttributes: () => ({
    token: { default: 'accent', parseHTML: (el: HTMLElement) => el.getAttribute('data-token') || 'accent' },
  }),
  parseHTML: () => [{ tag: 'mark[data-token]' }],
  renderHTML: ({ HTMLAttributes }) => ['mark', { 'data-token': HTMLAttributes.token, class: `hl hl-${HTMLAttributes.token}` }, 0],
})

// ---- attribute ระดับย่อหน้า: จัดแนว + ตัวอักษรแรกใหญ่ ----
const StoryAttrs = Extension.create({
  name: 'storyAttrs',
  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'heading'],
        attributes: {
          textAlign: {
            default: null,
            parseHTML: (el: HTMLElement) => el.getAttribute('data-align'),
            renderHTML: (a: any) => (a.textAlign ? { 'data-align': a.textAlign } : {}),
          },
        },
      },
      {
        types: ['paragraph'],
        attributes: {
          dropcap: {
            default: false,
            keepOnSplit: false, // กด Enter แล้วย่อหน้าใหม่ไม่รับตัวอักษรใหญ่ไปด้วย
            parseHTML: (el: HTMLElement) => el.hasAttribute('data-dropcap'),
            renderHTML: (a: any) => (a.dropcap ? { 'data-dropcap': '' } : {}),
          },
        },
      },
    ]
  },
})

// ---- แต่งบล็อกที่เคอร์เซอร์อยู่ (is-current ใช้กับโหมดโฟกัส) + placeholder เฉพาะบรรทัดว่าง ----
const StoryDecor = Extension.create<{ placeholder: (type: string, docEmpty: boolean) => string | null }>({
  name: 'storyDecor',
  addOptions: () => ({ placeholder: () => null }),
  addProseMirrorPlugins() {
    const opt = this.options
    return [
      new Plugin({
        key: new PluginKey('storyDecor'),
        props: {
          decorations: ({ doc, selection }) => {
            const out: Decoration[] = []
            doc.forEach((node, offset) => {
              if (node.type.name === 'paragraph' && node.attrs.dropcap && node.textContent.length >= DROPCAP_MIN) {
                out.push(Decoration.node(offset, offset + node.nodeSize, { class: 'dc-on' }))
                // ห่อ "ตัวอักษรแรก" ด้วย span เอง (ไม่พึ่ง ::first-letter ที่ไม่เสถียรกับภาษาไทย)
                const f = node.firstChild
                if (f?.isText && f.text) {
                  const len = dropCapLen(f.text)
                  if (len > 0 && len <= f.text.length)
                    out.push(Decoration.inline(offset + 1, offset + 1 + len, { class: 'dc-first' }))
                }
              }
            })
            const first = doc.firstChild
            if (doc.childCount === 1 && first && first.type.name === 'paragraph' && first.content.size === 0) {
              const text = opt.placeholder('paragraph', true)
              if (text) out.push(Decoration.node(0, first.nodeSize, { class: 'is-empty', 'data-placeholder': text }))
            }
            const { $from } = selection
            if ($from.depth >= 1) {
              const top = $from.node(1)
              const s = $from.before(1)
              out.push(Decoration.node(s, s + top.nodeSize, { class: 'is-current' }))
              if (selection.empty && top.isTextblock && top.content.size === 0 && doc.childCount > 1) {
                const text = opt.placeholder(top.type.name, false)
                if (text && top.type.name === 'figure') out.push(Decoration.node(s, s + top.nodeSize, { class: 'is-empty-fig', style: `--ph:${JSON.stringify(text)}` }))
                else if (text) out.push(Decoration.node(s, s + top.nodeSize, { class: 'is-empty', 'data-placeholder': text }))
              }
            }
            return out.length ? DecorationSet.create(doc, out) : DecorationSet.empty
          },
        },
      }),
    ]
  },
})

/* ============================================================
   4) คำสั่งช่วย
   ============================================================ */
function setBlockAttrs(editor: TipEditor, types: string[], attrs: Record<string, unknown>) {
  return editor.chain().focus().command(({ tr, state }) => {
    let changed = false
    state.doc.nodesBetween(state.selection.from, state.selection.to, (node, pos) => {
      if (types.includes(node.type.name)) { tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs }); changed = true }
    })
    return changed
  }).run()
}

/** แทนบล็อกว่างที่เคอร์เซอร์อยู่ด้วย nodes (ถ้าบล็อกไม่ว่าง แทรกต่อท้ายบล็อกนั้น) แล้ววางเคอร์เซอร์ที่ from+offset */
function replaceBlock(editor: TipEditor, nodes: JSONContent[], offset: number) {
  const { $from } = editor.state.selection
  const empty = $from.parent.isTextblock && $from.parent.content.size === 0
  const from = empty ? $from.before() : $from.after()
  const to = empty ? $from.after() : from
  return editor.chain().focus().insertContentAt({ from, to }, nodes).setTextSelection(from + offset).run()
}

/* ============================================================
   5) รายการบล็อก (ใช้ทั้งเมนู / และปุ่ม ＋ แทรก) ข้อความอยู่ใน i18n
   ============================================================ */
type Ctx = { editor: TipEditor; pickImage: () => void }
type Item = { id: ItemId; icon: string; run: (x: Ctx) => void }

const scene = (variant: string) => ({ editor }: Ctx) =>
  replaceBlock(editor, [{ type: 'sceneBreak', attrs: { variant } }, { type: 'paragraph' }], 2)

const ITEMS: Item[] = [
  { id: 'text', icon: 'para', run: ({ editor }) => editor.chain().focus().setNode('paragraph').run() },
  { id: 'h2', icon: 'cap', run: ({ editor }) => editor.chain().focus().setNode('heading', { level: 2 }).run() },
  { id: 'h3', icon: 'cap', run: ({ editor }) => editor.chain().focus().setNode('heading', { level: 3 }).run() },
  { id: 'dialogue', icon: 'quote', run: ({ editor }) => editor.chain().focus().setNode('dialogue').run() },
  { id: 'pull', icon: 'pull', run: ({ editor }) => editor.chain().focus().setNode('pullQuote').run() },
  { id: 'letter', icon: 'letter', run: ({ editor }) => editor.chain().focus().setNode('letter').run() },
  { id: 'chat', icon: 'chat', run: ({ editor }) => editor.chain().focus().setNode('chat', { side: 'in' }).run() },
  { id: 'verse', icon: 'verse', run: ({ editor }) => editor.chain().focus().setNode('verse').run() },
  { id: 'scene', icon: 'scene', run: scene('stars') },
  { id: 'image', icon: 'image', run: ({ pickImage }) => pickImage() },
  { id: 'dropcap', icon: 'cap', run: ({ editor }) => setBlockAttrs(editor, ['paragraph'], { dropcap: !editor.getAttributes('paragraph').dropcap }) },
]
// ค้นได้ทั้งคำไทย/อังกฤษ ไม่ว่าจะใช้ภาษาไหนอยู่
const searchText = (id: ItemId) =>
  `${TH.items[id].label} ${EN.items[id].label} ${TH.items[id].kw} ${EN.items[id].kw}`.toLowerCase()

/* ============================================================
   6) UI ย่อย
   ============================================================ */
function Tb({ on, label, tip, onClick, children, disabled, className = '', side = 'bottom' }: {
  on?: boolean; label: string; tip?: string; onClick: () => void; children: ReactNode
  disabled?: boolean; className?: string; side?: 'top' | 'bottom'
}) {
  return (
    <Tooltip content={tip ?? label} side={side}>
      <button
        type="button" aria-pressed={on} aria-label={label} disabled={disabled}
        onMouseDown={(e) => e.preventDefault()} onClick={onClick}
        className={`dock-btn ${className}`}
      >{children}</button>
    </Tooltip>
  )
}

function usePop() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as globalThis.Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key) }
  }, [open])
  return { open, setOpen, ref }
}

const fill = (s: string, vars: Record<string, number>) =>
  s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m))

function MenuList({ items, active, d, onPick, onHover, id }: {
  items: Item[]; active: number; d: Copy; onPick: (it: Item) => void; onHover?: (i: number) => void; id: string
}) {
  const box = useRef<HTMLUListElement>(null)
  useEffect(() => { box.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }) }, [active])
  return (
    <ul ref={box} role="listbox" id={id} data-lenis-prevent className="max-h-[19rem] overflow-y-auto overscroll-contain p-1.5">
      {items.map((it, i) => (
        <li
          key={it.id} id={`${id}-${it.id}`} role="option" aria-selected={i === active}
          onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => onHover?.(i)} onClick={() => onPick(it)}
          className={`flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 transition-colors ${i === active ? 'bg-text/10' : 'hover:bg-text/[0.06]'}`}
        >
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-text/[0.07] text-text/80"><Ico n={it.icon} /></span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{d.items[it.id].label}</span>
            <span className="block truncate text-xs text-text/65">{fill(d.items[it.id].hint, { n: DROPCAP_MIN })}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}

function ColorPanel({ editor, c }: { editor: TipEditor; c: Copy }) {
  const chain = () => editor.chain().focus() as any
  const names = c.colorNames as Record<string, string>
  const swatch = (kind: 'tokenColor' | 'highlight', tk: string) => {
    const on = editor.isActive(kind, { token: tk })
    const what = kind === 'tokenColor' ? c.textColor : c.highlight
    return (
      <Tooltip key={tk} content={`${what} · ${names[tk] ?? tk}`} side="bottom">
        <button
          type="button" aria-pressed={on} aria-label={`${what} ${names[tk] ?? tk}`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => (on ? chain().unsetMark(kind).run() : chain().setMark(kind, { token: tk }).run())}
          className={`grid h-8 w-8 touch-manipulation place-items-center rounded-full transition active:scale-90 ${on ? 'ring-2 ring-text/50' : 'hover:ring-2 hover:ring-text/20'}`}
        >
          <span className={`grid h-5 w-5 place-items-center dot-${tk} ${kind === 'highlight' ? 'rounded-md' : 'rounded-full'}`}>
            {on && <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.8" fill="none" stroke="rgb(32 39 52)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>}
          </span>
        </button>
      </Tooltip>
    )
  }
  const row = (kind: 'tokenColor' | 'highlight', label: string) => (
    <div className="flex items-center gap-1">
      <span className="w-[4.5rem] shrink-0 text-xs text-text/70">{label}</span>
      {COLOR_TOKENS.map((tk: string) => swatch(kind, tk))}
      <Tooltip content={`${c.clear} ${label}`} side="bottom">
        <button type="button" aria-label={`${c.clear} ${label}`} onMouseDown={(e) => e.preventDefault()}
          onClick={() => chain().unsetMark(kind).run()}
          className="ml-1 grid h-8 w-8 place-items-center rounded-full text-text/60 hover:bg-text/10"><Ico n="x" size={14} /></button>
      </Tooltip>
    </div>
  )
  return <div className="space-y-1">{row('tokenColor', c.textColor)}{row('highlight', c.highlight)}</div>
}

/* ============================================================
   7) Editor
   ============================================================ */
type SlashState = { query: string; from: number; to: number; x: number; top: number; bottom: number }
type BubbleState = { x: number; top: number; bottom: number }
type Num = { top: number; h: number; n: number; cur: boolean }
type BlockBarState = { kind: 'chat' | 'sceneBreak'; left: number; right: number; top: number; bottom: number }

const readSlash = (ed: TipEditor): SlashState | null => {
  const { selection } = ed.state
  if (!selection.empty) return null
  const { $from } = selection
  if ($from.parent.type.name !== 'paragraph') return null
  const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc')
  const m = /^\/([^\s/]{0,24})$/.exec(before)
  if (!m) return null
  const co = ed.view.coordsAtPos($from.pos)
  return { query: m[1], from: $from.pos - before.length, to: $from.pos, x: co.left, top: co.top, bottom: co.bottom }
}

/** นับตัวอักษร/คำ/บรรทัดให้ตรงกับที่ผู้อ่านเห็น: ไม่นับเส้นคั่น รูป ตัวขึ้นบรรทัดใหม่; คำบรรยายภาพนับ */
function analyze(doc: PMNode, loc: string) {
  let chars = 0, noSpace = 0, lines = 0
  const parts: string[] = []
  doc.forEach((node) => {
    if (!node.isTextblock) return
    const text = node.textBetween(0, node.content.size, '\n', '\n')
    const cp = Array.from(text.replace(/\n/g, ''))
    chars += cp.length
    noSpace += cp.filter((ch) => !/\s/.test(ch)).length
    parts.push(text.replace(/\n/g, ' '))
    if (NUMBERED.has(node.type.name) && node.content.size > 0) lines++
  })
  const joined = parts.join(' ')
  let words = 0
  try {
    const seg = new Intl.Segmenter(loc === 'th' ? 'th' : 'en', { granularity: 'word' })
    for (const s of seg.segment(joined)) if (s.isWordLike) words++
  } catch { words = joined.trim() ? joined.trim().split(/\s+/).length : 0 }
  return { chars, noSpace, words, lines }
}

export function Editor({ onChange, initial, locale = 'th', zen: zenProp, onZenChange, onUploadImage }: {
  onChange?: (json: unknown) => void
  initial?: unknown
  locale?: Locale
  /** ไม่ส่ง = Editor จัดการโหมดโฟกัสเอง (ส่งมาเมื่ออยากควบคุมจากข้างนอก) */
  zen?: boolean
  onZenChange?: (v: boolean) => void
  /** ถ้าส่งมา รูปจะถูกอัปโหลดแล้วใช้ URL ที่คืนกลับ ถ้าไม่ส่ง จะฝังเป็น data URL (จำกัด 1.5 MB) */
  onUploadImage?: (file: File) => Promise<string>
}) {
  const loc: Locale = locale === 'en' ? 'en' : 'th'
  const c = useMemo(() => getT(loc).editorA, [loc])
  const fmtN = (n: number) => n.toLocaleString(loc === 'th' ? 'th-TH' : 'en-US')
  const [, force] = useState(0)
  const [slash, setSlash] = useState<SlashState | null>(null)
  const [bubble, setBubble] = useState<BubbleState | null>(null)
  const [blockBar, setBlockBar] = useState<BlockBarState | null>(null)
  const [showColors, setShowColors] = useState(false)
  const [active, setActive] = useState(0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [zenInner, setZenInner] = useState(false)
  const zen = zenProp ?? zenInner
  const [showLn, setShowLn] = useState(true)
  const [nums, setNums] = useState<Num[]>([])
  const [hintOff, setHintOff] = useState<Set<string>>(new Set())

  const syncRef = useRef<() => void>(() => { })
  const slashRef = useRef<(SlashState & { items: Item[] }) | null>(null)
  const activeRef = useRef(0)
  const mouseDown = useRef(false)
  const dismissed = useRef<number | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const lnRef = useRef<HTMLDivElement>(null)
  const insertRef = useRef<(f: File) => void>(() => { })
  const zenSet = useRef<(v: boolean) => void>(() => { })
  const copyRef = useRef(c)
  copyRef.current = c

  const editor = useEditor({
    immediatelyRender: false,
    content: (initial as any) ?? undefined,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] }, codeBlock: false, code: false, blockquote: false,
        bulletList: false, orderedList: false, listItem: false, horizontalRule: false,
      }),
      Dialogue, PullQuote, Letter, Verse, Chat, SceneBreak, Figure, TokenColor, Highlight, StoryAttrs,
      StoryDecor.configure({
        placeholder: (type, docEmpty) => {
          const k = copyRef.current
          if (docEmpty) return k.phDoc
          return type === 'paragraph' ? k.phLine : type === 'heading' ? k.phHeading : type === 'figure' ? k.phCaption : type === 'chat' ? k.phChat : null
        },
      }),
    ],
    editorProps: {
      attributes: { class: 'story', role: 'textbox', 'aria-multiline': 'true', 'aria-label': c.label },
      handlePaste: (_v, e) => {
        const f = e.clipboardData?.files?.[0]
        if (f && f.type.startsWith('image/')) { insertRef.current(f); return true }
        return false
      },
      handleDrop: (_v, e) => {
        const f = (e as DragEvent).dataTransfer?.files?.[0]
        if (f && f.type.startsWith('image/')) { e.preventDefault(); insertRef.current(f); return true }
        return false
      },
    },
    onUpdate: ({ editor }) => { onChange?.(editor.getJSON()); force((n) => n + 1); syncRef.current() },
    onSelectionUpdate: () => { force((n) => n + 1); syncRef.current() },
  })

  zenSet.current = (v) => { setZenInner(v); onZenChange?.(v); if (v) editor?.commands.focus() }

  /* ----- รูปภาพ ----- */
  const insertImage = useCallback(async (file: File) => {
    if (!editor || !file.type.startsWith('image/')) return
    setBusy(true); setErr('')
    try {
      let src: string
      if (onUploadImage) src = await onUploadImage(file)
      else {
        if (file.size > 1.5 * 1024 * 1024) throw new Error(copyRef.current.imgBig)
        src = await new Promise<string>((res, rej) => {
          const r = new FileReader()
          r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error(copyRef.current.imgFail)); r.readAsDataURL(file)
        })
      }
      replaceBlock(editor, [{ type: 'figure', attrs: { src } }, { type: 'paragraph' }], 1)
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : copyRef.current.imgFail)
    } finally { setBusy(false) }
  }, [editor, onUploadImage])
  insertRef.current = (f) => { void insertImage(f) }

  /* ----- sync เมนู slash + bubble ----- */
  const slashItems = useMemo(() => {
    if (!slash) return []
    const q = slash.query.toLowerCase()
    return ITEMS.filter((it) => !q || searchText(it.id).includes(q))
  }, [slash?.query]) // eslint-disable-line react-hooks/exhaustive-deps
  slashRef.current = slash ? { ...slash, items: slashItems } : null
  activeRef.current = active
  useEffect(() => { setActive(0) }, [slash?.query])

  syncRef.current = () => {
    if (!editor || !editor.view) return
    let s = readSlash(editor)
    if (s && dismissed.current === s.from) s = null
    if (!s) dismissed.current = null
    setSlash(s)

    {
      const sl = editor.state.selection
      const isScene = editor.isActive('sceneBreak')
      const kind = isScene ? 'sceneBreak' : sl.$from.depth >= 1 ? sl.$from.node(1).type.name : ''
      let next: BlockBarState | null = null
      if ((kind === 'chat' || kind === 'sceneBreak') && editor.view.hasFocus()) {
        const el = editor.view.nodeDOM(isScene ? sl.from : sl.$from.before(1)) as HTMLElement | null
        if (el && typeof el.getBoundingClientRect === 'function') {
          const r = el.getBoundingClientRect()
          next = { kind, left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom) }
        }
      }
      setBlockBar((p) => (JSON.stringify(p) === JSON.stringify(next) ? p : next))
    }

    const { selection } = editor.state
    if (mouseDown.current || selection.empty || !(selection instanceof TextSelection) || !editor.view.hasFocus()) { setBubble(null); setShowColors(false); return }
    const rs = window.getSelection()
    let r: { left: number; width: number; top: number; bottom: number } | null = null
    if (rs && rs.rangeCount) {
      const b = rs.getRangeAt(0).getBoundingClientRect()
      if (b.width > 0 || b.height > 0) r = b
    }
    if (!r) {
      const a = editor.view.coordsAtPos(selection.from), b = editor.view.coordsAtPos(selection.to)
      r = { left: Math.min(a.left, b.left), width: Math.abs(b.right - a.left), top: a.top, bottom: a.bottom }
    }
    setBubble({ x: r.left + r.width / 2, top: r.top, bottom: r.bottom })
  }

  const choose = (it: Item) => {
    const s = slashRef.current
    if (!editor || !s) return
    editor.chain().focus().deleteRange({ from: s.from, to: s.to }).run()
    it.run({ editor, pickImage: () => fileRef.current?.click() })
    setSlash(null)
  }

  useEffect(() => {
    if (!editor) return
    const dom = editor.view.dom
    const down = () => { mouseDown.current = true }
    const up = () => { if (mouseDown.current) { mouseDown.current = false; syncRef.current() } }
    const resync = () => syncRef.current()
    const key = (e: KeyboardEvent) => {
      const s = slashRef.current
      if (!s || e.isComposing) return
      const n = s.items.length
      if (e.key === 'Escape') { e.preventDefault(); dismissed.current = s.from; setSlash(null); return }
      if (!n) return
      if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % n) }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a - 1 + n) % n) }
      else if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault(); e.stopPropagation()
        choose(s.items[Math.min(activeRef.current, n - 1)])
      }
    }
    dom.addEventListener('mousedown', down)
    dom.addEventListener('keydown', key, true)
    dom.addEventListener('blur', resync)
    window.addEventListener('mouseup', up)
    window.addEventListener('scroll', resync, true)
    window.addEventListener('resize', resync)
    return () => {
      dom.removeEventListener('mousedown', down); dom.removeEventListener('keydown', key, true); dom.removeEventListener('blur', resync)
      window.removeEventListener('mouseup', up); window.removeEventListener('scroll', resync, true); window.removeEventListener('resize', resync)
    }
  }, [editor]) // eslint-disable-line react-hooks/exhaustive-deps

  /* ----- โหมดโฟกัส: ตั้ง data-zen ที่ body (CSS ซ่อนแถบข้าง/แถบล่างเอง), Esc ออก, typewriter scroll ----- */
  useEffect(() => {
    document.body.dataset.zen = zen ? '1' : ''
    return () => { delete document.body.dataset.zen }
  }, [zen])
  useEffect(() => {
    if (!zen) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !slashRef.current) zenSet.current(false) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [zen])
  useEffect(() => {
    if (!editor || !zen) return
    const run = () => {
      if (!editor.view.hasFocus()) return
      const co = editor.view.coordsAtPos(editor.state.selection.head)
      const d = co.top - window.innerHeight * 0.42
      if (Math.abs(d) > 28) window.scrollBy({ top: d, behavior: 'auto' })
    }
    editor.on('selectionUpdate', run); editor.on('update', run)
    return () => { editor.off('selectionUpdate', run); editor.off('update', run) }
  }, [editor, zen])

  /* ----- เลขบรรทัดด้านซ้าย: วัดตำแหน่ง "บรรทัดแรกของแต่ละบล็อก" จาก DOM จริง ----- */
  useEffect(() => { try { if (localStorage.getItem('logify:editor-ln') === '0') setShowLn(false) } catch { /* ignore */ } }, [])
  const toggleLn = () => setShowLn((v) => { try { localStorage.setItem('logify:editor-ln', v ? '0' : '1') } catch { /* ignore */ } return !v })

  const measure = useCallback(() => {
    if (!editor || !showLn || !lnRef.current) return
    try {
      const base = lnRef.current.getBoundingClientRect().top
      const { $from } = editor.state.selection
      const cur = $from.depth >= 1 ? $from.index(0) : -1
      const out: Num[] = []
      let n = 0
      editor.state.doc.forEach((node, offset, idx) => {
        if (!NUMBERED.has(node.type.name) || node.content.size === 0) return
        n++
        const el = editor.view.nodeDOM(offset) as HTMLElement | null
        if (!el || typeof el.getBoundingClientRect !== 'function') return
        const box = el.getBoundingClientRect()
        let top = box.top, h = parseFloat(getComputedStyle(el).lineHeight) || 28
        if (!el.classList.contains('dc-on')) {
          const tn = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode()
          if (tn) {
            const rg = document.createRange(); rg.selectNodeContents(tn)
            const rr = rg.getClientRects()[0]
            if (rr && rr.height > 0) { top = rr.top; h = rr.height }
          }
        }
        out.push({ top: Math.round(top - base), h: Math.round(h), n, cur: idx === cur })
      })
      setNums((p) => (JSON.stringify(p) === JSON.stringify(out) ? p : out))
    } catch { /* view ยังไม่พร้อม */ }
  }, [editor, showLn])
  useEffect(() => { measure() }) // ทุก render: เทียบค่าเดิมก่อน set จึงไม่วนลูป
  useEffect(() => {
    if (!editor || !showLn) return
    const ro = new ResizeObserver(() => measure())
    ro.observe(editor.view.dom)
    window.addEventListener('resize', measure)
    return () => { ro.disconnect(); window.removeEventListener('resize', measure) }
  }, [editor, showLn, measure])

  /* ----- สถิติ (คำนวณใหม่เฉพาะตอนเนื้อหาเปลี่ยน) ----- */
  const docNow = editor?.state.doc
  const stats = useMemo(() => (docNow ? analyze(docNow, loc) : null), [docNow, loc])

  // ภาษาเปลี่ยนหลังสร้าง editor แล้ว: อัปเดต aria-label และให้ placeholder คำนวณใหม่
  useEffect(() => {
    if (!editor || !editor.view) return
    const prev = (editor.options.editorProps?.attributes ?? {}) as Record<string, string>
    editor.setOptions({ editorProps: { ...editor.options.editorProps, attributes: { ...prev, 'aria-label': c.label } } })
    editor.view.dispatch(editor.state.tr)
  }, [editor, loc]) // eslint-disable-line react-hooks/exhaustive-deps

  const colorPop = usePop()
  const insertPop = usePop()

  if (!editor) return null
  const chain = () => editor.chain().focus() as any
  const sel = editor.state.selection
  const topName = editor.isActive('sceneBreak') ? 'sceneBreak' : sel.$from.depth >= 1 ? sel.$from.node(1).type.name : ''
  const align: string | null | undefined = ['paragraph', 'heading'].includes(sel.$from.parent.type.name) ? (sel.$from.parent.attrs.textAlign ?? null) : undefined
  const canAlign = align !== undefined
  const toggleBlock = (name: string, attrs?: Record<string, unknown>) =>
    (editor.isActive(name, attrs) ? chain().setNode('paragraph').run() : chain().setNode(name, attrs).run())
  const pickImage = () => fileRef.current?.click()

  let curLine = 0, curChars = 0
  if (sel.$from.depth >= 1) {
    const idx = sel.$from.index(0)
    let n = 0
    editor.state.doc.forEach((node, _o, i) => {
      if (NUMBERED.has(node.type.name) && node.content.size > 0) { n++; if (i === idx) { curLine = n; curChars = Array.from(node.textContent).length } }
    })
  }

  const dropShort = sel.$from.parent.type.name === 'paragraph' && !!sel.$from.parent.attrs.dropcap && sel.$from.parent.textContent.length < DROPCAP_MIN
  const HINTS: Record<string, string> = {
    dialogue: c.hDialogue, chat: c.hChat, verse: c.hVerse, letter: c.hLetter, pullQuote: c.hPull, figure: c.hFigure, sceneBreak: c.hScene,
  }
  const curLen = sel.$from.parent.textContent.length
  const hint = HINTS[topName] ?? (dropShort ? fill(c.hDropcap, { n: DROPCAP_MIN, len: curLen }) : undefined)
  const hintKey = HINTS[topName] ? topName : 'dropcap'
  const HINT_ICON: Record<string, string> = { dialogue: 'quote', chat: 'chat', verse: 'verse', letter: 'letter', pullQuote: 'pull', figure: 'image', sceneBreak: 'scene', dropcap: 'cap' }
  const hintParts = hint ? hint.split(' · ') : []
  const hintTitle = hintParts.length > 1 ? hintParts[0] : ''
  const hintBody = hintParts.length > 1 ? hintParts.slice(1).join(' · ') : hint ?? ''
  const withKbd = (t: string) => t.split(/(Enter|Backspace|Esc|Tab)/).map((p, i) => (/^(Enter|Backspace|Esc|Tab)$/.test(p) ? <kbd key={i}>{p}</kbd> : p))
  const chipCls = (on: boolean) => `btn btn-sm touch-manipulation ${on ? 'btn-primary' : 'btn-ghost'}`

  return (
    <div className={`editor-shell ${zen ? 'is-zen' : ''}`}>
      {/* ===== แท่นเครื่องมือ (dock): แบ่งเป็นกลุ่ม มีเส้นเรืองสีอารมณ์ใต้แท่น ===== */}
      <div className="editor-dock sticky top-[4.5rem] z-20 mb-3">
        <div role="toolbar" aria-label={c.toolbar} className="dock">
          <div className="dock-group" role="group">
            <Tb label={c.para} on={editor.isActive('paragraph')} onClick={() => chain().setNode('paragraph').run()}><Ico n="para" /></Tb>
            <Tb label={c.h2} on={editor.isActive('heading', { level: 2 })} onClick={() => toggleBlock('heading', { level: 2 })}>H2</Tb>
            <Tb label={c.h3} on={editor.isActive('heading', { level: 3 })} onClick={() => toggleBlock('heading', { level: 3 })}>H3</Tb>
          </div>
          <div className="dock-group" role="group">
            <Tb label={c.bold} tip={`${c.bold} · Ctrl/⌘ B`} on={editor.isActive('bold')} onClick={() => chain().toggleBold().run()}><b>B</b></Tb>
            <Tb label={c.italic} tip={`${c.italic} · Ctrl/⌘ I`} on={editor.isActive('italic')} onClick={() => chain().toggleItalic().run()}><i className="font-serif">I</i></Tb>
            <Tb label={c.strike} tip={`${c.strike} · Ctrl/⌘ Shift S`} on={editor.isActive('strike')} onClick={() => chain().toggleStrike().run()}><s>S</s></Tb>
            <div ref={colorPop.ref} className="relative">
              <Tb label={c.colors} on={colorPop.open || editor.isActive('tokenColor') || editor.isActive('highlight')} onClick={() => colorPop.setOpen((o) => !o)}>
                <Ico n="marker" />
              </Tb>
              {colorPop.open && (
                <div className="pop-in absolute left-0 top-full z-40 mt-3 w-max rounded-2xl bg-surface p-3 shadow-xl ring-1 ring-text/15">
                  <ColorPanel editor={editor} c={c} />
                </div>
              )}
            </div>
          </div>
          <div className="dock-group" role="group">
            <Tb label={c.left} on={canAlign && !align} disabled={!canAlign} onClick={() => setBlockAttrs(editor, ['paragraph', 'heading'], { textAlign: null })}><Ico n="alignL" /></Tb>
            <Tb label={c.center} on={align === 'center'} disabled={!canAlign} onClick={() => setBlockAttrs(editor, ['paragraph', 'heading'], { textAlign: 'center' })}><Ico n="alignC" /></Tb>
            <Tb label={c.right} on={align === 'right'} disabled={!canAlign} onClick={() => setBlockAttrs(editor, ['paragraph', 'heading'], { textAlign: 'right' })}><Ico n="alignR" /></Tb>
          </div>
          <div className="dock-group" role="group">
            <Tb label={c.dialogue} on={editor.isActive('dialogue')} onClick={() => toggleBlock('dialogue')}>“ ”</Tb>
          </div>

          <div ref={insertPop.ref} className="relative">
            <Tooltip content={c.insertTip} side="bottom">
              <button
                type="button" aria-haspopup="listbox" aria-expanded={insertPop.open}
                onMouseDown={(e) => e.preventDefault()} onClick={() => insertPop.setOpen((o) => !o)}
                className="dock-cta"
              ><span className="dock-cta-plus" aria-hidden="true"><Ico n="plus" size={14} /></span>{c.insert}</button>
            </Tooltip>
            {insertPop.open && (
              <div className="pop-in absolute left-0 top-full z-40 mt-3 w-[min(21rem,86vw)] overflow-hidden rounded-2xl bg-surface shadow-xl ring-1 ring-text/15">
                <MenuList id="insert-list" items={ITEMS} active={-1} d={c}
                  onPick={(it) => { insertPop.setOpen(false); it.run({ editor, pickImage }) }} />
              </div>
            )}
          </div>

          <span className="flex-1" />
          <div className="dock-group" role="group">
            <span className="hidden lg:inline-flex"><Tb label={c.lineNumbers} tip={c.lineNumbersTip} on={showLn} onClick={toggleLn}><Ico n="hash" /></Tb></span>
            <Tb label={zen ? c.zenExit : c.zen} tip={zen ? c.zenExit : c.zenTip} on={zen} onClick={() => zenSet.current(!zen)}><Ico n="focus" /></Tb>
          </div>
        </div>
      </div>

      {/* ===== คำแนะนำตามบล็อกที่กำลังเขียน (ปิดได้ จำไว้ตลอดที่เปิดหน้านี้) ===== */}
      {hint && !hintOff.has(hintKey) && (
        <div role="status" className="hint-bar mb-3">
          <span className="hint-ico" aria-hidden="true"><Ico n={HINT_ICON[hintKey]} size={16} /></span>
          <div className="min-w-0 flex-1 text-pretty leading-snug">
            {hintTitle && <b className="mr-1.5 font-semibold">{hintTitle}</b>}
            <span className="text-text/75">{withKbd(hintBody)}</span>
          </div>
          <Tooltip content={c.hintClose} side="bottom">
            <button type="button" aria-label={c.hintClose} onMouseDown={(e) => e.preventDefault()}
              onClick={() => setHintOff((p) => new Set(p).add(hintKey))}
              className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-text/55 transition-colors hover:bg-text/10 hover:text-text"><Ico n="x" size={13} /></button>
          </Tooltip>
        </div>
      )}

      {/* ===== หน้ากระดาษ ===== */}
      <div className="paper">
        <div className="paper-col">
          <div ref={lnRef} className="relative">
            <EditorContent editor={editor} />
            {showLn && (
              <div aria-hidden="true" className="ln-layer hidden lg:block">
                {nums.map((x) => (
                  <span key={x.n} className={`ln ${x.cur ? 'ln-cur' : ''}`} style={{ top: x.top, height: x.h, lineHeight: `${x.h}px` }}>{x.n}</span>
                ))}
              </div>
            )}
          </div>
          {stats && (
            <div className="paper-stats">
              <span className="tabular-nums">{curLine > 0 ? `${c.stats.block} ${fmtN(curLine)} · ${fmtN(curChars)} ${c.stats.chars}` : ''}</span>
              <Tooltip content={`${fmtN(stats.noSpace)} ${c.stats.chars} (${c.stats.noSpace}) · ${c.stats.tip}`} side="top">
                <span tabIndex={0} className="cursor-help rounded tabular-nums">
                  {fmtN(stats.chars)} {c.stats.chars} · {fmtN(stats.words)} {c.stats.words} · {fmtN(stats.lines)} {c.stats.lines}
                </span>
              </Tooltip>
            </div>
          )}
        </div>
      </div>

      <input ref={fileRef} type="file" accept="image/*" hidden
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void insertImage(f) }} />
      {(busy || err) && (
        <p role={err ? 'alert' : 'status'} className={`mt-3 rounded-xl px-4 py-2.5 text-sm ${err ? 'bg-[rgb(var(--danger)/.08)] text-[rgb(var(--danger-text))]' : 'bg-text/[0.06] text-text/80'}`}>
          {err || c.uploading}
        </p>
      )}

      {/* ===== เมนู / (slash) ===== */}
      {slash && createPortal(
        <div
          className="pop-in fixed z-50 w-[min(21rem,92vw)] overflow-hidden rounded-2xl bg-surface shadow-[0_26px_60px_-20px_rgb(var(--text)/.6)] ring-1 ring-text/15"
          style={{
            left: Math.max(8, Math.min(slash.x, (typeof window !== 'undefined' ? window.innerWidth : 1200) - 340)),
            ...(typeof window !== 'undefined' && window.innerHeight - slash.bottom < 360 && slash.top > 360
              ? { top: slash.top - 8, transform: 'translateY(-100%)' } : { top: slash.bottom + 8 }),
          }}
        >
          {slashItems.length
            ? <MenuList id="slash-list" items={slashItems} active={active} d={c} onHover={setActive} onPick={choose} />
            : <p className="px-4 py-3 text-sm text-text/70">{c.noMatch}</p>}
        </div>, document.body)}

      {/* ===== เมนูลอยเมื่อเลือกข้อความ (bubble) ===== */}
      {bubble && !slash && createPortal(
        <div
          role="toolbar" aria-label={c.toolbar}
          className="pop-in fixed z-50 rounded-2xl bg-surface/90 p-1 shadow-[0_18px_44px_-16px_rgb(var(--text)/.65)] ring-1 ring-text/15 backdrop-blur-md"
          style={{
            left: Math.max(130, Math.min(bubble.x, (typeof window !== 'undefined' ? window.innerWidth : 1200) - 130)),
            ...(bubble.top < 84 ? { top: bubble.bottom + 10, transform: 'translateX(-50%)' } : { top: bubble.top - 10, transform: 'translate(-50%, -100%)' }),
          }}
        >
          <div className="flex items-center gap-0.5">
            <Tb side="top" label={c.bold} tip={`${c.bold} · Ctrl/⌘ B`} on={editor.isActive('bold')} onClick={() => chain().toggleBold().run()}><b>B</b></Tb>
            <Tb side="top" label={c.italic} tip={`${c.italic} · Ctrl/⌘ I`} on={editor.isActive('italic')} onClick={() => chain().toggleItalic().run()}><i className="font-serif">I</i></Tb>
            <Tb side="top" label={c.strike} tip={`${c.strike} · Ctrl/⌘ Shift S`} on={editor.isActive('strike')} onClick={() => chain().toggleStrike().run()}><s>S</s></Tb>
            <Tb side="top" label={c.colors} on={showColors || editor.isActive('tokenColor') || editor.isActive('highlight')} onClick={() => setShowColors((v) => !v)}><Ico n="marker" /></Tb>
          </div>
          {showColors && <div className="border-t border-text/10 px-2 pb-1.5 pt-2"><ColorPanel editor={editor} c={c} /></div>}
        </div>, document.body)}

      {/* ===== แถบลอยติดฟองแชท / ตัวคั่นฉาก ===== */}
      {blockBar && !bubble && !slash && createPortal(
        <div
          role="toolbar" aria-label={blockBar.kind === 'chat' ? `${c.sideIn} / ${c.sideOut}` : c.variant}
          className="pop-in fixed z-50 flex items-center gap-1.5 rounded-full bg-surface/90 p-1 shadow-[0_14px_36px_-14px_rgb(var(--text)/.6)] ring-1 ring-text/15 backdrop-blur-md"
          style={{
            ...(blockBar.kind === 'sceneBreak'
              ? { left: (blockBar.left + blockBar.right) / 2, transform: 'translateX(-50%)' }
              : editor.isActive('chat', { side: 'out' })
                ? { left: Math.min(blockBar.right, window.innerWidth - 8), transform: 'translateX(-100%)' }
                : { left: Math.max(8, blockBar.left) }),
            ...(blockBar.top < 150 ? { top: blockBar.bottom + 8 } : { top: blockBar.top - 8, translate: '0 -100%' }),
          }}
        >
          {blockBar.kind === 'chat'
            ? (['in', 'out'] as const).map((sd) => (
              <button key={sd} type="button" aria-pressed={editor.isActive('chat', { side: sd })}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => chain().updateAttributes('chat', { side: sd }).run()}
                className={chipCls(editor.isActive('chat', { side: sd }))}>
                {sd === 'in' ? c.sideIn : c.sideOut}
              </button>
            ))
            : (['stars', 'wave', 'line'] as const).map((v) => (
              <button key={v} type="button" aria-pressed={editor.isActive('sceneBreak', { variant: v })}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => chain().updateAttributes('sceneBreak', { variant: v }).run()}
                className={chipCls(editor.isActive('sceneBreak', { variant: v }))}>
                {c[v]}
              </button>
            ))}
          <kbd className="mr-1.5 rounded border border-text/30 px-1.5 text-[11px] text-text/70">Tab</kbd>
        </div>, document.body)}

      {/* ===== ปุ่มออกจากโหมดโฟกัส ===== */}
      {zen && createPortal(
        <button type="button" onClick={() => zenSet.current(false)}
          className="zen-exit fixed right-4 top-4 z-50 inline-flex items-center gap-2 rounded-full bg-surface/80 px-3.5 py-2 text-xs font-medium text-text/80 shadow-lg ring-1 ring-text/15 backdrop-blur transition hover:text-text">
          {c.zenExit}<kbd className="rounded border border-text/30 px-1.5">Esc</kbd>
        </button>, document.body)}
    </div>
  )
}