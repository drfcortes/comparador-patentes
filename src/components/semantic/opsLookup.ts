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

type Light='green'|'yellow'|'red'|'black'
export type OpsQuotaReading = { used?: number; exhausted: boolean; checkedAt: number; upstreamStatus?:number; searchLight?:Light; searchLimit?:number; retrievalLight?:Light; retrievalLimit?:number; retryAt?:number; retrySource?:'provider'|'estimate'; stage?:'token'|'claims'|'search'; faultCode?:string; rejection?:string }
const light=(value:string|null):Light|undefined=>value==='green'||value==='yellow'||value==='red'||value==='black'?value:undefined
const safeInt=(value:string|null)=>value&&/^\d+$/.test(value)&&Number.isSafeInteger(Number(value))?Number(value):undefined
export function intervalFromReading(reading:OpsQuotaReading, service:'search'|'retrieval'){
  const limit=service==='search'?reading.searchLimit:reading.retrievalLimit
  const color=service==='search'?reading.searchLight:reading.retrievalLight
  const base=Math.max(6500,limit&&limit>0?Math.ceil(60_000/limit)+500:12_500)
  if(color==='black')return Math.max(base,60_000)
  if(color==='red')return Math.max(base,30_000)
  if(color==='yellow')return Math.max(base,Math.ceil(base*1.5))
  return base
}
// A shared browser-side gate prevents rapid requests from the strategy and
// direct D-document lookup. It stores only timings, no key or patent text.
type Gate={last:number;interval:number;windowUntil:number;blockedUntil:number}
const gateKey='comparador-ops-frequency-v1'
const blankGate=():Gate=>({last:0,interval:12500,windowUntil:0,blockedUntil:0})
let memoryGate=blankGate()
function readGate():Gate{
  try{
    const stored=JSON.parse(localStorage.getItem(gateKey)||'null')
    if(stored&&['last','interval','windowUntil','blockedUntil'].every(k=>Number.isFinite(stored[k])&&stored[k]>=0))
      return {last:Math.max(memoryGate.last,stored.last),interval:Math.max(memoryGate.windowUntil>Date.now()?memoryGate.interval:0,stored.windowUntil>Date.now()?stored.interval:0,6500),windowUntil:Math.max(memoryGate.windowUntil,stored.windowUntil),blockedUntil:Math.max(memoryGate.blockedUntil,stored.blockedUntil)}
  }catch{/* local storage may be unavailable */}
  return memoryGate
}
function saveGate(gate:Gate){memoryGate=gate;try{localStorage.setItem(gateKey,JSON.stringify(gate))}catch{/* timing remains in memory */}}
function pause(ms:number,signal:AbortSignal){
  return new Promise<void>((resolve,reject)=>{
    const done=()=>{signal.removeEventListener('abort',abort);resolve()}
    const timer=setTimeout(done,ms)
    const abort=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort);reject(new DOMException('Cancelado','AbortError'))}
    signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort()
  })
}
export class OpsRequestError extends Error {
  readonly code?:string;readonly status?:number
  constructor(message:string,code?:string,status?:number){super(message);this.code=code;this.status=status}
  get querySpecific(){return this.code==='invalid-query'||this.code==='resources'}
}
export async function waitForOps(signal:AbortSignal,onWait?:(seconds:number)=>void){
  for(;;){
    signal.throwIfAborted()
    const g=readGate(),now=Date.now()
    const delay=Math.max(0,g.last+(g.windowUntil>now?g.interval:12500)-now,g.blockedUntil-now)
    if(delay>90_000)throw new OpsRequestError('La conexión está en pausa hasta '+new Date(now+delay).toLocaleString('es-MX')+'. La búsqueda se conserva.','throttled')
    if(!delay){saveGate({...g,last:now});return}
    onWait?.(Math.ceil(delay/1000));await pause(Math.min(1000,delay),signal)
  }
}
export function observeOps(reading:OpsQuotaReading|undefined,service:'search'|'retrieval',status:number){
  const g=readGate(),now=Date.now()
  const interval=reading?intervalFromReading(reading,service):12500
  // Keep the most restrictive observation over the effective 60-second window.
  const blocked=reading?.retryAt??(status===429||reading?.upstreamStatus===403||reading?.upstreamStatus===429?now+60_000:0)
  saveGate({last:g.last,interval:Math.max(interval,g.windowUntil>now?g.interval:0),windowUntil:now+60_000,blockedUntil:Math.max(g.blockedUntil,blocked)})
}
export async function postOps(body:unknown,key:string,signal:AbortSignal,service:'search'|'retrieval',receiveQuota?:(reading:OpsQuotaReading)=>void,onWait?:(seconds:number)=>void){
  for(let attempt=0;;attempt++){
    await waitForOps(signal,onWait)
    const response=await fetch('/api/patents',{method:'POST',signal,headers:{'Content-Type':'application/json','X-Patents-Key':key},body:JSON.stringify(body)})
    const reading=quotaFromResponse(response.headers)
    if(response.status!==401)observeOps(reading,service,response.status)
    if(reading)receiveQuota?.(reading)
    // Only retry a service-confirmed temporary throttle, once, after its
    // announced pause. Unknown access refusals or quota exhaustion stop.
    if(attempt===0&&!response.ok&&reading?.retrySource==='provider'&&reading.retryAt&&reading.retryAt>Date.now()&&reading.retryAt-Date.now()<=90_000){
      const error=await response.clone().json().catch(()=>null)
      if(error?.code==='throttled')continue
    }
    return response
  }
}

export function quotaFromResponse(headers: Headers): OpsQuotaReading | undefined {
  const time = headers.get('X-OPS-Quota-Checked-At')
  if (!time || !/^\d+$/.test(time) || !Number.isSafeInteger(Number(time)) || Number(time) > 8.64e15) return undefined
  const bytes = headers.get('X-OPS-Weekly-Used-Bytes')
  const retrySource=headers.get('X-OPS-Retry-Source'),stage=headers.get('X-OPS-Stage'),faultCode=headers.get('X-OPS-Fault-Code')
  const control={retrySource:retrySource==='provider'||retrySource==='estimate'?retrySource:undefined,stage:stage==='token'||stage==='claims'||stage==='search'?stage:undefined,faultCode:faultCode&&/^(?:CLIENT\.(?:RobotDetected|NotFound|InvalidReference|WrongReferenceFormatting|InvalidQuery|CQL|AmbiguousRequest|MethodNotAllowed)|SERVER\.(?:EntityNotFound|LimitedServerResources|DomainAccess)|developer-account-blocked|blacklisting)$/.test(faultCode)?faultCode:undefined,upstreamStatus:safeInt(headers.get('X-OPS-Upstream-Status')),searchLight:light(headers.get('X-OPS-search-Light')),searchLimit:safeInt(headers.get('X-OPS-search-Limit')),retrievalLight:light(headers.get('X-OPS-retrieval-Light')),retrievalLimit:safeInt(headers.get('X-OPS-retrieval-Limit')),retryAt:safeInt(headers.get('X-OPS-Retry-At')),rejection:headers.get('X-OPS-Rejection')||undefined}
  return { ...Object.fromEntries(Object.entries(control).filter(([,v])=>v!==undefined)), checkedAt: Number(time), used: bytes && /^\d+$/.test(bytes) && Number.isSafeInteger(Number(bytes)) ? Number(bytes) : undefined,
    exhausted: headers.get('X-OPS-Weekly-Exhausted') === '1',

  }
}

export async function requestOpsClaims(number: string, accessKey: string, signal: AbortSignal, receiveQuota?: (reading: OpsQuotaReading) => void,onWait?:(seconds:number)=>void): Promise<LookupResult> {
  const response = await postOps({numbers:[number.trim()]},accessKey,signal,'retrieval',receiveQuota,onWait)
  let data: { error?: unknown; results?: unknown; code?:unknown } | undefined
  try { data = await response.json() as typeof data } catch {
    if (signal.aborted) throw new DOMException('Consulta cancelada.', 'AbortError')
    throw new Error('El servidor no devolvió una respuesta válida. Puedes cargar las reivindicaciones manualmente.')
  }
  if (!response.ok) throw new OpsRequestError(typeof data?.error === 'string' ? data.error : 'No se pudo consultar la EPO. Puedes cargar el texto manualmente.',typeof data?.code==='string'?data.code:undefined,response.status)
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
