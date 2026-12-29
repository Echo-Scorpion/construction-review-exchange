import test from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate';
import { append, selectIssues, createImage } from '../src/index.mjs';
import { exportBCF, compareBCF, receiveReply } from '../src/bcf.mjs';
import { active, by, issue, packet, room, roomIssue, sheet } from '../tests/annex.mjs';

function answered(original) {
  return append(original,{...by,kind:'reply',id:'C-1',issue:original.events[0].id,
    text:'Checked the same corner.',attachments:[]});
}
const drawing=selectIssues(packet,[issue.id]);
const sent=await exportBCF(drawing,active(sheet));
const response=await exportBCF(answered(drawing),active(sheet));
function edit(fn) {
  const files=unzipSync(response.bytes);
  const path=sent.report.topics[0].guid+'/markup.bcf';
  files[path]=strToU8(fn(strFromU8(files[path])));
  return zipSync(files);
}

test('contradictory metadata prevents a text handoff and foreign XML cannot look unchanged',async()=>{
  for (const [before,after] of [['IsExternal="true"','IsExternal="false"'],['A-09-rev-C','A-09-rev-D'],
    ['Revision C','Revision D'],['Source A-09','Source A-10'],['Third rail','Fourth rail']]) {
    const comparison=await compareBCF(sent.report,edit(x=>x.replace(before,after)));
    assert.equal(comparison.offers.length,0,before);
  }
  await assert.rejects(compareBCF(sent.report,edit(x=>x.replace('<Markup>','<Markup xmlns="urn:other">'))),/namespace/i);
});

test('an edited comment is attributed to its editor in differences and never offered as plain text',async()=>{
  const ids=['411fb23d-2e1f-4840-97b4-510b95779815','786a6d50-c8c1-4967-afd8-1fa7222d1a76'];
  const edited=ids.map((id,i)=>'<Comment Guid="'+id+'"><Date>2026-04-06T09:00:00Z</Date>'+
    '<Author>Client</Author><Comment>Changed.</Comment><ModifiedDate>2026-04-07T09:00:00Z</ModifiedDate>'+
    '<ModifiedAuthor>Reviewer '+i+'</ModifiedAuthor></Comment>').join('');
  const result=await compareBCF(sent.report,edit(x=>x.replace('</Comments>',edited+'</Comments>')));
  assert.deepEqual(result.offers.map(o=>o.comment.text),['Checked the same corner.']);
  assert.deepEqual(result.withheld.map(c=>[c.guid,c.reason]),ids.map(id=>[id,'modified_comment']));
  for (const [i,id] of ids.entries()) {
    assert.ok(result.changes.some(c=>c.field.includes(id)&&c.received==='Reviewer '+i));
    assert.ok(result.changes.some(c=>c.field.includes(id)&&c.kind==='unsupported'));
  }
});

test('the same issue ID and comment cannot conceal a different drawing point, page or frame',async()=>{
  for (const change of [{page:3},{rotation:90},{crop:[80,100,640,400]},{point:[620,310]}]) {
    const other=structuredClone(drawing);
    Object.assign(change.point?other.events[0].location:other.artifacts[0],change);
    const amended=await exportBCF(answered(other),active(other.artifacts[0]));
    assert.notEqual(amended.report.topics[0].binding,sent.report.topics[0].binding);
    const comparison=await compareBCF(sent.report,amended.bytes);
    assert.equal(comparison.offers.length,0,JSON.stringify(change));
    assert.ok(comparison.changes.some(c=>c.field.includes('referenceLinks')));
  }
});

test('a matching successor does not prove that both reviewers started on the same original room',async()=>{
  const next={...room,revision:'04',key:'alcove-4',fingerprint:'e'.repeat(64)};
  const before=selectIssues(packet,[roomIssue.id]);
  const relocated=append({...before,artifacts:[room,next]},{
    ...by,kind:'relocate',id:'step',issue:roomIssue.id,parents:[roomIssue.id],source:next.key,
    confirmed:true,location:roomIssue.location,reason:'Checked on 04.'});
  const {report}=await exportBCF(relocated,active(next));
  const other=structuredClone(relocated);
  other.artifacts[0].fingerprint='d'.repeat(64);
  const amended=await exportBCF(answered(other),active(next));
  assert.equal(report.topics[0].reference,amended.report.topics[0].reference);
  assert.equal((await compareBCF(report,amended.bytes)).offers.length,0);
  const same=await exportBCF(answered(relocated),active(next));
  assert.equal((await compareBCF(report,same.bytes)).offers.length,1);
});

test('the original binding includes the caption of linked evidence as well as its image digest',async()=>{
  const pixel=new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'));
  const image=await createImage({id:'A',type:'image/png',author:by.author,at:by.at,caption:'South'},pixel);
  const p=structuredClone(drawing);
  p.media.push(image);
  p.events[0].attachments.push(image.id);
  const {report}=await exportBCF(p,active(sheet));
  p.media[0].caption='North';
  const other=await exportBCF(answered(p),active(sheet));
  assert.equal((await compareBCF(report,other.bytes)).offers.length,0);
});

test('a missing, ambiguous or substituted original reference requires review outside the reply importer',async()=>{
  const topic=sent.report.topics[0];
  const expected='urn:review:original:sha256:'+topic.binding;
  assert.deepEqual(sent.report.expected.topics[0].referenceLinks,[expected]);
  for(const replace of [()=>'',s=>s+s,s=>s.replace(topic.binding,'c'.repeat(64))]) {
    const entries=unzipSync(response.bytes),name=topic.guid+'/markup.bcf';
    entries[name]=strToU8(strFromU8(entries[name]).replace(/<ReferenceLink>[^<]+<\/ReferenceLink>/,replace));
    const comparison=await compareBCF(sent.report,zipSync(entries));
    assert.equal(comparison.offers.length,0);
    assert.deepEqual(comparison.withheld.map(c=>c.reason),['original_evidence']);
    assert.ok(comparison.changes.some(c=>c.field.includes('referenceLinks')));
  }
});

test('a valid plain reply remains eligible alongside a linked viewpoint that needs manual review',async()=>{
  const guid='90ae0d99-973f-430c-8e12-7ad571d2f15a';
  const linked='<Comment Guid="'+guid+'"><Date>2026-05-04T11:00:00Z</Date><Author>Reviewer</Author>'+
    '<Comment>This one points to a view.</Comment><Viewpoint Guid="a479e324-d029-447e-8318-283c422ab03c"/></Comment>';
  const result=await compareBCF(sent.report,edit(x=>x.replace('</Comments>',linked+'</Comments>')));
  assert.equal(result.offers.length,1);
  assert.deepEqual(result.withheld,[{topic:sent.report.topics[0].guid,guid,reason:'linked_view'}]);
});

test('confirming text checks the exact returned topic, comment ID and absence of a linked view',async()=>{
  const {offers:[offer]}=await compareBCF(sent.report,response.bytes);
  const saved=await receiveReply(drawing,offer,true);
  assert.equal(saved.events.at(-1).text,'Checked the same corner.');
  for (const change of [{topic:'different'},{comment:{...offer.comment,guid:'unmapped'}},
    {comment:{...offer.comment,viewpoint:offer.topic}}]) {
    await assert.rejects(receiveReply(drawing,{...offer,...change},true),/match|invalid/i);
  }
});
