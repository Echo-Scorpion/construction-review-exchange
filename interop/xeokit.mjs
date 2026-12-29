import { Viewer, BCFViewpointsPlugin } from '../work/interop/xeokit-sdk.es.js';

const viewer=new Viewer({canvasId:'stage'});
const plugin=new BCFViewpointsPlugin(viewer);
const {camera}=viewer;
const xyz=a=>Array.from(a);
window.measureJSON=(data,explicit)=>{
  camera.worldAxis=explicit?[1,0,0,0,0,1,0,-1,0]:[1,0,0,0,1,0,0,0,1];
  plugin.setViewpoint(structuredClone(data),{immediate:true,rayCast:false});
  const pos=Object.values(viewer.scene.lineSets)[0]?.positions;
  const returned=plugin.getViewpoint({snapshot:false});
  return {eye:xyz(camera.eye),up:xyz(camera.up),look:xyz(camera.look),fov:camera.perspective.fov,
    positions:pos?xyz(pos):null,returned};
};
