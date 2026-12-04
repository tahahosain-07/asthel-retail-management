import { useState } from 'react'
import { Database, Play } from 'lucide-react'
import { PageTitle, Status, Table } from '../components/ui'
import { useApi } from '../hooks/queries'
import type { Report, ReportResult } from '../types/data'

export default function Reports() {
  const catalog = useApi<Report[]>('/reports')
  const [active, setActive] = useState('')
  const selected = catalog.data?.find(report => report.id === active) ?? catalog.data?.[0]
  const query = useApi<ReportResult>(`/reports/${selected?.id ?? ''}`, false)
  return <>
    <PageTitle title="Database reports" description="Run the project's Oracle queries and inspect their results."/>
    <Status loading={catalog.isPending} error={catalog.error} retry={() => catalog.refetch()}/>
    {selected && <div className="report-grid">
      <nav aria-label="Reports" className="panel report-nav">{catalog.data?.map(report =>
        <button key={report.id} aria-pressed={report.id === selected.id} onClick={() => setActive(report.id)}><Database size={17}/>{report.title}</button>
      )}</nav>
      <section className="panel report-panel">
        <div className="panel-heading report-header"><div><h2>{selected.title}</h2><p>{selected.description}</p></div>
          <button className="button primary" onClick={() => query.refetch()} disabled={query.isFetching}><Play size={16}/>{query.data ? 'Refresh query' : 'Run query'}</button>
        </div>
        <pre aria-label="Executed SQL"><code>{selected.sql}</code></pre>
        <Status loading={query.isFetching} error={query.error} retry={() => query.refetch()}/>
        {query.data && <><p className="result-count" role="status">{query.data.count} result{query.data.count === 1 ? '' : 's'}</p><Table rows={query.data.rows}/></>}
      </section>
    </div>}
  </>
}
