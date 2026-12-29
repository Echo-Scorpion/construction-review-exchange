import test from 'node:test';
import assert from 'node:assert/strict';
import { zipSync, unzipSync, strFromU8, strToU8 } from 'fflate';
import { append, selectIssues } from '../src/index.mjs';
import { exportBCF, readBCF, compareBCF, receiveReply } from '../src/bcf.mjs';
import { packet, active, room, roomIssue, by } from './annex.mjs';

const input=selectIssues(packet,['T-2']);
const current=active(room);
const pixel=new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'));
const render=async({location})=>{assert.deepEqual(location.pin_mm,[1100,2000,2200]);return pixel};
const emit=()=>exportBCF(input,current,{snapshot:render});
const edit=(bytes,each)=>{
  const files=unzipSync(bytes);
  for(const [path,file] of Object.entries(files)) {
    if (path.endsWith('.png')) continue;
    const text=each(path,strFromU8(file));
    if (text===null) delete files[path];
    else files[path]=strToU8(text);
  }
  return zipSync(files);
};
const guid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

test('verified room observations retain exact text, metres, orientation and stable identities',async()=>{
  const {bytes,report}=await emit();
  const received=await readBCF(bytes);
  assert.equal(received.project,'ANNEX');
  assert.equal(received.version,'3.0');
  const t=received.topics[0];
  assert.match(t.guid,guid);
  assert.match(t.comments[0].guid,guid);
  assert.equal(t.comments[0].text,roomIssue.text);
  assert.equal(t.comments[0].viewpoint,t.views[0].guid);
  assert.deepEqual(t.views[0].eye,[1.1,1,2.2]);
  assert.deepEqual(t.views[0].up,[0,0,1]);
  assert.deepEqual(t.views[0].direction,[0,1,0]);
  assert.deepEqual(t.views[0].pin,[1.1,2,2.2]);
  assert.equal(t.views[0].fov,55);
  assert.ok(t.views[0].snapshot);
  assert.equal(t.views[0].aspect,16/9);
  assert.ok(t.reference.includes(room.fingerprint));
  assert.equal(report.topics[0].id,'T-2');
  assert.ok(report.topics[0].unsupported.some(k=>k.includes('component')));
  assert.deepEqual((await compareBCF(report,bytes)).changes,[]);
  assert.deepEqual((await emit()).report,report);
});

test('sheet and stale room produce topic-only evidence, without current coordinates',async()=>{
  const {bytes,report}=await exportBCF(packet,{...current,revision:'04'},{snapshot:()=>assert.fail()});
  const received=await readBCF(bytes);
  assert.equal(received.topics.length,2);
  for(const t of received.topics) {
    assert.equal(t.views.length,0);
    assert.equal(t.comments[0].viewpoint,null);
    if (t.labels.includes('Source A-09')) {
      assert.match(t.description,/BCF text only/);
      assert.doesNotMatch(t.description,/withheld/i);
    } else assert.match(t.description,/withheld/i);
  }
  assert.equal(report.topics.find(t=>t.id==='T-2').code,'revision_mismatch');
  assert.ok(report.topics.find(t=>t.id==='T-9').unsupported.some(k=>k.includes('point')));
  assert.equal((await compareBCF(report,bytes)).changes.length,0);
  await assert.rejects(exportBCF(packet,{...current,project:'OUTSIDE'}),/mismatch/);
});

test('a changed camera, missing header, lost mark, changed text and unknown fields are separately named',async()=>{
  const {bytes,report}=await emit();
  const changed=edit(bytes,(path,x)=>path==='project.bcfp'?null:x
    .replace(/<Header>.*?<\/Header>/s,'')
    .replace(/<Lines>.*?<\/Lines>/s,'')
    .replace('<FieldOfView>55','<FieldOfView>65')
    .replace('Round this edge?', 'Remove the step?')
    .replace('</Topic>','<CustomFlag>Review</CustomFlag></Topic>'));
  const result=await compareBCF(report,changed);
  for (const key of ['project','reference','pin','fov','text','CustomFlag']) {
    assert.ok(result.changes.some(x=>x.field.includes(key)),key);
  }
  assert.equal(result.offers.length,0);
});

test('a renamed snapshot, a sub-millisecond date change and an invalid date remain visible',async()=>{
  const {bytes,report}=await emit();
  const files=unzipSync(bytes);
  const name=Object.keys(files).find(s=>s.endsWith('.png'));
  const path=name.split('/')[0]+'/';
  files[path+'copy.png']=files[name];
  delete files[name];
  const added='<Comment Guid="586676ce-e7a2-4528-a846-8a95ba5cc608"><Date>2026-02-30T12:10:25Z</Date>'+
    '<Author>Trade</Author><Comment>Reread this mark.</Comment></Comment>';
  const revised=edit(zipSync(files),(_,x)=>x.replace(name.slice(path.length),'copy.png')
    .replace('</Comments>',added+'</Comments>'));
  const comparison=await compareBCF(report,revised);
  assert.ok(comparison.changes.some(c=>c.field.endsWith('.imageFile')&&c.received==='copy.png'));
  assert.equal(comparison.offers.length,0);
  const changed=edit(bytes,(_,x)=>x.replace(/(<Date>[^<.]+)(?:\.\d+)?Z</,'$1.0001Z<'));
  const delta=await compareBCF(report,changed);
  assert.ok(delta.changes.some(c=>c.field.includes('.comments.')&&c.field.endsWith('.at')));
});

test('the field report identifies every earlier descriptor when a new source is shown',async()=>{
  const next={...room,key:'model-04',revision:'04',fingerprint:'a'.repeat(64)};
  const moved=append({...input,artifacts:[room,next]},{
    ...by,id:'relocated',kind:'relocate',parents:[roomIssue.id],issue:roomIssue.id,
    source:next.key,reason:'Verified on the updated model.',location:roomIssue.location,confirmed:true});
  const {report}=await exportBCF(moved,active(next));
  const topic=report.topics[0];
  assert.equal(topic.source,next.key);
  assert.ok(topic.unsupported.includes('artifacts.'+room.key+'.fingerprint'));
  assert.ok(topic.unsupported.includes('artifacts.'+room.key+'.origin_mm'));
  assert.ok(topic.transformed.some(k=>k.includes('fingerprint')));
});

test('new text can return by explicit selection once, with an external comment identity',async()=>{
  const {bytes,report}=await emit();
  const comment='<Comment Guid="a479e324-d029-447e-8318-283c422ab03c"><Date>2026-04-05T12:10:25Z</Date>'+
    '<Author>Trade</Author><Comment>Measure the trim.</Comment></Comment>';
  const changed=edit(bytes,(_,x)=>x.replace('</Comments>',comment+'</Comments>'));
  const {offers}=await compareBCF(report,changed);
  assert.equal(offers.length,1);
  await assert.rejects(receiveReply(input,offers[0],false),/confirm/i);
  const returned=await receiveReply(input,offers[0],true);
  assert.equal(returned.events.length,2);
  assert.equal(returned.events[1].text,'Measure the trim.');
  assert.deepEqual(await receiveReply(returned,offers[0],true),returned);
  const reissued=await exportBCF(returned,current);
  assert.equal((await readBCF(reissued.bytes)).topics[0].comments[1].guid,offers[0].comment.guid);
  assert.equal((await compareBCF(reissued.report,changed)).offers.length,0);
  const delta=await compareBCF(report,changed);
  assert.ok(delta.changes.every(c=>c.kind==='added'));
  const wrong=edit(changed,(_,x)=>x.replaceAll('ANNEX','OTHER'));
  assert.equal((await compareBCF(report,wrong)).offers.length,0);
  const bad=edit(changed,(_,x)=>x.replace('Round this edge?','Replace fixture?'));
  assert.equal((await compareBCF(report,bad)).offers.length,0);
});

test('a previous report cannot attach a reply to a newly substituted source with matching IDs',async()=>{
  const {bytes,report}=await emit();
  const comment='<Comment Guid="72133fe2-15ec-4d20-8763-1ffa71226c75"><Date>2026-04-05T12:10:25Z</Date>'+
    '<Author>Surveyor</Author><Comment>Needs another check.</Comment></Comment>';
  const change=edit(bytes,(_,x)=>x.replace('</Comments>',comment+'</Comments>'));
  const [offer]=(await compareBCF(report,change)).offers;
  const replaced=structuredClone(input);
  replaced.events[0].location.pin[0]++;
  await assert.rejects(receiveReply(replaced,offer,true),/match/);
});

test('history linkage and transformation losses are explicit for a new viewpoint on an issue',async()=>{
  const moved={kind:'relocate',issue:'T-2',id:'SHIFT',parents:['T-2'],source:room.key,...by,confirmed:true,
    location:{...roomIssue.location,pin:[120,200,220]},reason:'Checked at the new edge.'};
  const next=append(input,moved);
  const {bytes,report}=await exportBCF(next,current);
  const [t]=(await readBCF(bytes)).topics;
  assert.equal(t.comments[0].viewpoint,null);
  assert.equal(t.comments[1].viewpoint,t.views[0].guid);
  assert.equal(t.comments[1].text,moved.reason);
  assert.deepEqual(t.views[0].pin,[1.2,2,2.2]);
  assert.ok(report.topics[0].unsupported.some(k=>k.includes('parents')));
  assert.notEqual(t.views[0].guid,(await readBCF((await emit()).bytes)).topics[0].views[0].guid);
});

test('malformed archives, ambiguous topics, broken frame data and duplicate XML fail closed',async()=>{
  const {bytes}=await emit();
  await assert.rejects(readBCF(bytes.slice(0,-20)));
  await assert.rejects(readBCF(edit(bytes,(_,x)=>x.replace('<Topic ','<Topic bogus="1" bogus="2" '))));
  await assert.rejects(readBCF(edit(bytes,(_,x)=>x.replace('<Title>','<Title>One</Title><Title>'))));
  await assert.rejects(readBCF(edit(bytes,(_,x)=>x.replace('<Markup>','<!DOCTYPE Markup><Markup>'))));
  await assert.rejects(readBCF(edit(bytes,(_,x)=>x.replace('<FieldOfView>55','<FieldOfView>NaN'))));
  await assert.rejects(readBCF(zipSync({'../markup.bcf':strToU8('invalid')})));
});
