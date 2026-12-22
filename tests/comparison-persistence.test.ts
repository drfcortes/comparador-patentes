import { describe, expect, it } from 'vitest'
import { compareClaims } from '../src/components/semantic/comparison'
import { restoreComparison } from '../src/components/semantic/savedResult'
import { addWorkspaceCase, clearWorkspaceCase, importWorkspaceBackup, readDraft, readWorkspaceCase, writeDrafts } from '../src/lib/expediente/workspace'

const claims = '1. Una placa de 2 mm.'
const docs = [{ id:'a', number:'EP1000000A1', claims:'1. A plate of 2 mm.' },
  { id:'b', number:'EP2000000A1', claims:'1. A cylinder of 5 mm.' }]
const snapshot = async () => JSON.stringify({ version:1, at:'2026-12-21T00:00:00Z',
  result: await compareClaims(claims,docs, async () => Float32Array.of(1,0),new AbortController().signal,() => {}) })
const storage = () => {
  const items = new Map<string,string>()
  return { get length() { return items.size }, key: (i:number) => Array.from(items.keys())[i] ?? null,
    getItem: (k:string) => items.get(k) ?? null, setItem: (k:string,v:string) => { items.set(k,v) } }
}

describe('Resultados persistentes', () => {
  it('reabre un resultado y lo restaura desde el respaldo sin mezclar solicitudes', async () => {
    const s = storage(), original = addWorkspaceCase(s), another = addWorkspaceCase(s)
    const raw = await snapshot()
    writeDrafts(s,original.id,{claims,comparison:JSON.stringify(docs),comparisonResult:raw})
    expect(readDraft(s,another.id,'comparisonResult')).toBeNull()
    const reopened = readWorkspaceCase(s,original.id)
    const backup = importWorkspaceBackup(s,{type:'comparador-solicitud',record:reopened})!
    const result = restoreComparison(readDraft(s,backup.id,'comparisonResult'),docs,claims)
    expect(result?.result.comparisons.map(item => item.number)).toEqual(docs.map(doc => doc.number))
    expect(restoreComparison(raw,[...docs,{id:'empty',number:'',claims:''}],claims)).toEqual(result)
  })
  it('rechaza resultados obsoletos, incompletos o dañados', async () => {
    const raw = await snapshot()
    expect(restoreComparison(raw,docs,claims + ' Nueva condición.')).toBeUndefined()
    expect(restoreComparison(raw,docs.toReversed(),claims)).toBeUndefined()
    expect(restoreComparison(raw,[{...docs[0],number:'EP3000000A1'}, docs[1]],claims)).toBeUndefined()
    expect(restoreComparison(raw,[{...docs[0],claims:'1. A pipe.'}, docs[1]],claims)).toBeUndefined()
    expect(restoreComparison('{"version":1}',docs,claims)).toBeUndefined()
  })
  it('no invalida formatos equivalentes del número de publicación', async () => {
    const raw = await snapshot()
    expect(restoreComparison(raw,[{...docs[0],number:'ep 1000000 a1'},docs[1]],claims)).toBeDefined()
  })
  it('impide que otra pestaña reponga resultados obsoletos o un expediente limpiado', async () => {
    const s = storage(), {id} = addWorkspaceCase(s)
    const raw = await snapshot()
    const old = {claims,comparison:JSON.stringify(docs),comparisonResult:raw}
    writeDrafts(s,id,old)
    writeDrafts(s,id,{claims:'1. Otra placa.',comparisonResult:null},old)
    expect(() => writeDrafts(s,id,{comparisonResult:raw},old)).toThrow('otra pestaña')
    expect(readDraft(s,id,'claims')).toBe('1. Otra placa.')
    expect(readDraft(s,id,'comparisonResult')).toBeNull()
    clearWorkspaceCase(s,id)
    expect(() => writeDrafts(s,id,old,old)).toThrow('otra pestaña')
    expect(readWorkspaceCase(s,id).drafts).toEqual({})
  })
})
