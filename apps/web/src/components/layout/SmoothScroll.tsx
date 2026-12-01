'use client';
import { useEffect } from 'react';
import Lenis from 'lenis';

export default function SmoothScroll() {
    useEffect(() => {
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
        const mouse = window.matchMedia('(hover: hover) and (pointer: fine)');
        if (reduce.matches || !mouse.matches) return; // มือถือ/ลดแอนิเมชัน = native

        const lenis = new Lenis({
            lerp: 0.11,            // 0.08 = ลื่นขึ้น/หน่วงขึ้น, 0.15 = กระชับขึ้น
            wheelMultiplier: 0.95,
            smoothWheel: true,
            anchors: { offset: -88 }, // ชดเชย sticky nav เวลากดลิงก์ #anchor
        });

        let raf = 0;
        const loop = (t: number) => { lenis.raf(t); raf = requestAnimationFrame(loop); };
        raf = requestAnimationFrame(loop);

        // โหมดโฟกัส (Zen) หรือ modal เปิดอยู่ ถ้าต้องล็อกหน้า: lenis.stop() / lenis.start()
        return () => { cancelAnimationFrame(raf); lenis.destroy(); };
    }, []);
    return null;
}