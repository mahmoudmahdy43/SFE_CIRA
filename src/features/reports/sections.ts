/** The report tabs grouped into the three sections of the Reports menu. Pure (unit-tested). */
export type ReportSection = 'visits' | 'sales' | 'coaching'

export interface TabDef { value: string; label: string; adminOnly?: boolean }
export interface SectionDef { id: ReportSection; title: string; subtitle: string; tabs: TabDef[] }

export const SECTIONS: SectionDef[] = [
  {
    id: 'visits', title: 'Visits Reports', subtitle: 'Field activity: performance, call rate, KPI, coverage, leaves, managers and joint days.',
    tabs: [
      { value: 'employee-performance', label: 'Employee performance' },
      { value: 'call-rate', label: 'Call Rate' },
      { value: 'visits-statistics', label: 'Visits Statistics' },
      { value: 'kpi-rep', label: 'KPI by Rep' },
      { value: 'leaves', label: 'Leaves' },
      { value: 'missing', label: 'Missing Days' },
      { value: 'managers', label: 'Managers' },
      { value: 'capacity', label: 'Visits Capacity' },
      { value: 'speciality-mix', label: 'Speciality Mix' },
      { value: 'joint-days', label: 'Manager Joint Days' },
      { value: 'manager-coverage', label: 'Manager Coverage' },
      { value: 'suspicious', label: 'Suspicious Cases', adminOnly: true },
    ],
  },
  {
    id: 'sales', title: 'Sales Reports', subtitle: 'Sales against target by line, territory and employee, and the return on each speciality.',
    tabs: [
      { value: 'sales', label: 'Sales' },
      { value: 'sales-by-employee', label: 'Sales by Employee', adminOnly: true },
      { value: 'speciality-roi', label: 'Speciality ROI' },
    ],
  },
  {
    id: 'coaching', title: 'Coaching Reports', subtitle: 'Coaching visits and skill scores per rep, and the Field Trainer next to the Manager.',
    tabs: [
      { value: 'coaching', label: 'Coaching' },
      { value: 'coaching-ft', label: 'Coaching FT vs Manager' },
    ],
  },
]

export const sectionById = (id: ReportSection): SectionDef => SECTIONS.find((s) => s.id === id)!

/** The section a tab lives in (null for an unknown tab). */
export const sectionOfTab = (tab: string | null): ReportSection | null => SECTIONS.find((s) => s.tabs.some((t) => t.value === tab))?.id ?? null

/** The tabs a role can open in a section. */
export const visibleTabs = (id: ReportSection, isAdmin: boolean): TabDef[] => sectionById(id).tabs.filter((t) => !t.adminOnly || isAdmin)

/** The tab to open: the requested one when this section has it (and the role may see it), else the section's first. */
export function pickTab(id: ReportSection, requested: string | null, isAdmin: boolean): string {
  const tabs = visibleTabs(id, isAdmin)
  return tabs.find((t) => t.value === requested)?.value ?? tabs[0].value
}

/** Old links (/reports?tab=suspicious&month=...) keep working: the path of the section that owns the tab, query kept. */
export function legacyReportsTarget(search: string): string {
  const q = new URLSearchParams(search)
  const section = sectionOfTab(q.get('tab')) ?? 'visits'
  const rest = q.toString()
  return `/reports/${section}${rest ? `?${rest}` : ''}`
}
