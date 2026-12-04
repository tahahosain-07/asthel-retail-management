import { useEffect, useRef, type ReactNode } from 'react'
import { AlertCircle, Inbox, LoaderCircle, Search, X } from 'lucide-react'
import { errorText } from '../services/api'
import { cell, heading } from '../utils/format'
import type { Row } from '../types/data'

export function PageTitle({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return <div className="page-heading"><div><h1>{title}</h1><p>{description}</p></div>{children}</div>
}

export function SearchBox({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return <label className="search"><Search size={17}/><input type="search" aria-label={label} placeholder={label} value={value} onChange={event => onChange(event.target.value)}/></label>
}

export function Status({ loading, error, retry }: { loading?: boolean; error?: unknown; retry?: () => void }) {
  if (loading) return <div className="state" role="status"><LoaderCircle className="spin" size={22}/> Loading from Oracle…</div>
  if (!error) return null
  return <div className="state state-error" role="alert"><AlertCircle size={22}/> <p>{errorText(error)}</p>{retry && <button className="button secondary" onClick={retry}>Try again</button>}</div>
}

export function Pill({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'good' | 'warn' | 'bad' | 'neutral' }) {
  return <span className={`pill ${tone}`}>{children}</span>
}

export type Column = { key: string; label?: string; render?: (row: Row) => ReactNode }

export function Table({ rows, columns, empty = 'No matching records.' }: { rows: Row[]; columns?: Column[]; empty?: string }) {
  if (!rows.length) return <div className="state"><Inbox size={23}/>{empty}</div>
  const fields = columns ?? Object.keys(rows[0]).map(key => ({ key } as Column))
  return <div className="table-scroll" tabIndex={0} role="region" aria-label="Data table"><table>
    <thead><tr>{fields.map(field => <th key={field.key} scope="col">{field.label ?? heading(field.key)}</th>)}</tr></thead>
    <tbody>{rows.map((row, index) => <tr key={String(row.id ?? row.return_id ?? index) + '-' + index}>
      {fields.map(field => <td key={field.key}>{field.render ? field.render(row) : cell(row[field.key])}</td>)}
    </tr>)}</tbody>
  </table></div>
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} aria-label={title} onCancel={event => { event.preventDefault(); onClose() }}>
    <div className="dialog-header"><h2>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={20}/></button></div>
    {children}
  </dialog>
}
