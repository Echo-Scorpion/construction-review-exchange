import { append, canonical } from './review.mjs';
import { requireThat } from './schema.mjs';
import { readBCF } from './bcf-read.mjs';
import { issueBinding, originalLink } from './bcf-write.mjs';
import { guid, projected, replyTag } from './comment-id.mjs';

export { exportBCF } from './bcf-write.mjs';
export { readBCF };

// Compare only exact instants represented by the review format. Date.parse
// alone normalizes impossible calendar days and truncates sub-milliseconds.
function instant(value) {
  const parts=/^(\d{4}-\d\d-\d\d)T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3}0*)?(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))$/.exec(value);
  if (!parts) return NaN;
  const ms=Date.parse(value),day=Date.parse(parts[1]+'T00:00:00Z');
  if (!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==parts[1]) return NaN;
  return ms;
}

function diff(left,right,path,changes) {
  if (left===right) return;
  if (left==null&&right==null) return;
  if (Array.isArray(left) && ['topics','views','comments'].includes(path.split('.').at(-1))) {
    const keyed=rows=>Object.fromEntries((rows??[]).map(row=>[row.guid,row]));
    return diff(keyed(left),keyed(right),path,changes);
  }
  if ((left&&typeof left==='object')||(right&&typeof right==='object')) {
    const keys=new Set([...Object.keys(left??{}),...Object.keys(right??{})]);
    if (keys.size) {
      for (const key of keys) diff(left?.[key],right?.[key],path?path+'.'+key:key,changes);
      return;
    }
    if (canonical(left)===canonical(right)) return;
  }
  // Equivalent UTC offsets and fractional precision have the same instant.
  if (path.endsWith('.at') && instant(left)===instant(right)) return;
  changes.push({field:path,kind:right==null?'missing':left==null?'added':'changed',
    expected:left??null,received:right??null});
}

const unedited=c=>!Object.hasOwn(c,'modifiedAt') && !Object.hasOwn(c,'modifiedAuthor');
const plainReply=c=>c && projected.test('bcf-'+c.guid) && c.viewpoint===null && unedited(c)
  && c.text?.trim() && c.author?.trim() && c.text.length<=4000 && c.author.length<=96 &&
  Number.isFinite(instant(c.at));
const sameComment=(a,b)=>b && unedited(b) && a.text===b.text && a.author===b.author && a.viewpoint===b.viewpoint
  && instant(a.at)===instant(b.at);

function sameSource(expected,topic,source) {
  // The displayed artifact can be a successor. A shared title, a matching
  // header or even an identical camera cannot identify the earlier evidence.
  const identity=t=>t.labels.filter(label=>/^(Issue|Source|Revision) /.test(label));
  const origin=originalLink(source.binding);
  return topic.reference && topic.reference===source.reference && topic.header.length===1 &&
    canonical(topic.header)===canonical(expected.header) &&
    canonical(identity(topic))===canonical(identity(expected)) &&
    topic.referenceLinks.length===1 && topic.referenceLinks[0]===origin &&
    expected.referenceLinks?.length===1 && expected.referenceLinks[0]===origin &&
    topic.description===expected.description && topic.title===expected.title &&
    topic.author===expected.author && instant(topic.at)===instant(expected.at);
}

function threadMismatch(report,received,expected,topic,source) {
  if (report.project!==received.project) return 'project_mismatch';
  if (!expected || !source) return 'unknown_topic';
  if (!sameSource(expected,topic,source)) return 'original_evidence';
  if (topic.status!==expected.status || topic.type!==expected.type) return 'workflow_changed';
  const byId=new Map(topic.comments.map(c=>[c.guid,c]));
  if (!expected.comments.every(c=>sameComment(c,byId.get(c.guid)))) return 'history_changed';
}

function candidateReplies(report,received,changes) {
  const offers=[],withheld=[];
  const known=new Set(report.expected.topics.flatMap(t=>t.comments.map(c=>c.guid)));
  for(const topic of received.topics) {
    const expected=report.expected.topics.find(t=>t.guid===topic.guid);
    const source=report.topics.find(t=>t.guid===topic.guid);
    const mismatch=threadMismatch(report,received,expected,topic,source);
    for(const comment of topic.comments) {
      if (known.has(comment.guid)) continue;
      const hold=reason=>withheld.push({topic:topic.guid,guid:comment.guid,reason});
      if (mismatch) {hold(mismatch);continue}
      if (!unedited(comment)) {hold('modified_comment');continue}
      if (comment.viewpoint) {hold('linked_view');continue}
      if (!plainReply(comment)) {hold('unusable_text');continue}
      // A decision reason can also look like a plain comment. For our UUIDv8
      // projection require positive identification as a reply before offering it.
      if (comment.guid[14]==='8'&&!topic.labels.includes(replyTag(comment.guid))) {
        changes.push({kind:'unsupported',field:'topics.'+topic.guid+'.comments.'+comment.guid+'.unverified_reply_kind'});
        hold('unverified_reply_kind');
        continue;
      }
      offers.push({project:report.project,issue:source.id,source:source.source,reference:source.reference,binding:source.binding,
        link:topic.referenceLinks[0],topic:topic.guid,original:expected.comments[0].text,title:expected.title,comment});
    }
  }
  return {offers,withheld};
}

// A comparison can offer a new textual response. It never trusts geometry,
// receipt state, external workflow status or the contents of any referenced URL.
export async function compareBCF(report,bytes) {
  requireThat(report?.format==='review-bcf/1','Expected an export report');
  const received=await readBCF(bytes);
  const changes=received.unsupported.map(field=>({field,kind:'unsupported'}));
  diff({...report.expected,unsupported:[]},{...received,unsupported:[]},'',changes);
  const {offers,withheld}=candidateReplies(report,received,changes);
  return {changes,offers,withheld,received};
}

export async function receiveReply(packet,offer,confirmed) {
  requireThat(confirmed===true,'Confirm the returned text before adding it to history');
  packet=structuredClone(packet);
  offer=structuredClone(offer);
  const {comment,issue}=offer;
  const original=packet.events.find(e=>e.kind==='issue' && e.id===issue);
  const source=packet.artifacts.find(s=>s.key===offer.source);
  const reference=source&&['urn','review',packet.project,source.id,encodeURIComponent(source.revision),
    source.frame,'sha256',source.fingerprint].join(':');
  requireThat(original && plainReply(comment) && offer.topic===guid(packet.project,'topic',issue) &&
    offer.link===originalLink(offer.binding) && offer.project===packet.project && original.title===offer.title &&
    original.text===offer.original && source && offer.reference===reference &&
    offer.binding===await issueBinding(packet,original) &&
    packet.artifacts.some(a=>a.key===original.source && a.id===source.id && a.kind===source.kind),
    'Returned comment does not match this issue');
  return append(packet,{kind:'reply',issue,id:'bcf-'+comment.guid,trade:'BCF response',
    text:comment.text,author:comment.author,at:new Date(instant(comment.at)).toISOString(),attachments:[]});
}
