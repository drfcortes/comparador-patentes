import { compareClaims, type RunMessage, type RunRequest } from './comparison'

const MODEL = 'Xenova/paraphrase-multilingual-MiniLM-L12-v2'
async function createExtractor() {
  const { pipeline, env } = await import('@huggingface/transformers')
  env.allowRemoteModels = true
  return pipeline('feature-extraction', MODEL, { dtype: 'q8', device: 'wasm' })
}
let extractor: ReturnType<typeof createExtractor> | undefined
let active: { id: number; controller: AbortController } | undefined
let pending: Extract<RunRequest, { type: 'run' }> | undefined

const post = (message: RunMessage) => self.postMessage(message)
async function start(message: Extract<RunRequest, { type: 'run' }>) {
  const { id, application, docs } = message
  const controller = new AbortController()
  active = { id, controller }
  const signal = controller.signal
  try {
    post({ type: 'progress', id, text: extractor ? 'Iniciando la comparación…' : 'Cargando MiniLM en este navegador…' })
    if (!extractor) extractor = createExtractor().catch((error: unknown) => { extractor = undefined; throw error })
    const model = await extractor
    if (signal.aborted) return
    const result = await compareClaims(application, docs, async text => {
      const tensor = await model(text, { pooling: 'mean', normalize: true })
      try { return new Float32Array(tensor.data as Float32Array) } finally { tensor.dispose() }
    }, signal, (text, done, total) => post({ type: 'progress', id, text, done, total }))
    if (!signal.aborted) post({ type: 'complete', id, result })
  } catch {
    if (!signal.aborted) post({ type: 'error', id, text: 'No se pudo ejecutar MiniLM. Comprueba tu conexión para la primera carga e inténtalo de nuevo. Tus textos no se borraron.' })
  } finally {
    active = undefined
    const next = pending
    pending = undefined
    if (next) void start(next)
  }
}

self.addEventListener('message', (event: MessageEvent<RunRequest>) => {
  const message = event.data
  if (message.type === 'cancel') {
    if (pending?.id === message.id) pending = undefined
    if (active?.id === message.id) active.controller.abort()
  } else if (active) {
    active.controller.abort()
    pending = message
  } else void start(message)
})
