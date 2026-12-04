import { useState } from 'react'
import { isAxiosError } from 'axios'
import { NavLink, Outlet } from 'react-router-dom'
import { Archive, BarChart3, Boxes, ChevronRight, ClipboardList, Database, LayoutDashboard, Menu, Package, Percent, RotateCcw, ShoppingCart, Users, X } from 'lucide-react'
import emblem from '../assets/asthel-emblem.png'
import universityLogo from '../assets/east-west-university.svg'
import { useApi } from '../hooks/queries'
import { errorText } from '../services/api'

const groups = [
  { title: 'Workspace', links: [{ title: 'Overview', path: '/', icon: LayoutDashboard }] },
  { title: 'Operations', links: [
    { title: 'Point of sale', path: '/sales', icon: ShoppingCart },
    { title: 'Products', path: '/products', icon: Package },
    { title: 'Categories', path: '/categories', icon: Boxes },
    { title: 'Inventory', path: '/inventory', icon: Archive },
    { title: 'Discounts', path: '/discounts', icon: Percent },
    { title: 'Returns', path: '/returns', icon: RotateCcw },
  ] },
  { title: 'Management', links: [
    { title: 'Customers', path: '/customers', icon: Users },
    { title: 'Employees', path: '/employees', icon: ClipboardList },
    { title: 'Reports', path: '/reports', icon: BarChart3 },
    { title: 'Data Explorer', path: '/data-explorer', icon: Database },
  ] },
]

export default function Shell() {
  const [open, setOpen] = useState(false)
  const health = useApi<{ status: string }>('/health')
  const oracleUnavailable = isAxiosError(health.error) && health.error.response?.data?.error?.code === 'oracle_unavailable'
  const databaseStatus = health.isPending ? 'Checking Oracle' : !health.isError ? 'Oracle connected'
    : oracleUnavailable ? 'Oracle unavailable' : 'API unavailable'
  return <div className="shell">
    {open && <button className="scrim" aria-label="Close navigation" onClick={() => setOpen(false)}/>}
    <aside className={`sidebar ${open ? 'sidebar-open' : ''}`}>
      <div className="brand"><img className="brand-emblem" src={emblem} alt="" width={52} height={52}/><div><strong>ASTHÉL &amp; CO.</strong><span>Retail Operations</span></div>
        <button className="icon-button mobile-close" aria-label="Close navigation" onClick={() => setOpen(false)}><X size={20}/></button>
      </div>
      <nav aria-label="Main navigation">{groups.map(group => <div className="nav-group" key={group.title}>
        <div className="nav-label">{group.title}</div>
        {group.links.map(({ title, path, icon: Icon }) => <NavLink key={path} to={path} end={path === '/'} className={path === '/data-explorer' ? 'explorer-link' : undefined} onClick={() => setOpen(false)}>
          <Icon size={19}/><span>{title}</span><ChevronRight size={14} className="nav-arrow"/>
        </NavLink>)}
      </div>)}</nav>
      <div className="sidebar-footer"><img className="university-logo" src={universityLogo} alt="" width={44} height={44}/><div><strong>East West University</strong><span>CSE302 · Academic Project</span></div></div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <button className="icon-button hamburger" aria-label="Open navigation" onClick={() => setOpen(true)}><Menu size={23}/></button>
        <span className="workspace-label">Retail operations</span>
        <button onClick={() => health.refetch()} className="connection" title={health.error ? errorText(health.error) : 'Refresh Oracle connection status'}><i className={health.isPending ? 'checking' : health.isError ? 'offline' : 'online'}/>{databaseStatus}</button>
      </header>
      <main id="main"><Outlet/></main>
    </div>
  </div>
}
