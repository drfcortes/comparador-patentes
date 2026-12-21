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
  { id: 'rlfppi', name: 'Reglamento de la Ley Federal de Protección a la Propiedad Industrial', version: 'Publicación DOF 28/04/2026', url: 'https://dof.gob.mx/abrirPDF.php?anio=2026&archivo=28042026-VES.pdf&repo=#page=2' },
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
export type Chapter = { enabled: boolean; findings: Finding[] }
export type Case = { version: 1; meta: { number: string; date: string; title: string; applicant: string; subject: string; issued: string; intro: string; examined?: string; sign: string }; docs: DocumentD[]; strategy: StrategyRow[]; novelty: NoveltyRow[]; chapters: Record<ChapterId, Chapter>; citations: Citation[]; report: { scope: string; classification: string; databases: string; queries: string; closing: string } }
export type ExportKind = 'estrategia' | 'novedad' | 'oficio' | 'informe'
export const newId = (): string => crypto.randomUUID()
export const blankDoc = (id = newId()): DocumentD => ({ id, number: '', title: '', date: '', dateLabel: 'Publicación', url: '', category: '', parts: '', claims: '', classification: '', comment: '', cited: true })
export const blankStrategy = (): StrategyRow => ({ id: newId(), concept: '', field: '', terms: '' })
export const blankNovelty = (): NoveltyRow => ({ id: newId(), feature: '', statuses: {} })
export const blankFinding = (): Finding => ({ id: newId(), where: '', problem: '', request: '', citations: [] })
export function blankCase(): Case {
  const chapters = {} as Case['chapters']
  for (const [id] of CHAPTERS) chapters[id] = { enabled: false, findings: [] }
  return { version: 1, meta: { number: '', date: '', title: '', applicant: '', subject: '', issued: '', intro: '', examined: '', sign: '' }, docs: [], strategy: [], novelty: [], chapters, citations: [], report: { scope: '', classification: '', databases: '', queries: '', closing: '' } }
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
  for (const [id] of CHAPTERS) {
    const item = asObject(asObject(data.chapters)[id]); out.chapters[id] = { enabled: item.enabled === true, findings: unique(asArray(item.findings).map(rawFinding => { const f = asObject(rawFinding); return { id: ref(f.id), where: str(f.where), problem: str(f.problem), request: str(f.request), citations: [...new Set(asArray(f.citations).map(str).filter(x => validCitationIds.has(x)))] } })) }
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
    return [id,{...ch,findings:ch.findings.map(f=>({...f,where:rewrite(f.where),problem:rewrite(f.problem),request:rewrite(f.request)}))}]
  })) as Case['chapters']
  return { ...data, chapters,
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
    fields.push(['Asunto', data.meta.subject], ['Introducción', data.meta.intro], ['Documentos examinados', data.meta.examined || ''], ['Firma', data.meta.sign])
    for (const ch of renderedOffice(data)) {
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
export const findingHasText = (f: Finding) => Boolean(f.where.trim() || f.problem.trim() || f.request.trim())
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
    const findings = chapter.findings.filter(findingHasText).map(f => ({ ...f, citationItems: f.citations.map(key => data.citations.find(c => c.id === key)).filter((c): c is Citation => Boolean(c?.article.trim() && c.version.trim())) }))
    const docs = id === 'estado' ? data.docs.flatMap((d, i) => d.cited && docLabel(d) ? [{ ...d, label: dLabel(i) }] : []) : []
    return findings.length || docs.length ? [{ id, title, findings, docs }] : []
  }).map((chapter, i) => ({ ...chapter, number: i + 1 }))
}
export function exportProblem(data: Case, kind: ExportKind): string {
  if (kind === 'estrategia') {
    const n = data.strategy.findIndex(row => terms(row).length > 8)
    if (n !== -1) return 'La fila ' + (n + 1) + ' tiene más de 8 términos. Divídela antes de exportar.'
  }
  if (kind === 'oficio') {
    for (const [id, title] of CHAPTERS) {
      const chapter = data.chapters[id]
      if (!chapter.enabled) continue
      const incomplete = chapter.findings.find(f => findingHasText(f) && (!f.where.trim() || !f.problem.trim() || !f.request.trim() || f.citations.some(id => !data.citations.some(c => c.id === id && c.article.trim() && c.version.trim() && (!c.url?.trim() || safeLink(c.url))))))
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
