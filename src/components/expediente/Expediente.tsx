import { useEffect, useId, useState, type ChangeEvent, type ReactNode } from 'react'
import { Archive, ArrowDownToLine, BookOpen, ClipboardCheck, ExternalLink, FileSpreadsheet, FileText, Import, Plus, Trash2 } from 'lucide-react'
import {
  appendCaseDocument, blankCase, blankFinding, blankNovelty, blankStrategy, CASE_KEY, CHAPTERS, dLabel, docLabel, removeCaseDocument, changeCaseDocumentNumber, publicationReferenceLink, exportProblem,
  importComparison, importStrategy, newId, renderedOffice, restoreCase, safeLink, SOURCES, STATUS, terms,
  type Case, type Chapter, type ChapterId, type Citation, type DocumentD, type ExportKind, type Finding,
  type InstrumentId, type NoveltyStatus, type StrategyRow,
} from '../../lib/expediente/model'
import { caseBackupName, exportCase, saveBlob } from '../../lib/expediente/exports'

const fieldStyle = 'min-w-0 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20'
const lightBtn = 'inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-not-allowed disabled:opacity-50'
const primaryBtn = 'inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#40592e] px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#2b4223] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-not-allowed disabled:opacity-50'
const subtle = 'text-xs leading-relaxed text-slate-600'
const choice = 'flex min-w-0 items-start gap-2 text-sm text-slate-800'
const card = 'rounded-xl border border-slate-200 bg-white p-4 sm:p-5'
const summaryStyle = 'cursor-pointer rounded-lg text-sm font-semibold text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700'
const tools = [
  { id: 'estrategia', title: 'Tabla de estrategia', export: 'Excel', icon: FileSpreadsheet },
  { id: 'novedad', title: 'Tabla de novedad', export: 'Excel', icon: ClipboardCheck },
  { id: 'oficio', title: 'Redactar oficio', export: 'Word', icon: FileText },
  { id: 'informe', title: 'Informe de búsqueda', export: 'PDF', icon: BookOpen },
] as const

function Field({ label, value, onChange, lines, type = 'text', placeholder, maxLength }: {
  label: string; value: string; onChange: (value: string) => void; lines?: number; type?: string; placeholder?: string; maxLength?: number
}) {
  const id = useId()
  const props = { id, value, placeholder, maxLength: maxLength || 32000, className: fieldStyle,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(event.currentTarget.value) }
  return <label className="block min-w-0 space-y-1 text-xs font-medium text-slate-700" htmlFor={id}>
    <span>{label}</span>{lines ? <textarea {...props} rows={lines} /> : <input {...props} type={type} />}
  </label>
}
function DocumentNumberField({ number, onCommit }: { number: string; onCommit: (value: string) => void }) {
  const [draft, setDraft] = useState(number)
  return <label className="block min-w-0 space-y-1 text-xs font-medium text-slate-700">
    <span>Número o identificador</span>
    <input className={fieldStyle} value={draft} onChange={e=>setDraft(e.currentTarget.value)}
      onBlur={e=>onCommit(e.currentTarget.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}}} />
  </label>
}
function Add({ label, onClick, icon }: { label: string; onClick: () => void; icon?: ReactNode }) {
  return <button className={lightBtn} type="button" onClick={onClick}>{icon || <Plus size={14} aria-hidden="true" />}{label}</button>
}
function Remove({ label, onClick }: { label: string; onClick: () => void }) {
  return <button className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700" type="button" title={label} onClick={onClick}><Trash2 size={13} aria-hidden="true" />{label}</button>
}
function loadStorage(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) || 'null') as unknown } catch { return null }
}
const updateById = <T extends { id: string }>(rows: T[], id: string, patch: Partial<T>): T[] => rows.map(row => row.id === id ? { ...row, ...patch } : row)
const deleteById = <T extends { id: string }>(rows: T[], id: string): T[] => rows.filter(row => row.id !== id)
const ordered = (c: Case, chapter: ChapterId) => renderedOffice(c).find(item => item.id === chapter)
function citationLabel(citation: Citation) {
  return (citation.article.trim() || 'Artículo pendiente') + ' · ' + SOURCES.find(s => s.id === citation.instrument)!.name
}
export function Expediente() {
  const [data, setData] = useState<Case>(() => restoreCase(loadStorage(CASE_KEY)) || blankCase())
  const [active, setActive] = useState<ExportKind>('estrategia')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [storageError, setStorageError] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    try { localStorage.setItem(CASE_KEY, JSON.stringify(data)); queueMicrotask(() => setStorageError(false)) }
    catch { queueMicrotask(() => setStorageError(true)) }
  }, [data])
  function status(message: string) { setError(''); setNotice(message) }
  function failure(message: string) { setNotice(''); setError(message) }
  function patchMeta(key: keyof Case['meta'], value: string) { setData(previous => ({ ...previous, meta: { ...previous.meta, [key]: value } })) }
  function patchReport(key: keyof Case['report'], value: string) { setData(previous => ({ ...previous, report: { ...previous.report, [key]: value } })) }
  function editDoc(id: string, patch: Partial<DocumentD>) { setData(previous => ({ ...previous, docs: updateById(previous.docs, id, patch) })) }
  function editStrategy(id: string, patch: Partial<StrategyRow>) { setData(previous => ({ ...previous, strategy: updateById(previous.strategy, id, patch) })) }
  function patchChapter(id: ChapterId, update: (chapter: Chapter) => Chapter) {
    setData(previous => ({ ...previous, chapters: { ...previous.chapters, [id]: update(previous.chapters[id]) } }))
  }
  function editFinding(chapter: ChapterId, id: string, patch: Partial<Finding>) {
    patchChapter(chapter, previous => ({ ...previous, findings: updateById(previous.findings, id, patch) }))
  }
  function editCitation(id: string, patch: Partial<Citation>) { setData(previous => ({ ...previous, citations: updateById(previous.citations, id, patch) })) }
  function removeDoc(id: string) {
    if (!window.confirm('¿Quitar este documento del expediente? Las demás citas se ajustan solas. Las menciones al documento retirado quedarán señaladas para revisar. No se modifica Comparación.')) return
    setData(previous => removeCaseDocument(previous, id))
  }
  async function importBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    try {
      if (file.size > 8_000_000) throw new Error('El respaldo sobrepasa 8 MB.')
      const result = restoreCase(JSON.parse(await file.text()))
      if (!result) throw new Error('El archivo no es un respaldo de expediente compatible.')
      if (!window.confirm('¿Abrir este respaldo y sustituir los documentos de Mi entrega? Los borradores de Búsquedas y Comparación no se cambian.')) return
      setData(result); status('Respaldo abierto.')
    } catch (e) { failure(e instanceof SyntaxError ? 'El archivo no contiene un JSON válido.' : e instanceof Error ? e.message : 'No se pudo abrir el archivo.') }
  }
  function confirmWorkingImport(source: string, labels: string[]) {
    const destination = data.meta.number.trim() || 'expediente sin número'
    const preview = labels.slice(0, 8).map(label => '• ' + label).join('\n')
    const extra = labels.length > 8 ? '\n… y ' + (labels.length - 8) + ' más.' : ''
    return window.confirm('¿Importar desde ' + source + ' a ' + destination + '?\n\n' + preview + extra + '\n\nConfirma que este borrador corresponde a tu expediente.')
  }
  function bringFromComparison() {
    const next = importComparison(data, loadStorage('comparador-documentos-semanticos-v2') ?? loadStorage('comparador-documentos-semanticos-v1'))
    const added = next.docs.slice(data.docs.length)
    if (!added.length) { status('No hay documentos nuevos en Comparación.'); return }
    if (!confirmWorkingImport('Comparación', added.map(docLabel))) return
    setData(next); status('Documentos importados: ' + added.length + '. Marca cuáles deseas citar.')
  }
  function bringFromSearch() {
    const next = importStrategy(data, loadStorage('comparador-estrategia-v1'))
    const added = next.strategy.slice(data.strategy.length)
    if (!added.length) { status('No hay filas nuevas habilitadas en Búsquedas.'); return }
    if (!confirmWorkingImport('Búsquedas', added.map(row => row.concept || terms(row)[0] || 'Concepto sin título'))) return
    setData(next); status('Filas nuevas importadas: ' + added.length + '. Se conservaron tus filas.')
  }
  async function generate() {
    setBusy(true); setError(''); setNotice('')
    try { await exportCase(data, active); status('El archivo está listo para descargar.') }
    catch (e) { failure(e instanceof Error ? e.message : 'No se pudo crear el archivo.') }
    finally { setBusy(false) }
  }
  const exporting = tools.find(tool => tool.id === active)!
  const validation = exportProblem(data, active)
  return <section aria-labelledby="expediente-title" className="min-w-0 space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id="expediente-title" className="text-xl font-bold text-slate-950 sm:text-2xl">Mi entrega</h2>
        <p className={subtle}>Elige un documento para empezar. Tu borrador se guarda en este navegador.</p>
      </div>
      <details className="relative">
        <summary className={summaryStyle + ' border border-slate-300 bg-white px-3 py-2'}>Respaldo local</summary>
        <div className="mt-1 flex flex-wrap gap-2 rounded-lg border border-slate-200 bg-white p-2 sm:absolute sm:right-0 sm:z-10 sm:w-60">
          <Add label="Guardar respaldo" icon={<Archive size={14} aria-hidden="true" />} onClick={() => {
            saveBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), caseBackupName(data)); status('Respaldo local preparado.')
          }} />
          <label className={lightBtn + ' cursor-pointer focus-within:outline-2 focus-within:outline-teal-700'}><Import size={14} aria-hidden="true" />Abrir respaldo
            <input className="sr-only" type="file" accept=".json,application/json" onChange={event => void importBackup(event)} />
          </label>
          <Remove label="Nuevo expediente" onClick={() => {
            if (window.confirm('¿Empezar un expediente vacío en Mi entrega? Guarda primero un respaldo si quieres conservar el actual. Esto no vacía Búsquedas ni Comparación.')) { setData(blankCase()); setActive('estrategia'); status('Expediente nuevo.') }
          }} />
        </div>
      </details>
    </div>
    <nav aria-label="Documentos de mi entrega" className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {tools.map(({ id, title, export: format, icon: Icon }) => (
        <button key={id} type="button" aria-pressed={active === id}
          onClick={() => { setActive(id); setError(''); setNotice('') }}
          className="flex min-h-16 min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-[#d9dfca] bg-[#fffef9] px-2.5 py-2 text-left text-[#283523] hover:border-[#7b9055] aria-pressed:border-[#7b9055] aria-pressed:bg-[#eef2d6] sm:flex-nowrap sm:px-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#f1edcf] text-[#40592e]"><Icon size={17} aria-hidden="true" /></span>
          <span className="min-w-0"><span className="block text-xs font-bold sm:text-sm">{title}</span><span className="block text-xs text-[#53604b]">{format}</span></span>
        </button>
      ))}
    </nav>
    {storageError && <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">El navegador no pudo guardar los cambios. Descarga un respaldo antes de salir.</p>}
    <details className={card}>
      <summary className={summaryStyle}>{data.meta.number.trim() ? 'Datos de ' + data.meta.number : 'Datos del expediente'}</summary>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <Field label="Número de solicitud" value={data.meta.number} onChange={v => patchMeta('number', v)} />
        <Field label="Fecha de solicitud" type="date" value={data.meta.date} onChange={v => patchMeta('date', v)} />
        <div className="md:col-span-2"><Field label="Denominación" value={data.meta.title} onChange={v => patchMeta('title', v)} /></div>
      </div>
    </details>
    <details className={card}>
      <summary className={summaryStyle}>Documentos D compartidos <span className="ml-1 text-xs font-normal text-slate-600">({data.docs.length})</span></summary>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Add label="Importar desde Comparación" onClick={bringFromComparison} icon={<Import size={14} aria-hidden="true" />} />
        <Add label="Añadir documento D" onClick={() => setData(previous => appendCaseDocument(previous))} />
      </div>
      {!data.docs.length && <p className={subtle + ' mt-3'}>Puedes añadir publicaciones o literatura no patente.</p>}
      <div className="mt-3 space-y-3">{data.docs.map((doc, i) => <details className="rounded-xl border border-slate-200 bg-slate-50 p-3" key={doc.id}>
        <summary className={summaryStyle + ' break-words'}>{dLabel(i)} {docLabel(doc) ? '· ' + docLabel(doc) : '· Sin identificar'}</summary>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <DocumentNumberField key={doc.number} number={doc.number} onCommit={v=>{
            if(doc.number.trim()===v.trim()) return
            const changed=doc.number.trim() && doc.number.trim().toUpperCase().replace(/[.\s-]+/g,'')!==v.trim().toUpperCase().replace(/[.\s-]+/g,'')
            setData(previous=>changeCaseDocumentNumber(previous,doc.id,v))
            if(changed) status('Se retiró el sustento anterior de '+dLabel(i)+'. Revisa las menciones señaladas y registra los datos del nuevo documento.')
          }} />
          <Field label="Título del documento" value={doc.title} onChange={v => editDoc(doc.id, { title: v })} />
          <Field label="Fecha documentada" type="date" value={doc.date} onChange={v => editDoc(doc.id, { date: v })} />
          <Field label="Tipo de fecha" value={doc.dateLabel} onChange={v => editDoc(doc.id, { dateLabel: v })} placeholder="Publicación, carga, consulta…" />
          <Field label="Enlace directo a la fuente" type="url" value={doc.url} onChange={v => editDoc(doc.id, { url: v })} placeholder="https://" />
          <div className="flex flex-wrap items-end gap-2">
            {!doc.url.trim() && publicationReferenceLink(doc.number) && <Add label="Usar enlace de Espacenet" icon={<ExternalLink size={13} aria-hidden="true" />} onClick={() => editDoc(doc.id, { url: publicationReferenceLink(doc.number) })} />}
            {safeLink(doc.url) && <a className={lightBtn} href={safeLink(doc.url)} target="_blank" rel="noreferrer">Abrir fuente <ExternalLink size={13} aria-hidden="true" /></a>}
          </div>
          <Field label="Secciones citadas" value={doc.parts} onChange={v => editDoc(doc.id, { parts: v })} placeholder="Páginas, párrafos, figuras o reivindicaciones" />
          <Field label="Reivindicaciones relacionadas de la solicitud" value={doc.claims} onChange={v => editDoc(doc.id, { claims: v })} placeholder="P. ej., 1–3" />
          <Field label="Categoría del informe (manual)" value={doc.category} onChange={v => editDoc(doc.id, { category: v })} maxLength={30} />
          <Field label="Clasificación o tipo de referencia" value={doc.classification} onChange={v => editDoc(doc.id, { classification: v })} />
          <div className="md:col-span-2"><Field label="Comentario técnico opcional para el informe" value={doc.comment} onChange={v => editDoc(doc.id, { comment: v })} lines={2} /></div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <label className={choice}><input type="checkbox" checked={doc.cited} onChange={event => editDoc(doc.id, { cited: event.currentTarget.checked })} className="accent-teal-800" /> Citar en el informe y en el oficio si se incluye estado de la técnica</label>
          <Remove label={'Quitar ' + dLabel(i)} onClick={() => removeDoc(doc.id)} />
        </div>
      </details>)}</div>
    </details>
    <div className={card + ' space-y-4'}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-bold text-[#2b4223]">{exporting.title}</h3>
        <button type="button" disabled={busy || Boolean(validation)} onClick={() => void generate()} className={primaryBtn}><ArrowDownToLine size={16} aria-hidden="true" />{busy ? 'Preparando…' : 'Descargar ' + exporting.export}</button>
      </div>
      {validation && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{validation}</p>}
      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-900">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-900">{notice}</p>}
      {active === 'estrategia' && <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Add label="Importar desde Búsquedas" onClick={bringFromSearch} icon={<Import size={14} aria-hidden="true" />} />
          <Add label="Añadir concepto" onClick={() => setData(previous => ({ ...previous, strategy: [...previous.strategy, blankStrategy()] }))} />
        </div>
        <p className={subtle}>Una alternativa por línea, hasta ocho por fila. El Excel conserva Concepto, Campo y Palabras clave 1 a 8.</p>
        {data.strategy.map((row, i) => <div key={row.id} className="grid gap-2 rounded-lg border border-slate-200 p-3 md:grid-cols-[1fr_105px_1.4fr_auto] md:items-start">
          <Field label={'Concepto ' + (i + 1)} value={row.concept} onChange={v => editStrategy(row.id, { concept: v })} />
          <Field label="Campo" value={row.field} onChange={v => editStrategy(row.id, { field: v })} placeholder="cl, nftxt…" />
          <Field label={'Palabras clave (' + terms(row).length + '/8)'} value={row.terms} onChange={v => editStrategy(row.id, { terms: v })} lines={2} />
          <Remove label={'Quitar fila ' + (i + 1)} onClick={() => setData(previous => ({ ...previous, strategy: deleteById(previous.strategy, row.id) }))} />
        </div>)}
      </div>}
      {active === 'novedad' && <div className="space-y-3">
        <Add label="Añadir característica" onClick={() => setData(previous => ({ ...previous, novelty: [...previous.novelty, blankNovelty()] }))} />
        <p className={subtle}>Marca Sí, No o Parcial por documento. Una celda sin revisar queda vacía; no se asignan resultados por similitud.</p>
        {!data.docs.length && <p className={subtle}>Usa «Documentos D compartidos» para crear las columnas.</p>}
        {data.novelty.length > 0 && <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full border-collapse text-left">
            <thead><tr className="bg-slate-100 text-xs text-slate-900"><th className="min-w-56 px-3 py-2" scope="col">Características técnicas</th>
              {data.docs.map((doc, i) => <th key={doc.id} className="min-w-24 px-2 py-2" scope="col" title={docLabel(doc)}>{dLabel(i)}</th>)}<th className="px-2 py-2" scope="col">Acción</th></tr></thead>
            <tbody>{data.novelty.map((row, i) => <tr key={row.id} className="border-t border-slate-200">
              <td className="p-2"><Field label={'Característica ' + (i + 1)} value={row.feature} onChange={feature => setData(previous => ({ ...previous, novelty: updateById(previous.novelty, row.id, { feature }) }))} lines={2} /></td>
              {data.docs.map((d, index) => <td key={d.id} className="p-2">
                <select className={fieldStyle} aria-label={'Característica ' + (i + 1) + ', ' + dLabel(index)} value={row.statuses[d.id] || ''} onChange={event => {
                  const value = event.currentTarget.value as NoveltyStatus
                  setData(previous => ({ ...previous, novelty: previous.novelty.map(n => n.id === row.id ? { ...n, statuses: { ...n.statuses, [d.id]: value } } : n) }))
                }}><option value="">—</option>{STATUS.map(value => <option key={value}>{value}</option>)}</select>
              </td>)}
              <td className="p-2"><Remove label={'Quitar fila ' + (i + 1)} onClick={() => setData(previous => ({ ...previous, novelty: deleteById(previous.novelty, row.id) }))} /></td>
            </tr>)}</tbody>
          </table>
        </div>}
      </div>}
      {active === 'oficio' && <div className="space-y-3">
        <p className={subtle}>El Word sale en tamaño carta con el membrete institucional. Incluye solo los apartados seleccionados que tienen contenido, renumerados y con sus enlaces.</p>
        <details className="rounded-lg border border-slate-200 p-3">
          <summary className={summaryStyle}>Encabezado, introducción y firma</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Asunto" value={data.meta.subject} onChange={v => patchMeta('subject', v)} />
            <Field label="Fecha del oficio" type="date" value={data.meta.issued} onChange={v => patchMeta('issued', v)} />
            <Field label="Destinatario" value={data.meta.applicant} onChange={v => patchMeta('applicant', v)} lines={2} />
            <Field label="Firma o cierre" value={data.meta.sign} onChange={v => patchMeta('sign', v)} lines={2} />
            <div className="sm:col-span-2"><Field label="Introducción y fundamento del examen" value={data.meta.intro} onChange={v => patchMeta('intro', v)} lines={3} /></div>
            <div className="sm:col-span-2"><Field label="Documentos examinados (uno por renglón)" value={data.meta.examined || ''} onChange={v => patchMeta('examined', v)} placeholder="Descripción: páginas 1 a 4, como originalmente fueron presentadas." lines={4} /></div>
          </div>
        </details>
        <details className="rounded-lg border border-slate-200 p-3">
          <summary className={summaryStyle}>Fundamentos jurídicos <span className="ml-2 text-xs font-normal text-slate-600">({data.citations.length})</span></summary>
          <p className={subtle + ' my-2'}>Consulta la versión y sus transitorios. Elige manualmente cuáles aplican a cada requerimiento; no se insertan por similitud ni por fecha.</p>
          <Add label="Añadir fundamento" onClick={() => setData(previous => ({ ...previous, citations: [...previous.citations, { id: newId(), instrument: 'lfppi', article: '', version: '' }] }))} />
          <div className="mt-2 space-y-2">{data.citations.map(c => {
            const source = SOURCES.find(s => s.id === c.instrument)!
            return <div key={c.id} className="space-y-3 rounded-lg bg-slate-50 p-3">
              <label className="block space-y-1 text-xs font-medium text-slate-700">Instrumento
                <select className={fieldStyle} value={c.instrument} onChange={event => editCitation(c.id, { instrument: event.currentTarget.value as InstrumentId, article: '', version: '', url: '' })}>
                  {SOURCES.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
              </label>
              <div className="grid gap-2 sm:grid-cols-2">
                <Field label="Artículo, fracción o numeral" value={c.article} onChange={v => editCitation(c.id, { article: v })} placeholder="P. ej., 94, fracción IV" />
                <Field label="Versión aplicable verificada" value={c.version} onChange={v => editCitation(c.id, { version: v })} placeholder="Fecha o edición aplicable" />
              </div>
              <Field label="Enlace oficial de esa versión (opcional)" value={c.url || ''} onChange={v => editCitation(c.id, { url: v })} placeholder="https://" type="url" />
              <div className="flex flex-wrap items-center gap-2">
                <a className={lightBtn} href={source.url} target="_blank" rel="noreferrer">Fuente oficial <ExternalLink size={12} aria-hidden="true" /></a>
                {'updateUrl' in source && <a className={lightBtn} href={source.updateUrl} target="_blank" rel="noreferrer">Reforma posterior <ExternalLink size={12} aria-hidden="true" /></a>}
                <span className={subtle}>{source.version}</span>
                <Remove label="Quitar fundamento" onClick={() => setData(previous => ({ ...previous, citations: deleteById(previous.citations, c.id),
                  chapters: Object.fromEntries(CHAPTERS.map(([key]) => [key, { ...previous.chapters[key], findings: previous.chapters[key].findings.map(f => ({ ...f, citations: f.citations.filter(id => id !== c.id) })) }])) as Case['chapters'],
                }))} />
              </div>
            </div>
          })}</div>
        </details>
        {CHAPTERS.map(([id, title]) => {
          const chapter = data.chapters[id]; const visible = ordered(data, id)
          return <div className="rounded-lg border border-slate-200 p-3" key={id}>
            <label className={choice + ' font-semibold'}><input type="checkbox" checked={chapter.enabled} onChange={event => {
              const enabled = event.currentTarget.checked; patchChapter(id, previous => ({ ...previous, enabled }))
            }} className="mt-0.5 accent-teal-800" />{visible ? visible.number + '. ' : ''}{title}</label>
            {chapter.enabled && <div className="mt-3 space-y-2">
              {id === 'estado' && <p className={subtle}>Se incluyen los documentos D marcados para cita; no se incorpora una conclusión automática.</p>}
              {chapter.findings.map((finding, i) => <div key={finding.id} className="space-y-2 rounded-lg bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-2"><strong className="text-xs text-slate-800">Requerimiento {i + 1}</strong><Remove label="Quitar requerimiento" onClick={() => patchChapter(id, previous => ({ ...previous, findings: deleteById(previous.findings, finding.id) }))} /></div>
                <Field label="Ubicación en la solicitud" placeholder="Página y líneas, figura o reivindicación" value={finding.where} onChange={v => editFinding(id, finding.id, { where: v })} />
                <Field label="Qué problema observas" value={finding.problem} onChange={v => editFinding(id, finding.id, { problem: v })} lines={2} />
                <Field label="Qué debe corregir la persona solicitante" placeholder="Por lo anterior, deberá…" value={finding.request} onChange={v => editFinding(id, finding.id, { request: v })} lines={2} />
                {data.citations.length > 0 && <fieldset className="space-y-2"><legend className={subtle + ' font-semibold'}>Fundamentos aplicables</legend>
                  {data.citations.map(c => <label key={c.id} className={choice + ' text-xs'}><input type="checkbox" checked={finding.citations.includes(c.id)} className="accent-teal-800" onChange={event => editFinding(id, finding.id, { citations: event.currentTarget.checked ? [...finding.citations, c.id] : finding.citations.filter(key => key !== c.id) })} />{citationLabel(c)}</label>)}
                </fieldset>}
              </div>)}
              <Add label="Añadir requerimiento" onClick={() => patchChapter(id, previous => ({ ...previous, findings: [...previous.findings, blankFinding()] }))} />
            </div>}
          </div>
        })}
      </div>}
      {active === 'informe' && <div className="grid gap-3 sm:grid-cols-2">
        <p className={subtle + ' sm:col-span-2'}>El PDF toma las citas de los documentos D marcados. Registra solo bases y consultas que realmente usaste.</p>
        <Field label="Alcance de la búsqueda" value={data.report.scope} onChange={v => patchReport('scope', v)} lines={2} />
        <Field label="Clasificaciones o campos consultados" value={data.report.classification} onChange={v => patchReport('classification', v)} lines={2} />
        <Field label="Bases consultadas" value={data.report.databases} onChange={v => patchReport('databases', v)} />
        <Field label="Observaciones opcionales" value={data.report.closing} onChange={v => patchReport('closing', v)} />
        <div className="sm:col-span-2"><Field label="Combinaciones ejecutadas" value={data.report.queries} onChange={v => patchReport('queries', v)} lines={4} /></div>
      </div>}
    </div>
  </section>
}
