import { designOpsPlan, maxRetained, type OpsPlan, type Candidate } from './discoveryPlan'
import { type Comparison } from './comparison'
import { type RetrievedClaims } from './opsLookup'
import { restoreComparison } from './savedResult'

export type SearchRun = {
  plans: OpsPlan[]; candidates: Map<string, Candidate>; reviewed: Map<string, RetrievedClaims | null>
  ranked: Map<string, Comparison>; application: string; before: string; signature: string; limitHit: boolean; applicationLimited?: boolean
}
const pub=/^[A-Z]{2}\d{3,16}[A-Z]\d{0,2}$/
const maxSize=1_500_000

export function serializeDiscovery(run: SearchRun) {
  const raw=JSON.stringify({version:1,...run,candidates:[...run.candidates.values()].map(c=>({...c,queries:[...c.queries]})),reviewed:[...run.reviewed],ranked:[...run.ranked.values()]})
  if(raw.length>maxSize) throw new Error('La búsqueda excede el espacio de guardado disponible. Conserva los documentos D importantes antes de cerrar.')
  return raw
}

export function restoreDiscovery(raw:string|null):SearchRun|null {
  if(!raw||raw.length>maxSize)return null
  try{
    const v=JSON.parse(raw)
    if(v?.version!==1||typeof v.application!=='string'||typeof v.before!=='string'||typeof v.signature!=='string'||!Array.isArray(v.plans)||!Array.isArray(v.candidates)||!Array.isArray(v.reviewed)||!Array.isArray(v.ranked))return null
    const [exact,concepts]=JSON.parse(v.signature)
    if(typeof exact!=='boolean'||!Array.isArray(concepts))return null
    const expected=designOpsPlan(concepts,exact)
    if(expected.signature!==v.signature||expected.plans.length!==v.plans.length||v.candidates.length>maxRetained)return null
    const plans=expected.plans.map((p,i)=>{
      const saved=v.plans[i]
      if(JSON.stringify(saved.groups)!==JSON.stringify(p.groups)||!(saved.start===null||Number.isInteger(saved.start)&&saved.start>=1&&saved.start<=2000)||!(saved.total===undefined||Number.isSafeInteger(saved.total)&&saved.total>=0))throw new Error('Consulta inválida')
      return {...p,start:saved.start,total:saved.total,query:typeof saved.query==='string'?saved.query:undefined,error:typeof saved.error==='string'?saved.error.slice(0,600):undefined,errorKind:saved.errorKind==='query'?'query' as const:saved.errorKind==='temporary'?'temporary' as const:undefined}
    })
    const candidates=new Map<string,Candidate>()
    for(const c of v.candidates){
      if(typeof c?.publication_number!=='string'||!pub.test(c.publication_number)||typeof c.date!=='string'||candidates.has(c.publication_number)||!Array.isArray(c.queries)||!c.queries.length||!c.queries.every((i:unknown)=>typeof i==='number'&&Number.isInteger(i)&&i>=0&&i<plans.length))return null
      candidates.set(c.publication_number,{publication_number:c.publication_number,date:c.date,title:typeof c.title==='string'?c.title:undefined,queries:new Set(c.queries)})
    }
    const reviewed=new Map<string,RetrievedClaims|null>()
    for(const pair of v.reviewed){
      if(!Array.isArray(pair)||pair.length!==2||!candidates.has(pair[0])||reviewed.has(pair[0]))return null
      const [n,c]=pair
      if(c===null)reviewed.set(n,null)
      else if(c?.publication_number===n&&typeof c.claims==='string'&&c.claims.trim())reviewed.set(n,{publication_number:n,claims:c.claims,title:typeof c.title==='string'?c.title:undefined})
      else return null
    }
    const ranked=new Map<string,Comparison>()
    for(const c of v.ranked){
      const entry=reviewed.get(c?.id)
      if(!entry||ranked.has(c.id)||typeof c.index!=='number')continue
      const candidate={...c,index:0}
      const valid=restoreComparison(JSON.stringify({version:1,at:'2026-01-01T00:00:00.000Z',result:{comparisons:[candidate],applicationLimited:v.applicationLimited===true}}),[{id:entry.publication_number,number:entry.publication_number,claims:entry.claims}],v.application)
      if(valid)ranked.set(c.id,valid.result.comparisons[0])
    }
    return {plans,candidates,reviewed,ranked,application:v.application,before:v.before,signature:v.signature,limitHit:v.limitHit===true,applicationLimited:v.applicationLimited===true}
  }catch{return null}
}
