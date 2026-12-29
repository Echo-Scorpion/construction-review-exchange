import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { compareBCF } from '../src/bcf.mjs';
import { sha256 } from '../src/file.mjs';

const base='work/interop/';
const json=async name=>JSON.parse(await readFile(base+name+'.json','utf8'));
const independent=await json('independent');
const returned=await json('viewer-reader');
const {results,browser}=await json('viewers');
const proof={browser,cases:[],runs:[]};
for(const [name,run] of Object.entries(independent)) {
  const report=await json(name);
  const source=await readFile(base+name+'.bcf');
  assert.equal(await sha256(source),report.sha256);
  const bytes=await readFile(base+name+'.reader.bcf');
  assert.deepEqual(run.source.errors,[]);
  assert.deepEqual(run.returned.errors,[]);
  const comparison=await compareBCF(report,bytes);
  assert.deepEqual(comparison.changes,[]);
  proof.cases.push({name,bytes:source.length,sha256:report.sha256,sourceXML:run.source.count,
    returnedXML:run.returned.count,topics:report.topics.length,
    views:report.topics.filter(t=>t.viewpoint).length,readerDifferences:comparison.changes.length});
}
assert.equal(proof.cases.length,5);
assert.equal(results.length,4);
const median=values=>{
  const a=values.toSorted((x,y)=>x-y);
  return (a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2;
};
let allTimes=[];
for(const [i,run] of results.entries()) {
  const archive=returned['run-'+(i+1)+'.thatopen.bcf'];
  const check=await json('run-'+(i+1));
  const control=independent[run.name].topics;
  assert.equal(run.ms.length,12);
  assert.deepEqual(archive.validation.errors.map(x=>x.file),['bcf.version']);
  let comments=0,views=0,marksLost=0,refsLost=0,originalLinksLost=0;
  for(const [guid,t] of Object.entries(control)) {
    const returnedTopic=archive.topics[guid];
    assert.equal(returnedTopic.title,t.title);
    assert.equal(returnedTopic.description,t.description);
    assert.deepEqual(returnedTopic.labels,t.labels);
    assert.deepEqual(returnedTopic.comments,t.comments);
    comments+=t.comments.length;
    assert.equal(returnedTopic.reference,null);
    assert.ok(check.changes.some(x=>x.field==='topics.'+guid+'.reference' && x.kind==='missing'));
    refsLost++;
    assert.equal(t.referenceLinks.length,1);
    assert.deepEqual(returnedTopic.referenceLinks,[]);
    assert.ok(check.changes.some(x=>x.field==='topics.'+guid+'.referenceLinks.0' &&
      x.kind==='missing' && x.expected===t.referenceLinks[0]));
    originalLinksLost++;
    for (const original of t.views) {
      views++;
      const value=returnedTopic.views.find(v=>v.guid===original.guid);
      assert.deepEqual(value.lines,[]);
      assert.deepEqual({...value,lines:original.lines},original);
      const prefix='topics.'+guid+'.views.'+original.guid+'.pin.';
      assert.equal(check.changes.filter(x=>x.field.startsWith(prefix)&&x.kind==='missing').length,3);
      marksLost++;
      const transfer=check.xeokit[guid];
      assert.equal(transfer.standard.positions,null);
      assert.equal(transfer.explicitAxes.returned.perspective_camera.aspect_ratio,undefined);
      assert.equal(transfer.explicitAxes.returned.guid,undefined);
      assert.deepEqual(transfer.explicitAxes.returned.lines[0].start_point,
        {x:original.lines[0][0][0],y:original.lines[0][0][1],z:original.lines[0][0][2]});
    }
  }
  assert.ok(check.changes.some(x=>x.field==='project'&&x.kind==='missing'));
  allTimes=allTimes.concat(run.ms);
  proof.runs.push({case:run.name,topics:Object.keys(control).length,comments,views,marksLost,refsLost,originalLinksLost,
    differences:run.changes.length,schemaErrors:archive.validation.errors,restoreMs:run.ms});
}
proof.softwareRestoreMs={count:allTimes.length,median:median(allTimes),min:Math.min(...allTimes),max:Math.max(...allTimes)};
await writeFile(base+'proof.json',JSON.stringify(proof,null,2)+'\n');
console.log('5 independent round trips and 4 receiving-viewer returns checked.');
console.log('Automated restore and two frames in ms',proof.softwareRestoreMs);
