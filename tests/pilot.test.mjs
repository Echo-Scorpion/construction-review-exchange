import test from 'node:test';
import assert from 'node:assert/strict';
import jpeg from 'jpeg-js';
import { buildPilot } from '../pilot/fixtures.mjs';
import { readFile } from 'node:fs/promises';
import { append, openReview, encodeReview, decodeReview, handoff, selectIssues, merge } from '../src/index.mjs';

const {packet,catalog}=await buildPilot();
const active=key=>({project:packet.project,...catalog[key].source});
const roundTrip=async p=>decodeReview(await encodeReview(p));

test('mixed and equivalent returns reuse the exact room evidence on the right side of the gate',async()=>{
  const returned=await roundTrip(selectIssues(packet,['N1','N2','N3']));
  const review=openReview(returned,active('room-02'));
  const expected=JSON.parse(await readFile('expected/01-mixed-revisions.json','utf8'));
  for (const {id,pin_mm,eye_mm,text} of expected.current) {
    assert.deepEqual(review.decision(id).location.pin_mm,pin_mm);
    assert.deepEqual(review.decision(id).location.eye_mm,eye_mm);
    assert.equal(review.original(id).text,text);
  }
  assert.deepEqual(review.decision('N2'),{code:'revision_mismatch'});
  assert.equal(review.original('N2').text,'Check the old light position.');
  assert.equal(review.original('N2').location.unit,'m');
  const old=openReview(returned,active('room-01'));
  assert.deepEqual(old.decision('N2').location.pin_mm,[5000,3000,2000]);
  const n={kind:'relocate',id:'check-light',author:'Contractor',trade:'Lighting',at:'2026-06-01T12:05:00Z',
    issue:'N2',source:'room-02',parents:['N2'],reason:'Matched the revised fitting by the opening.',
    confirmed:true,location:{...review.original('N2').location,unit:'mm',pin:[4400,2600,2200],eye:[4400,600,2200]}};
  const next=await roundTrip(append(returned,n));
  assert.deepEqual(openReview(next,active('room-02')).decision('N2').location.pin_mm,n.location.pin);
  assert.deepEqual(openReview(next,active('room-01')).observation('N2'),old.decision('N2'));
});

test('D-104 review remains anchored at C after return to D, and external decisions stay outside',async()=>{
  const current=openReview(packet,active('bracket-D'));
  const original=current.original('D1');
  assert.deepEqual(current.decision('D1'),{code:'revision_mismatch'});
  const event={kind:'relocate',id:'bracket-return',author:'Engineering',trade:'Steel',at:'2026-06-01T12:05:00Z',
    issue:'D1',source:'bracket-D',parents:['D1'],reason:'Checked the dimension on the replacement detail.',
    confirmed:true,location:{point:[630,310],description:'Revised bracket hole'}};
  const only=await roundTrip(selectIssues(append(packet,event),['D1']));
  const imported=merge(packet,only);
  assert.deepEqual(openReview(imported,active('bracket-D')).decision('D1').location.point,[630,310]);
  assert.deepEqual(openReview(imported,active('bracket-C')).original('D1'),original);
  const context=Object.freeze({quote:'Q-7',configuration:'03',position:'12'});
  const report=handoff(imported,'D1',context);
  assert.equal(report.context.configuration,'03');
  assert.equal(report.purpose,'review_only');
  assert.equal(report.history[0].source,'bracket-C');
  assert.equal(report.history[1].source,'bracket-D');
  assert.equal(report.media,undefined);
  assert.deepEqual(merge(imported,only),imported);
});

test('a second sheet can refer to the same field image without losing its own issue or trade context',async()=>{
  const subset=await roundTrip(selectIssues(packet,['M1','F1']));
  assert.equal(subset.media.length,1);
  assert.equal(openReview(subset,active('service-D')).decision('M1').code,'revision_mismatch');
  const photo=openReview(subset,active('field-1'));
  assert.equal(photo.decision('F1').code,'current');
  assert.equal(photo.original('M1').attachments[0],active('field-1').image);
  assert.ok(photo.history('M1').some(x=>x.trade==='Electrical'));
});

test('the synthetic field fixture has the reviewed dimensions and exact file bytes', async()=>{
  const bytes=await readFile(new URL('../pilot/sleeve.jpg',import.meta.url));
  const {width,height}=jpeg.decode(bytes,{useTArray:true});
  assert.deepEqual([width,height],[1536,1024]);
  const photo=active('field-1');
  assert.deepEqual(photo.size,[width,height]);
  assert.equal(photo.fingerprint,'3eeaff38e01f5923d36df18fc24a1b4c2706df97d508624cd1717ec4d6409b35');
  assert.ok(Buffer.from(packet.media.find(m=>m.id===photo.image).data,'base64').equals(bytes));
});
