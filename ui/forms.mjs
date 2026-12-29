import { locationFromDraft, names } from './state.mjs';
import { escape as h, illustration, scene } from './scene.mjs';
import { options } from './view.mjs';
import { assessObservation } from '../src/location.mjs';
import { canonical } from '../src/review.mjs';

const verbs={issue:'Save issue',relocate:'Save linked location',reply:'Save reply',
  hold:'Leave unresolved',receipt:'Record receipt'};
export const tasks={issue:'Add issue',relocate:'Confirm new location',reply:'Add reply',
  hold:'Keep unresolved',receipt:'Acknowledge receipt'};
const positioned=kind=>kind==='issue'||kind==='relocate';
const bySource={room:['shelf','light','sign'],sheet:['hole','sleeve'],photo:[]};

export function startDraft(kind,v,s) {
  if (positioned(kind)&&!v.canMark) throw new Error('The local source does not match the displayed revision.');
  const issue=kind==='issue'?null:v.selected.e;
  const draft={
    kind,id:(kind==='issue'?'I-':'A-')+crypto.randomUUID(),issue:issue?.id,
    source:positioned(kind)?v.source.key:issue.source,
    fields:{author:s.client?'Client':'Contractor',trade:issue?.trade??'General',
      title:'',text:'',reason:'',feature:'',description:'',x:'',y:'',z:'',caption:''}
  };
  if (positioned(kind)) draft.binding=canonical(v.source);
  if (kind==='relocate'||kind==='hold') draft.parents=v.review.heads(issue.id);
  if (kind==='receipt') {
    if (!v.receivable.length) throw new Error('There are no incoming entries to acknowledge.');
    draft.targets=[...v.receivable];
  }
  return draft;
}

export function feature(draft,item,key) {
  const coords=item.geometry[key];
  const f=draft.fields;
  if (f.description===names[f.feature] || !f.description.trim()) f.description=names[key]??'';
  f.feature=key;
  for (const [i,name] of ['x','y','z'].entries()) f[name]=String(coords?.[i]??'');
}

export function moveCoordinate(draft,key,value) {
  const f=draft.fields;
  if (f.description===names[f.feature]) f.description='';
  f.feature='manual';
  f[key]=value;
}

export function eventFor(draft,item,checked) {
  const {kind,id,source,issue,parents,targets,fields:f}=draft;
  const base={kind,id,author:f.author.trim(),trade:f.trade.trim(),at:draft.at??new Date().toISOString()};
  const comment={text:f.text,attachments:draft.image?[draft.image.id]:[]};
  if (kind==='reply') return {...base,issue,...comment};
  if (kind==='receipt') return {...base,issue,targets};
  if (kind==='hold') return {...base,issue,parents,reason:f.reason};
  if (!item || item.source.key!==source || draft.binding!==canonical(item.source)) {
    throw new Error('The source changed. Check the revision again.');
  }
  const location=locationFromDraft(item,draft);
  if (!location) throw new Error('Choose a feature, enter whole coordinates or mark the image.');
  if (!location.description) throw new Error('Describe this location.');
  if (kind==='relocate'||f.feature!=='text') {
    const result=assessObservation({id,location,text:''},item.source,item.source);
    if (result.code!=='current') throw new Error('Choose a point inside the displayed source.');
  }
  if (!checked) throw new Error('Check the location on the displayed revision first.');
  if (kind==='relocate') return {...base,issue,source,parents,location,confirmed:true,reason:f.reason};
  return {...base,source,location,title:f.title,...comment};
}

export function pickerView(draft,item,packet) {
  const {source}=item;
  const isRoom=source.kind==='room';
  const image=packet.media.find(m=>m.id===source.image);
  const view=scene(item,'plan',null,image);
  const loc=locationFromDraft(item,draft);
  const point=loc && draft.fields.feature!=='text' &&
    assessObservation({id:draft.id,location:loc,text:''},source,source).location;
  const svg=illustration(view,'Mark on revision '+source.revision,point);
  let camera='';
  if (point && isRoom) {
    const saved=scene(item,'camera',point);
    camera=`<details><summary>Preview saved view</summary>${illustration(saved,'View from the new eye',point)}</details>`;
  }
  return {view,svg,camera};
}

function locationForm(draft,item,packet) {
  const {source,geometry}=item;
  const room=source.kind==='room';
  const f=draft.fields;
  const list=[['','Choose or mark below'],...bySource[source.kind].filter(k=>geometry[k]).map(k=>[k,names[k]]),
    ['manual','Enter coordinates']];
  if (draft.kind==='issue') list.push(['text','Description only']);
  const {svg,camera}=pickerView(draft,item,packet);
  return `<fieldset class="point-entry">
    <legend>Location on ${h(source.id)} · Rev ${h(source.revision)}</legend>
    <label>Feature<select name="feature">${options(list,f.feature)}</select></label>
    <div id="coordinate-entry" ${f.feature==='text'?'hidden':''}>
      <div class="picker" id="picker">${svg}</div>
      <p class="caption">${room?'Tap the plan and enter height, or use X, Y and Z in mm. The origin is at the lower left.':
        'Tap the image or enter full-page pixels from the top left.'}</p>
      <div class="coords">${(room?['x','y','z']:['x','y']).map(key=>
        `<label>${key.toUpperCase()} (${room?'mm':'px'})<input type="number" step="1" inputmode="numeric" min="0"
          name="${key}" value="${h(f[key])}"></label>`).join('')}</div>
      <div id="preview-camera">${camera}</div>
      ${draft.kind==='issue'?`<label class="consent"><input type="checkbox" name="snapshot" ${draft.snapshot?'checked':''}>Include a marked snapshot</label>`:''}
    </div>
    <label>Describe the location<input name="description" maxlength="600" value="${h(f.description)}" required></label>
  </fieldset>`;
}

function receiptEntries(draft,v) {
  const targets=new Set(draft.targets);
  const entries=v.review.history(draft.issue).filter(row=>targets.has(row.id));
  const kinds={issue:'Issue',reply:'Reply',relocate:'Linked location',hold:'Hold'};
  return `<p>Record that you received ${entries.length} ${entries.length===1?'entry':'entries'}. Send the review file back to share this receipt. This does not approve a change.</p>
    <ul class="receipt-entries" aria-label="Entries in this receipt">${entries.map(row=>{
      const source=v.sources.get(row.source);
      const location=source?' · '+source.id+' · Rev '+source.revision:'';
      return `<li><b>${kinds[row.kind]} · ${h(row.author)}</b>
        <span class="caption">${h(row.id+location)}</span><p>${h(row.text??row.reason)}</p></li>`;
    }).join('')}</ul>`;
}

export function editor(draft,v,item) {
  const {kind,fields:f}=draft;
  const isComment=kind==='issue'||kind==='reply';
  const isPlace=positioned(kind) && !!item && v.canMark && draft.binding===canonical(item.source);
  const changed=positioned(kind)&&!isPlace;
  const outdated=!!draft.parents && canonical(draft.parents)!==canonical(v.review.heads(draft.issue));
  const recorded=v.packet.events.some(row=>row.id===draft.id);
  const incoming=new Set(v.receivable);
  const receiptChanged=kind==='receipt' && draft.targets.some(id=>!incoming.has(id));
  const stale=changed || outdated || recorded || receiptChanged;
  const original=draft.issue?v.review.original(draft.issue):null;
  const textLabel=kind==='relocate'?'Reason for this location':kind==='hold'?'Reason to keep unresolved':'Your comment';
  const field=isComment?'text':'reason';
  const trades=[...new Set(['General',...v.packet.events.map(e=>e.trade)])];
  return `<form id="editor">
    <div class="editor-fields">
    ${recorded?'<p class="notice">This entry ID is already in history. Compare your text before discarding this draft. Use a new entry for further changes.</p>':''}
    ${changed?'<p class="notice">The original source has changed. Copy your text and create a new review on the verified source. This draft cannot place a mark.</p>':''}
    ${outdated?'<p class="notice">Another reviewer changed this location. Copy your reason and start again after reviewing the new history.</p>':''}
    ${original && kind!=='receipt'?`<div class="context"><b>${h(original.title)}</b><p>${h(original.text)}</p></div>`:''}
    ${kind==='relocate'?`<p>Review the target on this revision. The original and any earlier positions will stay in history.</p>`:''}
    ${kind==='receipt'?`<h3>${h(original.title)}</h3>`+(receiptChanged?
      '<p class="notice">The entries awaiting receipt have changed. Discard this draft and check the history again.</p>':
      receiptEntries(draft,v)):''}
    <div class="two">
      <label>Reviewing as<select name="author">
        ${options(['Client','Contractor','Engineer','Field team'].map(x=>[x,x]),f.author)}</select></label>
      <label>Trade<input name="trade" list="trades" value="${h(f.trade)}" required maxlength="96"></label>
      <datalist id="trades">${options(trades.map(x=>[x,x]),'')}</datalist>
    </div>
    ${kind==='issue'?`<label>Short title<input name="title" value="${h(f.title)}" required maxlength="140"></label>`:''}
    ${kind!=='receipt'?`<label>${textLabel}<textarea name="${field}" rows="3" maxlength="4000" required>${h(f[field])}</textarea></label>`:''}
    ${isPlace && !stale?locationForm(draft,item,v.packet):''}
    ${isComment?`<details id="photo" ${draft.image?'open':''}><summary>Attach a permitted photo</summary>
      <p class="caption">Use fictional photos only. PNG or JPEG up to 4 MiB. The original bytes, including metadata, travel with the file.</p>
      <input type="file" id="attach" accept="image/png,image/jpeg" aria-label="Choose photo">
      <div id="attached" ${draft.image?'':'hidden'}>
        <img alt="Photo to attach" ${draft.image?'src="data:'+draft.image.type+';base64,'+draft.image.data+'"':''}>
        <label>Photo description<input name="caption" value="${h(f.caption)}" maxlength="600" ${draft.image?'required':''}></label>
        <button type="button" data-action="remove-image">Remove photo</button>
      </div></details>`:''}
    ${isPlace && !stale?`<label class="consent"><input type="checkbox" name="checked" required>I checked this location on revision ${h(item.source.revision)}</label>`:''}
    </div>
    <div class="dialog-footer">
      <button type="button" data-action="recovery" hidden>Download recovery file</button>
      <small id="draft-state" role="status"></small>
      <button type="button" data-action="discard">Discard</button><button type="submit" class="primary" ${stale?'disabled':''}>${verbs[kind]}</button>
    </div>
  </form>`;
}
