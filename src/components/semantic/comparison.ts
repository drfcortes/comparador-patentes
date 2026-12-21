type BoundClaims = { number: string; claims: string; title?: string; source?: string }
export type ClaimDoc = BoundClaims & { id: string; parked?: BoundClaims }
const publicationIdentity = (number: string) => number.trim().toUpperCase().replace(/[.\s-]+/g, '')

export function changeClaimPublication(doc: ClaimDoc, number: string): ClaimDoc {
  if (publicationIdentity(doc.number) === publicationIdentity(number)) return { ...doc, number }
  const parked = doc.claims.trim()
    ? { number: doc.number, claims: doc.claims, title: doc.title, source: doc.source }
    : doc.parked
  if (doc.parked && publicationIdentity(doc.parked.number) === publicationIdentity(number))
    return { ...doc, ...doc.parked, number, parked: doc.claims.trim() ? parked : undefined }
  return { ...doc, number, claims: '', title: undefined, source: undefined, parked }
}
export type Passage = { text: string; reference: string }
export type Evidence = {
  feature: Passage; match: Passage; score: number; literal: boolean
  onlyFeature: string[]; onlyMatch: string[]; onlyFeatureMaterial: string[]; onlyMatchMaterial: string[]
}
export type Comparison = { id: string; index: number; number: string; evidence: Evidence[]; score: number; limited: boolean }
export type RunOutput = { comparisons: Comparison[]; applicationLimited: boolean }
export type RunRequest = { type: 'run'; id: number; application: string; docs: ClaimDoc[] } | { type: 'cancel'; id: number }
export type RunMessage =
  | { type: 'progress'; id: number; text: string; done?: number; total?: number }
  | { type: 'complete'; id: number; result: RunOutput }
  | { type: 'error'; id: number; text: string }

const numberAtStart = /^(?:(?:claim|reivindicaci[oó]n)\s*)?(\d+)[.)]\s/i
const startNext = /\n\s*(?=(?:(?:claim|reivindicaci[oó]n)\s*)?\d+[.)]\s)|(?<=\.)\s+(?=(?:(?:claim|reivindicaci[oó]n)\s*)?\d+[.)]\s)/i

export function claimPassages(text: string, limit: number) {
  const pieces = text.replace(/\r/g, '').split(startNext)
  const passages: Passage[] = []
  const add = (s: string, reference: string) => passages.push({ text: s, reference })
  for (const raw of pieces) {
    const part = raw.trim()
    if (!part) continue
    if (passages.length >= limit) return { passages, limited: true }
    const number = part.match(numberAtStart)?.[1]
    const reference = number ? 'Reivindicación ' + number : ''
    if (part.length <= 1200) add(part, reference || 'Fragmento ' + (passages.length + 1))
    else for (let i = 0; i < part.length; i += 950) {
      if (passages.length >= limit) return { passages, limited: true }
      add(part.slice(i, i + 1100), reference || 'Fragmento ' + (passages.length + 1))
    }
  }
  return { passages, limited: false }
}

const dimension = /(?<![\p{L}\p{N}])([-−]?\d+(?:[.,]\d+)?(?:\s*(?:[-–−]|\ba\b|\bto\b)\s*[-−]?\d+(?:[.,]\d+)?)?)\s*(µm|μm|nm|mm|cm|km|mm²|cm²|m²|mL|m|kg|mg|g|kN|N|kPa|MPa|Pa|MHz|kHz|Hz|°C|°F|°|%)(?![\p{L}\p{N}²])/giu

function quantities(text: string) {
  const map = new Map<string, string>()
  for (const m of text.matchAll(dimension)) {
    const normalized = m[1].replace(/\s+/g, '').replace(/[–−]/g, '-').replace(/,/g, '.').replace(/to|a/gi, '-')
      + '\u0000' + m[2].replace('μ', 'µ').toLowerCase()
    if (!map.has(normalized)) map.set(normalized, m[0])
  }
  return map
}
export function explicitQuantities(first: string, second: string) {
  const a = quantities(first), b = quantities(second)
  return {
    onlyFeature: Array.from(a).filter(([k]) => !b.has(k)).slice(0, 8).map(([, v]) => v),
    onlyMatch: Array.from(b).filter(([k]) => !a.has(k)).slice(0, 8).map(([, v]) => v),
  }
}

// Surface only a small set of explicit material names, not inferred equivalence.
const materialPatterns = [
  /\bacero inoxidable\b|\bstainless steel\b/iu,
  /\bacero al carbono\b|\bcarbon steel\b/iu,
  /\baluminio\b|\balumini?um\b/iu,
  /\btitanio\b|\btitanium\b/iu,
  /\bcobre\b|\bcopper\b/iu,
  /\blat[oó]n\b|\bbrass\b/iu,
  /\bpolipropileno\b|\bpolypropylene\b/iu,
  /\bpolietileno\b|\bpolyethylene\b/iu,
  /\bpolicarbonato\b|\bpolycarbonate\b/iu,
  /\bsilicona\b|\bsilicone\b/iu,
  /\bfibra de vidrio\b|\bfi(?:ber|bre)glass\b/iu,
  /\bfibra de carbono\b|\bcarbon fi(?:ber|bre)\b/iu,
]
export function explicitMaterials(first: string, second: string) {
  const onlyFeatureMaterial: string[] = [], onlyMatchMaterial: string[] = []
  for (const pattern of materialPatterns) {
    const left = first.match(pattern)?.[0], right = second.match(pattern)?.[0]
    if (left && !right) onlyFeatureMaterial.push(left)
    if (right && !left) onlyMatchMaterial.push(right)
  }
  return { onlyFeatureMaterial, onlyMatchMaterial }
}

export function cosine(a: ArrayLike<number>, b: ArrayLike<number>) {
  let dot = 0, aa = 0, bb = 0
  for (let i = 0; i < Math.min(a.length, b.length); i++) { dot += a[i] * b[i]; aa += a[i] ** 2; bb += b[i] ** 2 }
  return aa && bb ? dot / Math.sqrt(aa * bb) : 0
}

const comparableText = (text: string) => text.replace(numberAtStart, '').replace(/\s+/g, ' ').trim()
export const wasCancelled = () => new DOMException('Análisis detenido.', 'AbortError')

export async function compareClaims(
  application: string, docs: ClaimDoc[], embed: (text: string) => Promise<Float32Array>,
  signal: AbortSignal, onProgress: (text: string, done?: number, total?: number) => void,
): Promise<RunOutput> {
  const source = claimPassages(application, 50)
  const selected = docs.flatMap((doc, index) => doc.claims.trim() ? [{ doc, index, ...claimPassages(doc.claims, 90) }] : [])
  if (!source.passages.length || !selected.length) throw new Error('Agrega las reivindicaciones de la solicitud y al menos un documento D.')
  const total = source.passages.length + selected.reduce((sum, d) => sum + d.passages.length, 0)
  const cache = new Map<string, Float32Array>()
  let done = 0
  function assertActive() { if (signal.aborted) throw wasCancelled() }
  async function vectors(passages: Passage[], stage: string) {
    const values: Float32Array[] = []
    for (const { text } of passages) {
      assertActive()
      let value = cache.get(text)
      if (!value) {
        value = await embed(text)
        assertActive()
        if (cache.size < 250) cache.set(text, value)
      }
      values.push(value)
      done++
      if (done % 5 === 0 || done === total) {
        onProgress(stage, done, total)
        // Schedule the next batch so cancel/edit messages can be processed under load.
        await new Promise<void>(resolve => setTimeout(resolve, 0))
      }
    }
    return values
  }
  const a = await vectors(source.passages, 'Analizando la solicitud')
  const comparisons: Comparison[] = []
  for (const target of selected) {
    assertActive()
    const stage = 'Comparando D' + (target.index + 1)
    onProgress(stage, done, total)
    const b = await vectors(target.passages, stage)
    const evidence = source.passages.map((feature, i) => {
      let best = 0, score = -1
      b.forEach((vector, j) => { const next = cosine(a[i], vector); if (next > score) { score = next; best = j } })
      const match = target.passages[best]
      return {
        feature, match, score: Math.max(0, Math.min(1, score)),
        literal: comparableText(feature.text) === comparableText(match.text),
        ...explicitQuantities(feature.text, match.text),
        ...explicitMaterials(feature.text, match.text),
      }
    })
    comparisons.push({ id: target.doc.id, index: target.index, number: target.doc.number,
      limited: target.limited, score: evidence.reduce((sum, e) => sum + e.score, 0) / evidence.length, evidence })
  }
  assertActive()
  return { comparisons: comparisons.sort((a, b) => b.score - a.score), applicationLimited: source.limited }
}
