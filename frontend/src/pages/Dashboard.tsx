import { Archive, ArrowUpRight, CircleDollarSign, Package, Percent, RotateCcw, ShoppingCart, UserRound, Users } from 'lucide-react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Link } from 'react-router-dom'
import { PageTitle, Pill, Status, Table } from '../components/ui'
import { useApi } from '../hooks/queries'
import { dateOnly, money } from '../utils/format'
import type { DashboardData } from '../types/data'

const cards = [
  ['revenue', 'Net revenue', CircleDollarSign, 'green'],
  ['today_sales', 'Sales today', ShoppingCart, 'blue'],
  ['products', 'Products', Package, 'violet'],
  ['customers', 'Customers', Users, 'blue'],
  ['employees', 'Employees', UserRound, 'violet'],
  ['low_stock', 'Low stock', Archive, 'amber'],
  ['active_discounts', 'Discounted products', Percent, 'green'],
  ['returns', 'Returns', RotateCcw, 'amber'],
] as const

export default function Dashboard() {
  const query = useApi<DashboardData>('/dashboard')
  const data = query.data
  const trend = data?.trend.map(row => ({ ...row, revenue: Number(row.revenue), day: String(row.day).slice(5) }))
  return <>
    <PageTitle title="Overview" description="Monitor sales, stock, and shop performance."><Link className="button primary" to="/sales">Open point of sale <ArrowUpRight size={17}/></Link></PageTitle>
    <section className="metric-grid" aria-label="Shop metrics">{cards.map(([key, label, Icon, color]) =>
      <article className="metric" key={key}><span className={`metric-icon ${color}`}><Icon size={20}/></span>
        <span className="metric-label">{label}</span><strong>{data ? key === 'revenue' ? money(data.metrics[key]) : Number(data.metrics[key]).toLocaleString() : '—'}</strong>
      </article>)}</section>
    <Status loading={query.isPending} error={query.error} retry={() => query.refetch()}/>
    {data && <>
      <section className="chart-grid">
        <article className="panel"><div className="panel-heading"><h2>Sales trend</h2><p>Completed sales after discounts · last 14 days</p></div>
          <div className="chart"><ResponsiveContainer width="100%" height="100%">
            <AreaChart data={trend} margin={{ right: 20, left: 0, top: 12, bottom: 6 }}>
              <CartesianGrid vertical={false} stroke="#e8edf4"/><XAxis dataKey="day" tickLine={false} axisLine={false} minTickGap={18}/><YAxis tickLine={false} axisLine={false} tickFormatter={value => `$${value}`}/>
              <Tooltip formatter={value => money(Number(value))}/><Area name="Sales" dataKey="revenue" stroke="#2459df" strokeWidth={2.5} fill="#dce8ff" type="monotone"/>
            </AreaChart>
          </ResponsiveContainer></div>
        </article>
        <article className="panel"><div className="panel-heading"><h2>Sales by department</h2><p>Completed sales after discounts</p></div>
          <div className="chart"><ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.departments.map(row => ({ ...row, revenue: Number(row.revenue) }))} margin={{ right: 18, top: 12, bottom: 6 }}>
              <CartesianGrid vertical={false} stroke="#e8edf4"/><XAxis dataKey="department" tickLine={false} axisLine={false}/><YAxis tickLine={false} axisLine={false} tickFormatter={value => `$${value}`}/>
              <Tooltip formatter={value => money(Number(value))}/><Bar name="Sales" dataKey="revenue" fill="#1c8c77" radius={[5, 5, 0, 0]} maxBarSize={42}/>
            </BarChart>
          </ResponsiveContainer></div>
        </article>
      </section>
      <section className="chart-grid">
        <article className="panel"><div className="panel-heading"><h2>Recent transactions</h2></div><Table rows={data.recent} columns={[
          { key: 'id', label: 'Sale', render: row => `#${row.id}` }, { key: 'customer' },
          { key: 'sold_at', label: 'Date', render: row => dateOnly(row.sold_at) }, { key: 'total', render: row => money(row.total) },
        ]}/></article>
        <article className="panel"><div className="panel-heading"><h2>Low-stock alerts</h2></div><Table rows={data.low_stock} columns={[
          { key: 'name', label: 'Product' }, { key: 'quantity', label: 'Available', render: row => <Pill tone={Number(row.quantity) === 0 ? 'bad' : 'warn'}>{row.quantity} left</Pill> },
        ]}/></article>
      </section>
      <article className="panel"><div className="panel-heading"><h2>Top-selling products</h2></div><Table rows={data.top_products} columns={[{ key: 'name', label: 'Product' }, { key: 'units_sold' }]}/></article>
    </>}
  </>
}
