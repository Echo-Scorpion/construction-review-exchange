// Run with node demo.mjs from either the checkout or the installed package.
import { readFile } from 'node:fs/promises';
import { strict as assert } from 'node:assert';
import { decodeReview, encodeReview, openReview, append, merge, handoff } from 'construction-review-exchange';
import { exportBCF, compareBCF } from 'construction-review-exchange/bcf';

async function read(name) {
  const url=new URL('./dist/examples/'+name+'.review.json',import.meta.url);
  return decodeReview(await readFile(url),{project:'ROOM-7'});
}
const room=await read('room');
// The current identity comes from the independent bundled pilot in this demo.
// A real host must supply the descriptor of the document it has actually loaded.
const manifest=JSON.parse(await readFile(new URL('dist/pilot-sources.json',import.meta.url),'utf8'));
const model={...manifest.find(a=>a.key==='room-02'),project:'ROOM-7'};
const review=openReview(room,model);
assert.equal(review.original('N2').text,'Check the old light position.');
assert.deepEqual(review.decision('N2'),{code:'revision_mismatch'});
assert.deepEqual(review.decision('N1').location.pin_mm,[1000,3000,1500]);
const {bytes,report}=await exportBCF(room,model);
assert.deepEqual((await compareBCF(report,bytes)).changes,[]);
console.log('Room · N1 and N3 current, N2 withheld with original text');

const initial=await read('bracket');
const sheetD=manifest.find(a=>a.key==='bracket-D');
const packet={...initial,artifacts:[...initial.artifacts,sheetD]};
const target={...sheetD,project:packet.project};
assert.deepEqual(openReview(packet,target).decision('D1'),{code:'revision_mismatch'});
// Fictional explicit reviewer decision. No automatic nearest-point selection.
const moved={kind:'relocate',id:'R5',issue:'D1',parents:['D1'],author:'Contractor',
  trade:'Steel',at:'2026-06-08T10:32:00Z',source:'bracket-D',confirmed:true,
  reason:'Matched the dimension on the changed detail.',
  location:{point:[630,310],description:'Upper bracket hole on revision D'}};
const revised=append(packet,moved);
const restored=await decodeReview(await encodeReview(revised));
assert.deepEqual(merge(restored,revised),revised);
assert.equal(openReview(restored,target).original('D1').source,'bracket-C');
const summary=handoff(restored,'D1',{quote:'Q-7',configuration:'03',position:'12'});
assert.equal(summary.purpose,'review_only');
console.log('Drawing · D1 preserved on C, linked on D, configuration '+summary.context.configuration+' unchanged');
