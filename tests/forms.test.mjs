import test from 'node:test';
import assert from 'node:assert/strict';
import { startDraft, feature, eventFor, editor } from '../ui/forms.mjs';
import { startingState, derive } from '../ui/state.mjs';
import { append } from '../src/index.mjs';
import { buildPilot } from '../pilot/fixtures.mjs';
import { moveCoordinate } from '../ui/forms.mjs';
const {packet,catalog}=await buildPilot();

test('a receipt names exactly the incoming entries, excluding local and previously received work',()=>{
  const s=startingState();
  const reply={kind:'reply',issue:'N1',id:'ours',author:'Field team',trade:'Joinery',at:'2026-05-12T10:00:00Z',
    text:'Our own unsent draft',attachments:[]};
  const both=append(append(packet,reply),{...reply,id:'remote',author:'Engineer',text:'Check <this> edge.'});
  const withReceipt=append(both,{kind:'receipt',issue:'N1',id:'seen',author:'Field team',trade:'Joinery',
    at:'2026-05-12T11:00:00Z',targets:['N1']});
  const v=derive(withReceipt,catalog,s,['ours']);
  const draft=startDraft('receipt',v,s);
  assert.deepEqual(draft.targets,['remote']);
  const html=editor(draft,v,v.item);
  assert.match(html,/received 1 entry/);
  assert.match(html,/Check &lt;this&gt; edge\./);
  assert.match(html,/Engineer/);
  assert.match(html,/remote/);
  assert.doesNotMatch(html,/Our own unsent draft/);
  const other=append(withReceipt,{kind:'receipt',issue:'N1',id:'seen-again',author:'Contractor',trade:'Joinery',
    at:'2026-05-12T12:00:00Z',targets:['remote']});
  const stale=editor(draft,derive(other,catalog,s,['ours']),v.item);
  assert.match(stale,/type="submit"[^>]*disabled/);
});

test('moving a point detaches its old component and generated label while preserving authored words',()=>{
  const s=startingState(), v=derive(packet,catalog,s), draft=startDraft('issue',v,s);
  feature(draft,v.item,'shelf');
  moveCoordinate(draft,'x','1150');
  assert.equal(draft.fields.description,'');
  assert.throws(()=>eventFor(draft,v.item,true),/Describe/);
  draft.fields.description='15 cm from the shelf edge';
  moveCoordinate(draft,'z','1490');
  const {location}=eventFor(draft,v.item,true);
  assert.deepEqual(location.pin,[1150,3000,1490]);
  assert.equal(location.description,'15 cm from the shelf edge');
  assert.equal(location.component,undefined);
});

test('a blank target, wrong revision or missing confirmation cannot move a mark',()=>{
  const s={...startingState(),issue:'N2'};
  const v=derive(packet,catalog,s);
  const draft=startDraft('relocate',v,s);
  assert.throws(()=>eventFor(draft,v.item,true),/Choose/);
  feature(draft,v.item,'light');
  draft.fields.reason='Compared the ceiling layout';
  assert.throws(()=>eventFor(draft,v.item,false),/Check/);
  assert.throws(()=>eventFor(draft,catalog['room-01'],true),/source/);
  const event=eventFor(draft,v.item,true);
  const revised=append(packet,event);
  assert.deepEqual(derive(revised,catalog,s).location.pin_mm,[4400,2600,2200]);
  assert.deepEqual(event.parents,['N2']);
  assert.equal(event.confirmed,true);
});

test('a client can describe a mark without guessing coordinates or following other issues',()=>{
  const s={...startingState(),client:true};
  const v=derive(packet,catalog,s);
  const draft=startDraft('issue',v,s);
  feature(draft,v.item,'text');
  Object.assign(draft.fields,{title:'Wait for layout',description:'Beside the bench.',text:'Can we check it?'});
  const event=eventFor(draft,v.item,true);
  const next=derive(append(packet,event),catalog,{...s,issue:event.id});
  assert.deepEqual(next.decision,{code:'description_only'});
  assert.equal(next.selected.e.author,'Client');
  assert.equal(next.rows.length,4);
});

test('a draft is bound to the displayed content even when a newer build reuses the same source key',()=>{
  const s={...startingState(),issue:'N2'};
  const v=derive(packet,catalog,s);
  const draft=startDraft('relocate',v,s);
  feature(draft,v.item,'light');
  draft.fields.reason='Read the current sheet.';
  const revised=structuredClone(catalog);
  revised['room-02'].source.fingerprint='f'.repeat(64);
  const displayed=derive(packet,revised,s);
  assert.throws(()=>eventFor(draft,displayed.item,true),/source/);
  assert.throws(()=>startDraft('relocate',displayed,s),/source/);
  assert.throws(()=>startDraft('issue',displayed,s),/source/);
  assert.equal(displayed.canMark,false);
});
