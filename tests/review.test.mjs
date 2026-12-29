import test from 'node:test';
import assert from 'node:assert/strict';
import { openReview, append, merge, handoff } from '../src/index.mjs';
import { room, sheet, revision, by, issue, roomIssue, moved, packet, active } from './annex.mjs';

const view = (p, a=revision) => openReview(p,active(a));
const decision = (p, a) => view(p,a).decision(issue.id);

test('an issue follows the inspected sheet, even when a link now shows another revision', () => {
  const before = structuredClone(packet);
  const report = view(packet);
  assert.deepEqual(report.decision('T-9'),{code:'revision_mismatch'});
  assert.equal(report.original('T-9').text,'  Round this edge? ↗\n');
  assert.deepEqual(decision(packet,sheet).location.point, [220,310]);
  assert.equal(report.decision('T-2').code,'artifact_mismatch');
  assert.throws(() => report.original('absent'), /Unknown/);
  assert.throws(() => openReview(packet,{project:'HALL'}),/project_mismatch/);
  assert.deepEqual(openReview(packet,null).decision('T-9'), {code:'missing_artifact'});
  const copy = report.original('T-9');
  copy.location.point[0] = 777;
  assert.deepEqual(report.original('T-9'),issue);
  assert.deepEqual(packet,before);
});

test('independent checks bind identity, revision, content, physical frame and page settings', () => {
  for (const [override,code] of [
    [{id:'A-9'},'artifact_mismatch'],[{revision:'c'},'revision_mismatch'],
    [{frame:'PAGE_MM'},'frame_mismatch'],[{fingerprint:'4'.repeat(64)},'content_mismatch'],
    [{page:3},'page_mismatch'],[{rotation:270},'frame_mismatch'],
    [{size:[801,600]},'frame_mismatch'],[{crop:[0,0,700,400]},'frame_mismatch'],
    [{fingerprint:undefined},'missing_identity']
  ]) assert.deepEqual(decision(packet,{...sheet,...override}),{code});
  for (const [override,code] of [
    [{components:['rail']},'component_missing'],[{origin_mm:[20,0,0]},'frame_mismatch'],
    [{bounds_mm:[8000,5000,5000]},'frame_mismatch'],[{revision:'3',frame:'RH_Y_UP'},'revision_mismatch']
  ]) assert.deepEqual(view(packet,{...room,...override}).decision('T-2'),{code});
  const here=view(packet,room).decision('T-2');
  assert.equal(here.code,'current');
  assert.deepEqual(here.location.pin_mm,[1100,2000,2200]);
  assert.deepEqual(here.location.direction,[0,1,0]);
});

test('relocation needs exact ancestry, confirmation and a reviewed mark on the new sheet', () => {
  for (const invalid of [{confirmed:false},{reason:' '},{parents:[]},{parents:['T-2']},{parents:['missing']},
    {location:{...moved.location, point:[0,0]}},{source:room.key},{source:'absent'},{release:true}]) {
    assert.throws(()=>append(packet,{...moved,...invalid}));
  }
  const next=append(packet,moved);
  assert.deepEqual(view(next).original('T-9'),issue);
  assert.deepEqual(decision(next).location.point,[250,320]);
  assert.equal(decision(next).event,'R1');
  assert.deepEqual(view(next,sheet).observation('T-9').location.point,[220,310]);
  assert.equal(view(next,sheet).observation('R1').code,'revision_mismatch');
  assert.equal(packet.events.length,2);
  const reference={configuration:'03', position:'7', quote:'Q-2'};
  const transfer=handoff(next,'T-9',reference);
  assert.deepEqual(transfer.context,reference);
  assert.deepEqual(transfer.history,[issue,moved]);
  assert.equal(transfer.purpose,'review_only');
  assert.deepEqual(transfer.artifacts,[sheet,revision]);
  assert.throws(()=>handoff(next,'T-9',{...reference,accepted:true}));
  assert.throws(()=>append(next,{kind:'release',id:'X'}));
});

test('stale deliveries do not undo confirmed work, or duplicate disputed comments and receipts', () => {
  const a=append(packet,moved);
  const b=append(packet,{...moved,id:'R2',location:{...moved.location,point:[320,300]}});
  const both=merge(a,b);
  assert.deepEqual(decision(both),{code:'conflict'});
  assert.deepEqual(view(both).heads('T-9').sort(),['R1','R2']);
  assert.deepEqual(merge(both,a),both);
  assert.throws(()=>merge(a,append(packet,{...moved,reason:'Different payload'})), /collision/);
  assert.throws(()=>merge(a,{...b,project:'OTHER'}),/project_mismatch/);
  assert.throws(()=>append(both,{...moved,id:'R3',parents:['R1']}),/stale/);
  const resolved=append(both,{...moved,id:'R3',parents:['R2','R1']});
  assert.equal(decision(resolved).code,'current');
  const reply={...by,kind:'reply',id:'C1',issue:'T-9',text:'Check both holes.',attachments:[]};
  const ack={...by,kind:'receipt',id:'A1',issue:'T-9',targets:['C1']};
  const complete=append(append(resolved,reply),ack);
  assert.deepEqual(append(complete,reply),complete);
  assert.deepEqual(merge(complete,both),complete);
  assert.deepEqual(view(complete).acknowledged('C1'),true);
  assert.throws(()=>append(complete,{...ack,id:'A2',targets:['T-2']}));
  const later=append(complete,{kind:'hold',id:'H1',issue:'T-9',...by,parents:['R3'],reason:'Check again'});
  assert.deepEqual(decision(later),{code:'on_hold'});
  assert.deepEqual(view(later).observation('R3').location.point,[250,320]);
});
