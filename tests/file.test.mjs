import test from 'node:test';
import assert from 'node:assert/strict';
import { append, selectIssues, openReview, encodeReview, decodeReview,
  createImage, toDisplay, fromDisplay, displaySize } from '../src/index.mjs';
import { packet, sheet, issue, by, active, revision, moved, roomIssue, room } from './annex.mjs';

const pixel=Uint8Array.from(Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'));
const meta={id:'photoA',caption:'Small calibration square',author:by.author,at:by.at,type:'image/png'};
const attached=async()=>append(packet,{...by,id:'F1',kind:'reply',issue:'T-9',text:'See the joint.',
  attachments:[meta.id]},[await createImage(meta,pixel)]);

test('round trip keeps the complete history, exact text, source units and photo bytes', async()=>{
  const p=append(await attached(),moved);
  const text=await encodeReview(p);
  const restored=await decodeReview(new TextEncoder().encode(text),{project:p.project});
  assert.deepEqual(restored,p);
  assert.equal(await encodeReview(restored),text);
  assert.deepEqual(openReview(restored,active(revision)).original('T-9'),issue);
  const other=selectIssues(restored,['T-2']);
  assert.deepEqual(other.events,[roomIssue]);
  assert.deepEqual(other.media,[]);
  assert.deepEqual(other.artifacts,[room]);
  assert.deepEqual(selectIssues(restored,['T-9']).media,p.media);
});

test('whole-file failure leaves the input untouched and never discards unsupported evidence',async()=>{
  const full=await attached();
  const before=structuredClone(full);
  const text=await encodeReview(full);
  await assert.rejects(decodeReview(text.replace('this edge','that edge')),/integrity/i);
  await assert.rejects(decodeReview(text,{project:'OTHER'}),/project_mismatch/);
  await assert.rejects(decodeReview(text.slice(0,-5)));
  await assert.rejects(decodeReview(text.replace('{','{"sha256":"x",')),/Duplicate/);
  await assert.rejects(decodeReview(new Uint8Array([0xff,0xfe])));
  await assert.rejects(encodeReview({...full,media:[]}),/attachment/);
  await assert.rejects(encodeReview({...full,media:[{...full.media[0],sha256:'0'.repeat(64)}]}),/integrity/i);
  await assert.rejects(encodeReview({...full,format:'review/2'}),/format/);
  await assert.rejects(encodeReview({...full,unknown:true}),/unexpected/);
  await assert.rejects(createImage(meta,pixel.slice(0,19)),/image|PNG/);
  await assert.rejects(createImage({...meta,type:'image/jpeg'},pixel),/image|JPEG/);
  assert.deepEqual(full,before);
});

test('crop and rotations map raw page edges and interior points both ways',()=>{
  const corner=[[0,0],[400,0],[700,400],[0,700]];
  for (const [i,rotation] of [0,90,180,270].entries()) {
    const s={...sheet,rotation};
    assert.deepEqual(displaySize(s),i%2?[400,700]:[700,400]);
    assert.deepEqual(toDisplay(s,[50,100]),corner[i]);
    for(const raw of [[50,100],[750,500],[99,387]]) {
      assert.deepEqual(fromDisplay(s,toDisplay(s,raw)),raw);
    }
  }
});

test('photo regions bind to exact pixels, while a description remains useful without a pin',async()=>{
  const p=await attached(), image=p.media[0];
  const photo={id:'Field-7',key:'IMG-7',revision:'1',frame:'IMAGE_PX',kind:'photo',size:[1,1],
    image:image.id,fingerprint:image.sha256};
  p.artifacts.push(photo);
  const add=location=>append(p,{...issue,id:'F-2',source:photo.key,location});
  const description='Left edge';
  const row=location=>openReview(add(location),active(photo)).decision('F-2');
  assert.equal(row({description}).code,'description_only');
  const inside={description,point:[0,0],region:[0,0,1,1]};
  assert.equal(row(inside).code,'current');
  assert.equal(row({...inside,region:[0,0,2,2]}).code,'out_of_bounds');
  const f=add(inside);
  await encodeReview(f);
  f.artifacts.at(-1).size=[2,2];
  await assert.rejects(encodeReview(f),/dimensions/);
});
