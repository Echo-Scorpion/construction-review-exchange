import { openReview } from '../src/index.mjs';
import { canonical } from '../src/review.mjs';
import { scene } from './scene.mjs';

export const reasons={
  revision_mismatch:'Recorded on a different revision.',
  artifact_mismatch:'The source is a different document or model.',
  missing_identity:'The source identity is incomplete.',
  missing_artifact:'This source is unavailable on this device.',
  content_mismatch:'The content differs under the same revision label.',
  component_missing:'The referenced component is missing.',
  frame_mismatch:'The origin, axes, dimensions, rotation or crop changed.',
  page_mismatch:'The page has changed.',
  out_of_bounds:'The mark or eye is outside the permitted area.',
  location_mismatch:'The mark belongs to another kind of source.',
  unknown_unit:'The unit is unsupported.',
  invalid_camera:'The camera direction and up vector are incompatible.',
  conflict:'Different locations were returned. Check each branch before choosing.',
  on_hold:'A reviewer left this issue unresolved.',
  description_only:'The author provided a description without a mark.'
};

export const startingState=()=>({
  asset:'R-07',key:null,issue:null,evidence:null,filter:'all',trade:'',search:'',
  mode:'overview',units:'mm',client:false,mobileList:false
});
export const currentItem=(catalog,id)=>Object.values(catalog).find(v=>v.source.id===id && v.latest);
export const describe=item=>item.source.kind==='room'?item.name:item.source.id+' · '+item.name;
export const trusted=(catalog,key)=>Object.hasOwn(catalog,key)?catalog[key]:null;
export const active=(packet,item)=>item?{...item.source,project:packet.project}:null;
export function xyz(point,unit) {
  const factor={mm:1,cm:10,m:1000}[unit];
  return point.map(n=>n/factor).join(', ')+' '+unit;
}
export const positionText=(loc,unit)=>loc.pin_mm?xyz(loc.pin_mm,unit):loc.point.join(', ')+' px';
export const shortId=id=>id.length>10?id.slice(0,8):id;

// A verified native delivery can fill in a projected reply's trade and
// attachments without adding an entry. Explain that change before merging.
export function mergeDescription(before,after) {
  const retained=new Set(after.events.map(e=>e.id));
  const matched=before.events.filter(row=>row.kind==='reply'&&!retained.has(row.id)).length;
  const count=after.events.length-before.events.length;
  const parts=[];
  if (count||!matched) parts.push(count+' new '+(count===1?'entry':'entries'));
  if (matched) parts.push(matched===1?'1 BCF reply matched to the original':matched+' BCF replies matched to their originals');
  return parts.join(' · ');
}

export function derive(packet,catalog,s,own=[]) {
  const latest=currentItem(catalog,s.asset);
  const item=s.key?trusted(catalog,s.key):latest;
  const source=item?.source;
  const review=openReview(packet,active(packet,item));
  const sources=new Map(packet.artifacts.map(a=>[a.key,a]));
  const assets=new Map(Object.values(catalog).filter(v=>v.latest).map(v=>[v.source.id,describe(v)]));
  const all=[];
  for (const e of packet.events) {
    if (e.kind!=='issue') continue;
    const original=sources.get(e.source);
    if (!assets.has(original.id)) assets.set(original.id,original.id+' · Unavailable');
    if (original.id!==s.asset) continue;
    const history=review.history(e.id);
    const decision=review.decision(e.id);
    const tags=[...new Set(history.map(r=>r.trade))];
    all.push({e,original,history,decision,tags});
  }
  const search=s.search.toLowerCase().trim();
  const rows=all.filter(({e,decision,tags,history})=>{
    if (s.filter==='review' && decision.code==='current') return false;
    if (s.filter==='current' && decision.code!=='current') return false;
    if (s.trade && !tags.includes(s.trade)) return false;
    return !search || [e.id,e.title,...history.flatMap(h=>[h.text,h.author,h.reason,h.location?.description,h.trade])]
      .some(value=>value?.toLowerCase().includes(search));
  });
  const selected=rows.find(x=>x.e.id===s.issue)??rows[0];
  const local=new Set(own);
  const receivable=selected?.history.filter(row=>row.kind!=='receipt'&&!local.has(row.id)&&
    !review.acknowledged(row.id)).map(e=>e.id)??[];
  const evidence=selected?.history.find(e=>e.id===s.evidence && e.source);
  const decision=evidence?review.observation(evidence.id):selected?.decision;
  const location=decision?.location;
  const saved=source?.kind==='room' && !!location;
  const mode=s.mode==='camera' && !saved?'overview':s.mode;
  const image=packet.media.find(m=>m.id===source?.image);
  const available=!!item && (source.kind!=='photo' || image?.sha256===source.fingerprint);
  const canMark=available && canonical(sources.get(source.key))===canonical(source);
  const view=available?scene(item,mode,location,image):null;
  const needsReview=all.filter(x=>x.decision.code!=='current').length;
  const observation=selected?.history.find(e=>e.id===decision?.event);
  return {packet,review,sources,all,assets,rows,needsReview,selected,receivable,item,latest,source,
    mode,saved,location,decision,evidence,observation,view,available,canMark,catalog};
}

export const names={shelf:'Wall shelf',sign:'Door sign',light:'Pendant light',hole:'Upper hole',sleeve:'Sleeve centre'};

export function roomLocation(pin,description,component) {
  // A new eye is declared with each new observation. It never reuses
  // a stale eye and is previewed from inside the room before confirmation.
  const [x,y,z]=pin;
  const direction=y>=2000?[0,1,0]:[0,-1,0];
  return {pin,eye:[x,y-2000*direction[1],z],unit:'mm',direction,up:[0,0,1],
    projection:{kind:'perspective',aspect:16/9,fov:55},description,...(component?{component}:{})};
}

export function locationFromDraft(item,draft) {
  const description=draft.fields.description.trim();
  if (draft.fields.feature==='text') return {description};
  const room=item.source.kind==='room';
  const xyz=(room?['x','y','z']:['x','y']).map(key=>{
    const value=draft.fields[key];
    return /^\d+$/.test(value?.trim()??'')?Number(value):NaN;
  });
  if (!xyz.every(Number.isSafeInteger)) return null;
  if (!room) return {point:xyz,description};
  const key=draft.fields.feature;
  const component=item.source.components.includes(key) &&
    item.geometry[key].every((v,i)=>v===xyz[i])?key:null;
  return roomLocation(xyz,description,component);
}
