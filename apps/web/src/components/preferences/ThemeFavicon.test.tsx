// @vitest-environment jsdom
// apps/web/src/components/preferences/ThemeFavicon.test.tsx   CT-FAVICON (P2)
// Uses react-dom directly: no Testing Library needed.
import { createElement, act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('next/navigation', () => ({ usePathname: () => '/th' }))

import { ThemeFavicon } from './ThemeFavicon'

const LIGHT = '/favicon/icon-light.png'
const DARK = '/favicon/icon-dark.png'

let osDark = false
const listeners = new Set<() => void>()
let root: Root | null = null

const tick = () => act(() => new Promise<void>((r) => setTimeout(r, 0)))
const mount = async () => {
    root = createRoot(document.body.appendChild(document.createElement('div')))
    await act(async () => root!.render(createElement(ThemeFavicon)))
    await tick()
}
const unmount = async () => { await act(async () => root?.unmount()); root = null }
const link = (rel = 'icon', href = '/old.ico') => {
    const l = document.createElement('link')
    l.setAttribute('rel', rel); l.setAttribute('href', href); document.head.appendChild(l); return l
}
const hrefs = () => [...document.querySelectorAll('link[rel~="icon"]')].map((l) => l.getAttribute('href'))
const setOs = async (dark: boolean) => { osDark = dark; await act(async () => listeners.forEach((f) => f())) }

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    osDark = false; listeners.clear()
    vi.stubGlobal('matchMedia', () => ({
        get matches() { return osDark },
        addEventListener: (_: string, f: () => void) => listeners.add(f),
        removeEventListener: (_: string, f: () => void) => listeners.delete(f),
    }))
    document.head.innerHTML = ''; document.body.innerHTML = ''
    document.documentElement.removeAttribute('data-theme')
})
afterEach(async () => { await unmount(); vi.unstubAllGlobals() })

describe('ThemeFavicon', () => {
    it.each([['light', true, LIGHT], ['dark', false, DARK]] as const)(
        'CT-FAVICON-01 data-theme=%s wins over the OS', async (theme, os, want) => {
            osDark = os; document.documentElement.dataset.theme = theme; link(); await mount()
            expect(hrefs()).toEqual([want])
        })
    it.each([[false, LIGHT], [true, DARK]] as const)('CT-FAVICON-02 system mode, OS dark=%s', async (os, want) => {
        osDark = os; link(); await mount()
        expect(hrefs()).toEqual([want])
    })
    it('CT-FAVICON-03 creates a PNG icon link when none exists', async () => {
        await mount()
        expect(hrefs()).toEqual([LIGHT])
        expect(document.querySelector('link[rel="icon"]')!.getAttribute('type')).toBe('image/png')
    })
    it('CT-FAVICON-04 updates every icon link, drops sizes, leaves apple-touch-icon alone', async () => {
        const a = link('icon'); a.setAttribute('sizes', '48x48'); const b = link('shortcut icon'); const apple = link('apple-touch-icon', '/apple.png')
        await mount()
        expect([a.getAttribute('href'), b.getAttribute('href')]).toEqual([LIGHT, LIGHT])
        expect(a.hasAttribute('sizes')).toBe(false)
        expect(a.getAttribute('type')).toBe('image/png')
        expect(apple.getAttribute('href')).toBe('/apple.png')
    })
    it('CT-FAVICON-05 follows a data-theme change, and returns to the OS when removed', async () => {
        link(); await mount()
        document.documentElement.dataset.theme = 'dark'; await tick()
        expect(hrefs()).toEqual([DARK])
        document.documentElement.removeAttribute('data-theme'); await tick()
        expect(hrefs()).toEqual([LIGHT])
    })
    it('CT-FAVICON-06 follows an OS change in system mode only', async () => {
        link(); await mount()
        await setOs(true); expect(hrefs()).toEqual([DARK])
        document.documentElement.dataset.theme = 'light'; await tick()
        await setOs(false); await setOs(true)
        expect(hrefs()).toEqual([LIGHT])
    })
    it('CT-FAVICON-07 re-applies after Next replaces the <head> link', async () => {
        document.documentElement.dataset.theme = 'dark'; const old = link(); await mount()
        old.remove(); link('icon', '/favicon.ico'); await tick()
        expect(hrefs()).toEqual([DARK])
    })
    it('CT-FAVICON-08 re-applies when an href is overwritten', async () => {
        const l = link(); await mount()
        l.setAttribute('href', '/favicon.ico'); await tick()
        expect(l.getAttribute('href')).toBe(LIGHT)
    })
    it('CT-FAVICON-09 unmount stops observing and removes the OS listener', async () => {
        const l = link(); await mount(); await unmount()
        expect(listeners.size).toBe(0)
        document.documentElement.dataset.theme = 'dark'; l.setAttribute('href', '/x.ico'); await tick()
        expect(l.getAttribute('href')).toBe('/x.ico')
    })
})
