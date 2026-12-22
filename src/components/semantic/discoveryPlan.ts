import type { SearchConcept, SearchField } from '../../utils/strategy'

export type OpsGroup = { field: string; terms: string[]; operator: '=' | 'all' }
export type OpsPlan = { label: string; level: 'Precisa' | 'Intermedia' | 'Amplia'; groups: OpsGroup[]; start: number | null; total?: number; query?: string; error?:string; errorKind?:'query'|'temporary' }
export type Candidate = { publication_number: string; date: string; title?: string; queries: Set<number> }
const opsField: Record<SearchField, string> = { ti:'ti', ab:'ab', claims:'ta', desc:'ta', ctxt:'ta', ftxt:'ta', nftxt:'ta', cl:'cl', ipc:'ipc', cpc:'cpc' }
const classFields = new Set(['cl','ipc','cpc'])
export const batchSize = 12
export const maxRetained = 240

export function shortConcept(row: SearchConcept) {
  return row.concept.trim() || row.terms[0] || 'Sin nombre'
}

export function designOpsPlan(concepts: SearchConcept[], exact: boolean): { plans: OpsPlan[]; signature: string } {
  const signature = JSON.stringify([exact, concepts])
  const rows = concepts.filter(row => row.enabled && row.terms.some(term => term.trim()))
  if (!rows.length) throw new Error('Primero agrega o importa palabras clave en Búsquedas → Estrategia avanzada.')
  if (rows.length > 16) throw new Error('OPS admite aquí hasta 16 conceptos habilitados. Desactiva algunos en tu tabla y vuelve a intentar.')
  if (rows.some(row => !Object.hasOwn(opsField, row.field))) throw new Error('Revisa los campos de tu tabla.')
  const isClass = (row: SearchConcept) => classFields.has(row.field)
  const textRows = rows.filter(row => !isClass(row))
  if (!textRows.length) throw new Error('Agrega al menos un concepto de texto a las clasificaciones.')
  const fixed = rows.filter(row => row.required || row.core || isClass(row))
  const optional = rows.filter(row => !fixed.includes(row)).sort((a,b) => (Number.isFinite(b.weight)?b.weight:0)-(Number.isFinite(a.weight)?a.weight:0))
  const plans: OpsPlan[] = []
  const seen = new Set<string>()
  function make(set: SearchConcept[], level: OpsPlan['level'], label?: string) {
    const ordered = rows.filter(row => set.includes(row))
    if (!ordered.some(row => !isClass(row))) return
    const groups: OpsGroup[] = ordered.map(row => ({ field:opsField[row.field], terms:[...new Set(row.terms.map(term=>term.trim()).filter(Boolean))], operator:exact?'=':'all' }))
    const key=JSON.stringify(groups)
    if(seen.has(key)) return
    seen.add(key)
    plans.push({label:label || ordered.map(shortConcept).join(' + '), level, start:1, groups})
  }
  make(rows,'Precisa')
  // Cover each flexible characteristic at least once, without dropping mandatory or class filters.
  // When no text is mandatory, the individual characteristics become independent searches.
  if (optional.length > 1 && optional[0] && optional[1]) make([...fixed,optional[0],optional[1]],'Intermedia')
  for (const row of optional) make([...fixed,row],fixed.some(r=>!isClass(r))?'Intermedia':'Amplia')
  make(fixed,'Amplia')
  // Complementary combinations with the next most relevant pairs, bounded by input size.
  for(let i=1;i<optional.length && plans.length<20;i++) make([...fixed,optional[i-1],optional[i]],'Intermedia')
  return {plans,signature}
}

export function previewQuery(plan: OpsPlan, before: string) {
  const blocks=plan.groups.map(g=>'('+g.terms.map(term=>g.field+(classFields.has(g.field)||g.operator==='='?' = ':' all ')+'"'+term+'"').join(' OR ')+')')
  if(before) blocks.push('pd < "'+before.replaceAll('-','')+'"')
  return blocks.join(' AND ')
}

// Round-robin across combinations; a publication is reviewed only once even if found by several.
export function balancedCandidates(candidates: Iterable<Candidate>, reviewed: ReadonlyMap<string, unknown>, planCount: number, size = batchSize) {
  const buckets = Array.from({length:planCount},()=>[] as Candidate[])
  for(const c of candidates) if(!reviewed.has(c.publication_number)) {
    for(const i of c.queries) buckets[i]?.push(c)
  }
  const picked = new Map<string,Candidate>()
  const offsets = buckets.map(()=>0)
  while(picked.size<size) {
    let any=false
    for(let i=0;i<buckets.length && picked.size<size;i++){
      const bucket=buckets[i]
      while(offsets[i]<bucket.length && picked.has(bucket[offsets[i]].publication_number)) offsets[i]++
      if(offsets[i]<bucket.length){
        const c=bucket[offsets[i]++];picked.set(c.publication_number,c);any=true
      }
    }
    if(!any) break
  }
  return [...picked.values()]
}
