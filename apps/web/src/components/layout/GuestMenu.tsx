'use client'
import { useEffect, useId, useRef, useState } from 'react'
import { type Locale } from '@/lib/i18n'
import { ThemeSegment, type Theme } from '../preferences/ThemeSegment'
import { AutoplayToggle } from '../preferences/AutoplayToggle'
import { VolumeControl } from '../preferences/VolumeControl'
import { getT } from '@/lib/i18n/t'
import { LangSegment, MENU_REOPEN_KEY } from './LangSegment'

function Row({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-text/70">{label}</span>
            {children}
        </div>
    )
}

/**
 * เมนูตั้งค่าของผู้เยี่ยมชม (ยังไม่ล็อกอิน): ปุ่มเฟืองปุ่มเดียว รวมภาษา ธีม เล่นเพลงอัตโนมัติ และระดับเสียง
 * พฤติกรรมเหมือน UserMenu: ปิดด้วย Esc/คลิกข้างนอก และเปิดค้างไว้หลังสลับภาษา
 * ต้องเพิ่มคีย์ settings ใน dict หลัก: th 'ตั้งค่า' / en 'Settings'
 */
export function GuestMenu({ locale, theme, autoplay }: { locale: Locale; theme: Theme; autoplay: boolean }) {
    const t = getT(locale)
    const [isOpen, setIsOpen] = useState(false)
    const [skipAnim, setSkipAnim] = useState(false)
    const menuRef = useRef<HTMLDivElement>(null)
    const buttonRef = useRef<HTMLButtonElement>(null)
    const panelId = useId()
    const close = () => setIsOpen(false)

    // สลับภาษาแล้ว layout ถูก remount → เปิดเมนูกลับมาเหมือนเดิม (ไม่เล่น animation)
    useEffect(() => {
        try {
            const ts = Number(sessionStorage.getItem(MENU_REOPEN_KEY))
            sessionStorage.removeItem(MENU_REOPEN_KEY)
            if (ts && Date.now() - ts < 5000) {
                setSkipAnim(true)
                setIsOpen(true)
            }
        } catch { }
    }, [])

    useEffect(() => {
        if (!isOpen) return
        const onDown = (e: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) close()
        }
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                close()
                buttonRef.current?.focus()
            }
        }
        document.addEventListener('mousedown', onDown)
        document.addEventListener('keydown', onKey)
        return () => {
            document.removeEventListener('mousedown', onDown)
            document.removeEventListener('keydown', onKey)
        }
    }, [isOpen])

    return (
        <div className="relative" ref={menuRef}>
            <button
                ref={buttonRef}
                type="button"
                onClick={() => setIsOpen((o) => !o)}
                aria-haspopup="true"
                aria-expanded={isOpen}
                aria-controls={panelId}
                aria-label={t.settings}
                title={t.settings}
                className={`btn btn-icon border-transparent text-text/85 hover:bg-text/10 hover:text-text ${isOpen ? 'bg-text/10' : ''}`}
            >
                <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth="1.8"
                    strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
                </svg>
            </button>

            {isOpen && (
                <div
                    id={panelId}
                    className={`absolute right-0 z-50 mt-2 w-72 space-y-2 rounded-2xl border border-text/10 bg-surface p-4 text-text shadow-xl ${skipAnim ? '' : 'animate-in fade-in zoom-in-95 duration-150'}`}
                >
                    <Row label={t.language}>
                        <LangSegment locale={locale} label={t.language} />
                    </Row>
                    <Row label={t.theme}>
                        <ThemeSegment
                            initial={theme}
                            labels={{ system: t.system, light: t.light, dark: t.dark, theme: t.theme }}
                        />
                    </Row>
                    <Row label={t.articles.autoplayMusic}>
                        <AutoplayToggle initial={autoplay} label={t.articles.autoplayMusic} />
                    </Row>
                    <Row label={t.articles.volume}>
                        <VolumeControl label={t.articles.volume} />
                    </Row>
                </div>
            )}
        </div>
    )
}