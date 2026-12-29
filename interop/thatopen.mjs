import * as OBC from '@thatopen/components';
import * as THREE from 'three';

const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
function encode(bytes) {
  const parts=[];
  for (let i=0;i<bytes.length;i+=8192) parts.push(String.fromCharCode(...bytes.subarray(i,i+8192)));
  return btoa(parts.join(''));
}

window.openTopics=async(data,sequence)=>{
  const components=new OBC.Components();
  const world=components.get(OBC.Worlds).create();
  world.scene=new OBC.SimpleScene(components);
  world.renderer=new OBC.SimpleRenderer(components,document.getElementById('stage'));
  world.camera=new OBC.OrthoPerspectiveCamera(components);
  components.init();
  const topics=components.get(OBC.BCFTopics),views=components.get(OBC.Viewpoints);
  views.world=world;
  topics.setup({version:'3',author:'review@example.invalid',schemaCompliantExport:true});
  await topics.load(Uint8Array.from(atob(data),c=>c.charCodeAt(0)));
  const output={topics:[],measurements:[],json:{}};
  const go=async v=>{
    const start=performance.now();
    await v.go({transition:false,applyClippings:false,applyVisibility:false});
    await frame();
    const cam=world.camera.three;
    return {elapsed:performance.now()-start,eye:cam.getWorldPosition(new THREE.Vector3()).toArray(),
      direction:cam.getWorldDirection(new THREE.Vector3()).toArray(),
      up:new THREE.Vector3(0,1,0).applyQuaternion(cam.quaternion).toArray(),fov:cam.fov,aspect:cam.aspect};
  };
  for(const t of topics.list.values()) {
    const keys=[...t.viewpoints];
    output.topics.push({guid:t.guid,title:t.title,views:keys,comments:[...t.comments.values()].map(c=>c.comment)});
  }
  for(const topicId of sequence) {
    const topic=topics.list.get(topicId);
    const view=views.list.get([...topic.viewpoints][0]);
    if(!view) throw new Error('Missing linked viewpoint '+topicId);
    output.measurements.push({topicId,...await go(view)});
    if (!output.json[topicId]) {
      const json={};
      for (const compliant of [false,true]) {
        views.config.bcfCompliantJSON=compliant;
        const obj=view.toJSON();
        delete obj.snapshot;
        json[compliant?'standard':'control']=structuredClone(obj);
      }
      output.json[topicId]=json;
    }
  }
  output.file=encode(new Uint8Array(await (await topics.export()).arrayBuffer()));
  window.applyReturned=async object=>{
    const viewpoint=new OBC.Viewpoint(components,{...object,format_version:OBC.Viewpoint.jsonFormatVersion});
    viewpoint.world=world;
    return go(viewpoint);
  };
  return output;
};
