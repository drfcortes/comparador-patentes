import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { makeOficio } from '../src/lib/expediente/exports'
import { blankCase, blankDoc, blankFinding, exportProblem, restoreCase, removeCaseDocument } from '../src/lib/expediente/model'

async function inspect(data: ReturnType<typeof blankCase>) {
  const path = mkdtempSync(join(tmpdir(), 'formato-oficio-'))
  try {
    const artifact = join(path, 'oficio.docx')
    writeFileSync(artifact, Buffer.from(await (await makeOficio(data)).arrayBuffer()))
    const read = (entry: string) => execFileSync('unzip', ['-p', artifact, entry], { encoding: 'utf-8' })
    return { xml: read('word/document.xml'), styles: read('word/styles.xml'), header: read('word/header1.xml'), footer: read('word/footer1.xml'), refs: read('word/_rels/document.xml.rels') }
  } finally { rmSync(path, { recursive: true, force: true }) }
}

it('emite el DOCX en carta, con membrete, tipografía y distribución del oficio; conserva citas y capítulos', async () => {
  const d = blankCase()
  d.meta = { ...d.meta, number: 'MX/u/2026/999999', title: 'Pieza de prueba', date: '2026-12-01',
    subject: 'Se informa 1er requisito de fondo.', issued: '2026-12-21',
    applicant: 'Persona de prueba\nApoderada de Taller de prueba', intro: 'Introducción de prueba.', examined: 'Descripción: páginas 1 a 4.\nFiguras: 1 a 3.' }
  d.docs = [{...blankDoc(), number: 'EP1234567A1', url: 'https://worldwide.espacenet.com/patent/search/family/TEST'}]
  d.chapters.descripcion = { enabled: true, findings: [{...blankFinding(), where: 'Página 2, línea 3', problem: 'Falta identificar el componente.', request: 'Por lo anterior, deberá precisarlo.'}] }
  d.chapters.estado.enabled = true
  expect(exportProblem(d, 'oficio')).toBe('')
  const { xml, styles, header, footer, refs } = await inspect(d)
  expect(xml).toMatch(/<w:pgSz[^>]*w:w="12240"[^>]*w:h="15840"/)
  expect(styles).toMatch(/Noto Sans[\s\S]*?w:sz w:val="20"/)
  expect(header).toContain('<a:blip r:embed=')
  expect(footer).toContain('Pie institucional del IMPI, 2026')
  expect(footer).toContain('PAGE')
  expect(refs).toContain(d.docs[0].url)
  let last = -1
  for (const value of ['Expediente de Registro de Modelo de Utilidad', 'Asunto:', '21 de diciembre de 2026', 'Persona de prueba', 'PRESENTE.', 'REF:', '1 de diciembre de 2026', 'Introducción de prueba.', 'documentos de la solicitud:', '>Descripción<', '1. DEL CAPÍTULO DESCRIPTIVO', '2. DEL ESTADO DE LA TÉCNICA']) {
    const pos = xml.indexOf(value, last + 1)
    expect(pos, value).toBeGreaterThan(last)
    last = pos
  }
  expect(xml).not.toContain('DE LA DENOMINACIÓN')
  expect(xml).toMatch(/<w:r><w:rPr><w:b\/><w:bCs\/><\/w:rPr><w:t[^>]*>1 de diciembre de 2026<\/w:t>/)
})

it('preserva un REF anterior y no inventa fechas, documentación ni destinatarios', async () => {
  const d = blankCase()
  d.meta = { ...d.meta, number: 'MX/u/2026/999998', date: '2026-02-31', issued: '', intro: 'REF: Texto previo del caso.\nLista previa sin modificar.' }
  const { xml } = await inspect(d)
  expect(xml.match(/REF:/g)).toHaveLength(1)
  for (const value of ['Ciudad de México, a', '31 de febrero', 'PRESENTE.', 'documentos de la solicitud:']) expect(xml).not.toContain(value)
  expect(xml).toContain('Lista previa sin modificar.')
})

it('preserva respaldos viejos y actualiza las referencias en documentos examinados', () => {
  const d = blankCase()
  delete d.meta.examined
  expect(restoreCase(d)?.meta.examined).toBe('')
  d.docs = [{...blankDoc(), number:'EP1234567A1'}]
  d.meta.examined = 'Anexo citado: D1'
  const removed = removeCaseDocument(d, d.docs[0].id)
  expect(removed.meta.examined).toContain('Sustento retirado: D1')
  expect(exportProblem(removed,'oficio')).toContain('Documentos examinados')
})

it('exporta sólo los documentos examinados y conserva las ubicaciones de expedientes guardados', async () => {
  const d = blankCase()
  d.examinedDocs = {
    descripcion: { present: true, examined: true, original: true, location: '1–4', note: '' },
    reivindicaciones: { present: true, examined: true, original: false, location: 'núms. 1 a 3, páginas 5 a 6', note: 'versión del escrito de 15 de mayo' },
    resumen: { present: true, examined: false, original: true, location: '7', note: '' },
    figuras: { present: false, examined: true, original: false, location: '8', note: '' },
    prioridad: { present: true, examined: true, original: false, location: '', note: '' },
  }
  d.meta.examined = 'Acuse previamente capturado.'
  const reopened = restoreCase(d)!
  expect(reopened.examinedDocs?.figuras?.examined).toBe(false)
  const { xml } = await inspect(reopened)
  expect(xml).toContain('páginas 1 a 4, como originalmente fue presentada.')
  expect(xml).toContain('núms. 1 a 3, páginas 5 a 6, versión del escrito de 15 de mayo.')
  expect(xml).toMatch(/<w:r><w:rPr><w:b\/><w:bCs\/><\/w:rPr><w:t[^>]*>Documento de prioridad<\/w:t><\/w:r><w:r><w:t[^>]*>\.<\/w:t>/)
  expect(xml).toMatch(/<w:r><w:rPr><w:b\/><w:bCs\/><\/w:rPr><w:t[^>]*>Descripción<\/w:t><\/w:r><w:r><w:t[^>]*>: páginas 1 a 4, como originalmente fue presentada\.<\/w:t>/)
  expect(xml).toContain('Acuse previamente capturado.')
  expect(xml).not.toContain('Resumen')
  expect(xml).not.toContain('Figuras')
})

it('invalida un sustento retirado sólo si el documento examinado aparece en el oficio', () => {
  const d = blankCase()
  d.docs = [{ ...blankDoc(), number: 'EP1234567A1' }]
  d.examinedDocs = { respuesta: { present: true, examined: true, original: false, location: '1', note: 'Cotejado con D1' } }
  const removed = removeCaseDocument(d, d.docs[0].id)
  expect(exportProblem(removed, 'oficio')).toContain('Documentos examinados')
  removed.examinedDocs!.respuesta!.examined = false
  expect(exportProblem(removed, 'oficio')).toBe('')
})
