import { useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Download, Play } from 'lucide-react'
import { PageTitle, Status } from '../components/ui'
import { useApi } from '../hooks/queries'
import { api, errorText } from '../services/api'

type Schema = { owner: string; objects: { name: string; kind: string; columns: { name: string; type: string }[] }[] }
type Result = { columns: string[]; rows: (string | null)[][]; count: number; elapsed_ms: number; truncated: boolean }

const historyKey = 'asthel.data-explorer.history'
const tokens = /(--[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|('(?:''|[^'])*(?:'|$))|\b(SELECT|FROM|WHERE|DISTINCT|AS|WITH|JOIN|INNER|LEFT|RIGHT|FULL|OUTER|CROSS|ON|GROUP|BY|ORDER|HAVING|AND|OR|NOT|NULL|IS|IN|BETWEEN|LIKE|ASC|DESC|UNION|ALL|INTERSECT|MINUS|CASE|WHEN|THEN|ELSE|END|OVER|PARTITION)\b|\b(\d+(?:\.\d+)?)\b/gi

function highlight(sql: string) {
  const parts = []
  let end = 0
  for (const match of sql.matchAll(tokens)) {
    parts.push(sql.slice(end, match.index))
    const color = match[1] ? 'comment' : match[2] ? 'literal' : match[3] ? 'keyword' : 'number'
    parts.push(<span key={match.index} className={`sql-${color}`}>{match[0]}</span>)
    end = match.index + match[0].length
  }
  parts.push(sql.slice(end), '\n')
  return parts
}

function loadHistory(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(historyKey) ?? '[]')
    return Array.isArray(stored) ? stored.filter((entry): entry is string => typeof entry === 'string').slice(0, 20) : []
  } catch { return [] }
}

function downloadCsv(result: Result) {
  const csvCell = (value: string | null) => {
    let text = value ?? ''
    if (/^(?:\s*[=+@-]|[\t\r\n])/.test(text) && !/^-?\d+(?:\.\d+)?$/.test(text)) text = "'" + text
    return '"' + text.replaceAll('"', '""') + '"'
  }
  const csv = [result.columns, ...result.rows].map(row => row.map(csvCell).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'data-explorer.csv'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function DataExplorer() {
  const [sql, setSql] = useState('')
  const [history, setHistory] = useState(loadHistory)
  const editor = useRef<HTMLTextAreaElement>(null)
  const code = useRef<HTMLPreElement>(null)
  const gutter = useRef<HTMLDivElement>(null)
  const schema = useApi<Schema>('/explorer/schema')
  const query = useMutation({ mutationFn: async (statement: string) => (await api.post<Result>('/explorer/query', { sql: statement })).data })

  function run() {
    const statement = sql.trim()
    if (!statement || query.isPending || !schema.isSuccess) return
    const next = [statement, ...history.filter(item => item !== statement)].slice(0, 20)
    setHistory(next)
    try { localStorage.setItem(historyKey, JSON.stringify(next)) } catch { /* History is still available for this visit. */ }
    query.mutate(statement)
  }

  function load(statement: string) {
    setSql(statement)
    editor.current?.focus()
  }

  return <>
    <PageTitle title="Data Explorer" description="Explore, analyze and retrieve business data."/>
    <div className="report-grid">
      <aside className="panel explorer-schema" aria-label="Schema Explorer">
        <div className="panel-heading"><h2>Schema Explorer</h2>{schema.data && <p>{schema.data.owner}</p>}</div>
        <Status loading={schema.isPending} error={schema.error} retry={() => schema.refetch()}/>
        {schema.data?.objects.map(object => <details key={object.name}>
          <summary>{object.name}<small>{object.kind}</small></summary>
          <ul>{object.columns.map(column => <li key={column.name}>{column.name}<small>{column.type}</small></li>)}</ul>
          <button className="button secondary" onClick={() => load(`SELECT * FROM ${object.name}`)}>Open in editor</button>
        </details>)}
      </aside>
      <div className="explorer-work">
        <section className="panel">
          <div className="panel-heading report-header">
            <div><h2>SQL Editor</h2><p>Read-only Oracle SQL · Ctrl + Enter to run</p></div>
            <div className="explorer-actions">
              <button className="button secondary" disabled={query.isPending} onClick={() => { load(''); query.reset() }}>Clear</button>
              <button className="button primary" disabled={!sql.trim() || query.isPending || !schema.isSuccess} onClick={run}><Play size={16}/>{query.isPending ? 'Running…' : 'Run Query'}</button>
            </div>
          </div>
          <div className="sql-editor">
            <div className="sql-gutter" ref={gutter} aria-hidden="true">{sql.split('\n').map((_, index) => <div key={index}>{index + 1}</div>)}</div>
            <div className="sql-input">
              <pre ref={code} aria-hidden="true">{highlight(sql)}</pre>
              <textarea ref={editor} aria-label="Oracle SQL" value={sql} maxLength={16000} wrap="off" spellCheck={false}
                onChange={event => setSql(event.target.value)}
                onScroll={event => {
                  if (code.current) { code.current.scrollTop = event.currentTarget.scrollTop; code.current.scrollLeft = event.currentTarget.scrollLeft }
                  if (gutter.current) gutter.current.scrollTop = event.currentTarget.scrollTop
                }}
                onKeyDown={event => { if (event.ctrlKey && event.key === 'Enter') { event.preventDefault(); run() } }}/>
            </div>
          </div>
          {query.isError && <p className="inline-error explorer-error" role="alert">{errorText(query.error)}</p>}
        </section>
        {query.data && <section className="panel">
          <div className="panel-heading report-header">
            <div><h2>Results</h2><p role="status">{query.data.count} rows returned · {query.data.elapsed_ms} ms{query.data.truncated && ' · Limited to the first 500 rows'}</p></div>
            <button className="button secondary" onClick={() => downloadCsv(query.data)}><Download size={16}/>Export CSV</button>
          </div>
          <div className="table-wrap"><table><thead><tr>{query.data.columns.map((name, index) => <th key={index} scope="col">{name}</th>)}</tr></thead>
            <tbody>{query.data.rows.map((row, index) => <tr key={index}>{row.map((value, column) => <td key={column}>{value ?? '—'}</td>)}</tr>)}</tbody>
          </table></div>
        </section>}
        {history.length > 0 && <section className="panel explorer-history">
          <div className="panel-heading"><h2>Query History</h2></div>
          {history.map(statement => <button key={statement} title={statement} onClick={() => load(statement)}>{statement}</button>)}
        </section>}
      </div>
    </div>
  </>
}
