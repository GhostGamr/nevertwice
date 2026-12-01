import test from 'node:test';
import assert from 'node:assert/strict';
import { Meko,payload,parseSearch,memoryID } from '../server/meko';
test('MCP text, structured and nested data envelopes, errors and absent IDs',()=>{
  assert.equal(memoryID(payload({content:[{type:'text',text:'{"data":{"results":[{"id":"m"}]}}'}]})),'m');
  assert.deepEqual(payload({structuredContent:{n:1}}),{n:1});
  assert.throws(()=>payload({isError:true,content:[]}));
  assert.throws(()=>memoryID({results:[]}));
});
test('context buckets keep missing sources and original attribution',()=>{
  const search=parseSearch({results:{memory:[{id:'m',memory:'fix',score:0.86,agent_id:'nt-payments'}],conversation:{hits:[]},knowledge_base:null}});
  assert.equal(search.hits[0].agent,'nt-payments'); assert.equal(search.status.knowledge_base,'unavailable');
  assert.throws(()=>parseSearch({unknown:[]}));
});
test('REST client scopes request, extracts data and refuses HTTP failure',async()=>{
  const prior=process.env.MEKO_API_KEY; process.env.MEKO_API_KEY='unit-test-only';
  try {
    const m=new Meko('pack');
    const data=await m.describe(async(url,opts)=>{assert.match(String(url),/datapacks\/pack$/);assert.ok(opts?.headers);return Response.json({data:{grant:'owner'}});});
    assert.equal(data.grant,'owner');await assert.rejects(m.describe(async()=>new Response(null,{status:403})),/REST_403/);
  } finally {if(prior)process.env.MEKO_API_KEY=prior;else delete process.env.MEKO_API_KEY;}
});
