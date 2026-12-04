import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus } from 'lucide-react'
import { Modal, PageTitle, Pill, SearchBox, Status, Table, type Column } from '../components/ui'
import { useApi } from '../hooks/queries'
import { api, errorText } from '../services/api'
import type { Row } from '../types/data'
import { dateOnly, heading, matches, money } from '../utils/format'

type Resource = 'products' | 'categories' | 'customers' | 'employees' | 'discounts'
type Field = { key: string; type?: string; options?: [string, string][]; optional?: boolean }
const active: Field = { key: 'active', options: [['Y', 'Active'], ['N', 'Inactive']] }
const definitions: Record<Resource, { title: string; singular: string; description: string; fields: Field[]; columns: string[] }> = {
  products: { title: 'Products', singular: 'product', description: 'Manage your catalog, prices, and availability.',
    fields: [{ key: 'name' }, { key: 'sku' }, { key: 'category_id' }, { key: 'price', type: 'number' }, active],
    columns: ['name', 'sku', 'category', 'price', 'quantity', 'active'] },
  categories: { title: 'Categories', singular: 'category', description: 'Organize products across retail departments.',
    fields: [{ key: 'name' }, { key: 'department', options: ['Clothing', 'Accessories', 'Household'].map(value => [value, value]) }],
    columns: ['name', 'department', 'product_count'] },
  customers: { title: 'Customers', singular: 'customer', description: 'Manage customer details and completed purchase history.',
    fields: [{ key: 'name' }, { key: 'email', type: 'email' }, { key: 'phone', type: 'tel', optional: true }],
    columns: ['name', 'email', 'phone', 'total_spent'] },
  employees: { title: 'Employees', singular: 'employee', description: 'Manage staff and review their sales after discounts.',
    fields: [{ key: 'name' }, { key: 'email', type: 'email' }, { key: 'role' }, active],
    columns: ['name', 'email', 'role', 'sale_count', 'sales_total', 'active'] },
  discounts: { title: 'Discounts', singular: 'discount', description: 'Schedule offers and review which products are discounted today.',
    fields: [{ key: 'product_id' }, { key: 'percentage', type: 'number' }, { key: 'starts_on', type: 'date' }, { key: 'ends_on', type: 'date' }, active],
    columns: ['product', 'percentage', 'starts_on', 'ends_on', 'status'] },
}

function History({ customer, onClose }: { customer: Row; onClose: () => void }) {
  const query = useApi<Row[]>(`/customers/${customer.id}/sales`)
  return <Modal title={`Purchase history · ${customer.name}`} onClose={onClose}>
    <Status loading={query.isPending} error={query.error} retry={() => query.refetch()}/>
    {query.data && <Table rows={query.data} columns={[
      { key: 'id', label: 'Sale ID' }, { key: 'sold_at', label: 'Date', render: row => dateOnly(row.sold_at) },
      { key: 'employee' }, { key: 'total', render: row => money(row.total) },
    ]}/>}
  </Modal>
}

export default function Catalog({ resource }: { resource: Resource }) {
  const definition = definitions[resource]
  const cache = useQueryClient()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [editing, setEditing] = useState<Row | null>(null)
  const [history, setHistory] = useState<Row | null>(null)
  const [notice, setNotice] = useState('')
  const [discountTab, setDiscountTab] = useState<'all' | 'current'>('all')
  const query = useApi<Row[]>(`/${resource}`)
  const categories = useApi<Row[]>('/categories', resource === 'products')
  const products = useApi<Row[]>('/products', resource === 'discounts' && editing !== null)
  const discounted = useApi<{ rows: Row[] }>('/reports/discounted', resource === 'discounts' && discountTab === 'current')
  const save = useMutation({
    mutationFn: (body: Record<string, string | number | null>) => editing?.id
      ? api.put(`/${resource}/${editing.id}`, body) : api.post(`/${resource}`, body),
    onSuccess: () => { setEditing(null); setNotice(`${heading(definition.singular)} saved.`); void cache.invalidateQueries() },
  })
  function edit(row: Row) {
    setNotice(''); save.reset(); setEditing(row)
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const body = Object.fromEntries(definition.fields.map(field => {
      const value = String(data.get(field.key) ?? '').trim()
      return [field.key, field.key.endsWith('_id') ? Number(value) : value || null]
    }))
    save.mutate(body)
  }
  const columns: Column[] = definition.columns.map(key => ({
    key,
    render: (row: Row) => {
      if (['price', 'total_spent', 'sales_total'].includes(key)) return money(row[key])
      if (key === 'active') return <Pill tone={row[key] === 'Y' ? 'good' : 'neutral'}>{row[key] === 'Y' ? 'Active' : 'Inactive'}</Pill>
      if (key === 'status') return <Pill tone={row[key] === 'Active' ? 'good' : row[key] === 'Expired' ? 'warn' : 'neutral'}>{row[key]}</Pill>
      if (key.endsWith('_on')) return dateOnly(row[key])
      if (key === 'percentage') return `${row[key]}%`
      return row[key] ?? '—'
    },
  }))
  columns.push({ key: 'actions', render: row => <div className="row-actions">
    {resource === 'customers' && <button className="button secondary compact" onClick={() => setHistory(row)}>History</button>}
    <button className="icon-button" aria-label={`Edit ${row.name ?? row.product}`} onClick={() => edit(row)}><Pencil size={17}/></button>
  </div> })
  const filters = (row: Row) => matches(search, row.name, row.sku, row.email, row.product, row.department)
    && (!category || String(row.category_id) === category)
  const formQuery = resource === 'products' ? categories : resource === 'discounts' ? products : null
  return <>
    <PageTitle title={definition.title} description={definition.description}>
      <button className="button primary" onClick={() => edit({})}><Plus size={18}/> Add {definition.singular}</button>
    </PageTitle>
    {notice && <div className="notice" role="status">{notice}</div>}
    {resource === 'discounts' && <div className="tabs">
      <button aria-pressed={discountTab === 'all'} onClick={() => setDiscountTab('all')}>All offers</button>
      <button aria-pressed={discountTab === 'current'} onClick={() => setDiscountTab('current')}>Discounted products</button>
    </div>}
    <section className="panel">
      <div className="toolbar"><SearchBox label={`Search ${resource}`} value={search} onChange={setSearch}/>
        {resource === 'products' && <select aria-label="Filter by category" value={category} onChange={event => setCategory(event.target.value)}>
          <option value="">All categories</option>{categories.data?.map(row => <option key={row.id} value={row.id!}>{row.name}</option>)}
        </select>}
      </div>
      {discountTab === 'current' ? <>
        <Status loading={discounted.isPending} error={discounted.error} retry={() => discounted.refetch()}/>
        {discounted.data && <Table rows={discounted.data.rows.filter(filters)} columns={[
          { key: 'name', label: 'Product' }, { key: 'sku' }, { key: 'percentage', render: row => `${row.percentage}%` },
          { key: 'price', label: 'List price', render: row => money(row.price) },
          { key: 'discounted_price', render: row => money(row.discounted_price) },
        ]}/>}
      </> : <>
        <Status loading={query.isPending} error={query.error} retry={() => query.refetch()}/>
        {query.data && <Table rows={query.data.filter(filters)} columns={columns}/>}
      </>}
    </section>
    {editing && <Modal title={`${editing.id ? 'Edit' : 'Add'} ${definition.singular}`} onClose={() => { if (!save.isPending) setEditing(null) }}>
      <form className="dialog-body fields" onSubmit={submit}>
        {formQuery && <Status loading={formQuery.isPending} error={formQuery.error} retry={() => formQuery.refetch()}/>}
        {(!formQuery || formQuery.data) && definition.fields.map(field => {
          const options = field.key.endsWith('_id') ? formQuery?.data?.map(row => [String(row.id), String(row.name)]) : field.options
          const value = field.type === 'date' ? dateOnly(editing[field.key]) : String(editing[field.key] ?? (field.key === 'active' ? 'Y' : ''))
          return <label key={field.key}>{field.key.endsWith('_id') ? heading(field.key.slice(0, -3)) : heading(field.key)}
            {(options || field.key.endsWith('_id')) ? <select name={field.key} defaultValue={value} required>
              <option value="" disabled>Select an option</option>{options?.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select> : <input name={field.key} type={field.type ?? 'text'} defaultValue={value} required={!field.optional}
              min={field.type === 'number' ? '0.01' : undefined} max={field.key === 'percentage' ? 100 : undefined} step={field.type === 'number' ? '0.01' : undefined}/>}
          </label>
        })}
        {save.isError && <p className="inline-error" role="alert">{errorText(save.error)}</p>}
        <div className="form-actions"><button type="button" className="button secondary" onClick={() => setEditing(null)} disabled={save.isPending}>Cancel</button>
          <button className="button primary" disabled={save.isPending || Boolean(formQuery && !formQuery.data)}>{save.isPending ? 'Saving…' : 'Save'}</button></div>
      </form>
    </Modal>}
    {history && <History customer={history} onClose={() => setHistory(null)}/>}
  </>
}
