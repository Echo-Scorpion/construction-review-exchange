import test from 'node:test';
import assert from 'node:assert/strict';
import { parseJSON } from '../src/json.mjs';

test('rounding a non-integer JSON coordinate onto a wall cannot produce a valid placement',()=>{
  for (const token of ['4000.00000000000001','-1e-500','1000000000000000001e-18','1e400']) {
    assert.throws(()=>parseJSON('{"pin":[1,'+token+',3]}'),/number|integer/i);
  }
  assert.deepEqual(parseJSON('[4e3,4000.00,200e-2,-0.000,1.7777777777777777]'),
    [4000,4000,2,-0,16/9]);
  assert.equal(parseJSON('{"text":"4000.00000000000001"}').text,'4000.00000000000001');
});
