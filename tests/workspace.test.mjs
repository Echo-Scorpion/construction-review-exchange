import test from 'node:test';
import assert from 'node:assert/strict';
import { Workspace, MemoryStore, latestOnly } from '../ui/workspace.mjs';
import { encodeReview, append, decodeReview, merge, openReview } from '../src/index.mjs';
import { compareBCF, exportBCF, receiveReply } from '../src/bcf.mjs';
import { active, by, packet, moved, sheet } from './annex.mjs';

class Store {
  item=null;
  drafts=new Map();
  async read(){return structuredClone(this.item)}
  async commit(version,next,remove){
    if (this.full) throw new Error('Quota exceeded');
    if (version!==(this.item?.version??0)) return false;
    this.item=structuredClone(next);
    this.drafts.delete(remove);
    return true;
  }
}

test('two windows, one stale relocation, a lost receipt and a retry',async()=>{
  const store=new Store();
  const first=await Workspace.start(store,packet);
  const other=await Workspace.start(store,packet);
  const reply={...by,id:'new1',kind:'reply',issue:'T-9',text:'Measure here.',attachments:[]};
  await Promise.all([first.act(reply),other.act(moved)]);
  const resumed=await Workspace.start(store,packet);
  assert.equal(resumed.packet.events.length,4);
  assert.ok(resumed.own.includes('R1') && resumed.own.includes('new1'));
  assert.equal(resumed.pending().length,2);
  await assert.rejects(first.act({...moved,id:'stale'}),/stale/);
  const receipt={...by,id:'new2',kind:'receipt',issue:'T-9',targets:['new1']};
  const returned=await encodeReview(append(resumed.packet,receipt));
  await resumed.receive(returned);
  await resumed.receive(returned);
  await resumed.act(reply);
  assert.deepEqual(resumed.pending(),['R1']);
  assert.equal(resumed.packet.events.length,5);
});

test('an interrupted delivery never changes the current file or discards the recoverable draft', async()=>{
  const store=new Store(), initial=await Workspace.start(store,packet);
  const file=await encodeReview(append(packet,moved));
  store.drafts.set(moved.id,moved);
  store.full=true;
  await assert.rejects(initial.act(moved),/Quota/);
  assert.deepEqual(initial.packet,packet);
  assert.ok(store.drafts.has(moved.id));
  store.full=false;
  await assert.rejects(initial.receive(file.replace('Handrail','Rail')),/integrity/);
  assert.deepEqual(initial.packet,packet);
  await initial.act(moved);
  assert.ok(!store.drafts.has(moved.id));
  assert.equal(initial.packet.events.length,3);
  store.item.text='bad state';
  await assert.rejects(Workspace.start(store,packet));
  assert.equal(store.item.text,'bad state');
});

test('quota exhaustion offers only the checked issue for file recovery and never acknowledges a failed write',async()=>{
  const store=new Store(),w=await Workspace.start(store,packet);
  store.full=true;
  const error=await w.act(moved).catch(e=>e);
  assert.match(error.message,/Quota/);
  const copy=await decodeReview(error.recovery,{project:packet.project});
  assert.deepEqual(copy.events.map(e=>e.id),[moved.issue,moved.id]);
  assert.deepEqual(w.packet,packet);
  assert.deepEqual(w.pending(),[]);
  assert.deepEqual(merge(packet,copy),append(packet,moved));
  assert.deepEqual(merge(merge(packet,copy),copy),append(packet,moved));
  const stale=await w.act({...moved,parents:['no-such-event']}).catch(e=>e);
  assert.match(stale.message,/stale/);
  assert.equal(stale.recovery,undefined);
});

test('failed draft writes remain available in the same window until the user discards them',async()=>{
  const store=new MemoryStore(),w=await Workspace.start(store,packet);
  await w.keepDraft({id:'draft-pair',reason:'Earlier'});
  store.putDraft=async()=>{throw new Error('full')};
  const latest={id:'draft-pair',reason:'Edited while full'};
  await assert.rejects(w.keepDraft(latest),/full/);
  assert.deepEqual(await w.drafts(),[latest]);
  await w.discard(latest.id);
  assert.deepEqual(await w.drafts(),[]);
});

test('same-device recovery keeps a reply pending even after reopening a saved draft',async()=>{
  const reply={...by,id:'local-recovery',kind:'reply',issue:'T-9',text:'Check this edge.',attachments:[]};
  const receipt={...by,id:'receipt',kind:'receipt',issue:'T-9',targets:[reply.id]};
  for(const restart of [false,true]) {
    const store=new MemoryStore(),first=await Workspace.start(store,packet);
    if (restart) await first.keepDraft({id:reply.id,kind:reply.kind,issue:reply.issue,fields:{text:reply.text}});
    const commit=store.commit;
    store.commit=async()=>{throw new Error('Interrupted')};
    const error=await first.act(reply).catch(e=>e);
    assert.ok(error.recovery);
    store.commit=commit;
    const restored=restart?await Workspace.start(store,packet):first;
    await restored.receive(error.recovery);
    await restored.receive(error.recovery);
    assert.deepEqual(restored.pending(),[reply.id]);
    await assert.rejects(restored.act(receipt),/own/);
    await restored.discard(reply.id);
    const reloaded=await Workspace.start(store,packet);
    assert.deepEqual(reloaded.pending(),[reply.id]);
    const other=await Workspace.start(new MemoryStore(),packet);
    await other.receive(error.recovery);
    assert.deepEqual(other.pending(),[]);
    await other.act(receipt);
    await reloaded.receive(await encodeReview(other.packet));
    assert.deepEqual(reloaded.pending(),[]);
  }
});

test('a recovered receipt is neither an outstanding comment nor another receipt target',async()=>{
  const store=new MemoryStore(),w=await Workspace.start(store,packet);
  const rx={...by,id:'local-ack',kind:'receipt',issue:'T-9',targets:['T-9']};
  const commit=store.commit;
  store.commit=async()=>{throw new Error('Interrupted')};
  const error=await w.act(rx).catch(e=>e);
  store.commit=commit;
  await w.receive(error.recovery);
  assert.deepEqual(w.pending(),[]);
  assert.deepEqual(w.own,[]);
});

test('a BCF return before a failed local save cannot create a self-receipt, even via a second file',async()=>{
  const reply={...by,id:'local-C1',kind:'reply',issue:'T-9',text:'Rounded here?',attachments:[]};
  const source=active(sheet);
  const {report}=await exportBCF(packet,source);
  for (const path of ['bcf','file','session']) {
    const store=new MemoryStore(),w=await Workspace.start(store,packet);
    if (path!=='session') await w.keepDraft({id:reply.id,kind:reply.kind,issue:reply.issue});
    const commit=store.commit;
    store.commit=async()=>{throw new Error('Interrupted')};
    const {recovery}=await w.act(reply).catch(error=>error);
    store.commit=commit;
    const remote=await Workspace.start(new MemoryStore(),packet);
    await remote.receive(recovery);
    const {bytes}=await exportBCF(remote.packet,source);
    const {offers:[offer]}=await compareBCF(report,bytes);
    const original=path==='session'?w:await Workspace.start(store,packet);
    if (path==='file') await original.receive(await encodeReview(await receiveReply(packet,offer,true)));
    else await original.change(p=>receiveReply(p,offer,true));
    const alias='bcf-'+offer.comment.guid;
    const self={...by,id:'local-ack',kind:'receipt',issue:'T-9',targets:[alias]};
    assert.deepEqual(original.pending(),[alias],path);
    await assert.rejects(original.act(self),/own/);
    await original.discard(reply.id);
    const reopened=await Workspace.start(store,packet);
    await assert.rejects(reopened.act(self),/own/);
    await reopened.receive(recovery);
    await reopened.receive(recovery);
    const again=await Workspace.start(store,packet);
    assert.deepEqual(again.own,[reply.id]);
    assert.deepEqual(again.pending(),[reply.id]);
    assert.equal(openReview(again.packet,source).acknowledged(reply.id),false);
    await assert.rejects(again.act(self),/own/);
    await remote.act({...self,id:'remote-ack',targets:[reply.id]});
    await again.receive(await encodeReview(remote.packet));
    assert.deepEqual(again.pending(),[]);
    assert.deepEqual(again.packet.events.filter(row=>row.kind==='reply'),[reply]);
  }
});

test('a cleared store cannot silently replace a newer in-memory review with the seed',async()=>{
  const store=new Store(),w=await Workspace.start(store,packet);
  await w.act(moved);
  store.item=null;
  const reply={...by,id:'followup',kind:'reply',issue:'T-9',text:'Keep it.',attachments:[]};
  await assert.rejects(w.act(reply),/storage.*changed/i);
  assert.deepEqual(w.packet,append(packet,moved));
  assert.equal(store.item,null);
});

test('a local receipt cannot acknowledge an unsent edit even if a stale dialog requests it',async()=>{
  const store=new Store(),w=await Workspace.start(store,packet);
  await w.act(moved);
  const receipt={...by,id:'rx',kind:'receipt',issue:moved.issue,targets:[moved.id]};
  await assert.rejects(w.act(receipt),/own|local|device/i);
  assert.deepEqual(w.pending(),[moved.id]);
  await w.receive(await encodeReview(append(w.packet,receipt)));
  assert.deepEqual(w.pending(),[]);
});

test('a store rebuilt to the same version cannot displace an earlier window’s work',async()=>{
  const store=new Store(),old=await Workspace.start(store,packet);
  await old.act(moved);
  store.item=null;
  const replacement=await Workspace.start(store,packet);
  const reply={...by,id:'new-on-rebuilt-device',kind:'reply',issue:'T-9',text:'Reopen.',attachments:[]};
  await replacement.act(reply);
  assert.equal(old.version,replacement.version);
  await assert.rejects(old.refresh(),/storage.*changed/i);
  await assert.rejects(old.act({...reply,id:'retry'}),/storage.*changed/i);
  assert.deepEqual(old.packet,append(packet,moved));
  await replacement.act({...reply,id:'on-rebuilt-device'});
  await assert.rejects(old.refresh(),/storage.*changed/i);
});

test('late A or B cannot replace a newer A, including late errors',async()=>{
  const loader=latestOnly(), state=[];
  const a=Promise.withResolvers(),b=Promise.withResolvers();
  const show=x=>state.push(x);
  const old=loader(()=>a.promise,show);
  const mid=loader(()=>b.promise,show);
  await loader(async()=>'A2',show);
  b.reject(new Error('obsolete')); a.resolve('A1');
  await Promise.all([old,mid]);
  assert.deepEqual(state,['A2']);
  await assert.rejects(loader(async()=>{throw new Error('current')},show),/current/);
});
