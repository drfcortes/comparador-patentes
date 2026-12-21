import { useState } from 'react'
import { Archive, FolderOpen, Plus, Trash2 } from 'lucide-react'
import { addWorkspaceCase, caseLabel, clearWorkspaceCase, importWorkspaceBackup, readWorkspaceCase, prepareSecondRequirement, recordWorkspaceEvent, stages, type Stage, type WorkspaceCase } from '../../lib/expediente/workspace'

const milestones = [
  ['Primer requisito enviado', 'En espera de respuesta'],
  ['Respuesta del solicitante recibida', 'Respuesta recibida'],
  ['Segundo requisito enviado', 'En espera de respuesta'],
] as const
const small = 'pc-muted text-xs'
const dateFmt = new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short' })
function eventDate(value: string) {
  const d = new Date(value)
  return Number.isFinite(d.getTime()) ? dateFmt.format(d) : ''
}
export function WorkspaceBar({ record, cases, onSelect, refresh }: {
  record: WorkspaceCase; cases: WorkspaceCase[]; onSelect: (id: string, openOffice?: boolean) => void; refresh: () => void
}) {
  const [msg, setMsg] = useState('')
  const [failed, setFailed] = useState(false)
  const [event, setEvent] = useState('')
  const [note, setNote] = useState('')
  function apply(fn: () => void, success: string) {
    try { fn(); setFailed(false); setMsg(success); refresh() }
    catch { setFailed(true); setMsg('No se pudo guardar el cambio. Revisa el espacio disponible del navegador y conserva un respaldo antes de continuar.') }
  }
  async function load(file?: File) {
    if (!file) return
    try {
      if (file.size > 12_000_000) throw new Error('El respaldo supera 12 MB.')
      const value: unknown = JSON.parse(await file.text())
      const loaded = importWorkspaceBackup(localStorage, value)
      if (!loaded) throw new Error('El archivo no es un respaldo compatible.')
      onSelect(loaded.id); setFailed(false); setMsg('Respaldo abierto como solicitud aparte.')
    } catch (e) { setFailed(true); setMsg(e instanceof SyntaxError ? 'El archivo no contiene un JSON válido.' : e instanceof Error ? e.message : 'No se pudo abrir el respaldo.') }
  }
  return <section className="pc-panel my-3 space-y-2" aria-label="Solicitudes guardadas">
    <div className="flex flex-wrap items-end gap-2">
      <label className="min-w-44 flex-1 text-xs font-semibold">
        Solicitud activa
        <select className="pc-input mt-1 block w-full" value={record.id} onChange={e => apply(() => { onSelect(e.currentTarget.value); setEvent(''); setNote('') }, 'Solicitud abierta.')}>
          {cases.map(c => <option key={c.id} value={c.id}>{caseLabel(c)} · {c.stage}</option>)}
        </select>
      </label>
      <button className="pc-button" type="button" onClick={() => apply(() => {
        onSelect(addWorkspaceCase(localStorage).id); setEvent(''); setNote('')
      }, 'Solicitud nueva. La anterior se conservó.')}><Plus size={16} aria-hidden="true" /> Nueva solicitud</button>
      <button className="pc-button" type="button" onClick={() => {
        if (!window.confirm('¿Limpiar «' + caseLabel(record) + '»? Se perderán su borrador, búsquedas, comparaciones e historial. No se puede deshacer. Las otras solicitudes no se tocarán.')) return
        apply(() => { clearWorkspaceCase(localStorage,record.id); onSelect(record.id); setEvent(''); setNote('') }, 'Solicitud activa limpiada.')
      }}><Trash2 className="text-rose-800" size={16} aria-hidden="true" /> Limpiar solicitud</button>
    </div>
    <p className={small}>Guardado automático en este navegador. No se sincroniza entre dispositivos.</p>
    <details className="rounded-lg border border-slate-200 p-2">
      <summary className="cursor-pointer text-sm font-semibold">Seguimiento e historial <span className="ml-1 text-xs font-normal">· {record.stage}</span></summary>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label className="text-xs font-semibold">Estado de la solicitud
          <select className="pc-input mt-1 block" value={record.stage} onChange={e => {
            const stage = e.currentTarget.value as Stage
            apply(() => { recordWorkspaceEvent(localStorage,record.id,stage,'Cambio de estado') }, 'Estado actualizado.')
          }}>{stages.map(value => <option key={value}>{value}</option>)}</select>
        </label>
        <button type="button" className="pc-button" onClick={() => apply(() => {
          prepareSecondRequirement(localStorage,record.id); onSelect(record.id,true)
        }, 'Segundo requisito abierto. La versión anterior quedó en el historial.')}>Preparar segundo requisito</button>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(12rem,1fr)_minmax(9rem,1fr)_auto] sm:items-end">
        <label className="text-xs font-semibold">Movimiento
          <select className="pc-input mt-1 block w-full" value={event} onChange={e => setEvent(e.currentTarget.value)}>
            <option value="">Elegir movimiento</option>{milestones.map(([value]) => <option key={value}>{value}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold">Fecha, folio o nota (opcional)
          <input className="pc-input mt-1 block w-full" maxLength={600} value={note} onChange={e => setNote(e.currentTarget.value)} />
        </label>
        <button type="button" className="pc-button" disabled={!event} onClick={() => apply(() => {
          const choice = milestones.find(([value]) => value === event)
          if (!choice) return
          recordWorkspaceEvent(localStorage, record.id, choice[1], choice[0], note); setEvent(''); setNote('')
        }, 'Movimiento registrado con una copia de los datos.')}>Registrar movimiento</button>
      </div>
      {record.history.length ? <ol className="mt-3 max-h-72 divide-y divide-slate-100 overflow-auto">{[...record.history].reverse().map(entry =>
        <li className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm" key={entry.id}>
          <div className="min-w-0"><strong>{entry.kind}</strong><p className={small}>{eventDate(entry.at)} · {entry.stage}</p>{entry.note && <p className="break-words text-xs">{entry.note}</p>}</div>
          <button className="pc-button" type="button" onClick={() => apply(() => {
            onSelect(addWorkspaceCase(localStorage,entry.drafts,[],entry.stage).id)
          }, 'Versión abierta como copia. La solicitud original no cambió.')}>Abrir copia</button>
        </li>)}</ol> : <p className={small + ' mt-3'}>Los movimientos y cambios de estado guardan una versión para consulta.</p>}
    </details>
    <details>
      <summary className="cursor-pointer text-xs font-semibold">Respaldo local</summary>
      <div className="mt-2 flex flex-wrap gap-2">
        <button className="pc-button" type="button" onClick={() => {
          void import('../../lib/expediente/exports').then(({ saveBlob }) => apply(() => {
            saveBlob(new Blob([JSON.stringify({ type: 'comparador-solicitud', record: readWorkspaceCase(localStorage,record.id) })], { type: 'application/json' }), 'Solicitud_' + caseLabel(record).replace(/[^\w-]+/g,'_').slice(0,65) + '.json')
          }, 'Respaldo descargado.')).catch(() => { setFailed(true); setMsg('No se pudo cargar la función de respaldo.') })
        }}><Archive size={15} aria-hidden="true" /> Respaldar solicitud e historial</button>
        <label className="pc-button cursor-pointer"><FolderOpen size={15} aria-hidden="true" /> Abrir respaldo
          <input type="file" className="sr-only" accept=".json,application/json" onChange={e => {
            const file = e.currentTarget.files?.[0]; e.currentTarget.value = ''; void load(file)
          }} />
        </label>
      </div>
    </details>
    {msg && <p className={failed ? 'text-xs text-rose-800' : small} role={failed ? 'alert' : 'status'}>{msg}</p>}
  </section>
}
