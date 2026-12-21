export type SearchField =
  | 'ti' | 'ab' | 'claims' | 'desc'
  | 'ctxt' | 'ftxt' | 'nftxt'
  | 'cl' | 'ipc' | 'cpc'

export interface SearchConcept {
  id: string
  concept: string
  field: SearchField
  terms: string[]
  required: boolean
  weight: number
  core: boolean
  enabled: boolean
}

export const strategyFields: readonly SearchField[] = [
  'ti', 'ab', 'claims', 'desc', 'ctxt',
  'ftxt', 'nftxt', 'cl', 'ipc', 'cpc',
]

export const strategyKey = 'comparador-estrategia-v1'

export function readStrategyDraft(raw: string | null): SearchConcept[] {
  try {
    const value: unknown = JSON.parse(raw ?? '[]')
    if (!Array.isArray(value)) return []
    return value.flatMap((row: unknown): SearchConcept[] => {
      if (!row || typeof row !== 'object') return []
      const r = row as Record<string, unknown>
      if (typeof r.id !== 'string' || typeof r.concept !== 'string' ||
        typeof r.field !== 'string' ||
        !Array.isArray(r.terms) || !r.terms.every((term: unknown) => typeof term === 'string') ||
        typeof r.required !== 'boolean' || typeof r.core !== 'boolean' ||
        typeof r.enabled !== 'boolean' ||
        (typeof r.weight !== 'number' && r.weight !== null)) return []
      // JSON encodes the temporarily empty numeric field as null; keep the row.
      return [{ ...r, weight: r.weight === null ? NaN : r.weight } as SearchConcept]
    })
  } catch {
    return []
  }
}

const normalize = (value: unknown): string =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()

const header = (value: unknown): string =>
  normalize(value).replace(/[^a-z0-9]+/g, ' ').trim()

const isYes = (value: unknown): boolean =>
  ['si', 'yes', 'true', '1'].includes(normalize(value))

export async function loadStrategy(
  file: File,
): Promise<SearchConcept[]> {
  const maxFileBytes = 16 * 1024 ** 2
  const maxRows = 4_000
  const maxColumns = 128
  if (file.size > maxFileBytes) throw new Error('El archivo supera 16 MB. Guarda solo la hoja de estrategia e inténtalo de nuevo.')
  const [XLSX, buffer] = await Promise.all([import('xlsx'), file.arrayBuffer()])
  const plain = /\.(csv|tsv)$/i.test(file.name)
  const readOptions = { sheetRows: maxRows + 1, raw: true }
  let workbook: ReturnType<typeof XLSX.read>
  if (plain) {
    const data = new Uint8Array(buffer)
    const bom = data[0] === 255 && data[1] === 254 ? 'utf-16le' : data[0] === 254 && data[1] === 255 ? 'utf-16be' : null
    let text: string
    try { text = new TextDecoder(bom ?? 'utf-8', { fatal: true }).decode(data) }
    catch { text = new TextDecoder('windows-1252').decode(data) }
    workbook = XLSX.read(text, { ...readOptions, type: 'string', FS: /\.tsv$/i.test(file.name) ? '\t' : undefined })
  } else {
    workbook = XLSX.read(buffer, { ...readOptions, type: 'array' })
  }

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName]
    const sourceRef = sheet?.['!ref']
    if (!sourceRef) continue
    const dimensions = XLSX.utils.decode_range(sourceRef)
    if (dimensions.e.c >= maxColumns) continue
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', blankrows: true })

    for (let rowIndex = 0; rowIndex < Math.min(40, rows.length); rowIndex++) {
      const headings = rows[rowIndex].map(header)
      const conceptCol = headings.findIndex(h =>
        ['concepto', 'concept', 'caracteristica'].includes(h),
      )
      const fieldCol = headings.findIndex(h =>
        ['campo', 'field'].includes(h),
      )
      const termCols = headings
        .map((h, i) =>
          /^(palabra clave|keyword|termino)/.test(h) ? i : -1,
        )
        .filter(i => i >= 0)

      if (conceptCol < 0 || termCols.length === 0) continue
      const fullRange = XLSX.utils.decode_range(sheet['!fullref'] ?? sourceRef)
      if (fullRange.e.r - dimensions.s.r >= maxRows) {
        throw new Error('La hoja de estrategia supera 4,000 filas. Divide el archivo antes de importarlo.')
      }

      const column = (name: string) => headings.indexOf(name)
      const concepts: SearchConcept[] = []

      for (let i = rowIndex + 1; i < rows.length; i++) {
        const row = rows[i]
        const cell = (index: number): string =>
          index < 0 ? '' : String(row[index] ?? '').trim()

        const terms = [...new Set(
          termCols.map(cell).filter(Boolean),
        )]

        if (!terms.length) continue

        let field = normalize(cell(fieldCol) || 'nftxt')
        field = ({
          title: 'ti',
          abstract: 'ab',
          description: 'desc',
        } as Record<string, string>)[field] ?? field

        if (!strategyFields.includes(field as SearchField)) {
          throw new Error(
            `Fila ${i + 1}: campo no reconocido: ${field}`,
          )
        }

        const rawWeight = cell(column('peso')) || '1'
        const weight = Number(rawWeight.replace(',', '.'))

        if (!Number.isFinite(weight) || weight <= 0 || weight >= 10000) {
          throw new Error(`Fila ${i + 1}: peso no válido`)
        }

        for (const term of terms) {
          if (/["\r\n]/.test(term)) {
            throw new Error(`Fila ${i + 1}: término no válido`)
          }
          if (term.includes('*')) {
            const prefix = term.split('*')[0].replace(/[^\p{L}\p{N}_]/gu, '')
            if (prefix.length < 3) {
              throw new Error(
                `Fila ${i + 1}: se requieren tres caracteres antes de *`,
              )
            }
          }
        }

        concepts.push({
          id: `${sheetName}-${i}`,
          concept: cell(conceptCol) || `Concepto ${concepts.length + 1}`,
          field: field as SearchField,
          terms,
          required: isYes(cell(column('obligatorio'))),
          weight,
          core: isYes(cell(column('nucleo'))),
          enabled: !['no', 'false', '0'].includes(
            normalize(cell(column('incluir'))),
          ),
        })
      }

      if (!concepts.length) {
        throw new Error('La tabla no contiene palabras clave')
      }

      return concepts
    }
  }

  throw new Error(
    'No se encontraron columnas Concepto y Palabra clave 1, 2, etc.',
  )
}

const makeId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`

export function blankConcept(): SearchConcept {
  return { id: makeId(), concept: '', field: 'nftxt', terms: ['', '', ''], required: false, weight: 1, core: false, enabled: true }
}

export function validateConcepts(concepts: SearchConcept[]): string | null {
  for (const [i, row] of concepts.entries()) {
    if (!row.enabled) continue
    if (!strategyFields.includes(row.field)) return `Fila ${i + 1}: selecciona un campo de búsqueda válido.`
    if (!row.concept.trim()) return `Fila ${i + 1}: escribe el nombre del concepto.`
    if (!row.terms.some(term => term.trim())) return `Fila ${i + 1}: agrega al menos una palabra clave.`
    if (!Number.isFinite(row.weight) || row.weight <= 0 || row.weight >= 10000) return `Fila ${i + 1}: el peso debe ser mayor que 0 y menor que 10000.`
    for (const term of row.terms.filter(t => t.trim())) {
      if (/["\r\n]/.test(term)) return `Fila ${i + 1}: no se admiten comillas ni saltos de línea en las palabras clave.`
      if (term.includes('*') && term.split('*')[0].replace(/[^\p{L}\p{N}_]/gu, '').length < 3) {
        return `Fila ${i + 1}: escribe al menos tres caracteres antes de *.`
      }
    }
  }
  return null
}

export async function exportStrategy(concepts: SearchConcept[]) {
  const issue = validateConcepts(concepts)
  if (issue) throw new Error(issue)
  if (!concepts.length) throw new Error('Agrega un concepto antes de exportar.')
  const XLSX = await import('xlsx')
  const termCount = concepts.reduce((max, row) => Math.max(max, row.terms.length), 3)
  const rows = concepts.map(row => {
    const item: Record<string, string | number> = { Concepto: row.concept.trim(), Campo: row.field }
    for (let i = 0; i < termCount; i++) item[`Palabra clave ${i + 1}`] = row.terms[i]?.trim() ?? ''
    item.Obligatorio = row.required ? 'Sí' : 'No'
    item.Peso = Number.isFinite(row.weight) ? row.weight : ''
    item.Núcleo = row.core ? 'Sí' : 'No'
    item.Incluir = row.enabled ? 'Sí' : 'No'
    return item
  })
  const sheet = XLSX.utils.json_to_sheet(rows)
  sheet['!cols'] = [{ wch: 35 }, { wch: 12 }, ...Array.from({ length: termCount }, () => ({ wch: 22 })), { wch: 16 }, { wch: 10 }, { wch: 12 }, { wch: 12 }]
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, sheet, 'Estrategia')
  XLSX.writeFile(book, 'Estrategia_Busqueda.xlsx')
}
