import { describe, expect, it } from 'vitest'
import { blankCase, CASE_KEY, OFFICE_SUBJECTS, restoreCase } from '../src/lib/expediente/model'
import { addWorkspaceCase, caseLabel, clearWorkspaceCase, draftKeys, importWorkspaceBackup, initializeWorkspace, listWorkspaceCases, prepareSecondRequirement, readDraft, readWorkspaceCase, recordWorkspaceEvent, writeDraft } from '../src/lib/expediente/workspace'

function storage() {
  const map = new Map<string,string>()
  return { get length() { return map.size }, key: (i: number) => [...map.keys()][i] ?? null, getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => { map.set(key,value) } }
}
const office = (number = 'MX/u/2026/000526') => ({...blankCase(),meta:{...blankCase().meta,number, issued:'2026-12-21'}})
describe('Solicitudes, borradores e historial', () => {
  it('migra las tres áreas previas una sola vez sin borrar los originales', () => {
    const s = storage()
    s.setItem(CASE_KEY, JSON.stringify(office()))
    s.setItem(draftKeys.strategy, '[{"concept":"placa"}]')
    s.setItem('comparador-documentos-semanticos-v1', '[]')
    s.setItem(draftKeys.claims, '1. Una placa')
    const id = initializeWorkspace(s)
    expect(caseLabel(readWorkspaceCase(s,id))).toBe('MX/u/2026/000526')
    expect(readDraft(s,id,'strategy')).toContain('placa')
    expect(readDraft(s,id,'comparison')).toBe('[]')
    expect(readDraft(s,id,'claims')).toBe('1. Una placa')
    expect(initializeWorkspace(s)).toBe(id)
    expect(listWorkspaceCases(s)).toHaveLength(1)
    expect(s.getItem(CASE_KEY)).toContain('MX/u/2026/000526')
  })
  it('mantiene las tres áreas independientes y preserva el expediente que se pausa', () => {
    const s = storage(), first = initializeWorkspace(s), another = addWorkspaceCase(s).id
    for (const [id, letter] of [[first,'A'],[another,'B']]) {
      writeDraft(s,id,'office',JSON.stringify(office('MX/u/2026/00052'+letter)))
      writeDraft(s,id,'strategy',letter+'-búsqueda')
      writeDraft(s,id,'claims',letter+'-reivindicaciones')
      writeDraft(s,id,'comparison',letter+'-documentos')
    }
    recordWorkspaceEvent(s,first,'En pausa','Pausa')
    expect(readWorkspaceCase(s,first).stage).toBe('En pausa')
    expect(readWorkspaceCase(s,another).stage).toBe('En análisis')
    expect(readDraft(s,first,'comparison')).toBe('A-documentos')
    expect(readDraft(s,another,'comparison')).toBe('B-documentos')
    expect(readDraft(s,first,'strategy')).toBe('A-búsqueda')
    expect(readDraft(s,another,'claims')).toBe('B-reivindicaciones')
  })
  it('no altera el primer requisito guardado cuando se registra la respuesta y se prepara el segundo', () => {
    const s=storage(), id=initializeWorkspace(s)
    writeDraft(s,id,'office',JSON.stringify(office()))
    recordWorkspaceEvent(s,id,'En espera de respuesta','Primer requisito enviado')
    recordWorkspaceEvent(s,id,'Respuesta recibida','Respuesta recibida','Folio de prueba')
    prepareSecondRequirement(s,id)
    const record=readWorkspaceCase(s,id), historical=restoreCase(JSON.parse(record.history[0].drafts.office!))
    expect(historical?.meta.subject).toBe(OFFICE_SUBJECTS[0])
    expect(historical?.meta.issued).toBe('2026-12-21')
    expect(record.history[1].note).toBe('Folio de prueba')
    expect(record.stage).toBe('En revisión de respuesta')
    const current=restoreCase(JSON.parse(record.drafts.office!))
    expect(current?.meta.subject).toBe(OFFICE_SUBJECTS[1])
    expect(current?.meta.issued).toBe('')
    writeDraft(s,id,'office',JSON.stringify({ ...current, meta:{ ...current!.meta, issued:'2027-01-09' } }))
    prepareSecondRequirement(s,id)
    expect(restoreCase(JSON.parse(readDraft(s,id,'office')!))?.meta.issued).toBe('2027-01-09')
    expect(readWorkspaceCase(s,id).history).toHaveLength(3)
  })
  it('limpia sólo la solicitud activa, incluido su historial, sin revivir datos previos', () => {
    const s=storage()
    s.setItem(CASE_KEY, JSON.stringify(office()))
    const id=initializeWorkspace(s), another=addWorkspaceCase(s,{office:JSON.stringify(office('MX/u/2026/000527'))}).id
    recordWorkspaceEvent(s,id,'Concluida','Cierre')
    clearWorkspaceCase(s,id)
    expect(readWorkspaceCase(s,id)).toMatchObject({drafts:{},history:[],stage:'En análisis'})
    expect(readDraft(s,id,'office')).toBeNull()
    expect(initializeWorkspace(s)).toBe(id)
    expect(caseLabel(readWorkspaceCase(s,another))).toBe('MX/u/2026/000527')
  })
  it('importa respaldos nuevos o anteriores en un expediente aparte', () => {
    const s=storage(), id=initializeWorkspace(s)
    writeDraft(s,id,'office',JSON.stringify(office()))
    const record=recordWorkspaceEvent(s,id,'En pausa','Pausa')
    const copy=importWorkspaceBackup(s,{type:'comparador-solicitud',record})!
    expect(copy.id).not.toBe(id)
    expect(copy.history).toEqual(record.history)
    expect(copy.stage).toBe('En pausa')
    expect(importWorkspaceBackup(s,{})).toBeNull()
    expect(importWorkspaceBackup(s,office())?.stage).toBe('En análisis')
    expect(listWorkspaceCases(s)).toHaveLength(3)
  })
})
