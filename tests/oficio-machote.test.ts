import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { makeOficio } from '../src/lib/expediente/exports'
import { BASE_INTRO, blankCase, blankFinding, chapterPresets, correctionText, exportProblem, instrumentAllowed, regimeAt, restoreCase, setOfficeCitation } from '../src/lib/expediente/model'

it('separa los cuatro regímenes por fecha, no por fecha de publicación ni prioridad', () => {
  const dates = ['2020-11-04','2020-11-05','2026-04-03','2026-04-04','2026-07-22','2026-07-23']
  expect(dates.map(date => [regimeAt(date)?.law,regimeAt(date)?.rules])).toEqual([
    ['lpi','rlpi'], ['lfppi-prev2026','rlpi'], ['lfppi-prev2026','rlpi'],
    ['lfppi','rlpi'], ['lfppi','rlpi'], ['lfppi','rlfppi'],
  ])
  expect(regimeAt('2026-02-30')).toBeNull()
  expect(instrumentAllowed('lfppi','')).toBe(false)
  expect(instrumentAllowed('acuerdo-reglas','2026-12-21')).toBe(true)
  expect(instrumentAllowed('lfppi','2026-04-03')).toBe(false)
})

it('filtra referencias según materia y edición; permite quitar citas fuera del marco sin perder el sustento', () => {
  let c = blankCase()
  const early = '2026-07-22', late = '2026-07-23'
  const fig = chapterPresets('figuras', late), claims = chapterPresets('reivindicaciones', late)
  expect(fig.some(x => x.instrument === 'rlfppi' && x.article === '54, fracción V')).toBe(true)
  expect(fig.some(x => x.instrument === 'rlpi' || x.article.startsWith('52'))).toBe(false)
  expect(claims.some(x => x.instrument === 'rlfppi' && x.article === '52, fracción IV')).toBe(true)
  expect(chapterPresets('figuras',early).some(x=>x.instrument==='rlpi')).toBe(true)
  expect(chapterPresets('figuras','2019-01-01').some(x=>x.instrument==='lpi')).toBe(true)
  expect(chapterPresets('figuras','2026-02-01').some(x=>x.instrument==='lfppi-prev2026')).toBe(true)
  c.meta.date=early
  const f={...blankFinding(),where:'Figura 2',problem:'No se identifica el elemento.',request:'precisar la referencia.'}
  c.chapters.figuras={enabled:true,findings:[f]}
  const target={chapter:'figuras',findingId:f.id} as const
  const citation=fig.find(x=>x.instrument==='rlfppi')!
  expect(setOfficeCitation(c,target,citation,true)).toBe(c)
  c.meta.date=late
  c=setOfficeCitation(c,target,citation,true)
  expect(exportProblem(c,'oficio')).toBe('')
  c.meta.date=early
  expect(exportProblem(c,'oficio')).toContain('no corresponde al marco por fecha')
  expect(restoreCase(c)?.chapters.figuras.findings[0].citations).toContain(citation.id)
  c=setOfficeCitation(c,target,citation,false)
  expect(c.chapters.figuras.findings[0].problem).toBe(f.problem)
  expect(exportProblem(c,'oficio')).toBe('')
})

it('genera la introducción y cierre sin duplicar frases previas ni citar artículos no seleccionados', async () => {
 const work=mkdtempSync(join(tmpdir(),'machote-oficio-'))
 try {
  let c=blankCase()
  c.meta.date='2026-12-21'
  const f={...blankFinding(),where:'Figura 2',problem:'Falta identificar el componente.',request:'Precisar el signo de referencia.'}
  c.chapters.figuras={enabled:true,findings:[f]}
  c.chapters.descripcion.enabled=true
  const picked=chapterPresets('figuras',c.meta.date).find(x=>x.article==='54, fracción V')!
  c=setOfficeCitation(c,{chapter:'figuras',findingId:f.id},picked,true)
  c=setOfficeCitation(c,'intro',chapterPresets('intro',c.meta.date).find(x=>x.article==='110')!,true)
  const path=join(work,'test.docx')
  writeFileSync(path,Buffer.from(await (await makeOficio(c)).arrayBuffer()))
  const xml=execFileSync('unzip',['-p',path,'word/document.xml'],{encoding:'utf-8'})
  for(const value of [BASE_INTRO,'1. DE LAS FIGURAS','Del examen de las figuras','Por lo anterior, deberá precisar el signo de referencia.','artículo 54, fracción V','artículo 110']) expect(xml).toContain(value)
  for(const value of ['DEL CAPÍTULO DESCRIPTIVO','artículo 55','artículo 111']) expect(xml).not.toContain(value)
  expect(correctionText('Por consiguiente, deberá reponerlo.')).toBe('Por consiguiente, deberá reponerlo.')
  expect(correctionText('Por lo anterior, deberá…')).toBe('')
 } finally {rmSync(work,{recursive:true,force:true})}
})

it('conserva el texto base adaptado y permite omitirlo sin borrar el requerimiento', () => {
  const c=blankCase()
  c.meta.date='2026-12-21'
  c.docs=[{id:'d1',number:'EP1234567A1',title:'',date:'',dateLabel:'',url:'',category:'',parts:'',claims:'',classification:'',comment:'',cited:true}]
  c.chapters.figuras={enabled:true,lead:'Fundamento técnico en D1.',findings:[{...blankFinding(),where:'Figura 2',problem:'Ubicación imprecisa.',request:'identificar la cota.'}]}
  expect(restoreCase(c)?.chapters.figuras.lead).toBe('Fundamento técnico en D1.')
  c.docs=[]
  expect(exportProblem(c,'oficio')).toContain('Texto base de «De las figuras»')
  c.chapters.figuras.lead=''
  expect(restoreCase(c)?.chapters.figuras.lead).toBe('')
  expect(exportProblem(c,'oficio')).toBe('')
})
