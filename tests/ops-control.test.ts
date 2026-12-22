import { afterEach, describe, expect, it, vi } from 'vitest'
import { intervalFromReading, postOps, quotaFromResponse } from '../src/components/semantic/opsLookup'

afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers()})
describe('Regulación de tráfico según EPO OPS',()=>{
  it('nunca supera diez búsquedas por minuto y se ajusta al límite informado',()=>{
    const base={exhausted:false,checkedAt:0}
    expect(intervalFromReading({...base,searchLight:'green',searchLimit:30},'search')).toBeGreaterThanOrEqual(6000)
    expect(intervalFromReading({...base,searchLight:'green',searchLimit:5},'search')).toBeGreaterThanOrEqual(12000)
    expect(intervalFromReading({...base,searchLight:'red',searchLimit:30},'search')).toBeGreaterThanOrEqual(30000)
    expect(intervalFromReading({...base,searchLight:'black',searchLimit:0},'search')).toBeGreaterThanOrEqual(60000)
  })
  it('recupera indicadores reales de la API',()=>{
    const h=new Headers({'X-OPS-Quota-Checked-At':'100','X-OPS-search-Light':'yellow','X-OPS-search-Limit':'5','X-OPS-Upstream-Status':'403','X-OPS-Retry-At':'60100'})
    expect(quotaFromResponse(h)).toMatchObject({searchLight:'yellow',searchLimit:5,upstreamStatus:403,retryAt:60100})
  })
  it('no repite una denegación genérica; el documento queda sin analizar',async()=>{
    vi.useFakeTimers();vi.setSystemTime(Date.now()+600_000)
    const fetch=vi.fn().mockResolvedValue(Response.json({code:'denied',error:'Denegado'},{status:503,headers:{'X-OPS-Quota-Checked-At':String(Date.now()),'X-OPS-Upstream-Status':'403'}}))
    vi.stubGlobal('fetch',fetch)
    expect((await postOps({},'test',new AbortController().signal,'search')).status).toBe(503)
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('espera el plazo oficial y sólo reintenta una limitación temporal confirmada',async()=>{
    vi.useFakeTimers();vi.setSystemTime(Date.now()+1_200_000)
    const at=Date.now()
    const fetch=vi.fn().mockResolvedValueOnce(Response.json({code:'throttled',error:'Pausa'},{status:503,headers:{'X-OPS-Quota-Checked-At':String(at),'X-OPS-Upstream-Status':'429','X-OPS-Retry-At':String(at+60000),'X-OPS-Retry-Source':'provider'}})).mockResolvedValueOnce(Response.json({total:1}))
    vi.stubGlobal('fetch',fetch)
    const pending=postOps({},'test',new AbortController().signal,'search')
    await vi.advanceTimersByTimeAsync(59_000);expect(fetch).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(2000);expect((await pending).status).toBe(200)
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})

it('no reintenta automáticamente una espera calculada por la app',async()=>{
  vi.useFakeTimers();vi.setSystemTime(Date.now()+2400000)
  const at=Date.now();const f=vi.fn().mockResolvedValueOnce(Response.json({code:'throttled'},{status:503,headers:{'X-OPS-Quota-Checked-At':String(at),'X-OPS-Upstream-Status':'429','X-OPS-Retry-At':String(at+60000),'X-OPS-Retry-Source':'estimate'}}))
  vi.stubGlobal('fetch',f);expect((await postOps({},'test',new AbortController().signal,'search')).status).toBe(503);expect(f).toHaveBeenCalledTimes(1)
})
