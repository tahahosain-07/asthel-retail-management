import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Modal, PageTitle, SearchBox, Status, Table } from '../components/ui'
import { useApi } from '../hooks/queries'
import { api, errorText } from '../services/api'
import type { Receipt, Row } from '../types/data'
import { dateOnly, money } from '../utils/format'

const reasons = ['Wrong size', 'Changed mind', 'Damaged', 'Wrong item', 'Other']

export default function Returns() {
  const cache = useQueryClient()
  const [search, setSearch] = useState('')
  const [saleId, setSaleId] = useState('')
  const [productId, setProductId] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [reason, setReason] = useState('')
  const [resellable, setResellable] = useState(false)
  const [tab, setTab] = useState<'returns' | 'logs'>('returns')
  const [confirming, setConfirming] = useState(false)
  const [notice, setNotice] = useState('')
  const sales = useApi<Row[]>(`/sales?q=${encodeURIComponent(search)}`)
  const sale = useApi<Receipt>(`/sales/${saleId}`, Boolean(saleId))
  const list = useApi<Row[]>(tab === 'logs' ? '/returns/logs' : '/returns')
  const original = sale.data?.items.find(row => String(row.product_id) === productId)
  const remaining = Number(original?.quantity ?? 0) - Number(original?.returned ?? 0)
  const valid = Number.isInteger(Number(quantity)) && Number(quantity) > 0 && Number(quantity) <= remaining && Boolean(reason)
  const refund = Math.round(Number(original?.unit_total ?? 0) * 100) * Number(quantity) / 100
  const submitReturn = useMutation({
    mutationFn: () => api.post<Row>('/returns', {
      sale_id: Number(saleId), product_id: Number(productId), quantity: Number(quantity),
      reason, resellable: resellable ? 'Y' : 'N',
    }),
    onSuccess: response => {
      setNotice(`Return #${response.data.id} recorded. Refund ${money(response.data.refund)}.`)
      setConfirming(false); setProductId(''); setQuantity('1'); setReason(''); setResellable(false); void cache.invalidateQueries()
    },
    onError: () => { void cache.invalidateQueries() },
  })
  function confirm(event: FormEvent) {
    event.preventDefault()
    if (valid) { submitReturn.reset(); setNotice(''); setConfirming(true) }
  }
  return <>
    <PageTitle title="Returns" description="Find a completed sale, calculate the refund, and review the audit log."/>
    {notice && <div className="notice" role="status">{notice}</div>}
    <div className="work-grid">
      <section className="panel"><div className="panel-heading"><h2>Original sales</h2></div><div className="toolbar"><SearchBox label="Search by sale ID or customer" value={search} onChange={setSearch}/></div>
        <Status loading={sales.isPending} error={sales.error} retry={() => sales.refetch()}/>
        {sales.data && <div className="sale-picker"><Table rows={sales.data} columns={[
          { key: 'id', label: 'Sale' }, { key: 'customer' }, { key: 'sold_at', label: 'Date', render: row => dateOnly(row.sold_at) },
          { key: 'action', render: row => <button className="button secondary compact" aria-pressed={saleId === String(row.id)}
            onClick={() => { setSaleId(String(row.id)); setProductId(''); setQuantity('1') }}>{saleId === String(row.id) ? 'Selected' : 'Select'}</button> },
        ]}/></div>}
      </section>
      <section className="panel"><div className="panel-heading"><h2>{saleId ? `Return for sale #${saleId}` : 'New return'}</h2></div>
        <Status loading={Boolean(saleId) && sale.isPending} error={sale.error} retry={() => sale.refetch()}/>
        {!saleId && <div className="state">Select the original sale to continue.</div>}
        {sale.data && <form className="dialog-body fields" onSubmit={confirm}>
          <label>Purchased item<select required value={productId} onChange={event => { setProductId(event.target.value); setQuantity('1') }}>
            <option value="">Select an item</option>{sale.data.items.map(row => {
              const count = Number(row.quantity) - Number(row.returned)
              return <option key={row.product_id} value={row.product_id!} disabled={count <= 0}>{row.name} ({count} eligible)</option>
            })}
          </select></label>
          <label>Quantity<input type="number" required min={1} max={remaining} step={1} value={quantity} disabled={!original} onChange={event => setQuantity(event.target.value)}/></label>
          <label>Reason<select required value={reason} onChange={event => setReason(event.target.value)}><option value="">Select reason</option>
            {reasons.map(item => <option key={item}>{item}</option>)}</select></label>
          <label className="check"><input type="checkbox" checked={resellable} onChange={event => setResellable(event.target.checked)}/> Return units to sellable stock</label>
          <div className="totals"><div><strong>Refund estimate</strong><strong>{money(refund)}</strong></div></div>
          <button className="button primary" disabled={!valid}>Review return</button>
        </form>}
      </section>
    </div>
    <section className="panel"><div className="toolbar tabs">
      <button aria-pressed={tab === 'returns'} onClick={() => setTab('returns')}>Return history</button>
      <button aria-pressed={tab === 'logs'} onClick={() => setTab('logs')}>Audit log</button>
    </div><Status loading={list.isPending} error={list.error} retry={() => list.refetch()}/>
      {list.data && <Table rows={list.data} columns={tab === 'logs' ? undefined : [
        { key: 'id', label: 'Return ID' }, { key: 'sale_id' }, { key: 'product' }, { key: 'quantity' }, { key: 'reason' },
        { key: 'resellable', label: 'Restocked', render: row => row.resellable === 'Y' ? 'Yes' : 'No' },
        { key: 'refund', render: row => money(row.refund) }, { key: 'returned_at', render: row => dateOnly(row.returned_at) },
      ]}/>}
    </section>
    {confirming && <Modal title="Confirm return" onClose={() => { if (!submitReturn.isPending) setConfirming(false) }}>
      <div className="dialog-body fields"><p>Return {quantity} × {original?.name} for an estimated refund of {money(refund)}.</p>
        <p>{resellable ? 'These units will be added to stock.' : 'These units will be recorded as unsellable.'}</p>
        {submitReturn.isError && <p className="inline-error" role="alert">{errorText(submitReturn.error)}</p>}
        <div className="form-actions"><button className="button secondary" disabled={submitReturn.isPending} onClick={() => setConfirming(false)}>Cancel</button>
          <button className="button primary" disabled={!valid || submitReturn.isPending} onClick={() => submitReturn.mutate()}>{submitReturn.isPending ? 'Recording…' : 'Record return'}</button></div>
      </div>
    </Modal>}
  </>
}
