import {
  Building2,
  CalendarDays,
  CalendarRange,
  ClipboardCheck,
  Footprints,
  GraduationCap,
  HandCoins,
  LayoutDashboard,
  PieChart,
  ScanSearch,
  SearchCheck,
  Settings,
  ShieldCheck,
  Target,
  Upload,
  UserPlus,
  Users,
  type LucideIcon,
} from 'lucide-react'

export type Section = 'visits' | 'sales' | 'coaching'
export interface NavItem {
  to: string
  label: string
  description: string
  icon: LucideIcon
  /** report section: gives the item and its page the section's own accent colour */
  section?: Section
}
export interface NavGroup {
  label: string
  items: NavItem[]
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Analytics',
    items: [
      { to: '/', label: 'Dashboard', description: 'Company overview and system status.', icon: LayoutDashboard },
      { to: '/daily-reporting', label: 'Daily Reporting', description: 'Daily rep performance per line from the CRM Daily Report files.', icon: ClipboardCheck },
      { to: '/monthly-plan', label: 'Monthly Plan', description: 'PM visit plan per rep and month: one compact area a day.', icon: CalendarRange },
      { to: '/360', label: '360° View', description: 'Full profile of a rep, manager or box.', icon: ScanSearch },
    ],
  },
  {
    label: 'Reports',
    items: [
      { to: '/reports/visits', label: 'Visits Reports', description: 'Performance, call rate, KPI, coverage, leaves, managers and joint days.', icon: Footprints, section: 'visits' },
      { to: '/reports/sales', label: 'Sales Reports', description: 'Sales vs target by line, territory and employee; speciality ROI.', icon: HandCoins, section: 'sales' },
      { to: '/reports/coaching', label: 'Coaching Reports', description: 'Coaching scores per rep and Field Trainer vs Manager.', icon: GraduationCap, section: 'coaching' },
    ],
  },
  {
    label: 'Data',
    items: [
      { to: '/uploads', label: 'Uploads', description: 'Load Excel exports and review upload history.', icon: Upload },
      { to: '/data-quality', label: 'Data Quality', description: 'Unmatched visits, unmapped sales and missing days.', icon: ShieldCheck },
      { to: '/portal', label: 'Rep Portal', description: 'List Updates from reps: approve, export to the CRM.', icon: UserPlus },
      { to: '/list-cleaning', label: 'List Cleaning', description: 'Account and doctor names in the Target List that break the naming rules.', icon: SearchCheck },
    ],
  },
  {
    label: 'Organisation',
    items: [
      { to: '/personnel', label: 'Personnel', description: 'Hire, resign and transfer reps; assign managers.', icon: Users },
      { to: '/org', label: 'Org & Territories', description: 'Boxes, territories and aliases.', icon: Building2 },
      { to: '/targets', label: 'Targets', description: 'Call-rate targets per box per shift.', icon: Target },
      { to: '/calendar', label: 'Calendar', description: 'Holidays and working days per month.', icon: CalendarDays },
    ],
  },
  {
    label: 'System',
    items: [
      { to: '/settings', label: 'Settings', description: 'Application settings and design preview.', icon: Settings },
      { to: '/list-strategy', label: 'List Strategy', description: 'Target speciality mix per line and the red threshold.', icon: PieChart },
    ],
  },
]

export const ALL_NAV: NavItem[] = NAV_GROUPS.flatMap((g) => g.items)

export const EXTRA_TITLES: Record<string, string> = { '/design': 'Design preview' }

export function titleFor(pathname: string): string {
  return ALL_NAV.find((n) => n.to === pathname)?.label ?? EXTRA_TITLES[pathname] ?? 'SFE Hub'
}
