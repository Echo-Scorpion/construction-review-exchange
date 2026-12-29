import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { compareBCF } from '../src/bcf.mjs';
import { launchBrowser } from '../scripts/browser-support.mjs';

const base='work/interop/';
const store=async(name,value)=>writeFile(base+name+'.json',JSON.stringify(value,null,2));
const scripts={};
for (const tool of ['thatopen','xeokit']) {
  const result=await build({entryPoints:['interop/'+tool+'.mjs'],bundle:true,minify:true,
    write:false,platform:'browser',format:'iife',target:'chrome130',external:['fs','path'],logLevel:'silent'});
  scripts[tool]=result.outputFiles[0].text;
}
const browser=await launchBrowser({graphics:true});
const errors=[],external=[];
const context=await browser.newContext({offline:true,viewport:{width:640,height:360}});
await context.route('**/*',route=>{external.push(route.request().url().split(':')[0]);return route.abort()});
async function viewer(tool) {
  const page=await context.newPage();
  page.on('pageerror',e=>{errors.push(String(e)); console.error(String(e).slice(0,250))});
  const tag=tool==='xeokit'?'canvas':'div';
  await page.setContent(`<!doctype html><html lang="en"><title>Receiver</title><style>
    body{margin:0}#stage{display:block;width:640px;height:360px}</style>
    <${tag} id="stage" width="640" height="360"></${tag}></html>`);
  await page.addScriptTag({content:scripts[tool]});
  return page;
}
const toThree=([x,y,z])=>[x,z,-y];
const vector=([x,y,z])=>({x,y,z});
function viewJSON(view) {
  return {guid:view.guid,perspective_camera:{camera_view_point:vector(view.eye),
    camera_direction:vector(view.direction),camera_up_vector:vector(view.up),
    field_of_view:view.fov,aspect_ratio:view.aspect},
    lines:view.lines.map(([a,b])=>({start_point:vector(a),end_point:vector(b)}))};
}
function delta(a,b) {
  assert.equal(a.length,b.length);
  return Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
}
function near(a,b) {
  if (Array.isArray(a)) assert.ok(delta(a,b)<1e-5,JSON.stringify({a,b}));
  else assert.ok(Math.abs(a-b)<1e-5,JSON.stringify({a,b}));
}
function confirmCamera(cam,view) {
  near(cam.eye,toThree(view.eye));
  near(cam.direction,toThree(view.direction));
  near(cam.up,toThree(view.up));
  near(cam.fov,view.fov);
  near(cam.aspect,view.aspect);
}

const results=[];
try {
  const second=await viewer('xeokit');
  for (const [i,name] of ['mixed','equivalent','equivalent','mixed'].entries()) {
    const page=await viewer('thatopen');
    const data=(await readFile(base+name+'.bcf')).toString('base64');
    const report=JSON.parse(await readFile(base+name+'.json'));
    const ids=['N1','N3'].map(id=>report.topics.find(t=>t.id===id).guid);
    const sequence=Array.from({length:12},(_,index)=>ids[index%2]);
    const {file,...reading}=await page.evaluate(args=>window.openTopics(...args),[data,sequence]);
    const bytes=Buffer.from(file,'base64');
    const prefix='run-'+(i+1);
    await writeFile(base+prefix+'.thatopen.bcf',bytes);
    const {changes}=await compareBCF(report,bytes);
    const run={name,...reading,changes,xeokit:{}};
    for (const id of ids) {
      const view=report.expected.topics.find(t=>t.guid===id).views[0];
      const {standard,control}=reading.json[id];
      const direct=viewJSON(view);
      const measure=(obj,axes=true)=>second.evaluate(args=>window.measureJSON(...args),[obj,axes]);
      const a=await measure(control);
      const b=await measure(standard);
      const c=await measure(direct,false);
      const d=await measure(direct);
      const back=await page.evaluate(obj=>window.applyReturned(obj),d.returned);
      run.xeokit[id]={control:a,standard:b,defaultAxes:c,explicitAxes:d,back};
    }
    await store(prefix,run);
    assert.equal(reading.topics.length,report.topics.length);
    for (const topic of reading.topics) {
      const source=report.expected.topics.find(t=>t.guid===topic.guid);
      assert.equal(topic.title,source.title);
      assert.deepEqual(topic.comments,source.comments.map(c=>c.text));
      assert.deepEqual(topic.views,source.views.map(v=>v.guid));
    }
    for (const record of reading.measurements) {
      const view=report.expected.topics.find(t=>t.guid===record.topicId).views[0];
      confirmCamera(record,view);
    }
    for (const id of ids) {
      const view=report.expected.topics.find(t=>t.guid===id).views[0];
      const {control,standard,defaultAxes,explicitAxes,back}=run.xeokit[id];
      assert.ok(delta(control.eye,view.eye)>1e-3,'Control must detect an unconverted eye');
      for (const measured of [standard,explicitAxes]) {
        near(measured.eye,view.eye); near(measured.up,view.up);
        const d=measured.look.map((x,k)=>x-measured.eye[k]);
        near(d.map(n=>n/Math.hypot(...d)),view.direction);
        near(measured.fov,view.fov);
      }
      near(explicitAxes.positions,[...view.pin,...view.pin]);
      assert.ok(delta(defaultAxes.positions,[...toThree(view.pin),...toThree(view.pin)])>1e-3);
      confirmCamera(back,view);
    }
    const times=reading.measurements.map(r=>r.elapsed).sort((a,b)=>a-b);
    results.push({name,min:times[0],median:(times[5]+times[6])/2,max:times[11],
      ms:times,changes:changes.map(c=>c.field)});
    console.log('Receiver run',i+1,name,'12 camera checks,',changes.length,'reported field differences');
    await page.close();
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
  await store('viewers',{browser:browser.version(),results});
} finally {await browser.close()}
