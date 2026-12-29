import { readFile } from 'node:fs/promises';
import { createImage, sha256 } from '../src/index.mjs';
import { canonical } from '../src/review.mjs';

const input=path=>readFile(new URL(path,import.meta.url));
const json=async path=>JSON.parse(await input(path));
const person=(author,trade,time)=>({author,trade,at:'2026-05-11T'+time+':00Z'});
const projection={kind:'perspective',fov:55,aspect:16/9};
const roomDetails={
  N1:['Wall shelf','Joinery','shelf','Shelf edge on the left wall panel, 1.5 m above the floor.'],
  N2:['Pendant light','Electrical','light','Pendant by the window, above the open floor.'],
  N3:['Door sign','Signage','sign','East side of the door on the back wall.']
};

async function fieldImage() {
  const bytes=await input('sleeve.jpg');
  return createImage({id:'photo-7',at:'2026-05-11T09:41:00Z',author:'Field team',type:'image/jpeg',
    caption:'Synthetic field photo. A metal pipe enters a concrete sleeve just left of an orange conduit.'},bytes);
}

// The demonstrator knows these exact versioned assets independently of any
// incoming file. New versions require new source records and fingerprints.
export async function buildPilot() {
  const {project,bounds_mm,axes}=await json('../examples/01-mixed-revisions/model.json');
  const {notes}=await json('../examples/01-mixed-revisions/notes.json');
  const image=await fieldImage();
  const catalog={};
  async function add(name,latest,identity,geometry) {
    const fingerprint=identity.kind==='photo'?image.sha256:
      await sha256(canonical({version:1,identity,geometry}));
    catalog[identity.key]={name,latest,source:{...identity,fingerprint},geometry};
  }
  for (const revision of ['01','02']) {
    const latest=revision==='02';
    await add('Room 7',latest,{kind:'room',id:'R-07',key:'room-'+revision,revision,frame:axes,
      origin_mm:[0,0,0],bounds_mm,components:['shelf','light','sign']},{
      shelf:[1000,3000,1500],light:latest?[4400,2600,2200]:[5000,3000,2000],sign:[3000,4000,1600]
    });
  }
  for (const revision of ['C','D']) {
    const latest=revision==='D';
    const base={kind:'sheet',frame:'PAGE_PX',revision,size:[1000,700],rotation:0};
    await add('Bracket detail',latest,{...base,id:'D-104',key:'bracket-'+revision,page:1,
      crop:latest?[55,35,890,600]:[0,0,1000,700]},
      {hole:latest?[630,310]:[470,310],datum:latest?285:205});
    await add('Service opening',latest,{...base,id:'M-204',key:'service-'+revision,page:2,
      crop:latest?[80,65,820,550]:[0,0,1000,700]},
      {sleeve:latest?[465,340]:[380,320],conduit:latest?655:555});
  }
  await add('Field photo',true,{kind:'photo',id:'F-07',key:'field-1',revision:'1',frame:'IMAGE_PX',
    size:[1536,1024],image:image.id},{});
  const events=notes.toSorted((a,b)=>a.id.localeCompare(b.id)).map((note,i)=>{
    const {id,revision,text,...coordinates}=note;
    const [title,trade,component,description]=roomDetails[id];
    return {kind:'issue',id,title,text,attachments:[],source:'room-'+revision,
      ...person('Client',trade,['09:10','08:25','09:15'][i]),
      location:{...coordinates,component,description,projection}};
  });
  events.push(
    {kind:'issue',id:'D1',source:'bracket-C',title:'Bracket position',
      text:'Could we move the upper bracket hole to the right?',attachments:[],
      ...person('Client','Steel','09:21'),location:{point:[470,310],
        description:'Upper mounting hole on the long leg of the bracket.'}},
    {kind:'issue',id:'M1',source:'service-C',title:'Sleeve clearance',
      text:'Check the sleeve against the conduit route before detailing.',attachments:[image.id],
      ...person('Contractor','Mechanical','09:45'),location:{point:[380,320],
        description:'Centre of the service sleeve in bay B.'}},
    {kind:'reply',id:'C-1',issue:'M1',text:'The orange conduit has its own route. Please compare the new detail.',
      attachments:[],...person('Engineer','Electrical','09:52')},
    {kind:'issue',id:'F1',source:'field-1',title:'Conduit by the sleeve',
      text:'Is there enough room to reach the sleeve from this side?',attachments:[],
      ...person('Field team','Electrical','10:02'),location:{point:[864,395],region:[675,300,310,220],
        description:'Right edge of the circular sleeve, next to the orange conduit.'}}
  );
  const packet={format:'review/1',project,artifacts:Object.values(catalog).map(c=>c.source),events,media:[image]};
  return {catalog,packet};
}
