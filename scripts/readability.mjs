// Check text alternatives and sample the backing pixels axe cannot resolve behind SVG text.
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';

export async function checkReadability(browser,output) {
  const context=await browser.newContext({offline:true,viewport:{width:1376,height:900},deviceScaleFactor:2,reducedMotion:'reduce'});
  const page=await context.newPage();
  page.setDefaultTimeout(40000);
  const action=name=>page.getByRole('button',{name,exact:true});
  const report={browser:browser.version(),trees:{},labels:[],errors:[]};
  page.on('pageerror',e=>report.errors.push(e.message));
  const visibleText=async(key,locator,strings)=>{
    const tree=await locator.ariaSnapshot();
    report.trees[key]=tree;
    for(const expected of strings) assert.ok(tree.includes(expected),'Missing from '+key+' — '+expected+'\n'+tree);
  };
  const luminance=rgb=>rgb.reduce((sum,n,i)=>{
    const c=n/255;
    return sum+[.2126,.7152,.0722][i]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
  },0);
  async function inspect(name,svg) {
    await svg.evaluate(s=>s.scrollIntoView({block:'center'}));
    const labels=await svg.locator('text').evaluateAll(nodes=>nodes.map(n=>{
      const {x,y,right,bottom}=n.getBoundingClientRect();
      const frame=n.ownerSVGElement.getBoundingClientRect();
      const cropped=right<=frame.left || bottom<=frame.top || x>=frame.right || y>=frame.bottom;
      const rgb=getComputedStyle(n).fill.match(/\d+/g).map(Number);
      return {box:[x,y,right,bottom].map(a=>Math.round(a*devicePixelRatio)),rgb,cropped,text:n.textContent.replace(/\s+/g,' ')};
    }));
    assert.ok(labels.length>=5);
    const normal=PNG.sync.read(await page.screenshot({path:output+'/'+name+'.png'}));
    const style=await page.addStyleTag({content:'dialog svg text{visibility:hidden !important}'});
    const backdrop=PNG.sync.read(await page.screenshot());
    await style.evaluate(el=>el.remove());
    for(const {box:[x,y,right,bottom],rgb,cropped,text} of labels){
      const ink=luminance(rgb);
      const ratios=[];
      for(let i=Math.max(0,y);i<Math.min(normal.height,bottom);i++) {
        for(let j=Math.max(0,x);j<Math.min(normal.width,right);j++){
          const n=(i*normal.width+j)*4;
          const color=backdrop.data.subarray(n,n+3);
          // Only sample pixels affected by the glyph. Use its declared ink
          // against the underlying surface, never an anti-aliased edge color.
          if (![0,1,2].some(k=>Math.abs(color[k]-normal.data[n+k])>=8)) continue;
          const paper=luminance([...color]);
          ratios.push((Math.max(ink,paper)+.05)/(Math.min(ink,paper)+.05));
        }
      }
      report.labels.push({name,text,cropped,samples:ratios.length,min:ratios.length?+Math.min(...ratios).toFixed(3):null});
    }
  }
  try{
    await page.goto(pathToFileURL(resolve('dist/review.html')).href);
    await page.locator('[data-ready]').waitFor();
    const inspector=page.locator('.inspector');
    await inspector.locator('.location summary').click();
    await visibleText('current',inspector,['Wall shelf','R-07','1000, 3000, 1500 mm','1000, 1000, 1500 mm','Direction','Up']);
    await page.locator('[data-issue=N2]').click();
    await visibleText('held',inspector,['Pendant light','Recorded on revision 01','No mark was placed','Open original']);
    await action('Confirm new location').click();
    await visibleText('confirm',page.locator('dialog'),['Reason for this location','X (mm)','Y (mm)','Z (mm)','Describe the location','revision 02']);
    await inspect('confirm-plan',page.locator('#picker svg'));
    await page.keyboard.press('Escape');
    await page.setViewportSize({width:390,height:844});
    await action('Client').click();
    await page.getByLabel('Review source').selectOption('D-104');
    await action('Compare revisions').click();
    await visibleText('differentSheets',page.locator('dialog'),['Original · Revision C','Current · Revision D','470, 310 px','Mark withheld']);
    for (const [i,rev] of ['C','D'].entries()) await inspect('sheet-'+rev,page.locator('.compare-grid svg').nth(i));
    await page.keyboard.press('Escape');
    await page.setViewportSize({width:320,height:720});
    await page.getByLabel('Review source').selectOption('F-07');
    await visibleText('photo',inspector,['Conduit by the sleeve','864, 395 px','top-left origin','F-07']);
    await action('Add issue').click();
    await visibleText('capture',page.locator('dialog'),['Tap the image or enter full-page pixels','X (px)','Y (px)','Describe the location']);
    // The intentionally tighter D crop excludes a duplicate page footer.
    // Check the primary revision label independently. Any other invisible
    // text and any low-contrast backing pixel need investigation.
    const visible=report.labels.filter(r=>!r.cropped);
    const pending=visible.filter(r=>!r.samples||r.min<4.5);
    const clipped=report.labels.filter(r=>r.cropped);
    assert.ok(clipped.every(r=>r.name==='sheet-D' && r.text==='D-104 · D' && !r.samples));
    assert.ok(visible.some(r=>r.name==='sheet-D' && r.text==='D-104 / REV D'));
    assert.deepEqual(pending,[]);
    assert.deepEqual(report.errors,[]);
    console.log('Readability',Object.keys(report.trees).length,'accessibility trees,',visible.length,
      'visible labels, minimum ink contrast',Math.min(...visible.map(r=>r.min)), 'cropped',clipped.length);
  } finally {
    await writeFile(output+'/visible-evidence.json',JSON.stringify(report,null,2));
    await context.close();
  }
}
