import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Modal, PageTitle, Pill, SearchBox, Status, Table } from '../components/ui'
import { useApi } from '../hooks/queries'
import { api, errorText } from '../services/api'
import type { Row } from '../types/data'
import { matches } from '../utils/format'

export default function Inventory() {
  const cache = useQueryClient()
  const query = useApi<Row[]>('/inventory')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [selected, setSelected] = useState<Row | null>(null)
  const [notice, setNotice] = useState('')
  const replenish = useMutation({
    mutationFn: (quantity: number) => api.post(`/inventory/${selected?.id}/replenish`, { quantity }),
    onSuccess: () => { setNotice(`Stock replenished for ${selected?.name}.`); setSelected(null); void cache.invalidateQueries() },
  })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    replenish.mutate(Number(new FormData(event.currentTarget).get('quantity')))
  }
  return <>
    <PageTitle title="Inventory" description="Review stock levels and replenish products."/>
    {notice && <div className="notice" role="status">{notice}</div>}
    <section className="panel"><div className="toolbar">
      <SearchBox label="Search inventory" value={search} onChange={setSearch}/>
      <select aria-label="Stock status" value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="all">All stock levels</option><option value="low">At or below reorder level</option><option value="out">Out of stock</option>
      </select>
    </div><Status loading={query.isPending} error={query.error} retry={() => query.refetch()}/>
      {query.data && <Table rows={query.data.filter(row => matches(search, row.name, row.sku, row.category)
          && (filter === 'all' || (filter === 'out' ? Number(row.quantity) === 0 : Number(row.quantity) <= Number(row.reorder_level))))} columns={[
        { key: 'name', label: 'Product' }, { key: 'sku' }, { key: 'quantity', label: 'On hand' }, { key: 'reorder_level' },
        { key: 'status', render: row => Number(row.quantity) === 0 ? <Pill tone="bad">Out of stock</Pill>
          : Number(row.quantity) <= Number(row.reorder_level) ? <Pill tone="warn">Low stock</Pill> : <Pill tone="good">In stock</Pill> },
        { key: 'action', render: row => <button className="button secondary compact" onClick={() => { replenish.reset(); setSelected(row) }}>Replenish</button> },
      ]}/>}
    </section>
    {selected && <Modal title={`Replenish ${selected.name}`} onClose={() => { if (!replenish.isPending) setSelected(null) }}>
      <form className="dialog-body fields" onSubmit={submit}>
        <label>Units to add<input type="number" name="quantity" min={1} max={999999999} step={1} required/></label>
        {replenish.isError && <p className="inline-error" role="alert">{errorText(replenish.error)}</p>}
        <div className="form-actions"><button className="button primary" disabled={replenish.isPending}>Confirm replenishment</button></div>
      </form>
    </Modal>}
  </>
}
