/** @type {import('tailwindcss').Config} */
const c = (n) => `hsl(var(--${n}) / <alpha-value>)`
export default {
  darkMode: ['class', '[data-theme="dark"]'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter Variable"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Manrope Variable"', '"Inter Variable"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono Variable"', 'ui-monospace', 'monospace'],
      },
      colors: {
        background: c('background'), foreground: c('foreground'),
        card: c('card'), popover: c('popover'), muted: c('muted'),
        'muted-foreground': c('muted-foreground'), border: c('border'), ring: c('ring'),
        accent: c('accent'), 'accent-foreground': c('accent-foreground'),
        primary: c('primary'), 'primary-foreground': c('primary-foreground'),
        success: c('success'), 'success-soft': c('success-soft'),
        warning: c('warning'), 'warning-soft': c('warning-soft'),
        danger: c('danger'), 'danger-soft': c('danger-soft'),
        info: c('info'), 'info-soft': c('info-soft'),
        sidebar: c('sidebar'), 'sidebar-2': c('sidebar-2'), 'sidebar-fg': c('sidebar-fg'), 'sidebar-muted': c('sidebar-muted'),
        'sidebar-border': c('sidebar-border'), 'sidebar-hover': c('sidebar-hover'),
        sec: 'hsl(var(--sec, var(--sec-default)) / <alpha-value>)',
      },
      borderRadius: { card: '14px', control: '10px' },
      fontSize: { 13: ['13px', '18px'], kpi: ['30px', '36px'] },
      boxShadow: { pop: '0 12px 32px -10px rgb(20 24 60 / 0.28)', card: '0 1px 2px rgb(20 24 60 / 0.05), 0 6px 18px -10px rgb(20 24 60 / 0.14)', glow: '0 0 0 1px hsl(var(--sec, var(--sec-default)) / .35), 0 8px 26px -8px hsl(var(--sec, var(--sec-default)) / .55)' },
      keyframes: {
        'fade-in': { from: { opacity: '0', transform: 'translateY(4px)' }, to: { opacity: '1', transform: 'none' } },
        'pop-in': { from: { opacity: '0', transform: 'scale(.97)' }, to: { opacity: '1', transform: 'none' } },
        'slide-left': { from: { transform: 'translateX(-100%)' }, to: { transform: 'none' } },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        'fade-up': { from: { opacity: '0', transform: 'translateY(10px)' }, to: { opacity: '1', transform: 'none' } },
        'slide-in': { from: { opacity: '0', transform: 'translateX(-8px)' }, to: { opacity: '1', transform: 'none' } },
        'glow-pulse': { '0%,100%': { opacity: '.55' }, '50%': { opacity: '1' } },
        float: { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-4px)' } },
        'grad-pan': { '0%': { backgroundPosition: '0% 50%' }, '100%': { backgroundPosition: '200% 50%' } },
      },
      animation: {
        'fade-in': 'fade-in .15s ease-out', 'pop-in': 'pop-in .12s ease-out',
        'slide-left': 'slide-left .2s ease-out',
        'fade-up': 'fade-up .45s cubic-bezier(.2,.7,.2,1) both', 'slide-in': 'slide-in .3s ease-out both',
        'glow-pulse': 'glow-pulse 2.4s ease-in-out infinite', float: 'float 5s ease-in-out infinite', 'grad-pan': 'grad-pan 6s linear infinite',
      },
    },
  },
  plugins: [],
}
