import { SaxesParser } from 'saxes'

interface Env { EPO_OPS_KEY?: string; EPO_OPS_SECRET?: string; PATENTS_API_KEY?: string }
const ops = 'https://ops.epo.org/3.2'
const published = /^[A-Z]{2}[0-9]{3,16}[A-Z][0-9]{0,2}$/
const json = (data: unknown, status = 200, quota?: Record<string,string>) => Response.json(data, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...quota },
})
type OpsStage = 'token' | 'claims' | 'search'
type ReportQuota = (headers: Headers, status: number, stage: OpsStage, body?: string) => void
// Only known, constant diagnostics may leave the server. Never include XML or queries.
const knownFaults = ['CLIENT.RobotDetected','CLIENT.NotFound','SERVER.EntityNotFound','CLIENT.InvalidReference','CLIENT.WrongReferenceFormatting','CLIENT.InvalidQuery','CLIENT.CQL','CLIENT.AmbiguousRequest','CLIENT.MethodNotAllowed','SERVER.LimitedServerResources','SERVER.DomainAccess'] as const
export function opsFaultCode(body: string): string | undefined {
  if (/developer account is blocked/i.test(body)) return 'developer-account-blocked'
  if (/blacklisting/i.test(body)) return 'blacklisting'
  return knownFaults.find(code=>body.toLowerCase().includes(code.toLowerCase()))
}
export function opsQuotaHeaders(headers: Headers, checkedAt = Date.now()) {
  const names = { used: 'X-OPS-Weekly-Used-Bytes', exhausted: 'X-OPS-Weekly-Exhausted', checked: 'X-OPS-Quota-Checked-At' }
  const raw = headers.get('X-RegisteredQuotaPerWeek-Used')?.trim()
  const numeric = raw && /^\d+$/.test(raw) && Number.isSafeInteger(Number(raw)) ? String(Number(raw)) : undefined
  const exhausted = headers.get('X-Rejection-Reason')?.trim().toLowerCase() === 'registeredquotaperweek'
  return { [names.checked]: String(checkedAt), ...(numeric !== undefined ? { [names.used]: numeric } : {}), ...(exhausted ? { [names.exhausted]: '1' } : {}) }
}
// EPO v3.2 §2.3.3: service limits are per 60-second window. Only
// publish whitelisted telemetry; never send upstream credentials or error bodies.
export function opsControlHeaders(headers: Headers, status: number, stage: 'token'|'claims'|'search', now=Date.now()) {
  const result: Record<string,string>={'X-OPS-Upstream-Status':String(status),'X-OPS-Stage':stage}
  const raw=headers.get('X-Throttling-Control')||''
  const system=raw.match(/^(idle|busy|overloaded)\s*\(/i)?.[1]
  if(system)result['X-OPS-Service-State']=system.toLowerCase()
  for(const service of ['search','retrieval']){
    const m=raw.match(new RegExp('(?:^|[ (,:])'+service+'=(green|yellow|red|black):(\\d{1,4})(?=[, )]|$)','i'))
    if(m){result['X-OPS-'+service+'-Light']=m[1].toLowerCase();result['X-OPS-'+service+'-Limit']=String(Number(m[2]))}
  }
  const reason=(headers.get('X-Rejection-Reason')||'').trim().toLowerCase()
  const reasons:Record<string,string>={registeredquotaperweek:'weekly-quota',individualquotaperhour:'hourly-quota',registeredpayingquotaperweek:'weekly-quota'}
  if(Object.hasOwn(reasons,reason))result['X-OPS-Rejection']=reasons[reason]
  const retry=headers.get('Retry-After')?.trim()
  let delay=0
  // OPS documents the millisecond form (e.g. 60000). Also accept
  // short HTTP delta-seconds and HTTP date, erring toward longer waits.
  if(retry&&/^\d+$/.test(retry)){const n=Number(retry);if(Number.isSafeInteger(n)&&n>0)delay=n>=1000?n:n*1000}
  else if(retry){const date=Date.parse(retry);if(Number.isFinite(date))delay=Math.max(0,date-now)}
  const advertisedDelay=delay
  const kind=stage==='search'?'search':'retrieval'
  if(result['X-OPS-'+kind+'-Light']==='black'||status===429)delay=Math.max(delay,60_000)
  if(result['X-OPS-Rejection']==='hourly-quota')delay=Math.max(delay,3_600_000)
  if(result['X-OPS-Rejection']==='weekly-quota'){
    const d=new Date(now);const days=(8-d.getUTCDay())%7||7;const midnight=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()+days)
    delay=Math.max(delay,midnight-now)
  }
  if(delay>0&&Number.isSafeInteger(Math.ceil(now+delay))){
    result['X-OPS-Retry-At']=String(Math.ceil(now+delay))
    result['X-OPS-Retry-Source']=advertisedDelay>0&&advertisedDelay===delay?'provider':'estimate'
  }
  return result
}
type OpsFailureCode='quota'|'throttled'|'denied'|'invalid-query'|'resources'|'upstream'|'credentials'
class ServiceError extends Error {
  constructor(message: string, public status = 502, public code?:OpsFailureCode) { super(message) }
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
async function fetchOps(path: string, init: RequestInit, limit: number, waitMs: number, stage: 'token' | 'claims' | 'search', report?: ReportQuota) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), waitMs)
  try {
    const response = await fetch(ops + path, { ...init, redirect: 'manual', signal: controller.signal })
    // Reject redirects without forwarding OPS credentials to another endpoint.
    if ([301, 302, 303, 307, 308].includes(response.status)) throw new ServiceError('La EPO devolvió una redirección no esperada.')
    if(stage!=='token'||!response.ok)report?.(response.headers,response.status,stage)
    const body=response.ok?await readLimited(response,limit):await readLimited(response,16_384).catch(()=>'')
    if(!response.ok)report?.(response.headers,response.status,stage,body)
    return { status: response.status, ok: response.ok, body, headers:response.headers }
  } catch (error) {
    if (error instanceof ServiceError) throw error
    if (controller.signal.aborted) throw new ServiceError('La EPO tardó demasiado en responder.', 504)
    throw new ServiceError(stage === 'token' ? 'No se pudo iniciar la conexión con la EPO.' : stage === 'search' ? 'No se pudo buscar en la EPO.' : 'No se pudo descargar el documento de la EPO.')
  } finally { clearTimeout(timer) }
}
let activeToken: { secret: string; key: string; until: number; value: string } | undefined
async function token(key: string, secret: string, report?:ReportQuota) {
  if (activeToken?.key === key && activeToken.secret === secret && activeToken.until > Date.now()) return activeToken.value
  const response = await fetchOps('/auth/accesstoken', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + btoa(key + ':' + secret), 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: 'grant_type=client_credentials',
  }, 16_384, 12_000, 'token', report)
  if (!response.ok) throw opsFailure(response,'token')
  let data: { access_token?: unknown; expires_in?: string | number }
  try { data = JSON.parse(response.body) as typeof data } catch { throw new ServiceError('La EPO devolvió una respuesta de acceso que no se pudo leer.') }
  if (typeof data?.access_token !== 'string' || !data.access_token) throw new ServiceError('La EPO no devolvió un acceso válido.')
  activeToken = { key, secret, value: data.access_token, until: Date.now() + Math.max(0, Number(data.expires_in ?? 0) - 60) * 1000 }
  return data.access_token
}
function opsFailure(response: {status:number;body:string;headers:Headers},stage:'search'|'claims'|'token') {
  const {status,body,headers}=response
  const control=opsControlHeaders(headers,status,stage)
  const code=control['X-OPS-Rejection']
  if(code==='weekly-quota')return new ServiceError('OPS agotó la cuota semanal gratuita. La búsqueda está guardada.',503,'quota')
  if(code==='hourly-quota')return new ServiceError('OPS alcanzó su cuota por hora. Espera a que se restablezca.',503,'quota')
  const fault=opsFaultCode(body)
  if(status===403&&fault==='CLIENT.RobotDetected')return new ServiceError('OPS detectó tráfico automatizado fuera de sus límites (CLIENT.RobotDetected). Consulta a soporte; no se reintentará automáticamente.',503,'denied')
  if(status===403&&(fault==='developer-account-blocked'||fault==='blacklisting'))return new ServiceError('OPS indica un bloqueo de acceso ('+fault+'). Consulta a soporte; no se reintentará automáticamente.',503,'denied')
  if(status===429||status===403){
    if(control['X-OPS-Retry-At']||/fair use policy/i.test(body))return new ServiceError('OPS está limitando temporalmente las consultas. La búsqueda puede reanudarse después de la pausa indicada.',503,'throttled')
    return new ServiceError('OPS rechazó la consulta (HTTP '+status+'). No se recibió un plazo de reanudación; no se reintentará automáticamente.',503,'denied')
  }
  if(status===400||status===404&&/CLIENT\.InvalidReference|CLIENT\.WrongReferenceFormatting|CLIENT\.InvalidQuery|CLIENT\.CQL/i.test(body))return new ServiceError('OPS no aceptó la solicitud (HTTP '+status+'). Revisa la expresión o la referencia.',400,'invalid-query')
  if(status===408||status===503&&/SERVER\.LimitedServerResources|smaller chunks/i.test(body))return new ServiceError('OPS no pudo procesar esta consulta con el rango solicitado (HTTP '+status+'). Acota la combinación.',503,'resources')
  if(status===401)return new ServiceError('La EPO no aceptó las credenciales de la integración (HTTP 401).',502,'credentials')
  return new ServiceError('OPS no completó la solicitud (HTTP '+status+').',502,'upstream')
}
const searchFields = new Set(['ti', 'ab', 'ta', 'cl', 'ipc', 'cpc'])
const classification = new Set(['cl', 'ipc', 'cpc'])
const searchPageSize = 6

export function buildOpsSearch(groups: unknown, before: unknown) {
  if (!Array.isArray(groups) || !groups.length || groups.length > 16)
    throw new ServiceError('Usa entre 1 y 16 conceptos habilitados por consulta OPS.', 400)
  const clauses = groups.map((group: { field?: unknown; terms?: unknown; operator?: unknown } | null) => {
    const field = group?.field
    if (typeof field !== 'string' || !searchFields.has(field) || !Array.isArray(group?.terms)
      || !group.terms.length || group.terms.length > 24)
      throw new ServiceError('La estrategia contiene un campo o un grupo que OPS no admite.', 400)
    const op = classification.has(field) || group.operator === '=' ? '=' : ' all '
    return '(' + group.terms.map((raw: unknown) => {
      if (typeof raw !== 'string' || !raw.trim() || raw.length > 170 || !/^[\p{L}\p{M}\p{N} ./,:%+()*?#_'’-]+$/u.test(raw))
        throw new ServiceError('Revisa los caracteres de tus palabras clave. No incluyas sintaxis ni comillas dobles en una celda.', 400)
      return field + op + '"' + raw.trim() + '"'
    }).join(' OR ') + ')'
  })
  if (before != null && before !== '') {
    if (typeof before !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(before) || !Number.isFinite(Date.parse(before)) ||
      new Date(before).toISOString().slice(0, 10) !== before)
      throw new ServiceError('Indica una fecha de publicación válida.', 400)
    clauses.push('pd < "' + before.replaceAll('-', '') + '"')
  }
  const query = clauses.join(' AND ')
  if (query.length > 4800) throw new ServiceError('Reduce las alternativas o divide la tabla para buscar en OPS.', 400)
  return query
}

export function parseOpsSearch(xml: string) {
  const rows = new Map<string, { publication_number: string; date: string; title?: string }>()
  const titles = new Map<string, { value: string; priority: number }>()
  let exchange = '', title = '', titlePriority = 0, captureTitle = false
  const stack: string[] = []
  const values = { country: '', 'doc-number': '', kind: '', date: '' }
  let inDoc = 0, total: number | undefined, rangeEnd: number | undefined
  let field: keyof typeof values | undefined
  const p = new SaxesParser({ xmlns: true })
  p.on('doctype', () => { throw new Error('DTD no permitido') })
  p.on('opentag', tag => {
    const parent = stack.at(-1)
    stack.push(tag.local)
    const attr = (name: string) => Object.values(tag.attributes).find(a => a.local === name)?.value ?? ''
    if (tag.local === 'exchange-document') {
      exchange=(attr('country')+attr('doc-number')+attr('kind')).toUpperCase()
    }
    if (exchange && tag.local==='invention-title') {
      title=''; captureTitle=true
      titlePriority=attr('lang')==='es'?3:attr('lang')==='en'?2:1
    }
    if (tag.local === 'biblio-search' && /^\d+$/.test(attr('total-result-count'))) total = Number(attr('total-result-count'))
    if (tag.local === 'range' && parent === 'biblio-search' && /^\d+$/.test(attr('end'))) rangeEnd = Number(attr('end'))
    if (parent === 'publication-reference' && tag.local === 'document-id' && attr('document-id-type') === 'docdb') {
      inDoc = stack.length
      values.country = values['doc-number'] = values.kind = values.date = ''
    }
    if (inDoc && stack.length === inDoc + 1 && Object.hasOwn(values, tag.local)) field = tag.local as keyof typeof values
  })
  p.on('text', text => { if (field) values[field] += text; if(captureTitle) title+=text })
  p.on('closetag', (tag) => {
    if(tag.local==='invention-title'&&captureTitle){
      captureTitle=false
      const value=title.replace(/\s+/g,' ').trim().slice(0,600)
      if(value&&published.test(exchange)&&(!titles.has(exchange)||titles.get(exchange)!.priority<titlePriority))titles.set(exchange,{value,priority:titlePriority})
    }
    if(tag.local==='exchange-document') exchange=''
    if (inDoc && stack.length === inDoc + 1) field = undefined
    if (inDoc && stack.length === inDoc) {
      const n = (values.country.trim() + values['doc-number'].trim() + values.kind.trim()).toUpperCase()
      if (published.test(n)) {
        const raw = values.date.trim()
        const date = /^\d{8}$/.test(raw) ? raw.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3') : ''
        const parsed = date ? Date.parse(date) : NaN
        const valid = date >= '1800-01-01' && Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0,10) === date
        rows.set(n, { publication_number: n, date: valid ? date : '' })
      }
      inDoc = 0
    }
    stack.pop()
  })
  p.write(xml).close()
  if (total === undefined || !Number.isSafeInteger(total)) throw new Error('Resultado OPS sin alcance verificable')
  return { total, rangeEnd, candidates: [...rows.values()].map(row=>titles.has(row.publication_number)?{...row,title:titles.get(row.publication_number)!.value}:row) }
}

async function searchOps(input: { groups?: unknown; before?: unknown; start?: unknown }, env: Required<Env>, report: ReportQuota) {
  const query = buildOpsSearch(input.groups, input.before)
  const start = input.start
  if (typeof start !== 'number' || !Number.isInteger(start) || start < 1 || start > 2000)
    throw new ServiceError('Tanda de resultados inválida.', 400)
  const end = Math.min(2000, start + searchPageSize - 1)
  const auth = await token(env.EPO_OPS_KEY, env.EPO_OPS_SECRET,report)
  const response = await fetchOps('/rest-services/published-data/search/biblio?' + new URLSearchParams({ q: query, Range: start + '-' + end }), {
    headers: { Authorization: 'Bearer ' + auth, Accept: 'application/xml', 'X-OPS-Range': start + '-' + end },
  }, 1_500_000, 15_000, 'search', report)
  // A missing resource or proxy 404 is not evidence of zero search hits.
  if (response.status === 404 && opsFaultCode(response.body)==='SERVER.EntityNotFound' && /\b(no results?(?: were)? found|no search results|no matches(?: were)? found|zero results)\b/i.test(response.body)) return { query, start, total: 0, candidates: [], next: null }
  if (!response.ok) throw opsFailure(response,'search')
  let page: ReturnType<typeof parseOpsSearch>
  try { page = parseOpsSearch(response.body) } catch { throw new ServiceError('No se pudo leer la lista de publicaciones que devolvió OPS.') }
  const last = page.rangeEnd != null && page.rangeEnd >= start && page.rangeEnd <= end ? page.rangeEnd : end
  return {
    query, start, total: page.total, candidates: page.candidates.filter(row => !input.before || !row.date || row.date < String(input.before)).slice(0, searchPageSize),
    next: last < Math.min(page.total, 2000) ? last + 1 : null,
  }
}

export async function onRequestPost({ request, env }: { request: Request; env: Env }) {
  if (!env.EPO_OPS_KEY || !env.EPO_OPS_SECRET || !env.PATENTS_API_KEY)
    return json({ error: 'La consulta de EPO OPS aún no está configurada.' }, 503)
  if (request.headers.get('X-Patents-Key') !== env.PATENTS_API_KEY)
    return json({ error: 'Introduce la clave de acceso del comparador. No uses aquí las credenciales de la EPO.' }, 401)
  let quota: Record<string,string> | undefined
  const report:ReportQuota = (headers,status,stage,body) => { const fault=body&&opsFaultCode(body); quota = {...opsQuotaHeaders(headers),...opsControlHeaders(headers,status,stage),...(fault?{'X-OPS-Fault-Code':fault}:{})} }
  const respond = (data: unknown, status = 200) => json(data, status, quota)
  try {
    let input: { numbers?: unknown; mode?: unknown; groups?: unknown; before?: unknown; start?: unknown }
    try { input = JSON.parse(await readLimited(request, 20_000)) as typeof input }
    catch (e) { if (e instanceof ServiceError) throw e; return respond({ error: 'Solicitud inválida.' }, 400) }
    if (input?.mode === 'search') return respond(await searchOps(input, {
      EPO_OPS_KEY: env.EPO_OPS_KEY, EPO_OPS_SECRET: env.EPO_OPS_SECRET, PATENTS_API_KEY: env.PATENTS_API_KEY,
    }, report))
    const raw: unknown = Array.isArray(input?.numbers) && input.numbers.length === 1 ? input.numbers[0] : null
    const number = typeof raw === 'string' && raw.length <= 45 ? raw.toUpperCase().replace(/[.\s-]+/g, '') : ''
    if (!published.test(number)) return respond({ error: 'Escribe un número completo con su código de publicación, por ejemplo EP1000000A1.' }, 400)
    const path = number.replace(/^([A-Z]{2})(\d+)([A-Z]\d{0,2})$/, '$1.$2.$3')
    const auth = await token(env.EPO_OPS_KEY, env.EPO_OPS_SECRET,report)
    const response = await fetchOps('/rest-services/published-data/publication/docdb/' + path + '/claims', {
      headers: { Authorization: 'Bearer ' + auth, Accept: 'application/xml' },
    }, 2_000_000, 15_000, 'claims', report)
    if (response.status === 404 && opsFaultCode(response.body)==='SERVER.EntityNotFound') return respond({ results: [], manualFallback: true })
    if (!response.ok) throw opsFailure(response,'claims')
    let claims: string
    try { claims = parseOpsClaims(response.body, number) } catch {
      throw new ServiceError('La EPO respondió, pero el comparador no pudo leer el XML de las reivindicaciones.')
    }
    return respond({ results: claims ? [{ publication_number: number, title: '', claims }] : [], manualFallback: !claims })
  } catch (error) {
    return respond({ error: error instanceof ServiceError && error.status !== 413 ? error.message : error instanceof ServiceError ? 'El texto excede el tamaño permitido.' : 'La consulta a la EPO no se completó. Puedes cargar las reivindicaciones manualmente.', ...(error instanceof ServiceError&&error.code?{code:error.code}:{}) }, error instanceof ServiceError ? error.status : 502)
  }
}
