import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { ArrowUpRight, CircleHelp, Download, FileText, GitCompareArrows, KeyRound, LoaderCircle, Plus, Square, Trash2, Upload } from 'lucide-react'
import { changeClaimPublication, type ClaimDoc, type Comparison, type RunMessage, type RunOutput, type RunRequest } from './semantic/comparison'
import { normalizePublication, publicationLink, postOps, OpsRequestError, requestOpsClaims, type OpsQuotaReading, type RetrievedClaims } from './semantic/opsLookup'
import type { SearchConcept } from '../utils/strategy'
import { designOpsPlan, previewQuery, balancedCandidates, batchSize, maxRetained, type OpsPlan, type Candidate } from './semantic/discoveryPlan'

import { readWorkspaceCase, writeDrafts } from '../lib/expediente/workspace'
import { restoreComparison } from './semantic/savedResult'
import { restoreDiscovery, serializeDiscovery, type SearchRun } from './semantic/discoverySnapshot'

const APPLICATION = 'application-claims'
const newDoc = (): ClaimDoc => ({ id: crypto.randomUUID(), number: '', claims: '' })
type Notice = { kind: 'info' | 'success' | 'warning' | 'error'; text: string }
type Progress = { text: string; done?: number; total?: number }

function loadComparison(caseId: string) {
  const empty = { claims: null, comparison: null, comparisonResult: null }
  let stored: { claims: string | null; comparison: string | null; comparisonResult: string | null } = empty
  try {
    const { drafts } = readWorkspaceCase(localStorage,caseId)
    stored = { claims: drafts.claims ?? null, comparison: drafts.comparison ?? null, comparisonResult: drafts.comparisonResult ?? null }
  } catch { /* unavailable storage */ }
  let docs: ClaimDoc[] = []
  try {
    const value: unknown = JSON.parse(stored.comparison || 'null')
    if (Array.isArray(value)) docs = value.filter((d): d is ClaimDoc =>
      !!d && typeof d.id === 'string' && typeof d.claims === 'string' && typeof d.number === 'string')
  } catch { /* unreadable document draft */ }
  return { docs, stored, saved: restoreComparison(stored.comparisonResult, docs, stored.claims ?? '') }
}

const panel = 'rounded-xl border border-slate-200 bg-white p-3 sm:p-4'
const input = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600'
const button = 'inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:cursor-not-allowed disabled:opacity-50'
const primary = 'inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-teal-800 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:cursor-not-allowed disabled:opacity-50'
const noticeStyle: Record<Notice['kind'], string> = {
  info: 'bg-slate-50 text-slate-700 border-slate-200',
  success: 'bg-emerald-50 text-emerald-900 border-emerald-200',
  warning: 'bg-amber-50 text-amber-950 border-amber-200',
  error: 'bg-red-50 text-red-900 border-red-200',
}
function Feedback({ notice }: { notice?: Notice }) {
  if (!notice) return null
  return <p role={notice.kind === 'error' ? 'alert' : 'status'} className={'rounded-lg border px-3 py-2 text-sm ' + noticeStyle[notice.kind]}>{notice.text}</p>
}

function TextUpload({ label, onFile }: { label: string; onFile: (file: File) => void }) {
  function selected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (file) onFile(file)
  }
  return <label className={button + ' cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-teal-600'}>
    <Upload size={14} aria-hidden="true" /> <span>Cargar TXT/MD</span>
    <input type="file" accept=".txt,.md" className="sr-only" aria-label={label} onChange={selected} />
  </label>
}

async function requestOpsPage(plan: OpsPlan, before: string, key: string, signal: AbortSignal, receiveQuota: (reading: OpsQuotaReading) => void,onWait?:(seconds:number)=>void) {
  const response=await postOps({mode:'search',groups:plan.groups,start:plan.start,before},key,signal,'search',receiveQuota,onWait)
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new OpsRequestError(typeof data?.error === 'string' ? data.error : 'No se pudo buscar en OPS.',typeof data?.code==='string'?data.code:undefined,response.status)
  if (!Array.isArray(data?.candidates) || !Number.isSafeInteger(data.total) || data.total < 0 || typeof data.query !== 'string' ||
    !(data.next === null || Number.isInteger(data.next) && data.next > (plan.start ?? 0) && data.next <= 2000))
    throw new Error('OPS no devolvió una tanda verificable.')
  return { query:data.query as string,total:data.total as number,next:data.next as number|null,
    candidates:data.candidates.filter((r: unknown): r is Pick<Candidate,'publication_number'|'date'|'title'> => {
      if (!r || typeof r !== 'object') return false
      const { publication_number, date, title } = r as Record<string,unknown>
      return typeof publication_number === 'string' && /^[A-Z]{2}\d{3,16}[A-Z]\d{0,2}$/.test(publication_number) && typeof date === 'string' && (title===undefined||typeof title==='string')
    }).slice(0,batchSize) as Pick<Candidate,'publication_number'|'date'|'title'>[] }
}

function StrategyDiscovery({ caseId, concepts, exact, application, apiKey, docs, add, askKey, receiveQuota }: {
  caseId: string;
  concepts: SearchConcept[]; exact: boolean; application: string; apiKey: string; docs: ClaimDoc[]
  add: (row: RetrievedClaims) => void; askKey: () => void; receiveQuota: (reading: OpsQuotaReading) => void
}) {
  const [stored] = useState(()=>{try{return readWorkspaceCase(localStorage,caseId).drafts.discovery??null}catch{return null}})
  const [initialRun] = useState(()=>restoreDiscovery(stored))
  const [before,setBefore] = useState(initialRun?.before??'')
  const [saveWarning,setSaveWarning] = useState('')
  const lastSaved = useRef(stored)
  const mounted = useRef(true)
  const [progress,setProgress] = useState('')
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const [display,setDisplay] = useState<SearchRun | null>(initialRun)
  const [filter,setFilter] = useState<'all'|'ranked'|'empty'|'pending'>('all')
  const [queryFilter,setQueryFilter] = useState<number|null>(null)
  const [page,setPage] = useState(0)
  const run = useRef<SearchRun>(initialRun)
  const abort = useRef<AbortController>(null)
  const engine = useRef<Worker>(null)
  const sequence = useRef(0)
  const claimsCache = useRef(new Map<string, RetrievedClaims | null>())
  useEffect(() => {mounted.current=true;return () => {mounted.current=false;abort.current?.abort();engine.current?.terminate()}}, [])
  function refresh() {
    if(!mounted.current)return
    const active = run.current; setDisplay(active ? { ...active } : null)
    if(!active)return
    try {const raw=serializeDiscovery(active);writeDrafts(localStorage,caseId,{discovery:raw},{discovery:lastSaved.current});lastSaved.current=raw;setSaveWarning('')}
    catch(e){setSaveWarning(e instanceof Error?e.message:'La búsqueda no se pudo guardar en este navegador.')}
  }
  async function rank(text: string, entries: RetrievedClaims[], controller: AbortController) {
    if (!engine.current) engine.current = new Worker(new URL('./semantic/compare.worker.ts', import.meta.url),{type:'module'})
    const w = engine.current
    const id = ++sequence.current
    return new Promise<RunOutput>((resolve,reject) => {
      const finish = () => {
        w.removeEventListener('message', receive); w.removeEventListener('error', failed)
        controller.signal.removeEventListener('abort', stop)
      }
      const stop = () => { w.postMessage({type:'cancel',id} satisfies RunRequest); finish(); reject(new DOMException('Cancelado','AbortError')) }
      const failed = () => { finish(); w.terminate(); if (engine.current===w) engine.current=null; reject(new Error('No se pudo iniciar el modelo local. Tus publicaciones recuperadas se conservaron.')) }
      function receive(event: MessageEvent<RunMessage>) {
        const msg=event.data
        if (msg.id!==id) return
        if (msg.type==='progress') { setProgress(msg.text.startsWith('Comparando D') ? 'Ordenando reivindicaciones en tu navegador…' : msg.text); return }
        finish()
        if (msg.type==='error') reject(new Error(msg.text)); else resolve(msg.result)
      }
      w.addEventListener('message',receive); w.addEventListener('error',failed)
      controller.signal.addEventListener('abort',stop,{once:true})
      try { w.postMessage({type:'run',id,application:text,docs:entries.map(e=>({id:e.publication_number,number:e.publication_number,claims:e.claims}))} satisfies RunRequest) }
      catch { failed() }
    })
  }
  async function next(action: 'start' | 'expand' | 'review', only?: string, queryIndex?:number) {
    const reset = action === 'start'
    if (abort.current) return
    if (!apiKey.trim()) {setError('Escribe la clave de acceso del Comparador.');askKey();return}
    if (action==='review' && !application.trim()) {setError('Escribe o pega las reivindicaciones en Solicitud en estudio para compararlas.');return}
    setError('')
    if (reset || !run.current) {
      try { const plan=designOpsPlan(concepts,exact); setFilter('all');setQueryFilter(null);setPage(0);run.current={...plan,application,before,candidates:new Map(),reviewed:new Map(),ranked:new Map(),limitHit:false} }
      catch(e) {setError(e instanceof Error ? e.message : 'No se pudo leer la tabla.');return}
    }
    const current = run.current
    if (before!==current.before || JSON.stringify([exact, concepts])!==current.signature) {setError('Cambió el texto, la fecha o la estrategia; usa «Nueva búsqueda» para no mezclar resultados.');return}
    if (application!==current.application) {current.application=application;current.ranked.clear();current.applicationLimited=false}
    const controller = new AbortController()
    abort.current=controller
    setBusy(true)
    setProgress('Buscando publicaciones con tu estrategia…')
    refresh()
    try {
      const known = new Map(docs.filter(doc=>doc.source==='EPO OPS' && doc.claims.trim()).map(doc=>[normalizePublication(doc.number),doc.claims]))
      const unranked = [...current.reviewed.values()].filter((v): v is RetrievedClaims => v!==null && !current.ranked.has(v.publication_number))
      const entries = (only?unranked.filter(v=>v.publication_number===only):unranked).slice(0,batchSize)
      if(action !== 'review') {
        // Query all not-yet-visited combinations before requesting further pages.
        const plans=current.plans
        const all=plans.map((p,idx)=>({p,idx}))
        const initial=all.filter(({p})=>p.total===undefined&&p.errorKind!=='query')
        const available=queryIndex!==undefined?all.filter(({idx})=>idx===queryIndex):initial.length?initial:all.filter(({p})=>p.start!==null&&p.errorKind!=='query')
        for(const {p:plan,idx} of available) {
          controller.signal.throwIfAborted()
          if(current.candidates.size>=maxRetained){current.limitHit=true;break}
          if(plan.start===null) continue
          setProgress('Consultando C'+(idx+1)+' de '+plans.length+' · '+plan.level)
          let response:Awaited<ReturnType<typeof requestOpsPage>>
          try {
            response=await requestOpsPage(plan,current.before,apiKey,controller.signal,receiveQuota,seconds=>setProgress('C'+(idx+1)+' · Pausa de OPS: '+seconds+' s.'))
          }catch(e){
            if(controller.signal.aborted)throw e
            plan.error=e instanceof Error?e.message:'Consulta no completada.'
            plan.errorKind=e instanceof OpsRequestError&&e.querySpecific?'query':'temporary'
            refresh()
            // A rejected expression/resource issue is distinct from a service-wide
            // restriction. Keep its failure visible; never skip a service denial.
            if(plan.errorKind==='query')continue
            throw e
          }
          plan.error=undefined;plan.errorKind=undefined
          plan.start=response.next; plan.total=response.total; plan.query=response.query
          for(const row of response.candidates) {
            const prior=current.candidates.get(row.publication_number)
            if(prior) {prior.queries.add(idx);if(!prior.date)prior.date=row.date;if(!prior.title)prior.title=row.title}
            else if(current.candidates.size<maxRetained) current.candidates.set(row.publication_number,{...row,queries:new Set([idx])})
            else current.limitHit=true
          }
          refresh()
        }
        return
      }
      if(entries.length<batchSize) {
        const pending=only?[...current.candidates.values()].filter(c=>c.publication_number===only&&!current.reviewed.has(only)):balancedCandidates(current.candidates.values(),current.reviewed,current.plans.length,batchSize-entries.length)
        for(const [i,row] of pending.entries()){
          controller.signal.throwIfAborted()
          setProgress('Revisando publicaciones: '+(i+1)+' de '+pending.length+' en esta tanda…')
          const cached=known.get(row.publication_number)
          if(cached){
            const cachedRow={publication_number:row.publication_number,claims:cached}
            current.reviewed.set(row.publication_number,cachedRow);entries.push(cachedRow)
          }else if(claimsCache.current.has(row.publication_number)){
            const hit=claimsCache.current.get(row.publication_number) ?? null
            current.reviewed.set(row.publication_number,hit)
            if(hit) entries.push(hit)
          }else{
            const result=await requestOpsClaims(row.publication_number,apiKey,controller.signal,receiveQuota,seconds=>setProgress('Pausa de OPS: '+seconds+' s · '+row.publication_number))
            current.reviewed.set(row.publication_number,result.kind==='found'?result.entry:null)
            if(claimsCache.current.size>=72) claimsCache.current.delete(claimsCache.current.keys().next().value!)
            claimsCache.current.set(row.publication_number,result.kind==='found'?result.entry:null)
            if(result.kind==='found') entries.push(result.entry)
          }
          refresh()
        }
      }
      if(entries.length) {
        const result=await rank(current.application,entries,controller)
        current.applicationLimited=result.applicationLimited
        for(const z of result.comparisons) current.ranked.set(z.id,z)
      }
    }catch(e) {
      if(!controller.signal.aborted) setError(e instanceof Error ? e.message : 'La búsqueda no se completó. Conservé lo ya recuperado.')
    }finally {
      if(abort.current===controller) {abort.current=null;setBusy(false);setProgress('');refresh()}
    }
  }
  const r=display
  const supported=concepts.filter(c=>c.enabled&&c.terms.some(t=>t.trim())).length
  const withText=r? [...r.reviewed.values()].filter(Boolean).length:0
  const changed=!!r&&(r.before!==before||JSON.stringify([exact, concepts])!==r.signature)
  const changedText=!!r&&r.application!==application
  const hasMore=!!r&&r.candidates.size<maxRetained&&r.plans.some(p=>p.start!==null&&p.errorKind!=='query')
  const canReview=!!r&&(changedText&&withText>0 || r.ranked.size<withText || r.reviewed.size<r.candidates.size)
  const selectedNumbers=new Map(docs.map((d,i)=>[normalizePublication(d.number),i+1]))
  let planned: OpsPlan[]=[]
  try {planned=designOpsPlan(concepts,exact).plans} catch { /* shown when initiating */ }
  const shownPlans=r?r.plans:planned
  const results=r?[...r.candidates.values()].filter(c=>queryFilter===null||c.queries.has(queryFilter)).sort((a,b)=>(changedText?0:(r.ranked.get(b.publication_number)?.score??-1)-(r.ranked.get(a.publication_number)?.score??-1))||b.queries.size-a.queries.size).filter(c=>filter==='all'||(filter==='ranked'&&!changedText&&r.ranked.has(c.publication_number))||(filter==='empty'&&r.reviewed.has(c.publication_number)&&!r.reviewed.get(c.publication_number))||(filter==='pending'&&!r.reviewed.has(c.publication_number))):[]
  const pages=Math.max(1,Math.ceil(results.length/12))
  const visiblePage=Math.min(page,pages-1)
  return <section className="pc-panel space-y-3" aria-labelledby="ops-discover">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div><h3 id="ops-discover" className="text-base font-bold text-[#2b4223]">Búsqueda de anterioridades desde la estrategia</h3>
        <p className="pc-muted">1. Busca las combinaciones. 2. Revisa reivindicaciones. 3. Selecciona los documentos D que te interesen.</p></div>
      <span className="pc-pill">{supported} conceptos activos · {planned.length} combinaciones</span>
    </div>
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-xs font-semibold">Publicadas antes de (opcional)
        <input type="date" className="pc-input" value={before} onChange={e=>setBefore(e.currentTarget.value)} disabled={busy}/></label>
      {(!r||changed)? <button type="button" className="pc-button pc-primary" disabled={busy} onClick={()=>void next('start')}>Buscar desde la tabla</button>:
        <><button type="button" className="pc-button pc-primary" disabled={busy||!canReview} onClick={()=>void next('review')}>Comparar siguiente tanda (hasta 12)</button>
          {hasMore&&<button type="button" className="pc-button" disabled={busy} onClick={()=>void next('expand')}>{r.plans.some(p=>p.total===undefined&&p.errorKind!=='query')?'Consultar combinaciones pendientes':'Traer más publicaciones'}</button>}
          <button type="button" className="pc-button" disabled={busy} onClick={()=>void next('start')}>Nueva búsqueda</button></>}
      {busy&&<button type="button" className="pc-button" onClick={()=>abort.current?.abort()}>Detener</button>}
    </div>
    <p className="pc-muted">Los conceptos obligatorios, núcleo y clasificación se mantienen. Las variantes amplían o acotan los términos restantes. OPS consulta título/resumen para campos de texto completo; el texto de la solicitud se compara solo en tu navegador.</p>
    {progress&&<p className="pc-muted" role="status">{progress}</p>}
    {saveWarning&&<p className="pc-message pc-warning" role="alert">{saveWarning}</p>}
    {error&&<p className="pc-message pc-error" role="alert">{error} {r&&r.candidates.size>0?'Puedes consultar lo ya obtenido o reanudar solo las combinaciones pendientes.':''}</p>}
    {changed&&<p className="pc-message pc-warning">Cambió la estrategia o la fecha. Los resultados visibles corresponden a la búsqueda anterior.</p>}
    {shownPlans.length>0&&<div className="overflow-x-auto rounded-lg border border-[var(--pc-border)]">
      <table className="w-full text-left text-xs"><thead className="bg-[#edf2e6]"><tr><th className="p-2">Consulta</th><th className="p-2">Conceptos combinados</th><th className="p-2 text-right">En OPS</th><th className="p-2 text-right">Obtenidos</th></tr></thead>
      <tbody className="divide-y divide-[var(--pc-border)]">{shownPlans.map((p,i)=><tr key={i} className="align-top">
        <td className="p-2 whitespace-nowrap"><strong>C{i+1}</strong><br/>{p.level}</td>
        <td className="p-2 min-w-52">{p.label}<details className="pc-muted"><summary className="cursor-pointer">Ver expresión</summary><p className="whitespace-pre-wrap break-all">{p.query||previewQuery(p,r?r.before:before)}</p></details></td>
        <td className="p-2 text-right">{p.total===undefined?(p.error?'No completada':'Pendiente'):p.total.toLocaleString('es-MX')}
          {p.error&&<p className="mt-1 text-xs text-amber-900">{p.error}</p>}
          {r&&p.start!==null&&<button className="pc-link block ml-auto mt-1" disabled={busy||changed} type="button" onClick={()=>void next('expand',undefined,i)}>{p.error?'Revisar C'+(i+1):'Consultar C'+(i+1)}</button>}
        </td>
        <td className="p-2 text-right">{r?<button type="button" className="pc-link" aria-label={'Ver publicaciones de C'+(i+1)} onClick={()=>{setQueryFilter(i);setPage(0);setFilter('all')}}>{[...r.candidates.values()].filter(c=>c.queries.has(i)).length}</button>:'—'}</td>
      </tr>)}</tbody></table>
    </div>}
    {r&&<>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="status">
        {[['Publicaciones únicas',r.candidates.size],['Con reivindicaciones',withText],['Sin texto en OPS',r.reviewed.size-withText],['Comparadas',changedText?0:r.ranked.size]].map(([label,total])=><div key={label} className="rounded-lg border border-[var(--pc-border)] p-2"><strong className="block text-lg">{total}</strong><span className="pc-muted">{label}</span></div>)}
      </div>
      <p className="pc-muted">{r.plans.filter(p=>p.total!==undefined).length} de {r.plans.length} combinaciones consultadas · {r.candidates.size-r.reviewed.size} publicaciones pendientes de revisión. Los totales de OPS pueden solaparse; no se han descargado en su totalidad.</p>
      {(r.limitHit||r.candidates.size>=maxRetained)&&<p className="pc-muted">Llegaste al límite local de {maxRetained} publicaciones por búsqueda. Ajusta la tabla para explorar otro conjunto.</p>}
      {r.applicationLimited&&<p className="pc-muted">Se compararon los primeros 50 pasajes de tu texto. Divide la solicitud para revisar los restantes.</p>}
      {changedText&&<p className="pc-message pc-warning">Cambió el texto de la solicitud. Vuelve a comparar antes de interpretar la similitud.</p>}
      {!!r.candidates.size&&<div className="flex flex-wrap gap-2" aria-label="Filtrar publicaciones">
        {([['all','Todas'],['ranked','Comparadas'],['empty','Sin reivindicaciones'],['pending','Pendientes']] as const).map(([value,label])=><button key={value} type="button" aria-pressed={filter===value} className={'pc-button '+(filter===value?'pc-primary':'')} onClick={()=>{setFilter(value);setQueryFilter(null);setPage(0)}}>{label}</button>)}
      </div>}
      {r.candidates.size>0&&r.reviewed.size>0&&withText===0&&<p className="pc-muted">OPS no devolvió reivindicaciones de las publicaciones revisadas. Abre sus originales o agrégalas como D y pega el texto manualmente; no significa que no existan.</p>}
      {queryFilter!==null&&<p className="pc-muted">Mostrando C{queryFilter+1} · {r.plans[queryFilter]?.label} <button className="pc-link" type="button" onClick={()=>{setQueryFilter(null);setPage(0)}}>Ver todas</button></p>}
      <ol className="divide-y divide-[var(--pc-border)]">{results.slice(visiblePage*12,visiblePage*12+12).map(candidate=>{
        const n=candidate.publication_number
        const result=changedText?undefined:r.ranked.get(n)
        const row=r.reviewed.get(n)
        const d=selectedNumbers.get(n)
        const match=result?.evidence.reduce<Comparison['evidence'][number]|undefined>((best,e)=>!best||e.score>best.score?e:best,undefined)
        return <li className="space-y-2 py-3" key={n}>
          <div className="flex flex-wrap items-center gap-2"><strong className="text-sm">{n}</strong>
            <span className="pc-pill">{result?(result.score*100).toFixed(0)+' % similitud':row?'Texto recuperado':r.reviewed.has(n)?'Sin reivindicaciones en OPS':'Por revisar'}</span>
            <span className="pc-muted">{candidate.date||'Fecha no informada · anterioridad no verificada'}</span>
            <a className="pc-link" href={publicationLink(n)} target="_blank" rel="noopener noreferrer">Espacenet <ArrowUpRight size={14} aria-hidden="true"/></a>
            {(!r.reviewed.has(n)||row&&!result)&&<button type="button" className="pc-button" disabled={busy||changed} onClick={()=>void next('review',n)}>Comparar este documento</button>}
            <button className="pc-button" type="button" disabled={!!d||changed} onClick={()=>add(row?{...row,title:candidate.title||row.title}:{publication_number:n,claims:'',title:candidate.title})}>{d?'Agregado como D'+d:row?'Agregar documento D':'Agregar D para revisar'}</button>
          </div>
          {candidate.title&&<p className="text-sm font-medium">{candidate.title}</p>}
          <p className="pc-muted"><strong>Encontrado en:</strong> {[...candidate.queries].map(i=>'C'+(i+1)+' · '+r.plans[i].label).join(' / ')}</p>
          {match&&<div className="grid gap-2 rounded-lg bg-slate-50 p-2 md:grid-cols-2">
            <p className="text-sm break-words"><strong>Solicitud · {match.feature.reference}</strong><br/>{match.feature.text}</p>
            <p className="text-sm break-words"><strong>Documento · {match.match.reference}</strong><br/>{match.match.text}</p></div>}
          {result?.limited&&<p className="pc-muted">Se analizaron los primeros 90 pasajes de esta publicación.</p>}
        </li>
      })}</ol>
      {pages>1&&<div className="flex flex-wrap items-center justify-between gap-2"><button type="button" className="pc-button" disabled={visiblePage===0} onClick={()=>setPage(visiblePage-1)}>Anterior</button><span className="pc-muted">Página {visiblePage+1} de {pages} · {results.length} documentos en esta lista</span><button type="button" className="pc-button" disabled={visiblePage+1>=pages} onClick={()=>setPage(visiblePage+1)}>Siguiente</button></div>}
      {!!r.candidates.size&&!results.length&&<p className="pc-muted">No hay publicaciones en este filtro.</p>}
      <p className="pc-muted">Una coincidencia semántica es una pista documental, no una conclusión de novedad. Puedes agregar los documentos D que necesites.</p>
    </>}
  </section>
}

const weeklyFreeBytes = 4_000_000_000
function readableQuota(bytes: number) {
  return bytes >= 1_000_000_000 ? (bytes/1_000_000_000).toLocaleString('es-MX',{maximumFractionDigits:3}) + ' GB' :
    bytes >= 1_000_000 ? (bytes/1_000_000).toLocaleString('es-MX',{maximumFractionDigits:2}) + ' MB' :
    bytes >= 1000 ? (bytes/1000).toLocaleString('es-MX',{maximumFractionDigits:1}) + ' KB' : bytes + ' B'
}
function OpsQuotaMeter({ current, lastKnown }: { current?: OpsQuotaReading; lastKnown?: OpsQuotaReading }) {
  const used = lastKnown?.used
  const remaining = used === undefined ? undefined : Math.max(0,weeklyFreeBytes-used)
  const percent = used === undefined ? undefined : Math.min(100,used/weeklyFreeBytes*100)
  const alert = !!current?.exhausted || (percent ?? 0) >= 95
  const stale = current && lastKnown && current.checkedAt !== lastKnown.checkedAt
  return <div className="mt-2 space-y-1 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] p-2 text-xs">
    <div className="flex flex-wrap items-baseline justify-between gap-x-2"><strong>Cuota semanal de OPS</strong>
      <a className="pc-link" href="https://www.epo.org/en/service-support/ordering/fair-use" target="_blank" rel="noopener noreferrer">4 GB gratis</a></div>
    <div role="status">
      {used !== undefined && remaining !== undefined && <p>{stale ? 'Última lectura: ' : ''}{readableQuota(used)} usados{current?.exhausted ? '.' : ' · ' + readableQuota(remaining) + ' disponibles del límite gratuito.'}</p>}
      {!current && <p className="text-slate-600">Se actualiza al consultar OPS. Comparar textos pegados no consume cuota.</p>}
      {current?.used === undefined && current && <p className="text-slate-600">OPS no informó el uso semanal en la última consulta.</p>}
      {current?.exhausted && <p className="font-semibold text-rose-900">La EPO indicó que se agotó la cuota semanal. Todavía puedes comparar texto ingresado manualmente.</p>}
      {!current?.exhausted && (percent ?? 0) >= 80 && !stale && <p className={alert ? 'text-rose-900' : 'text-amber-900'}>Estás cerca del límite gratuito.</p>}
    </div>
    {percent !== undefined && <progress className={'block h-2 w-full ' + (alert ? 'accent-rose-700' : percent >= 80 ? 'accent-amber-600' : 'accent-[#40592e]')}
      aria-label="Porcentaje de cuota semanal gratuita de OPS utilizado" value={percent} max={100} />}
    {current?.upstreamStatus!==undefined&&<p className="text-slate-600">Respuesta de OPS: HTTP {current.upstreamStatus}{current.stage?' · '+({token:'Autenticación',claims:'Reivindicaciones',search:'Búsqueda bibliográfica'}[current.stage]):''}{current.searchLight?' · Búsqueda: '+({green:'disponible',yellow:'moderada',red:'restringida',black:'suspendida'}[current.searchLight]):''}{current.searchLimit!==undefined?' · '+current.searchLimit+' consultas por minuto informadas':''}.</p>}
    {current?.faultCode&&<p className="text-rose-900">Código OPS: <strong>{current.faultCode}</strong>{current.upstreamStatus===403&&<> · <a className="pc-link" href="https://www.epo.org/en/contact-us?subject_searching_pk=ops-web-api&amp;topic=pk" target="_blank" rel="noopener noreferrer">Consultar soporte OPS</a></>}</p>}
    {current?.retrievalLight&&<p className="text-slate-600">Recuperación de documentos: {({green:'disponible',yellow:'moderada',red:'restringida',black:'suspendida'}[current.retrievalLight])}{current.retrievalLimit!==undefined?' · '+current.retrievalLimit+' solicitudes por minuto':''}.</p>}
    {current?.retryAt&&<p className="text-amber-900">{current.retrySource==='provider'?'Pausa mínima informada por OPS':'Pausa preventiva calculada por la app'} hasta {new Date(current.retryAt).toLocaleString('es-MX')}. No garantiza que se restablezca el servicio.</p>}
    {lastKnown && <p className="text-slate-600">Lectura de la EPO: {new Date(lastKnown.checkedAt).toLocaleString('es-MX',{dateStyle:'short',timeStyle:'short'})}.</p>}
  </div>
}

export function SemanticCompare({ caseId, concepts = [], exact = false }: { caseId: string; concepts?: SearchConcept[]; exact?: boolean }) {
  const [initial] = useState(() => loadComparison(caseId))
  const [application, setApplication] = useState(initial.stored.claims ?? '')
  const [docs, setDocs] = useState(initial.docs)
  const persisted = useRef(initial.stored)
  const initialView = useRef(initial)
  const [apiKey, setApiKey] = useState('')
  const [quotaStatus, setQuotaStatus] = useState<{ current?: OpsQuotaReading; lastKnown?: OpsQuotaReading }>({})
  function receiveQuota(reading: OpsQuotaReading) {
    setQuotaStatus(prior => prior.current && prior.current.checkedAt > reading.checkedAt ? prior :
      { current: reading, lastKnown: reading.used === undefined ? prior.lastKnown : reading })
  }
  const [rowNotices, setRowNotices] = useState<Record<string, Notice | undefined>>({})
  const [loading, setLoading] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<Progress | undefined>()
  const [general, setGeneral] = useState<Notice | undefined>()
  const [saved, setSaved] = useState(initial.saved)
  const [storageWarning, setStorageWarning] = useState('')
  const output = saved?.result
  const keyField = useRef<HTMLInputElement>(null)
  const requests = useRef(new Map<string, AbortController>())
  const fileGeneration = useRef(new Map<string, number>())
  const worker = useRef<Worker | null>(null)
  const runId = useRef(0)
  const activeRun = useRef<number | undefined>(undefined)

  useEffect(() => {
    // Viewing an older or unreadable draft alone must not rewrite it.
    if (persisted.current === initialView.current.stored && docs === initialView.current.docs && application === (initialView.current.stored.claims ?? '') &&
        saved === initialView.current.saved) return
    const patch = { claims: application || null, comparison: docs.length ? JSON.stringify(docs) : null,
      comparisonResult: saved ? JSON.stringify(saved) : null }
    // Never replace another tab’s edits or a cleared case with stale state.
    if (Object.entries(patch).every(([slot, value]) => persisted.current[slot as keyof typeof patch] === value)) return
    try {
      writeDrafts(localStorage,caseId,patch,persisted.current)
      persisted.current = patch
      queueMicrotask(() => setStorageWarning(''))
    } catch (error) {
      queueMicrotask(() => setStorageWarning(error instanceof Error && error.message.includes('otra pestaña') ? error.message :
        'No se pudo guardar en este navegador. Conserva una copia antes de cerrar.'))
    }
  }, [caseId, docs, application, saved])
  useEffect(() => {
    const activeRequests = requests.current
    const generations = fileGeneration.current
    return () => {
      activeRequests.forEach(c => c.abort())
      activeRequests.clear()
      generations.clear()
      worker.current?.terminate()
      worker.current = null
    }
  }, [])
  const show = (id: string, notice?: Notice) => setRowNotices(previous => ({ ...previous, [id]: notice }))
  const nextEdit = (id: string) => {
    const value = (fileGeneration.current.get(id) ?? 0) + 1
    fileGeneration.current.set(id, value)
    return value
  }
  function resetComparison(cancelMessage = false, keepResult = false) {
    if (activeRun.current !== undefined) {
      worker.current?.postMessage({ type: 'cancel', id: activeRun.current } satisfies RunRequest)
      activeRun.current = undefined
      setBusy(false)
    }
    if (!keepResult) setSaved(undefined)
    setProgress(undefined)
    setGeneral(cancelMessage ? { kind: 'info', text: 'Análisis detenido. Tus textos se conservaron.' } : undefined)
  }
  function abortLookup(id: string, withMessage = false) {
    const controller = requests.current.get(id)
    if (!controller) return
    requests.current.delete(id)
    controller.abort()
    setLoading(list => list.filter(value => value !== id))
    if (withMessage) show(id, { kind: 'info', text: 'Consulta cancelada. Tu texto se conserva.' })
  }
  function update(id: string, patch: Partial<ClaimDoc>) {
    nextEdit(id)
    abortLookup(id)
    show(id)
    setDocs(previous => previous.map(d => d.id === id ? { ...d, ...patch } : d))
    resetComparison()
  }
  function changePublication(doc: ClaimDoc, number: string) {
    if (normalizePublication(doc.number) === normalizePublication(number)) {
      setDocs(previous => previous.map(d => d.id === doc.id ? { ...d, number } : d))
      return
    }
    nextEdit(doc.id)
    abortLookup(doc.id)
    show(doc.id)
    setDocs(previous => previous.map(d => d.id === doc.id ? changeClaimPublication(d, number) : d))
    resetComparison()
  }
  function remove(id: string) {
    nextEdit(id)
    abortLookup(id)
    setRowNotices(previous => {
      const next = { ...previous }
      delete next[id]
      return next
    })
    setDocs(previous => previous.filter(d => d.id !== id))
    resetComparison()
  }
  function editApplication(text: string) {
    nextEdit(APPLICATION)
    setApplication(text)
    resetComparison()
  }
  async function upload(file: File, id: string) {
    const thisEdit = nextEdit(id)
    if (id !== APPLICATION) abortLookup(id)
    try {
      const text = await file.text()
      if (fileGeneration.current.get(id) !== thisEdit) return
      if (id === APPLICATION) editApplication(text)
      else update(id, { claims: text, source: 'Archivo local' })
    } catch {
      if (fileGeneration.current.get(id) !== thisEdit) return
      const notice: Notice = { kind: 'error', text: 'No se pudo leer el archivo. Pega el texto o prueba otro TXT/MD.' }
      if (id === APPLICATION) setGeneral(notice)
      else show(id, notice)
    }
  }
  async function retrieve(doc: ClaimDoc) {
    if (!doc.number.trim()) {
      show(doc.id, { kind: 'warning', text: 'Escribe el número de publicación antes de consultar la EPO.' })
      return
    }
    if (!apiKey) {
      show(doc.id, { kind: 'warning', text: 'Escribe arriba la clave privada del Comparador. La carga de texto manual no necesita clave.' })
      keyField.current?.focus()
      return
    }
    if (requests.current.has(doc.id)) return
    if (requests.current.size >= 2) {
      show(doc.id, { kind: 'info', text: 'Hay dos consultas en curso. Cuando termine una, vuelve a intentar.' })
      return
    }
    nextEdit(doc.id)
    const controller = new AbortController()
    requests.current.set(doc.id, controller)
    setLoading(list => [...list, doc.id])
    show(doc.id, { kind: 'info', text: 'Consultando ' + doc.number.trim() + ' en la EPO…' })
    const stillCurrent = () => requests.current.get(doc.id) === controller
    let timedOut = false
    const timeout = window.setTimeout(() => {
      timedOut = true
      controller.abort()
      if (stillCurrent()) {
        abortLookup(doc.id)
        show(doc.id, { kind: 'error', text: 'La consulta tardó demasiado. Prueba de nuevo o carga el texto manualmente.' })
      }
    }, 31000)
    try {
      const response = await requestOpsClaims(doc.number, apiKey, controller.signal, receiveQuota,seconds=>show(doc.id,{kind:'info',text:'Pausa de OPS: '+seconds+' s.'}))
      if (!stillCurrent()) return
      if (response.kind === 'empty') { show(doc.id, { kind: 'warning', text: response.message }); return }
      const found = response.entry
      setDocs(previous => previous.map(d => d.id === doc.id
        ? { ...d, number: found.publication_number, title: found.title, claims: found.claims, source: 'EPO OPS' } : d))
      resetComparison()
      show(doc.id, { kind: 'success', text: 'Reivindicaciones cargadas: ' + found.publication_number + '.' })
    } catch (error) {
      if (!stillCurrent() || timedOut || controller.signal.aborted) return
      show(doc.id, { kind: 'error', text: error instanceof Error ? error.message : 'No se pudo consultar la EPO. Prueba de nuevo o carga el texto.' })
    } finally {
      window.clearTimeout(timeout)
      if (stillCurrent()) {
        requests.current.delete(doc.id)
        setLoading(list => list.filter(value => value !== doc.id))
      }
    }
  }

  function compare() {
    if (!application.trim() || !docs.some(d => d.claims.trim()) || activeRun.current !== undefined) return
    resetComparison(false, true)
    setBusy(true)
    setProgress({ text: 'Preparando comparación local…' })
    const id = ++runId.current
    activeRun.current = id
    function fail(text: string) {
      activeRun.current = undefined
      setBusy(false)
      setProgress(undefined)
      setGeneral({ kind: 'error', text })
    }
    try {
      if (!worker.current) {
        const next = new Worker(new URL('./semantic/compare.worker.ts', import.meta.url), { type: 'module' })
        worker.current = next
        next.onmessage = (event: MessageEvent<RunMessage>) => {
          const msg = event.data
          if (msg.id !== activeRun.current) return
          if (msg.type === 'progress') setProgress({ text: msg.text, done: msg.done, total: msg.total })
          else if (msg.type === 'error') fail(msg.text)
          else {
            activeRun.current = undefined
            setBusy(false)
            setProgress(undefined)
            setSaved({ version: 1, at: new Date().toISOString(), result: msg.result })
          }
        }
        next.onerror = () => {
          next.terminate()
          if (worker.current === next) worker.current = null
          if (activeRun.current !== undefined) fail('No se pudo iniciar el análisis en este navegador. Tus textos se conservaron.')
        }
      }
      worker.current.postMessage({ type: 'run', id, application, docs } satisfies RunRequest)
    } catch { fail('Este navegador no pudo iniciar el análisis local. Tus textos se conservaron.') }
  }

  const ready = Boolean(application.trim() && docs.some(d => d.claims.trim()))
  return <div className="space-y-4 text-slate-900">
    <header>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold tracking-tight text-slate-950">Comparar reivindicaciones</h2>
        <div className="flex flex-wrap gap-2"><button type="button" className={button} onClick={() => document.getElementById('ops-discover')?.scrollIntoView({block:'start'})}>Buscar por estrategia</button>{output && <button type="button" className={button} onClick={() => document.getElementById('semantic-results')?.scrollIntoView({block:'start'})}>Ver resultados</button>}</div>
      </div>
      <p className="mt-1 text-sm text-slate-600">Encuentra pasajes candidatos en tus documentos D con MiniLM. Los textos se analizan en tu navegador.</p>
    </header>
    {storageWarning && <Feedback notice={{kind:"warning",text:storageWarning}} />}
    <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
      <section aria-labelledby="semantic-application" className={panel + ' min-w-0 space-y-3'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="semantic-application" className="flex items-center gap-2 text-sm font-semibold"><FileText size={16} aria-hidden="true" className="text-teal-700" /> Solicitud en estudio</h3>
          <TextUpload label="Cargar reivindicaciones de la solicitud desde archivo" onFile={file => void upload(file, APPLICATION)} />
        </div>
        <textarea rows={8} className={input + ' resize-y'} value={application} onChange={e => editApplication(e.target.value)}
          placeholder={'1. Un dispositivo que comprende…\n2. El dispositivo de la reivindicación 1…'} aria-label="Reivindicaciones de la solicitud en estudio" />
        <p className="text-xs text-slate-600">Pega las reivindicaciones numeradas. Tus textos se guardan en este navegador.</p>
      </section>
      <section aria-labelledby="semantic-references" className={panel + ' min-w-0 space-y-3'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="semantic-references" className="text-sm font-semibold">Documentos del estado de la técnica</h3>
          <button type="button" className={button} onClick={() => setDocs(ds => [...ds, newDoc()])}><Plus size={15} aria-hidden="true" /> Agregar documento D</button>
        </div>
        <div className="rounded-lg bg-slate-50 p-2.5">
          <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
            <KeyRound size={15} aria-hidden="true" className="text-teal-700" />
            Clave de acceso del comparador
            <input type="password" autoComplete="off" ref={keyField} className={input + ' min-w-40 flex-1'} value={apiKey} onChange={e => setApiKey(e.target.value)} />
          </label>
          <p className="mt-1 text-xs text-slate-600">Solo para consultar la EPO. No es la contraseña de la EPO.</p>
          <OpsQuotaMeter current={quotaStatus.current} lastKnown={quotaStatus.lastKnown} />
        </div>
        {docs.length === 0 && <p className="rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-sm text-slate-600">Si ya encontraste un documento, agrega D1 y pega sus reivindicaciones o carga un TXT. Puedes comparar sin usar OPS.</p>}
        {docs.map((doc, index) => {
          const number = index + 1
          const link = publicationLink(doc.number)
          const isLoading = loading.includes(doc.id)
          return <article key={doc.id} className="space-y-2 rounded-lg border border-slate-200 p-2.5 sm:p-3" aria-label={'Documento D' + number}>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <strong className="rounded-md bg-teal-50 px-2 py-1 text-sm text-teal-900">D{number}</strong>
              <input className={input + ' min-w-32 flex-1 sm:max-w-48'} aria-label={'Número de publicación D' + number}
                placeholder="EP1000000A1" spellCheck={false} value={doc.number} onChange={e => changePublication(doc, e.currentTarget.value)} />
              {link && <a className={button + ' px-2'} href={link} target="_blank" rel="noopener noreferrer" aria-label={'Ver original de D' + number + ' en Espacenet'} title="Ver publicación original"><ArrowUpRight size={16} aria-hidden="true" /></a>}
              <button type="button" className={button + ' ml-auto px-2 text-red-800'} aria-label={'Eliminar D' + number} title="Eliminar documento" onClick={() => remove(doc.id)}><Trash2 size={15} aria-hidden="true" /></button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={button} disabled={isLoading} onClick={() => void retrieve(doc)}>
                {isLoading ? <LoaderCircle size={15} className="motion-safe:animate-spin" aria-hidden="true" /> : <Download size={15} aria-hidden="true" />}
                {isLoading ? 'Consultando…' : 'Traer reivindicaciones de la EPO'}
              </button>
              <TextUpload label={'Cargar reivindicaciones D' + number + ' desde archivo'} onFile={file => void upload(file, doc.id)} />
              {isLoading && <button type="button" className={button} onClick={() => abortLookup(doc.id, true)}>Cancelar consulta</button>}
            </div>
            <Feedback notice={rowNotices[doc.id]} />
            {doc.parked && <div className="flex flex-wrap items-center gap-2 rounded-md bg-amber-50 p-2 text-xs text-amber-950">
              <span>El texto anterior {doc.parked.number ? 'de ' + doc.parked.number + ' ' : ''}se conserva aparte. No se atribuye a este número.</span>
              {!doc.parked.number.trim() && link && !doc.claims.trim() &&
                <button type="button" className={button} onClick={() => update(doc.id, { claims: doc.parked!.claims, source: 'Manual', parked: undefined })}>Vincular texto a este número</button>}
              <button type="button" className={button} onClick={() => changePublication(doc, doc.parked!.number)}>Restaurar documento anterior</button>
            </div>}
            {doc.title && <p className="text-sm text-slate-700">{doc.title}</p>}
            <textarea rows={4} className={input + ' resize-y'} aria-label={'Reivindicaciones D' + number} value={doc.claims} onChange={e => update(doc.id, { claims: e.target.value, source: 'Manual' })}
              placeholder="Reivindicaciones recuperadas o pegadas manualmente…" />
            <p className="text-xs text-slate-600">{doc.claims.length.toLocaleString('es-MX')} caracteres · {doc.source || 'Entrada manual'}</p>
          </article>
        })}
      </section>
    </div>

    <StrategyDiscovery caseId={caseId} concepts={concepts} exact={exact} application={application} apiKey={apiKey} docs={docs} receiveQuota={receiveQuota} askKey={() => keyField.current?.focus()} add={row => {
      setDocs(previous => {
        if(previous.some(doc=>normalizePublication(doc.number)===row.publication_number)) return previous
        const empty=previous.find(doc=>!doc.number.trim()&&!doc.claims.trim()&&!doc.parked)
        const entry={id:empty?.id||crypto.randomUUID(),number:row.publication_number,claims:row.claims,title:row.title,source:row.claims?'EPO OPS':'Manual'}
        return empty?previous.map(doc=>doc.id===empty.id?entry:doc):[...previous,entry]
      })
      resetComparison()
    }} />

    <section aria-labelledby="semantic-results" className={panel + ' space-y-3'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="semantic-results" className="text-sm font-semibold">Resultados de comparación</h3>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primary} disabled={busy || !ready} onClick={compare}>
            <GitCompareArrows size={15} aria-hidden="true" />{busy ? 'Analizando…' : 'Comparar reivindicaciones'}
          </button>
          {busy && <button type="button" className={button} onClick={() => resetComparison(true, true)}><Square size={14} aria-hidden="true" /> Detener</button>}
        </div>
      </div>
      {!ready && <p className="text-sm text-slate-600">Agrega texto a la solicitud y a un documento D para comparar.</p>}
      {ready && !output && !busy && <p className="text-sm text-slate-600">Todavía no hay resultados guardados para estos textos.</p>}
      <Feedback notice={general} />
      {!!progress && <div className="space-y-1" role="status">
        <p className="text-sm text-slate-700">{progress.text}{progress.total ? ' · ' + progress.done + ' de ' + progress.total + ' pasajes' : ''}</p>
        {!!progress.total && <progress className="h-2 w-full accent-teal-700" value={progress.done} max={progress.total} aria-label="Progreso de comparación" />}
      </div>}
      {output && <>
        {!storageWarning && saved && <p className="text-xs text-slate-600">Último resultado guardado · {new Date(saved.at).toLocaleString("es-MX", {dateStyle:"short",timeStyle:"short"})}</p>}
        <p className="flex items-start gap-2 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700"><CircleHelp size={16} className="shrink-0" aria-hidden="true" /> La similitud sugiere qué pasajes revisar. No es un porcentaje de novedad ni demuestra equivalencia técnica.</p>
        {output.applicationLimited && <p className="text-sm text-amber-900">Se compararon los primeros 50 pasajes de la solicitud. Divide el texto para revisar los restantes.</p>}
        {output.comparisons.map((result, position) => {
          const link = publicationLink(result.number)
          return <details key={result.id} className="rounded-lg border border-slate-200 p-2.5 sm:p-3" open={position === 0}>
            <summary className="cursor-pointer rounded-sm text-sm font-semibold focus-visible:outline-2 focus-visible:outline-teal-600">
              D{result.index + 1}{result.number ? ' · ' + result.number : ''} <span className="ml-1 rounded-full bg-teal-50 px-2 py-0.5 font-medium text-teal-900">{(result.score * 100).toFixed(1)} % similitud</span>
            </summary>
            {link && <a href={link} target="_blank" rel="noopener noreferrer" className="my-2 inline-flex items-center gap-1 text-xs font-semibold text-teal-800 hover:underline">Ver publicación original <ArrowUpRight size={14} aria-hidden="true" /></a>}
            {result.limited && <p className="my-2 text-xs text-amber-900">Se compararon los primeros 90 pasajes de este documento.</p>}
            <ol className="mt-2 divide-y divide-slate-200">
              {result.evidence.map((e, i) => <li key={i} className="space-y-2 py-2.5 first:pt-0 last:pb-0">
                <div className="grid gap-2 md:grid-cols-2">
                  <div className="min-w-0"><p className="mb-1 text-xs font-semibold text-slate-600">Solicitud · {e.feature.reference}</p><p className="whitespace-pre-wrap break-words text-sm">{e.feature.text}</p></div>
                  <div className="min-w-0 rounded-md bg-slate-50 p-2"><p className="mb-1 text-xs font-semibold text-slate-600">D{result.index + 1} · {e.match.reference}</p><p className="whitespace-pre-wrap break-words text-sm">{e.match.text}</p></div>
                </div>
                {e.literal && <span className="inline-flex rounded-md bg-emerald-50 px-2 py-1 text-xs text-emerald-900">Coincidencia literal del pasaje</span>}
                {(e.onlyFeature.length > 0 || e.onlyMatch.length > 0) && <div className="flex flex-wrap gap-1.5 text-xs text-amber-950">
                  {e.onlyFeature.length > 0 && <span className="rounded bg-amber-50 px-2 py-1">Valores solo en solicitud: {e.onlyFeature.join(', ')}</span>}
                  {e.onlyMatch.length > 0 && <span className="rounded bg-amber-50 px-2 py-1">Valores solo en D{result.index + 1}: {e.onlyMatch.join(', ')}</span>}
                </div>}
                {(e.onlyFeatureMaterial.length > 0 || e.onlyMatchMaterial.length > 0) && <div className="flex flex-wrap gap-1.5 text-xs text-amber-950">
                  {e.onlyFeatureMaterial.length > 0 && <span className="rounded bg-amber-50 px-2 py-1">Materiales solo en solicitud: {e.onlyFeatureMaterial.join(', ')}</span>}
                  {e.onlyMatchMaterial.length > 0 && <span className="rounded bg-amber-50 px-2 py-1">Materiales solo en D{result.index + 1}: {e.onlyMatchMaterial.join(', ')}</span>}
                </div>}
              </li>)}
            </ol>
          </details>
        })}
      </>}
    </section>
  </div>
}
