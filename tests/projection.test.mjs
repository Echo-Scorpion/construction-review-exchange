import test from 'node:test';
import assert from 'node:assert/strict';
import { cameraProjection, roomProjection, planProjection } from '../ui/projection.mjs';
import { scene, illustration } from '../ui/scene.mjs';

const camera={eye_mm:[1000,1000,1500],direction:[0,1,0],up:[0,0,1],
  projection:{kind:'perspective',aspect:2,fov:90}};
const point=(result,expected)=>{
  assert.ok(result.every((v,i)=>Math.abs(v-expected[i])<1e-7),JSON.stringify([result,expected]));
};
test('a 90° vertical field spans 2 m at 1 m distance, never mirrors or crops the picture',()=>{
  const p=cameraProjection(camera);
  assert.equal(p.width,2*p.height);
  point(p.screen([1000,2000,1500]),[p.width/2,p.height/2]);
  point(p.screen([3000,2000,2500]),[p.width,0]);
  point(p.screen([-1000,2000,500]),[0,p.height]);
  assert.equal(p.screen([1000,0,1500]),null);
  assert.equal(p.screen([1000,1000,1500]),null);
  const clipped=p.clip([[0,0,0],[1000,0,0],[1000,2000,0],[0,2000,0]]);
  assert.equal(clipped.length,4);
  assert.ok(clipped.every(x=>p.screen(x).every(Number.isFinite)));
});
test('the rectangle, its interior pin and the enlarged view follow the same rotated crop',()=>{
  const geometry={hole:[630,310],datum:285};
  const source={kind:'sheet',id:'D-104',rotation:90,revision:'X',page:1,
    size:[1000,700],crop:[55,35,890,600]};
  const view=scene({source,geometry},'overview');
  const location={point:[630,310],region:[600,280,80,100]};
  // A 90-degree rotation sends the bottom-left corner to the new top-left.
  assert.deepEqual(view.position(location),[325,575]);
  assert.deepEqual(view.region(location),[255,545,100,80]);
  const svg=illustration(view,'Test',location);
  assert.match(svg,/<rect x="255" y="545" width="100" height="80"/);
  assert.match(svg,/<circle cx="325" cy="575"/);
});
test('orthographic scale is independent of distance and a rolled camera respects up',()=>{
  const p=cameraProjection({...camera,projection:{kind:'orthographic',height_mm:2000,aspect:1}});
  point(p.screen([1200,2000,1700]),p.screen([1200,5000,1700]));
  const q=cameraProjection({...camera,up:[1,0,0]});
  point(q.screen([2000,2000,1500]),[q.width/2,0]);
});
test('plan targets invert to the original footprint, with an independent height',()=>{
  for (const xyz of [[0,0,0],[6000,4000,3000],[2890,1280,1800]]) {
    const plan=planProjection();
    point(plan.pick(plan.screen(xyz),xyz[2]),xyz);
    const room=roomProjection();
    assert.ok(room.screen(xyz).every(Number.isFinite));
  }
});
