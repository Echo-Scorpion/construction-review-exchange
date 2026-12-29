import test from 'node:test';
import assert from 'node:assert/strict';
import { planScene, sheetScene } from '../ui/drawings.mjs';
import { buildPilot } from '../pilot/fixtures.mjs';

function luminance(hex) {
  const rgb=hex.match(/[a-f0-9]{2}/ig).map(x=>Number.parseInt(x,16)/255);
  return rgb.reduce((sum,c,i)=>sum+[.2126,.7152,.0722][i]*
    (c<=.04045?c/12.92:((c+.055)/1.055)**2.4),0);
}

// Automation cannot always infer the background behind SVG text. Include
// both the page and the darker worktable fill used behind a plan label.
test('labels on every plan and sheet retain a contrast of at least 4.5 on their light fills',async()=>{
  const {catalog}=await buildPilot();
  const colors=new Set();
  for (const item of Object.values(catalog)) {
    if (item.source.kind==='photo') continue;
    const svg=item.source.kind==='sheet'?sheetScene(item):planScene(item.geometry);
    const labels=[...svg.matchAll(/<text [^>]*fill="(#[0-9a-f]{6})"/ig)];
    assert.ok(labels.length>=5);
    for (const [,color] of labels) colors.add(color);
  }
  for (const color of colors) for(const paper of ['#ffffff','#fbfaf5','#e9f0f1','#ebcc9d']) {
    const ratio=(luminance(paper)+.05)/(luminance(color)+.05);
    assert.ok(ratio>=4.5,color+' on '+paper+' measured '+ratio.toFixed(2));
  }
});
