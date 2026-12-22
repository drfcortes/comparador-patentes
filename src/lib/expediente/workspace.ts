import { blankCase, CASE_KEY, DEFAULT_CASE_NUMBER, newId, OFFICE_SUBJECTS, restoreCase } from './model'
import { strategyKey } from '../../utils/strategy'

export const WORKSPACE_KEY = 'comparador-expedientes-v2:'
export const ACTIVE_CASE = WORKSPACE_KEY + 'activa'
export const draftKeys = {
  office: CASE_KEY,
  strategy: strategyKey,
  comparison: 'comparador-documentos-semanticos-v2',
  claims: 'comparador-solicitud-claims-v1',
  comparisonResult: 'comparador-resultado-semantico-v1',
  discovery: 'comparador-busqueda-ops-v1',
  searchOptions: 'comparador-opciones-busqueda-v1',
} as const
export const stages = ['En análisis', 'En pausa', 'En espera de respuesta', 'Respuesta recibida', 'En revisión de respuesta', 'Concluida', 'Archivada'] as const
export type Stage = typeof stages[number]
export type DraftSlot = keyof typeof draftKeys
type Drafts = Partial<Record<DraftSlot, string>>
export type HistoryEntry = { id: string; at: string; kind: string; stage: Stage; note: string; drafts: Drafts }
export type WorkspaceCase = { id: string; updated: string; stage: Stage; drafts: Drafts; history: HistoryEntry[] }
type StoragePort = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem'>
export const workspaceChange = 'comparador:expedientes'
const caseKey = (id: string) => WORKSPACE_KEY + 'solicitud:' + id
const casePrefix = caseKey('')
const utc = () => new Date().toISOString()
const obj = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const str = (value: unknown) => typeof value === 'string' ? value : ''
const stageOf = (value: unknown): Stage => stages.find(stage => stage === value) || 'En análisis'
const parse = (raw: string | null) => {
  try { return raw === null ? null : JSON.parse(raw) as unknown } catch { return null }
}
const readDrafts = (raw: unknown): Drafts => {
  const source = obj(raw)
  return Object.fromEntries(Object.keys(draftKeys).flatMap(key => typeof source[key] === 'string' ? [[key, source[key]]] : []))
}
function unpack(raw: unknown): WorkspaceCase | null {
  const value = obj(raw), id = str(value.id)
  if (!id) return null
  return { id, updated: str(value.updated), stage: stageOf(value.stage), drafts: readDrafts(value.drafts),
    history: Array.isArray(value.history) ? value.history.flatMap(rawEntry => {
      const entry = obj(rawEntry)
      return str(entry.id) && str(entry.kind) ? [{ id: str(entry.id), at: str(entry.at), kind: str(entry.kind), stage: stageOf(entry.stage), note: str(entry.note), drafts: readDrafts(entry.drafts) }] : []
    }) : [] }
}
function save(storage: StoragePort, record: WorkspaceCase) {
  storage.setItem(caseKey(record.id), JSON.stringify(record))
  return record
}
export function readWorkspaceCase(storage: StoragePort, id: string): WorkspaceCase {
  const value = unpack(parse(storage.getItem(caseKey(id))))
  if (!value || value.id !== id) throw new Error('No se pudo abrir esta solicitud.')
  return value
}
export function caseLabel(record: WorkspaceCase) {
  const data = restoreCase(parse(record.drafts.office ?? null))
  const realNumber = data?.meta.number?.trim()
  return [realNumber && realNumber !== DEFAULT_CASE_NUMBER ? realNumber : '', data?.meta.title.trim()].filter(Boolean).join(' · ') || 'Solicitud sin identificar · ' + record.id.slice(-4).toUpperCase()
}
export function listWorkspaceCases(storage: StoragePort) {
  const records: WorkspaceCase[] = []
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    if (!key?.startsWith(casePrefix)) continue
    const id = key.slice(casePrefix.length)
    const record = unpack(parse(storage.getItem(key)))
    if (record?.id === id) records.push(record)
  }
  return records.sort((a,b) => b.updated.localeCompare(a.updated))
}
export function addWorkspaceCase(storage: StoragePort, drafts: Drafts = {}, history: HistoryEntry[] = [], stage: Stage = 'En análisis') {
  return save(storage, { id: newId(), stage, drafts, history, updated: utc() })
}
export function initializeWorkspace(storage: StoragePort) {
  const records = listWorkspaceCases(storage)
  const existing = records.find(c => c.id === storage.getItem(ACTIVE_CASE)) || records[0]
  if (existing) return existing.id
  const drafts: Drafts = {}
  for (const [slot, legacyKey] of Object.entries(draftKeys)) {
    const raw = storage.getItem(legacyKey)
    if (raw !== null) drafts[slot as DraftSlot] = raw
  }
  const legacy = storage.getItem('comparador-documentos-semanticos-v1')
  if (!drafts.comparison && legacy !== null) drafts.comparison = legacy
  const record = addWorkspaceCase(storage, drafts)
  storage.setItem(ACTIVE_CASE, record.id)
  return record.id
}
export function readDraft(storage: StoragePort, id: string, slot: DraftSlot) {
  return readWorkspaceCase(storage,id).drafts[slot] ?? null
}
export function writeDrafts(storage: StoragePort, id: string, patch: Partial<Record<DraftSlot, string | null>>,
  expected: Partial<Record<DraftSlot, string | null>> = {}) {
  const record = readWorkspaceCase(storage,id)
  const matches = (values: Partial<Record<DraftSlot, string | null>>) =>
    Object.entries(values).every(([slot, value]) => (record.drafts[slot as DraftSlot] ?? null) === value)
  if (!matches(expected)) throw new Error('Esta solicitud cambió en otra pestaña. No se sobrescribió lo que estaba guardado.')
  if (matches(patch)) return
  const drafts = { ...record.drafts }
  for (const [key, value] of Object.entries(patch)) {
    const slot = key as DraftSlot
    if (value == null) delete drafts[slot]
    else drafts[slot] = value
  }
  save(storage, { ...record, drafts, updated: utc() })
}
export function writeDraft(storage: StoragePort, id: string, slot: DraftSlot, value: string) {
  writeDrafts(storage,id,{ [slot]:value })
}
export function recordWorkspaceEvent(storage: StoragePort, id: string, stage: Stage, kind: string, note = '') {
  const current = readWorkspaceCase(storage,id)
  const at = utc()
  const entry: HistoryEntry = { id: newId(), stage, kind, at, note: note.trim(), drafts: current.drafts }
  return save(storage,{...current, stage, updated: at, history: [...current.history, entry]})
}
export function clearWorkspaceCase(storage: StoragePort, id: string) {
  readWorkspaceCase(storage,id)
  return save(storage,{id,updated:utc(),stage:'En análisis',drafts:{},history:[]})
}
export function prepareSecondRequirement(storage: StoragePort, id: string) {
  const current = readWorkspaceCase(storage,id)
  const office = restoreCase(parse(current.drafts.office ?? null)) || blankCase()
  if (office.meta.subject === OFFICE_SUBJECTS[1]) return current
  const at = utc(), stage = 'En revisión de respuesta'
  const entry: HistoryEntry = { id: newId(), at, stage, kind: 'Inicio del segundo requisito', note: '', drafts: current.drafts }
  office.meta.subject = OFFICE_SUBJECTS[1]
  office.meta.issued = ''
  return save(storage,{ ...current, stage, updated: at, history: [...current.history, entry], drafts: { ...current.drafts, office: JSON.stringify(office) } })
}
export function importWorkspaceBackup(storage: StoragePort, raw: unknown) {
  const record = obj(raw).type === 'comparador-solicitud' ? unpack(obj(raw).record) : null
  if (record) return addWorkspaceCase(storage, record.drafts, record.history, record.stage)
  const legacy = restoreCase(raw)
  return legacy ? addWorkspaceCase(storage,{office:JSON.stringify(legacy)}) : null
}
