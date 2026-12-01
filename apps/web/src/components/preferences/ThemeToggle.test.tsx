// @vitest-environment jsdom
// apps/web/src/components/preferences/ThemeToggle.test.tsx   CT-THEME (P2)
import { createElement, act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ThemeToggle } from './ThemeToggle'

const labels = { theme: 'ธีม', system: 'ตามระบบ', light: 'สว่าง', dark: 'มืด' }
let root: Root
let writes: string[] = []

const mount = async (initial: 'system' | 'light' | 'dark') => {
    root = createRoot(document.body.appendChild(document.createElement('div')))
    await act(async () => root.render(createElement(ThemeToggle, { initial, labels })))
    return document.querySelector('button')!
}
const click = (b: HTMLButtonElement) => act(async () => { b.click() })
const attr = () => document.documentElement.getAttribute('data-theme')

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    writes = []
    vi.spyOn(document, 'cookie', 'set').mockImplementation((v) => { writes.push(v) })
    document.body.innerHTML = ''
    document.documentElement.removeAttribute('data-theme')
})
afterEach(async () => { await act(async () => root.unmount()); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('ThemeToggle', () => {
    it.each(['system', 'light', 'dark'] as const)('CT-THEME-01 shows the label of the initial theme %s', async (t) => {
        expect((await mount(t)).textContent).toBe(labels[t])
    })
    it('CT-THEME-02 is a non-submitting button with an accessible name', async () => {
        const b = await mount('system')
        expect(b.getAttribute('type')).toBe('button')
        expect(b.getAttribute('aria-label')).toBe(labels.theme)
    })
    // F-NEW-48: aria-label replaces the visible text as the accessible name, so the current theme is not announced
    it.fails('CT-THEME-03 accessible name includes the visible current theme (WCAG 2.5.3 Label in Name)', async () => {
        const b = await mount('dark')
        expect(b.getAttribute('aria-label')).toContain(labels.dark)
    })
    it('CT-THEME-04 cycles system -> light -> dark -> system, updating label and data-theme', async () => {
        const b = await mount('system')
        const seen: [string | null, string | null][] = []
        for (let i = 0; i < 3; i++) { await click(b); seen.push([b.textContent, attr()]) }
        expect(seen).toEqual([[labels.light, 'light'], [labels.dark, 'dark'], [labels.system, null]])
    })
    it('CT-THEME-05 writes a one-year, site-wide, SameSite=Lax cookie for every state incl. system', async () => {
        const b = await mount('system')
        for (let i = 0; i < 3; i++) await click(b)
        expect(writes).toEqual(['light', 'dark', 'system'].map((v) => `theme=${v}; path=/; max-age=31536000; samesite=lax`))
    })
})
