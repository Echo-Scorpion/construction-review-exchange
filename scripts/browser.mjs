import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchBrowser } from './browser-support.mjs';
import { decodeReview } from '../src/index.mjs';

const path=resolve('dist/review.html');
await readFile(path);
const url=pathToFileURL(path).href;
const output='work/checks';
await mkdir(output,{recursive:true});
const browser=await launchBrowser();
const errors=[],network=[];
async function boot(width,height,mobile=false) {
  const context=await browser.newContext({offline:true,viewport:{width,height},hasTouch:mobile,isMobile:mobile,
    reducedMotion:'reduce',acceptDownloads:true});
  const p=await context.newPage();
  p.on('pageerror',e=>errors.push(String(e)));
  p.on('request',r=>{if (/^https?:/i.test(r.url())) network.push(r.url())});
  p.setDefaultTimeout(10000);
  await p.goto(url);
  await p.locator('[data-ready]').waitFor();
  return p;
}
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const issue=(p,id)=>p.locator('[data-issue="'+id+'"]');
const pin=(p,id)=>p.locator('[data-pin="'+id+'"]');
const select=(p,name,value)=>p.getByRole('combobox',{name,exact:true}).selectOption(value);
const shot=async(p,name)=>{
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow '+name);
  await p.screenshot({path:output+'/'+name+'.png',fullPage:true});
};
async function download(p,label) {
  const [d]=await Promise.all([p.waitForEvent('download'),button(p,label).click()]);
  return readFile(await d.path());
}
try {
  const p=await boot(1440,920);
  await shot(p,'review');
  assert.equal(await pin(p,'N1').count(),1);
  assert.equal(await pin(p,'N2').count(),0);
  await issue(p,'N2').click();
  await p.getByText('Location needs confirmation',{exact:true}).first().waitFor();
  assert.equal(await p.locator('[data-pin]').count(),0,'Withhold nearby markers during review');
  await shot(p,'withheld');
  await button(p,'Open original').click();
  assert.equal(await pin(p,'N2').count(),1);
  await button(p,'Saved view').click();
  await shot(p,'original');
  await button(p,'Back to current').click();
  assert.equal(await pin(p,'N2').count(),0);
  await select(p,'Review source','D-104');
  assert.equal(await pin(p,'D1').count(),0);
  await button(p,'Compare revisions').click();
  await shot(p,'comparison');
  await p.keyboard.press('Escape');
  await button(p,'Confirm new location').click();
  await select(p,'Feature','hole');
  await p.getByLabel('Reason for this location').fill('Matched the new bracket hole in detail D.');
  await p.getByLabel('I checked this location on revision D').check();
  await button(p,'Save linked location').click();
  await pin(p,'D1').waitFor();
  await button(p,'Export').click();
  const file=await download(p,'Download review');
  const returned=await decodeReview(file);
  assert.ok(returned.events.some(e=>e.kind==='relocate' && e.issue==='D1' && e.source==='bracket-D'));
  await p.context().close();
  const phone=await boot(390,844,true);
  await button(phone,'Client').tap();
  assert.equal(await phone.locator('[data-pin]').count(),1,'One issue in the guided view');
  await shot(phone,'client');
  await button(phone,'Add issue').tap();
  await select(phone,'Feature','shelf');
  await phone.getByLabel('Short title').fill('Top shelf');
  await phone.getByLabel('Your comment').fill('Should the books sit higher?');
  await phone.getByLabel('Include a marked snapshot').check();
  await phone.getByLabel('I checked this location on revision 02').check();
  await button(phone,'Save issue').tap();
  await phone.getByText('Should the books sit higher?',{exact:true}).first().waitFor();
  await button(phone,'Export').tap();
  const saved=await decodeReview(await download(phone,'Download review'));
  assert.deepEqual(saved.events[0].attachments,[saved.media[0].id]);
  assert.equal(saved.media[0].type,'image/png');
  assert.match(saved.media[0].caption,/R-07.*02.*Wall shelf/);
  const pixels=Buffer.from(saved.media[0].data,'base64');
  assert.equal(pixels.readUInt32BE(16),1280);
  assert.equal(pixels.readUInt32BE(20),720);
  await phone.context().close();
  assert.deepEqual(errors,[]);
  assert.deepEqual(network,[]);
  console.log('Offline review passed in '+browser.version());
} catch (e) {
  for (const context of browser.contexts()) for (const p of context.pages()) {
    await p.screenshot({path:output+'/failure.png',fullPage:true,timeout:3000}).catch(()=>{});
  }
  console.error(errors);
  throw e;
} finally {await browser.close()}
