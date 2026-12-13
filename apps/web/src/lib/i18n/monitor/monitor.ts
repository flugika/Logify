import type { Locale } from '@/lib/i18n'

export const monitorDict = {
    th: {
        tabsLabel: 'มุมมอง monitor',
        tabs: { logs: 'logs', groups: 'groups', api: 'api' } as Record<string, string>,
        tabHelp: { logs: 'log สด', groups: 'จัดกลุ่มตามต้นเหตุ', api: 'สถิติ API' } as Record<string, string>,
        health: { ok: 'ปกติ', degraded: 'มีปัญหา', down: 'ล่ม', idle: 'ยังไม่มีทราฟฟิก' } as Record<string, string>,
        healthWhy: { '5xx': 'อัตรา 5xx สูง', slow: 'p95 ช้า', alerts: 'มี endpoint ผิดปกติ' } as Record<string, string>,
        sl: { req: 'req', open: 'เปิดอยู่', fresh: 'ใหม่', last: '1 ชม.' },
        slUnavailable: 'ยังไม่มีข้อมูล API',
        log: {
            title: 'error.log', prompt: 'grep', placeholder: 'ค้นหาข้อความ หน้า หรือรหัส', live: 'LIVE', paused: 'PAUSED',
            pause: 'หยุด', resume: 'เล่นต่อ', clear: 'ล้างหน้าจอ', filterKind: 'กรองตามที่มา',
            waiting: 'รอ error ใหม่', allClear: 'ยังไม่มี error ในระบบ', header: 'ติดตามทุก 5 วินาที · กดบรรทัดเพื่อเปิดกลุ่ม',
            newLines: (n: number) => `↓ ${n} บรรทัดใหม่`, lines: (n: number) => `${n} บรรทัด`, open: 'เปิดกลุ่ม error นี้',
            notReady: 'ยังไม่ได้รัน migration 20261207000000_api_monitoring.sql', loadFail: 'โหลด log ไม่สำเร็จ จะลองใหม่เอง', forbidden: 'เฉพาะแอดมิน',
        },
        api: {
            title: 'api.stats', windowLabel: 'ช่วงเวลา', refresh: 'รีเฟรช', auto: 'อัปเดตเอง',
            windows: { '15': '15 นาที', '60': '1 ชั่วโมง', '360': '6 ชั่วโมง', '1440': '24 ชั่วโมง', '10080': '7 วัน' } as Record<string, string>,
            tiles: { req: 'คำขอทั้งหมด', ok: 'สำเร็จ 2xx', redirect: 'redirect 3xx', client: 'ฝั่งผู้ใช้ 4xx', server: 'ฝั่งเซิร์ฟเวอร์ 5xx', p50: 'p50', p95: 'p95', p99: 'p99' },
            timelineTitle: 'คำขอตามเวลา', timelineLabel: (n: number, bin: number) => `${n.toLocaleString('th-TH')} คำขอ ช่องละ ${bin} นาที`,
            statusTitle: 'แยกตามรหัสสถานะ', routesTitle: 'แยกตาม endpoint', sortBy: 'เรียงตาม',
            cols: { route: 'endpoint', n: 'req', e4: '4xx', e5: '5xx', err: 'err%', avg: 'avg', p95: 'p95', max: 'max' },
            flagSlow: 'ช้า', flagErr: 'พัง', slowTitle: 'คำขอที่ช้า (≥ 1.5 วินาที)', noSlow: 'ไม่มีคำขอที่ช้าในช่วงนี้',
            alertsTitle: 'แจ้งเตือน', alert5: (r: string, rt: string) => `${r} ตอบ 5xx ${rt}`, alertSlow: (r: string, ms: string) => `${r} ช้า p95 ${ms}`,
            empty: 'ยังไม่มีคำขอที่ถูกบันทึกในช่วงนี้',
            emptyHow: 'ครอบ route ด้วย withApiMetrics แล้วตัวเลขจะขึ้นที่นี่ ตัวอย่าง:',
            notReady: 'ยังไม่ได้รัน migration 20261207000000_api_monitoring.sql', loadFail: 'โหลดสถิติไม่สำเร็จ', forbidden: 'เฉพาะแอดมิน', retry: 'ลองใหม่',
            footnote: 'ตัวเลขเป็นค่าประมาณจาก histogram · บอท Discord: select api_summary_svc(5) แล้วดู alerts',
            updated: 'อัปเดต',
        },
    },
    en: {
        tabsLabel: 'Monitor view',
        tabs: { logs: 'logs', groups: 'groups', api: 'api' } as Record<string, string>,
        tabHelp: { logs: 'live log', groups: 'grouped by cause', api: 'API stats' } as Record<string, string>,
        health: { ok: 'OPERATIONAL', degraded: 'DEGRADED', down: 'DOWN', idle: 'NO TRAFFIC' } as Record<string, string>,
        healthWhy: { '5xx': 'high 5xx rate', slow: 'slow p95', alerts: 'endpoint alerts' } as Record<string, string>,
        sl: { req: 'req', open: 'open', fresh: 'new', last: '1h' },
        slUnavailable: 'No API data yet',
        log: {
            title: 'error.log', prompt: 'grep', placeholder: 'search message, page or id', live: 'LIVE', paused: 'PAUSED',
            pause: 'Pause', resume: 'Resume', clear: 'Clear screen', filterKind: 'Filter by source',
            waiting: 'waiting for new errors', allClear: 'No errors on record', header: 'tailing every 5s · click a line to open its group',
            newLines: (n: number) => `↓ ${n} new ${n === 1 ? 'line' : 'lines'}`, lines: (n: number) => `${n} ${n === 1 ? 'line' : 'lines'}`, open: 'Open this error group',
            notReady: 'Run migration 20261207000000_api_monitoring.sql first', loadFail: 'Couldn’t load the log. Retrying on its own.', forbidden: 'Admins only',
        },
        api: {
            title: 'api.stats', windowLabel: 'Window', refresh: 'Refresh', auto: 'Auto update',
            windows: { '15': '15 min', '60': '1 hour', '360': '6 hours', '1440': '24 hours', '10080': '7 days' } as Record<string, string>,
            tiles: { req: 'Requests', ok: 'Success 2xx', redirect: 'Redirect 3xx', client: 'Client 4xx', server: 'Server 5xx', p50: 'p50', p95: 'p95', p99: 'p99' },
            timelineTitle: 'Requests over time', timelineLabel: (n: number, bin: number) => `${n.toLocaleString('en-US')} requests, ${bin} min per bar`,
            statusTitle: 'By status code', routesTitle: 'By endpoint', sortBy: 'Sort by',
            cols: { route: 'endpoint', n: 'req', e4: '4xx', e5: '5xx', err: 'err%', avg: 'avg', p95: 'p95', max: 'max' },
            flagSlow: 'SLOW', flagErr: 'FAIL', slowTitle: 'Slow requests (≥ 1.5s)', noSlow: 'No slow requests in this window',
            alertsTitle: 'Alerts', alert5: (r: string, rt: string) => `${r} is returning 5xx at ${rt}`, alertSlow: (r: string, ms: string) => `${r} is slow, p95 ${ms}`,
            empty: 'No requests recorded in this window yet',
            emptyHow: 'Wrap a route with withApiMetrics and numbers show up here. Example:',
            notReady: 'Run migration 20261207000000_api_monitoring.sql first', loadFail: 'Couldn’t load the stats', forbidden: 'Admins only', retry: 'Try again',
            footnote: 'Figures are estimated from a histogram · Discord bot: select api_summary_svc(5) and read alerts',
            updated: 'Updated',
        },
    },
} as const

export type MonitorT = (typeof monitorDict)[Locale]
export const getMonitorDict = (l: Locale): MonitorT => monitorDict[l]
