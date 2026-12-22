import { afterEach, expect, it, vi } from 'vitest'
import { buildOpsSearch, onRequestPost, parseOpsClaims, parseOpsSearch, opsControlHeaders } from '../functions/api/patents'

const xml = `<ops:world-patent-data xmlns:ops="http://ops.epo.org" xmlns:ftxt="http://www.epo.org/fulltext">
<ftxt:fulltext-document><bibliographic-data><publication-reference>
<document-id document-id-type="docdb"><country>EP</country><doc-number>1000000</doc-number><kind>A1</kind></document-id>
<document-id document-id-type="epodoc"><doc-number>EP1000000</doc-number></document-id>
</publication-reference></bibliographic-data><claims lang="en"><claim num="0001"><claim-text>A device &amp; a tool<claim-text> comprising a handle.</claim-text></claim-text></claim>
<claim num="2"><claim-text>2. The device of claim 1.</claim-text></claim></claims></ftxt:fulltext-document>
</ops:world-patent-data>`

afterEach(()=>vi.unstubAllGlobals())
it('reads only the requested publication and keeps claim labels and XML text',()=>{
  expect(parseOpsClaims(xml,'EP1000000A1')).toBe('1. A device & a tool comprising a handle.\n2. The device of claim 1.')
  expect(parseOpsClaims(xml,'EP1000000B1')).toBe('')
  expect(()=>parseOpsClaims('<!DOCTYPE a [<!ENTITY x SYSTEM "https://example.com">]><a>&x;</a>','EP1000000A1')).toThrow()
})

const env={EPO_OPS_KEY:'demo',EPO_OPS_SECRET:'demo-secret',PATENTS_API_KEY:'app-only'}
const req=(key:string,numbers=['EP-1000000-A1'])=>new Request('https://example.com/api/patents',{
  method:'POST',headers:{'X-Patents-Key':key},body:JSON.stringify({numbers}),
})
it('requires app access and rejects ambiguous requests before using quota',async()=>{
  const fetch=vi.fn()
  vi.stubGlobal('fetch',fetch)
  expect((await onRequestPost({request:req('wrong'),env})).status).toBe(401)
  expect((await onRequestPost({request:req('app-only',['EP1000000']),env})).status).toBe(400)
  expect(fetch).not.toHaveBeenCalled()
})
it('fetches exact DOCDB reference and gracefully handles unavailable claims',async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(Response.json({access_token:'fake',expires_in:600}))
    .mockResolvedValueOnce(new Response(xml)).mockResolvedValueOnce(new Response('<fault>SERVER.EntityNotFound</fault>',{status:404}))
  vi.stubGlobal('fetch',fetch)
  const r=await onRequestPost({request:req('app-only'),env})
  expect(await r.json()).toMatchObject({results:[{publication_number:'EP1000000A1',claims:expect.stringContaining('1. A device')}]})
  expect(fetch.mock.calls[0][0]).toContain('/3.2/auth/accesstoken')
  expect(fetch.mock.calls[1][0]).toContain('/publication/docdb/EP.1000000.A1/claims')
  const miss=await onRequestPost({request:req('app-only',['CN113197644A']),env})
  expect(await miss.json()).toEqual({results:[],manualFallback:true})
})

it('separates numbered claim-text siblings inside the single container used by OPS',()=>{
  const fixture = '<ftxt:fulltext-document xmlns:ftxt="http://www.epo.org/fulltext"><bibliographic-data><publication-reference data-format="docdb"><document-id><country>EP</country><doc-number>1000000</doc-number><kind>A1</kind></document-id></publication-reference></bibliographic-data><claims lang="EN"><claim><claim-text>1. A conveyor.</claim-text><claim-text>2. The conveyor of claim 1.</claim-text><claim-text>Optional detail.</claim-text><claim-text>11. A method.</claim-text></claim></claims></ftxt:fulltext-document>'
  expect(parseOpsClaims(fixture,'EP1000000A1')).toBe('1. A conveyor.\n2. The conveyor of claim 1. Optional detail.\n11. A method.')
})

it('uses a Cloudflare-compatible redirect mode and never follows redirects with credentials',async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(new Response(null,{status:302,headers:{Location:'https://example.net'}}))
  vi.stubGlobal('fetch',fetch)
  const r=await onRequestPost({request:req('app-only'),env:{...env,EPO_OPS_KEY:'another-test-key'}})
  expect(r.status).toBe(502)
  expect(fetch.mock.calls).toHaveLength(1)
  expect(fetch.mock.calls[0][1].redirect).toBe('manual')
  expect((await r.json()).error).toMatch(/redirección/)
})

const opsPage = `<ops:world-patent-data xmlns:ops="http://ops.epo.org" xmlns="http://www.epo.org/exchange">
<ops:biblio-search total-result-count="21"><ops:range begin="1" end="12"/><ops:search-result>
<ops:publication-reference><document-id document-id-type="docdb"><country>EP</country><doc-number>1000000</doc-number><kind>A1</kind><date>20000510</date></document-id></ops:publication-reference>
<ops:publication-reference><document-id document-id-type="docdb"><country>EP</country><doc-number>1000000</doc-number><kind>A1</kind><date>20000510</date></document-id></ops:publication-reference>
<ops:publication-reference><document-id document-id-type="epodoc"><doc-number>WO0123456</doc-number></document-id><document-id document-id-type="docdb"><country>WO</country><doc-number>0123456</doc-number><kind>A2</kind></document-id></ops:publication-reference>
</ops:search-result></ops:biblio-search></ops:world-patent-data>`
const groups=[{field:'ta',terms:['distal tibia','fixation plate']},{field:'cpc',terms:['A61B17/80']}]
const searchReq=(body:object,key='app-only')=>new Request('https://example.com/api/patents',{
  method:'POST',headers:{'X-Patents-Key':key},body:JSON.stringify({mode:'search',groups,start:1,...body}),
})
it('uses OR within the concept and AND with classes and before date',()=>{
  expect(buildOpsSearch(groups,'2025-01-01')).toBe('(ta all "distal tibia" OR ta all "fixation plate") AND (cpc="A61B17/80") AND pd < "20250101"')
  expect(()=>buildOpsSearch(groups,'2026-02-31')).toThrow()
  expect(()=>buildOpsSearch([{field:'claims',terms:['x']}],null)).toThrow()
  expect(()=>buildOpsSearch([{field:'ti',terms:['x" OR pn="EP1234']}],null)).toThrow()
})
it('keeps exact DOCDB kind codes, deduplicates, reads the range and does not assume dates',()=>{
  expect(parseOpsSearch(opsPage)).toMatchObject({total:21,rangeEnd:12,candidates:[
    {publication_number:'EP1000000A1',date:'2000-05-10'},{publication_number:'WO0123456A2',date:''},
  ]})
  expect(()=>parseOpsSearch('<unrelated/>')).toThrow()
})
it('runs only the table query, not private claim text; the UI can request the next page',async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(Response.json({access_token:'demo',expires_in:300}))
    .mockResolvedValueOnce(new Response(opsPage)).mockResolvedValueOnce(new Response(null,{status:429}))
  vi.stubGlobal('fetch',fetch)
  const staged={...env,EPO_OPS_KEY:'search-test'}
  expect((await onRequestPost({request:searchReq({},'wrong'),env:staged})).status).toBe(401)
  expect((await onRequestPost({request:searchReq({start:2001}),env:staged})).status).toBe(400)
  expect(fetch).toHaveBeenCalledTimes(0)
  const response=await onRequestPost({request:searchReq({application:'PRIVATE_KNOWN_ONLY_TO_BROWSER'}),env:staged})
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({start:1,next:7,total:21})
  expect(fetch.mock.calls[1][0]).not.toContain('PRIVATE_KNOWN_ONLY_TO_BROWSER')
  expect(fetch.mock.calls[1][1].headers['X-OPS-Range']).toBe('1-6')
  expect((await onRequestPost({request:searchReq({start:7}),env:staged})).status).toBe(503)
  expect(fetch.mock.calls[2][1].headers['X-OPS-Range']).toBe('7-12')
})

it('forwards account quota for an OPS page and denial, but not from an unauthorized request', async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(Response.json({access_token:'example',expires_in:300}))
    .mockResolvedValueOnce(new Response(opsPage,{headers:{'X-RegisteredQuotaPerWeek-Used':'12345678'}}))
    .mockResolvedValueOnce(new Response(null,{status:403,headers:{'X-Rejection-Reason':'RegisteredQuotaPerWeek'}}))
  vi.stubGlobal('fetch',fetch)
  const scoped={...env,EPO_OPS_KEY:'quota-test'}
  const denied=await onRequestPost({request:searchReq({},'wrong'),env:scoped})
  expect(denied.headers.has('X-OPS-Quota-Checked-At')).toBe(false)
  const page=await onRequestPost({request:searchReq({}),env:scoped})
  expect(page.headers.get('X-OPS-Weekly-Used-Bytes')).toBe('12345678')
  expect(page.headers.get('X-OPS-Quota-Checked-At')).toMatch(/^\d+$/)
  const limit=await onRequestPost({request:req('app-only'),env:scoped})
  expect(limit.headers.get('X-OPS-Weekly-Exhausted')).toBe('1')
  expect(limit.headers.get('X-OPS-Weekly-Used-Bytes')).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(3)
})

it('does not parse unknown or impossible publication dates as known dates',()=>{
  const page=opsPage.replaceAll('20000510','00000000')
  expect(parseOpsSearch(page).candidates[0].date).toBe('')
  expect(parseOpsSearch(opsPage.replaceAll('20000510','20260231')).candidates[0].date).toBe('')
  expect(parseOpsSearch(opsPage).candidates[0].date).toBe('2000-05-10')
})

it('keeps unknown publication dates flagged as such and excludes known dates outside the cutoff',async()=>{
  const f=vi.fn().mockResolvedValueOnce(Response.json({access_token:'fixture',expires_in:300})).mockResolvedValueOnce(new Response(opsPage))
  vi.stubGlobal('fetch',f)
  const r=await onRequestPost({request:searchReq({before:'2000-05-10'}),env:{...env,EPO_OPS_KEY:'cutoff-test'}})
  expect((await r.json()).candidates).toEqual([{publication_number:'WO0123456A2',date:''}])
})

it('associates titles only to matching publication and prefers Spanish/English when available',()=>{
  const enriched=opsPage.replace('</ops:search-result>',`<exchange-document country="EP" doc-number="1000000" kind="A1">
  <bibliographic-data><invention-title lang="de">Deutsch</invention-title><invention-title lang="en">Heating system</invention-title><invention-title lang="es">Sistema térmico</invention-title></bibliographic-data></exchange-document>
  <exchange-document country="EP" doc-number="1000000" kind="B1"><bibliographic-data><invention-title lang="es">Otro documento</invention-title></bibliographic-data></exchange-document></ops:search-result>`)
  expect(parseOpsSearch(enriched).candidates).toEqual([{publication_number:'EP1000000A1',date:'2000-05-10',title:'Sistema térmico'},{publication_number:'WO0123456A2',date:''}])
})

it('expone el estado real de OPS, el semáforo y una pausa indicada, sin enviar cabeceras privadas',()=>{
  const at=Date.UTC(2026,11,21,12)
  const headers=new Headers({'X-Throttling-Control':'overloaded (retrieval=yellow:50, search=black:0, inpadoc=green:8)','Retry-After':'60000','Authorization':'private'})
  expect(opsControlHeaders(headers,403,'search',at)).toEqual({
    'X-OPS-Upstream-Status':'403','X-OPS-Stage':'search','X-OPS-Service-State':'overloaded','X-OPS-search-Light':'black','X-OPS-search-Limit':'0',
    'X-OPS-retrieval-Light':'yellow','X-OPS-retrieval-Limit':'50','X-OPS-Retry-At':String(at+60_000),'X-OPS-Retry-Source':'provider',
  })
})
it('distingue acceso denegado, saturación de una consulta y cuota semanal en el servidor',async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(Response.json({access_token:'fixture',expires_in:300}))
    .mockResolvedValueOnce(new Response('<error>CLIENT.RobotDetected</error>',{status:403}))
    .mockResolvedValueOnce(new Response('<error>SERVER.LimitedServerResources</error>',{status:503}))
    .mockResolvedValueOnce(new Response('<error>private text</error>',{status:403,headers:{'X-Rejection-Reason':'RegisteredQuotaPerWeek'}}))
  vi.stubGlobal('fetch',fetch)
  const scoped={...env,EPO_OPS_KEY:'error-classification-test'}
  const denial=await onRequestPost({request:searchReq({}),env:scoped})
  expect(denial.headers.get('X-OPS-Upstream-Status')).toBe('403')
  expect(denial.headers.get('X-OPS-Fault-Code')).toBe('CLIENT.RobotDetected')
  expect(denial.headers.get('X-OPS-Stage')).toBe('search')
  expect(await denial.json()).toMatchObject({code:'denied'})
  const resource=await onRequestPost({request:searchReq({}),env:scoped})
  expect(resource.headers.get('X-OPS-Upstream-Status')).toBe('503')
  expect(await resource.json()).toMatchObject({code:'resources'})
  const quota=await onRequestPost({request:searchReq({}),env:scoped})
  const error=await quota.json()
  expect(error.code).toBe('quota')
  expect(JSON.stringify(error)).not.toContain('private text')
})


it('distingue el 404 documentado sin datos de un recurso inexistente o una respuesta HTML',async()=>{
  const f=vi.fn().mockResolvedValueOnce(Response.json({access_token:'fixture',expires_in:300}))
    .mockResolvedValueOnce(new Response('<fault>CLIENT.NotFound</fault>',{status:404}))
    .mockResolvedValueOnce(new Response('<html>404 Not Found</html>',{status:404}))
    .mockResolvedValueOnce(new Response('<fault>SERVER.EntityNotFound: No results found</fault>',{status:404}))
    .mockResolvedValueOnce(new Response('<fault>CLIENT.InvalidReference</fault>',{status:404}))
    .mockResolvedValueOnce(new Response('<fault>SERVER.EntityNotFound</fault>',{status:404}))
  vi.stubGlobal('fetch',f)
  const scoped={...env,EPO_OPS_KEY:'notfound-test'}
  const first=await onRequestPost({request:searchReq({}),env:scoped})
  expect(first.ok).toBe(false);expect(first.headers.get('X-OPS-Fault-Code')).toBe('CLIENT.NotFound');expect(await first.json()).not.toHaveProperty('total')
  const html=await onRequestPost({request:searchReq({}),env:scoped});expect(html.ok).toBe(false);expect(html.headers.get('X-OPS-Fault-Code')).toBeNull()
  const empty=await onRequestPost({request:searchReq({}),env:scoped});expect(await empty.json()).toMatchObject({total:0,candidates:[]})
  const invalid=await onRequestPost({request:req('app-only'),env:scoped});expect(invalid.ok).toBe(false);expect(await invalid.json()).not.toHaveProperty('results')
  const missing=await onRequestPost({request:req('app-only'),env:scoped});expect(await missing.json()).toEqual({results:[],manualFallback:true})
})
it('separa la espera preventiva de la que reporta el proveedor y no promete acceso',()=>{
  const at=Date.UTC(2026,11,21,12)
  expect(opsControlHeaders(new Headers({'X-Throttling-Control':'busy (search=black:0)'}),403,'search',at)).toMatchObject({'X-OPS-Retry-Source':'estimate','X-OPS-Retry-At':String(at+60000)})
  expect(opsControlHeaders(new Headers({'Retry-After':'900000'}),403,'search',at)).toMatchObject({'X-OPS-Retry-Source':'provider','X-OPS-Retry-At':String(at+900000)})
})
it('identifica la etapa de autenticación y no expone detalles privados',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(new Response('developer account is blocked. private actual response',{status:403})))
  const r=await onRequestPost({request:req('app-only'),env:{...env,EPO_OPS_KEY:'blocked-token-test'}})
  expect(r.headers.get('X-OPS-Stage')).toBe('token');expect(r.headers.get('X-OPS-Fault-Code')).toBe('developer-account-blocked');expect(JSON.stringify(await r.json())).not.toContain('private actual response')
})
