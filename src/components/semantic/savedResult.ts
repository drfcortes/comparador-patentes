import { claimPassages, type ClaimDoc, type RunOutput } from './comparison'
import { normalizePublication } from './opsLookup'

export type SavedComparison = { version: 1; at: string; result: RunOutput }
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const score = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1
const texts = (v: unknown) => Array.isArray(v) && v.every(item => typeof item === 'string')
const samePassage = (v: unknown, passage: { text: string; reference: string }) =>
  object(v) && v.text === passage.text && v.reference === passage.reference

export function restoreComparison(raw: string | null, docs: ClaimDoc[], application: string): SavedComparison | undefined {
  if (!raw) return
  try {
    const data: unknown = JSON.parse(raw)
    if (!object(data) || data.version !== 1 || typeof data.at !== 'string' || !Number.isFinite(Date.parse(data.at)) ||
        !object(data.result) || !Array.isArray(data.result.comparisons) || !application.trim()) return
    const source = claimPassages(application, 50)
    const expected = docs.filter(doc => doc.claims.trim()).length
    if (!expected || data.result.comparisons.length !== expected || data.result.applicationLimited !== source.limited) return
    const seen = new Set<number>()
    for (const c of data.result.comparisons) {
      if (!object(c) || typeof c.index !== 'number' || !Number.isInteger(c.index) || seen.has(c.index) ||
          typeof c.number !== 'string' || !score(c.score) || !Array.isArray(c.evidence) ||
          c.evidence.length !== source.passages.length) return
      const doc = docs[c.index]
      if (!doc?.claims.trim() || doc.id !== c.id || normalizePublication(doc.number) !== normalizePublication(c.number)) return
      seen.add(c.index)
      const target = claimPassages(doc.claims, 90)
      if (c.limited !== target.limited || !c.evidence.every((e: unknown, i: number) =>
        object(e) && samePassage(e.feature, source.passages[i]) &&
        target.passages.some(p => samePassage(e.match, p)) && score(e.score) && typeof e.literal === 'boolean' &&
        [e.onlyFeature, e.onlyMatch, e.onlyFeatureMaterial, e.onlyMatchMaterial].every(texts))) return
    }
    return data as SavedComparison
  } catch { return undefined }
}
