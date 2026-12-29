import { strict as assert } from 'node:assert';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { decodeReview, encodeReview, openReview, append } from '../src/index.mjs';
import { exportBCF } from '../src/bcf.mjs';
import { launchBrowser } from './browser-support.mjs';
const url=pathToFileURL(resolve('dist/review.html')).href;
const browser=await launchBrowser();
const output='work/checks';
await mkdir(output,{recursive:true});
const network=[],errors=[];
const btn=(page,name)=>page.getByRole('button',{name,exact:true});
const combo=['Include','Feature','Reviewing as','Displayed revision','Review source','Filter by trade'];
const label=(page,name)=>combo.includes(name)?page.getByRole('combobox',{name,exact:true}):
  ['Your comment','Reason for this location','Reason to keep unresolved'].includes(name)
    ?page.getByRole('textbox',{name,exact:true}):page.getByLabel(name,{exact:true});
const card=(page,id)=>page.locator('[data-issue="'+id+'"]');
const pin=(page,id)=>page.locator('[data-pin="'+id+'"]');
const src=(page,id)=>label(page,'Review source').selectOption(id);
const ready=page=>page.locator('[data-ready]').waitFor();
const reload=async page=>{await page.reload();await ready(page)};
const file=buffer=>({name:'returned.review.json',mimeType:'application/json',buffer:Buffer.from(buffer)});
const count=async(page,selector,n)=>assert.equal(await page.locator(selector).count(),n,selector);
const close=page=>page.keyboard.press('Escape');

async function device(width=1280,height=900,unavailable=false){
  const context=await browser.newContext({offline:true,viewport:{width,height},isMobile:width<600,
    hasTouch:width<600,reducedMotion:'reduce',acceptDownloads:true});
  if (unavailable) await context.addInitScript(()=>Object.defineProperty(window,'indexedDB',{value:null}));
  const page=await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('request',r=>{if(/^https?:/i.test(r.url())) network.push(r.url())});
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url);
  await ready(page);
  return page;
}
async function exported(p,scope='issue'){
  await btn(p,'Export').click();
  await label(p,'Include').selectOption(scope);
  const [d]=await Promise.all([p.waitForEvent('download'),btn(p,'Download review').click()]);
  const bytes=await readFile(await d.path());
  await close(p);
  await decodeReview(bytes);
  return bytes;
}
async function receive(p,bytes,invalid=false,matched=false) {
  await btn(p,'Open').click();
  await label(p,'Review file').setInputFiles(file(bytes));
  if (invalid) {
    await p.getByText(/File could not be opened/).waitFor();
    await count(p,'[data-action="receive"]',0);
    return close(p);
  }
  if (matched) await p.getByText(/1 BCF reply matched to the original/).waitFor();
  await btn(p,'Merge review').click();
  await p.locator('dialog').waitFor({state:'hidden'});
}
async function saveLocation(p,feature,rev,reason) {
  await btn(p,'Confirm new location').click();
  await label(p,'Feature').selectOption(feature);
  await label(p,'Reason for this location').fill(reason);
  await label(p,'I checked this location on revision '+rev).check();
  await btn(p,'Save linked location').click();
  await p.locator('dialog').waitFor({state:'hidden'});
}

try {
  // A draft survives a reload before submit. Then move it to a clean device.
  const a=await device(390,844);
  await btn(a,'Client').tap();
  await btn(a,'Add issue').tap();
  await label(a,'Feature').selectOption('shelf');
  await label(a,'Short title').fill('Shelf height');
  await label(a,'Your comment').fill('Does this side reach the joinery?');
  await a.getByText('Draft saved',{exact:true}).waitFor();
  await reload(a);
  await btn(a,'1 draft').click();
  await btn(a,'Resume').click();
  assert.equal(await label(a,'Your comment').inputValue(),'Does this side reach the joinery?');
  assert.equal(await label(a,'I checked this location on revision 02').isChecked(),false);
  await label(a,'I checked this location on revision 02').check();
  await btn(a,'Save issue').click();
  await a.locator('dialog').waitFor({state:'hidden'});
  const transfer=await exported(a);
  const part=await decodeReview(transfer);
  assert.equal(part.events.length,1);
  assert.equal(part.media.length,0);
  const id=part.events[0].id;
  assert.equal(part.events[0].author,'Client');
  const b=await device();
  await receive(b,transfer);
  await receive(b,transfer);
  await count(b,'[data-issue="'+id+'"]',1);
  await btn(b,'Add reply').click();
  await label(b,'Reviewing as').selectOption('Engineer');
  await label(b,'Your comment').fill('Please check the revised shelf outline.');
  await b.locator('#photo summary').click();
  await label(b,'Choose photo').setInputFiles('pilot/sleeve.jpg');
  await label(b,'Photo description').fill('Synthetic example of adjacent work');
  await btn(b,'Save reply').click();
  await b.locator('dialog').waitFor({state:'hidden'});
  await b.locator('.more summary').click();
  await btn(b,'Acknowledge receipt').click();
  await btn(b,'Record receipt').click();
  await b.locator('dialog').waitFor({state:'hidden'});
  const ack=await exported(b);
  const feedback=await decodeReview(ack);
  assert.equal(feedback.events.length,3);
  assert.deepEqual(feedback.events.at(-1).targets,[id],'A device can only acknowledge the incoming entry');
  assert.match(await b.locator('.pending').innerText(),/^1 awaiting receipt/);
  assert.equal(feedback.media.length,1);
  assert.ok(Buffer.from(feedback.media[0].data,'base64').equals(await readFile('pilot/sleeve.jpg')));
  await receive(a,ack);
  await receive(a,ack);
  await reload(a);
  assert.equal(await a.locator('.pending').count(),0);
  await btn(a,'Issues (4)').click();
  await card(a,id).click();
  const check=await decodeReview(await exported(a));
  assert.deepEqual(check,feedback);
  await a.context().close();
  console.log('Two devices passed draft restart, photo bytes, receipt, duplicate return and reload.');

  // A rejected file never partially attaches. The next good return stays usable.
  const truncated=transfer.subarray(0,transfer.byteLength-12);
  await receive(b,truncated,true);
  await receive(b,await encodeReview({...part,project:'ELSEWHERE'}),true);
  await receive(b,await encodeReview({...part,events:[{...part.events[0],text:'Different payload'}]}),true);
  assert.deepEqual(await decodeReview(await exported(b)),feedback);
  await src(b,'D-104');
  for (const rev of ['C','D','C']) {
    await label(b,'Displayed revision').selectOption('bracket-'+rev);
    assert.equal(await pin(b,'D1').count(),rev==='C'?1:0);
  }
  await btn(b,'Back to current').click();
  await saveLocation(b,'hole','D','Checked the revised callout.');
  const d=await decodeReview(await exported(b));
  const moved=d.events[1];
  const alt=append({...d,events:[d.events[0]]},
    {...moved,id:'other-handback',location:{description:'Other return',point:[599,295]},reason:'Independent review'});
  await receive(b,await encodeReview(alt));
  await b.locator('.inspector').getByText('Conflict',{exact:true}).waitFor();
  await count(b,'[data-pin]',0);
  await btn(b,'History (3)').click();
  await btn(b,'View location').last().click();
  await pin(b,'D1').waitFor();
  await btn(b,'Back to current').click();
  await count(b,'[data-pin]',0);
  await saveLocation(b,'hole','D','Reconciled the two independent returns.');
  const resolved=await exported(b);
  const outcome=await decodeReview(resolved);
  assert.deepEqual(new Set(outcome.events.at(-1).parents),new Set([moved.id,'other-handback']));
  await receive(b,await encodeReview(alt));
  assert.deepEqual(await decodeReview(await exported(b)),outcome);
  await reload(b);
  await src(b,'D-104');
  await pin(b,'D1').waitFor();
  await btn(b,'Open original').click();
  assert.equal(await label(b,'Displayed revision').inputValue(),'bracket-C');
  await btn(b,'Back to current').click();
  await btn(b,'Compare revisions').click();
  await b.screenshot({path:output+'/reconciled.png'});
  await close(b);
  console.log('Failed imports, C → D → C, active conflict, reconciliation and replay passed.');

  await src(b,'R-07');
  await card(b,'N2').click();
  await saveLocation(b,'light','02','Matched the fitting at its new height.');
  await btn(b,'Saved view').click();
  const updated=await decodeReview(await exported(b));
  const viewer=openReview(updated,{...updated.artifacts.find(x=>x.revision==='02'),project:updated.project});
  assert.deepEqual(viewer.decision('N2').location.pin_mm,[4400,2600,2200]);
  assert.equal(viewer.original('N2').text,'Check the old light position.');
  await btn(b,'Plan').click();
  await pin(b,'N2').waitFor();
  await btn(b,'Add issue').click();
  await label(b,'Short title').fill('Describe the bench');
  await label(b,'Your comment').fill('Which end should face the door?');
  await label(b,'Feature').selectOption('text');
  await label(b,'Describe the location').fill('Loose end of the bench.');
  await label(b,'I checked this location on revision 02').check();
  await btn(b,'Save issue').click();
  await b.locator('dialog').waitFor({state:'hidden'});
  await count(b,'[data-pin]',0);
  await btn(b,'Keep unresolved').click();
  await label(b,'Reason to keep unresolved').fill('Wait for updated instructions.');
  await btn(b,'Leave unresolved').click();
  await b.locator('dialog').waitFor({state:'hidden'});
  await b.locator('.inspector').getByText('On hold',{exact:true}).waitFor();
  await src(b,'M-204');
  await label(b,'Filter by trade').selectOption('Electrical');
  assert.equal(await card(b,'M1').count(),1);
  await b.locator('.thumbnail').first().click();
  await b.locator('.full-image').waitFor();
  await close(b);
  await b.context().close();

  const c=await device(390,844,true);
  assert.ok(await c.locator('.system-warning').isVisible());
  await receive(c,resolved);
  await pin(c,'D1').waitFor();
  assert.deepEqual(await decodeReview(await exported(c)),outcome);
  await c.context().close();
  const blocked=await device();
  await blocked.evaluate(()=>{
    const original=IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put=function(...args) {
      if (this.name==='workspace') queueMicrotask(()=>this.transaction.abort());
      return original.apply(this,args);
    };
  });
  await btn(blocked,'Add reply').click();
  await label(blocked,'Your comment').fill('Original text during an interrupted save.');
  await btn(blocked,'Save reply').click();
  const [emergency]=await Promise.all([blocked.waitForEvent('download'),
    btn(blocked,'Download recovery file').click()]);
  const saved=await readFile(await emergency.path());
  const rescue=await decodeReview(saved);
  assert.equal(rescue.events.length,2);
  assert.equal(rescue.events[1].text,'Original text during an interrupted save.');
  await close(blocked);
  await reload(blocked);
  const beforeRetry=await decodeReview(await exported(blocked));
  assert.equal(beforeRetry.events.length,1);
  // The other device opens the emergency file and returns a BCF projection
  // without a receipt. Our own work must stay pending under either ID.
  const originalRoom=rescue.artifacts.find(a=>a.key===rescue.events[0].source);
  const returnedBCF=await exportBCF(rescue,{...originalRoom,project:rescue.project});
  await btn(blocked,'Export').click();
  await btn(blocked,'Review BCF exchange').click();
  await blocked.getByLabel('Returned BCF file').setInputFiles({name:'received.bcf',
    mimeType:'application/octet-stream',buffer:Buffer.from(returnedBCF.bytes)});
  await btn(blocked,'Add text reply').click();
  await blocked.locator('dialog').waitFor({state:'hidden'});
  assert.match(await blocked.locator('.pending').innerText(),/^1 awaiting receipt/);
  await blocked.locator('.more summary').click();
  await btn(blocked,'Acknowledge receipt').click();
  await blocked.getByText(/received 1 entry/).waitFor();
  const offered=blocked.getByRole('list',{name:'Entries in this receipt'});
  await count(blocked,'.receipt-entries li',1);
  assert.ok((await offered.innerText()).includes(rescue.events[0].text));
  assert.ok(!(await offered.innerText()).includes(rescue.events[1].text));
  await blocked.screenshot({path:output+'/receipt.png'});
  await close(blocked);
  await receive(blocked,saved,false,true);
  await receive(blocked,saved);
  assert.deepEqual(await decodeReview(await exported(blocked)),rescue);
  assert.match(await blocked.locator('.pending').innerText(),/^1 awaiting receipt/);
  await btn(blocked,'1 draft').click();
  await btn(blocked,'Resume').click();
  await blocked.getByText(/already in history/).waitFor();
  assert.equal(await btn(blocked,'Save reply').isDisabled(),true);
  await btn(blocked,'Discard').click();
  await blocked.locator('dialog').waitFor({state:'hidden'});
  await reload(blocked);
  await blocked.locator('.more summary').click();
  await btn(blocked,'Acknowledge receipt').click();
  await btn(blocked,'Record receipt').click();
  await blocked.locator('dialog').waitFor({state:'hidden'});
  const localReceipt=await decodeReview(await exported(blocked));
  assert.deepEqual(localReceipt.events.at(-1).targets,[rescue.events[0].id]);
  assert.match(await blocked.locator('.pending').innerText(),/^1 awaiting receipt/);
  const delivered=await encodeReview(append(rescue,{kind:'receipt',id:'from-recipient',
    at:'2026-06-22T10:15:00Z',author:'Engineer',trade:'Joinery',
    issue:rescue.events[0].id,targets:[rescue.events[1].id]}));
  await receive(blocked,delivered);
  await receive(blocked,delivered);
  await reload(blocked);
  await count(blocked,'.pending',0);
  const final=await decodeReview(await exported(blocked));
  assert.equal(final.events.length,4);
  assert.deepEqual(final.events.slice(0,2),rescue.events);
  await blocked.context().close();
  console.log('A recovered reply stayed pending after restart, draft discard and a local receipt until the remote receipt arrived twice.');
  assert.deepEqual(errors,[]);
  assert.deepEqual(network,[]);
  console.log('Linked room return, description, hold, trade filter, image view and storage fallback passed.');
} catch(error) {
  console.error(errors);
  for(const [i,context] of browser.contexts().entries()) {
    const page=context.pages()[0];
    if(page) {
      console.error((await page.locator('body').innerText()).slice(-410));
      await page.screenshot({path:output+'/recovery-failure-'+i+'.png',fullPage:true,timeout:4000}).catch(()=>{});
    }
  }
  throw error;
} finally {await browser.close()}
