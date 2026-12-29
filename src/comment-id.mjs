import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

// The same UUIDv8 is needed in the synchronous native merger and the BCF
// exporter. The namespace tuple contains only strings, so JSON array order
// completely determines its canonical bytes.
export function guid(project,role,key) {
  const data=JSON.stringify(['review/1',project,role,key]);
  const d=bytesToHex(sha256(utf8ToBytes(data)));
  return [d.slice(0,8),d.slice(8,12),'8'+d.slice(13,16),
    (8+(parseInt(d[16],16)&3)).toString(16)+d.slice(17,20),d.slice(20,32)].join('-');
}

export const projected=/^bcf-([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/;
export const projectedReply=row=>row.kind==='reply'&&projected.test(row.id);
export const replyTag=id=>'Review reply '+id;

// No hashing on the ordinary review-only path. The key is the projected
// identity, never the words of a comment or its visual proximity to a mark.
export function projectionIndex(project,events) {
  const index=new Map();
  if (!events.some(e=>projectedReply(e)||e.targets?.some(id=>projected.test(id)))) return index;
  for(const row of events) {
    if (row.kind==='receipt'||projectedReply(row)) continue;
    const alias='bcf-'+guid(project,'comment',row.id);
    if (index.has(alias)&&index.get(alias).id!==row.id) throw new Error('BCF identity collision');
    index.set(alias,row);
  }
  return index;
}
