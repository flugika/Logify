// apps/web/src/features/auth/lib/focus-invalid.test.ts   P1 (a11y)
// node env + fake form: no jsdom dependency. A real-DOM version (first invalid field in DOM order,
// aria-invalid="false" ignored) belongs in the component tests for LoginForm/SignupForm (WP-24).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { focusFirstInvalid } from './focus-invalid'

let frames: FrameRequestCallback[] = []
const flush = () => { const f = frames; frames = []; f.forEach((cb) => cb(0)) }

beforeEach(() => {
    frames = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.push(cb); return frames.length })
})
afterEach(() => vi.unstubAllGlobals())

const formWith = (el: { focus: () => void } | null) =>
    ({ querySelector: vi.fn(() => el) }) as unknown as HTMLFormElement & { querySelector: ReturnType<typeof vi.fn> }

describe('focusFirstInvalid', () => {
    it('UT-FOCUS-01 waits one animation frame (React must paint aria-invalid first)', () => {
        const el = { focus: vi.fn() }
        const form = formWith(el)
        focusFirstInvalid(form)
        expect(frames).toHaveLength(1)
        expect(form.querySelector).not.toHaveBeenCalled()
        expect(el.focus).not.toHaveBeenCalled()
        flush()
        expect(el.focus).toHaveBeenCalledTimes(1)
    })

    it('UT-FOCUS-02 looks up only aria-invalid="true" (so "false" is ignored)', () => {
        const form = formWith({ focus: vi.fn() })
        focusFirstInvalid(form)
        flush()
        expect(form.querySelector).toHaveBeenCalledWith('[aria-invalid="true"]')
    })

    it('UT-FOCUS-03 null form: no throw, nothing focused', () => {
        expect(() => { focusFirstInvalid(null); flush() }).not.toThrow()
    })

    it('UT-FOCUS-04 no invalid field: no throw', () => {
        expect(() => { focusFirstInvalid(formWith(null)); flush() }).not.toThrow()
    })
})