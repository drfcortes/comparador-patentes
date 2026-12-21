import { describe, expect, it } from 'vitest'
import { blankCase, caseYear, changeCaseYear, normalizeCaseNumber, OFFICE_SUBJECTS, restoreCase } from '../src/lib/expediente/model'

describe('Datos iniciales del oficio', () => {
  it('precarga el asunto y el número de ejemplo sin inventar título ni fechas', () => {
    const data = blankCase()
    expect(data.meta).toMatchObject({ number: 'MX/2026/000123', subject: 'Se informa 1er requisito de fondo.', title: '', date: '', issued: '' })
  })
  it('edita el año sin modificar el código ni el tipo de solicitud', () => {
    expect(caseYear('MX/2026/000123')).toBe('2026')
    expect(changeCaseYear('MX/2026/000123', '2025')).toBe('MX/2025/000123')
    expect(changeCaseYear('MX/u/2026/000526', '2027')).toBe('MX/u/2027/000526')
    expect(changeCaseYear('MX/u/2026/000526', '27')).toBe('MX/u/2026/000526')
    expect(changeCaseYear('PCT/MX2026/123456', '2027')).toBe('PCT/MX2026/123456')
  })
  it('rellena el código hasta seis cifras y conserva los identificadores libres', () => {
    expect(normalizeCaseNumber('MX/2026/526')).toBe('MX/2026/000526')
    expect(normalizeCaseNumber('MX/a/2026/1234')).toBe('MX/a/2026/001234')
    expect(normalizeCaseNumber('MX/2026/1234567')).toBe('MX/2026/1234567')
    expect(normalizeCaseNumber('PCT/MX2026/123456')).toBe('PCT/MX2026/123456')
  })
  it('conserva el segundo requisito o el asunto personalizado al reabrir', () => {
    const saved = blankCase()
    saved.meta.number = 'MX/u/2021/000390'
    saved.meta.subject = OFFICE_SUBJECTS[1]
    expect(restoreCase(saved)?.meta).toMatchObject(saved.meta)
    saved.meta.subject = 'Alcance al oficio'
    expect(restoreCase(saved)?.meta).toMatchObject(saved.meta)
    saved.meta.number = ''
    expect(restoreCase(saved)?.meta.number).toBe('')
  })
})
