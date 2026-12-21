export const CASE_KEY = 'comparador-expediente-v1'
export const CHAPTERS = [
  ['denominacion', 'De la denominación de la invención'],
  ['descripcion', 'Del capítulo descriptivo'],
  ['figuras', 'De las figuras'],
  ['reivindicaciones', 'Del capítulo reivindicatorio'],
  ['estado', 'Del estado de la técnica'],
  ['insuficiencia', 'De la insuficiencia descriptiva'],
  ['novedad', 'De la novedad'],
  ['resumen', 'Del resumen'],
  ['cumplimiento', 'Del cumplimiento de los requerimientos'],
] as const
export type ChapterId = typeof CHAPTERS[number][0]
export const STATUS = ['Sí', 'No', 'Parcial'] as const
export type NoveltyStatus = '' | typeof STATUS[number]
export const SOURCES = [
  { id: 'lfppi', name: 'Ley Federal de Protección a la Propiedad Industrial', version: 'Texto consultado: reforma DOF 13/11/2026', url: 'https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPPI.pdf' },
  { id: 'lfppi-prev2026', name: 'Ley Federal de Protección a la Propiedad Industrial', version: 'Régimen anterior a la reforma DOF 03/04/2026 · cotejar versión aplicable', url: 'https://www.dof.gob.mx/nota_detalle.php?codigo=5596010&fecha=01/07/2020' },
  { id: 'rlfppi', name: 'Reglamento de la Ley Federal de Protección a la Propiedad Industrial', version: 'Publicación DOF 28/04/2026', url: 'https://sidof.segob.gob.mx/notas/docFuente/5786237' },
  { id: 'lpi', name: 'Ley de la Propiedad Industrial', version: 'Histórica · abrogada a partir del 05/11/2020', url: 'https://www.diputados.gob.mx/LeyesBiblio/abro/lpi/LPI_abro.pdf' },
  { id: 'rlpi', name: 'Reglamento de la Ley de la Propiedad Industrial', version: 'Histórico · texto con reforma del 16/12/2016', url: 'https://www.diputados.gob.mx/LeyesBiblio/regley/Reg_LPI_161216.pdf' },
  { id: 'lfpa', name: 'Ley Federal de Procedimiento Administrativo', version: 'Texto consultado: reforma DOF 14/11/2025', url: 'https://www.condusef.gob.mx/documentos/marco_legal/LFPA.pdf' },
  { id: 'acuerdo-reglas', name: 'Acuerdo que establece las reglas para la presentación de solicitudes ante el IMPI', version: 'Compilación al 18/11/2020 · revisar modificaciones posteriores', url: 'https://www.gob.mx/cms/uploads/attachment/file/592948/14.Acuerdo.Reglas_presentaci_n.18.11.2020.pdf', updateUrl: 'https://dof.gob.mx/nota_detalle_popup.php?codigo=5798275' },
  { id: 'acuerdo-plazos', name: 'Acuerdo por el que se establecen los plazos de respuesta a diversos trámites ante el IMPI', version: 'Reforma de 2026 al artículo 11 · revisar transitorios', url: 'https://sidof.segob.gob.mx/notas/docFuente/5781994' },
] as const
export type InstrumentId = typeof SOURCES[number]['id']
export type DocumentD = { id: string; number: string; title: string; date: string; dateLabel: string; url: string; category: string; parts: string; claims: string; classification: string; comment: string; cited: boolean }
export type StrategyRow = { id: string; concept: string; field: string; terms: string }
export type NoveltyRow = { id: string; feature: string; statuses: Record<string, NoveltyStatus> }
export type Finding = { id: string; where: string; problem: string; request: string; citations: string[] }
export type Citation = { id: string; instrument: InstrumentId; article: string; version: string; url?: string }
export type Chapter = { enabled: boolean; findings: Finding[]; lead?: string }
export type Case = { version: 1; meta: { number: string; date: string; title: string; applicant: string; subject: string; issued: string; intro: string; examined?: string; sign: string }; docs: DocumentD[]; strategy: StrategyRow[]; novelty: NoveltyRow[]; chapters: Record<ChapterId, Chapter>; citations: Citation[]; introCitations?: string[]; examinedDocs?: ExaminedDocs; report: { scope: string; classification: string; databases: string; queries: string; closing: string } }
export type ExportKind = 'estrategia' | 'novedad' | 'oficio' | 'informe'
export const newId = (): string => crypto.randomUUID()
export const blankDoc = (id = newId()): DocumentD => ({ id, number: '', title: '', date: '', dateLabel: 'Publicación', url: '', category: '', parts: '', claims: '', classification: '', comment: '', cited: true })
export const blankStrategy = (): StrategyRow => ({ id: newId(), concept: '', field: '', terms: '' })
export const blankNovelty = (): NoveltyRow => ({ id: newId(), feature: '', statuses: {} })
export const blankFinding = (): Finding => ({ id: newId(), where: '', problem: '', request: '', citations: [] })
export const EXAMINED_DOCUMENTS = [
  { id: 'descripcion', title: 'Descripción', original: 'como originalmente fue presentada' },
  { id: 'reivindicaciones', title: 'Reivindicaciones', original: 'como originalmente fueron presentadas' },
  { id: 'resumen', title: 'Resumen', original: 'como originalmente fue presentado' },
  { id: 'figuras', title: 'Figuras', original: 'como originalmente fueron presentadas' },
  { id: 'solicitud', title: 'Solicitud y anexos de presentación', original: '' },
  { id: 'prioridad', title: 'Documento de prioridad', original: '' },
  { id: 'divulgacion', title: 'Documentación de divulgación previa', original: '' },
  { id: 'respuesta', title: 'Escrito de respuesta o modificación', original: '' },
  { id: 'secuencias', title: 'Listado de secuencias', original: '' },
  { id: 'deposito', title: 'Constancia de depósito de material biológico', original: '' },
] as const
type ExaminedId = typeof EXAMINED_DOCUMENTS[number]['id']
export type ExaminedDoc = { present: boolean; examined: boolean; location: string; original: boolean; note: string }
export type ExaminedDocs = Partial<Record<ExaminedId, ExaminedDoc>>
export const emptyExaminedDoc = (): ExaminedDoc => ({ present: false, examined: false, location: '', original: false, note: '' })
export function examinedOfficeRows(data: Case): { name: string; detail: string }[] {
  const lines = EXAMINED_DOCUMENTS.flatMap(spec => {
    const item = data.examinedDocs?.[spec.id]
    if (!item?.present || !item.examined) return []
    const raw = item.location.trim()
    const cleaned = raw.replace(/\s*[-–]\s*/g, ' a ')
    const location = /^\d+$/.test(raw) ? 'página ' + raw
      : /^\d+\s*(?:a|[-–])\s*\d+$/i.test(raw) ? 'páginas ' + cleaned : raw
    const details = [location, item.original ? spec.original : '', item.note.trim()]
      .map(value => value.replace(/[.,;\s]+$/, '')).filter(Boolean)
    return [{ name: spec.title, detail: (details.length ? ': ' + details.join(', ') : '') + '.' }]
  })
  return [...lines, ...officeParagraphs(data.meta.examined || '').map(line => {
    const separator = line.indexOf(':')
    return separator > 0 ? { name: line.slice(0, separator), detail: line.slice(separator) } : { name: '', detail: line }
  })]
}
export function examinedOfficeLines(data: Case) {
  return examinedOfficeRows(data).map(({ name, detail }) => name + detail)
}
export const DEFAULT_CASE_YEAR = '2026'
export const DEFAULT_CASE_NUMBER = 'MX/' + DEFAULT_CASE_YEAR + '/000123'
export const OFFICE_SUBJECTS = ['Se informa 1er requisito de fondo.', 'Se informa 2º requisito de fondo.'] as const
const caseYearPattern = /^(MX\/(?:[A-Z]\/)?)(\d{4})(?=\/)/i
export const caseYear = (number: string) => caseYearPattern.exec(number.trim())?.[2] || ''
export function changeCaseYear(number: string, year: string) {
  if (!/^\d{4}$/.test(year) || !caseYear(number)) return number
  return number.trim().replace(caseYearPattern, (_match, prefix: string) => prefix + year)
}
export function normalizeCaseNumber(number: string) {
  return number.trim().replace(/^(MX\/(?:[A-Z]\/)?\d{4}\/)(\d{1,5})$/i,
    (_match, prefix: string, code: string) => prefix + code.padStart(6, '0'))
}
export function blankCase(): Case {
  const chapters = {} as Case['chapters']
  for (const [id] of CHAPTERS) chapters[id] = { enabled: false, findings: [] }
  return { version: 1, meta: { number: DEFAULT_CASE_NUMBER, date: '', title: '', applicant: '', subject: OFFICE_SUBJECTS[0], issued: '', intro: '', examined: '', sign: '' }, docs: [], strategy: [], novelty: [], chapters, citations: [], introCitations: [], report: { scope: '', classification: '', databases: '', queries: '', closing: '' } }
}
const asObject = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {}
const asArray = (v: unknown): unknown[] => Array.isArray(v) ? v.slice(0, 400) : []
const str = (v: unknown) => typeof v === 'string' ? v.slice(0, 32000) : ''
const ref = (v: unknown) => str(v).slice(0, 120) || newId()
const textFields = <T extends Record<string, string>>(shape: T, raw: unknown): T => Object.fromEntries(Object.keys(shape).map(k => [k, str(asObject(raw)[k])])) as T
const unique = <T extends { id: string }>(items: T[]) => items.filter((item, i) => items.findIndex(candidate => candidate.id === item.id) === i)
export function restoreCase(raw: unknown): Case | null {
  const data = asObject(raw)
  if (data.version !== 1) return null
  const out = blankCase()
  out.meta = textFields(out.meta, data.meta)
  if (!out.meta.subject.trim()) out.meta.subject = OFFICE_SUBJECTS[0]
  const examined = asObject(data.examinedDocs)
  out.examinedDocs = {}
  for (const { id } of EXAMINED_DOCUMENTS) {
    if (!Object.hasOwn(examined, id)) continue
    const item = asObject(examined[id])
    const present = item.present === true
    out.examinedDocs[id] = { present, examined: present && item.examined === true, location: str(item.location), original: item.original === true, note: str(item.note) }
  }
  out.report = textFields(out.report, data.report)
  out.docs = unique(asArray(data.docs).map(item => {
    const d = asObject(item), id = ref(d.id)
    const { id: _id, cited: _cited, ...shape } = blankDoc(id)
    void _id; void _cited
    return { ...textFields(shape, d), id, cited: d.cited !== false }
  }))
  const validDocIds = new Set(out.docs.map(d => d.id))
  out.strategy = unique(asArray(data.strategy).map(item => { const d = asObject(item); return { id: ref(d.id), concept: str(d.concept), field: str(d.field), terms: str(d.terms) } }))
  out.novelty = unique(asArray(data.novelty).map(item => { const d = asObject(item); return { id: ref(d.id), feature: str(d.feature), statuses: Object.fromEntries(Object.entries(asObject(d.statuses)).filter(([id, value]) => validDocIds.has(id) && STATUS.some(status => status === value))) as Record<string, NoveltyStatus> } }))
  out.citations = unique(asArray(data.citations).flatMap(item => { const d = asObject(item), source = SOURCES.find(s => s.id === d.instrument); return source ? [{ id: ref(d.id), instrument: source.id, article: str(d.article), version: str(d.version), url: str(d.url) }] : [] }))
  const validCitationIds = new Set(out.citations.map(c => c.id))
  out.introCitations = [...new Set(asArray(data.introCitations).map(str).filter(id => validCitationIds.has(id)))]
  for (const [id] of CHAPTERS) {
    const item = asObject(asObject(data.chapters)[id]); out.chapters[id] = { enabled: item.enabled === true, ...(typeof item.lead === 'string' ? { lead: str(item.lead) } : {}), findings: unique(asArray(item.findings).map(rawFinding => { const f = asObject(rawFinding); return { id: ref(f.id), where: str(f.where), problem: str(f.problem), request: str(f.request), citations: [...new Set(asArray(f.citations).map(str).filter(x => validCitationIds.has(x)))] } })) }
  }
  return out
}
export function safeLink(text: string) {
  try { const url = new URL(text.trim()); return url.protocol === 'https:' && !url.username && !url.password ? url.href : '' } catch { return '' }
}
export const dLabel = (i: number) => 'D' + (i + 1)
const referencePattern = /⟦[^⟧]*⟧|(?<![\p{L}\p{N}_])D[1-9]\d{0,5}(?![\p{L}\p{N}_])/giu
const isNonCitation = (text: string, index: number) => /\bvitamina\s*$/iu.test(text.slice(Math.max(0,index-12),index))
const removedReference = (label: string) => '⟦Sustento retirado: ' + label + '⟧'

function updateReferenceText(text: string, translate: ReadonlyMap<string,string>) {
  const ranges = /⟦[^⟧]*⟧|(?<![\p{L}\p{N}_])D([1-9]\d{0,5})\s*(?:[-–—]|a)\s*D([1-9]\d{0,5})(?![\p{L}\p{N}_])/giu
  const expanded=text.replace(ranges,(token: string, a: string|undefined, b: string|undefined,index: number)=>{
    if(!a||!b||isNonCitation(text,index)) return token
    const from=Number(a),to=Number(b)
    if(to<from||to-from>400) return token
    const labels=Array.from({length:to-from+1},(_,i)=>'D'+(from+i))
    return labels.some(label=>translate.has(label)) ? labels.join(', ') : token
  })
  return expanded.replace(referencePattern, (token: string, index: number) =>
    !isNonCitation(expanded,index) ? translate.get(token.toUpperCase()) ?? token : token)
}
function markOldPublication(text: string, number: string, marker: string) {
  const publication=norm(number)
  if(!/^[A-Z]{2}\d{3,16}[A-Z]\d{0,2}$/.test(publication)) return text
  const explicit = new RegExp('⟦[^⟧]*⟧|(?<![\\p{L}\\p{N}_])'+Array.from(publication).join('[.\\t -]*')+'(?![\\p{L}\\p{N}_])','giu')
  return text.replace(explicit,token=>token.startsWith('⟦')?token:marker)
}
function updateReferenceProse(data: Case, rewrite: (text: string) => string): Case {
  const chapters = Object.fromEntries(CHAPTERS.map(([id]) => {
    const ch=data.chapters[id]
    return [id,{...ch, ...(ch.lead !== undefined ? { lead: rewrite(ch.lead) } : {}), findings:ch.findings.map(f=>({...f,where:rewrite(f.where),problem:rewrite(f.problem),request:rewrite(f.request)}))}]
  })) as Case['chapters']
  const examinedDocs = { ...data.examinedDocs }
  for (const { id } of EXAMINED_DOCUMENTS) {
    const item = examinedDocs[id]
    if (item) examinedDocs[id] = { ...item, location: rewrite(item.location), note: rewrite(item.note) }
  }
  return { ...data, chapters, examinedDocs,
    meta:{...data.meta, subject:rewrite(data.meta.subject), intro:rewrite(data.meta.intro), examined:rewrite(data.meta.examined || ''), sign:rewrite(data.meta.sign)},
    report:{...data.report,scope:rewrite(data.report.scope),closing:rewrite(data.report.closing)},
    docs:data.docs.map(d=>({...d,parts:rewrite(d.parts),claims:rewrite(d.claims),comment:rewrite(d.comment)})),
    novelty:data.novelty.map(n=>({...n,feature:rewrite(n.feature)})),
  }
}
export function appendCaseDocument(data: Case, doc = blankDoc()): Case {
  return data.docs.some(existing => existing.id === doc.id) ? data : {...data,docs:[...data.docs,doc]}
}
export function removeCaseDocument(data: Case, id: string): Case {
  const pos=data.docs.findIndex(doc=>doc.id===id)
  if(pos<0) return data
  const replacement = new Map<string,string>([[dLabel(pos),removedReference(dLabel(pos))]])
  for(let i=pos+1;i<data.docs.length;i++) replacement.set(dLabel(i),dLabel(i-1))
  const cleared=withoutReferenceEvidence(data,id,text=>markOldPublication(updateReferenceText(text,replacement),data.docs[pos].number,removedReference(dLabel(pos))))
  return {...cleared,docs:cleared.docs.filter(doc=>doc.id!==id)}
}
function withoutReferenceEvidence(data: Case, id: string, rewrite: (text: string) => string): Case {
  const updated=updateReferenceProse(data,rewrite)
  return {...updated,novelty:updated.novelty.map(row=>({...row,statuses:Object.fromEntries(Object.entries(row.statuses).filter(([key])=>key!==id))}))}
}
export function publicationReferenceLink(number: string) {
  const m=norm(number).match(/^([A-Z]{2})([0-9]{3,16})([A-Z][0-9]{0,2})$/)
  if(!m) return ''
  return 'https://worldwide.espacenet.com/publicationDetails/biblio?' + new URLSearchParams({CC:m[1],NR:m[2]+m[3],KC:m[3],FT:'D'})
}
export function changeCaseDocumentNumber(data: Case, id: string, number: string): Case {
  const pos=data.docs.findIndex(doc=>doc.id===id)
  if(pos<0) return data
  const old=data.docs[pos]
  const value=number.trim()
  if(old.number.trim()===value) return data
  if(!old.number.trim()||norm(value)===norm(old.number)) return {...data,docs:data.docs.map(doc=>doc.id===id?{...doc,number:value}:doc)}
  const label=dLabel(pos)
  const removed=removedReference(label)
  const replacement=new Map([[label,removed]])
  const updated=withoutReferenceEvidence(data,id,text=>markOldPublication(updateReferenceText(text,replacement),old.number,removed))
  return {...updated,docs:updated.docs.map(doc=>doc.id===id?{...blankDoc(id),number:value,url:publicationReferenceLink(value),cited:false}:doc)}
}

function missingReferences(data: Case, kind: 'oficio' | 'informe' | 'novedad') {
  const live = new Set(data.docs.flatMap((d,i) => docLabel(d) ? [dLabel(i)] : []))
  const fields: [string, string][] = []
  if (kind === 'oficio') {
    fields.push(['Asunto', data.meta.subject], ['Introducción', data.meta.intro], ['Documentos examinados', examinedOfficeLines(data).join('\n')], ['Firma', data.meta.sign])
    for (const ch of renderedOffice(data)) {
      fields.push(['Texto base de «' + ch.title + '»', ch.lead])
      ch.findings.forEach((f,i) => fields.push(
        ['Requisito '+ch.number+'.'+(i+1)+' · ubicación',f.where],
        ['Requisito '+ch.number+'.'+(i+1)+' · observación',f.problem],
        ['Requisito '+ch.number+'.'+(i+1)+' · requerimiento',f.request],
      ))
      ch.docs.forEach(d => fields.push(['Secciones citadas de '+d.label,d.parts]))
    }
  } else if (kind === 'informe') {
    fields.push(['Alcance',data.report.scope],['Observaciones',data.report.closing])
    data.docs.forEach((d,i)=>{ if(d.cited&&docLabel(d)) fields.push(
      ['Secciones citadas de '+dLabel(i),d.parts],['Reivindicaciones relacionadas de '+dLabel(i),d.claims],
      ['Comentario de '+dLabel(i),d.comment],
    ) })
  } else data.novelty.forEach((row,i)=>fields.push(['Característica '+(i+1),row.feature]))
  const issues = new Set<string>()
  for (const [where, text] of fields) {
    for (const m of text.matchAll(referencePattern)) {
      const label=m[0]
      if (label.startsWith('⟦Sustento retirado:')) issues.add(label.slice('⟦Sustento retirado: '.length,-1) + ' retirado en ' + where)
      else if (!label.startsWith('⟦') && !live.has(label.toUpperCase()) && !isNonCitation(text,m.index)) issues.add(label.toUpperCase() + ' en ' + where)
    }
  }
  return [...issues]
}

export const docLabel = (d: DocumentD) => [d.number.trim(), d.title.trim()].filter(Boolean).join(' · ')
export const terms = (row: StrategyRow) => row.terms.split(/\n/).map(term => term.trim()).filter(Boolean)
export const findingHasText = (f: Finding) => Boolean(f.where.trim() || f.problem.trim() || correctionBody(f.request))
export const BASE_INTRO = 'Como resultado del examen de fondo de la presente solicitud, se formulan los requerimientos que se indican a continuación.'
export const CORRECTION_START = 'Por lo anterior, deberá'
const existingClosure = /^(?:(?:por (?:lo anterior|consiguiente|tanto)|en consecuencia|asimismo)[,;]?\s+)?deberá(?=[\s:;,.…]|$)/i
export const correctionBody = (text: string) => text.trim().replace(existingClosure, '').replace(/^[\s:.,…]+/, '')
export function correctionText(text: string) {
  const value = text.trim()
  if (!correctionBody(value)) return ''
  return existingClosure.test(value) || /^(?:se (?:requiere|solicita)|deberán?\b)/i.test(value) ? value : CORRECTION_START + ' ' + value.replace(/^[A-ZÁÉÍÓÚÑÜ](?=[a-záéíóúñü])/, c => c.toLocaleLowerCase('es-MX'))
}
export const OFFICE_DEPARTMENT = [
  'DIRECCIÓN DIVISIONAL DE PATENTES',
  'SUBDIRECCIÓN DIVISIONAL DE EXAMEN DE FONDO DE',
  'PATENTES ÁREAS MECÁNICA, ELÉCTRICA Y DE',
  'REGISTROS DE DISEÑOS INDUSTRIALES Y MODELOS DE UTILIDAD',
  'COORDINACIÓN DEPARTAMENTAL DE EXAMEN ÁREA DISEÑOS',
  'INDUSTRIALES Y MODELOS DE UTILIDAD',
]
export const OFFICE_FONT = 'Noto Sans'
export type OfficeRun = { text: string; bold?: boolean }
export function emphasizeOfficeText(text: string, values: string[]): OfficeRun[] {
  const needles = [...new Set(values.map(value => value.trim()).filter(Boolean))].sort((a,b) => b.length-a.length)
  if (!needles.length) return [{text}]
  const runs: OfficeRun[] = []
  let at = 0
  while (at < text.length) {
    let best = text.length, hit = ''
    for (const value of needles) {
      const index = text.indexOf(value,at)
      if (index !== -1 && index < best) { best = index; hit = value }
    }
    if (best > at) runs.push({text:text.slice(at,best)})
    if (hit) runs.push({text:hit,bold:true})
    at = best + hit.length
  }
  return runs
}
export const OFFICE_EXAMINED = 'El examen fue realizado con base en los siguientes documentos de la solicitud:'
export const officeParagraphs = (text: string) => text.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
export function officeHeader(data: Case) {
  const { meta } = data
  const kind = /^(?:MX[/_ -]*)?U[/_ -]*[0-9]/i.test(meta.number.trim()) ? 'Registro de Modelo de Utilidad'
    : /^(?:MX[/_ -]*)?A[/_ -]*[0-9]/i.test(meta.number.trim()) ? 'Patente' : ''
  const longDate = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return ''
    const date = new Date(value + 'T00:00:00Z')
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return ''
    return new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeZone: 'UTC' }).format(date)
  }
  const intro = officeParagraphs(meta.intro)
  const writtenRef = intro.filter(text => /^ref\s*:/i.test(text))
  const filing = longDate(meta.date.trim()), issued = longDate(meta.issued.trim())
  const ref = meta.number.trim() || meta.title.trim() || filing ? (meta.number.trim() ? 'Su solicitud No. ' + meta.number.trim() : 'Su solicitud') +
    (kind ? ' de ' + kind : '') + (meta.title.trim() ? ', denominada «' + meta.title.trim() + '»' : '') +
    (filing ? ', presentada el ' + filing : '') + '.' : ''
  return { kind, issued, ref, writtenRef, refEmphasis: ['REF:', meta.number, meta.title, filing], recipient: officeParagraphs(meta.applicant), introduction: intro.filter(text => !/^ref\s*:/i.test(text)), examined: examinedOfficeRows(data), present: !officeParagraphs(meta.applicant).some(t => /^presente\.?$/i.test(t)) }
}
export const CHAPTER_LEADS: Record<ChapterId, string> = {
  denominacion: 'Respecto de la denominación de la invención, se formula el siguiente requerimiento.',
  descripcion: 'Del examen de la descripción se formulan los siguientes requerimientos.',
  figuras: 'Del examen de las figuras se formulan los siguientes requerimientos.',
  reivindicaciones: 'Del examen de las reivindicaciones se formulan los siguientes requerimientos.',
  estado: 'Como resultado de la búsqueda de anterioridades se citan los siguientes documentos.',
  insuficiencia: 'Las razones relativas a la suficiencia de la divulgación se exponen a continuación.',
  novedad: 'El análisis de novedad de la materia reivindicada se expone a continuación.',
  resumen: 'Del examen del resumen se formulan los siguientes requerimientos.',
  cumplimiento: 'Para atender los requerimientos formulados, deberá observar lo siguiente.',
}
export const LEGAL_TRANSITIONS = {
  law2020: '2020-11-05', reform2026: '2026-04-04', rules2026: '2026-07-23',
} as const
export function regimeAt(raw: string) {
  const date = new Date(raw + 'T00:00:00Z')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== raw) return null
  if (raw < LEGAL_TRANSITIONS.law2020) return { law: 'lpi', rules: 'rlpi', label: 'Régimen anterior: LPI y su Reglamento' } as const
  if (raw < LEGAL_TRANSITIONS.reform2026) return { law: 'lfppi-prev2026', rules: 'rlpi', label: 'LFPPI anterior a la reforma de abril de 2026 + Reglamento de la LPI' } as const
  if (raw < LEGAL_TRANSITIONS.rules2026) return { law: 'lfppi', rules: 'rlpi', label: 'LFPPI reformada en 2026 + Reglamento de la LPI' } as const
  return { law: 'lfppi', rules: 'rlfppi', label: 'LFPPI reformada en 2026 + su nuevo Reglamento' } as const
}
export function instrumentAllowed(instrument: InstrumentId, date: string) {
  const regime = regimeAt(date)
  if (!regime) return false
  if (instrument === 'lfppi' || instrument === 'lfppi-prev2026' || instrument === 'lpi') return instrument === regime.law
  if (instrument === 'rlfppi' || instrument === 'rlpi') return instrument === regime.rules
  // Other instruments may coexist, but always require manual selection and version review.
  return true
}
const preset = (instrument: InstrumentId, article: string, topic: string): Citation & { topic: string } => ({
  id: 'base:' + instrument + ':' + article, instrument, article, topic,
  version: SOURCES.find(source => source.id === instrument)!.version,
})
const law = (article: string, topic: string) => preset('lfppi', article, topic)
const oldLaw = (article: string, topic: string) => preset('lpi', article, topic)
const reg = (article: string, topic: string) => preset('rlfppi', article, topic)
const oldReg = (article: string, topic: string) => preset('rlpi', article, topic)
const rules = (article: string, topic: string) => preset('acuerdo-reglas', article, topic)
const claimSupport = law('94, fracción V','Claridad y sustento de las reivindicaciones')
const sufficient = law('94, fracción IV','Divulgación suficiente y realización técnica')
const newness = law('45, fracción I','Definición de novedad')
const background = law('45, fracción II','Definición de estado de la técnica')
const relevant = law('51','Estado de la técnica en el examen')
const models = law('58','Novedad y aplicación industrial del modelo de utilidad')
const limits = law('116','Sin materia adicional ni mayor alcance')
export const CITATION_PRESETS: Record<ChapterId | 'intro', Array<Citation & { topic: string }>> = {
  intro: [law('60','Tramitación de modelos de utilidad'), law('110','Examen de fondo'), law('111','Requerimiento derivado del examen de fondo'), oldLaw('30','Tramitación de modelos de utilidad'), oldLaw('53','Examen de fondo'), oldLaw('55','Requerimiento derivado del examen')],
  denominacion: [
    law('94, fracción III','Título breve, preciso y representativo'), law('95','Terminología técnica y expresiones improcedentes'), oldReg('25','Título breve y sin expresiones de fantasía'),
    law('96, fracción I','Correspondencia del título en la descripción'), reg('59, fracción I','Título en la descripción'), oldReg('28, fracción I','Título en la descripción')],
  descripcion: [
    sufficient, oldLaw('47, fracción I','Descripción clara y completa'), law('96','Claridad, concisión y congruencia'), law('96, fracción II','Campo técnico'),
    law('96, fracción III','Técnica anterior conocida por la persona solicitante'), law('96, fracción IV','Problema, solución y efectos ventajosos'),
    law('96, fracción V','Descripción de figuras y sus partes'), law('96, fracción VI','Forma de realización'), law('96, fracción VII','Aplicación industrial'),
    reg('59, fracción III','Descripción completa y concisa'), oldReg('28, fracciones IV y VI','Divulgación y forma de realización')],
  figuras: [
    sufficient, oldLaw('47, fracciones I y II','Comprensión de la descripción y dibujos necesarios'), oldReg('32','Dibujos necesarios en modelos de utilidad y diseños industriales'), law('94, fracción VII','Dibujos necesarios para comprender la invención'), law('96, fracción V','Correspondencia entre descripción y figuras'),
    reg('54, fracción IV','Esquemas, gráficas y diagramas'), reg('54, fracción V','Comprensión por una persona técnica y partes reivindicadas'),
    reg('55','Dibujos necesarios en modelos de utilidad y diseños industriales'), oldReg('30, fracciones IV y V','Representación y comprensión de la invención'),
    rules('6','Presentación material de las hojas de dibujo'),
    rules('9, fracción I','Textos y leyendas en dibujos'), rules('9, fracción II','Trazos negros y sin colores'),
    rules('9, fracción XII','Correspondencia de signos con la descripción'), rules('9, fracción XIII','Consistencia de signos de referencia')],
  reivindicaciones: [
    claimSupport, oldLaw('47, fracción III','Claridad y sustento de las reivindicaciones'), law('97','Reivindicaciones independientes y dependientes'), law('59','Objeto susceptible de registro como modelo de utilidad'),
    reg('52, fracción IV','Características técnicas esenciales'), reg('52, fracción VI','Primera reivindicación independiente'),
    oldReg('29, fracciones IV y VI','Características esenciales y primera reivindicación'), rules('12','Estructura de las reivindicaciones cuando proceda'), limits],
  insuficiencia: [sufficient, claimSupport, oldLaw('47, fracciones I y III','Suficiencia de la descripción y sustento'), law('96, fracción IV','Comprensión de la solución técnica'), law('96, fracción VI','Forma de realización'), limits],
  estado: [background, relevant, oldLaw('12, fracción II','Estado de la técnica'), law('52','Divulgación previa por la persona inventora o su causahabiente'), law('60','Tramitación de modelos de utilidad')],
  novedad: [newness, background, relevant, models, oldLaw('12, fracción I','Definición de novedad'), oldLaw('28','Novedad y aplicación industrial del modelo de utilidad'), law('48','Requisitos de patentabilidad'), law('52','Divulgación previa por la persona inventora o su causahabiente'), limits],
  resumen: [oldLaw('47, fracción IV','Finalidad del resumen'), law('94, fracción VI','Finalidad del resumen'), law('99','Contenido, claridad y concisión'), reg('53','Reglas aplicables al resumen'), oldReg('33','Reglas aplicables al resumen')],
  cumplimiento: [limits, law('111','Requerimiento derivado del examen de fondo'), law('117','Plazo adicional de respuesta')],
}
export function chapterPresets(section: ChapterId | 'intro', date: string) {
  const regime = regimeAt(date)
  return CITATION_PRESETS[section].flatMap(item => {
    const candidate = item.instrument === 'lfppi' && regime?.law === 'lfppi-prev2026'
      ? preset('lfppi-prev2026', item.article, item.topic) : item
    if (candidate.instrument === 'acuerdo-reglas' && date < '2020-11-19') return []
    return instrumentAllowed(candidate.instrument, date) ? [candidate] : []
  })
}
export function setOfficeCitation(data: Case, target: { chapter: ChapterId; findingId: string } | 'intro', citation: Citation, checked: boolean): Case {
  if (checked && !instrumentAllowed(citation.instrument, data.meta.date)) return data
  const toggle = (ids: string[]) => checked ? [...new Set([...ids, citation.id])] : ids.filter(id => id !== citation.id)
  const global = checked && !data.citations.some(item => item.id === citation.id) ? [...data.citations, citation] : data.citations
  if (target === 'intro') return { ...data, citations: global, introCitations: toggle(data.introCitations || []) }
  const chapter = data.chapters[target.chapter]
  return { ...data, citations: global, chapters: { ...data.chapters, [target.chapter]: { ...chapter,
    findings: chapter.findings.map(f => f.id === target.findingId ? { ...f, citations: toggle(f.citations) } : f) } } }
}
export function citedItems(data: Case, ids: string[]) {
  return ids.map(id => data.citations.find(c => c.id === id)).filter((c): c is Citation => Boolean(c?.article.trim() && c.version.trim()))
}
export const formatDate = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text) ? text.split('-').reverse().join('/') : text
export const searchAoa = (data: Case) => [
  ['Concepto', 'Campo', ...Array.from({ length: 8 }, (_, i) => 'Palabra clave ' + (i + 1))],
  ...data.strategy.filter(row => row.concept.trim() || row.terms.trim()).map(row => {
    const words = terms(row)
    return [row.concept.trim(), row.field.trim(), ...Array.from({ length: 8 }, (_, i) => words[i] || '')]
  }),
]
export const noveltyAoa = (data: Case) => [
  ['Características técnicas', ...data.docs.map((d, i) => [dLabel(i), docLabel(d)].filter(Boolean).join(': '))],
  ...data.novelty.filter(row => row.feature.trim()).map(row => [row.feature.trim(), ...data.docs.map(d => STATUS.find(s => s === row.statuses[d.id]) || '')]),
]
export function renderedOffice(data: Case) {
  return CHAPTERS.flatMap(([id, title]) => {
    const chapter = data.chapters[id]; if (!chapter.enabled) return []
    const findings = chapter.findings.filter(findingHasText).map(f => ({ ...f, citationItems: citedItems(data, f.citations) }))
    const docs = id === 'estado' ? data.docs.flatMap((d, i) => d.cited && docLabel(d) ? [{ ...d, label: dLabel(i) }] : []) : []
    return findings.length || docs.length ? [{ id, title, findings, docs, lead: chapter.lead ?? (id === 'estado' && !docs.length ? '' : CHAPTER_LEADS[id]) }] : []
  }).map((chapter, i) => ({ ...chapter, number: i + 1 }))
}
export function exportProblem(data: Case, kind: ExportKind): string {
  if (kind === 'estrategia') {
    const n = data.strategy.findIndex(row => terms(row).length > 8)
    if (n !== -1) return 'La fila ' + (n + 1) + ' tiene más de 8 términos. Divídela antes de exportar.'
  }
  if (kind === 'oficio') {
    const selected = [
      ...(data.introCitations || []),
      ...renderedOffice(data).flatMap(chapter => chapter.findings.flatMap(finding => finding.citations)),
    ]
    if (selected.length && !regimeAt(data.meta.date)) return 'Indica la fecha de presentación para verificar el marco jurídico de los fundamentos.'
    const wrong = data.citations.find(c => selected.includes(c.id) && !instrumentAllowed(c.instrument, data.meta.date))
    if (wrong) return 'El fundamento «' + wrong.article + ' · ' + SOURCES.find(s => s.id === wrong.instrument)!.name +
      '» no corresponde al marco por fecha. Quítalo o sustitúyelo antes de descargar.'
    if ((data.introCitations || []).some(id => !data.citations.some(c => c.id === id && c.article.trim() && c.version.trim() && (!c.url?.trim() || safeLink(c.url))))) return 'Revisa los fundamentos seleccionados para la introducción.'
    for (const [id, title] of CHAPTERS) {
      const chapter = data.chapters[id]
      if (!chapter.enabled) continue
      const incomplete = chapter.findings.find(f => findingHasText(f) && (!f.where.trim() || !f.problem.trim() || !correctionBody(f.request) || f.citations.some(id => !data.citations.some(c => c.id === id && c.article.trim() && c.version.trim() && (!c.url?.trim() || safeLink(c.url))))))
      if (incomplete) return 'Completa ubicación, problema, requerimiento y fundamentos seleccionados en «' + title + '».'
    }
  }
  if (kind === 'oficio' || kind === 'informe' || kind === 'novedad') {
    const issues = missingReferences(data, kind)
    if (issues.length) return 'Revisa las citas sin documento identificado: ' + issues.slice(0, 4).join('; ') +
      (issues.length > 4 ? ' y ' + (issues.length - 4) + ' más.' : '.') + ' Ajusta el texto o verifica la referencia antes de descargar.'
  }
  if (kind === 'oficio' || kind === 'informe') {
    const invalid = data.docs.findIndex(d => d.cited && d.url.trim() && !safeLink(d.url))
    if (invalid !== -1 && (kind === 'informe' || data.chapters.estado.enabled)) return dLabel(invalid) + ' necesita un enlace HTTPS válido.'
  }
  return ''
}
function norm(x: string) { return x.trim().toUpperCase().replace(/[\s.-]/g, '') }
export function importComparison(data: Case, raw: unknown): Case {
  let next = data
  for (const item of asArray(raw)) {
    const record = asObject(item), number = str(record.number).trim(), title = str(record.title).trim(), id = str(record.id).trim()
    if ((record.parked && !str(record.claims).trim()) || !id || (!number && !title) || next.docs.some(d => d.id === id || (norm(number) && norm(d.number) === norm(number)))) continue
    next = appendCaseDocument(next, { ...blankDoc(id), number, title, cited: false })
  }
  return next
}
export function importStrategy(data: Case, raw: unknown): Case {
  const rows = [...data.strategy]
  for (const item of asArray(raw)) {
    const record = asObject(item), id = str(record.id), concept = str(record.concept).trim(), field = str(record.field).trim(), text = asArray(record.terms).map(str).map(x => x.trim()).filter(Boolean)
    if (!id || record.enabled === false || (!concept && !text.length)) continue
    for (let i = 0; i < Math.max(1, Math.ceil(text.length / 8)); i++) {
      const nextId = 'strategy:' + id + ':' + i, terms = text.slice(i * 8, (i + 1) * 8).join('\n')
      if (!rows.some(row => row.id === nextId || (row.concept === concept && row.field === field && row.terms === terms))) rows.push({ id: nextId, concept, field, terms })
    }
  }
  return { ...data, strategy: rows }
}
