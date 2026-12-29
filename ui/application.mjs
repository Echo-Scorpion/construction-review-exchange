import { MAX_FILE, decodeReview, merge } from '../src/index.mjs';
import { deviceStore, Workspace, MemoryStore, latestOnly } from './workspace.mjs';
import { startingState, derive, shortId, trusted, mergeDescription } from './state.mjs';
import { escape as h, illustration } from './scene.mjs';
import { button, iconButton, render, timeline } from './view.mjs';
import { compare, draftMenu, downloadHandoff, downloadReview, exportMenu, imagePanel } from './dialogs.mjs';
import { edit } from './editing.mjs';
import { engineering } from './engineering.mjs';
import { receiveReply } from '../src/bcf.mjs';
import { startDraft } from './forms.mjs';

const {catalog,packet:seed,trial}=JSON.parse(document.getElementById('pilot').textContent);
const app=document.getElementById('app'), modal=document.querySelector('dialog');
const status=document.getElementById('status');
const s=startingState();
let v, workspace, temporary=false, drafts=[], timer, canClose=()=>true;
let pickExport, incoming, opener, channel;
const readFile=latestOnly();
const latestDrafts=latestOnly();
const actions={};
const find=(selector,root=document)=>root.querySelector(selector);
const restore=selector=>find(selector)?.focus({preventScroll:true});

function announce(message,error=false) {
  clearTimeout(timer);
  const target=modal.open?find('#result',modal):status;
  target.textContent=message;
  target.className=error?'error':'';
  if (target===status) timer=setTimeout(()=>{status.textContent=''},error?12000:4600);
}

function identify(button) {
  if (!button) return null;
  if (button.id) return '#'+CSS.escape(button.id);
  if (button.dataset.issue) return '[data-issue="'+CSS.escape(button.dataset.issue)+'"]';
  if (button.dataset.action) return '[data-action="'+button.dataset.action+'"]';
  return null;
}

function show(title,html,style='') {
  if (!modal.open) opener=identify(document.activeElement);
  modal.className=style;
  modal.innerHTML=`<div class="dialog-header"><h2 id="dialog-title">${h(title)}</h2>
    ${iconButton('close','Close','close')}</div><div class="dialog-body">${html}</div>
    <div id="result" role="alert"></div>`;
  if (!modal.open) modal.showModal();
  modal.scrollTop=0;
  find('[data-action=close]',modal).focus({preventScroll:true});
  canClose=()=>true;
  return find('.dialog-body',modal);
}

function dismiss() {
  if (!canClose()) return;
  modal.close();
  modal.replaceChildren();
  incoming=null;
  pickExport=null;
  readFile(async()=>null,()=>{});
  if (opener) restore(opener);
  void countDrafts();
  // A change can arrive while a form or export preview is open. Preserve
  // the work in progress, then reread even if the browser missed a broadcast.
  void syncFromStore();
}
modal.addEventListener('cancel',event=>{event.preventDefault();dismiss()});
// Desktop Chrome can move from the last editable control to the browser
// toolbar. Keep both directions inside the form until Close or Escape.
modal.addEventListener('keydown',event=>{
  if (event.key!=='Tab' || event.altKey || event.ctrlKey || event.metaKey ||
      !modal.classList.contains('editing')) return;
  const controls=[...modal.querySelectorAll('button,summary,input,textarea,select,[tabindex]')]
    .filter(el=>el.tabIndex>=0 && !el.matches(':disabled') && !el.closest('[inert]') && el.getClientRects().length);
  const first=controls[0],last=controls.at(-1);
  if (first && document.activeElement===(event.shiftKey?first:last)) {
    event.preventDefault();
    (event.shiftKey?last:first).focus();
  }
});

async function syncFromStore() {
  if (temporary || modal.open) return;
  try {
    const current=await workspace.read(true);
    if (modal.open || !workspace.use(current)) return;
    redraw(identify(document.activeElement));
    announce('Updated from another window.');
  } catch (e) {announce(e.message,true)}
}

function redraw(focus) {
  const scroll=find('.cards')?.scrollTop??0;
  v=derive(workspace.packet,catalog,s,workspace.own);
  s.issue=v.selected?.e.id??null;
  s.mode=v.mode;
  app.innerHTML=render(v,s,{drafts:drafts.length,pending:workspace.pending().length,temporary,trial});
  app.dataset.ready='true';
  if (find('.cards')) find('.cards').scrollTop=scroll;
  if (focus) restore(focus);
}
async function countDrafts() {
  try {
    await latestDrafts(()=>workspace.drafts(),list=>{
      const changed=drafts.length!==list.length;
      drafts=list;
      if (v&&changed&&!modal.open) {
        const current=identify(document.activeElement);
        redraw(current);
      }
    });
  } catch (e) {announce('Drafts are unavailable. '+e.message,true)}
}
function resetFilters() {
  Object.assign(s,{filter:'all',search:'',trade:''});
}
function selectIssue(id) {
  const e=workspace.packet.events.find(row=>row.id===id&&row.kind==='issue');
  if (!e) return;
  const original=workspace.packet.artifacts.find(a=>a.key===e.source);
  Object.assign(s,{asset:original.id,issue:id,key:null,evidence:null,mode:'overview',mobileList:false});
  resetFilters();
}
function afterChange(message) {
  channel?.postMessage('changed');
  redraw('#issue-title');
  announce(message);
}
function editDraft(draft) {
  canClose=edit(draft,{v,workspace,show,announce,temporary,countDrafts,finish(event){
    canClose=()=>true;
    dismiss();
    if (!event) return;
    selectIssue(event.issue??event.id);
    const name=event.kind==='receipt'?'Receipt recorded':'Review saved';
    afterChange(name+(temporary?' in memory. Export before closing.':' on this device. Export to share.'));
  }});
}

async function inspectFile(file) {
  if (!file || file.size>MAX_FILE) throw new Error('Choose a review file up to 24 MiB.');
  const bytes=new Uint8Array(await file.arrayBuffer());
  const packet=await decodeReview(bytes,{project:seed.project});
  const current=workspace.packet;
  const preview=merge(current,packet);
  for (const m of packet.media) {
    const img=new Image();
    img.src='data:'+m.type+';base64,'+m.data;
    await img.decode();
    const photo=packet.artifacts.find(a=>a.kind==='photo' && a.image===m.id);
    if (photo && (img.naturalWidth!==photo.size[0]||img.naturalHeight!==photo.size[1])) {
      throw new Error('Photo orientation or size is different. No changes applied.');
    }
  }
  return {bytes,packet,summary:mergeDescription(current,preview)};
}

function openMenu() {
  const box=show('Open a review',`<p>Choose a file returned by another reviewer, or restore a local export.
    Existing history stays in place.</p>
    <label>Review file<input id="review-file" type="file" accept=".json,application/json"></label>
    <div id="inspection" role="status"></div>
    <div id="exchange-reader"></div>`);
  find('#review-file',box).onchange=async e=>{
    const summary=find('#inspection',box);
    incoming=null;
    summary.textContent='Checking file…';
    announce('');
    try {
      await readFile(()=>inspectFile(e.target.files[0]),checked=>{
        incoming=checked;
        const issues=checked.packet.events.filter(row=>row.kind==='issue');
        summary.innerHTML=`<div class="context"><strong>${h(checked.summary)} · ${checked.packet.media.length} images</strong>
          <p>${issues.length} issues · ${h(seed.project)}</p>
          ${issues.slice(0,6).map(row=>`<p>${shortId(row.id)} · ${h(row.title)}</p>`).join('')}
          ${issues.length>6?'…':''}</div>
          ${button('receive','Merge review','check','primary')}`;
      });
    } catch (error) {
      summary.replaceChildren();
      announce('File could not be opened. '+error.message,true);
    }
  };
}

async function receive() {
  if (!incoming) return;
  const file=incoming;
  const before=workspace.packet;
  const newEntries=file.packet.events.filter(e=>!before.events.some(old=>old.id===e.id));
  const event=newEntries.at(-1)??file.packet.events.find(e=>e.kind==='issue');
  canClose=()=>false;
  find('[data-action=receive]',modal).disabled=true;
  find('#review-file',modal).disabled=true;
  try {
    await workspace.receive(file.bytes);
    canClose=()=>true;
    dismiss();
    if (event) selectIssue(event.issue??event.id);
    afterChange('Review merged. '+mergeDescription(before,workspace.packet)+'.');
  } finally {
    canClose=()=>true;
    if (modal.open) {
      find('[data-action=receive]',modal).disabled=false;
      find('#review-file',modal).disabled=false;
    }
  }
}

function openEvidence(id) {
  const observation=v.selected.history.find(row=>row.id===id);
  if (!observation?.source) return;
  if (modal.open) dismiss();
  Object.assign(s,{key:observation.source,evidence:id,mode:'overview',mobileList:false});
  resetFilters();
  redraw('[data-action=latest]');
  announce('Opened recorded evidence on '+v.sources.get(s.key).revision+'.');
}

function choose() {
  const area=show('Find issue',`<label>Search issues<input type="search" id="search-client"></label><div id="matches"></div>`);
  const results=find('#matches',area);
  function list(q) {
    const rows=v.all.filter(({e,tags})=>[e.id,e.title,e.text,e.location.description,...tags]
      .some(field=>field.toLowerCase().includes(q.trim().toLowerCase())));
    results.innerHTML=rows.map(({e})=>button('found',e.title,'pin','search-result','data-id="'+e.id+'"')).join('')||
      '<p>No matching issues.</p>';
  }
  list('');
  find('#search-client',area).oninput=e=>list(e.target.value);
  find('#search-client',area).focus();
}

Object.assign(actions,{
  close:dismiss,open:openMenu,receive,choose,
  found:el=>{dismiss();selectIssue(el.dataset.id);redraw('#card-select')},
  export:()=>{
    const menu=exportMenu(v,workspace.pending().length);
    const area=show('Export review',menu.html);
    pickExport=menu.bind(area);
  },
  download:async()=>{await downloadReview(pickExport());announce('Review file prepared. Keep a copy for recovery.')},
  exchange:()=>engineering(pickExport(),{v,show,announce,appendReply:async offer=>{
    canClose=()=>false;
    try {await workspace.change(packet=>receiveReply(packet,offer,true))}
    finally {canClose=()=>true}
    dismiss();
    selectIssue(offer.issue);
    afterChange('BCF reply recorded. The original location is unchanged.');
  }}),
  handoff:()=>downloadHandoff(v),
  history:()=>show('Review history',timeline(v)),
  compare:()=>show('Compare revisions',compare(v),'wide'),
  image:el=>show('Attached image',imagePanel(v.packet.media.find(m=>m.id===el.dataset.id)),'wide'),
  enlarge:()=>{
    const html=illustration(v.view,v.item.name+' · Rev '+v.source.revision,v.location);
    const area=show(v.item.name+' · Rev '+v.source.revision,
      `<label>Zoom<input type="range" id="zoom" min="100" max="300" step="25" value="100"></label>
       <div class="zoomed">${html}</div>`,'wide');
    find('#zoom',area).oninput=e=>{find('.zoomed svg',area).style.width=e.target.value+'%'};
  },
  original:()=>openEvidence(v.selected.e.id),
  observation:el=>openEvidence(el.dataset.id),
  latest:()=>{Object.assign(s,{key:null,evidence:null,mode:'overview'});redraw('#issue-title');announce(v.source?'Current revision '+v.source.revision:'Current source unavailable.')},
  drafts:async()=>{
    await countDrafts();
    const warning=workspace.volatileDrafts.size?'<div class="notice">Some drafts are only in this window. Save or recover them before closing.</div>':'';
    show('Unfinished drafts',warning+draftMenu(drafts,v));
  },
  resume:el=>{
    const draft=drafts.find(d=>d.id===el.dataset.id);
    if (!draft) throw new Error('Draft is no longer available.');
    if (draft.issue) selectIssue(draft.issue);
    if (draft.kind==='issue') {
      const item=trusted(catalog,draft.source);
      if (!item) throw new Error('The original source is unavailable.');
      Object.assign(s,{asset:item.source.id,key:item.source.key,issue:null,evidence:null});
    }
    redraw();
    editDraft(draft);
  },
  issue:el=>{
    const id=el.dataset.issue;
    const mobile=s.mobileList;
    Object.assign(s,{issue:id,evidence:null,mobileList:false});
    redraw(mobile?'[data-action=list]':'[data-issue="'+id+'"]');
    if (mobile) window.scrollTo(0,0);
    announce(v.selected.e.title+'. '+(v.location?'Mark visible.':'Mark withheld.'));
  },
  mark:el=>{
    const id=el.dataset.issueRef;
    if (v.evidence) return;
    s.issue=id;redraw('[data-pin="'+id+'"]');announce(v.selected.e.title);
  },
  filter:el=>{
    s.filter=el.dataset.value;
    s.evidence=null;
    redraw('[data-value="'+s.filter+'"]');
    announce(v.rows.length+' issues');
  },
  clear:()=>{resetFilters();redraw('#query')},
  'clear-trade':()=>{s.trade='';redraw('#trade')},
  list:()=>{s.mobileList=true;redraw('#query')},
  'hide-list':()=>{s.mobileList=false;redraw('[data-action=list]')}
});
for (const role of ['client','contractor']) actions[role]=()=>{
  s.client=role==='client'; s.mobileList=false; resetFilters();redraw('[data-action="'+role+'"]');
};
for (const mode of ['overview','plan','camera']) actions[mode]=()=>{
  s.mode=mode;redraw('[data-action="'+mode+'"]');
};
for (const kind of ['add','reply','hold','relocate','receipt']) actions[kind]=()=>{
  editDraft(startDraft(kind==='add'?'issue':kind,v,s));
};

document.addEventListener('click',async e=>{
  const el=e.target.closest('button[data-action]');
  if (!el || el.disabled) return;
  const action=actions[el.dataset.action];
  if (!action) return;
  try {await action(el)}
  catch (error) {announce(error.message,true)}
});
app.addEventListener('change',e=>{
  const {id,value}=e.target;
  if (id==='asset') {
    Object.assign(s,{asset:value,issue:null,key:null,evidence:null,mode:'overview',mobileList:false});
    resetFilters();
  } else if (id==='revision') Object.assign(s,{key:value,evidence:null,mode:'overview'});
  else if (id==='trade') {s.trade=value;s.evidence=null}
  else if (id==='card-select') selectIssue(value);
  else if (id==='units') s.units=value;
  else return;
  redraw();
  if (id==='units') find('#units').closest('details').open=true;
  restore('#'+id);
  if (id==='revision'||id==='asset') announce((v.item?.name??s.asset)+' · '+(v.source?.revision??'Unavailable'));
});
app.addEventListener('input',e=>{
  if (e.target.id!=='query') return;
  const {value,selectionStart,selectionEnd}=e.target;
  s.search=value;s.evidence=null;
  redraw('#query');
  find('#query').setSelectionRange(selectionStart,selectionEnd);
  announce(v.rows.length+' results');
});

async function start() {
  if (trial) {
    s.asset=trial.asset;
    s.client=location.hash==='#client';
    workspace=await Workspace.start(new MemoryStore(),seed);
    temporary=true;
    redraw();
    return;
  }
  try {
    workspace=await Workspace.start(await deviceStore(),seed);
  } catch {
    temporary=true;
    workspace=await Workspace.start(new MemoryStore(),seed);
  }
  await countDrafts();
  redraw();
  if (!temporary) window.addEventListener('focus',syncFromStore);
  if (!temporary && 'BroadcastChannel' in window) {
    channel=new BroadcastChannel('review-exchange.room7.v1');
    channel.onmessage=async()=>{
      if (modal.open) {
        announce('Another window saved a change. Recheck before confirming.');
        return;
      }
      await syncFromStore();
    };
  }
}
start().catch(error=>{app.textContent='Could not open review. '+error.message});
