import { check, schemas, requireThat } from './schema.mjs';
import { assessObservation, checkSource } from './location.mjs';
import { projectedReply, projectionIndex } from './comment-id.mjs';

export function canonical(value) {
  if (Array.isArray(value)) return '['+value.map(canonical).join(',')+']';
  if (value && typeof value==='object') return '{'+Object.keys(value).sort()
    .map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
  return JSON.stringify(value);
}

function unique(records,key) {
  const index=new Map();
  for (const row of records) {
    requireThat(!index.has(row[key]),'Duplicate identifier '+row[key]);
    index.set(row[key],row);
  }
  return index;
}
const issueOf=e=>e.kind==='issue'?e.id:e.issue;
const includesRow=(map,id,label='record')=>{
  requireThat(map.has(id),'Unknown '+label+' '+id);
  return map.get(id);
};
const isDecision=e=>['issue','relocate','hold'].includes(e.kind);

// Validate the entire history before exposing any part of it. Delivery order may
// interleave independent branches, but references must always point backwards.
export function indexReview(packet) {
  check(schemas.packet,packet);
  const media=unique(packet.media,'id');
  const sources=unique(packet.artifacts,'key');
  for (const source of sources.values()) checkSource(source,media);
  const events=new Map(), heads=new Map(), received=new Set(), histories=new Map();
  const projected=projectionIndex(packet.project,packet.events);
  const receiptAliases=new Map();
  for (const event of packet.events) {
    const {kind,id,parents,targets,attachments}=event;
    requireThat(!events.has(id),'Duplicate event '+id);
    requireThat(!(projectedReply(event)&&projected.has(id)),'Duplicate BCF identity '+id);
    const issue=issueOf(event);
    if (kind==='issue') {
      heads.set(issue,new Set([id]));
      histories.set(issue,[]);
    }
    const tips=includesRow(heads,issue,'issue');
    const links=parents??targets??[];
    requireThat(new Set(links).size===links.length,'Repeated history reference');
    const resolvedTargets=new Set();
    for (const reference of links) {
      // Keep the exact ID the recipient saw, including when an initially
      // imported BCF projection was later replaced by its native reply.
      const original=targets && !events.has(reference)?projected.get(reference):null;
      if (original) {
        requireThat(original.kind==='reply','Receipt alias must refer to a reply');
        receiptAliases.set(reference,original.id);
      }
      const row=includesRow(events,original?.id??reference,'event');
      requireThat(issueOf(row)===issue,'History links must stay within an issue');
      if (parents) {
        requireThat(isDecision(row),'Invalid decision parent');
        tips.delete(reference);
      } else {
        requireThat(row.kind!=='receipt','Cannot acknowledge a receipt');
        requireThat(!resolvedTargets.has(row.id),'Repeated receipt target');
        resolvedTargets.add(row.id);
        received.add(row.id);
      }
    }
    if (parents) tips.add(id);
    if (event.source) {
      const source=includesRow(sources,event.source,'artifact');
      if (kind==='relocate') {
        const original=sources.get(events.get(issue).source);
        requireThat(original.kind===source.kind && original.id===source.id,
          'Cannot move a review to another artifact');
        const result=assessObservation(event,source,source);
        requireThat(result.code==='current','Invalid relocation '+result.code);
      } else {
        requireThat(!event.location.pin || source.kind==='room','Point requires a room');
        requireThat(!event.location.point || source.kind!=='room','Image mark requires a sheet or photo');
      }
    }
    if (attachments) {
      requireThat(new Set(attachments).size===attachments.length,'Repeated attachment');
      for (const id of attachments) includesRow(media,id,'attachment');
    }
    histories.get(issue).push(event);
    events.set(id,event);
  }
  return {events,media,sources,heads,received,histories,receiptAliases};
}

export function openReview(input,active) {
  const packet=structuredClone(input);
  const {events,sources,heads,received,histories,receiptAliases}=indexReview(packet);
  const target=structuredClone(active);
  requireThat(!target || target.project===packet.project,'project_mismatch');
  const tips=id=>[...includesRow(heads,id,'issue')];
  function observation(id) {
    const event=includesRow(events,id,'event');
    if (event.kind==='hold') return {code:'on_hold'};
    requireThat(!!event.source,'No location for '+id);
    return assessObservation(event,sources.get(event.source),target);
  }
  return Object.freeze({
    issues:[...heads.keys()],
    heads:tips,
    original(id) { return structuredClone(includesRow(histories,id,'issue')[0]); },
    history(id) { return structuredClone(includesRow(histories,id,'issue')); },
    acknowledged(id) {
      const actual=receiptAliases.get(id)??id;
      includesRow(events,actual,'event');
      return received.has(actual);
    },
    receiptTarget(id) { return receiptAliases.get(id)??id; },
    observation,
    decision(id) {
      const keys=tips(id);
      return keys.length===1 ? observation(keys[0]) : {code:'conflict'};
    }
  });
}

function combine(left,right,key) {
  const result=[...left];
  const entries=unique(left,key);
  for (const item of right) {
    const before=entries.get(item[key]);
    if (before) {
      requireThat(canonical(item)===canonical(before),'Identifier collision '+item[key]);
    } else {
      result.push(item);
      entries.set(item[key],item);
    }
  }
  return result;
}

// A BCF comment is a partial projection. Preserve the richer native record
// at the earliest occurrence without changing receipt or decision payloads.
function combineEvents(packet,additional) {
  const aliases=projectionIndex(packet.project,[...packet.events,...additional]);
  function richer(row) {
    if (!projectedReply(row) || !aliases.has(row.id)) return row;
    const native=aliases.get(row.id);
    requireThat(native.kind==='reply' && row.issue===native.issue &&
      row.text===native.text && row.author===native.author && Date.parse(row.at)===Date.parse(native.at) &&
      row.trade==='BCF response' && !row.attachments.length,
    'BCF identity collision '+row.id);
    return native;
  }
  return combine(packet.events.map(richer),additional.map(richer),'id');
}

// A retry is the same operation only if the complete payload agrees.
export function append(packet,event,images=[]) {
  const {events,heads}=indexReview(packet);
  check(schemas.event,event,'event');
  requireThat(Array.isArray(images),'Expected attachments');
  unique(images,'id');
  for (const image of images) requireThat(event.attachments?.includes(image.id),'Unused new image');
  if (event.parents && !events.has(event.id)) {
    const expected=includesRow(heads,event.issue,'issue');
    requireThat(expected.size===event.parents.length && event.parents.every(id=>expected.has(id)),
      'This selection is stale. Review every current branch.');
  }
  const result={...packet,events:combineEvents(packet,[event]),media:combine(packet.media,images,'id')};
  indexReview(result);
  return structuredClone(result);
}

export function merge(left,right) {
  indexReview(left);
  indexReview(right);
  requireThat(left.project===right.project,'project_mismatch');
  const result={...left,artifacts:combine(left.artifacts,right.artifacts,'key'),
    events:combineEvents(left,right.events),media:combine(left.media,right.media,'id')};
  indexReview(result);
  return structuredClone(result);
}

// Select complete histories only. Do not send unrelated notes, photos or sources.
export function selectIssues(packet,ids) {
  const {histories}=indexReview(packet);
  const selected=new Set(ids);
  for (const id of selected) includesRow(histories,id,'issue');
  const events=packet.events.filter(e=>selected.has(issueOf(e)));
  const sources=new Set(events.map(e=>e.source));
  const artifacts=packet.artifacts.filter(a=>sources.has(a.key));
  const images=new Set([...events.flatMap(e=>e.attachments??[]),...artifacts.map(a=>a.image)]);
  const media=packet.media.filter(m=>images.has(m.id));
  const result={...packet,artifacts,events,media};
  indexReview(result);
  return structuredClone(result);
}

export function handoff(packet,id,context) {
  const selected=selectIssues(packet,[id]);
  const {project,events,artifacts,media}=selected;
  const {receiptAliases}=indexReview(selected);
  if (context!==undefined) check(schemas.context,context,'context');
  return {purpose:'review_only',project,issue:id,history:events,artifacts,
    evidence:media.map(({id,sha256})=>({id,sha256})),
    ...(receiptAliases.size?{receiptAliases:Object.fromEntries(receiptAliases)}:{}),
    ...(context===undefined?{}:{context:structuredClone(context)})};
}
