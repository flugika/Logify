'use client'
import { useEffect } from 'react'
import { installGlobalHandlers } from '@/lib/errors/client'

/** ติดครั้งเดียวใน layout: ดัก window.onerror และ unhandledrejection (ไม่เรนเดอร์อะไร) */
export function ClientErrorReporter() {
  useEffect(() => installGlobalHandlers(), [])
  return null
}
