import test from 'node:test';
import assert from 'node:assert/strict';
import {policy,corroborated} from '../server/workflow';
test('exact confidence boundaries and current evidence required',()=>{
  assert.deepEqual([null,.49,.5,.749,.75,1].map(policy),['SOLVE','SOLVE','AUGMENT','AUGMENT','REUSE','REUSE']);
  const evidence=[{name:'payments',account:'alder',sql:'SELECT',rows:[{response_code:'sca_callback_timeout_30s'}]}];
  assert.ok(corroborated('callback_timeout',evidence));assert.ok(!corroborated('signature mismatch',evidence));assert.ok(!corroborated('',evidence));
});
