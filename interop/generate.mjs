import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { build } from 'esbuild';
import { buildPilot } from '../pilot/fixtures.mjs';
import { append, selectIssues } from '../src/index.mjs';
import { exportBCF } from '../src/bcf.mjs';
import { launchBrowser } from '../scripts/browser-support.mjs';
import { scene, illustration } from '../ui/scene.mjs';

const dir='work/interop';
await mkdir(dir,{recursive:true});
const {packet,catalog}=await buildPilot();
const active={...catalog['room-02'].source,project:packet.project};
const room=selectIssues(packet,['N1','N2','N3']);
const equivalent=selectIssues(packet,['N1','N3']);
const notes=JSON.parse(await readFile('examples/05-equivalent-positions/notes.json','utf8')).notes;
for (const event of equivalent.events) {
  const {unit,pin,eye,up,direction}=notes.find(n=>n.id===event.id);
  Object.assign(event.location,{unit,pin,eye,up,direction});
}
const relocated=append(room,{kind:'relocate',id:'L1',issue:'N2',parents:['N2'],source:'room-02',
  reason:'Checked the current fixture.',author:'Contractor',trade:'Electrical',
  at:'2026-06-05T08:45:00Z',confirmed:true,location:{
    ...room.events[1].location,unit:'mm',pin:[4400,2600,2200],eye:[4400,600,2200]
  }});
const orthographic=selectIssues(room,['N1']);
orthographic.events[0].id='O1';
orthographic.events[0].location.projection={kind:'orthographic',height_mm:2250,aspect:16/9};
const browser=await launchBrowser();
try {
  const script=await build({entryPoints:['ui/scene.mjs'],write:false,bundle:true,
    format:'iife',globalName:'Scenes',platform:'browser',minify:true});
  const page=await browser.newPage({offline:true});
  await page.setContent('<html lang="en"><title>Snapshot check</title></html>');
  await page.addScriptTag({content:script.outputFiles[0].text});
  const cache=new Map();
  async function snapshot({source,location}) {
    const view=scene(catalog[source.key],'camera',location);
    const svg=illustration(view,'Review mark on revision '+source.revision,location);
    if (!cache.has(svg)) {
      const pixels=await page.evaluate(async({svg,w,h})=>{
        const b=await window.Scenes.pngSnapshot(svg,w,h);
        const data=[];
        for(let i=0;i<b.length;i+=8192) data.push(String.fromCharCode(...b.subarray(i,i+8192)));
        return btoa(data.join(''));
      },{svg,w:view.width,h:view.height});
      cache.set(svg,Buffer.from(pixels,'base64'));
    }
    return cache.get(svg);
  }
  const cases={mixed:room,equivalent,relocated,orthographic,all:packet};
  for(const [name,p] of Object.entries(cases)) {
    const {bytes,report}=await exportBCF(p,active,{snapshot});
    await writeFile(`${dir}/${name}.bcf`,bytes);
    await writeFile(`${dir}/${name}.json`,JSON.stringify(report,null,2));
    console.log(name,bytes.length+' bytes',report.topics.map(t=>t.id+' '+t.code).join(', '));
  }
} finally {await browser.close()}
