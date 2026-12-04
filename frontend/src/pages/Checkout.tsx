import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Minus, Plus, Printer, Trash2 } from 'lucide-react'
import { Modal, PageTitle, Pill, SearchBox, Status, Table } from '../components/ui'
import { useApi } from '../hooks/queries'
import { api, errorText } from '../services/api'
import type { Receipt, Row } from '../types/data'
import { matches, money } from '../utils/format'

export default function Checkout() {
  const cache = useQueryClient()
  const products = useApi<Row[]>('/products')
  const customers = useApi<Row[]>('/customers')
  const employees = useApi<Row[]>('/employees')
  const [search, setSearch] = useState('')
  const [cart, setCart] = useState<Record<string, number>>({})
  const [customer, setCustomer] = useState('')
  const [employee, setEmployee] = useState('')
  const [receipt, setReceipt] = useState<Receipt | null>(null)
  const available = products.data?.filter(row => row.active === 'Y') ?? []
  const byId = new Map(available.map(row => [String(row.id), row]))
  const lines = Object.entries(cart).map(([id, quantity]) => ({ id, quantity, product: byId.get(id) }))
  const stale = lines.some(line => !line.product || line.quantity > Number(line.product.quantity))
  const subtotal = lines.reduce((sum, line) => sum + Math.round(Number(line.product?.price ?? 0) * 100) * line.quantity, 0)
  const total = lines.reduce((sum, line) => sum + Math.round(Number(line.product?.unit_total ?? 0) * 100) * line.quantity, 0)
  const sale = useMutation({
    mutationFn: () => api.post<Receipt>('/sales', {
      customer_id: Number(customer), employee_id: Number(employee),
      items: lines.map(line => ({ product_id: Number(line.id), quantity: line.quantity })),
    }),
    onSuccess: response => { setReceipt(response.data); setCart({}); void cache.invalidateQueries() },
    onError: () => { void cache.invalidateQueries() },
  })
  function adjust(id: string, change: number) {
    setCart(previous => {
      const next = { ...previous }
      const limit = Number(byId.get(id)?.quantity ?? 0)
      const count = (next[id] ?? 0) + change
      if (count < 1) delete next[id]
      else if (change < 0 || count <= limit) next[id] = count
      return next
    })
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    if (lines.length && !stale && !sale.isPending) sale.mutate()
  }
  return <>
    <PageTitle title="Point of sale" description="Build a cart and complete a customer sale."/>
    <div className="work-grid">
      <section className="panel"><div className="panel-heading"><h2>Product catalog</h2></div><div className="toolbar"><SearchBox label="Search products or SKU" value={search} onChange={setSearch}/></div>
        <Status loading={products.isPending} error={products.error} retry={() => products.refetch()}/>
        {products.data && <Table rows={available.filter(row => matches(search, row.name, row.sku, row.category))} columns={[
          { key: 'name', label: 'Product', render: row => <><strong>{row.name}</strong><small className="secondary-text">{row.sku} · {row.quantity} available</small></> },
          { key: 'unit_total', label: 'Price', render: row => <>{money(row.unit_total)} {Number(row.discount_pct) > 0 && <Pill tone="good">{row.discount_pct}% off</Pill>}</> },
          { key: 'add', label: 'Cart', render: row => <button className="icon-button" disabled={sale.isPending || (cart[String(row.id)] ?? 0) >= Number(row.quantity)}
            onClick={() => adjust(String(row.id), 1)} aria-label={`Add ${row.name}`}><Plus size={19}/></button> },
        ]}/>}
      </section>
      <section className="panel"><div className="panel-heading"><h2>Current sale</h2><p>{lines.length} product lines</p></div>
        <form className="dialog-body fields cart" onSubmit={submit}>
          <Status loading={customers.isPending || employees.isPending} error={customers.error || employees.error}
            retry={() => { void customers.refetch(); void employees.refetch() }}/>
          <label>Customer<select required value={customer} onChange={event => setCustomer(event.target.value)} disabled={sale.isPending}>
            <option value="">Select customer</option>{customers.data?.map(row => <option key={row.id} value={row.id!}>{row.name}</option>)}
          </select></label>
          <label>Employee<select required value={employee} onChange={event => setEmployee(event.target.value)} disabled={sale.isPending}>
            <option value="">Select employee</option>{employees.data?.filter(row => row.active === 'Y').map(row => <option key={row.id} value={row.id!}>{row.name}</option>)}
          </select></label>
          {!lines.length && <div className="state">Add a product to start the sale.</div>}
          {lines.map(({ id, quantity, product }) => <div className="cart-row" key={id}>
            <div><strong>{product?.name ?? `Product #${id}`}</strong><small className="secondary-text">{money(product?.unit_total)} each</small></div>
            <div className="row-actions"><button type="button" className="icon-button" aria-label={`Decrease ${product?.name ?? id}`} disabled={sale.isPending} onClick={() => adjust(id, -1)}><Minus size={16}/></button>
              <span>{quantity}</span><button type="button" className="icon-button" aria-label={`Increase ${product?.name ?? id}`} disabled={sale.isPending || quantity >= Number(product?.quantity ?? 0)} onClick={() => adjust(id, 1)}><Plus size={16}/></button>
              <button type="button" className="icon-button" aria-label={`Remove ${product?.name ?? id}`} disabled={sale.isPending} onClick={() => adjust(id, -quantity)}><Trash2 size={16}/></button>
            </div>
          </div>)}
          <div className="totals"><div><span>Subtotal</span><span>{money(subtotal / 100)}</span></div>
            <div><span>Discount</span><span>−{money((subtotal - total) / 100)}</span></div>
            <div><strong>Estimated total</strong><strong>{money(total / 100)}</strong></div></div>
          {stale && <p className="inline-error" role="alert">Some cart quantities exceed current availability. Adjust the cart to continue.</p>}
          {sale.isError && <p className="inline-error" role="alert">{errorText(sale.error)}</p>}
          <button className="button primary" disabled={!customer || !employee || !lines.length || stale || sale.isPending}>{sale.isPending ? 'Completing sale…' : 'Complete checkout'}</button>
        </form>
      </section>
    </div>
    {receipt && <Modal title={`Sale #${receipt.id} completed`} onClose={() => setReceipt(null)}>
      <div className="receipt dialog-body">
        <h3>Retail Shop receipt</h3><p>Sale #{receipt.id} · {String(receipt.sold_at).replace('T', ' ')}</p><p>{receipt.customer} · Served by {receipt.employee}</p>
        <Table rows={receipt.items} columns={[{ key: 'name', label: 'Product' }, { key: 'quantity' }, { key: 'total', render: row => money(row.total) }]}/>
        <div className="totals"><div><span>Subtotal</span><span>{money(receipt.subtotal)}</span></div>
          <div><span>Discount</span><span>{money(receipt.discount)}</span></div><div><strong>Paid</strong><strong>{money(receipt.total)}</strong></div></div>
        <div className="form-actions no-print"><button className="button secondary" onClick={() => window.print()}><Printer size={17}/> Print receipt</button></div>
      </div>
    </Modal>}
  </>
}
