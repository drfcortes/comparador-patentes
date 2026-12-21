import { useEffect, useId, useState, type ChangeEvent, type FocusEvent, type ReactNode } from 'react'
import { Archive, ArrowDownToLine, BookOpen, ClipboardCheck, ExternalLink, FileSpreadsheet, FileText, Import, Plus, Trash2 } from 'lucide-react'
import {
  EXAMINED_DOCUMENTS, emptyExaminedDoc, DEFAULT_CASE_NUMBER, OFFICE_SUBJECTS, caseYear, changeCaseYear, normalizeCaseNumber, BASE_INTRO, CHAPTER_LEADS, CORRECTION_START, OFFICE_DEPARTMENT, OFFICE_EXAMINED, chapterPresets, citedItems, correctionText, officeHeader, officeParagraphs, instrumentAllowed, regimeAt, setOfficeCitation, appendCaseDocument, blankCase, blankFinding, blankNovelty, blankStrategy, CASE_KEY, CHAPTERS, dLabel, docLabel, removeCaseDocument, changeCaseDocumentNumber, publicationReferenceLink, exportProblem,
  importComparison, importStrategy, newId, renderedOffice, restoreCase, safeLink, SOURCES, STATUS, terms,
  type Case, type Chapter, type ChapterId, type Citation, type DocumentD, type ExaminedDoc, type ExportKind, type Finding,
  type InstrumentId, type NoveltyStatus, type StrategyRow,
} from '../../lib/expediente/model'
import { caseBackupName, exportCase, saveBlob, docDate, formatCitation } from '../../lib/expediente/exports'
import { oficioMembrete, oficioPie } from '../../lib/expediente/oficioMembrete'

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

function Field({ label, value, onChange, lines, type = 'text', placeholder, maxLength, onBlur }: {
  label: string; value: string; onChange: (value: string) => void; lines?: number; type?: string; placeholder?: string; maxLength?: number; onBlur?: (value: string) => void
}) {
  const id = useId()
  const props = { id, value, placeholder, maxLength: maxLength || 32000, className: fieldStyle,
    onBlur: onBlur ? (event: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => onBlur(event.currentTarget.value) : undefined,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(event.currentTarget.value) }
  return <label className="block min-w-0 space-y-1 text-xs font-medium text-slate-700" htmlFor={id}>
    <span>{label}</span>{lines ? <textarea {...props} rows={lines} /> : <input {...props} type={type} />}
  </label>
}
function ExaminedDocuments({ data, onToggle, onManual }: {
  data: Case
  onToggle: (id: typeof EXAMINED_DOCUMENTS[number]['id'], patch: Partial<ExaminedDoc>) => void
  onManual: (value: string) => void
}) {
  function row(spec: typeof EXAMINED_DOCUMENTS[number]) {
    const item = data.examinedDocs?.[spec.id] || emptyExaminedDoc()
    return <fieldset key={spec.id} className="min-w-0 rounded-lg border border-slate-200 px-3 pb-3">
      <legend className="px-1 text-xs font-semibold text-slate-800">{spec.title}</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-700">
        <label className="flex items-center gap-1.5"><input type="checkbox" aria-label={spec.title + ': en el expediente'} checked={item.present}
          onChange={e => onToggle(spec.id, e.currentTarget.checked ? { present: true } : { present: false, examined: false })} /> En el expediente</label>
        <label className="flex items-center gap-1.5 has-disabled:text-slate-400"><input type="checkbox" aria-label={spec.title + ': examinado'} checked={item.examined}
          disabled={!item.present} onChange={e => onToggle(spec.id, { examined: e.currentTarget.checked })} /> Examinado</label>
      </div>
      {item.present && <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <Field label="Páginas o ubicación" placeholder={spec.id === 'figuras' ? 'P. ej., núms. 1 a 7, páginas 12 a 15' : 'P. ej., 1–4'} value={item.location} onChange={location => onToggle(spec.id, { location })} />
        <Field label="Versión o nota (opcional)" placeholder="P. ej., adjunta al escrito del 15 de mayo de 2026" value={item.note} onChange={note => onToggle(spec.id, { note })} />
        {spec.original && <label className="flex items-center gap-1.5 text-xs text-slate-700 sm:col-span-2"><input type="checkbox" checked={item.original}
          onChange={e => onToggle(spec.id, { original: e.currentTarget.checked })} /> Versión presentada originalmente</label>}
      </div>}
    </fieldset>
  }
  const total = Object.values(data.examinedDocs || {}).filter(item => item?.present && item.examined).length
  return <details className="rounded-lg border border-slate-200 p-3">
    <summary className={summaryStyle}>Documentos examinados <span className="ml-2 text-xs font-normal text-slate-600">({total} marcados)</span></summary>
    <div className="mt-3 space-y-2">
      <p className={subtle}>Marca lo que trae el expediente. El Word y la vista previa incluyen sólo los documentos que marques como examinados y los renglones que agregues a mano.</p>
      {EXAMINED_DOCUMENTS.slice(0, 4).map(row)}
      <details className="rounded-lg border border-slate-200 p-3">
        <summary className={summaryStyle}>Anexos y otros documentos</summary>
        <div className="mt-2 space-y-2">{EXAMINED_DOCUMENTS.slice(4).map(row)}</div>
      </details>
      <Field label="Otros documentos examinados (uno por renglón)" value={data.meta.examined || ''} onChange={onManual}
        placeholder="Añade aquí un documento que no esté en la lista." lines={2} />
    </div>
  </details>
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
const legalGroup = (id: InstrumentId) => id === 'lfppi' || id === 'lfppi-prev2026' || id === 'lpi' ? 'Ley'
  : id === 'rlfppi' || id === 'rlpi' ? 'Reglamento' : id.startsWith('acuerdo') ? 'Acuerdo' : 'Otras disposiciones'
function CitationPicker({ data, section, selected, onToggle }: {
  data: Case; section: ChapterId | 'intro'; selected: string[]; onToggle: (citation: Citation, checked: boolean) => void
}) {
  const suggested = chapterPresets(section, data.meta.date)
  const extras = [...new Map(CHAPTERS.flatMap(([key]) => chapterPresets(key, data.meta.date)).map(c => [c.id, c] as const)).values()]
    .filter(c => !suggested.some(s => s.id === c.id) && !selected.includes(c.id))
  const ordered = [...suggested, ...data.citations.filter(c => !suggested.some(s => s.id === c.id) && (!c.id.startsWith('base:') || selected.includes(c.id)))]
  return <details className="rounded-lg border border-[#d8e4c4] bg-[#f3f7e9] px-3 py-2">
    <summary className={summaryStyle}>Fundamentos del apartado <span className="ml-1 rounded-full bg-[#e3edca] px-2 py-0.5 text-xs">{selected.length} elegidos</span></summary>
    {!regimeAt(data.meta.date) && <p className={subtle + ' mt-2'}>Captura la fecha de presentación para habilitar los fundamentos.</p>}
    {regimeAt(data.meta.date) && ordered.length === 0 && <p className={subtle + ' mt-2'}>Puedes añadir una cita desde «Otros fundamentos».</p>}
    {['Ley','Reglamento','Acuerdo','Otras disposiciones'].map(group => {
      const entries = ordered.filter(o => legalGroup(o.instrument) === group)
      return entries.length > 0 && <fieldset key={group} className="mt-2 grid gap-2 sm:grid-cols-2">
        <legend className="text-xs font-semibold text-[#40592e]">{group}</legend>
        {entries.map(item => {
          const source = SOURCES.find(s => s.id === item.instrument)!
          const allowed = instrumentAllowed(item.instrument, data.meta.date)
          const checked = selected.includes(item.id)
          const disabled = !allowed && !checked
          return <div key={item.id} className={`flex items-start justify-between gap-2 rounded-md border p-2 ${checked ? 'border-[#9ab66b] bg-white' : 'border-transparent'} ${disabled ? 'opacity-55' : ''}`}>
            <label className={choice + ' text-xs'}><input type="checkbox" className="mt-0.5 accent-[#40592e]" checked={checked} disabled={disabled}
              onChange={event => onToggle(item, event.currentTarget.checked)} /><span><strong>{item.article || 'Artículo pendiente'}</strong>{' · '}{'topic' in item ? String(item.topic) : source.name}
              {!allowed && <span className="block text-amber-900">{checked ? 'Fuera del marco por fecha. Desmárcalo.' : 'No disponible para esta fecha'}</span>}</span></label>
            <a className="shrink-0 text-[#40592e]" aria-label={'Consultar ' + citationLabel(item)} href={safeLink(item.url || '') || source.url} target="_blank" rel="noreferrer"><ExternalLink size={14} /></a>
          </div>
        })}
      </fieldset>
    })}
    {extras.length > 0 && <label className="mt-2 block text-xs text-slate-700">Otro artículo del catálogo
      <select className={fieldStyle} value="" onChange={event => {
        const citation = extras.find(c => c.id === event.currentTarget.value)
        if (citation) onToggle(citation, true)
      }}>
        <option value="">Seleccionar otro artículo…</option>
        {extras.map(c => <option key={c.id} value={c.id}>{legalGroup(c.instrument)} · {c.article} · {c.topic}</option>)}
      </select>
    </label>}
  </details>
}
function OfficePreview({ data }: { data: Case }) {
  const { kind, issued, ref, writtenRef, recipient, introduction, examined, present } = officeHeader(data)
  const chapters = renderedOffice(data)
  const issues = exportProblem(data, 'oficio')
  const text = (rows: string[]) => rows.map((row, index) => <p key={index} className="my-2 whitespace-pre-wrap break-words">{row}</p>)
  const legal = (citations: Citation[], prefix: string) => citations.length > 0 && <p className="my-2">{prefix}{citations.map((c,i) => {
    const source = SOURCES.find(s => s.id === c.instrument)!
    return <span key={c.id}>{i ? '; ' : ''}<a className="underline" href={safeLink(c.url || '') || source.url} target="_blank" rel="noreferrer">{formatCitation(c.article,source.name)}</a></span>
  })}.</p>
  return <details className="rounded-xl border border-[#bdcf9e] bg-[#f5f8ed] p-3">
    <summary className={summaryStyle}>Ver oficio completo</summary>
    <p className={subtle + ' mt-2'}>El texto se actualiza al editar. Los saltos de página se aplican al descargar en Word.</p>
    {issues && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900" role="status">{issues}</p>}
    <article aria-label="Vista previa del oficio" className="mx-auto mt-3 max-w-3xl rounded border border-slate-200 bg-white p-4 font-serif text-sm leading-relaxed text-slate-950 sm:p-8">
      <img src={'data:image/jpeg;base64,' + oficioMembrete} alt="Logotipos institucionales de Economía e IMPI" className="w-full" />
      <div className="my-3 text-right font-sans text-xs font-semibold">{OFFICE_DEPARTMENT.map(line => <div key={line}>{line}</div>)}</div>
      {data.meta.number.trim() && <p>Expediente{kind ? ' de ' + kind : ''} <b>{data.meta.number.trim()}</b></p>}
      {data.meta.subject.trim() && <p><b>Asunto:</b> <u>{data.meta.subject.trim()}</u></p>}
      {issued && <p className="my-2 text-right">Ciudad de México, a {issued}.</p>}
      {recipient.length > 0 && <div className="my-2">{recipient.map((line,i) => <b className="block" key={i}>{line}</b>)}{present && <p>PRESENTE.</p>}</div>}
      {writtenRef.length ? text(writtenRef) : ref && <p className="my-2"><b>REF:</b> {ref}</p>}
      {text(introduction.length ? introduction : chapters.length ? [BASE_INTRO] : [])}
      {legal(citedItems(data,data.introCitations || []),'El examen de fondo se realiza con fundamento en el ')}
      {examined.length > 0 && <><p className="mt-2">{OFFICE_EXAMINED}</p>{text(examined)}</>}
      {chapters.map(chapter => <section className="my-3" key={chapter.id}>
        <h4 className="font-bold">{chapter.number}. {chapter.title.toLocaleUpperCase('es-MX')}</h4>
        {text(officeParagraphs(chapter.lead))}
        {chapter.docs.map(d => <div className="my-2" key={d.id}><b>{d.label}: </b>{safeLink(d.url)
          ? <a className="underline" href={safeLink(d.url)} target="_blank" rel="noreferrer">{[docLabel(d),docDate(d.date,d.dateLabel)].filter(Boolean).join('. ')}</a>
          : [docLabel(d),docDate(d.date,d.dateLabel)].filter(Boolean).join('. ')}{text(officeParagraphs(d.parts))}</div>)}
        {chapter.findings.map((f,i) => <div className="my-2" key={f.id}>
          <p><b>{chapter.number}.{i+1}.</b> {f.where.trim()}</p>
          {text(officeParagraphs(f.problem))}
          {text(officeParagraphs(correctionText(f.request)))}
          {legal(f.citationItems,'Lo anterior, con fundamento en el ')}
        </div>)}
      </section>)}
      <div className="text-center">{text(officeParagraphs(data.meta.sign))}</div>
      <img src={'data:image/jpeg;base64,' + oficioPie} alt="Pie institucional IMPI" className="mt-4 w-full" />
    </article>
  </details>
}
export function Expediente() {
  const [data, setData] = useState<Case>(() => restoreCase(loadStorage(CASE_KEY)) || blankCase())
  const frame = regimeAt(data.meta.date)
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
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_5.5rem] gap-2">
          <div className="min-w-0">
            <Field label="Número de solicitud" value={data.meta.number} placeholder={DEFAULT_CASE_NUMBER}
              onChange={v => patchMeta('number', v)} onBlur={v => patchMeta('number', normalizeCaseNumber(v))} />
            {data.meta.number === DEFAULT_CASE_NUMBER && <p className={subtle + ' mt-1'}>Número de ejemplo. Sustitúyelo por el de tu solicitud.</p>}
          </div>
          <label className="block min-w-0 space-y-1 text-xs font-medium text-slate-700">
            <span>Año</span>
            <input key={caseYear(data.meta.number)} className={fieldStyle} defaultValue={caseYear(data.meta.number)}
              disabled={!caseYear(data.meta.number)} type="text" inputMode="numeric" maxLength={4} pattern="[0-9]{4}"
              onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
              onBlur={e => { const year = e.currentTarget.value; const next = changeCaseYear(data.meta.number, year); e.currentTarget.value = caseYear(next); if (next !== data.meta.number) patchMeta('number', next) }} />
          </label>
        </div>
        <Field label="Fecha de solicitud" type="date" value={data.meta.date} onChange={v => patchMeta('date', v)} />
        <div className="md:col-span-2"><Field label="Título de la invención" value={data.meta.title} onChange={v => patchMeta('title', v)} /></div>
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
        <OfficePreview data={data} />
        <div className="rounded-lg border border-[#d8e4c4] bg-[#f3f7e9] p-3">
          <p className="text-sm font-semibold text-[#40592e]">{frame?.label || 'Marco jurídico: falta la fecha de presentación'}</p>
          <p className={subtle}>Régimen general según la fecha de presentación, no la de prioridad. Los acuerdos y otras disposiciones se revisan por separado. Se bloquean las versiones incompatibles, no se presume qué artículo aplica.</p>
          <p className={subtle}><a href="https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPPI.pdf#page=108" target="_blank" rel="noreferrer" className="underline">Transitorios de la Ley</a>{' · '}<a href="https://sidof.segob.gob.mx/notas/docFuente/5786237" target="_blank" rel="noreferrer" className="underline">Transitorios del Reglamento</a></p>
        </div>
        <details className="rounded-lg border border-slate-200 p-3">
          <summary className={summaryStyle}>Encabezado, introducción y firma</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <label className="block min-w-0 space-y-1 text-xs font-medium text-slate-700">
                <span>Asunto</span>
                <select className={fieldStyle} value={OFFICE_SUBJECTS.find(subject => subject === data.meta.subject) || 'personalizado'}
                  onChange={e => patchMeta('subject', e.currentTarget.value === 'personalizado' ? '' : e.currentTarget.value)}>
                  {OFFICE_SUBJECTS.map((subject, index) => <option key={subject} value={subject}>{index === 0 ? 'Primer requisito de fondo' : 'Segundo requisito de fondo'}</option>)}
                  <option value="personalizado">Otro asunto</option>
                </select>
              </label>
              {!OFFICE_SUBJECTS.some(subject => subject === data.meta.subject) && <Field label="Asunto personalizado" value={data.meta.subject} onChange={v => patchMeta('subject', v)} />}
            </div>
            <Field label="Fecha del oficio" type="date" value={data.meta.issued} onChange={v => patchMeta('issued', v)} />
            <Field label="Destinatario" value={data.meta.applicant} onChange={v => patchMeta('applicant', v)} lines={2} />
            <Field label="Firma o cierre" value={data.meta.sign} onChange={v => patchMeta('sign', v)} lines={2} />
            <div className="sm:col-span-2"><Field label="Introducción (editable)" placeholder="Escribe aquí si deseas sustituir el texto base." value={data.meta.intro || BASE_INTRO} onChange={v => patchMeta('intro', v)} lines={3} /></div>
            <div className="sm:col-span-2"><ExaminedDocuments data={data} onManual={v => patchMeta('examined', v)}
              onToggle={(id, patch) => setData(previous => ({ ...previous, examinedDocs: { ...previous.examinedDocs,
                [id]: { ...(previous.examinedDocs?.[id] || emptyExaminedDoc()), ...patch } } }))} /></div>
            <div className="sm:col-span-2"><CitationPicker data={data} section="intro" selected={data.introCitations || []} onToggle={(citation, checked) => setData(previous => setOfficeCitation(previous, 'intro', citation, checked))} /></div>
          </div>
        </details>
        <details className="rounded-lg border border-slate-200 p-3">
          <summary className={summaryStyle}>Otros fundamentos <span className="ml-2 text-xs font-normal text-slate-600">({data.citations.filter(c => !c.id.startsWith('base:')).length})</span></summary>
          <p className={subtle + ' my-2'}>Si necesitas un artículo que no aparece en el apartado, captúralo aquí. Sólo se exporta si lo eliges en un requerimiento o en la introducción.</p>
          {frame && <Add label="Capturar otro fundamento" onClick={() => setData(previous => ({ ...previous, citations: [...previous.citations, { id: newId(), instrument: frame.law, article: '', version: '' }] }))} />}
          <div className="mt-2 space-y-2">{data.citations.filter(c => !c.id.startsWith('base:')).map(c => {
            const source = SOURCES.find(s => s.id === c.instrument)!
            return <div key={c.id} className="space-y-3 rounded-lg bg-slate-50 p-3">
              <label className="block space-y-1 text-xs font-medium text-slate-700">Instrumento
                <select className={fieldStyle} value={c.instrument} onChange={event => editCitation(c.id, { instrument: event.currentTarget.value as InstrumentId, article: '', version: '', url: '' })}>
                  {SOURCES.map(s => <option key={s.id} value={s.id} disabled={!instrumentAllowed(s.id, data.meta.date)}>{s.name}{s.id === 'lfppi-prev2026' ? ' (antes de abril de 2026)' : s.id === 'lfppi' ? ' (reforma de 2026)' : ''}</option>)}</select>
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
                <Remove label="Quitar fundamento" onClick={() => setData(previous => ({ ...previous, citations: deleteById(previous.citations, c.id), introCitations: (previous.introCitations || []).filter(id => id !== c.id),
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
              const enabled = event.currentTarget.checked; patchChapter(id, previous => ({ ...previous, enabled, findings: enabled && id !== 'estado' && !previous.findings.length ? [blankFinding()] : previous.findings }))
            }} className="mt-0.5 accent-teal-800" />{visible ? visible.number + '. ' : ''}{title}</label>
            {chapter.enabled && <div className="mt-3 space-y-2">
              <details className="rounded-lg border border-slate-200 p-2">
                <summary className={summaryStyle}>Texto base del apartado</summary>
                <div className="mt-2 space-y-2">
                  <Field label="Entrada del apartado" lines={2} value={chapter.lead ?? (id === 'estado' && !visible?.docs.length ? '' : CHAPTER_LEADS[id])}
                    onChange={v => patchChapter(id, previous => ({ ...previous, lead: v }))} />
                  {chapter.lead !== undefined && <Add label="Restaurar texto base" onClick={() => patchChapter(id, previous => ({ ...previous, lead: undefined }))} />}
                </div>
              </details>
              {chapter.findings.map((finding, i) => <div key={finding.id} className="space-y-2 rounded-lg bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-2"><strong className="text-xs text-slate-800">Requerimiento {i + 1}</strong><Remove label="Quitar requerimiento" onClick={() => patchChapter(id, previous => ({ ...previous, findings: deleteById(previous.findings, finding.id) }))} /></div>
                <Field label="Ubicación en la solicitud" placeholder="Página y líneas, figura o reivindicación" value={finding.where} onChange={v => editFinding(id, finding.id, { where: v })} />
                <Field label="Qué problema observas" value={finding.problem} onChange={v => editFinding(id, finding.id, { problem: v })} lines={2} />
                <Field label="Corrección que solicitas" placeholder="Precisar…, eliminar…, reponer…" value={finding.request} onChange={v => editFinding(id, finding.id, { request: v })} lines={2} />
                <p className={subtle}>El Word completa el inicio: «{CORRECTION_START}…».</p>
                <CitationPicker data={data} section={id} selected={finding.citations} onToggle={(citation, checked) =>
                  setData(previous => setOfficeCitation(previous, { chapter: id, findingId: finding.id }, citation, checked))} />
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
