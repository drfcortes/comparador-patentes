import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { ArrowUpRight, CircleHelp, Download, FileText, GitCompareArrows, KeyRound, LoaderCircle, Plus, Square, Trash2, Upload } from 'lucide-react'
import type { ClaimDoc, RunMessage, RunOutput, RunRequest } from './semantic/comparison'
import { publicationLink, requestOpsClaims } from './semantic/opsLookup'

const STORE = 'comparador-documentos-semanticos-v2'
const LEGACY_STORE = 'comparador-documentos-semanticos-v1'
const APPLICATION = 'comparador-solicitud-claims-v1'
const newDoc = (): ClaimDoc => ({ id: crypto.randomUUID(), number: '', claims: '' })
type Notice = { kind: 'info' | 'success' | 'warning' | 'error'; text: string }
type Progress = { text: string; done?: number; total?: number }

function loadDocs(): ClaimDoc[] {
  for (const key of [STORE, LEGACY_STORE]) {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(key) || 'null')
      if (Array.isArray(value)) return value.filter((d): d is ClaimDoc =>
        !!d && typeof d.id === 'string' && typeof d.claims === 'string' && typeof d.number === 'string')
    } catch { /* older valid data may still be available */ }
  }
  return []
}

const panel = 'rounded-xl border border-slate-200 bg-white p-3 sm:p-4'
const input = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600'
const button = 'inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:cursor-not-allowed disabled:opacity-50'
const primary = 'inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-teal-800 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:cursor-not-allowed disabled:opacity-50'
const noticeStyle: Record<Notice['kind'], string> = {
  info: 'bg-slate-50 text-slate-700 border-slate-200',
  success: 'bg-emerald-50 text-emerald-900 border-emerald-200',
  warning: 'bg-amber-50 text-amber-950 border-amber-200',
  error: 'bg-red-50 text-red-900 border-red-200',
}
function Feedback({ notice }: { notice?: Notice }) {
  if (!notice) return null
  return <p role={notice.kind === 'error' ? 'alert' : 'status'} className={'rounded-lg border px-3 py-2 text-sm ' + noticeStyle[notice.kind]}>{notice.text}</p>
}

function TextUpload({ label, onFile }: { label: string; onFile: (file: File) => void }) {
  function selected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (file) onFile(file)
  }
  return <label className={button + ' cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-teal-600'}>
    <Upload size={14} aria-hidden="true" /> <span>Cargar TXT/MD</span>
    <input type="file" accept=".txt,.md" className="sr-only" aria-label={label} onChange={selected} />
  </label>
}

export function SemanticCompare() {
  const [application, setApplication] = useState(() => { try { return localStorage.getItem(APPLICATION) || '' } catch { return '' } })
  const [docs, setDocs] = useState<ClaimDoc[]>(loadDocs)
  const [apiKey, setApiKey] = useState('')
  const [rowNotices, setRowNotices] = useState<Record<string, Notice | undefined>>({})
  const [loading, setLoading] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<Progress | undefined>()
  const [general, setGeneral] = useState<Notice | undefined>()
  const [output, setOutput] = useState<RunOutput>()
  const keyField = useRef<HTMLInputElement>(null)
  const requests = useRef(new Map<string, AbortController>())
  const fileGeneration = useRef(new Map<string, number>())
  const worker = useRef<Worker | null>(null)
  const runId = useRef(0)
  const activeRun = useRef<number | undefined>(undefined)

  useEffect(() => { try { localStorage.setItem(STORE, JSON.stringify(docs)) } catch { /* storage may be unavailable */ } }, [docs])
  useEffect(() => { try { localStorage.setItem(APPLICATION, application) } catch { /* storage may be unavailable */ } }, [application])
  useEffect(() => {
    const activeRequests = requests.current
    const generations = fileGeneration.current
    return () => {
      activeRequests.forEach(c => c.abort())
      activeRequests.clear()
      generations.clear()
      worker.current?.terminate()
      worker.current = null
    }
  }, [])
  const show = (id: string, notice?: Notice) => setRowNotices(previous => ({ ...previous, [id]: notice }))
  const nextEdit = (id: string) => {
    const value = (fileGeneration.current.get(id) ?? 0) + 1
    fileGeneration.current.set(id, value)
    return value
  }
  function resetComparison(cancelMessage = false) {
    if (activeRun.current !== undefined) {
      worker.current?.postMessage({ type: 'cancel', id: activeRun.current } satisfies RunRequest)
      activeRun.current = undefined
      setBusy(false)
    }
    setOutput(undefined)
    setProgress(undefined)
    setGeneral(cancelMessage ? { kind: 'info', text: 'Análisis detenido. Tus textos se conservaron.' } : undefined)
  }
  function abortLookup(id: string, withMessage = false) {
    const controller = requests.current.get(id)
    if (!controller) return
    requests.current.delete(id)
    controller.abort()
    setLoading(list => list.filter(value => value !== id))
    if (withMessage) show(id, { kind: 'info', text: 'Consulta cancelada. Tu texto se conserva.' })
  }
  function update(id: string, patch: Partial<ClaimDoc>) {
    nextEdit(id)
    abortLookup(id)
    show(id)
    setDocs(previous => previous.map(d => d.id === id ? { ...d, ...patch } : d))
    resetComparison()
  }
  function remove(id: string) {
    nextEdit(id)
    abortLookup(id)
    setRowNotices(previous => {
      const next = { ...previous }
      delete next[id]
      return next
    })
    setDocs(previous => previous.filter(d => d.id !== id))
    resetComparison()
  }
  function editApplication(text: string) {
    nextEdit(APPLICATION)
    setApplication(text)
    resetComparison()
  }
  async function upload(file: File, id: string) {
    const thisEdit = nextEdit(id)
    if (id !== APPLICATION) abortLookup(id)
    try {
      const text = await file.text()
      if (fileGeneration.current.get(id) !== thisEdit) return
      if (id === APPLICATION) editApplication(text)
      else update(id, { claims: text, source: 'Archivo local' })
    } catch {
      if (fileGeneration.current.get(id) !== thisEdit) return
      const notice: Notice = { kind: 'error', text: 'No se pudo leer el archivo. Pega el texto o prueba otro TXT/MD.' }
      if (id === APPLICATION) setGeneral(notice)
      else show(id, notice)
    }
  }
  async function retrieve(doc: ClaimDoc) {
    if (!doc.number.trim()) {
      show(doc.id, { kind: 'warning', text: 'Escribe el número de publicación antes de consultar la EPO.' })
      return
    }
    if (!apiKey) {
      show(doc.id, { kind: 'warning', text: 'Escribe arriba la clave privada del Comparador. La carga de texto manual no necesita clave.' })
      keyField.current?.focus()
      return
    }
    if (requests.current.has(doc.id)) return
    if (requests.current.size >= 2) {
      show(doc.id, { kind: 'info', text: 'Hay dos consultas en curso. Cuando termine una, vuelve a intentar.' })
      return
    }
    nextEdit(doc.id)
    const controller = new AbortController()
    requests.current.set(doc.id, controller)
    setLoading(list => [...list, doc.id])
    show(doc.id, { kind: 'info', text: 'Consultando ' + doc.number.trim() + ' en la EPO…' })
    const stillCurrent = () => requests.current.get(doc.id) === controller
    let timedOut = false
    const timeout = window.setTimeout(() => {
      timedOut = true
      controller.abort()
      if (stillCurrent()) {
        abortLookup(doc.id)
        show(doc.id, { kind: 'error', text: 'La consulta tardó demasiado. Prueba de nuevo o carga el texto manualmente.' })
      }
    }, 31000)
    try {
      const response = await requestOpsClaims(doc.number, apiKey, controller.signal)
      if (!stillCurrent()) return
      if (response.kind === 'empty') { show(doc.id, { kind: 'warning', text: response.message }); return }
      const found = response.entry
      setDocs(previous => previous.map(d => d.id === doc.id
        ? { ...d, number: found.publication_number, title: found.title, claims: found.claims, source: 'EPO OPS' } : d))
      resetComparison()
      show(doc.id, { kind: 'success', text: 'Reivindicaciones cargadas: ' + found.publication_number + '.' })
    } catch (error) {
      if (!stillCurrent() || timedOut || controller.signal.aborted) return
      show(doc.id, { kind: 'error', text: error instanceof Error ? error.message : 'No se pudo consultar la EPO. Prueba de nuevo o carga el texto.' })
    } finally {
      window.clearTimeout(timeout)
      if (stillCurrent()) {
        requests.current.delete(doc.id)
        setLoading(list => list.filter(value => value !== doc.id))
      }
    }
  }

  function compare() {
    if (!application.trim() || !docs.some(d => d.claims.trim()) || activeRun.current !== undefined) return
    resetComparison()
    setBusy(true)
    setProgress({ text: 'Preparando comparación local…' })
    const id = ++runId.current
    activeRun.current = id
    function fail(text: string) {
      activeRun.current = undefined
      setBusy(false)
      setProgress(undefined)
      setGeneral({ kind: 'error', text })
    }
    try {
      if (!worker.current) {
        const next = new Worker(new URL('./semantic/compare.worker.ts', import.meta.url), { type: 'module' })
        worker.current = next
        next.onmessage = (event: MessageEvent<RunMessage>) => {
          const msg = event.data
          if (msg.id !== activeRun.current) return
          if (msg.type === 'progress') setProgress({ text: msg.text, done: msg.done, total: msg.total })
          else if (msg.type === 'error') fail(msg.text)
          else {
            activeRun.current = undefined
            setBusy(false)
            setProgress(undefined)
            setOutput(msg.result)
          }
        }
        next.onerror = () => {
          next.terminate()
          if (worker.current === next) worker.current = null
          if (activeRun.current !== undefined) fail('No se pudo iniciar el análisis en este navegador. Tus textos se conservaron.')
        }
      }
      worker.current.postMessage({ type: 'run', id, application, docs } satisfies RunRequest)
    } catch { fail('Este navegador no pudo iniciar el análisis local. Tus textos se conservaron.') }
  }

  const ready = Boolean(application.trim() && docs.some(d => d.claims.trim()))
  return <div className="space-y-4 text-slate-900">
    <header>
      <h2 className="text-xl font-semibold tracking-tight text-slate-950">Comparar reivindicaciones</h2>
      <p className="mt-1 text-sm text-slate-600">Encuentra pasajes candidatos en tus documentos D con MiniLM. Los textos se analizan en tu navegador.</p>
    </header>
    <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
      <section aria-labelledby="semantic-application" className={panel + ' min-w-0 space-y-3'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="semantic-application" className="flex items-center gap-2 text-sm font-semibold"><FileText size={16} aria-hidden="true" className="text-teal-700" /> Solicitud en estudio</h3>
          <TextUpload label="Cargar reivindicaciones de la solicitud desde archivo" onFile={file => void upload(file, APPLICATION)} />
        </div>
        <textarea rows={8} className={input + ' resize-y'} value={application} onChange={e => editApplication(e.target.value)}
          placeholder={'1. Un dispositivo que comprende…\n2. El dispositivo de la reivindicación 1…'} aria-label="Reivindicaciones de la solicitud en estudio" />
        <p className="text-xs text-slate-600">Pega las reivindicaciones numeradas. Tus textos se guardan en este navegador.</p>
      </section>
      <section aria-labelledby="semantic-references" className={panel + ' min-w-0 space-y-3'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="semantic-references" className="text-sm font-semibold">Documentos del estado de la técnica</h3>
          <button type="button" className={button} onClick={() => setDocs(ds => [...ds, newDoc()])}><Plus size={15} aria-hidden="true" /> Agregar documento D</button>
        </div>
        <div className="rounded-lg bg-slate-50 p-2.5">
          <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
            <KeyRound size={15} aria-hidden="true" className="text-teal-700" />
            Clave de acceso del comparador
            <input type="password" autoComplete="off" ref={keyField} className={input + ' min-w-40 flex-1'} value={apiKey} onChange={e => setApiKey(e.target.value)} />
          </label>
          <p className="mt-1 text-xs text-slate-600">Solo para consultar la EPO. No es la contraseña de la EPO.</p>
        </div>
        {docs.length === 0 && <p className="rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-sm text-slate-600">Agrega D1 para consultar una publicación o pegar sus reivindicaciones.</p>}
        {docs.map((doc, index) => {
          const number = index + 1
          const link = publicationLink(doc.number)
          const isLoading = loading.includes(doc.id)
          return <article key={doc.id} className="space-y-2 rounded-lg border border-slate-200 p-2.5 sm:p-3" aria-label={'Documento D' + number}>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <strong className="rounded-md bg-teal-50 px-2 py-1 text-sm text-teal-900">D{number}</strong>
              <input className={input + ' min-w-32 flex-1 sm:max-w-48'} aria-label={'Número de publicación D' + number}
                placeholder="EP1000000A1" spellCheck={false} value={doc.number} onChange={e => update(doc.id, {
                  number: e.target.value, title: undefined, source: doc.claims.trim() ? 'Manual' : undefined,
                })} />
              {link && <a className={button + ' px-2'} href={link} target="_blank" rel="noopener noreferrer" aria-label={'Ver original de D' + number + ' en Espacenet'} title="Ver publicación original"><ArrowUpRight size={16} aria-hidden="true" /></a>}
              <button type="button" className={button + ' ml-auto px-2 text-red-800'} aria-label={'Eliminar D' + number} title="Eliminar documento" onClick={() => remove(doc.id)}><Trash2 size={15} aria-hidden="true" /></button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={button} disabled={isLoading} onClick={() => void retrieve(doc)}>
                {isLoading ? <LoaderCircle size={15} className="motion-safe:animate-spin" aria-hidden="true" /> : <Download size={15} aria-hidden="true" />}
                {isLoading ? 'Consultando…' : 'Traer reivindicaciones de la EPO'}
              </button>
              <TextUpload label={'Cargar reivindicaciones D' + number + ' desde archivo'} onFile={file => void upload(file, doc.id)} />
              {isLoading && <button type="button" className={button} onClick={() => abortLookup(doc.id, true)}>Cancelar consulta</button>}
            </div>
            <Feedback notice={rowNotices[doc.id]} />
            {doc.title && <p className="text-sm text-slate-700">{doc.title}</p>}
            <textarea rows={4} className={input + ' resize-y'} aria-label={'Reivindicaciones D' + number} value={doc.claims} onChange={e => update(doc.id, { claims: e.target.value, source: 'Manual' })}
              placeholder="Reivindicaciones recuperadas o pegadas manualmente…" />
            <p className="text-xs text-slate-600">{doc.claims.length.toLocaleString('es-MX')} caracteres · {doc.source || 'Entrada manual'}</p>
          </article>
        })}
      </section>
    </div>

    <section aria-labelledby="semantic-results" className={panel + ' space-y-3'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="semantic-results" className="text-sm font-semibold">Resultados de comparación</h3>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primary} disabled={busy || !ready} onClick={compare}>
            <GitCompareArrows size={15} aria-hidden="true" />{busy ? 'Analizando…' : 'Comparar reivindicaciones'}
          </button>
          {busy && <button type="button" className={button} onClick={() => resetComparison(true)}><Square size={14} aria-hidden="true" /> Detener</button>}
        </div>
      </div>
      {!ready && <p className="text-sm text-slate-600">Agrega texto a la solicitud y a un documento D para comparar.</p>}
      <Feedback notice={general} />
      {!!progress && <div className="space-y-1" role="status">
        <p className="text-sm text-slate-700">{progress.text}{progress.total ? ' · ' + progress.done + ' de ' + progress.total + ' pasajes' : ''}</p>
        {!!progress.total && <progress className="h-2 w-full accent-teal-700" value={progress.done} max={progress.total} aria-label="Progreso de comparación" />}
      </div>}
      {output && <>
        <p className="flex items-start gap-2 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700"><CircleHelp size={16} className="shrink-0" aria-hidden="true" /> La similitud sugiere qué pasajes revisar. No es un porcentaje de novedad ni demuestra equivalencia técnica.</p>
        {output.applicationLimited && <p className="text-sm text-amber-900">Se compararon los primeros 50 pasajes de la solicitud. Divide el texto para revisar los restantes.</p>}
        {output.comparisons.map((result, position) => {
          const link = publicationLink(result.number)
          return <details key={result.id} className="rounded-lg border border-slate-200 p-2.5 sm:p-3" open={position === 0}>
            <summary className="cursor-pointer rounded-sm text-sm font-semibold focus-visible:outline-2 focus-visible:outline-teal-600">
              D{result.index + 1}{result.number ? ' · ' + result.number : ''} <span className="ml-1 rounded-full bg-teal-50 px-2 py-0.5 font-medium text-teal-900">{(result.score * 100).toFixed(1)} % similitud</span>
            </summary>
            {link && <a href={link} target="_blank" rel="noopener noreferrer" className="my-2 inline-flex items-center gap-1 text-xs font-semibold text-teal-800 hover:underline">Ver publicación original <ArrowUpRight size={14} aria-hidden="true" /></a>}
            {result.limited && <p className="my-2 text-xs text-amber-900">Se compararon los primeros 90 pasajes de este documento.</p>}
            <ol className="mt-2 divide-y divide-slate-200">
              {result.evidence.map((e, i) => <li key={i} className="space-y-2 py-2.5 first:pt-0 last:pb-0">
                <div className="grid gap-2 md:grid-cols-2">
                  <div className="min-w-0"><p className="mb-1 text-xs font-semibold text-slate-600">Solicitud · {e.feature.reference}</p><p className="whitespace-pre-wrap break-words text-sm">{e.feature.text}</p></div>
                  <div className="min-w-0 rounded-md bg-slate-50 p-2"><p className="mb-1 text-xs font-semibold text-slate-600">D{result.index + 1} · {e.match.reference}</p><p className="whitespace-pre-wrap break-words text-sm">{e.match.text}</p></div>
                </div>
                {e.literal && <span className="inline-flex rounded-md bg-emerald-50 px-2 py-1 text-xs text-emerald-900">Coincidencia literal del pasaje</span>}
                {(e.onlyFeature.length > 0 || e.onlyMatch.length > 0) && <div className="flex flex-wrap gap-1.5 text-xs text-amber-950">
                  {e.onlyFeature.length > 0 && <span className="rounded bg-amber-50 px-2 py-1">Valores solo en solicitud: {e.onlyFeature.join(', ')}</span>}
                  {e.onlyMatch.length > 0 && <span className="rounded bg-amber-50 px-2 py-1">Valores solo en D{result.index + 1}: {e.onlyMatch.join(', ')}</span>}
                </div>}
                {(e.onlyFeatureMaterial.length > 0 || e.onlyMatchMaterial.length > 0) && <div className="flex flex-wrap gap-1.5 text-xs text-amber-950">
                  {e.onlyFeatureMaterial.length > 0 && <span className="rounded bg-amber-50 px-2 py-1">Materiales solo en solicitud: {e.onlyFeatureMaterial.join(', ')}</span>}
                  {e.onlyMatchMaterial.length > 0 && <span className="rounded bg-amber-50 px-2 py-1">Materiales solo en D{result.index + 1}: {e.onlyMatchMaterial.join(', ')}</span>}
                </div>}
              </li>)}
            </ol>
          </details>
        })}
      </>}
    </section>
  </div>
}
