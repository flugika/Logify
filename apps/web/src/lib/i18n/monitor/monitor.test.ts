import { describe, it, expect } from 'vitest'
import { monitorDict } from './monitor'

type Shape = string | { [k: string]: Shape }
const shape = (v: unknown): Shape =>
  typeof v === 'function' ? `fn:${v.length}`
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : 'str'

describe('monitor i18n parity', () => {
  it('I18N-MON-01 th and en have identical keys, nesting and function arity', () => {
    expect(shape(monitorDict.en)).toEqual(shape(monitorDict.th))
  })
  it('I18N-MON-02 every API window and health level has a label', () => {
    for (const l of ['th', 'en'] as const) {
      for (const w of ['15', '60', '360', '1440', '10080']) expect(monitorDict[l].api.windows[w]).toBeTruthy()
      for (const h of ['ok', 'degraded', 'down', 'idle']) expect(monitorDict[l].health[h]).toBeTruthy()
    }
  })
})
