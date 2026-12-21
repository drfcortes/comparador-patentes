import { SaxesParser } from 'saxes'

interface Env { EPO_OPS_KEY?: string; EPO_OPS_SECRET?: string; PATENTS_API_KEY?: string }
const ops = 'https://ops.epo.org/3.2'
const published = /^[A-Z]{2}[0-9]{3,16}[A-Z][0-9]{0,2}$/
const json = (data: unknown, status = 200) => Response.json(data, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
})
class ServiceError extends Error {
  constructor(message: string, public status = 502) { super(message) }
}
async function readLimited(response: { body: ReadableStream<Uint8Array> | null }, cap: number) {
  const reader = response.body?.getReader()
  if (!reader) return ''
  const decoder = new TextDecoder()
  let size = 0, content = ''
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) return content + decoder.decode()
      size += value.byteLength
      if (size > cap) throw new ServiceError('La respuesta o solicitud excede el tamaño permitido.', 413)
      content += decoder.decode(value, { stream: true })
    }
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock() }
}

export function parseOpsClaims(xml: string, publicationNumber: string): string {
  const sets: { language: string; claims: string[] }[] = []
  const stack: string[] = []
  let current: (typeof sets)[number] | undefined
  let code = '', country = '', number = '', readReference = false
  let capture = '', value = ''
  let claim: { number: string; parts: string[] } | undefined
  const parser = new SaxesParser({ xmlns: true })
  parser.on('doctype', () => { throw new Error('El XML de reivindicaciones no debe incluir DTD.') })
  parser.on('opentag', (tag) => {
    const parent = stack.at(-1)
    stack.push(tag.local)
    const attr = (name: string) => Object.values(tag.attributes).find(a => a.local === name)?.value ?? ''
    if (tag.local === 'fulltext-document') { sets.length = 0; code = country = number = '' }
    if (tag.local === 'document-id' && parent === 'publication-reference') {
      readReference = attr('document-id-type') !== 'epodoc'
      if (readReference) code = country = number = ''
    }
    if (readReference && parent === 'document-id' && stack.at(-3) === 'publication-reference' && ['country', 'doc-number', 'kind'].includes(tag.local)) {
      capture = tag.local; value = ''
    }
    if (tag.local === 'claims') { current = { language: attr('lang').toLowerCase(), claims: [] }; sets.push(current) }
    if (tag.local === 'claim' && current) claim = { number: attr('num'), parts: [] }
    if (tag.local === 'claim-text' && claim && capture !== 'claim-text') { capture = tag.local; value = '' }
  })
  const add = (txt: string) => { if (capture) value += txt }
  parser.on('text', add)
  parser.on('cdata', add)
  let matched: (typeof sets)[number][] = []
  parser.on('closetag', (tag) => {
    const name = tag.local
    if (capture === name && (name !== 'claim-text' || !stack.slice(0, -1).includes(name))) {
      const clean = value.replace(/\s+/g, ' ').trim()
      if (name === 'country') country = clean
      if (name === 'doc-number') number = clean
      if (name === 'kind') code = clean
      if (name === 'claim-text' && clean) claim?.parts.push(clean)
      capture = value = ''
    }
    if (name === 'claim' && claim && current) {
      let numbered = false
      let body = ''
      let id = Number(claim.number) || current.claims.length + 1
      const push = () => { if (body.trim()) current?.claims.push(`${id}. ${body.trim()}`) }
      for (const part of claim.parts) {
        const explicit = part.match(/^(\d{1,5})[.)]\s+/)
        if (explicit && (numbered || !body)) {
          push()
          numbered = true
          id = Number(explicit[1])
          body = part.slice(explicit[0].length)
        } else body += (body ? ' ' : '') + part
      }
      push()
      claim = undefined
    }
    if (name === 'document-id' && stack.at(-2) === 'publication-reference') readReference = false
    if (name === 'claims') current = undefined
    if (name === 'fulltext-document' && (country + number + code).toUpperCase() === publicationNumber) matched = [...sets]
    stack.pop()
  })
  parser.write(xml).close()
  const languages = ['es', 'en']
  return (languages.map(lang => matched.find(s => s.language === lang && s.claims.length)).find(Boolean)
    ?? matched.find(s => s.claims.length))?.claims.join('\n') ?? ''
}

// Use a request-local controller so the deadline covers the body as well.
async function fetchOps(path: string, init: RequestInit, limit: number, waitMs: number, stage: 'token' | 'claims') {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), waitMs)
  try {
    const response = await fetch(ops + path, { ...init, redirect: 'manual', signal: controller.signal })
    // Reject redirects without forwarding OPS credentials to another endpoint.
    if ([301, 302, 303, 307, 308].includes(response.status)) throw new ServiceError('La EPO devolvió una redirección no esperada.')
    return { status: response.status, ok: response.ok, body: response.ok ? await readLimited(response, limit) : '' }
  } catch (error) {
    if (error instanceof ServiceError) throw error
    if (controller.signal.aborted) throw new ServiceError('La EPO tardó demasiado en responder.', 504)
    throw new ServiceError(stage === 'token' ? 'No se pudo iniciar la conexión con la EPO.' : 'No se pudo descargar el documento de la EPO.')
  } finally { clearTimeout(timer) }
}
let activeToken: { secret: string; key: string; until: number; value: string } | undefined
async function token(key: string, secret: string) {
  if (activeToken?.key === key && activeToken.secret === secret && activeToken.until > Date.now()) return activeToken.value
  const response = await fetchOps('/auth/accesstoken', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + btoa(key + ':' + secret), 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: 'grant_type=client_credentials',
  }, 16_384, 12_000, 'token')
  if (!response.ok) throw opsFailure(response.status)
  let data: { access_token?: unknown; expires_in?: string | number }
  try { data = JSON.parse(response.body) as typeof data } catch { throw new ServiceError('La EPO devolvió una respuesta de acceso que no se pudo leer.') }
  if (typeof data?.access_token !== 'string' || !data.access_token) throw new ServiceError('La EPO no devolvió un acceso válido.')
  activeToken = { key, secret, value: data.access_token, until: Date.now() + Math.max(0, Number(data.expires_in ?? 0) - 60) * 1000 }
  return data.access_token
}
function opsFailure(status: number) {
  if (status === 429 || status === 403) return new ServiceError('La EPO limitó o denegó el acceso. Puedes intentar más tarde.', 503)
  if (status === 401 || status === 400) return new ServiceError('La EPO no aceptó la consulta o las credenciales.', 502)
  return new ServiceError('No se pudo consultar la EPO en este momento.')
}
export async function onRequestPost({ request, env }: { request: Request; env: Env }) {
  if (!env.EPO_OPS_KEY || !env.EPO_OPS_SECRET || !env.PATENTS_API_KEY)
    return json({ error: 'La consulta de EPO OPS aún no está configurada.' }, 503)
  if (request.headers.get('X-Patents-Key') !== env.PATENTS_API_KEY)
    return json({ error: 'Introduce la clave de acceso del comparador. No uses aquí las credenciales de la EPO.' }, 401)
  try {
    let input: { numbers?: unknown }
    try { input = JSON.parse(await readLimited(request, 4000)) as typeof input }
    catch (e) { if (e instanceof ServiceError) throw e; return json({ error: 'Solicitud inválida.' }, 400) }
    const raw: unknown = Array.isArray(input?.numbers) && input.numbers.length === 1 ? input.numbers[0] : null
    const number = typeof raw === 'string' && raw.length <= 45 ? raw.toUpperCase().replace(/[.\s-]+/g, '') : ''
    if (!published.test(number)) return json({ error: 'Escribe un número completo con su código de publicación, por ejemplo EP1000000A1.' }, 400)
    const path = number.replace(/^([A-Z]{2})(\d+)([A-Z]\d{0,2})$/, '$1.$2.$3')
    const auth = await token(env.EPO_OPS_KEY, env.EPO_OPS_SECRET)
    const response = await fetchOps('/rest-services/published-data/publication/docdb/' + path + '/claims', {
      headers: { Authorization: 'Bearer ' + auth, Accept: 'application/xml' },
    }, 2_000_000, 15_000, 'claims')
    if (response.status === 404) return json({ results: [], manualFallback: true })
    if (!response.ok) throw opsFailure(response.status)
    let claims: string
    try { claims = parseOpsClaims(response.body, number) } catch {
      throw new ServiceError('La EPO respondió, pero el comparador no pudo leer el XML de las reivindicaciones.')
    }
    return json({ results: claims ? [{ publication_number: number, title: '', claims }] : [], manualFallback: !claims })
  } catch (error) {
    return json({ error: error instanceof ServiceError && error.status !== 413 ? error.message : error instanceof ServiceError ? 'El texto excede el tamaño permitido.' : 'La consulta a la EPO no se completó. Puedes cargar las reivindicaciones manualmente.' }, error instanceof ServiceError ? error.status : 502)
  }
}
