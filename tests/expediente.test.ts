import { inflateRawSync } from 'node:zlib'
import { expect, it } from 'vitest'
import { read, utils } from 'xlsx'
import { makeInforme, makeOficio, makeWorkbook } from '../src/lib/expediente/exports'
import { appendCaseDocument, changeCaseDocumentNumber, removeCaseDocument, blankCase, blankDoc, blankFinding, exportProblem, importComparison, importStrategy, noveltyAoa, renderedOffice, restoreCase, safeLink, searchAoa } from '../src/lib/expediente/model'

function fixture() {
  const data = blankCase()
  data.meta.number = 'MX/u/SINTÉTICO/0001'
  data.meta.title = 'Objeto de prueba'
  data.meta.date = '2026-08-17'
  data.docs = [
    { ...blankDoc('d-one'), number: 'EP1234567A1', url: 'https://example.org/fuente-1', parts: 'Figura 2', category: 'A', claims: '1–2', classification: 'IPC de prueba' },
    { ...blankDoc('d-two'), title: 'Catálogo técnico', cited: false },
  ]
  data.strategy = [{ id: 's-one', concept: 'Accionamiento', field: 'nftxt', terms: 'palanca\nacople' }]
  data.novelty = [{ id: 'n-one', feature: 'Reivindicación 1. Conjunto mecánico.', statuses: { 'd-one': 'Parcial', 'd-two': 'No' } }]
  data.citations = [{ id: 'c-one', instrument: 'lfppi', article: '94, fracción IV', version: 'Edición de prueba', url: 'https://example.org/fundamento' }]
  data.chapters.descripcion = { enabled: true, findings: [{ ...blankFinding(), where: 'Página 3, líneas 1–3', problem: 'La expresión no identifica qué piezas se acoplan.', request: 'Por lo anterior, deberá precisar el acoplamiento.', citations: ['c-one'] }] }
  data.chapters.estado.enabled = true
  data.chapters.denominacion.findings.push({ ...blankFinding(), problem: 'No debe exportarse este texto' })
  data.report.scope = 'Comparación de reivindicaciones'
  return data
}
function readZipEntry(zip: Buffer, expected: string) {
  const end = zip.lastIndexOf(Buffer.from([0x50,0x4b,0x05,0x06]))
  for(let off = zip.readUInt32LE(end+16); zip.readUInt32LE(off) === 0x02014b50;) {
    const len = zip.readUInt16LE(off+28), extra = zip.readUInt16LE(off+30), comment = zip.readUInt16LE(off+32)
    const name = zip.toString('utf8', off+46, off+46+len)
    if (name === expected) {
      const local = zip.readUInt32LE(off+42)
      const start = local+30+zip.readUInt16LE(local+26)+zip.readUInt16LE(local+28)
      const bytes = zip.subarray(start, start+zip.readUInt32LE(off+20))
      return (zip.readUInt16LE(off+10) === 8 ? inflateRawSync(bytes) : bytes).toString('utf8')
    }
    off += 46 + len + extra + comment
  }
  throw new Error('Entrada no encontrada: ' + expected)
}
it('conserva los encabezados institucionales y la matriz de selecciones manuales', () => {
  const c = fixture()
  expect(searchAoa(c)[0]).toEqual(['Concepto', 'Campo', ...Array.from({ length: 8 }, (_, i) => 'Palabra clave ' + (i + 1))])
  expect(noveltyAoa(c)).toEqual([['Características técnicas','D1: EP1234567A1','D2: Catálogo técnico'], ['Reivindicación 1. Conjunto mecánico.', 'Parcial', 'No']])
})
it('importa solo filas y documentos nuevos, sin sobrescribir anotaciones ni traer reivindicaciones confidenciales', () => {
  const c = fixture()
  const d = importComparison(c, [{ id:'other', number:'EP 1234567 A1', title:'No reemplaza' }, { id:'d-three', number:'WO1234567A1', claims:'texto no importado' }])
  expect(d.docs.map(doc => [doc.id, doc.claims])).toEqual([['d-one','1–2'],['d-two',''],['d-three','']])
  const source = [{ id: 'q', concept: 'Otro', field: 'cl', terms: Array.from({ length: 10 }, (_, i) => String(i)), enabled: true }]
  const rows = importStrategy(c, source)
  expect(rows.strategy.map(row => row.terms.split('\n').length)).toEqual([2,8,2])
  expect(importStrategy(rows, source).strategy).toHaveLength(3)
})
it('renumera los apartados incluidos y avisa si una cita seleccionada sigue incompleta', () => {
  const c = fixture()
  expect(renderedOffice(c).map(chapter => [chapter.number, chapter.id, chapter.docs.map(d => d.label)])).toEqual([[1,'descripcion',[]],[2,'estado',['D1']]])
  expect(exportProblem(c,'oficio')).toBe('')
  c.citations[0].version = ''
  expect(exportProblem(c,'oficio')).toMatch(/fundamentos/)
  expect(safeLink('javascript:alert(1)')).toBe('')
  expect(restoreCase({ ...c, version: 999 })).toBeNull()
  expect(restoreCase(c)?.docs).toHaveLength(2)
})
it('genera XLSX válidos, sin fórmulas derivadas del texto libre', async () => {
  const c = fixture(); c.strategy[0].concept = '=1+3'
  const searchFile = read(await (await makeWorkbook(c,'estrategia')).arrayBuffer(), {type:'array'})
  expect(searchFile.SheetNames).toEqual(['Estrategia de búsqueda'])
  const sheet = searchFile.Sheets[searchFile.SheetNames[0]]
  expect(sheet.A2.v).toBe('=1+3'); expect(sheet.A2.f).toBeUndefined()
  const noveltyFile = read(await (await makeWorkbook(c,'novedad')).arrayBuffer(), {type:'array'})
  const matrix = utils.sheet_to_json(noveltyFile.Sheets['Tabla de novedad'], { header: 1 })
  expect(matrix[1]).toEqual(['Reivindicación 1. Conjunto mecánico.', 'Parcial', 'No'])
})
it('genera Word editable con hipervínculos reales y omite los apartados desmarcados', async () => {
  const b = Buffer.from(await (await makeOficio(fixture())).arrayBuffer())
  const text = readZipEntry(b, 'word/document.xml')
  const links = readZipEntry(b, 'word/_rels/document.xml.rels')
  expect(text).toContain('1. DEL CAPÍTULO DESCRIPTIVO')
  expect(text).toContain('2. DEL ESTADO DE LA TÉCNICA')
  expect(text).not.toContain('No debe exportarse este texto')
  expect(text).not.toContain('Catálogo técnico')
  expect(links).toContain('https://example.org/fuente-1')
  expect(links).toContain('https://example.org/fundamento')
})
it('genera un PDF de búsqueda con estructura y enlace directo del documento', async () => {
  const bytes = Buffer.from(await (await makeInforme(fixture())).arrayBuffer())
  expect(bytes.subarray(0,4).toString()).toBe('%PDF')
  expect(bytes.toString('latin1')).toContain('https://example.org/fuente-1')
  expect(bytes.toString('latin1').trimEnd()).toMatch(/%%EOF$/)
})

it('does not silently import a document with parked claims, or cite a newly imported reference',()=>{
  const c=importComparison(blankCase(),[
    {id:'parked',number:'EP1234567B1',claims:'',parked:{number:'EP1234567A1',claims:'1. Texto anterior.'}},
    {id:'confirmed',number:'WO2345678A1',claims:'1. Texto correcto.'},
  ])
  expect(c.docs).toHaveLength(1)
  expect(c.docs[0]).toMatchObject({number:'WO2345678A1',cited:false})
})

it('renumera automáticamente las citas que conservan sustento en oficio, informe y tabla', async()=>{
  let c=fixture()
  c.docs[1].number='WO1234567A1'
  c.docs[1].cited=true
  c.docs[1].url='https://example.org/dos'
  c.chapters.descripcion.findings[0].problem='El documento D2 describe el conjunto original.'
  c.novelty[0].feature='Característica descrita en D2'
  c.novelty[0].statuses['d-two']='Sí'
  c.report.closing='Ver D2.'
  c=removeCaseDocument(c,'d-one')
  expect(restoreCase(c)).toEqual(c)
  expect(noveltyAoa(c)).toEqual([['Características técnicas','D1: WO1234567A1 · Catálogo técnico'],['Característica descrita en D1','Sí']])
  expect(c.report.closing).toBe('Ver D1.')
  expect(exportProblem(c,'oficio')).toBe('')
  const xml=readZipEntry(Buffer.from(await (await makeOficio(c)).arrayBuffer()),'word/document.xml')
  expect(xml).toContain('El documento D1 describe el conjunto original.')
  expect(xml).toContain('D1: ')
  expect(xml).not.toContain('D2: ')
  const pdf=Buffer.from(await (await makeInforme(c)).arrayBuffer())
  expect(pdf.toString('latin1')).toContain('https://example.org/dos')
  c=appendCaseDocument(c,{...blankDoc('nueva'),number:'WO1234567A2'})
  c=removeCaseDocument(c,'d-two')
  expect(c.docs[0].number).toBe('WO1234567A2')
  expect(c.report.closing).toBe('Ver ⟦Sustento retirado: D1⟧.')
  expect(exportProblem(c,'oficio')).toContain('D1 retirado en Requisito 1.1')
  expect(exportProblem(c,'informe')).toContain('D1 retirado en Observaciones')
  expect(exportProblem(c,'novedad')).toContain('D1 retirado en Característica 1')
})

it('distingue un cambio de formato de reemplazar el sustento de D1',()=>{
 let c=fixture()
 c.chapters.descripcion.findings[0].problem='D1 (EP 1234567 A1) describe el conjunto. Ver vitamina D1.'
 c.report.closing='Comparar D1–D2.'
 const format=changeCaseDocumentNumber(c,'d-one','ep 1234567-a1')
 expect(format.docs[0].parts).toBe('Figura 2')
 expect(format.chapters.descripcion.findings[0].problem).toBe(c.chapters.descripcion.findings[0].problem)
 c=changeCaseDocumentNumber(format,'d-one','EP7654321B1')
 expect(c.docs[0]).toMatchObject({number:'EP7654321B1',title:'',date:'',parts:'',claims:'',category:'',classification:'',comment:'',cited:false})
 expect(c.docs[0].url).toContain('NR=7654321B1')
 expect(c.novelty[0].statuses).toEqual({'d-two':'No'})
 expect(c.chapters.descripcion.findings[0].problem).not.toContain('EP 1234567 A1')
 expect(c.chapters.descripcion.findings[0].problem).toContain('vitamina D1')
 expect(c.report.closing).toBe('Comparar ⟦Sustento retirado: D1⟧, D2.')
 expect(exportProblem(c,'oficio')).toMatch(/D1 retirado/)
})
it('detecta referencias huérfanas en borradores anteriores y solo en apartados que se exportan',()=>{
  const c=fixture()
  c.chapters.descripcion.findings[0].problem='El documento D7 y la vitamina D3.'
  expect(exportProblem(c,'oficio')).toMatch(/D7/)
  expect(exportProblem(c,'oficio')).not.toMatch(/D3/)
  c.chapters.descripcion.enabled=false
  expect(exportProblem(c,'oficio')).toBe('')
})
