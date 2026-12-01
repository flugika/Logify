import type { Config } from 'tailwindcss'

const c = (v: string) => `rgb(var(--${v}) / <alpha-value>)`

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: c('bg'), surface: c('surface'), text: c('text'),
        primary: c('primary'), 'primary-fg': c('primary-fg'),
        accent: c('accent'), 'accent-text': c('accent-text'),
        chip: c('chip'), 'chip-fg': c('chip-fg'),
        // สถานะ (สลับตามธีมเองผ่านตัวแปร CSS)
        success: c('success'),
        danger: c('danger'), 'danger-text': c('danger-text'), 'danger-fg': c('danger-fg'),
        // สีหมวด/mood
        'c-accent': c('c-accent'), 'c-teal': c('c-teal'), 'c-indigo': c('c-indigo'),
        'c-wine': c('c-wine'), 'c-olive': c('c-olive'), 'c-plum': c('c-plum'),
      },
      borderRadius: { sm: '8px', md: '12px', lg: '20px' },
      fontFamily: { sans: ['var(--font-sans)', 'sans-serif'], serif: ['var(--font-serif)', 'serif'] },
    },
  },
  plugins: [],
}
export default config
