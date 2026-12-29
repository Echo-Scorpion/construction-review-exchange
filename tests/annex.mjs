// Independent drawing and room pair. Keys identify immutable sources, never "latest".
export const room = {
  key:'alcove-3', kind:'room', id:'ALCOVE', revision:'03', frame:'RH_Z_UP',
  fingerprint:'1'.repeat(64), origin_mm:[0,0,0], bounds_mm:[8000,5000,4000],
  components:['trim','rail']
};
export const sheet = {
  key:'rail-C', kind:'sheet', id:'A-09', revision:'C', frame:'PAGE_PX',
  fingerprint:'2'.repeat(64), page:2, size:[800,600], crop:[50,100,700,400], rotation:0
};
export const revision = {
  ...sheet, key:'rail-D', revision:'D', fingerprint:'3'.repeat(64), rotation:90, crop:[100,50,600,500]
};
export const by = { author:'Field team', trade:'Interiors', at:'2026-04-05T12:01:00Z' };
export const mark = {point:[220,310], description:'Third rail, lower return'};
export const issue = {kind:'issue', id:'T-9', title:'Handrail finish', source:sheet.key, ...by,
  location:mark, text:'  Round this edge? ↗\n', attachments:[]};
export const roomIssue = { ...issue, id:'T-2', source:room.key, title:'End trim',
  location:{unit:'cm', pin:[110,200,220], eye:[110,100,220], direction:[0,1,0], up:[0,0,1],
    projection:{kind:'perspective', fov:55, aspect:16/9}, component:'trim', description:'Trim edge'} };
export const moved = {
  ...by, kind:'relocate', id:'R1', issue:issue.id, parents:[issue.id], source:revision.key,
  confirmed:true, reason:'Compared dimension at the new return', location:{...mark, point:[250,320]}
};
export const packet = { format:'review/1', project:'ANNEX',
  artifacts:[room,sheet,revision], events:[issue,roomIssue], media:[] };
export const active = item => ({...item, project:packet.project});
