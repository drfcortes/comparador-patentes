export const CASE_KEY = 'comparador-expediente-v1'
export const CHAPTERS = [
  ['denominacion', 'De la denominación de la invención'],
  ['descripcion', 'Del capítulo descriptivo'],
  ['figuras', 'De las figuras'],
  ['reivindicaciones', 'Del capítulo reivindicatorio'],
  ['estado', 'Del estado de la técnica'],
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
export type Case = { version: 1; meta: { number: string; date: string; title: string; applicant: string; subject: string; issued: string; intro: string; sign: string }; docs: DocumentD[]; strategy: StrategyRow[]; novelty: NoveltyRow[]; chapters: Record<ChapterId, Chapter>; citations: Citation[]; report: { scope: string; classification: string; databases: string; queries: string; closing: string } }
export type ExportKind = 'estrategia' | 'novedad' | 'oficio' | 'informe'
export const newId = (): string => crypto.randomUUID()
export const blankDoc = (id = newId()): DocumentD => ({ id, number: '', title: '', date: '', dateLabel: 'Publicación', url: '', category: '', parts: '', claims: '', classification: '', comment: '', cited: true })
export const blankStrategy = (): StrategyRow => ({ id: newId(), concept: '', field: '', terms: '' })
export const blankNovelty = (): NoveltyRow => ({ id: newId(), feature: '', statuses: {} })
export const blankFinding = (): Finding => ({ id: newId(), where: '', problem: '', request: '', citations: [] })
export function blankCase(): Case {
  const chapters = {} as Case['chapters']
  for (const [id] of CHAPTERS) chapters[id] = { enabled: false, findings: [] }
  return { version: 1, meta: { number: '', date: '', title: '', applicant: '', subject: '', issued: '', intro: '', sign: '' }, docs: [], strategy: [], novelty: [], chapters, citations: [], report: { scope: '', classification: '', databases: '', queries: '', closing: '' } }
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
  if (kind === 'oficio' || kind === 'informe') {
    const invalid = data.docs.findIndex(d => d.cited && d.url.trim() && !safeLink(d.url))
    if (invalid !== -1 && (kind === 'informe' || data.chapters.estado.enabled)) return dLabel(invalid) + ' necesita un enlace HTTPS válido.'
  }
  return ''
}
function norm(x: string) { return x.trim().toUpperCase().replace(/[\s.-]/g, '') }
export function importComparison(data: Case, raw: unknown): Case {
  const docs = [...data.docs]
  for (const item of asArray(raw)) {
    const record = asObject(item), number = str(record.number).trim(), title = str(record.title).trim(), id = str(record.id).trim()
    if ((record.parked && !str(record.claims).trim()) || !id || (!number && !title) || docs.some(d => d.id === id || (norm(number) && norm(d.number) === norm(number)))) continue
    docs.push({ ...blankDoc(id), number, title, cited: false })
  }
  return { ...data, docs }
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
