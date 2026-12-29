import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFile, mkdir } from 'node:fs/promises';
import { decodeReview } from '../src/index.mjs';
import { launchBrowser } from './browser-support.mjs';

const url=pathToFileURL(resolve('dist/review.html')).href;
const output='work/checks';
await mkdir(output,{recursive:true});
const browser=await launchBrowser();
const ctx=await browser.newContext({offline:true,viewport:{width:1280,height:800},reducedMotion:'reduce'});
const p=await ctx.newPage();
p.setDefaultTimeout(12000);
const errors=[];
ctx.on('page',tab=>tab.on('pageerror',e=>errors.push(e.message)));
p.on('pageerror',e=>errors.push(e.message));
const start=async tab=>{await tab.goto(url);await tab.locator('[data-ready]').waitFor()};
const action=(p,key)=>p.locator('[data-action="'+key+'"]:visible').first();
const press=key=>p.keyboard.press(key);
async function reach(selector) {
  for (let i=0;i<45;i++) {
    if (await p.evaluate(q=>!!document.activeElement?.matches(q),selector)) return;
    await press('Tab');
  }
  throw new Error('Unable to reach '+selector+' with Tab');
}
const enter=async selector=>{await reach(selector);await press('Enter')};
const type=async(name,text)=>{await reach('[name="'+name+'"]');await p.keyboard.insertText(text)};
const field=name=>p.locator('[name="'+name+'"]');

try {
  await start(p);
  await enter('[data-action=client]');
  await enter('[data-action=add]');
  await type('title','Bench return');
  await type('text','Will the top edge be flush?');
  await reach('[name=feature]');
  await press('ArrowDown');
  await press('Enter');
  assert.equal(await field('feature').inputValue(),'shelf');
  await reach('[name=checked]');
  await press('Space');
  await enter('[type=submit]');
  await p.locator('dialog').waitFor({state:'hidden'});
  assert.equal(await p.locator('#issue-title').innerText(),'Bench return');
  await enter('[data-action=export]');
  const pending=p.waitForEvent('download');
  await enter('[data-action=download]');
  const file=await decodeReview(await readFile(await (await pending).path()));
  assert.equal(file.events[0].text,'Will the top edge be flush?');
  assert.deepEqual(file.events[0].location.pin,[1000,3000,1500]);
  await press('Escape');
  await enter('[data-action=contractor]');
  await enter('[data-issue=N2]');
  await enter('[data-action=relocate]');
  await type('reason','Checked the pendant from the plan.');
  await reach('[name=feature]');
  await press('End');
  assert.equal(await field('feature').inputValue(),'manual');
  await type('x','4000');await type('y','2600');await type('z','2200');
  await type('description','Near the pendant');
  await reach('[name=checked]');await press('Space');
  const b=await ctx.newPage();
  await start(b);
  await b.locator('[data-issue=N2]').click();
  await action(b,'relocate').click();
  await b.locator('[name=feature]').selectOption('light');
  await b.locator('[name=reason]').fill('Checked the fitting.');
  await b.locator('[name=checked]').check();
  await b.locator('#editor [type=submit]').click();
  await b.locator('[data-pin=N2]').waitFor();
  await enter('[type=submit]');
  await p.getByText(/selection is stale/).waitFor();
  await press('Escape');
  await p.locator('[data-pin=N2]').waitFor();
  assert.match(await p.locator('.position').innerText(),/4400, 2600, 2200/);
  await enter('[data-action=drafts]');
  await p.locator('dialog [data-action=resume]').waitFor();
  await enter('[data-action=resume]');
  await p.getByText(/Another reviewer changed this location/).waitFor();
  assert.equal(await field('reason').inputValue(),'Checked the pendant from the plan.');
  assert.equal(await p.locator('#editor [type=submit]').isDisabled(),true);
  await press('Escape');
  await b.close();
  assert.deepEqual(errors,[]);
  console.log('Keyboard capture and export, concurrent window change, stale refusal and display recovery passed.');
} catch (e) {
  console.error(await p.evaluate(()=>[document.activeElement?.outerHTML.slice(0,80),document.querySelector('#result')?.innerText]));
  await p.screenshot({path:output+'/keyboard-failure.png',fullPage:true});
  throw e;
} finally {await browser.close()}
