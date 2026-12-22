import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { claimPassages, compareClaims, explicitMaterials, explicitQuantities } from '../src/components/semantic/comparison'
import { publicationLink, requestOpsClaims } from '../src/components/semantic/opsLookup'

afterEach(() => vi.unstubAllGlobals())

describe('semantic comparison', () => {
  it('keeps the numbered claim for every chunk and declares limits', () => {
    const input = 'Reivindicación 2. ' + 'alfa '.repeat(500) + '\n3. segundo'
    const { passages, limited } = claimPassages(input, 2)
    expect(passages.map(p => p.reference)).toEqual(['Reivindicación 2', 'Reivindicación 2'])
    expect(limited).toBe(true)
    expect(claimPassages(input, 90).passages.at(-1)?.reference).toBe('Reivindicación 3')
  })
  it('preserves source order labels, valid similarity, and distinguishable explicit units', async () => {
    const result = await compareClaims('1. Barra de 5 mm', [
      { id: 'a', number: '', claims: '' },
      { id: 'b', number: 'EP1000000A1', claims: '1. Válvula\n2. Barra de 5 mm\n3. Barra de 8 mm' },
    ], async text => Float32Array.from(text.includes('Barra') ? [1, 0] : [0, 1]), new AbortController().signal, () => {})
    const doc = result.comparisons[0]
    expect(doc.index).toBe(1)
    expect(doc.score).toBe(1)
    expect(doc.evidence[0]).toEqual(expect.objectContaining({ literal: true, onlyFeature: [], onlyMatch: [] }))
    expect(doc.evidence[0].match.reference).toBe('Reivindicación 2')
    expect(explicitMaterials('Placa de acero inoxidable y titanio', 'Stainless steel plate and nylon')).toEqual({ onlyFeatureMaterial: ['titanio'], onlyMatchMaterial: [] })
    expect(explicitQuantities('entre 1,3–4 mm y 6 kg', '1.3-4 mm a 8 kg')).toEqual({ onlyFeature: ['6 kg'], onlyMatch: ['8 kg'] })
  })
  it('does not deliver stale results when stopped immediately after the final vector', async () => {
    const controller = new AbortController()
    const compare = compareClaims('1. Abrazadera', [{ id: 'a', number: '', claims: '1. Soporte' }],
      async () => Float32Array.from([1]), controller.signal,
      (_label, done, total) => { if (done && done === total) controller.abort() })
    await expect(compare).rejects.toMatchObject({ name: 'AbortError' })
  })
})

describe('EPO OPS lookup response', () => {
  let now=Date.now()+180_000
  beforeEach(()=>{now+=180_000;vi.useFakeTimers();vi.setSystemTime(now)})
  afterEach(()=>vi.useRealTimers())
  const signal = new AbortController().signal
  it('only transmits the public reference and accepts the exact kind code', async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({results: [
      { publication_number: 'EP1000000B1', claims: 'Other edition' },
      { publication_number: 'EP1000000A1', claims: '1. Exact edition' },
    ]}))
    vi.stubGlobal('fetch', fetchMock)
    await expect(requestOpsClaims('EP-1000000-A1', 'test-only', signal)).resolves.toMatchObject({
      kind: 'found', entry: { publication_number: 'EP1000000A1', claims: '1. Exact edition' },
    })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ numbers: ['EP-1000000-A1'] })
  })
  it('does not populate D1 from another edition or from an error response', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({results:[{publication_number:'EP1000000B1',claims:'Text'}]}))
      .mockResolvedValueOnce(Response.json({error:'Clave incorrecta.'},{status:401}))
    vi.stubGlobal('fetch', fetchMock)
    await expect(requestOpsClaims('EP1000000A1','test-only',signal)).resolves.toMatchObject({kind:'empty'})
    vi.setSystemTime(now+180_000)
    await expect(requestOpsClaims('EP1000000A1','test-only',signal)).rejects.toThrow('Clave incorrecta.')
    expect(publicationLink('EP1000000A1')).toContain('CC=EP&NR=1000000A1')
    expect(publicationLink('javascript:alert(1)')).toBeUndefined()
  })
})

it('retains claims for formatting changes, parks claims after changing the publication, and restores their provenance', async()=>{
  const { changeClaimPublication } = await import('../src/components/semantic/comparison')
  const first = { id:'d1', number:'EP1000000A1', claims:'1. A conveyor.', title:'Conveyor', source:'EPO OPS' }
  const formatted=changeClaimPublication(first,'ep 1.000.000-a1')
  expect(formatted).toMatchObject({claims:first.claims,source:first.source})
  const second=changeClaimPublication(formatted,'EP2000000A1')
  expect(second.claims).toBe('')
  expect(second.title).toBeUndefined()
  expect(second.source).toBeUndefined()
  expect(second.parked?.claims).toBe(first.claims)
  const incomplete=changeClaimPublication(second,'')
  expect(incomplete.claims).toBe('')
  expect(changeClaimPublication(incomplete,'EP1000000A1')).toMatchObject(first)
})
