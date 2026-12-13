import { describe, it, expect } from 'vitest'
import { formatReport } from './report'
import type { ErrorItem } from '../types'

const item: ErrorItem = {
  id: 'g1', kind: 'server', name: 'TypeError', message: 'x is\nnot a function', top_frame: null, status: 'ack', count: 12,
  first_seen: '2026-12-01T00:00:00Z', last_seen: '2026-12-07T00:00:00Z', reopened_at: null,
  last_url: '/th/me', last_release: 'abc1234', last_locale: 'th', spark: [],
}

describe('formatReport', () => {
  it('ERR-RPT-01 markdown: one-line title, facts, fenced stack; no user data fields', () => {
    const t = formatReport(item, 'TypeError\n  at f (/a.js:1:1)')
    expect(t.split('\n')[0]).toBe('### TypeError: x is not a function')
    expect(t).toContain('- Source: server · Status: ack · Events: 12')
    expect(t).toContain('- Release: abc1234 · Page: /th/me')
    expect(t).toContain('- Group: g1')
    expect(t).toMatch(/```\nTypeError\n {2}at f \(\/a\.js:1:1\)\n```$/)
    expect(t).not.toContain('Reopened')
  })
  it('ERR-RPT-02 no stack -> no fence; reopened and missing fields are shown; long stacks are cut', () => {
    const t = formatReport({ ...item, name: null, reopened_at: '2026-12-06T00:00:00Z', last_url: null, last_release: null }, null)
    expect(t).not.toContain('```'); expect(t).toContain('### x is not a function')
    expect(t).toContain('Release: – · Page: –'); expect(t).toContain('Reopened after fix: 2026-12-06T00:00:00Z')
    expect(formatReport(item, 'a'.repeat(5000))).toContain('\n…\n```')
  })
})
