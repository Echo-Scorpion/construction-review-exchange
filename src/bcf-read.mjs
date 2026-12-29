import { unzipSync } from 'fflate';
import { DOMParser } from '@xmldom/xmldom';
import { MAX_FILE, imageSize, sha256 } from './file.mjs';
import { requireThat } from './schema.mjs';

const guidPattern=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const unique=(keys,key)=>{
  requireThat(!keys.has(key),'Duplicate BCF identity '+key);
  keys.add(key);
};
const fail=message=>{throw new TypeError(message)};
const guid=node=>{
  const id=node?.getAttribute('Guid');
  requireThat(guidPattern.test(id),'Missing or invalid BCF GUID');
  return id.toLowerCase();
};
const text=node=>node?.textContent??null;
const children=(parent,name)=>Array.from(parent?.childNodes??[])
  .filter(n=>n.nodeType===1 && (!name || n.nodeName===name));
function one(parent,name) {
  const found=children(parent,name);
  requireThat(found.length<=1,'Repeated BCF field '+name);
  return found[0];
}
function field(parent,name) {
  const node=one(parent,name);
  requireThat(children(node).length===0,'Unexpected nested XML in '+name);
  return text(node);
}
function number(parent,name) {
  const value=field(parent,name);
  if (value===null) return null;
  requireThat(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?$/.test(value.trim()) &&
    Number.isFinite(Number(value)),'Invalid BCF number '+name);
  return Number(value);
}
function vector(parent,key) {
  const item=one(parent,key);
  return item?['X','Y','Z'].map(name=>number(item,name)):null;
}

// Only the fields explicitly understood by the receiving profile are consumed.
// Everything else is enumerated, including unrecognised XML attributes.
const allowed={
  Version:'@VersionId', ProjectInfo:'Project', Project:'@ProjectId Name',
  Extensions:'TopicTypes TopicStatuses TopicLabels Users', TopicTypes:'TopicType',
  TopicStatuses:'TopicStatus',TopicLabels:'TopicLabel',Users:'User',
  Markup:'Header Topic',Header:'Files',Files:'File',File:'@IsExternal Filename Reference',
  Topic:'@Guid @TopicStatus @TopicType ReferenceLinks Title Labels CreationDate CreationAuthor Description Comments Viewpoints',
  ReferenceLinks:'ReferenceLink',Labels:'Label',Comments:'Comment',
  Comment:'@Guid Date Author Comment Viewpoint ModifiedDate ModifiedAuthor',
  Viewpoints:'ViewPoint',ViewPoint:'@Guid Viewpoint Snapshot Index',Viewpoint:'@Guid',
  VisualizationInfo:'@Guid OrthogonalCamera PerspectiveCamera Lines',
  PerspectiveCamera:'CameraViewPoint CameraDirection CameraUpVector FieldOfView AspectRatio',
  OrthogonalCamera:'CameraViewPoint CameraDirection CameraUpVector ViewToWorldScale AspectRatio',
  CameraViewPoint:'X Y Z',CameraDirection:'X Y Z',CameraUpVector:'X Y Z',
  Lines:'Line',Line:'StartPoint EndPoint',StartPoint:'X Y Z',EndPoint:'X Y Z'
};
function reportUnknown(root,path,unknown) {
  const stack=[[root,path,0]];
  let nodes=0;
  while (stack.length) {
    const [node,key,depth]=stack.pop();
    requireThat(++nodes<40000 && depth<48,'Too much XML structure');
    // Profile elements use the unqualified buildingSMART 3.0 schema.
    // A foreign default namespace silently changes every unprefixed name.
    requireThat(!node.namespaceURI || node.prefix,'Unsupported BCF namespace at '+key);
    const fields=new Set((Object.hasOwn(allowed,node.nodeName)?allowed[node.nodeName]:'').split(' '));
    for (const a of Array.from(node.attributes)) {
      if (!fields.has('@'+a.name) && a.name!=='xmlns' && !a.name.startsWith('xmlns:')) {
        unknown.add(key+'.@'+a.name);
      }
    }
    for (const child of children(node)) {
      const name=child.nodeName;
      if (!fields.has(name)) unknown.add(key+'.'+name);
      const identity=child.getAttribute('Guid');
      stack.push([child,key+'.'+name+(guidPattern.test(identity)?'.'+identity.toLowerCase():''),depth+1]);
    }
  }
}

function archive(bytes) {
  requireThat(bytes instanceof Uint8Array && bytes.byteLength<=MAX_FILE,'Expected a BCF archive up to 24 MiB');
  const paths=new Set();
  let total=0;
  const entries=unzipSync(bytes,{filter:({name,originalSize,size,compression})=>{
    requireThat(name && name.length<=400 && !name.startsWith('/') && !/[\\:\x00-\x1f]/.test(name)
      && !name.split('/').some(part=>part==='..'||part==='.'||part==='__proto__'),'Invalid BCF path');
    unique(paths,name.toLowerCase());
    requireThat((compression===0||compression===8) && paths.size<=1200 && size<=MAX_FILE &&
      originalSize<=8*1024*1024 && (total+=originalSize)<=40*1024*1024,'BCF extraction limit exceeded');
    return !name.endsWith('/');
  }});
  const used=new Set(),unknown=new Set();
  const has=path=>Object.hasOwn(entries,path);
  function get(path) {
    if (!has(path)) return null;
    used.add(path);
    return entries[path];
  }
  function xml(path,root) {
    const file=get(path);
    if (!file) return null;
    requireThat(file.length<=1024*1024,'Oversized BCF XML member');
    const data=new TextDecoder('utf-8',{fatal:true}).decode(file);
    requireThat(!/<!DOCTYPE|<!ENTITY/i.test(data),'Document declarations are unsupported');
    const doc=new DOMParser({onError:(level,message)=>fail('Invalid BCF XML '+message)})
      .parseFromString(data,'application/xml');
    const node=doc.documentElement;
    requireThat(node?.nodeName===root,'Expected '+root);
    reportUnknown(node,path,unknown);
    return node;
  }
  return {entries,get,xml,unknown,unused:()=>Object.keys(entries).filter(n=>!used.has(n))};
}

function local(folder,path) {
  if (!path) return null;
  requireThat(/^[\w .-]{1,180}$/.test(path) && !['.','..'].includes(path),'Invalid BCF member reference');
  return folder+path;
}

async function readView(archive,folder,entry) {
  const id=guid(entry);
  const name=field(entry,'Viewpoint'),image=field(entry,'Snapshot');
  const info=name?archive.xml(local(folder,name),'VisualizationInfo'):null;
  const bytes=image?archive.get(local(folder,image)):null;
  if (bytes) imageSize(bytes,/\.png$/i.test(image)?'image/png':'image/jpeg');
  const cameras=children(info).filter(n=>['PerspectiveCamera','OrthogonalCamera'].includes(n.nodeName));
  requireThat(cameras.length<=1,'Ambiguous BCF camera');
  const cam=cameras[0];
  const lines=children(one(info,'Lines'),'Line');
  const pairs=lines.map(n=>[vector(n,'StartPoint'),vector(n,'EndPoint')]);
  const [a,b]=pairs[0]??[];
  const pin=lines.length===1 && a && b && a.every((x,i)=>x!==null && x===b[i])?a:null;
  if (lines.length && !pin) archive.unknown.add(folder+'lines.unsupported');
  return {guid:id,visualization:info?guid(info):null,index:number(entry,'Index'),
    cameraFile:name,imageFile:image,
    camera:cam?.nodeName??null,eye:vector(cam,'CameraViewPoint'),direction:vector(cam,'CameraDirection'),
    up:vector(cam,'CameraUpVector'),fov:number(cam,'FieldOfView'),scale:number(cam,'ViewToWorldScale'),
    aspect:number(cam,'AspectRatio'),pin,lines:pairs,
    snapshot:bytes?await sha256(bytes):null,
    ...(image&&!bytes?{missingSnapshot:true}:{}),...(name&&!info?{missingView:true}:{})};
}

export async function readBCF(bytes) {
  const input=archive(bytes);
  const version=input.xml('bcf.version','Version');
  requireThat(version?.getAttribute('VersionId')==='3.0','Expected BCF XML 3.0');
  if (version.textContent) input.unknown.add('bcf.version.unexpected_content');
  const meta=one(input.xml('project.bcfp','ProjectInfo'),'Project');
  const ext=input.xml('extensions.xml','Extensions');
  const extensions={};
  for(const [group,label] of [['TopicTypes','TopicType'],['TopicStatuses','TopicStatus'],
    ['TopicLabels','TopicLabel'],['Users','User']]) {
    extensions[group]=children(one(ext,group),label).map(text).sort();
  }
  const topics=[],keys=new Set();
  for (const name of Object.keys(input.entries).sort()) {
    if (!/^[^/]+\/markup\.bcf$/.test(name)) continue;
    const folder=name.slice(0,-10);
    const markup=input.xml(name,'Markup'),t=one(markup,'Topic');
    const id=guid(t);
    unique(keys,id);
    if (folder.slice(0,-1).toLowerCase()!==id) input.unknown.add(folder+'folder_guid_mismatch');
    const files=children(one(one(markup,'Header'),'Files'),'File');
    const header=files.map(f=>({filename:field(f,'Filename'),reference:field(f,'Reference'),
      external:f.getAttribute('IsExternal')??'true'}));
    const comments=children(one(t,'Comments'),'Comment').map(c=>{
      const guidValue=guid(c),view=one(c,'Viewpoint');
      unique(keys,guidValue);
      const edits={};
      for (const [xml,key] of [['ModifiedDate','modifiedAt'],['ModifiedAuthor','modifiedAuthor']]) {
        const value=field(c,xml);
        if (value===null) continue;
        edits[key]=value;
        input.unknown.add('topics.'+id+'.comments.'+guidValue+'.'+key);
      }
      return {guid:guidValue,...edits,text:field(c,'Comment'),author:field(c,'Author'),at:field(c,'Date'),
        viewpoint:view?guid(view):null};
    });
    const views=[];
    for(const v of children(one(t,'Viewpoints'),'ViewPoint')) {
      const view=await readView(input,folder,v);
      unique(keys,view.guid);
      views.push(view);
    }
    topics.push({guid:id,header,reference:header[0]?.reference??null,
      referenceLinks:children(one(t,'ReferenceLinks'),'ReferenceLink').map(text).sort(),
      title:field(t,'Title'),description:field(t,'Description'),
      type:t.getAttribute('TopicType'),status:t.getAttribute('TopicStatus'),
      labels:children(one(t,'Labels'),'Label').map(text).sort(),
      author:field(t,'CreationAuthor'),at:field(t,'CreationDate'),comments,views});
  }
  requireThat(topics.length>0,'No BCF topics found');
  return {version:'3.0',project:meta?.getAttribute('ProjectId')??null,projectName:field(meta,'Name'),
    extensions,topics,unsupported:[...input.unknown,...input.unused()].sort()};
}
