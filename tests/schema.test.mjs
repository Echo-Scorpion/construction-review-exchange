import test from 'node:test';
import assert from 'node:assert/strict';
import Ajv2020 from 'ajv/dist/2020.js';
import { schemas } from '../src/schema.mjs';
import { append, encodeReview, decodeReview, openReview } from '../src/index.mjs';
import { packet, by, moved, roomIssue, room, active } from './annex.mjs';

const validate=new Ajv2020({strict:true}).compile(schemas.envelope);
test('public file schema accepts re-anchors, holds and acknowledgements and forbids extra operations',async()=>{
  const p=append(append(append(packet,moved),{kind:'hold',issue:'T-9',id:'H-9',
    ...by,reason:'Check dimensions.',parents:['R1']}),{kind:'receipt',id:'A-9',issue:'T-9',...by,targets:['H-9']});
  const file=JSON.parse(await encodeReview(p));
  assert.ok(validate(file),JSON.stringify(validate.errors));
  for(const change of [
    x=>x.packet.events[0].release=true,
    x=>x.packet.events[0].location.pin=[0,1,2],
    x=>x.packet.events[1].location.projection.fov=180,
    x=>x.packet.artifacts[0].revision=3,
    x=>x.packet.events[1].kind='approve',
    x=>x.packet.events[2].confirmed=false,
    x=>x.packet.events[2].parents=[],
    x=>x.packet.artifacts[1].rotation=45
  ]) {
    const altered=structuredClone(file);change(altered);
    assert.equal(validate(altered),false);
    await assert.rejects(decodeReview(JSON.stringify(altered)));
  }
});
test('withheld coordinates stay accessible in a verified file without being exposed as current',async()=>{
  for (const [patch,code] of [
    [{unit:'feet'},'unknown_unit'],[{up:[0,1,0]},'invalid_camera'],[{pin:[90,-1,25]},'out_of_bounds']
  ]) {
    const row={...roomIssue,location:{...roomIssue.location,...patch}};
    const file=await encodeReview({...packet,events:[row]});
    assert.ok(validate(JSON.parse(file)));
    const review=openReview(await decodeReview(file),active(room));
    assert.deepEqual(review.decision(row.id),{code});
    assert.deepEqual(review.original(row.id),row);
  }
});
