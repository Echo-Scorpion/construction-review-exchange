import { evaluate } from './room.mjs';
import { requireThat } from './schema.mjs';

const sameVector=(a,b) => Array.isArray(b) && a.length===b.length && a.every((n,i)=>n===b[i]);
const inside=([x,y],[left,top,w,h])=>x>=left && y>=top && x<=left+w && y<=top+h;
const fits=([x,y,w,h],rect)=>w>0 && h>0 && inside([x,y],rect) && inside([x+w,y+h],rect);
const extent=a=>a.kind==='sheet'?a.crop:[0,0,...a.size];
const withheld=code=>({code});

export function checkSource(source, media) {
  if (source.kind==='room') {
    requireThat(new Set(source.components).size===source.components.length,'Duplicate component');
  } else if (source.kind==='sheet') {
    requireThat(fits(source.crop,[0,0,...source.size]),'Invalid page crop');
  } else {
    const photo=media.get(source.image);
    requireThat(photo && photo.sha256===source.fingerprint,'Missing or mismatched field image');
  }
}

// Coordinates refer to the uncropped page. Never store viewport pixels or assume
// the crop and rotation of one revision apply to another.
export function displaySize(source) {
  const [,,w,h]=extent(source);
  return source.rotation%180===90?[h,w]:[w,h];
}

export function toDisplay(source, [px,py]) {
  const [left,top,w,h]=extent(source);
  const x=px-left,y=py-top;
  switch(source.rotation) {
    case 90: return [h-y,x];
    case 180: return [w-x,h-y];
    case 270: return [y,w-x];
    default: return [x,y];
  }
}

export function fromDisplay(source,[x,y]) {
  const [left,top,w,h]=extent(source);
  switch(source.rotation) {
    case 90: return [left+y,top+h-x];
    case 180: return [left+w-x,top+h-y];
    case 270: return [left+w-y,top+x];
    default: return [left+x,top+y];
  }
}

function mismatch(source,active,location) {
  if (!active) return 'missing_artifact';
  if (active.id!==undefined && active.id!==source.id ||
      active.kind!==undefined && active.kind!==source.kind) return 'artifact_mismatch';
  if (active.revision!==source.revision) return active.revision==null?'missing_identity':'revision_mismatch';
  for (const key of ['id','kind','frame','fingerprint']) if (!active[key]) return 'missing_identity';
  if (source.frame!==active.frame) return 'frame_mismatch';
  if (source.fingerprint!==active.fingerprint) return 'content_mismatch';
  if (source.kind==='room') {
    if (!sameVector(source.origin_mm,active.origin_mm) ||
        !sameVector(source.bounds_mm,active.bounds_mm)) return 'frame_mismatch';
    if (location.component && (!source.components.includes(location.component)
      || !Array.isArray(active.components) || !active.components.includes(location.component))) {
      return 'component_missing';
    }
  } else {
    if (!sameVector(source.size,active.size)) return 'frame_mismatch';
    if (source.kind==='sheet') {
      if (source.page!==active.page) return 'page_mismatch';
      if (source.rotation!==active.rotation || !sameVector(source.crop,active.crop)) return 'frame_mismatch';
    }
  }
}

export function assessObservation(row,source,active) {
  const loc=row.location;
  const mismatchCode=mismatch(source,active,loc);
  if (mismatchCode) return withheld(mismatchCode);
  if (!loc.pin && !loc.point) return withheld('description_only');
  if (source.kind==='room') {
    if (!loc.pin) return withheld('location_mismatch');
    const {revision,bounds_mm,frame:axes}=source;
    const model={project:source.id,revision,bounds_mm,axes};
    const result=evaluate(model,{project:source.id,axes,notes:[
      {id:row.id,revision,text:row.text??row.reason,...loc}
    ]});
    if (!result.current.length) return withheld(result.quarantined[0].code);
    const {pin_mm,eye_mm,direction,up}=result.current[0];
    const {description,projection,component}=loc;
    return {code:'current',event:row.id,location:{pin_mm,eye_mm,direction,up,description,
      projection:structuredClone(projection),...(component?{component}:{})}};
  }
  if (!loc.point) return withheld('location_mismatch');
  const rect=extent(source);
  if (!inside(loc.point,rect) || loc.region && (!fits(loc.region,rect) || !inside(loc.point,loc.region))) {
    return withheld('out_of_bounds');
  }
  return {code:'current',event:row.id,location:structuredClone(loc)};
}
