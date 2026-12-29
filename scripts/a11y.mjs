import { writeFile, readFile } from 'node:fs/promises';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { launchBrowser } from './browser-support.mjs';
import { checkReadability } from './readability.mjs';

const output='work/checks';
await mkdir(output,{recursive:true});
const axe=await readFile('node_modules/axe-core/axe.min.js','utf8');
const browser=await launchBrowser();
const results=[],errors=[];
const url=pathToFileURL(resolve('dist/review.html')).href;
const context=await browser.newContext({offline:true,viewport:{width:1376,height:900},reducedMotion:'reduce'});
const page=await context.newPage();
page.on('pageerror',e=>errors.push(String(e)));
page.setDefaultTimeout(15000);
const button=name=>page.getByRole('button',{name,exact:true});
async function tabThroughCapture(key='Tab') {
  // A focused control can still be covered. Hit-test after each real keypress
  // without scrolling the control into view on behalf of the user.
  const seen=new Set(),hidden=[];
  await button('Close').focus();
  for(let i=0;i<32;i++) {
    await page.keyboard.press(key);
    const {id,visible}=await page.evaluate(()=>{
      const el=document.activeElement;
      const rect=el.getBoundingClientRect();
      const mid=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
      return {id:el.name || el.dataset.action || (el.type==='submit'?'submit':el.tagName),
        visible:!!el.closest('dialog') && (mid===el||el.contains(mid))};
    });
    seen.add(id);
    if (!visible) hidden.push(id);
    if (id==='close') break;
  }
  for(const field of ['author','trade','title','text','feature','x','y','snapshot','description',
    'SUMMARY','checked','discard','submit','close']) assert.ok(seen.has(field),key+' missed '+field);
  return hidden;
}
const inspect=async name=>{
  const result=await page.evaluate(async()=>{
    const opts={runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa','best-practice']},
      resultTypes:['violations','incomplete']};
    const review=await window.axe.run(document,opts);
    const simplify=v=>({id:v.id,impact:v.impact,where:v.nodes.slice(0,5).map(n=>[n.target,n.failureSummary])});
    return {width:innerWidth,scroll:document.documentElement.scrollWidth,passes:review.passes.length,
      violations:review.violations.map(simplify),incomplete:review.incomplete.map(simplify)};
  });
  results.push({name,...result});
  console.log(name,result.passes+' rules passed, '+result.violations.length+' violations',result.scroll+'/'+result.width);
  if(result.violations.length) console.log(JSON.stringify(result.violations).slice(0,600));
};
try {
  await page.goto(url);
  await page.locator('[data-ready]').waitFor();
  await page.addScriptTag({content:axe});
  await inspect('contractor');
  await page.locator('[data-issue=N2]').focus();
  await page.keyboard.press('Enter');
  await inspect('withheld');
  await button('Confirm new location').focus();
  await page.keyboard.press('Enter');
  await page.locator('dialog').waitFor();
  await inspect('confirmation');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(()=>!!document.activeElement.closest('dialog')),true);
  await page.keyboard.press('Escape');
  assert.equal(await button('Confirm new location').evaluate(x=>x===document.activeElement),true);
  await page.setViewportSize({width:390,height:844});
  await button('Client').click();
  await inspect('client');
  await page.getByLabel('Review source').selectOption('D-104');
  await button('Compare revisions').click();
  await inspect('sheets');
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:320,height:720});
  await page.getByLabel('Review source').selectOption('F-07');
  await inspect('photo');
  await page.screenshot({path:output+'/narrow.png',fullPage:true});
  await button('Add issue').click();
  await inspect('capture');
  for(const selector of ['dialog[open]','.editor-fields']) {
    const {scroll,width}=await page.locator(selector).evaluate(el=>({scroll:el.scrollWidth,width:el.clientWidth}));
    assert.ok(scroll<=width,selector+' overflows '+scroll+'/'+width);
  }
  const obscured=await tabThroughCapture();
  const reverseObscured=await tabThroughCapture('Shift+Tab');
  const hint=page.locator('#coordinate-entry > p');
  await hint.evaluate(e=>e.scrollIntoView({block:'center'}));
  await page.screenshot({path:output+'/capture.png'});
  const contrast=await hint.evaluate(async e=>{
    const box=e.getBoundingClientRect();
    const hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
    const result=await window.axe.run(e,{runOnly:['color-contrast']});
    return {visible:e===hit||e.contains(hit),passed:result.passes.map(p=>p.id)};
  });
  console.log('Narrow form',JSON.stringify({obscured,reverseObscured,contrast}));
  assert.deepEqual(obscured,[]);
  assert.deepEqual(reverseObscured,[]);
  assert.deepEqual(contrast,{visible:true,passed:['color-contrast']});
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:1024,height:760});
  await page.getByLabel('Review source').selectOption('R-07');
  await button('Contractor').click();
  await page.addStyleTag({content:':root { font-size: 30px }'});
  assert.equal(await page.locator('.quote').evaluate(x=>getComputedStyle(x).fontSize),'36px');
  await inspect('enlarged type');
  await page.screenshot({path:output+'/enlarged.png',fullPage:true});
  await page.emulateMedia({forcedColors:'active'});
  await page.addStyleTag({content:':root { font-size: 15px }'});
  await page.screenshot({path:output+'/contrast.png',fullPage:true});
  assert.deepEqual(errors,[]);
  assert.deepEqual(results.filter(x=>x.violations.length || x.scroll>x.width).map(x=>x.name),[]);
  await context.close();
  await checkReadability(browser,output);
} finally {
  await writeFile(output+'/accessibility.json',JSON.stringify({version:browser.version(),results,errors},null,2));
  await browser.close();
}
