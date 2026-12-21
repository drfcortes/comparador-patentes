export type RetrievedClaims = { publication_number: string; title?: string; claims: string }
export type LookupResult =
  | { kind: 'found'; entry: RetrievedClaims }
  | { kind: 'empty'; message: string }

export function normalizePublication(number: string) {
  return number.trim().toUpperCase().replace(/[.\s-]+/g, '')
}

export function publicationLink(number: string) {
  const n = normalizePublication(number)
  if (!/^[A-Z]{2}\d{3,16}[A-Z]\d{0,2}$/.test(n)) return undefined
  const base = 'https://worldwide.espacenet.com/publicationDetails/biblio'
  return base + '?CC=' + n.slice(0, 2) + '&NR=' + n.slice(2) + '&FT=D'
}

export type OpsQuotaReading = { used?: number; exhausted: boolean; checkedAt: number }

export function quotaFromResponse(headers: Headers): OpsQuotaReading | undefined {
  const time = headers.get('X-OPS-Quota-Checked-At')
  if (!time || !/^\d+$/.test(time) || !Number.isSafeInteger(Number(time)) || Number(time) > 8.64e15) return undefined
  const bytes = headers.get('X-OPS-Weekly-Used-Bytes')
  return { checkedAt: Number(time), used: bytes && /^\d+$/.test(bytes) && Number.isSafeInteger(Number(bytes)) ? Number(bytes) : undefined,
    exhausted: headers.get('X-OPS-Weekly-Exhausted') === '1' }
}

export async function requestOpsClaims(number: string, accessKey: string, signal: AbortSignal, receiveQuota?: (reading: OpsQuotaReading) => void): Promise<LookupResult> {
  const response = await fetch('/api/patents', {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json', 'X-Patents-Key': accessKey },
    body: JSON.stringify({ numbers: [number.trim()] }),
  })
  const quota = quotaFromResponse(response.headers)
  if (quota) receiveQuota?.(quota)
  let data: { error?: unknown; results?: unknown } | undefined
  try { data = await response.json() as typeof data } catch {
    if (signal.aborted) throw new DOMException('Consulta cancelada.', 'AbortError')
    throw new Error('El servidor no devolvió una respuesta válida. Puedes cargar las reivindicaciones manualmente.')
  }
  if (!response.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'No se pudo consultar la EPO. Puedes cargar el texto manualmente.')
  if (!Array.isArray(data?.results)) throw new Error('El servidor respondió sin un resultado verificable. Puedes cargar el texto manualmente.')
  const requested = normalizePublication(number)
  const found = data.results.find((row): row is RetrievedClaims => !!row && typeof row === 'object'
    && typeof row.publication_number === 'string' && normalizePublication(row.publication_number) === requested
    && typeof row.claims === 'string' && !!row.claims.trim())
  return found ? { kind: 'found', entry: found } : {
    kind: 'empty',
    message: 'La EPO no devolvió reivindicaciones para ' + requested + '. Verifica la publicación exacta o pega sus reivindicaciones en este documento. No se cambió tu texto.',
  }
}
