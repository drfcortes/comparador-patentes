import { describe, expect, it } from 'vitest'
import { generateVariants } from '../src/utils/queryBuilder'
import { loadStrategy, readStrategyDraft, validateConcepts, type SearchConcept } from '../src/utils/strategy'

const group = (id: number, patch: Partial<SearchConcept> = {}): SearchConcept => ({
  id: String(id),
  concept: 'Concepto ' + id,
  field: 'ti',
  terms: ['Term' + id],
  required: false,
  weight: 1,
  core: false,
  enabled: true,
  ...patch,
})

describe('Motor de búsqueda', () => {
  it('conserva prioridad, obligatoriedad, clasificación, operadores y sintaxis WIPO', () => {
    const groups = [group(0, { required: true }), group(1), group(2, { core: true }),
      group(3, { field: 'ipc', terms: ['A61B17/80'] }), group(4, { enabled: false })]
    const variants = generateVariants(groups, '=')
    expect(variants.map(row => row.included)).toEqual([
      'Concepto 0; Concepto 3',
      'Concepto 0; Concepto 2; Concepto 3',
      'Concepto 0; Concepto 1; Concepto 3',
      'Concepto 0; Concepto 1; Concepto 2; Concepto 3',
    ])
    expect(variants[0].query).toBe('(ti = "Term0") AND (ipc = "A61B17/80")')
    expect(variants[0].url).toContain(encodeURIComponent(variants[0].query))
    expect(variants[0].wipo_query).toBe('(EN_TI:"Term0") AND (IC:"A61B17/80")')
    expect(variants.every(row => row.omitted.includes('Concepto 4'))).toBe(true)
    expect(generateVariants([group(0, { field: 'cpc' })])).toEqual([])
    expect(generateVariants([group(0), group(2, { field: 'cpc' })])[0].wipo_query).toBe('')
  })
  it('detiene la generación de cada tamaño en su límite sin materializar combinaciones', () => {
    const groups = Array.from({ length: 130 }, (_, i) => group(i))
    const variants = generateVariants(groups)
    expect(variants).toHaveLength(18)
    expect(variants.at(-1)?.text_concepts).toBe(130)
  }, 2000)
})

describe('Estrategias guardadas e importadas', () => {
  it('conserva el peso vacío y las filas heredadas aun si requieren corrección', () => {
    const good = group(0, { field: 'claims', terms: ['tibia distal', 'placa de fijación'], required: true })
    const incomplete = group(1, { weight: NaN, enabled: false })
    const legacy = { ...group(2), field: 'unknown-ref' }
    const draft = readStrategyDraft(JSON.stringify([good, incomplete, legacy]))
    expect(draft).toEqual([good, incomplete, legacy])
    expect(validateConcepts(draft)).toMatch(/Fila 3/)
  })
  it.each([['csv', ','], ['tsv', '\t']])('importa %s con acentos y estado de inclusión', async (extension, separator) => {
    const csv = [
      ['Concepto', 'Campo', 'Palabra clave 1', 'Palabra clave 2', 'Obligatorio', 'Peso', 'Núcleo', 'Incluir'],
      ['Fijación', 'claims', 'tibia distal', 'placa de fijación', 'Sí', '4.1', 'Sí', 'No'],
    ].map(row => row.join(separator)).join('\n')
    const [row] = await loadStrategy(new File([csv], 'estrategia.' + extension))
    expect(row).toMatchObject({ concept: 'Fijación', field: 'claims', terms: ['tibia distal', 'placa de fijación'], required: true, weight: 4.1, core: true, enabled: false })
  })
  it('importa un XLSX real con preámbulo y varias hojas', async () => {
    const xlsx = await import('xlsx')
    const workbook = xlsx.utils.book_new()
    xlsx.utils.book_append_sheet(workbook, xlsx.utils.aoa_to_sheet([['Información']]), 'Datos')
    xlsx.utils.book_append_sheet(workbook, xlsx.utils.aoa_to_sheet([['Estrategia de búsqueda'],
      ['Concepto', 'Campo', 'Palabra clave 1', 'Palabra clave 2', 'Obligatorio', 'Peso', 'Núcleo', 'Incluir'],
      ['Retención magnética', 'ab', 'magnet*', 'removable holder', 'Sí', 2.5, 'Sí', 'Sí']]), 'Estrategia')
    const bytes = xlsx.write(workbook, { type: 'array', bookType: 'xlsx' })
    const [row] = await loadStrategy(new File([bytes], 'estrategia.xlsx'))
    expect(row).toMatchObject({ concept: 'Retención magnética', field: 'ab', terms: ['magnet*', 'removable holder'], required: true, weight: 2.5, core: true, enabled: true })
  })
})
