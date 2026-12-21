import { ChevronDown, Download, Plus, Trash2 } from 'lucide-react'
import { blankConcept, exportStrategy, strategyFields, type SearchConcept, type SearchField } from '../utils/strategy'

type Props = {
  concepts: SearchConcept[]
  onChange: (concepts: SearchConcept[]) => void
  onError: (message: string) => void
}

const fieldNames: Record<SearchField, string> = {
  ti: 'Título', ab: 'Resumen', claims: 'Reivindicaciones', desc: 'Descripción',
  ctxt: 'Título, resumen o reivindicaciones', ftxt: 'Texto completo', nftxt: 'Texto completo (nftxt)',
  cl: 'Clasificación', ipc: 'IPC', cpc: 'CPC',
}
export function StrategyEditor({ concepts, onChange, onError }: Props) {
  function update(id: string, patch: Partial<SearchConcept>) {
    onChange(concepts.map(row => row.id === id ? { ...row, ...patch } : row))
  }
  const enabled = concepts.filter(row => row.enabled).length

  return (
    <section className="pc-panel pc-strategy" aria-labelledby="strategy-title">
      <header className="pc-panel-heading">
        <div>
          <p className="pc-kicker">01 · Preparar</p>
          <h3 id="strategy-title">Conceptos y palabras clave</h3>
          <p className="pc-muted">Alternativas con <strong>OR</strong>. Conceptos seleccionados con <strong>AND</strong>.</p>
        </div>
        <span className="pc-pill">{enabled} de {concepts.length} incluidos</span>
      </header>
      <div className="pc-editor-actions">
        <button type="button" className="pc-button pc-primary" onClick={() => onChange([...concepts, blankConcept()])}><Plus size={17} aria-hidden="true" /> Agregar concepto</button>
        <button type="button" className="pc-button" disabled={!concepts.length} onClick={async () => {
          try { await exportStrategy(concepts); onError('') }
          catch (issue) { onError(issue instanceof Error ? issue.message : 'No se pudo descargar el Excel.') }
        }}><Download size={16} aria-hidden="true" /> Exportar Excel</button>
        {concepts.length > 0 && <div className="pc-bulk" aria-label="Selección de conceptos">
          <button className="pc-link" type="button" disabled={enabled === concepts.length} onClick={() => onChange(concepts.map(r => ({ ...r, enabled: true })))}>Marcar todas</button>
          <button className="pc-link" type="button" disabled={enabled === 0} onClick={() => onChange(concepts.map(r => ({ ...r, enabled: false })))}>Desmarcar todas</button>
        </div>}
      </div>
      {!concepts.length && <p className="pc-empty">Agrega un concepto o importa un archivo para comenzar.</p>}
      {concepts.map((row, index) => (
        <fieldset key={row.id} className="pc-concept">
          <legend className="pc-legend">Concepto {index + 1}</legend>
          <div className="pc-concept-heading">
            <label className="pc-check">
              <input type="checkbox" checked={row.enabled} aria-label={`Incluir fila ${index + 1}`} onChange={e => update(row.id, { enabled: e.target.checked })} />
              {row.enabled ? 'Incluido' : 'Excluido'}
            </label>
            <button type="button" className="pc-icon pc-danger" aria-label={`Eliminar fila ${index + 1}`} title="Eliminar concepto"
              onClick={() => { if (window.confirm(`¿Eliminar el concepto ${row.concept || index + 1}?`)) onChange(concepts.filter(c => c.id !== row.id)) }}>
              <Trash2 size={17} aria-hidden="true" />
            </button>
          </div>
          <div className="pc-field-grid">
            <label>Nombre del concepto
              <input className="pc-input" aria-label={`Concepto fila ${index + 1}`} placeholder="Ej. Retención magnética" value={row.concept} onChange={e => update(row.id, { concept: e.target.value })} />
            </label>
            <label>Campo de búsqueda
              <select className="pc-input" value={row.field} aria-label={`Campo fila ${index + 1}`} onChange={e => update(row.id, { field: e.target.value as SearchField })}>
                {!strategyFields.includes(row.field) && <option value={row.field}>Campo no reconocido · {row.field}</option>}
                {strategyFields.map(field => <option key={field} value={field}>{fieldNames[field]} · {field}</option>)}
              </select>
            </label>
          </div>
          <p className="pc-field-label">Palabras clave · OR</p>
          <div className="pc-term-list">
            {row.terms.map((term, i) => (
              <div key={i} className="pc-term">
                <input className="pc-input" aria-label={`Palabra clave ${i + 1} de fila ${index + 1}`} placeholder={`Palabra clave ${i + 1}`} value={term}
                  onChange={e => update(row.id, { terms: row.terms.map((t, j) => i === j ? e.target.value : t) })} />
                <button type="button" aria-label={`Quitar palabra clave ${i + 1} de fila ${index + 1}`} title="Quitar palabra clave" disabled={row.terms.length <= 1}
                  onClick={() => update(row.id, { terms: row.terms.filter((_, j) => j !== i) })} className="pc-icon pc-danger">
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </div>
            ))}
            <button type="button" className="pc-link pc-term-add" onClick={() => update(row.id, { terms: [...row.terms, ''] })}><Plus size={15} aria-hidden="true" /> Otra palabra clave</button>
          </div>
          <details className="pc-advanced">
            <summary><span><ChevronDown size={16} aria-hidden="true" /> Opciones avanzadas</span>
              <span className="pc-muted">{[row.required && 'Obligatorio', row.core && 'Núcleo', Number.isFinite(row.weight) && row.weight !== 1 && `Peso ${row.weight}`].filter(Boolean).join(' · ')}</span>
            </summary>
            <div className="pc-advanced-controls">
              <label className="pc-check"><input type="checkbox" checked={row.required} aria-label={`Obligatorio fila ${index + 1}`} onChange={e => update(row.id, { required: e.target.checked })} /> Obligatorio</label>
              <label className="pc-check"><input type="checkbox" checked={row.core} aria-label={`Núcleo fila ${index + 1}`} onChange={e => update(row.id, { core: e.target.checked })} /> Núcleo</label>
              <label className="pc-weight">Peso<input className="pc-input" aria-label={`Peso fila ${index + 1}`} type="number" min="0.01" max="9999" step="any"
                value={Number.isFinite(row.weight) ? row.weight : ''} onChange={e => update(row.id, { weight: e.target.value === '' ? NaN : Number(e.target.value) })} /></label>
            </div>
          </details>
        </fieldset>
      ))}
    </section>
  )
}
