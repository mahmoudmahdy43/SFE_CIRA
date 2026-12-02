import { NavLink } from 'react-router-dom'
import { BarChart3, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { NAV_GROUPS } from '../../lib/nav'
import { Tooltip } from '../ui/overlay'
import { Button } from '../ui/button'
import { UserMenu } from './UserMenu'
import { BuildStamp } from './BuildStamp'
import { cn } from '../../lib/utils'

export function Brand({ collapsed }: { collapsed?: boolean }) {
  return (
    <div className={cn('flex h-16 items-center gap-3 px-4', collapsed && 'justify-center px-0')}>
      <span
        className="relative flex h-9 w-9 items-center justify-center rounded-xl text-white shadow-glow"
        style={{ backgroundImage: 'linear-gradient(135deg, hsl(243 85% 62%), hsl(262 85% 62%) 55%, hsl(190 85% 48%))' }}
      >
        <BarChart3 className="h-5 w-5" aria-hidden />
      </span>
      {!collapsed && (
        <span className="leading-none">
          <span className="font-display text-[17px] font-extrabold tracking-tight text-white">SFE Hub</span>
          <span className="mt-1 block text-[10px] font-medium uppercase tracking-[.18em] text-sidebar-muted">CIRA Pharma</span>
        </span>
      )}
    </div>
  )
}

export function SidebarNav({ collapsed, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  return (
    <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-2">
      {NAV_GROUPS.map((g) => (
        <div key={g.label} className="mb-5">
          {!collapsed ? (
            <div className="px-2 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[.16em] text-sidebar-muted">{g.label}</div>
          ) : (
            <div className="mx-3 mb-1.5 h-px bg-sidebar-border" aria-hidden />
          )}
          <ul className="space-y-0.5">
            {g.items.map((item, i) => {
              const link = (
                <NavLink
                  to={item.to}
                  end={item.to === '/'}
                  onClick={onNavigate}
                  aria-label={collapsed ? item.label : undefined}
                  style={{ animationDelay: `${i * 40}ms` }}
                  className={({ isActive }) =>
                    cn(
                      'group relative flex h-10 animate-slide-in items-center gap-3 rounded-xl px-3 text-[13.5px] font-medium text-sidebar-fg/70 transition-all duration-200 hover:translate-x-0.5 hover:bg-sidebar-hover hover:text-white',
                      item.section && `sec-${item.section}`,
                      collapsed && 'justify-center px-0 hover:translate-x-0',
                      isActive && 'text-white shadow-glow hover:translate-x-0',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <span
                          aria-hidden
                          className="absolute inset-0 -z-0 rounded-xl"
                          style={{ backgroundImage: 'linear-gradient(100deg, hsl(var(--sec, var(--sec-default)) / .95), hsl(var(--sec, var(--sec-default)) / .55))' }}
                        />
                      )}
                      <item.icon className={cn('relative z-10 h-[18px] w-[18px] shrink-0 transition-transform duration-200 group-hover:scale-110', !isActive && item.section && 'text-sec')} aria-hidden />
                      {!collapsed && <span className="relative z-10 truncate">{item.label}</span>}
                    </>
                  )}
                </NavLink>
              )
              return (
                <li key={item.to}>
                  {collapsed ? <Tooltip content={item.label}>{link}</Tooltip> : link}
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )
}

export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  return (
    <aside
      className={cn(
        'sidebar-scope sticky top-0 hidden h-screen shrink-0 flex-col border-r border-sidebar-border bg-sidebar bg-gradient-to-b from-sidebar to-sidebar-2 transition-[width] duration-200 md:flex',
        collapsed ? 'w-[68px]' : 'w-64',
      )}
    >
      <Brand collapsed={collapsed} />
      <SidebarNav collapsed={collapsed} />
      <div className="space-y-1 border-t border-sidebar-border p-2">
        <UserMenu collapsed={collapsed} />
        <Button
          variant="ghost"
          size={collapsed ? 'icon' : 'sm'}
          className={cn('w-full text-muted-foreground', !collapsed && 'justify-start')}
          onClick={onToggle}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          {!collapsed && 'Collapse'}
        </Button>
        {!collapsed && <BuildStamp className="pt-1" />}
      </div>
    </aside>
  )
}
