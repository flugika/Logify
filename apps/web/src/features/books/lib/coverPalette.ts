'use client'
import { useEffect, useState } from 'react'

/** สองสีเด่นจากปก เป็น triplet "r g b" (ใช้กับ rgb(var(--x) / .2) ได้เลย) */
export type CoverPalette = { a: string; b: string }

const cache = new Map<string, CoverPalette | null>()
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  let h: number
  if (max === r) h = ((g - b) / d) % 6
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  h *= 60
  return [h < 0 ? h + 360 : h, s, l]
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] :
    h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)]
}

/** ปรับให้อยู่ในช่วงที่ใช้เป็นแสง/ขอบได้ทั้งธีมสว่างและมืด */
function toTriplet(h: number, s: number, l: number): string {
  const [r, g, b] = hslToRgb(((h % 360) + 360) % 360, clamp(s, 0.45, 0.85), clamp(l, 0.5, 0.66))
  return `${r} ${g} ${b}`
}

const BINS = 12

function analyse(img: HTMLImageElement): CoverPalette | null {
  const W = 32, H = 48
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  let data: Uint8ClampedArray
  try {
    ctx.drawImage(img, 0, 0, W, H)
    data = ctx.getImageData(0, 0, W, H).data
  } catch {
    return null // canvas โดน taint (CORS) → ใช้พาเลตต์แบรนด์
  }

  const w = new Array<number>(BINS).fill(0)
  const sr = new Array<number>(BINS).fill(0)
  const sg = new Array<number>(BINS).fill(0)
  const sb = new Array<number>(BINS).fill(0)
  let total = 0

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue
    const r = data[i], g = data[i + 1], b = data[i + 2]
    const [h, s, l] = rgbToHsl(r, g, b)
    if (s < 0.22 || l < 0.14 || l > 0.92) continue
    const weight = s * (1 - Math.abs(l - 0.5))
    const bin = Math.floor(h / (360 / BINS)) % BINS
    w[bin] += weight; sr[bin] += r * weight; sg[bin] += g * weight; sb[bin] += b * weight
    total += weight
  }
  if (total < 12) return null // ปกขาวดำ/จางเกินไป

  const order = [...w.keys()].sort((x, y) => w[y] - w[x])
  const first = order[0]
  const dist = (x: number, y: number) => { const d = Math.abs(x - y); return Math.min(d, BINS - d) }
  const second = order.find((i) => i !== first && w[i] > w[first] * 0.18 && dist(i, first) >= 2)

  const mean = (i: number): [number, number, number] =>
    rgbToHsl(sr[i] / w[i], sg[i] / w[i], sb[i] / w[i])

  const [h1, s1, l1] = mean(first)
  const a = toTriplet(h1, s1, l1)
  if (second !== undefined) {
    const [h2, s2, l2] = mean(second)
    return { a, b: toTriplet(h2, s2, l2) }
  }
  return { a, b: toTriplet(h1 + 38, s1, l1) } // ไม่มีสีที่สอง → สีข้างเคียง
}

/**
 * ดึงสีเด่นจากรูปปก ทำงานฝั่ง client
 * - รูป blob: (ไฟล์ที่เพิ่งเลือก) ไม่มีปัญหา CORS
 * - รูปบน Supabase ต้องส่ง Access-Control-Allow-Origin (public bucket ส่งให้ตามค่าเริ่มต้น)
 * - โหลดไม่ได้ = คงพาเลตต์ก่อนหน้าไว้ ไม่กระพริบ; src เป็น null = ล้าง
 */
export function useCoverPalette(src: string | null): CoverPalette | null {
  const [palette, setPalette] = useState<CoverPalette | null>(() => (src ? cache.get(src) ?? null : null))

  useEffect(() => {
    if (!src) { setPalette(null); return }
    if (cache.has(src)) {
      const hit = cache.get(src)
      if (hit) setPalette(hit)
      return
    }
    let dead = false
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.decoding = 'async'
    img.onload = () => {
      const result = analyse(img)
      cache.set(src, result)
      if (!dead && result) setPalette(result)
    }
    img.onerror = () => { cache.set(src, null) }
    img.src = src
    return () => { dead = true; img.onload = null; img.onerror = null }
  }, [src])

  return palette
}
