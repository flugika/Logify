import { describe, expect, it } from 'vitest'
import { isAllowedPushEndpoint, isValidPushKeys } from './push-endpoint'

describe('isAllowedPushEndpoint', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://web.push.apple.com/QabC',
    'https://wns2-par02p.notify.windows.com/w/?token=abc',
    'https://fcm.googleapis.com:443/fcm/send/abc',
    'HTTPS://FCM.GOOGLEAPIS.COM/fcm/send/abc',
  ])('IT-PUSHEP-01 accepts %s', (url) => {
    expect(isAllowedPushEndpoint(url)).toBe(true)
  })

  it.each([
    'http://fcm.googleapis.com/fcm/send/abc',                 // not https
    'https://169.254.169.254/latest/meta-data',               // cloud metadata
    'https://localhost:3000/x',
    'https://127.0.0.1/x',
    'https://fcm.googleapis.com@evil.example/x',              // userinfo trick
    'https://user:pw@fcm.googleapis.com/x',
    'https://fcm.googleapis.com.evil.example/x',              // look-alike suffix
    'https://evil.example/?u=fcm.googleapis.com',             // allowed host only in the query
    'https://evilnotify.windows.com/x',                       // no dot before notify
    'https://notify.windows.com/x',                           // bare suffix
    'https://fcm.googleapis.com:8443/x',                      // other port
    'https://fcm.googleapis.com./x',                          // trailing dot
    'ftp://fcm.googleapis.com/x',
    'javascript:alert(1)',
    'https://fcm.googleapis.com/ x',                          // whitespace
    `https://fcm.googleapis.com/${'a'.repeat(1000)}`,         // > 1000 chars
    '', 'not a url',
  ])('IT-PUSHEP-02 refuses %s', (url) => {
    expect(isAllowedPushEndpoint(url)).toBe(false)
  })

  it('IT-PUSHEP-03 refuses non-strings', () => {
    for (const v of [null, undefined, 42, {}, []]) expect(isAllowedPushEndpoint(v)).toBe(false)
  })
})

describe('isValidPushKeys', () => {
  it('IT-PUSHEP-04 accepts normal keys, refuses empty / oversized / non-string', () => {
    expect(isValidPushKeys('k'.repeat(87), 'a'.repeat(22))).toBe(true)
    expect(isValidPushKeys('', 'a')).toBe(false)
    expect(isValidPushKeys('k', '')).toBe(false)
    expect(isValidPushKeys('k'.repeat(129), 'a')).toBe(false)
    expect(isValidPushKeys('k', 'a'.repeat(65))).toBe(false)
    expect(isValidPushKeys(null, 'a')).toBe(false)
  })
})
