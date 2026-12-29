import { MAX_FILE } from '../src/index.mjs';
import { compareBCF, exportBCF } from '../src/bcf.mjs';
import { active, currentItem, reasons, shortId } from './state.mjs';
import { escape as h, scene, illustration, pngSnapshot } from './scene.mjs';
import { button } from './view.mjs';
import { latestOnly } from './workspace.mjs';
import { download } from './dialogs.mjs';

const codes={...reasons,unsupported_sheet:'Drawing marks and sheet transforms require the review file.',
  unsupported_photo:'Image regions and field evidence require the review file.',
  nonlocal_origin:'The local origin is outside this profile.'};

function topicList(report) {
  return report.topics.map(t=>`<details>
    <summary>${h(shortId(t.id))} · ${t.viewpoint?'Camera and mark':'Text only'}</summary>
    <p>${t.viewpoint?'The file includes a PNG of the marked view.':h(codes[t.code]??t.code)}</p>
    <p class="caption">Keep these fields in the review file</p>
    <ul>${t.unsupported.map(key=>`<li>${h(key)}</li>`).join('')}</ul>
    <p class="caption">Mapped into BCF</p>
    <ul>${t.transformed.map(key=>`<li>${h(key)}</li>`).join('')}</ul>
  </details>`).join('');
}

const manualReasons={
  project_mismatch:'The project is different or missing.',
  unknown_topic:'This topic was outside the export.',
  original_evidence:'The original evidence could not be verified.',
  history_changed:'The earlier conversation has changed.',
  workflow_changed:'The topic type or status has changed.',
  modified_comment:'Keep the returned file to preserve the editor and edit history.',
  linked_view:'This comment refers to a view. Check that view in the returned file.',
  unusable_text:'The reply text, author or date cannot be carried over exactly.',
  unverified_reply_kind:'This entry may be a location decision. Check the review file.'
};

function differences({changes,offers,withheld},report) {
  const labels=new Map(report.topics.map(t=>[t.guid,t.id]));
  const simplify=key=>key.replace(/[a-f0-9-]{36}/gi,id=>labels.get(id)??id.slice(0,6));
  const heading=changes.length?changes.length+' field differences':'Compared fields agree';
  const manual=[...new Set(withheld.map(row=>(labels.get(row.topic)??row.topic.slice(0,8))+' · '+manualReasons[row.reason]))];
  return `<h3>${heading}</h3><p>The review file stays unchanged. Returned geometry is never applied.</p>
    ${manual.length?`<div class="notice"><strong>Check separately · ${withheld.length}</strong>
      ${manual.map(sentence=>`<p>${h(sentence)}</p>`).join('')}</div>`:''}
    <ul class="losses">${changes.map(c=>`<li><b>${c.kind}</b> ${h(simplify(c.field))}</li>`).join('')}</ul>
    ${button('differences','Save comparison','download')}
    ${offers.map((offer,i)=>`<div class="context">
      <b>${shortId(offer.issue)} · ${h(offer.comment.author)}</b>
      <p>${h(offer.comment.text)}</p>
      ${button('accept-text','Add text reply','reply','primary','data-offer="'+i+'"')}
    </div>`).join('')}`;
}

export async function engineering(selection,{v,show,appendReply,announce}) {
  const area=show('BCF XML 3.0','<p role="status">Preparing the field report…</p>');
  const room=currentItem(v.catalog,'R-07');
  const {bytes,report}=await exportBCF(selection,active(selection,room),{
    snapshot:async({source,location})=>{
      const view=scene(room,'camera',location);
      const svg=illustration(view,'Review mark on revision '+source.revision,location);
      return pngSnapshot(svg,view.width,view.height);
    }
  });
  if (!area.isConnected) return;
  const views=report.topics.filter(t=>t.viewpoint).length;
  area.innerHTML=`<p>${report.topics.length} topics · ${views} saved views on ${room.source.id} revision ${room.source.revision}</p>
    <div class="notice"><strong>Send the review file too</strong>
      <p>Some viewers drop marks or source references. Only confirmed room locations on this revision include a viewpoint. The review file keeps the original evidence.</p>
    </div>
    <div class="topic-list">${topicList(report)}</div>
    <div class="issue-actions">${button('bcf','Download BCF','download','primary')}
      ${button('report','Download field report','paper')}</div>
    <h3>Check a return</h3>
    <p class="caption">Compare a file returned by a viewer with this export. Use the same issue selection as the original export.</p>
    <label>Returned BCF file<input type="file" accept=".bcf,.bcfzip,.zip" id="return-bcf"></label>
    <div id="bcf-check" role="status"></div>`;
  const choose=area.querySelector('#return-bcf'),result=area.querySelector('#bcf-check');
  const filename=selection.project;
  area.querySelector('[data-action=bcf]').onclick=()=>download(filename+'.bcf',bytes,'application/octet-stream');
  area.querySelector('[data-action=report]').onclick=()=>download(filename+'.bcf-report.json',JSON.stringify(report,null,2));
  const latest=latestOnly();
  choose.onchange=async()=>{
    result.textContent='Checking return…';
    announce('');
    try {
      await latest(async()=>{
        const file=choose.files[0];
        if (!file || file.size>MAX_FILE) throw new Error('Choose a BCF file up to 24 MiB.');
        return compareBCF(report,new Uint8Array(await file.arrayBuffer()));
      },comparison=>{
        if (!area.isConnected) return;
        result.innerHTML=differences(comparison,report);
        result.querySelector('[data-action=differences]').onclick=()=>download(
          filename+'.comparison.json',JSON.stringify(comparison,null,2));
        for (const button of result.querySelectorAll('[data-offer]')) {
          button.onclick=async()=>{
            button.disabled=true;
            try {await appendReply(comparison.offers[Number(button.dataset.offer)])}
            catch(error) {announce(error.message,true);button.disabled=false}
          };
        }
      });
    } catch(error) {
      if (area.isConnected) result.textContent='Cannot read returned BCF. '+error.message;
    }
  };
}
