import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, ArrowUpRight, Check, ChevronRight, ClipboardCopy, FileText, Files, GitCompareArrows, Plus, Search, Trash2, Upload } from 'lucide-react'
import { WorkspaceBar } from './components/expediente/WorkspaceBar'
import { ACTIVE_CASE, initializeWorkspace, listWorkspaceCases, readDraft, writeDraft, WORKSPACE_KEY, workspaceChange } from './lib/expediente/workspace'
import { StrategyEditor } from './components/StrategyEditor'
import { generateVariants, type SearchOperator, type SearchVariant } from './utils/queryBuilder'
import { blankConcept, loadStrategy, readStrategyDraft, validateConcepts, type SearchConcept } from './utils/strategy'

const SemanticCompare = lazy(() => import('./components/SemanticCompare').then(module => ({ default: module.SemanticCompare })))
const Expediente = lazy(() => import('./components/expediente/Expediente').then(module => ({ default: module.Expediente })))

const tabs = [
  { id: 'busquedas', label: 'Búsquedas', icon: Search },
  { id: 'comparacion', label: 'Comparación', icon: GitCompareArrows },
  { id: 'documentos', label: 'Mi entrega', icon: FileText },
  { id: 'pares', label: 'Pares', icon: Files },
] as const

type Tab = (typeof tabs)[number]['id']
type Engine = 'espacenet' | 'wipo'

function QueryRow({ variant, index, engine, copied, onCopy }: {
  variant: SearchVariant
  index: number
  engine: Engine
  copied: string | null
  onCopy: (query: string, key: string) => void
}) {
  const wipo = engine === 'wipo'
  const query = wipo ? variant.wipo_query : variant.query
  const key = `${engine}-${index}-${query}`
  return (
    <li className="grid min-w-0 gap-2 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-4">
      <div className="min-w-0">
        <div className="pc-query-heading">
          <div className="pc-query-label"><span className="pc-query-number">{String(index + 1).padStart(2, '0')}</span><h4>{variant.name}</h4></div>
          <span className="pc-pill">{variant.text_concepts} {variant.text_concepts === 1 ? 'concepto' : 'conceptos'}</span>
        </div>
        <p className="pc-muted mt-1 break-words">{variant.included}</p>
        {variant.omitted && <p className="pc-muted mt-1 break-words"><strong>Omite:</strong> {variant.omitted}</p>}
      </div>
      <div className="pc-query-actions sm:justify-end sm:self-start">
        <button type="button" className="pc-button" disabled={!query}
          aria-label={`${copied === key ? 'Copiada' : 'Copiar consulta'} ${index + 1}`} onClick={() => onCopy(query, key)}>
          {copied === key ? <Check size={16} aria-hidden="true" /> : <ClipboardCopy size={16} aria-hidden="true" />}
          {copied === key ? 'Copiado' : 'Copiar'}
        </button>
        {query && <a href={wipo ? variant.wipo_url : variant.url} target="_blank" rel="noopener noreferrer" className="pc-button pc-primary"
          aria-label={`${wipo ? 'Abrir PATENTSCOPE para la consulta' : 'Buscar en Espacenet la consulta'} ${index + 1}`}>
          {wipo ? 'Abrir PATENTSCOPE' : 'Buscar en Espacenet'} <ArrowUpRight size={16} aria-hidden="true" />
        </a>}
      </div>
      {query
        ? <pre className="pc-query-code my-0! max-h-none! sm:col-span-2">{query}</pre>
        : <p className="pc-message pc-warning sm:col-span-2">{variant.note}</p>}
    </li>
  )
}

const pending = <p className="pc-empty" role="status">Cargando espacio de trabajo…</p>

export default function App() {
  const [scope, setScope] = useState(() => {
    try { return { id: initializeWorkspace(localStorage), version: 0 } } catch { return { id: '', version: 0 } }
  })
  function selectCase(id: string, openOffice = false) {
    localStorage.setItem(ACTIVE_CASE,id)
    if (openOffice) window.history.replaceState(window.history.state, '', '#entrega')
    setScope(previous => ({ id, version: previous.version + 1 }))
  }
  return <Workbench key={scope.id + ':' + scope.version} caseId={scope.id} onSelectCase={selectCase} />
}
function Workbench({ caseId, onSelectCase }: {caseId: string; onSelectCase: (id: string, openOffice?: boolean) => void}) {
  const [cases,setCases] = useState(() => { try { return listWorkspaceCases(localStorage) } catch { return [] } })
  function refreshCases() { try { setCases(listWorkspaceCases(localStorage)) } catch { /* current list stays available */ } }
  useEffect(() => {
    const refresh = () => { try { setCases(listWorkspaceCases(localStorage)) } catch { /* storage unavailable */ } }
    const external = (e: StorageEvent) => { if (!e.key || e.key.startsWith(WORKSPACE_KEY)) refresh() }
    window.addEventListener(workspaceChange,refresh)
    window.addEventListener('storage',external)
    return () => { window.removeEventListener(workspaceChange,refresh); window.removeEventListener('storage',external) }
  }, [])
  const record = cases.find(value => value.id === caseId)
  const [storedOptions] = useState(() => {
    try {
      const raw = JSON.parse(readDraft(localStorage,caseId,'searchOptions') || '{}') as Record<string, unknown>
      return { operator: raw.operator === '=' ? '=' as const : 'any' as const,
        engine: raw.engine === 'wipo' ? 'wipo' as const : 'espacenet' as const,
        query: typeof raw.query === 'string' ? raw.query.slice(0,2000) : '' }
    } catch { return { operator:'any' as const, engine:'espacenet' as const, query:'' } }
  })

  const [initialTab] = useState<Tab>(() => window.location.hash === '#entrega' ? 'documentos' : window.location.hash === '#comparacion' ? 'comparacion' : 'busquedas')
  const [activeTab, setActiveTab] = useState<Tab>(initialTab)
  const [visited, setVisited] = useState<Set<Tab>>(() => new Set(['busquedas', initialTab]))
  const [concepts, setConcepts] = useState<SearchConcept[]>(() => {
    try { return readStrategyDraft(readDraft(localStorage,caseId,'strategy')) }
    catch { return [] }
  })
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [operator, setOperator] = useState<SearchOperator>(storedOptions.operator)
  const [engine, setEngine] = useState<Engine>(storedOptions.engine)
  const [quickQuery, setQuickQuery] = useState(storedOptions.query)
  const [copied, setCopied] = useState<string | null>(null)
  const [storageUnavailable, setStorageUnavailable] = useState(false)
  const importControl = useRef<HTMLInputElement>(null)
  const revision = useRef(0)
  const [optionsFailure, setOptionsFailure] = useState(false)
  useEffect(() => {
    if (!caseId) return
    try {
      writeDraft(localStorage,caseId,'searchOptions',JSON.stringify({ operator, engine, query:quickQuery }))
      queueMicrotask(() => setOptionsFailure(false))
    } catch { queueMicrotask(() => setOptionsFailure(true)) }
  },[caseId,operator,engine,quickQuery])

  const validationError = useMemo(() => validateConcepts(concepts), [concepts])
  const variants = useMemo(
    () => validationError ? [] : generateVariants(
      concepts.map(c => ({ ...c, terms: c.terms.map(t => t.trim()).filter(Boolean) })), operator
    ),
    [concepts, operator, validationError],
  )

  function selectTab(tab: Tab) {
    setActiveTab(tab)
    const url = new URL(window.location.href)
    if (tab === 'documentos') url.hash = 'entrega'
    else if (tab === 'comparacion') url.hash = 'comparacion'
    else if (url.hash === '#entrega' || url.hash === '#comparacion') url.hash = ''
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url)
    setVisited(previous => previous.has(tab) ? previous : new Set([...previous, tab]))
  }

  function updateConcepts(next: SearchConcept[]) {
    revision.current += 1
    setConcepts(next)
    setCopied(null)
    try {
      writeDraft(localStorage,caseId,'strategy',JSON.stringify(next))
      setStorageUnavailable(false)
    } catch {
      setStorageUnavailable(true)
    }
  }

  async function importExcel(file: File) {
    if (concepts.length && !window.confirm('¿Reemplazar la estrategia actual por el archivo? Puedes exportarla primero para conservarla.')) return
    setLoading(true)
    setError('')
    const expected = revision.current
    try {
      const loaded = await loadStrategy(file)
      if (expected !== revision.current) {
        setError('La estrategia cambió durante la importación. Se conservó tu versión; vuelve a elegir el archivo si quieres reemplazarla.')
        return
      }
      updateConcepts(loaded)
      setFileName(file.name)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo importar el archivo.')
    } finally {
      setLoading(false)
    }
  }

  async function copyQuery(query: string, key: string) {
    try {
      await navigator.clipboard.writeText(query)
      setCopied(key)
      setError('')
    } catch {
      setError('No se pudo copiar la consulta. Puedes seleccionar su texto y copiarlo manualmente.')
    }
  }

  return (
    <div className="pc-app bg-[#f6f7ef] text-[#283523] [--pc-ink:#283523] [--pc-muted:#53604b] [--pc-accent:#40592e] [--pc-dark:#2b4223] [--pc-outline:#b8c39e] [--pc-border:#d9dfca] [--pc-soft:#eef2d9] [--pc-surface:#fffef9]">
      <a className="pc-skip" href="#comparador-contenido">Saltar al contenido</a>
      <header className="pc-header">
        <div className="pc-wrap pc-header-layout">
          <div className="pc-brand">
            <span className="pc-brand-mark" style={{ background: 'transparent' }}><img src="/logo-platano.png" alt="" width={40} height={40} /></span>
            <div><h1>Comparador de Patentes</h1><p>Búsqueda y examen documental</p></div>
          </div>
          <nav aria-label="Áreas de trabajo" className="pc-nav">
            {tabs.map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" onClick={() => selectTab(id)} aria-pressed={activeTab === id}
                className="pc-nav-button"><Icon size={18} aria-hidden="true" /><span>{label}</span></button>
            ))}
          </nav>
        </div>
      </header>

      <main id="comparador-contenido" tabIndex={-1} className="pc-wrap pc-main">
        {record ? <WorkspaceBar record={record} cases={cases} onSelect={onSelectCase} refresh={refreshCases} /> : <p className="pc-message pc-warning" role="alert">No se pudo abrir el guardado local. No cierres esta página sin respaldar tu trabajo.</p>}
        {optionsFailure && <p className="pc-message pc-warning" role="alert">No se pudieron guardar la consulta rápida ni sus opciones.</p>}
        <section hidden={activeTab !== 'busquedas'} aria-labelledby="search-title">
          <div className="mx-auto max-w-[56rem]">
            <div className="pc-panel">
              <h2 id="search-title" className="mb-2 text-base font-bold tracking-tight">Buscar patentes</h2>
              <form className="flex flex-wrap gap-2 sm:flex-nowrap" action="https://worldwide.espacenet.com/patent/search" target="_blank" rel="noopener noreferrer" onSubmit={event => { if (!quickQuery.trim()) event.preventDefault() }}>
                <input name="q" className="pc-input flex-1 text-sm" aria-label="Consulta rápida de Espacenet" placeholder="Palabras clave, número de publicación o consulta avanzada" autoComplete="off" maxLength={2000} value={quickQuery} onChange={event => setQuickQuery(event.target.value)} />
                <button type="submit" className="pc-button pc-primary shrink-0" disabled={!quickQuery.trim()}><Search size={16} aria-hidden="true" /> Buscar en Espacenet</button>
              </form>
            </div>
            <button type="button" onClick={() => selectTab('documentos')} className="mt-3 flex min-h-14 w-full items-center gap-3 rounded-xl border border-[#ced8a5] bg-linear-to-r from-[#eef2d6] to-[#f6f2dc] px-3 py-2 text-left text-[#2b4223] transition-colors hover:border-[#7b9055] sm:px-4">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#dce6b9]"><FileText size={20} aria-hidden="true" /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-bold">Preparar mi entrega</span><span className="block text-xs text-[#53604b]">Estrategia, novedad, oficio e informe</span></span>
              <ArrowUpRight size={19} className="shrink-0" aria-hidden="true" />
            </button>
            <details className="my-3 rounded-xl border border-[var(--pc-border)] bg-white group/strategy">
              <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-3 text-sm font-bold [&::-webkit-details-marker]:hidden">
                <ChevronRight size={17} className="shrink-0 group-open/strategy:rotate-90" aria-hidden="true" />
                Estrategia avanzada
                <span className="pc-pill ml-auto">{concepts.length} {concepts.length === 1 ? 'concepto' : 'conceptos'}</span>
              </summary>
              <div className="border-t border-[var(--pc-border)] p-3">
          <div className="pc-intro">
            <div className="pc-intro-actions">
              <button type="button" className="pc-button"
                onClick={() => {
                  if (concepts.length && !window.confirm('¿Crear una estrategia nueva? Puedes exportar la actual antes de reemplazarla.')) return
                  updateConcepts([blankConcept()])
                  setFileName('')
                  setError('')
                }}><Plus size={16} aria-hidden="true" /> Estrategia nueva</button>
              <button type="button" className="pc-button" disabled={loading} onClick={() => importControl.current?.click()}>
                <Upload size={16} aria-hidden="true" /> {loading ? 'Leyendo archivo…' : 'Importar estrategia'}
              </button>
              <input ref={importControl} type="file" accept=".xlsx,.csv,.tsv" hidden aria-label="Importar XLSX, CSV o TSV"
                onChange={event => {
                  const file = event.target.files?.[0]
                  if (file) void importExcel(file)
                  event.target.value = ''
                }} />
              {concepts.length > 0 && <button type="button" className="pc-icon pc-danger" title="Vaciar estrategia" aria-label="Vaciar estrategia" onClick={() => {
                if (window.confirm('¿Vaciar toda la estrategia?')) { updateConcepts([]); setFileName(''); setError('') }
              }}><Trash2 size={17} aria-hidden="true" /></button>}
            </div>
          </div>
          <p className="pc-draft-status" role="status">
            {storageUnavailable ? 'No se pudo guardar en este navegador. Exporta la estrategia antes de salir.' : (concepts.length ? 'Borrador en este navegador' : 'Importación: XLSX, CSV o TSV')}
            {fileName && <span> · {fileName}</span>}
          </p>
          {error && <p role="alert" className="pc-message pc-error"><AlertCircle size={18} aria-hidden="true" /> {error}</p>}
          {validationError && <p className="pc-message pc-warning" role="status"><AlertCircle size={18} aria-hidden="true" /> {validationError} Corrígelo para generar consultas.</p>}
          <div className="grid min-w-0 gap-3">
            <StrategyEditor concepts={concepts} onChange={updateConcepts} onError={setError} />
            <section className="pc-panel pc-results" aria-labelledby="queries-title">
              <header className="pc-panel-heading">
                <div><p className="pc-kicker">02 · Consultar</p><h3 id="queries-title">Consultas generadas</h3></div>
                {variants.length > 0 && <button type="button" className="pc-button" onClick={() => selectTab('comparacion')}>Buscar reivindicaciones parecidas <ArrowUpRight size={15} aria-hidden="true" /></button>}

                <span className="pc-pill" aria-live="polite">{variants.length} {variants.length === 1 ? 'consulta' : 'consultas'}</span>
              </header>
              <div className="pc-query-toolbar">
                <fieldset className="pc-engines">
                  <legend>Motor de búsqueda</legend>
                  <div className="pc-segment">
                    <label><input name="search-engine" type="radio" value="espacenet" checked={engine === 'espacenet'} onChange={() => { setEngine('espacenet'); setCopied(null) }} /><span>Espacenet</span></label>
                    <label><input name="search-engine" type="radio" value="wipo" checked={engine === 'wipo'} onChange={() => { setEngine('wipo'); setCopied(null) }} /><span>PATENTSCOPE</span></label>
                  </div>
                </fieldset>
                {engine === 'espacenet' && (
                  <label className="pc-operator">Coincidencia
                    <select className="pc-input" aria-label="Operador Espacenet" value={operator} onChange={event => { setOperator(event.target.value as SearchOperator); setCopied(null) }}>
                      <option value="any">Cualquier palabra (any)</option><option value="=">Frase exacta (=)</option>
                    </select>
                  </label>
                )}
              </div>
              {engine === 'wipo' && <p className="pc-muted pc-wipo-note">Copia la consulta en la búsqueda avanzada de PATENTSCOPE. El enlace abre el portal sin ejecutarla.</p>}
              <span className="sr-only" role="status">{copied ? 'Consulta copiada al portapapeles.' : ''}</span>
              {variants.length
                ? <ol aria-label="Combinaciones de búsqueda" className="mt-3 divide-y divide-[var(--pc-border)]">{variants.map((variant, index) => <QueryRow key={variant.query} variant={variant} index={index} engine={engine} copied={copied} onCopy={(query, key) => void copyQuery(query, key)} />)}</ol>
                : <div className="pc-empty"><Search size={22} aria-hidden="true" /><p>Las consultas aparecen cuando incluyes al menos un concepto de texto completo, título, resumen u otro campo textual.</p></div>}
            </section>
          </div>
              </div>
            </details>
          </div>
        </section>

        {visited.has('comparacion') && (
          <section hidden={activeTab !== 'comparacion'} aria-label="Comparación de reivindicaciones" className="pc-panel pc-workspace-panel">
            <p className="pc-muted mb-3">D1, D2 y D3 identifican los documentos de referencia en el orden en que los agregas, no las reivindicaciones.</p>
            <Suspense fallback={pending}><SemanticCompare caseId={caseId} concepts={concepts} exact={operator === '='} /></Suspense>
          </section>
        )}
        {visited.has('documentos') && (
          <section hidden={activeTab !== 'documentos'} aria-label="Documentos del expediente" className="pc-panel pc-workspace-panel">
            <Suspense fallback={pending}><Expediente caseId={caseId} /></Suspense>
          </section>
        )}
        {activeTab === 'pares' && (
          <section className="pc-panel pc-workspace-panel" aria-labelledby="pairs-title">
            <p className="pc-kicker">Documentos</p><h2 id="pairs-title">Comparación entre pares</h2>
            <p className="pc-muted">La comparación léxica por título, resumen, reivindicaciones y descripción aún no está disponible.</p>
            <button className="pc-button" type="button" onClick={() => selectTab('comparacion')}>Ir a comparación de reivindicaciones <ArrowUpRight size={16} aria-hidden="true" /></button>
          </section>
        )}
      </main>
      <footer className="pc-wrap pc-footer">Comparador de Patentes</footer>
    </div>
  )
}
