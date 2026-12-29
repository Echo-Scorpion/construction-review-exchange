import { encodeReview, handoff, openReview, selectIssues } from '../src/index.mjs';
import { escape as h, scene, illustration } from './scene.mjs';
import { active, reasons, shortId, trusted, positionText } from './state.mjs';
import { button, when } from './view.mjs';

export function download(name,data,type='application/json') {
  const a=document.createElement('a');
  const url=URL.createObjectURL(new Blob([data],{type}));
  a.download=name;
  a.href=url;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}

export function compare(v) {
  const {e}=v.selected;
  return `<div class="compare-grid">${[trusted(v.catalog,e.source),v.latest].map((item,i)=>{
    if (!item) return '<div>Source unavailable. The original record is in history.</div>';
    const review=openReview(v.packet,active(v.packet,item));
    const decision=i?review.decision(e.id):review.observation(e.id);
    const loc=decision.location;
    const image=v.packet.media.find(m=>m.id===item.source.image);
    const view=scene(item,'overview',loc,image);
    const title=(i?'Current':'Original')+' · Revision '+item.source.revision;
    return `<section><h3>${h(title)}</h3>
      ${illustration(view,title,loc)}
      <p>${loc?h(loc.description)+' · '+positionText(loc,'mm'):h(reasons[decision.code])+' Mark withheld.'}</p>
    </section>`;
  }).join('')}</div>
  <p class="caption">These views use the original crop and scale of each revision. Compare the labelled features before confirming a new location.</p>`;
}

export function exportMenu(v,pending) {
  const id=v.selected?.e.id;
  const sources=new Map(v.packet.artifacts.map(a=>[a.key,a.id]));
  const asset=v.source?.id??v.selected?.original.id;
  const ids=v.packet.events.filter(e=>e.kind==='issue'&&sources.get(e.source)===asset).map(e=>e.id);
  const group=scope=>scope==='all'?v.packet:selectIssues(v.packet,scope==='issue'?[id]:ids);
  const html=`<p>Choose what to share. The review file includes every entry and image linked to each selected issue.</p>
    <label>Include<select id="export-range">
      ${id?`<option value="issue">Selected issue · ${h(v.selected.e.title)}</option>`:''}
      ${ids.length?`<option value="source">All issues on ${h(asset)} (${ids.length})</option>`:''}
      <option value="all">Entire review · all sources</option>
    </select></label>
    <div id="download-info" class="context"></div>
    <p class="caption">${pending} entries on this device await a receipt. Downloading a file keeps that status.</p>
    <div class="issue-actions">
      ${button('download','Download review','download','primary')}
      ${id?button('handoff','Engineering summary','paper'):''}
      ${button('exchange','Review BCF exchange','compare')}
    </div>
    <p class="fine">The engineering summary is a one-way, read-only record for the selected issue. It lists image fingerprints. Keep the review file for recovery.</p>`;
  return {html,bind(area){
    const scope=area.querySelector('#export-range');
    const selection=()=>group(scope.value);
    const show=()=>{
      const p=selection();
      const count=p.events.filter(e=>e.kind==='issue').length;
      area.querySelector('#download-info').textContent=count+' issue'+(count===1?'':'s')+' · '+
        p.events.length+' history entries · '+p.media.length+' images';
    };
    scope.addEventListener('change',show);
    show();
    return selection;
  }};
}

export async function downloadReview(packet) {
  download(packet.project+'.review.json',await encodeReview(packet));
}
export function downloadHandoff(v) {
  const id=v.selected.e.id;
  download(id+'.summary.json',JSON.stringify(handoff(v.packet,id),null,2));
}

export function draftMenu(drafts,v) {
  return drafts.length?drafts.map(d=>{
    const name=d.fields.title||v.packet.events.find(e=>e.id===d.issue)?.title||'Untitled issue';
    return `<div class="draft-row"><div><strong>${h(name)}</strong><p>${h(d.kind)} · ${h(d.source)}</p></div>
      ${button('resume','Resume','edit','','data-id="'+h(d.id)+'"')}</div>`;
  }).join(''):'<p>No unfinished work on this device.</p>';
}

export function imagePanel(image) {
  return `<img class="full-image" alt="${h(image.caption)}" src="data:${image.type};base64,${image.data}">
    <p>${h(image.caption)}</p><p class="caption">${h(image.author)} · ${when(image.at)} · ${shortId(image.id)}</p>
    <code>SHA-256 ${image.sha256}</code>`;
}
