import { describe, expect, it } from 'vitest'
import { balancedCandidates, designOpsPlan, previewQuery } from '../src/components/semantic/discoveryPlan'
import type { SearchConcept } from '../src/utils/strategy'
const row = (n:number, patch:Partial<SearchConcept>={}): SearchConcept => ({
  id:String(n),concept:'Concepto '+n,field:'nftxt',terms:['term'+n],required:false,core:false,enabled:true,weight:5-n,...patch
})
describe('Búsqueda OPS multinivel',()=>{
  it('tres conceptos, uno obligatorio, producen cuatro consultas incluidas las dos parejas',()=>{
    const plans=designOpsPlan([row(0,{required:true}),row(1),row(2)],false).plans
    expect(plans.map(p=>p.groups.map(g=>g.terms[0]))).toEqual([['term0','term1','term2'],['term0','term1'],['term0','term2'],['term0']])
    expect(plans.map(p=>p.level)).toEqual(['Precisa','Intermedia','Intermedia','Amplia'])
    expect(previewQuery(plans[1],'2026-08-03')).toBe('(ta all "term0") AND (ta all "term1") AND pd < "20260803"')
  })
  it('cada concepto opcional se consulta, respetando clasificación, núcleo y desactivados',()=>{
    const rows=[row(0,{core:true}),...Array.from({length:6},(_,i)=>row(i+1)),row(7,{field:'ipc',terms:['A61B']}),row(8,{enabled:false})]
    const plans=designOpsPlan(rows,true).plans
    for(const p of plans){
      expect(p.groups.some(g=>g.terms.includes('term0'))).toBe(true)
      expect(p.groups.some(g=>g.field==='ipc')).toBe(true)
      expect(p.groups.some(g=>g.terms.includes('term8'))).toBe(false)
    }
    for(let n=1;n<=6;n++) expect(plans.some(p=>p.groups.length===3&&p.groups.some(g=>g.terms.includes('term'+n)))).toBe(true)
    expect(new Set(plans.map(p=>JSON.stringify(p.groups))).size).toBe(plans.length)
  })
  it('sin núcleo obligatorio cada característica puede explorarse por separado',()=>{
    const plans=designOpsPlan([row(0),row(1),row(2)],false).plans
    for(let n=0;n<3;n++) expect(plans.some(p=>p.groups.length===1&&p.groups[0].terms[0]==='term'+n)).toBe(true)
  })
  it('prioriza las diferentes combinaciones sin volver a revisar documentos repetidos',()=>{
    const candidates=[{publication_number:'A',date:'',queries:new Set([0,1])},{publication_number:'B',date:'',queries:new Set([0])},{publication_number:'C',date:'',queries:new Set([1])},{publication_number:'D',date:'',queries:new Set([2])}]
    expect(balancedCandidates(candidates,new Map([['B',null]]),3,3).map(c=>c.publication_number)).toEqual(['A','C','D'])
  })
})

import { restoreDiscovery, serializeDiscovery } from '../src/components/semantic/discoverySnapshot'
it('conserva consultas, publicaciones, procedencia y texto recuperado sin reconsultar OPS',()=>{
  const plan=designOpsPlan([row(0,{core:true}),row(1),row(2)],false)
  const n='EP1000000A1'
  const run={...plan,application:'1. Dispositivo',before:'2026-08-03',limitHit:false,applicationLimited:false,
    candidates:new Map([[n,{publication_number:n,date:'2000-05-10',title:'Heating',queries:new Set([0,1])}]]),
    reviewed:new Map([[n,{publication_number:n,claims:'1. Device'}]]),ranked:new Map()}
  const restored=restoreDiscovery(serializeDiscovery(run))
  expect(restored).toMatchObject(run)
  expect(restoreDiscovery('{"version":1,"plans":[]}')).toBeNull()
})
