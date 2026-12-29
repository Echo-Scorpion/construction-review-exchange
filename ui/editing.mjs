import { createImage, MAX_IMAGE } from '../src/index.mjs';
import { latestOnly } from './workspace.mjs';
import { tasks, editor, eventFor, feature, moveCoordinate, pickerView } from './forms.mjs';
import { trusted } from './state.mjs';
import { scene, illustration, pngSnapshot } from './scene.mjs';
import { assessObservation } from '../src/location.mjs';
import { download } from './dialogs.mjs';

async function markedSnapshot(event,item,packet) {
  const {source}=item;
  const {location}=assessObservation(event,source,source);
  if (!location) throw new Error('Only a checked mark can have a snapshot.');
  const image=packet.media.find(m=>m.id===source.image);
  const view=scene(item,source.kind==='room'?'camera':'overview',location,image);
  const caption=('Marked view · '+source.id+' · Rev '+source.revision+' · '+location.description)
    .slice(0,600).toWellFormed();
  const pixels=await pngSnapshot(illustration(view,caption,location),view.width,view.height);
  return createImage({id:'S-'+event.id,type:'image/png',at:event.at,author:event.author,caption},pixels);
}

export function edit(draft,{v,workspace,show,announce,finish,temporary,countDrafts}) {
  const item=trusted(v.catalog,draft.source);
  const area=show(tasks[draft.kind],editor(draft,v,item),'editing');
  const form=area.querySelector('form');
  const field=name=>form.elements.namedItem(name);
  const state=form.querySelector('#draft-state');
  const send=form.querySelector('[type=submit]');
  const recovery=form.querySelector('[data-action=recovery]');
  form.querySelector('.dialog-footer').prepend(area.parentElement.querySelector('#result'));
  const hasLocation=!!field('feature');
  const latestPhoto=latestOnly();
  const locked=send.disabled;
  let busy=false,reading=false,revision=0,selection=0;
  let saved=Promise.resolve();

  function capture() {
    for (const key in draft.fields) if (field(key)) draft.fields[key]=field(key).value;
    if (field('snapshot')) draft.snapshot=field('snapshot').checked && draft.fields.feature!=='text';
  }
  function backup() {
    const generation=++revision;
    const copy=structuredClone(draft);
    state.textContent='Saving draft…';
    saved=saved.then(()=>workspace.keepDraft(copy)).then(()=>{
      if (generation===revision) state.textContent=temporary?'Draft in memory':'Draft saved';
    }).catch(()=>{
      if (generation===revision) state.textContent='Draft in memory only. Keep this window open.';
    }).finally(()=>{if (!form.isConnected && generation===revision) void countDrafts()});
  }
  function preview() {
    field('checked').checked=false;
    const {svg,camera}=pickerView(draft,item,v.packet);
    form.querySelector('#picker').innerHTML=svg;
    form.querySelector('#preview-camera').innerHTML=camera;
    form.querySelector('#coordinate-entry').hidden=draft.fields.feature==='text';
    if (field('snapshot') && draft.fields.feature==='text') field('snapshot').checked=false;
  }
  function setInputs() {
    for (const key of ['feature','x','y','z','description']) {
      if (field(key)) field(key).value=draft.fields[key];
    }
  }
  form.addEventListener('input',e=>{
    if (busy || e.target.type==='file') return;
    recovery.hidden=true;
    const name=e.target.name;
    if (name==='feature') {
      feature(draft,item,e.target.value);
      setInputs();
    }
    if (['x','y','z'].includes(name)) {
      moveCoordinate(draft,name,e.target.value);
      field('feature').value='manual';
      field('description').value=draft.fields.description;
    }
    capture();
    if (hasLocation && ['x','y','z','description','feature'].includes(name)) preview();
    backup();
  });
  form.querySelector('#picker')?.addEventListener('click',e=>{
    recovery.hidden=true;
    const svg=form.querySelector('#picker svg');
    const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    const {view}=pickerView(draft,item,v.packet);
    const [x,y]=view.pick([point.x,point.y],0);
    moveCoordinate(draft,'x',String(x));
    moveCoordinate(draft,'y',String(y));
    setInputs();
    preview();
    backup();
  });

  function presentPhoto(image) {
    recovery.hidden=true;
    draft.image=image;
    const container=form.querySelector('#attached');
    container.hidden=!image;
    field('caption').required=!!image;
    const img=container.querySelector('img');
    if (image) img.src='data:'+image.type+';base64,'+image.data;
    else {
      img.removeAttribute('src');
      form.querySelector('#attach').value='';
      field('caption').value='';
    }
    capture();
    backup();
  }
  form.querySelector('#attach')?.addEventListener('change',async e=>{
    const file=e.target.files[0];
    if (!file || busy || locked) return;
    const own=++selection;
    reading=true;send.disabled=true;
    try {
      await latestPhoto(async()=>{
        if (file.size>MAX_IMAGE || !['image/png','image/jpeg'].includes(file.type)) {
          throw new Error('Choose a JPEG or PNG up to 4 MiB.');
        }
        const bytes=new Uint8Array(await file.arrayBuffer());
        const image=await createImage({id:'P-'+crypto.randomUUID(),author:draft.fields.author,
          at:new Date().toISOString(),type:file.type,caption:'Draft photo'},bytes);
        const decoded=new Image();
        decoded.src='data:'+image.type+';base64,'+image.data;
        await decoded.decode();
        return image;
      },image=>{if (form.isConnected) presentPhoto(image)});
    } catch (error) {
      if (form.isConnected) {
        e.target.value='';
        announce(error.message+(draft.image?' Previous photo kept.':''),true);
      }
    } finally {
      if (selection===own) {reading=false;send.disabled=locked}
    }
  });
  form.querySelector('[data-action=remove-image]')?.addEventListener('click',()=>{
    if (busy || locked) return;
    ++selection;
    reading=false;
    send.disabled=false;
    latestPhoto(async()=>null,()=>presentPhoto(null));
  });
  form.querySelector('[data-action=discard]').addEventListener('click',async()=>{
    if (busy || reading) return;
    busy=true;
    try {
      await saved;
      await workspace.discard(draft.id);
      finish(null);
    } catch (error) {announce(error.message,true)}
    finally {busy=false}
  });
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if (busy || reading || locked) return;
    capture();
    busy=true;
    send.disabled=true;
    form.inert=true;
    try {
      const event=eventFor(draft,item,field('checked')?.checked);
      const images=draft.image?[{...draft.image,author:event.author,caption:draft.fields.caption}]:[];
      if (event.kind==='issue' && draft.snapshot) {
        const shot=await markedSnapshot(event,item,v.packet);
        images.push(shot);
        event.attachments.push(shot.id);
      }
      await saved;
      await workspace.act(event,images,draft.binding);
      finish(event);
    } catch (error) {
      if (error.recovery) {
        recovery.hidden=false;
        recovery.onclick=()=>{
          download('recovery-'+draft.id+'.review.json',error.recovery);
          announce('Check the download. Merge the recovery file before editing again. Your draft is still here.');
        };
        announce('Local save interrupted. Download this issue and its history, then merge the file on a working device.',true);
      } else announce('Could not save. '+error.message,true);
    } finally {
      busy=false;
      send.disabled=false;
      form.inert=false;
    }
  });
  return ()=>!busy && !reading;
}
