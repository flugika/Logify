import { describe, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.hoisted(() => { process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321' })
import { StoryRenderer } from './StoryRenderer'

const src = 'http://127.0.0.1:54321/storage/v1/object/public/article-covers/u/inline/a.png'
const html = (type: string) => renderToStaticMarkup(
    <StoryRenderer doc={{ type: 'doc', content: [{ type, attrs: { src }, content: [{ type: 'text', text: 'x' }] }] }} />)

describe('StoryRenderer: attrs.src', () => {
    it('figure renders an img', () => { expect(html('figure')).toContain('<img') })

    it.each(['paragraph', 'heading', 'dialogue', 'pullQuote', 'letter', 'verse', 'chat', 'sceneBreak', 'image', 'unknown'])(
        '%s never renders attrs.src', (type) => { expect(html(type)).not.toContain(src) })
})