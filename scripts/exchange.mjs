import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { strict as assert } from 'node:assert';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { compareBCF, exportBCF, readBCF } from '../src/bcf.mjs';
import { append, decodeReview, encodeReview } from '../src/index.mjs';
import { launchBrowser } from './browser-support.mjs';

const browser=await launchBrowser();
const output='work/checks';
await mkdir(output,{recursive:true});
const context=await browser.newContext({offline:true,acceptDownloads:true,viewport:{width:1280,height:920}});
const p=await context.newPage();
p.setDefaultTimeout(15000);
const errors=[];
p.on('pageerror',e=>errors.push(e.message));
p.on('request',r=>{if(/^https?:/i.test(r.url())) errors.push('Network request')});
const button=name=>p.getByRole('button',{name,exact:true});
const download=async name=>{
  const [d]=await Promise.all([p.waitForEvent('download'),button(name).click()]);
  return readFile(await d.path());
};
try {
  await p.goto(pathToFileURL(resolve('dist/review.html')).href);
  await p.locator('[data-ready]').waitFor();
  await button('Export').click();
  await p.getByRole('combobox',{name:'Include'}).selectOption('source');
  await button('Review BCF exchange').click();
  const bytes=await download('Download BCF');
  const report=JSON.parse(await download('Download field report'));
  assert.equal(report.topics.length,3);
  assert.equal(report.topics.filter(t=>t.viewpoint).length,2);
  assert.ok(report.expected.topics.every(t=>t.views.every(v=>v.snapshot)));
  assert.deepEqual((await compareBCF(report,bytes)).changes,[]);
  const modified=unzipSync(bytes);
  const first=report.topics.find(t=>t.id==='N1');
  const markup=first.guid+'/markup.bcf';
  const camera=first.guid+'/'+first.viewpoint+'.bcfv';
  const reply='<Comment Guid="a479e324-d029-447e-8318-283c422ab03c"><Date>2026-06-13T11:20:04Z</Date>'+
    '<Author>Engineer</Author><Comment>Check the shelf returns.</Comment></Comment>';
  modified[markup]=strToU8(strFromU8(modified[markup]).replace('</Comments>',reply+'</Comments>'));
  modified[camera]=strToU8(strFromU8(modified[camera]).replace(/<Lines>.*?<\/Lines>/s,''));
  const upload=data=>p.getByLabel('Returned BCF file').setInputFiles({
    name:'return.bcf',mimeType:'application/octet-stream',buffer:Buffer.from(data)});
  await upload(bytes.slice(0,-70));
  await p.getByText(/Cannot read returned BCF/).waitFor();
  const altered=fn=>zipSync({...modified,[markup]:strToU8(fn(strFromU8(modified[markup])))});
  await upload(altered(x=>x.replace(/<ReferenceLinks>.*?<\/ReferenceLinks>/s,'')));
  await p.getByText(/original evidence could not be verified/i).waitFor();
  assert.equal(await button('Add text reply').count(),0);
  await upload(altered(x=>x.replace(reply,reply.replace('</Comment></Comment>',
    '</Comment><ModifiedDate>2026-06-13T11:24:00Z</ModifiedDate><ModifiedAuthor>Field team</ModifiedAuthor></Comment>'))));
  await p.getByText(/preserve the editor/i).waitFor();
  assert.equal(await button('Add text reply').count(),0);
  const withheld=JSON.parse(await download('Save comparison'));
  assert.equal(withheld.withheld[0].reason,'modified_comment');
  assert.ok(withheld.changes.some(c=>c.field.endsWith('.modifiedAuthor')&&c.received==='Field team'));
  await upload(zipSync(modified));
  await p.getByText(/Check the shelf returns/).first().waitFor();
  assert.match(await p.locator('#bcf-check').innerText(),/pin/);
  await p.screenshot({path:output+'/field-report.png'});
  await button('Add text reply').click();
  await p.locator('dialog').waitFor({state:'hidden'});
  await button('Export').click();
  const result=await decodeReview(await download('Download review'));
  assert.equal(result.events.length,2);
  assert.equal(result.events.at(-1).text,'Check the shelf returns.');
  assert.deepEqual(result.events[0].location.pin,[100,300,150]);
  assert.deepEqual(errors,[]);
  console.log('BCF browser return retained the original pin, reported the missing line and added one reviewed text reply.');

  await p.keyboard.press('Escape');
  await p.getByLabel('Review source').selectOption('D-104');
  await button('Export').click();
  const drawing=await decodeReview(await download('Download review'));
  const sources=JSON.parse(await readFile('dist/pilot-sources.json','utf8'));
  const sheet=sources.find(a=>a.key==='bracket-D');
  const common={issue:'D1',trade:'Steel',author:'Engineer',at:'2026-07-11T11:30:00Z'};
  const change={...common,id:'D-checked',kind:'relocate',source:sheet.key,parents:['D1'],confirmed:true,
    reason:'Verified the new detail.',location:{description:'Right hole',point:[630,310]}};
  const note={...common,id:'D-response',kind:'reply',text:'Check the updated detail.',attachments:[]};
  const ack={...common,id:'D-receipt',kind:'receipt',targets:[note.id],author:'Contractor'};
  const moved=append({...drawing,artifacts:[...drawing.artifacts,sheet]},change);
  const returned=append(append(moved,note),ack);
  const handback=await exportBCF(returned,{...sheet,project:returned.project});
  await button('Review BCF exchange').click();
  await upload(handback.bytes);
  await p.getByText(note.text,{exact:true}).waitFor();
  assert.equal(await button('Add text reply').count(),1);
  await button('Add text reply').click();
  await p.locator('dialog').waitFor({state:'hidden'});
  assert.equal(await p.locator('[data-pin=D1]').count(),0);
  for (let i=0;i<2;i++) {
    await button('Open').click();
    await p.locator('#review-file').setInputFiles({name:'native.review.json',mimeType:'application/json',
      buffer:Buffer.from(await encodeReview(returned))});
    await button('Merge review').click();
    await p.locator('dialog').waitFor({state:'hidden'});
  }
  await p.locator('[data-pin=D1]').waitFor();
  await button('Export').click();
  const final=await decodeReview(await download('Download review'));
  assert.deepEqual(final.events.filter(e=>e.kind==='reply'),[note]);
  assert.deepEqual(final.events.find(e=>e.id===ack.id),ack);
  assert.deepEqual(final.events.find(e=>e.id===change.id),change);
  assert.deepEqual(final.events[0],drawing.events[0]);
  await button('Review BCF exchange').click();
  const reexport=await readBCF(await download('Download BCF'));
  assert.equal(reexport.topics[0].comments.filter(c=>c.text===note.text).length,1);
  assert.deepEqual(errors,[]);
  console.log('Drawing C to D across BCF first, two native returns and another BCF export preserved one acknowledged reply.');
} catch (e) {
  console.error(errors);
  console.error((await p.locator('body').innerText()).slice(-460));
  await p.screenshot({path:output+'/exchange-failure.png'});
  throw e;
} finally { await browser.close() }
