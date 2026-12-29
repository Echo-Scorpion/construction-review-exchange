import { strToU8, zipSync } from 'fflate';
import { openReview, canonical } from './review.mjs';
import { sha256, MAX_FILE, imageSize } from './file.mjs';
import { requireThat } from './schema.mjs';
import { readBCF } from './bcf-read.mjs';
import { guid, projected, replyTag } from './comment-id.mjs';

export function issueBinding(packet,issue) {
  const source=packet.artifacts.find(x=>x.key===issue.source);
  const images=[...issue.attachments,source.image].filter(Boolean)
    .map(id=>{
      const {data,...record}=packet.media.find(m=>m.id===id);
      return record; // Includes the image digest, attribution and original caption.
    });
  return sha256(canonical([packet.project,source,issue,images]));
}
export const originalLink=binding=>'urn:review:original:sha256:'+binding;
function xml(value) {
  const s=String(value);
  requireThat(!/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/.test(s),'Text is outside XML 1.0');
  return s.replace(/[<>&"'\r]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;','\r':'&#13;'})[c]);
}
const tag=(name,value)=>`<${name}>${xml(value)}</${name}>`;
const pack=(name,content)=>`<${name}>${content}</${name}>`;
const document=body=>strToU8('<?xml version="1.0" encoding="UTF-8"?>\n'+body);
const vector=(name,v)=>pack(name,v.map((n,i)=>tag('XYZ'[i],n)).join(''));
const metres=v=>v.map(n=>n/1000);

function visualization(id,loc) {
  const cam=loc.projection;
  const perspective=cam.kind==='perspective';
  const projection=pack(perspective?'PerspectiveCamera':'OrthogonalCamera',
    vector('CameraViewPoint',metres(loc.eye_mm))+vector('CameraDirection',loc.direction)+
    vector('CameraUpVector',loc.up)+(perspective?tag('FieldOfView',cam.fov):
      tag('ViewToWorldScale',cam.height_mm/1000))+tag('AspectRatio',cam.aspect));
  const point=metres(loc.pin_mm);
  const mark=pack('Lines',pack('Line',vector('StartPoint',point)+vector('EndPoint',point)));
  return document(`<VisualizationInfo Guid="${id}">${projection}${mark}</VisualizationInfo>`);
}

function losses(history,observed,source,snapshot,sources) {
  const unsupported=['history.order','source.key','source.kind','source.content','source.fingerprint_verification'];
  const transformed=['issue.id → label and topic GUID','event.id → comment GUID','review only → Open',
    'original issue, source and image records → topic reference link digest',
    'source.id, revision, frame and fingerprint → external reference','issue.trade → topic label',
    'event.issue → enclosing topic','issue.title → topic title','event.author, at and text → comment'];
  for (const key of new Set(history.map(row=>row.source))) {
    if (!key || key===source.key) continue;
    const prefix='artifacts.'+key+'.';
    for (const name of Object.keys(sources.get(key))) {
      if (key===history[0].source && (name==='revision'||name==='id')) {
        transformed.push(prefix+name+' → topic description');
      } else unsupported.push(prefix+name);
    }
  }
  for (const row of history) {
    const path=row.id+'.';
    if (row.kind==='receipt') {
      unsupported.push(...Object.keys(row).map(key=>path+key));
      continue;
    }
    if (row.kind!=='issue') unsupported.push(path+'kind',path+'trade');
    if (row.parents) unsupported.push(path+'parents');
    if (row.confirmed) unsupported.push(path+'confirmed');
    for (const id of row.attachments??[]) unsupported.push(path+'attachments.'+id+'.*');
    if (row.kind==='hold'||row.kind==='relocate') transformed.push(path+'reason → comment text');
    if (!row.location) continue;
    if (row.id!==observed) {
      for (const key of Object.keys(row.location)) {
        if (!observed && key==='description' && row.kind==='issue') {
          transformed.push(path+'location.description → topic description');
        } else unsupported.push(path+'location.'+key);
      }
      if (row.kind!=='issue' || row.source!==source.key) unsupported.push(path+'source');
    } else {
      if (row.location.component) unsupported.push(path+'location.component');
      transformed.push(path+'pin and eye → metres',path+'pin → equal line endpoints',path+'description → topic description');
      unsupported.push(path+'location.unit');
      if (!snapshot) unsupported.push(path+'snapshot');
    }
  }
  if (source.kind==='room') unsupported.push('source.bounds_mm','source.origin_mm','source.components');
  if (source.kind==='sheet') unsupported.push('source.page','source.size','source.crop','source.rotation');
  if (source.kind==='photo') unsupported.push('source.image.*','source.size');
  return {unsupported,transformed};
}

function placement(decision,original,active) {
  if (original.kind!=='room') return 'unsupported_'+original.kind;
  if (decision.code!=='current') return decision.code;
  if (active.origin_mm.some(n=>n!==0)) return 'nonlocal_origin';
  return 'current';
}

export async function exportBCF(packet,active,{snapshot}={}) {
  // Freeze the source for the whole asynchronous export, including snapshots.
  packet=structuredClone(packet);
  active=structuredClone(active);
  const review=openReview(packet,active);
  requireThat(review.issues.length>0 && review.issues.length<=300,'Choose 1 to 300 BCF issues');
  const {project}=packet;
  const files=Object.create(null),topics=[],users=new Set(),labels=new Set();
  const sources=new Map(packet.artifacts.map(a=>[a.key,a]));
  let bytesSoFar=0;
  for(const id of review.issues) {
    const issue=review.original(id),history=review.history(id);
    const original=sources.get(issue.source);
    const decision=review.decision(id);
    const code=placement(decision,original,active);
    const observed=code==='current'?decision.event:null;
    const asset=observed?sources.get(history.find(e=>e.id===observed).source):original;
    const topic=guid(project,'topic',id);
    const folder=topic+'/';
    const reference=['urn','review',project,asset.id,encodeURIComponent(asset.revision),
      asset.frame,'sha256',asset.fingerprint].join(':');
    const filename=asset.id+'-rev-'+asset.revision;
    const header=pack('Header',pack('Files','<File IsExternal="true">'+
      tag('Filename',filename)+tag('Reference',reference)+'</File>'));
    const tags=['Issue '+id,'Source '+asset.id,'Revision '+asset.revision,issue.trade];
    for (const value of tags) labels.add(value);
    const display=observed?'Shown on revision '+asset.revision+'. '+decision.location.description:
      original.kind!=='room'?'BCF text only for this '+original.kind+'. Check the source revision and history. '+issue.location.description:
        'Location withheld ('+code+'). '+issue.location.description;
    const description='Review only. Original '+original.id+' revision '+original.revision+'. '+display;
    const viewpoint=observed?guid(project,'viewpoint',observed):null;
    let views='',png=null;
    if (viewpoint) {
      const name=viewpoint+'.bcfv';
      files[folder+name]=visualization(viewpoint,decision.location);
      let snapshotFile='';
      if (snapshot) {
        const data=await snapshot({id,event:observed,location:structuredClone(decision.location),
          source:structuredClone(asset)});
        if (data) {
          imageSize(data,'image/png');
          bytesSoFar+=data.length;
          requireThat(bytesSoFar<=MAX_FILE,'BCF snapshots exceed file limit');
          png=viewpoint+'.png';
          files[folder+png]=data.slice();
          snapshotFile=tag('Snapshot',png);
        }
      }
      views=pack('Viewpoints',`<ViewPoint Guid="${viewpoint}">${tag('Viewpoint',name)}${snapshotFile}<Index>1</Index></ViewPoint>`);
    }
    const comments=[],mapping=[];
    for(const row of history) {
      if (row.kind==='receipt') continue;
      const external=row.kind==='reply'?projected.exec(row.id):null;
      const comment=external?.[1]??guid(project,'comment',row.id);
      if (row.kind==='reply' && comment[14]==='8') {
        const role=replyTag(comment);
        tags.push(role);
        labels.add(role);
      }
      users.add(row.author);
      mapping.push({event:row.id,guid:comment});
      const link=row.id===observed?`<Viewpoint Guid="${viewpoint}"/>`:'';
      comments.push(`<Comment Guid="${comment}">${tag('Date',row.at)}${tag('Author',row.author)}${tag('Comment',row.text??row.reason)}${link}</Comment>`);
    }
    // Bind the exact original even when this projection contains only text or
    // depicts a successor. The header still references the displayed source.
    const binding=await issueBinding(packet,issue);
    const details=pack('ReferenceLinks',tag('ReferenceLink',originalLink(binding)))+
      tag('Title',issue.title)+pack('Labels',tags.map(t=>tag('Label',t)).join(''))+
      tag('CreationDate',issue.at)+tag('CreationAuthor',issue.author)+tag('Description',description);
    const topicBody=`<Topic Guid="${topic}" TopicType="Issue" TopicStatus="Open">${details}${pack('Comments',comments.join(''))}${views}</Topic>`;
    files[folder+'markup.bcf']=document(pack('Markup',header+topicBody));
    topics.push({id,guid:topic,code,source:asset.key,reference,viewpoint,observed,comments:mapping,
      binding,
      ...losses(history,observed,asset,png,sources)});
  }
  files['project.bcfp']=document(`<ProjectInfo><Project ProjectId="${xml(project)}">${tag('Name',project)}</Project></ProjectInfo>`);
  files['bcf.version']=document('<Version VersionId="3.0"/>');
  files['extensions.xml']=document(pack('Extensions',pack('TopicTypes',tag('TopicType','Issue'))+
    pack('TopicStatuses',tag('TopicStatus','Open'))+pack('TopicLabels',[...labels].sort().map(t=>tag('TopicLabel',t)).join(''))+
    pack('Users',[...users].sort().map(t=>tag('User',t)).join(''))));
  const bytes=zipSync(files,{level:6,mtime:new Date(2000,0,1)});
  const expected=await readBCF(bytes);
  requireThat(expected.unsupported.length===0,'BCF output contains unsupported XML');
  return {bytes,report:{format:'review-bcf/1',project,sha256:await sha256(bytes),topics,expected}};
}
