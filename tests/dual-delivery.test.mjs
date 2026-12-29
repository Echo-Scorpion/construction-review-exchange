import test from 'node:test';
import assert from 'node:assert/strict';
import { append, encodeReview, decodeReview, merge, openReview, selectIssues, handoff } from '../src/index.mjs';
import { compareBCF, exportBCF, receiveReply } from '../src/bcf.mjs';
import { mergeDescription } from '../ui/state.mjs';
import { active, by, issue, moved, packet, revision } from './annex.mjs';

const base=selectIssues(packet,[issue.id]);
base.artifacts.push(revision);
const target=active(revision);
const reply={...by,kind:'reply',id:'C1',issue:issue.id,text:'Check the rail height.',attachments:[]};
const receipt={...by,kind:'receipt',id:'RX-1',issue:issue.id,targets:[reply.id]};
const native=append(append(append(base,moved),reply),receipt);
const original=await exportBCF(base,target);
const handback=await exportBCF(native,target);
const {offers}=await compareBCF(original.report,handback.bytes);
const offer=offers.find(o=>o.comment.text===reply.text);
const returned=await receiveReply(base,offer,true);

test('an offline relocation reason cannot masquerade as an unlinked BCF reply',()=>{
  assert.deepEqual(offers.map(x=>x.comment.text),[reply.text]);
});

test('one acknowledged reply survives dual delivery in either order and re-exports exactly once',async()=>{
  const merged=merge(returned,native);
  for(const contents of [merged,merge(native,returned),await receiveReply(native,offer,true),
    merge(merge(merged,native),returned)]) {
    const loaded=await decodeReview(await encodeReview(contents));
    const review=openReview(loaded,target);
    assert.deepEqual(review.history(issue.id).filter(e=>e.kind==='reply'),[reply]);
    assert.equal(review.acknowledged(reply.id),true);
    assert.deepEqual(review.decision(issue.id).location.point,[250,320]);
    assert.equal(review.original(issue.id).source,'rail-C');
    const exported=await exportBCF(loaded,target);
    assert.equal(exported.report.expected.topics[0].comments.filter(c=>c.guid===offer.comment.guid).length,1);
  }
});

test('a receipt for the projected ID still acknowledges the exact native entry',async()=>{
  const projected=returned.events.at(-1);
  const extra={...receipt,id:'BCF-seen',targets:[projected.id]};
  const copy=append(returned,extra);
  const thread=append(base,reply);
  const combined=merge(merge(copy,thread),copy);
  const reopened=await decodeReview(await encodeReview(combined));
  assert.equal(openReview(reopened,target).acknowledged(reply.id),true);
  assert.equal(reopened.events.filter(e=>e.kind==='reply').length,1);
  assert.equal(reopened.events.find(e=>e.id===extra.id).targets.length,1);
  assert.deepEqual(reopened.events.find(e=>e.id===extra.id),extra);
  assert.equal(handoff(reopened,issue.id).receiptAliases[projected.id],reply.id);
});

test('a file that restores native evidence explains why the reply count did not change',()=>{
  const original=merge(returned,append(base,reply));
  assert.equal(mergeDescription(returned,original),'1 BCF reply matched to the original');
  assert.equal(mergeDescription(original,merge(original,original)),'0 new entries');
  assert.equal(mergeDescription(returned,merge(returned,native)),'2 new entries · 1 BCF reply matched to the original');
});

test('a GUID collision with an altered payload fails atomically, equal words under other IDs remain independent',()=>{
  for(const change of [{text:'Different'},{author:'Other'},{at:'2026-06-12T16:10:00Z'}]) {
    assert.throws(()=>merge(returned,append(base,{...reply,...change})),/collision/i);
  }
  const unrelated=append(base,{...reply,id:'C2'});
  assert.equal(merge(unrelated,returned).events.filter(e=>e.kind==='reply').length,2);
  assert.equal(returned.events.at(-1).text,reply.text);
});
