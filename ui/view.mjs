import { escape as h, illustration, visible } from './scene.mjs';
import { icon, logo } from './icons.mjs';
import { describe, reasons, shortId, xyz, positionText } from './state.mjs';

export const options=(entries,current)=>[...entries].map(([key,value])=>
  `<option value="${h(key)}" ${key===current?'selected':''}>${h(value)}</option>`).join('');

export const button=(action,text,symbol='',style='',attributes='')=>
  `<button type="button" class="${style}" data-action="${action}" ${attributes}>${symbol?icon(symbol):''}${h(text)}</button>`;

export const iconButton=(action,label,symbol,attributes='')=>
  button(action,'',symbol,'icon-btn',`title="${h(label)}" aria-label="${h(label)}" ${attributes}`);
const pressed=on=>'aria-pressed="'+Boolean(on)+'"';
export const when=at=>new Date(at).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',
  hour:'2-digit',minute:'2-digit',timeZone:'UTC'})+' UTC';

function bar(v,s,storage) {
  const {drafts,pending,temporary,trial}=storage;
  return `<header class="top">
    <h1 class="brand">${logo}Review Exchange</h1>
    <div class="roles switch" role="group" aria-label="Workspace">
      ${button('contractor','Contractor','','',pressed(!s.client))}
      ${button('client','Client','','',pressed(s.client))}
    </div>
    <div class="actions">
      ${button('drafts',drafts?drafts+' draft'+(drafts===1?'':'s'):'Drafts','edit','dark-btn drafts '+(drafts?'has-drafts':''))}
      ${button('open','Open','open','dark-btn')}
      ${button('export','Export','download','primary')}
    </div>
  </header>
  <div class="source-bar" role="region" aria-label="Source and revision">
    <div class="source-select">${icon(v.source?.kind==='room'?'box':v.source?.kind==='photo'?'camera':'paper',22)}
      <select id="asset" aria-label="Review source">${options(v.assets,s.asset)}</select>${icon('down',16)}
    </div>
    ${v.item?`<span class="source-divider"></span><label class="rev-select">Revision
      <select id="revision" aria-label="Displayed revision">
      ${options(Object.values(v.catalog).filter(x=>x.source.id===s.asset)
        .map(x=>[x.source.key,x.source.revision+(x.latest?' · Current':' · Earlier')]),v.source.key)}</select>${icon('down',14)}</label>`:''}
    <div class="storage ${temporary?'warn':''}" title="Export a copy before leaving this device">
      ${icon(temporary?'alert':'device',18)}<span>${temporary?'Temporary session':'On this device'}</span>
      ${pending?`<span class="pending">${pending} awaiting receipt</span>`:''}
    </div>
  </div>
  ${trial?'<div class="system-warning">Trial '+h(trial.task)+' · Changes last only in this window.</div>':
    temporary?'<div class="system-warning">Local storage is unavailable. Download a review before closing. Drafts last only in this window.</div>':''}`;
}

const chip=(code,earlier=false)=>code==='current'
  ? `<span class="chip ok">${icon('check',14)}${earlier?'On this revision':'Current'}</span>`
  : `<span class="chip attention">${icon('alert',14)}${code==='conflict'?'Conflict':code==='on_hold'?'On hold':'Needs review'}</span>`;

function queue(v,s) {
  const {rows,all,needsReview}=v;
  const trades=new Set(all.flatMap(x=>x.tags));
  const controls=`<div class="search">
    ${icon('search',17)}<input type="search" id="query" aria-label="Search issues" placeholder="Search issues" value="${h(s.search)}"/>
    </div><label class="trade ${s.trade?'active':''}" title="Filter by trade">
    ${icon('filter',19)}<select id="trade" aria-label="Filter by trade">
    ${options([['','All trades'],...[...trades].sort().map(x=>[x,x])],s.trade)}</select></label>`;
  return `<aside class="queue ${s.mobileList?'show':''}" aria-label="Review queue">
    <div class="queue-heading"><h2>Issues <span>${all.length}</span></h2>
      ${iconButton('hide-list','Close issues','close','id="hide-list"')}
      ${v.canMark?button('add','Add issue','plus','primary add'):''}
    </div>
    <div class="filters">${controls}</div>
    ${s.trade?button('clear-trade',s.trade,'close','trade-active'):''}
    <div class="tabs" role="group" aria-label="Issue status">
      ${[['all','All',all.length],['current','Current',all.length-needsReview],['review','Needs review',needsReview]].map(
        ([key,name,count])=>`<button data-action="filter" data-value="${key}" ${pressed(s.filter===key)}>${name} <span>${count}</span></button>`
      ).join('')}
    </div>
    <div class="cards">${rows.map(({e,decision,original,history})=>`
      <button data-issue="${e.id}" data-action="issue" class="card" aria-current="${e.id===v.selected?.e.id}">
        <span class="card-meta"><span class="code">${shortId(e.id)}</span> ${chip(decision.code,!v.item?.latest)}</span>
        <strong>${h(e.title)}</strong><span class="excerpt">${h(e.text)}</span>
        <span class="caption">${h(e.trade)} · Rev ${h(original.revision)}
          ${history.length>1?`<span class="replies">${icon('history',15)}${history.length}</span>`:''}
        </span>
      </button>`).join('')||`<div class="blank"><p>No matching issues.</p>${button('clear','Clear filters')}</div>`}
    </div>
    <div class="footnote">${icon('archive',17)}Fictional pilot · Review only</div>
  </aside>`;
}

function markers(v,guided) {
  if (!v.view || !v.location) return '';
  const items=guided || v.evidence || v.mode==='camera'?[{e:v.selected.e,decision:v.decision}]:v.rows;
  return items.map(({e,decision})=>{
    if (decision.code!=='current') return '';
    const pos=v.view.position(decision.location);
    if (!visible(pos,v.view)) return '';
    const [x,y]=pos;
    return `<button class="marker" data-pin="${e.id}" aria-current="${e.id===v.selected?.e.id}"
      data-action="mark" data-issue-ref="${e.id}" aria-label="${shortId(e.id)} · Open ${h(e.title)}"
      style="left:${x/v.view.width*100}%;top:${y/v.view.height*100}%"><span>${e.id.length>3?'●':e.id}</span></button>`;
  }).join('');
}

function art(v,guided) {
  if (!v.view) return `<div class="blank"><strong>Source unavailable</strong><p>Open the original evidence or export the report for engineering.</p></div>`;
  const {view,source,location}=v;
  const photo=source.kind==='photo'&&v.packet.media.find(m=>m.id===source.image);
  const desc=[v.item.name,'revision '+source.revision,photo?.caption,location?.description??'No active location']
    .filter(Boolean).join('. ');
  const off=location && !visible(view.position(location),view);
  return `<div class="canvas ${source.kind} ${v.mode}" id="canvas">
    <div class="picture" style="--ratio:${view.width/view.height}">
      ${illustration(view,desc,location,false)}${markers(v,guided)}
    </div>
    ${off?'<strong class="offscreen">The mark is outside this view. Open the plan.</strong>':''}
  </div>`;
}

function stage(v,s) {
  const {source,selected,mode}=v;
  const menu=s.client?`<div class="client-nav">
    <label>Issue <select id="card-select" aria-label="Choose issue">${options(v.rows.map(x=>[x.e.id,x.e.title]),selected?.e.id)}</select></label>
    ${button('choose','Find issue','search','link')}${v.canMark?button('add','Add issue','plus','primary'):''}
    </div>`:`<div class="mobile-nav">${button('list','Issues ('+v.all.length+')','details')}
    ${v.canMark?button('add','Add issue','plus','primary'):''}</div>`;
  const controls=source?.kind==='room'?`<div class="switch modes" role="group" aria-label="View mode">
      ${button('overview','Room','box','',pressed(mode==='overview'))}
      ${button('plan','Plan','plan','',pressed(mode==='plan'))}
      ${button('camera','Saved view','camera','',pressed(mode==='camera')+(!v.saved?' disabled aria-description="Requires a confirmed location on this revision"':''))}
    </div>`:`<strong>${source?.kind==='sheet'?'Sheet '+source.page+' · '+source.rotation+'°':source?.kind==='photo'?'Synthetic field photo':'Evidence only'}</strong>`;
  return `<section class="stage" aria-label="Review view">
    ${menu}
    ${v.available&&!v.canMark?'<div class="system-warning">The local record differs from this source. Marking is disabled. Save the existing review for comparison.</div>':''}
    <div class="tools">${controls}${v.view?iconButton('enlarge','Enlarge view','reset'):''}</div>
    ${v.evidence||v.item&&!v.item.latest?`<div class="original-bar">
      <span>${v.evidence?.kind==='issue'?'Original evidence':'Historical view'} · Rev ${h(source?.revision??'unavailable')}</span>
      ${button('latest','Back to current','history','link')}</div>`:''}
    ${art(v,s.client)}
    <div class="stage-bottom"><span>${v.source?.kind==='room'?'6 × 4 × 3 m · Z up':v.source?.kind==='sheet'?'Page pixels · Do not scale':'Image pixels'}</span>
      ${v.location?`<span class="position">${icon('focus',16)}${positionText(v.location,s.units)}</span>`:
        `<span>${selected?'Selected mark withheld':'No selection'}</span>`}
    </div>
  </section>`;
}

function evidenceImages(packet,event) {
  return event.attachments.map(id=>{
    const m=packet.media.find(m=>m.id===id);
    return `<button class="thumbnail" data-action="image" data-id="${id}">
      <img src="data:${m.type};base64,${m.data}" alt=""/><span>${h(m.caption)}</span>${icon('zoom',18)}</button>`;
  }).join('');
}

export function timeline(v) {
  const verbs={issue:'Recorded',reply:'Replied',hold:'Left on hold',receipt:'Received',relocate:'Confirmed location'};
  return v.selected.history.map(e=>{
    const source=v.sources.get(e.source);
    return `<article class="event">
      <span class="event-dot"></span>
      <b>${verbs[e.kind]}${source?' · Rev '+h(source.revision):''}</b>
      <div class="caption">${h(e.author)} · ${h(e.trade)}<br>${when(e.at)}</div>
      ${e.kind==='receipt'?`<p>Receipt for ${e.targets.map(k=>shortId(v.review.receiptTarget(k))).join(', ')}</p>`:`<p>${h(e.text??e.reason)}</p>`}
      ${e.location?`<p class="caption">${h(e.location.description)}</p>
        ${button('observation','View '+(e.kind==='issue'?'original':'location'),'pin','link','data-id="'+e.id+'"')}`:''}
      ${e.attachments?evidenceImages(v.packet,e):''}
      <details><summary>Record details</summary>
        <pre>${h(JSON.stringify({event:e,source},null,2))}</pre></details>
    </article>`;
  }).join('');
}

function position(v,s) {
  const {location,decision,source}=v;
  if (!location) return `<div class="notice">
    <strong>${icon('alert',17)}Location needs confirmation</strong>
    <p>${h(reasons[decision.code])} No mark was placed for this issue.</p>
    <span>${h(v.selected.e.location.description)}</span>
    </div>`;
  return `<div class="location">
    <span class="eyebrow">${icon('pin',16)} ${v.observation?.kind==='relocate'?'Confirmed location':'Marked location'}</span>
    <p>${h(location.description)}</p>
    ${source.kind==='room'?`<details><summary>Coordinates &amp; camera</summary>
      <label class="units">Units <select id="units" aria-label="Display units">${options([['mm','mm'],['cm','cm'],['m','m']],s.units)}</select></label>
      <dl class="vectors"><dt>Mark</dt><dd>${positionText(location,s.units)}</dd>
      <dt>Eye</dt><dd>${xyz(location.eye_mm,s.units)}</dd>
      <dt>Direction</dt><dd>${location.direction.join(', ')}</dd><dt>Up</dt><dd>${location.up.join(', ')}</dd>
      <dt>Projection</dt><dd>${location.projection.kind==='perspective'?location.projection.fov+'° vertical':location.projection.height_mm+' mm high'}</dd>
      <dt>Aspect</dt><dd>${location.projection.aspect.toFixed(3)}</dd></dl>
    </details>`:`<span class="caption">${positionText(location,s.units)} · top-left origin</span>`}
  </div>`;
}

function inspector(v,s) {
  if (!v.selected) return `<aside class="inspector blank"><p>Select an issue or add a comment to this revision.</p></aside>`;
  const {e,original,history}=v.selected;
  const newest=history.findLast(row=>row.kind==='reply');
  const canConfirm=!s.client && !v.evidence && v.item?.latest && v.canMark && v.source.id===original.id;
  const canCompare=v.latest && e.source!==v.latest.source.key;
  const receipts=v.receivable.length>0;
  return `<aside class="inspector" aria-label="Selected issue">
    <div class="heading">
      <span class="card-meta"><span class="code" title="${e.id}">${shortId(e.id)}</span>${v.evidence?
        '<span class="chip attention">History</span>':chip(v.decision.code,!v.item?.latest)}</span>
      <h2 tabindex="-1" id="issue-title">${h(e.title)}</h2>
      <div class="caption">${h(e.trade)} · ${h(original.id)} · Recorded on revision ${h(original.revision)}</div>
    </div>
    <div class="message">
      <div class="by"><span class="avatar">${h(e.author.slice(0,1).toUpperCase())}</span>
        <div><strong>${h(e.author)}</strong><div class="caption">${when(e.at)}</div></div></div>
      <p class="quote">${h(e.text)}</p>${evidenceImages(v.packet,e)}
    </div>
    ${position(v,s)}
    <div class="issue-actions">
      ${!v.evidence && (!v.location||v.observation?.kind!=='issue')?button('original','Open original','history'):''}
      ${canCompare?button('compare','Compare revisions','compare'):''}
      ${canConfirm&&!v.location?button('relocate','Confirm new location','pin','primary'):''}
      ${canConfirm&&!v.location&&v.decision.code!=='on_hold'?button('hold','Keep unresolved','','link'):''}
    </div>
    ${newest?`<div class="response"><b>${h(newest.author)}</b><p>${h(newest.text)}</p>${evidenceImages(v.packet,newest)}</div>`:''}
    <div class="issue-actions">
      ${button('reply','Add reply','reply',!v.location&&canConfirm?'':'primary')}
      ${button('history','History ('+history.length+')','history')}
    </div>
    ${!s.client?`<details class="more"><summary>More actions</summary>
      <div class="issue-actions">
        ${canConfirm&&v.location?button('relocate','Confirm new location','pin')+button('hold','Keep unresolved','alert'):''}
        ${receipts?button('receipt','Acknowledge receipt','check'):''}
      </div></details>`:''}
    <p class="fine">Review only. Comments and location checks do not approve changes or release a revision.</p>
  </aside>`;
}

export function render(v,s,storage) {
  return bar(v,s,storage)+`<main class="workspace ${s.client?'guided':''}">${s.client?'':queue(v,s)}${stage(v,s)}${inspector(v,s)}</main>`;
}
