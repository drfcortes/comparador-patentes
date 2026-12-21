import { BASE_INTRO, OFFICE_DEPARTMENT, OFFICE_EXAMINED, OFFICE_FONT, emphasizeOfficeText, citedItems, correctionText, officeHeader, officeParagraphs, dLabel, docLabel, exportProblem, formatDate, noveltyAoa, renderedOffice, safeLink, searchAoa, SOURCES, type Case, type ExportKind } from './model'
import { oficioMembrete, oficioPie } from './oficioMembrete'

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const labels: Record<ExportKind, string> = { estrategia: 'Estrategia de búsqueda', novedad: 'Tabla de novedad', oficio: 'Oficio', informe: 'Informe de búsqueda' }
export function exportFilename(data: Case, kind: ExportKind) {
  const clean = data.meta.number.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 70)
  const extension = kind === 'oficio' ? '.docx' : kind === 'informe' ? '.pdf' : '.xlsx'
  return labels[kind].replaceAll(' ', '_') + (clean ? '_' + clean : '_machote') + extension
}
export function caseBackupName(data: Case) {
  return 'Expediente_' + (data.meta.number.replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 70) || 'sin_numero') + '.json'
}
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url; link.download = name
  document.body.appendChild(link); link.click(); link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
export async function makeWorkbook(data: Case, kind: 'estrategia' | 'novedad'): Promise<Blob> {
  const xlsx = await import('xlsx')
  const aoa = kind === 'estrategia' ? searchAoa(data) : noveltyAoa(data)
  const sheet = xlsx.utils.aoa_to_sheet(aoa)
  sheet['!cols'] = aoa[0].map((_, i) => ({ wch: i === 0 ? 48 : kind === 'estrategia' && i === 1 ? 13 : 25 }))
  sheet['!autofilter'] = { ref: xlsx.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: aoa.length - 1, c: aoa[0].length - 1 } }) }
  const book = xlsx.utils.book_new()
  xlsx.utils.book_append_sheet(book, sheet, labels[kind])
  return new Blob([xlsx.write(book, { type: 'array', bookType: 'xlsx', compression: true })], { type: XLSX })
}
export const formatCitation = (number: string, instrument: string) => (/^art[ií]culos?\b/i.test(number.trim()) ? '' : 'artículo ') + number.trim() + (/^Ley\s/i.test(instrument) ? ' de la ' : ' del ') + instrument
export const docDate = (date: string, label: string) => date.trim() ? (label.trim() || 'Fecha') + ': ' + formatDate(date) : ''
export const docReference = (d: Case['docs'][number]) => [docLabel(d), docDate(d.date, d.dateLabel), d.parts.trim()].filter(Boolean).join('\n')
export async function makeOficio(data: Case): Promise<Blob> {
  const { Document, Packer, Paragraph, TextRun, ExternalHyperlink, AlignmentType, HeadingLevel, Header, Footer, ImageRun, PageNumber } = await import('docx')
  const plain = (text: string) => new Paragraph({ text, alignment: AlignmentType.JUSTIFIED, spacing: { after: 180 } })
  const heading = (text: string) => new Paragraph({ text, heading: HeadingLevel.HEADING_1, keepNext: true, spacing: { before: 180, after: 100 } })
  const brass = (text: string, size: number, lineBreak = 0) => new TextRun({ text, font: 'Arial', size, bold: true, break: lineBreak })
  const { meta } = data
  const { kind, issued, ref, writtenRef, refEmphasis, recipient, introduction, examined, present } = officeHeader(data)
  const band = (data: string, width: number, height: number, alt: string) => new Paragraph({
    alignment: AlignmentType.CENTER, spacing: { before: 0, after: 0 },
    children: [new ImageRun({ type: 'jpg', data: Uint8Array.from(atob(data), c => c.charCodeAt(0)), transformation: { width, height }, altText: { title: alt, description: alt, name: alt } })],
  })
  const items = [new Paragraph({ children: OFFICE_DEPARTMENT.map((text,i) => brass(text, i === 0 ? 20 : i >= 4 ? 14 : 16, i ? 1 : 0)),
    alignment: AlignmentType.RIGHT, keepNext: true, spacing: { after: 200, line: 220 } })]
  if (meta.number.trim()) items.push(new Paragraph({
    children: [new TextRun(kind ? 'Expediente de ' + kind + ' ' : 'Expediente '), new TextRun({ text: meta.number.trim(), bold: true, font: 'Arial' })],
    spacing: { after: 130 }, keepNext: true,
  }))
  if (meta.subject.trim()) items.push(new Paragraph({
    children: [new TextRun({ text: 'Asunto: ', bold: true, font: 'Arial Black' }), new TextRun({ text: meta.subject.trim(), bold: true, underline: {} })],
    spacing: { after: 165 }, keepNext: true,
  }))
  if (issued) items.push(new Paragraph({ children: [new TextRun('Ciudad de México, a '), new TextRun({ text: issued, bold: true }), new TextRun('.')], alignment: AlignmentType.RIGHT, spacing: { after: 220 }, keepNext: true }))
  if (recipient.length) {
    for (const text of recipient) items.push(new Paragraph({ children: [new TextRun({ text, bold: true, font: 'Arial' })], keepNext: true, spacing: { after: 35 } }))
    if (present) items.push(new Paragraph({ text: 'PRESENTE.', spacing: { after: 175 } }))
  }
  for (const line of writtenRef.length ? writtenRef : ref ? ['REF: ' + ref] : []) {
    items.push(new Paragraph({ children: emphasizeOfficeText(line,refEmphasis).map(run => new TextRun(run)),
      alignment: AlignmentType.JUSTIFIED, spacing: { after: 180 } }))
  }
  const chapters = renderedOffice(data)
  const legal = (citations: ReturnType<typeof citedItems>, begin: string) => new Paragraph({
    children: [...citations.flatMap((c, i) => {
      const source = SOURCES.find(s => s.id === c.instrument)!
      return [new TextRun({ text: i ? '; ' : begin }), new ExternalHyperlink({ link: safeLink(c.url || '') || source.url,
        children: [new TextRun({ text: formatCitation(c.article, source.name), style: 'Hyperlink', bold: true })] })]
    }), new TextRun('.')], alignment: AlignmentType.JUSTIFIED, spacing: { after: 145 },
  })
  if (introduction.length) items.push(...introduction.map(plain))
  else if (chapters.length) items.push(plain(BASE_INTRO))
  const introLegal = citedItems(data, data.introCitations || [])
  if (introLegal.length) items.push(legal(introLegal, 'El examen de fondo se realiza con fundamento en el '))

  if (examined.length) {
    items.push(new Paragraph({ text: OFFICE_EXAMINED, keepNext: true, spacing: { after: 120 } }))
    for (const value of examined) {
      const separator = value.indexOf(':')
      items.push(new Paragraph({
        children: separator > 0 ? [new TextRun({ text: value.slice(0, separator + 1), bold: true }), new TextRun(value.slice(separator + 1))] : [new TextRun(value)],
        indent: { left: 240 }, alignment: AlignmentType.JUSTIFIED, spacing: { after: 95 },
      }))
    }
  }
  for (const chapter of chapters) {
    items.push(heading(chapter.number + '. ' + chapter.title.toLocaleUpperCase('es-MX')))
    for (const paragraph of officeParagraphs(chapter.lead)) items.push(new Paragraph({ text: paragraph, keepNext: true, spacing: { after: 155 } }))
    for (const document of chapter.docs) {
      const value = [docLabel(document), docDate(document.date, document.dateLabel)].filter(Boolean).join('. ')
      const href = safeLink(document.url)
      items.push(new Paragraph({
        children: [new TextRun({ text: document.label + ': ', bold: true }), href ? new ExternalHyperlink({ link: href, children: [new TextRun({ text: value, style: 'Hyperlink' })] }) : new TextRun(value)],
        keepNext: Boolean(document.parts.trim()), spacing: { after: 105 },
      }))
      if (document.parts.trim()) items.push(plain(document.parts.trim()))
    }
    for (const [index, finding] of chapter.findings.entries()) {
      items.push(new Paragraph({ children: [new TextRun({ text: chapter.number + '.' + (index + 1) + '. ', bold: true }), new TextRun(finding.where.trim())], keepNext: true, spacing: { before: 125, after: 100 } }))
      items.push(...officeParagraphs(finding.problem).map(plain))
      items.push(...officeParagraphs(correctionText(finding.request)).map(plain))
      if (finding.citationItems.length) items.push(legal(finding.citationItems, 'Lo anterior, con fundamento en el '))
    }
  }
  if (meta.sign.trim()) items.push(...officeParagraphs(meta.sign).map(text => new Paragraph({ text, alignment: AlignmentType.CENTER, spacing: { before: 100, after: 100 } })))
  const report = new Document({
    title: ['Proyecto de oficio', meta.number.trim()].filter(Boolean).join(' · '),
    styles: { default: { document: { run: { font: OFFICE_FONT, size: 20, color: '000000', language: { value: 'es-MX' } } }, heading1: { run: { font: OFFICE_FONT, size: 20, bold: true, color: '000000' } } } },
    sections: [{
      properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1800, bottom: 1600, left: 1080, right: 720, header: 270, footer: 230 } } },
      headers: { default: new Header({ children: [band(oficioMembrete, 678, 95, 'Membrete de Economía e IMPI')] }) },
      footers: { default: new Footer({ children: [
        new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { after: 20 }, children: [new TextRun({ children: [PageNumber.CURRENT], size: 16 })] }),
        band(oficioPie, 678, 81, 'Pie institucional del IMPI, 2026'),
      ] }) },
      children: items,
    }],
  })
  const blob = await Packer.toBlob(report)
  return blob.type === DOCX ? blob : new Blob([blob], { type: DOCX })
}
export async function makeInforme(data: Case): Promise<Blob> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const pdf = new jsPDF({ format: 'a4', unit: 'mm', compress: true })
  const { meta } = data
  const selected = data.docs.flatMap((d, i) => d.cited && docLabel(d) ? [{ ...d, label: dLabel(i) }] : [])
  const insets = { top: 25, bottom: 16, left: 13, right: 13 }
  const color: [number, number, number] = [20, 67, 78]
  const stroke = (page: number, total: number) => {
    pdf.setPage(page)
    pdf.setFont('helvetica', 'bold').setFontSize(8).setTextColor(...color)
    pdf.text('DIRECCIÓN DIVISIONAL DE PATENTES', 13, 11)
    pdf.setTextColor(77, 95, 105).setFontSize(7)
    pdf.text('SUBDIRECCIÓN DE EXAMEN DE FONDO', 13, 15)
    pdf.setDrawColor(215, 223, 227).line(13, 19, 197, 19)
    pdf.line(13, 283, 197, 283)
    pdf.setFont('helvetica', 'normal').text('Borrador para revisión', 13, 288)
    pdf.text(page + ' / ' + total, 197, 288, { align: 'right' })
  }
  const common = { theme: 'grid' as const, margin: insets, styles: { fontSize: 8, cellPadding: 2.3, overflow: 'linebreak' as const, valign: 'top' as const, lineColor: [215, 223, 227] as [number, number, number] }, headStyles: { fillColor: color }, rowPageBreak: 'avoid' as const }
  pdf.setFont('helvetica', 'bold').setFontSize(15).setTextColor(...color).text('Informe de búsqueda', 13, 28)
  autoTable(pdf, {
    ...common, startY: 33, head: [['No. de solicitud', 'Fecha de solicitud']],
    body: [[meta.number || '', formatDate(meta.date) || '']],
  })
  const y = () => (pdf as typeof pdf & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 55
  autoTable(pdf, {
    ...common, startY: y() + 5,
    head: [[{ content: 'DOCUMENTOS CONSIDERADOS RELEVANTES', colSpan: 4 }], ['Categoría', 'Cita del documento, secciones y fecha', 'Reivindicaciones relacionadas', 'Clasificación']],
    body: selected.length ? selected.map(d => [d.category || '', d.label + ': ' + docReference(d), d.claims || '', d.classification || '']) : [['', '', '', '']],
    columnStyles: { 0: { cellWidth: 19 }, 1: { cellWidth: 104 }, 2: { cellWidth: 33 }, 3: { cellWidth: 28 } },
    didDrawCell: ctx => {
      if (ctx.section !== 'body' || ctx.column.index !== 1) return
      const href = safeLink(selected[ctx.row.index]?.url || '')
      if (href) pdf.link(ctx.cell.x, ctx.cell.y, ctx.cell.width, ctx.cell.height, { url: href })
    },
  })
  const note = (title: string, entries: [string, string][]) => {
    const body = entries.filter(([, content]) => content.trim())
    if (body.length) autoTable(pdf, { ...common, startY: y() + 5, head: [[{ content: title, colSpan: 2 }]],
      body, columnStyles: { 0: { cellWidth: 38, fontStyle: 'bold' } } })
  }
  note('Estrategia y alcance', [['Denominación', meta.title], ['Alcance', data.report.scope], ['Campos de búsqueda', data.report.classification], ['Bases consultadas', data.report.databases], ['Combinaciones de búsqueda', data.report.queries]])
  note('Comentarios técnicos', selected.map(d => [d.label, d.comment]))
  note('Observaciones', [['Observaciones', data.report.closing]])
  const pages = pdf.getNumberOfPages()
  for (let p = 1; p <= pages; p++) stroke(p, pages)
  return pdf.output('blob')
}
export async function exportCase(data: Case, kind: ExportKind) {
  const issue = exportProblem(data, kind)
  if (issue) throw new Error(issue)
  const blob = kind === 'oficio' ? await makeOficio(data) : kind === 'informe' ? await makeInforme(data) : await makeWorkbook(data, kind)
  saveBlob(blob, exportFilename(data, kind))
}
