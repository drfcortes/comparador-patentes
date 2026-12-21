import { afterEach, expect, it, vi } from 'vitest'
import { onRequestPost, parseOpsClaims } from '../functions/api/patents'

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
    .mockResolvedValueOnce(new Response(xml)).mockResolvedValueOnce(new Response('',{status:404}))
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
