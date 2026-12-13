import { describe, it, expect } from 'vitest'
import { errorPageDict, errorsAdminDict } from './admin'

type Shape = string | { [k: string]: Shape }
const shape = (v: unknown): Shape =>
  typeof v === 'function' ? `fn:${v.length}`
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)]))
      : 'str'

describe('errors i18n parity', () => {
  it('I18N-ERR-01 th and en have identical keys, nesting and function arity', () => {
    expect(shape(errorsAdminDict.en)).toEqual(shape(errorsAdminDict.th))
    expect(shape(errorPageDict.en)).toEqual(shape(errorPageDict.th))
  })
  it('I18N-ERR-02 every status/kind has a label in both languages', () => {
    for (const l of ['th', 'en'] as const) {
      for (const k of ['new', 'ack', 'resolved', 'ignored']) expect(errorsAdminDict[l].status[k]).toBeTruthy()
      for (const k of ['server', 'client', 'action', 'api']) { expect(errorsAdminDict[l].kinds[k]).toBeTruthy(); expect(errorsAdminDict[l].kindHelp[k]).toBeTruthy() }
    }
  })
})
