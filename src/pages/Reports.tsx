import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { sectionById, pickTab, visibleTabs, type ReportSection } from '../features/reports/sections'
import { SectionHeader } from '../components/app/SectionHeader'
import { ErrorBoundary } from '../components/app/ErrorBoundary'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/overlay'
import { useDateRange } from '../context/DateRangeContext'
import { PeriodBanner } from '../components/app/PeriodBanner'
import { periodLabel } from '../lib/dateRange'
import { fetchLineNames } from '../lib/api/reports'
import { useAsync } from '../features/dashboard/useAsync'
import { SpecialityRoiTab } from '../features/roi/SpecialityRoiTab'
import { VisitsStatisticsTab } from '../features/reports/VisitsStatisticsTab'
import { CallRateTab } from '../features/reports/CallRateTab'
import { EmployeePerformanceTab } from '../features/reports/EmployeePerformanceTab'
import { LeavesTab, MissingTab } from '../features/reports/AbsenceTab'
import { ManagersTab } from '../features/reports/ManagersTab'
import { KpiRepTab } from '../features/reports/KpiRepTab'
import { CapacityTab } from '../features/reports/CapacityTab'
import { SpecialityMixTab } from '../features/reports/SpecialityMixTab'
import { JointDaysTab } from '../features/reports/JointDaysTab'
import { ManagerCoverageTab } from '../features/reports/ManagerCoverageTab'
import { CoachingTab } from '../features/reports/CoachingTab'
import { CoachingFtTab } from '../features/reports/CoachingFtTab'
import { SalesTab } from '../features/reports/SalesTab'
import { SalesByEmployeeTab } from '../features/reports/SalesByEmployeeTab'
import { SuspiciousTab } from '../features/reports/SuspiciousTab'
import { useAuth } from '../context/AuthContext'
import type { ReportFilters } from '../features/reports/reportMath'

export default function Reports({ section }: { section: ReportSection }) {
  const { month, from, to, isFullMonth } = useDateRange()
  const { role } = useAuth()
  const [params] = useSearchParams()
  const def = sectionById(section)
  const [tab, setTab] = useState(() => pickTab(section, params.get('tab'), role === 'admin'))
  const [filters, setFilters] = useState<ReportFilters>({ lineId: null, manager: '', search: '' })
  const lines = useAsync('lines:names', fetchLineNames)
  const shared = { month, lines: lines.data ?? [], filters, onFilters: setFilters }

  return (
    <div className={`sec-${section}`}>
      <div className="print:hidden">
        <SectionHeader section={section} title={def.title} subtitle={def.subtitle} period={isFullMonth ? month.slice(0, 7) : periodLabel(from, to)} />
      </div>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4 print:hidden">
          {visibleTabs(section, role === 'admin').map((t) => <TabsTrigger key={t.value} value={t.value}>{t.label}</TabsTrigger>)}
        </TabsList>
        <TabsContent value="employee-performance"><ErrorBoundary label="employee-performance report" resetKey={tab}><PeriodBanner className="mb-3" /><EmployeePerformanceTab {...shared} /></ErrorBoundary></TabsContent>
        <TabsContent value="call-rate"><ErrorBoundary label="call-rate report" resetKey={tab}><PeriodBanner monthly className="mb-3" /><CallRateTab {...shared} /></ErrorBoundary></TabsContent>
        <TabsContent value="visits-statistics"><ErrorBoundary label="visits-statistics report" resetKey={tab}><PeriodBanner className="mb-3" /><VisitsStatisticsTab {...shared} /></ErrorBoundary></TabsContent>
        <TabsContent value="kpi-rep"><ErrorBoundary label="kpi-rep report" resetKey={tab}><KpiRepTab {...shared} /></ErrorBoundary></TabsContent>
        <TabsContent value="leaves"><ErrorBoundary label="leaves report" resetKey={tab}><LeavesTab {...shared} /></ErrorBoundary></TabsContent>
        <TabsContent value="missing"><ErrorBoundary label="missing report" resetKey={tab}><MissingTab {...shared} /></ErrorBoundary></TabsContent>
        <TabsContent value="managers"><ErrorBoundary label="managers report" resetKey={tab}><PeriodBanner className="mb-3" /><ManagersTab {...shared} /></ErrorBoundary></TabsContent>
        <TabsContent value="capacity"><ErrorBoundary label="capacity report" resetKey={tab}><PeriodBanner monthly className="mb-3" /><CapacityTab {...shared} /></ErrorBoundary></TabsContent>
        <TabsContent value="speciality-mix"><ErrorBoundary label="speciality-mix report" resetKey={tab}><PeriodBanner monthly className="mb-3" /><SpecialityMixTab {...shared} /></ErrorBoundary></TabsContent>
        <TabsContent value="joint-days"><ErrorBoundary label="joint-days report" resetKey={tab}><JointDaysTab {...shared} /></ErrorBoundary></TabsContent>
        <TabsContent value="manager-coverage"><ErrorBoundary label="manager-coverage report" resetKey={tab}><PeriodBanner monthly own className="mb-3" /><ManagerCoverageTab {...shared} /></ErrorBoundary></TabsContent>
        <TabsContent value="coaching"><ErrorBoundary label="coaching report" resetKey={tab}><PeriodBanner monthly own className="mb-3" /><CoachingTab {...shared} /></ErrorBoundary></TabsContent>
        <TabsContent value="coaching-ft"><ErrorBoundary label="coaching-ft report" resetKey={tab}><CoachingFtTab {...shared} /></ErrorBoundary></TabsContent>
        <TabsContent value="sales"><ErrorBoundary label="sales report" resetKey={tab}><SalesTab {...shared} /></ErrorBoundary></TabsContent>
        {role === 'admin' && <TabsContent value="sales-by-employee"><ErrorBoundary label="sales-by-employee report" resetKey={tab}><SalesByEmployeeTab lines={lines.data ?? []} /></ErrorBoundary></TabsContent>}
        <TabsContent value="speciality-roi"><ErrorBoundary label="speciality-roi report" resetKey={tab}><SpecialityRoiTab /></ErrorBoundary></TabsContent>
        {role === 'admin' && <TabsContent value="suspicious"><ErrorBoundary label="suspicious-cases report" resetKey={tab}><SuspiciousTab /></ErrorBoundary></TabsContent>}
      </Tabs>
    </div>
  )
}
