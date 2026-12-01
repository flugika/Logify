/* eslint-disable @typescript-eslint/no-explicit-any, @next/next/no-img-element */
import type { ReactNode } from 'react'
import { DROPCAP_MIN, dropCapLen } from '@/lib/drop-cap'

/**
 * แปลง TipTap JSON → React โดยไม่พึ่ง DOM (ใช้ได้ทั้ง server / client component)
 * รองรับ node ใหม่ทั้งหมดของ Editor.tsx: heading, dialogue, pullQuote, letter, verse, chat, sceneBreak, figure
 * และ mark: bold, italic, strike, tokenColor, highlight
 * ⚠️ ผมไม่ได้เห็น StoryRenderer เดิม ถ้าเดิมมีอะไรพิเศษ (เช่น reveal ตอนเลื่อน) ให้เอามารวมกัน
 */
type M = { type: string; attrs?: Record<string, any> }
type N = { type: string; attrs?: Record<string, any>; content?: N[]; text?: string; marks?: M[] }

const token = (v: unknown) => (typeof v === 'string' && /^[a-z]{2,12}$/.test(v) ? v : 'accent')
const SB = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
const safeSrc = (s: unknown) =>
  typeof s === 'string' && SB && s.startsWith(`${SB}/storage/v1/object/public/article-covers/`) ? s : null
const align = (a?: Record<string, any>) => (a?.textAlign === 'center' || a?.textAlign === 'right' ? a.textAlign : undefined)
const plain = (n?: N): string => (n ? (n.text ?? (n.content ?? []).map(plain).join('')) : '')

function marks(text: ReactNode, ms: M[] | undefined, key: string): ReactNode {
  let out = text
  for (const m of ms ?? []) {
    if (m.type === 'bold') out = <strong>{out}</strong>
    else if (m.type === 'italic') out = <em>{out}</em>
    else if (m.type === 'strike') out = <s>{out}</s>
    else if (m.type === 'tokenColor') out = <span data-token={token(m.attrs?.token)} className={`c-${token(m.attrs?.token)}`}>{out}</span>
    else if (m.type === 'highlight') out = <mark data-token={token(m.attrs?.token)} className={`hl hl-${token(m.attrs?.token)}`}>{out}</mark>
  }
  return <span key={key} style={{ display: 'contents' }}>{out}</span>
}

function inline(nodes: N[] | undefined, prefix: string, drop = false): ReactNode[] {
  return (nodes ?? []).map((n, i) => {
    const k = `${prefix}.${i}`
    if (n.type === 'hardBreak') return <br key={k} />
    if (n.type === 'text') {
      const t = n.text ?? ''
      if (drop && i === 0 && t) {
        const len = dropCapLen(t)
        return marks(<><span className="dc-first">{t.slice(0, len)}</span>{t.slice(len)}</>, n.marks, k)
      }
      return marks(t, n.marks, k)
    }
    return null
  })
}

function block(n: N, i: number): ReactNode {
  const k = `b${i}`
  const dc = n.type === 'paragraph' && !!n.attrs?.dropcap && plain(n).length >= DROPCAP_MIN
  const kids = inline(n.content, k, dc)
  const empty = !n.content || n.content.length === 0
  switch (n.type) {
    case 'paragraph':
      return <p key={k} data-align={align(n.attrs)} data-dropcap={n.attrs?.dropcap ? '' : undefined} className={dc ? 'dc-on' : undefined}>{empty ? <br /> : kids}</p>
    case 'heading': {
      const H = n.attrs?.level === 3 ? 'h3' : 'h2'
      return <H key={k} data-align={align(n.attrs)}>{kids}</H>
    }
    case 'dialogue': return <div key={k} data-dialogue="" className="dialogue">{kids}</div>
    case 'pullQuote': return <div key={k} data-block="pullQuote" className="pullquote">{kids}</div>
    case 'letter': return <div key={k} data-block="letter" className="letter">{kids}</div>
    case 'verse': return <div key={k} data-block="verse" className="verse">{kids}</div>
    case 'chat': return <div key={k} data-block="chat" data-side={n.attrs?.side === 'out' ? 'out' : 'in'} className="chat">{kids}</div>
    case 'sceneBreak': {
      const v = ['stars', 'wave', 'line'].includes(n.attrs?.variant) ? n.attrs?.variant : 'stars'
      return <div key={k} data-scene={v} className="scene" role="separator" />
    }
    case 'figure': {
      const src = safeSrc(n.attrs?.src)
      if (!src) return null
      const cap = plain(n).trim()
      return (
        <figure key={k} data-figure="" className="figure">
          <img src={src} alt={cap} loading="lazy" decoding="async" />
          {cap && <figcaption>{kids}</figcaption>}
        </figure>
      )
    }
    default: return kids.length ? <p key={k}>{kids}</p> : null
  }
}

export function StoryRenderer({ doc }: { doc: unknown }) {
  const root = doc as N | null
  const list = root && Array.isArray(root.content) ? root.content : []
  return <div className="story story-read mx-auto max-w-[38rem]">{list.map(block)}</div>
}