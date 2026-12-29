import { displaySize, fromDisplay, toDisplay } from '../src/location.mjs';
import { roomProjection, planProjection, cameraProjection } from './projection.mjs';
import { roomScene } from './room-scene.mjs';
import { planScene, sheetScene } from './drawings.mjs';

export const escape=value=>String(value).replace(/[<>&"']/g,c=>({
  '<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'
})[c]);

export function scene(item,mode,location,image) {
  const {source,geometry}=item;
  if (source.kind==='room') {
    const saved=mode==='camera', plan=mode==='plan';
    const projection=saved?cameraProjection(location):plan?planProjection():roomProjection();
    const body=plan?planScene(geometry):roomScene(projection,geometry,saved?location.eye_mm:null);
    return {...projection,body,position:loc=>projection.screen(loc.pin_mm),
      background:saved?'#ebeeeb':'none'};
  }
  const [width,height]=displaySize(source);
  const body=source.kind==='sheet'?sheetScene(item):
    `<image width="${width}" height="${height}" href="data:${image.type};base64,${image.data}"/>`;
  function region({region:[x,y,w,h]}) {
    const [x1,y1]=toDisplay(source,[x,y]),[x2,y2]=toDisplay(source,[x+w,y+h]);
    return [Math.min(x1,x2),Math.min(y1,y2),Math.abs(x1-x2),Math.abs(y1-y2)];
  }
  return {width,height,body,background:'#fff',region,position:loc=>toDisplay(source,loc.point),
    pick:point=>fromDisplay(source,point).map(Math.round)};
}

export function visible(point,{width,height}) {
  return point && point[0]>=0 && point[0]<=width && point[1]>=0 && point[1]<=height;
}

export function illustration(view,description,location,showPin=true) {
  const {width,height,body,background}=view;
  const point=showPin && location && view.position(location);
  let pin='',area='';
  if (location?.region) {
    const [x,y,w,h]=view.region(location);
    const rect=`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" vector-effect="non-scaling-stroke"`;
    area=rect+' stroke="#ae461e" stroke-width="4"/>'+rect+' stroke="white" stroke-width="2" stroke-dasharray="5 4"/>';
  }
  if (visible(point,view)) {
    const [x,y]=point;
    const r=Math.min(width,height)/36;
    pin=`<g stroke="white" stroke-width="${r*.22}">
      <circle cx="${x}" cy="${y}" r="${r}" fill="#ae461e"/>
      <circle cx="${x}" cy="${y}" r="${r*.25}" fill="#fff"/></g>`;
  }
  return `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"
    role="img" aria-label="${escape(description)}" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" fill="${background}"/>${body}${area}${pin}</svg>`;
}

export async function pngSnapshot(svg,width,height) {
  const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
  try {
    const img=new Image();
    img.src=url;
    await img.decode();
    const canvas=document.createElement('canvas');
    canvas.width=Math.round(width); canvas.height=Math.round(height);
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#faf9f5';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if (!blob) throw new Error('The browser could not save the image');
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}
