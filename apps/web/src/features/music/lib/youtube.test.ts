// Place at apps/web/src/features/music/lib/youtube.test.ts
import { describe, it, expect } from 'vitest'
import { parseYouTubeId, embedUrl } from './youtube'

const ID = 'dQw4w9WgXcQ'

describe('parseYouTubeId', () => {
    it.each([
        `https://youtu.be/${ID}`,
        `https://youtu.be/${ID}?si=abc123`,
        `https://www.youtube.com/watch?v=${ID}`,
        `https://www.youtube.com/watch?v=${ID}&t=30s&list=PLabc`,
        `https://youtube.com/watch?feature=share&v=${ID}`,
        `https://m.youtube.com/watch?v=${ID}`,
        `https://music.youtube.com/watch?v=${ID}`,
        `https://www.youtube.com/shorts/${ID}`,
        `https://www.youtube.com/embed/${ID}`,
        `https://www.youtube.com/live/${ID}`,
        `  https://youtu.be/${ID}  `,
    ])('UT-YT-01 extracts the id from %s', (url) => { expect(parseYouTubeId(url)).toBe(ID) })

    it.each([
        '', '   ', 'not a url', ID, 'javascript:alert(1)',
        'https://youtu.be/short',
        `https://www.youtube.com/watch?v=${ID}extra`,
        'https://www.youtube.com/watch',
        'https://www.youtube.com/playlist?list=PLabcdefghijk',
        `https://youtube.com.evil.com/watch?v=${ID}`,
        `https://vimeo.com/${ID}`,
    ])('UT-YT-02 rejects %j', (url) => { expect(parseYouTubeId(url)).toBeNull() })

    it('UT-YT-03 (F-25) rejects look-alike hosts such as evilyoutube.com (endsWith without a dot boundary)', () => {
        expect(parseYouTubeId(`https://evilyoutube.com/watch?v=${ID}`)).toBeNull()
    })
    it('UT-YT-04 (F-26) channel/custom paths whose last segment is 11 word chars are not video ids', () => {
        expect(parseYouTubeId('https://www.youtube.com/c/abcdefghijk')).toBeNull()
    })
    it('UT-YT-05 http:// links are accepted; the embed is always https', () => {
        const id = parseYouTubeId(`http://www.youtube.com/watch?v=${ID}`)
        expect(id).toBe(ID)
        expect(embedUrl(id!, 0, 5000, false)).toMatch(/^https:/)
    })
})

describe('embedUrl', () => {
    const params = (u: string) => new URL(u).searchParams
    it('UT-YT-06 rounds start down and end up to whole seconds', () => {
        const p = params(embedUrl(ID, 1500, 3200, false))
        expect(p.get('start')).toBe('1')
        expect(p.get('end')).toBe('4')
    })
    it('UT-YT-07 autoplay flag and fixed player options', () => {
        expect(params(embedUrl(ID, 0, 5000, true)).get('autoplay')).toBe('1')
        const p = params(embedUrl(ID, 0, 5000, false))
        expect(p.get('autoplay')).toBe('0')
        expect(p.get('rel')).toBe('0')
        expect(p.get('playsinline')).toBe('1')
        expect(embedUrl(ID, 0, 5000, false)).toMatch(new RegExp(`^https://www\\.youtube\\.com/embed/${ID}\\?`))
    })
})