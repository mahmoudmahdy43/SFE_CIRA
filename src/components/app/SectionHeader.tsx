import { CalendarRange, Footprints, GraduationCap, HandCoins, type LucideIcon } from 'lucide-react'
import type { ReportSection } from '../../features/reports/sections'
import { cn } from '../../lib/utils'

const ICON: Record<ReportSection, LucideIcon> = { visits: Footprints, sales: HandCoins, coaching: GraduationCap }

/** Hero band of a report section: the section's own accent colour, a floating icon and the period chip. */
export function SectionHeader({ section, title, subtitle, period }: { section: ReportSection; title: string; subtitle: string; period: string }) {
  const Icon = ICON[section]
  return (
    <div className={cn(`sec-${section}`, 'relative mb-5 overflow-hidden rounded-card border bg-card p-5 shadow-card animate-fade-up')}>
      <div aria-hidden className="pointer-events-none absolute inset-0 opacity-[.9]" style={{ background: 'radial-gradient(620px 220px at 100% 0%, hsl(var(--sec) / .20), transparent 70%), radial-gradient(420px 200px at 0% 120%, hsl(var(--sec) / .10), transparent 70%)' }} />
      <div aria-hidden className="absolute inset-x-0 top-0 h-[3px] bg-[length:200%_100%] animate-grad-pan" style={{ backgroundImage: 'linear-gradient(90deg, hsl(var(--sec)), hsl(var(--sec) / .35), hsl(var(--sec)))' }} />
      <div className="relative flex flex-wrap items-center gap-4">
        <span className="flex h-12 w-12 shrink-0 animate-float items-center justify-center rounded-2xl text-white shadow-glow" style={{ backgroundImage: 'linear-gradient(135deg, hsl(var(--sec)), hsl(var(--sec) / .65))' }}>
          <Icon className="h-6 w-6" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-gradient">{title}</h1>
          <p className="mt-0.5 max-w-3xl text-sm text-muted-foreground">{subtitle}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border bg-card/80 px-3 py-1.5 text-xs font-medium backdrop-blur" title="Change the period in the top bar">
          <CalendarRange className="h-3.5 w-3.5" style={{ color: 'hsl(var(--sec))' }} aria-hidden /> {period}
        </span>
      </div>
    </div>
  )
}
