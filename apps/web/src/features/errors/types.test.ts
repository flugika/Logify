import { describe, it, expect } from 'vitest'
import { errorTabOf, isErrorKind, isLive } from './types'

describe('error types', () => {
  it('TYP-ERR-01 tabs: new/ack open, resolved, ignored', () => {
    expect(['new', 'ack', 'resolved', 'ignored'].map((s) => errorTabOf(s as never))).toEqual(['open', 'open', 'resolved', 'ignored'])
  })
  it('TYP-ERR-02 isErrorKind', () => {
    expect(isErrorKind('api')).toBe(true); expect(isErrorKind('x')).toBe(false); expect(isErrorKind(null)).toBe(false)
  })
  it('TYP-ERR-03 isLive = last seen within one hour', () => {
    const now = Date.parse('2026-12-07T12:00:00Z')
    expect(isLive({ last_seen: '2026-12-07T11:30:00Z' }, now)).toBe(true)
    expect(isLive({ last_seen: '2026-12-07T10:59:00Z' }, now)).toBe(false)
  })
})
