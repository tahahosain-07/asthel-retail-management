import { useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Bookmark, Database, Download, History, Layers, Play, Trash2 } from 'lucide-react'
import { PageTitle, Status } from '../components/ui'
import { useApi } from '../hooks/queries'
import { api, errorText } from '../services/api'

type Schema = { owner: string; objects: { name: string; kind: string; columns: { name: string; type: string }[] }[]; metadata: Record<string, string[]> }
type Result = { columns: string[]; rows: (string | null)[][]; count: number; elapsed_ms: number; truncated: boolean }
type Outcome = { sql: string; result?: Result; error?: string }
type Saved = { name: string; sql: string }
type Mode = 'query' | 'selected' | 'batch'

const historyKey = 'asthel.data-explorer.history'
const savedKey = 'asthel.data-explorer.saved'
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

function loadSaved(): Saved[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(savedKey) ?? '[]')
    return Array.isArray(stored) ? stored.filter((item): item is Saved =>
      typeof item?.name === 'string' && typeof item?.sql === 'string').slice(0, 30) : []
  } catch { return [] }
}

function completeSql(sql: string, caret: number, schema?: Schema) {
  const before = sql.slice(0, caret)
  const match = before.match(/(?:([\w$#]+)\.)?([\w$#]*)$/)
  const qualifier = match?.[1]?.toUpperCase()
  const prefix = match?.[2] ?? ''
  const start = caret - prefix.length
  const end = caret + (sql.slice(caret).match(/^[\w$#]*/)?.[0].length ?? 0)
  const objects = new Map([
    ...Object.entries(schema?.metadata ?? {}),
    ...(schema?.objects ?? []).map(object => [object.name, object.columns.map(column => column.name)] as const),
  ])
  const sources = [...sql.matchAll(/\b(?:FROM|JOIN)\s+(?:RETAIL_APP\.)?([\w$#]+)(?:\s+(?:AS\s+)?(?!(?:WHERE|JOIN|LEFT|RIGHT|FULL|INNER|CROSS|ON|GROUP|HAVING|ORDER|UNION|MINUS|INTERSECT|CONNECT|START)\b)([\w$#]+))?/gi)]
  const relation = qualifier && (sources.find(source => source[2]?.toUpperCase() === qualifier)?.[1].toUpperCase() ?? qualifier)
  const afterFrom = /\b(?:FROM|JOIN)\s+(?:RETAIL_APP\.)?$/i.test(before.slice(0, start))
  const columns = sources.length ? sources.flatMap(source => objects.get(source[1].toUpperCase()) ?? []) : [...objects.values()].flat()
  const candidates = afterFrom ? [...objects.keys()] : relation ? objects.get(relation) ?? [] : [...columns, ...objects.keys()]
  const names = [...new Set(candidates)].filter(name => name.startsWith(prefix.toUpperCase())).sort().slice(0, 10)
  return { start, end, names }
}

function downloadCsv(result: Result, index: number) {
  const csvCell = (value: string | null) => {
    let text = value ?? ''
    if (/^(?:\s*[=+@-]|[\t\r\n])/.test(text) && !/^-?\d+(?:\.\d+)?$/.test(text)) text = "'" + text
    return '"' + text.replaceAll('"', '""') + '"'
  }
  const csv = [result.columns, ...result.rows].map(row => row.map(csvCell).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `data-explorer-result-${index + 1}.csv`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function DataExplorer() {
  const [sql, setSql] = useState('')
  const [history, setHistory] = useState(loadHistory)
  const [saved, setSaved] = useState(loadSaved)
  const [saveName, setSaveName] = useState('')
  const [saving, setSaving] = useState(false)
  const [storageError, setStorageError] = useState('')
  const [selection, setSelection] = useState({ start: 0, end: 0 })
  const [completion, setCompletion] = useState<number | null>(null)
  const [active, setActive] = useState(0)
  const editor = useRef<HTMLTextAreaElement>(null)
  const code = useRef<HTMLPreElement>(null)
  const gutter = useRef<HTMLDivElement>(null)
  const schema = useApi<Schema>('/explorer/schema')
  const query = useMutation({
    mutationFn: async ({ statement, mode }: { statement: string; mode: Mode }): Promise<Outcome[]> => {
      if (mode === 'batch') {
        const { data } = await api.post<{ results: Outcome[] }>('/explorer/batch', { sql: statement }, { timeout: 120000 })
        return data.results
      }
      const { data } = await api.post<Result>('/explorer/query', { sql: statement })
      return [{ sql: statement, result: data }]
    },
    onSuccess: results => remember(results.map(result => result.sql)),
    onError: (_, { statement, mode }) => { if (mode !== 'batch') remember([statement]) },
  })

  function persist(key: string, value: string[] | Saved[]) {
    try {
      if (value.length) localStorage.setItem(key, JSON.stringify(value))
      else localStorage.removeItem(key)
      setStorageError('')
    } catch { setStorageError('Browser storage is unavailable. Changes may be lost when you reload.') }
  }

  function remember(statements: string[]) {
    const next = [...new Set([...statements.slice().reverse(), ...history])].slice(0, 20)
    setHistory(next)
    persist(historyKey, next)
  }

  function run(mode: Mode) {
    const statement = (mode === 'selected' ? sql.slice(selection.start, selection.end) : sql).trim()
    if (!statement || query.isPending || !schema.isSuccess) return
    setActive(0)
    setCompletion(null)
    query.mutate({ statement, mode })
  }

  function load(statement: string, caret = 0) {
    setSql(statement)
    setCompletion(null)
    setSelection({ start: caret, end: caret })
    requestAnimationFrame(() => {
      editor.current?.focus()
      editor.current?.setSelectionRange(caret, caret)
    })
  }

  function updateSaved(next: Saved[]) {
    setSaved(next)
    persist(savedKey, next)
  }

  const suggestions = completion !== null && selection.start === selection.end
    ? completeSql(sql, selection.start, schema.data) : undefined
  const names = suggestions?.names ?? []
  const suggestionIndex = Math.min(completion ?? 0, names.length - 1)
  function accept(name: string) {
    if (!suggestions) return
    const next = sql.slice(0, suggestions.start) + name + sql.slice(suggestions.end)
    if (next.length <= 16000) load(next, suggestions.start + name.length)
  }

  const outcomes = query.data ?? []
  const outcome = outcomes[active]
  const result = outcome?.result
  const hasSelection = Boolean(sql.slice(selection.start, selection.end).trim())
  const cannotRun = !sql.trim() || query.isPending || !schema.isSuccess

  return <>
    <PageTitle title="Data Explorer" description="Query retail data and inspect the Oracle catalog."/>
    <div className="report-grid explorer-grid">
      <aside className="panel explorer-schema" aria-label="Schema Explorer">
        <div className="panel-heading explorer-schema-heading"><Database size={18}/><div><h2>Schema Explorer</h2>{schema.data && <p>{schema.data.owner}</p>}</div></div>
        <Status loading={schema.isPending} error={schema.error} retry={() => schema.refetch()}/>
        {schema.data?.objects.map(object => <details key={object.name}>
          <summary>{object.name}<small>{object.kind}</small></summary>
          <ul>{object.columns.map(column => <li key={column.name}>{column.name}<small>{column.type}</small></li>)}</ul>
          <button className="button secondary" onClick={() => load(`SELECT * FROM ${object.name};`)}>Open in editor</button>
        </details>)}
        {schema.data?.metadata && <details className="explorer-metadata">
          <summary>Oracle metadata</summary>
          <ul>{Object.keys(schema.data.metadata).map(name => <li key={name}>
            <button onClick={() => load(`SELECT * FROM ${name};`)}>{name}</button>
          </li>)}</ul>
        </details>}
      </aside>
      <div className="explorer-work">
        <section className="panel explorer-editor-panel">
          <div className="panel-heading explorer-editor-heading">
            <div><h2>SQL Editor</h2><p>Oracle 10g · Read only</p></div>
            <div className="explorer-actions">
              <button className="button secondary" disabled={cannotRun || !hasSelection} onClick={() => run('selected')}>Run Selected</button>
              <button className="button secondary" disabled={cannotRun} onClick={() => run('batch')}><Layers size={15}/>Run All</button>
              <button className="button primary explorer-run" disabled={cannotRun} onClick={() => run('query')}><Play size={15}/>{query.isPending ? 'Running…' : 'Run Query'}</button>
            </div>
          </div>
          <div className="sql-editor">
            <div className="sql-gutter" ref={gutter} aria-hidden="true">{sql.split('\n').map((_, index) => <div key={index}>{index + 1}</div>)}</div>
            <div className="sql-input">
              <pre ref={code} aria-hidden="true">{highlight(sql)}</pre>
              <textarea ref={editor} aria-label="Oracle SQL" value={sql} maxLength={16000} wrap="off" spellCheck={false}
                aria-autocomplete="list" aria-controls={names.length ? 'explorer-completions' : undefined}
                aria-activedescendant={names.length ? `explorer-completion-${suggestionIndex}` : undefined}
                onChange={event => {
                  const { value, selectionStart: start, selectionEnd: end } = event.currentTarget
                  setSql(value)
                  setSelection({ start, end })
                  setCompletion(/[\w$#.]$/.test(value.slice(0, start)) ? 0 : null)
                }}
                onSelect={event => setSelection({ start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd })}
                onBlur={() => setCompletion(null)}
                onScroll={event => {
                  if (code.current) { code.current.scrollTop = event.currentTarget.scrollTop; code.current.scrollLeft = event.currentTarget.scrollLeft }
                  if (gutter.current) gutter.current.scrollTop = event.currentTarget.scrollTop
                }}
                onKeyDown={event => {
                  if (event.ctrlKey && event.key === 'Enter') {
                    event.preventDefault()
                    run(event.shiftKey ? 'batch' : hasSelection ? 'selected' : 'query')
                  } else if (event.ctrlKey && event.code === 'Space') {
                    event.preventDefault()
                    setCompletion(0)
                  } else if (event.key === 'Escape') {
                    setCompletion(null)
                  } else if (names.length && !event.shiftKey && ['ArrowDown', 'ArrowUp', 'Tab', 'Enter'].includes(event.key)) {
                    event.preventDefault()
                    if (event.key === 'Tab' || event.key === 'Enter') accept(names[suggestionIndex])
                    else setCompletion((suggestionIndex + (event.key === 'ArrowDown' ? 1 : -1) + names.length) % names.length)
                  }
                }}/>
              {!!names.length && <ul id="explorer-completions" aria-label="SQL suggestions" role="listbox" className="explorer-completions">
                {names.map((name, index) => <li key={name} id={`explorer-completion-${index}`} role="option"
                  aria-selected={index === suggestionIndex} onMouseDown={event => event.preventDefault()} onClick={() => accept(name)}>{name}</li>)}
              </ul>}
            </div>
          </div>
          <div className="explorer-editor-footer">
            <span>Ctrl + Enter to run · Ctrl + Space for suggestions</span>
            <div className="explorer-actions">
              <button className="button secondary" disabled={!sql.trim()} onClick={() => setSaving(!saving)}><Bookmark size={15}/>Save Query</button>
              <button className="button secondary" disabled={query.isPending} onClick={() => { load(''); query.reset() }}>Clear</button>
            </div>
          </div>
          {saving && <form className="explorer-save" onSubmit={event => {
            event.preventDefault()
            const name = saveName.trim()
            if (!name || !sql.trim()) return
            updateSaved([{ name, sql: sql.trim() }, ...saved.filter(entry => entry.name !== name)].slice(0, 30))
            setSaveName('')
            setSaving(false)
          }}>
            <label>Query name<input required maxLength={60} value={saveName} onChange={event => setSaveName(event.target.value)}/></label>
            <button className="button primary" type="submit">Save</button>
            <button className="button secondary" type="button" onClick={() => setSaving(false)}>Cancel</button>
          </form>}
          {query.isPending && <p className="explorer-error" role="status">Executing read-only SQL…</p>}
          {query.isError && <p className="inline-error explorer-error" role="alert">{errorText(query.error)}</p>}
          {storageError && <p className="inline-error explorer-error" role="alert">{storageError}</p>}
        </section>
        {outcome && <section className="panel explorer-results">
          <div className="panel-heading explorer-editor-heading">
            <div><h2>Results</h2>{result && <p role="status">{result.count} rows returned · {result.elapsed_ms} ms{result.truncated && ' · Limited to the first 500 rows'}</p>}</div>
            {result && <button className="button secondary" onClick={() => downloadCsv(result, active)}><Download size={16}/>Export CSV</button>}
          </div>
          <div className="explorer-result-tabs" role="tablist" aria-label="Query results">
            {outcomes.map((item, index) => <button key={index} id={`result-tab-${index}`} type="button" role="tab"
              aria-selected={active === index} aria-controls="explorer-result" tabIndex={active === index ? 0 : -1}
              title={item.sql} onClick={() => setActive(index)} onKeyDown={event => {
                const offset = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
                if (!offset) return
                event.preventDefault()
                const next = (index + offset + outcomes.length) % outcomes.length
                setActive(next)
                document.getElementById(`result-tab-${next}`)?.focus()
              }}>Result {index + 1}{item.error ? ' · Error' : ''}</button>)}
          </div>
          <div id="explorer-result" role="tabpanel" aria-labelledby={`result-tab-${active}`} tabIndex={0}>
            {outcome.error && <p className="inline-error explorer-error" role="alert">{outcome.error}</p>}
            {result && <div className="table-wrap"><table><thead><tr>{result.columns.map((name, index) => <th key={index} scope="col">{name}</th>)}</tr></thead>
              <tbody>{result.rows.map((row, index) => <tr key={index}>{row.map((value, column) => <td key={column}>{value ?? '—'}</td>)}</tr>)}</tbody>
            </table></div>}
          </div>
        </section>}
        <div className="explorer-library">
          <section className="panel explorer-history">
            <div className="panel-heading explorer-editor-heading"><h2><History size={16}/>Query History</h2>
              <button className="button secondary" disabled={!history.length || query.isPending} onClick={() => { setHistory([]); persist(historyKey, []) }}>Clear History</button>
            </div>
            {history.map(statement => <button className="explorer-library-entry" key={statement} title={statement} onClick={() => load(statement)}>{statement}</button>)}
            {!history.length && <p>No recent queries.</p>}
          </section>
          <section className="panel explorer-history">
            <div className="panel-heading explorer-editor-heading"><h2><Bookmark size={16}/>Saved Queries</h2></div>
            {saved.map(entry => <div key={entry.name} className="explorer-saved-row">
              <button className="explorer-library-entry" title={entry.sql} onClick={() => load(entry.sql)}>{entry.name}</button>
              <button className="explorer-remove" aria-label={`Delete saved query ${entry.name}`} onClick={() => updateSaved(saved.filter(item => item.name !== entry.name))}><Trash2 size={15}/></button>
            </div>)}
            {!saved.length && <p>No saved queries.</p>}
          </section>
        </div>
      </div>
    </div>
  </>
}
