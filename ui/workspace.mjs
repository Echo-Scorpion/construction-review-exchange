import { append, decodeReview, encodeReview, merge, selectIssues } from '../src/index.mjs';
import { canonical, indexReview } from '../src/review.mjs';
import { guid, projected, projectedReply } from '../src/comment-id.mjs';

// Devices with a pre-lineage store retain their history on upgrade. A newly
// created store gets a fresh lineage even if it reuses the same version number.
const lineageOf=data=>data?(data.lineage??'existing'):null;
const matches=(data,version,expected)=>(data?.version??0)===version &&
  (!expected || (data?.text===expected.text && lineageOf(data)===expected.lineage));

// Reconcile device ownership across both transports. A projection can be
// received first, and can later be replaced by its native entry even after
// the local draft disappeared. Keep only IDs present in the current packet.
function ownEntries(packet,ids) {
  const known=new Set(ids);
  if (!known.size) return [];
  const alias=id=>'bcf-'+guid(packet.project,'comment',id);
  const projectedIds=new Set(ids.filter(id=>projected.test(id)));
  if (packet.events.some(projectedReply)) {
    for (const id of ids) if (!projected.test(id)) known.add(alias(id));
  }
  return packet.events.filter(row=>row.kind!=='receipt' && (known.has(row.id) ||
    (projectedIds.size && row.kind==='reply' && !projectedReply(row) && projectedIds.has(alias(row.id)))))
    .map(row=>row.id);
}

// Scope async reads to their selection, including A → B → A. A successful write
// is never canceled just because a view changed.
export function latestOnly() {
  let generation=0;
  return async(read,accept)=>{
    const own=++generation;
    try {
      const result=await read();
      if (generation===own) return accept(result);
    } catch (error) {
      if (generation===own) throw error;
    }
  };
}

export class Workspace {
  volatileDrafts=new Map();
  recoveryIds=new Set();

  async keepDraft(copy) {
    this.volatileDrafts.set(copy.id,copy);
    await this.store.putDraft(copy);
    if (this.volatileDrafts.get(copy.id)===copy) this.volatileDrafts.delete(copy.id);
  }

  async drafts() {
    const rows=new Map((await this.store.drafts()).map(d=>[d.id,d]));
    for(const [id,row] of this.volatileDrafts) rows.set(id,structuredClone(row));
    return [...rows.values()];
  }

  async discard(id) {
    await this.store.discard(id);
    this.volatileDrafts.delete(id);
  }

  async localEntries(packet,own) {
    // The draft keys survive a restart. They and failed-save IDs are local
    // evidence of authorship. A role label alone cannot identify a device.
    const saved=await this.store.draftIds?.()??[];
    return ownEntries(packet,[...own,...saved,...this.volatileDrafts.keys(),...this.recoveryIds]);
  }

  static async start(store,seed) {
    const w=new Workspace();
    w.store=store;
    w.seed=seed;
    w.version=-1;
    await w.refresh();
    return w;
  }

  async read(changesOnly=false) {
    const {version:floor,lineage:prior,text:priorText}=this;
    const data=await this.store.read();
    const lineage=lineageOf(data);
    if ((data?.version??0)<floor || floor>0 && (lineage!==prior ||
        data?.version===floor && data.text!==priorText)) {
      throw new Error('Device storage changed. Export this window before reloading.');
    }
    if (changesOnly && (data?.version??0)===floor) return null;
    if (!data) return {version:0,packet:this.seed,own:[],lineage};
    const {version,own,text}=data;
    const packet=await decodeReview(text,{project:this.seed.project});
    const events=new Set(packet.events.map(e=>e.id));
    if (!Number.isSafeInteger(version) || version<1 || !Array.isArray(own) ||
        own.some(id=>!events.has(id))) throw new Error('Unreadable local history');
    return {version,own:await this.localEntries(packet,own),packet,lineage,text};
  }

  use(data) {
    if (!data || data.version<=this.version) return false;
    this.packet=data.packet;
    this.version=data.version;
    this.own=data.own;
    this.lineage=data.lineage;
    this.text=data.text;
    this.received=indexReview(data.packet).received;
    return true;
  }

  async refresh() {
    return this.use(await this.read(true));
  }

  pending() {
    return this.own.filter(id=>!this.received.has(id));
  }

  async change(transform,local=[],draft) {
    // Optimistic concurrency. Retry against the latest *complete* packet.
    // A new relocation head causes append() to demand a fresh confirmation.
    for (let attempt=0;attempt<5;attempt++) {
      const before=await this.read();
      const packet=await transform(before.packet,before.own);
      const text=await encodeReview(packet);
      const own=await this.localEntries(packet,[...before.own,...local]);
      const version=before.version+1;
      const lineage=before.lineage??crypto.randomUUID();
      let committed;
      try {
        committed=await this.store.commit(before.version,{text,version,own,lineage},draft,before);
      } catch (cause) {
        // Only a fully validated action can leave as an emergency review.
        // Never export unrelated issues, a rejected transformation or a partial merge.
        const event=draft && packet.events.find(e=>e.id===draft);
        if (!event) throw cause;
        const error=new Error(cause.message||'The local write was interrupted.',{cause});
        error.recovery=await encodeReview(selectIssues(packet,[event.issue??event.id]));
        if (event.kind!=='receipt') this.recoveryIds.add(event.id);
        throw error;
      }
      if (committed) {
        this.volatileDrafts.delete(draft);
        for (const id of local) this.recoveryIds.delete(id);
        this.use({packet,version,own,text,lineage});
        return;
      }
    }
    throw new Error('The review changed in another window. Reopen it and check before retrying.');
  }

  async act(event,images=[],binding) {
    return this.change((packet,own)=>{
      if (binding && canonical(packet.artifacts.find(s=>s.key===event.source))!==binding) {
        throw new Error('The stored source changed. Review it again.');
      }
      const next=append(packet,event,images);
      if (event.kind==='receipt') {
        const {receiptAliases}=indexReview(next);
        if (event.targets.some(id=>own.includes(receiptAliases.get(id)??id))) {
          throw new Error('This device cannot acknowledge its own work.');
        }
      }
      return next;
    },event.kind==='receipt'?[]:[event.id],event.id);
  }

  async receive(text) {
    const incoming=await decodeReview(text,{project:this.seed.project});
    return this.change(packet=>merge(packet,incoming));
  }
}

export class MemoryStore {
  #data=null;
  #drafts=new Map();
  async read(){return this.#data}
  async commit(version,data,id,expected) {
    if (!matches(this.#data,version,expected)) return false;
    this.#data=data;
    this.#drafts.delete(id);
    return true;
  }
  async drafts(){return [...this.#drafts.values()]}
  async draftIds(){return [...this.#drafts.keys()]}
  async putDraft(draft){this.#drafts.set(draft.id,structuredClone(draft))}
  async discard(id){this.#drafts.delete(id)}
}

// A packet, its outstanding actions and the consumed draft cross the
// transaction boundary together. Crypto and file parsing happen before it.
export function deviceStore(name='review-exchange.room7.v1') {
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open(name,1);
    open.onupgradeneeded=()=>{
      open.result.createObjectStore('workspace');
      open.result.createObjectStore('drafts',{keyPath:'id'});
    };
    open.onerror=()=>reject(open.error);
    open.onblocked=()=>reject(new Error('The local store is busy'));
    open.onsuccess=()=>{
      const db=open.result;
      db.onversionchange=()=>db.close();
      const run=(stores,mode,operation)=>new Promise((done,fail)=>{
        const transaction=db.transaction(stores,mode,{durability:'strict'});
        let result;
        transaction.oncomplete=()=>done(result);
        transaction.onabort=()=>fail(transaction.error??new Error('Save interrupted'));
        operation(transaction,name=>transaction.objectStore(name),value=>{result=value});
      });
      const read=(store,fn)=>run([store],'readonly',(_,object,set)=>{
        const request=fn(object(store));
        request.onsuccess=()=>set(request.result);
      });
      resolve({
        read:()=>read('workspace',s=>s.get('current')),
        drafts:()=>read('drafts',s=>s.getAll()),
        draftIds:()=>read('drafts',s=>s.getAllKeys()),
        putDraft:draft=>run(['drafts'],'readwrite',(_,object)=>object('drafts').put(draft)),
        discard:id=>run(['drafts'],'readwrite',(_,object)=>object('drafts').delete(id)),
        commit:(version,data,remove,expected)=>run(['workspace','drafts'],'readwrite',(_,object,set)=>{
          const workspace=object('workspace');
          const read=workspace.get('current');
          read.onsuccess=()=>{
            if (!matches(read.result,version,expected)) return set(false);
            workspace.put(data,'current');
            if (remove) object('drafts').delete(remove);
            set(true);
          };
        })
      });
    };
  });
}
