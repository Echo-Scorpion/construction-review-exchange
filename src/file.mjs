import { parseJSON } from './json.mjs';
import { check, requireThat, schemas } from './schema.mjs';
import { canonical, indexReview } from './review.mjs';

export const MAX_FILE=24*1024*1024;
export const MAX_IMAGE=4*1024*1024;
const encoder=new TextEncoder();

export async function sha256(data) {
  const buf=typeof data==='string'?encoder.encode(data):data;
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',buf));
  return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}

export function base64(bytes) {
  if (bytes.toBase64) return bytes.toBase64();
  const chunks=[];
  for (let i=0;i<bytes.length;i+=16384) chunks.push(String.fromCharCode(...bytes.subarray(i,i+16384)));
  return btoa(chunks.join(''));
}

export function imageBytes({data}) {
  let bytes;
  if (Uint8Array.fromBase64) bytes=Uint8Array.fromBase64(data);
  else {
    // Do not allocate an intermediate array of millions of JS values on a phone.
    const decoded=atob(data);
    bytes=new Uint8Array(decoded.length);
    for(let i=0;i<decoded.length;i++) bytes[i]=decoded.charCodeAt(i);
  }
  requireThat(bytes.length<=MAX_IMAGE && base64(bytes)===data,'Invalid or oversized image encoding');
  return bytes;
}

function pngSize(b,view) {
  requireThat(b.length>=57 && view.getUint32(0)===0x89504e47 && view.getUint32(4)===0x0d0a1a0a
    && view.getUint32(8)===13 && view.getUint32(12)===0x49484452,'Invalid PNG image');
  let data=false;
  for (let i=8;i+12<=b.length;) {
    const length=view.getUint32(i),kind=view.getUint32(i+4);
    i+=12+length;
    if (kind===0x49444154) data=true;
    requireThat(kind!==0x6163544c,'Animated images are unsupported');
    if (kind===0x49454e44 && i===b.length && !length && data) {
      return [view.getUint32(16),view.getUint32(20)];
    }
  }
  throw new TypeError('Incomplete PNG image');
}

function jpegSize(b,view) {
  requireThat(b.length>16 && view.getUint16(0)===0xffd8 && view.getUint16(b.length-2)===0xffd9,
    'Invalid JPEG image');
  for (let i=2;i+9<b.length && b[i]===255;) {
    if (b[i+1]===255) { i++; continue; }
    const marker=b[i+1], length=view.getUint16(i+2);
    if (length<2 || i+2+length>b.length || marker===0xda) break;
    if ([0xc0,0xc1,0xc2].includes(marker) && length>=8) return [view.getUint16(i+7),view.getUint16(i+5)];
    i+=2+length;
  }
  throw new TypeError('Unsupported JPEG image');
}

// Check headers, declared dimensions and size before browser decoding.
export function imageSize(bytes,type) {
  requireThat(bytes instanceof Uint8Array && bytes.length<=MAX_IMAGE,'Expected an image up to 4 MiB');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const size=type==='image/png'?pngSize(bytes,view):jpegSize(bytes,view);
  requireThat(size.every(n=>n>0 && n<=8192) && size[0]*size[1]<=16000000,'Unsupported image dimensions');
  return size;
}

export async function createImage(meta,bytes) {
  imageSize(bytes,meta.type);
  const image={...meta,data:base64(bytes),sha256:await sha256(bytes)};
  check(schemas.image,image,'image');
  return image;
}

async function verifyMedia(packet) {
  const dimensions=new Map();
  for (const item of packet.media) {
    const bytes=imageBytes(item);
    requireThat(await sha256(bytes)===item.sha256,'Image integrity failure '+item.id);
    dimensions.set(item.id,imageSize(bytes,item.type));
  }
  for (const source of packet.artifacts) if (source.kind==='photo') {
    const size=dimensions.get(source.image);
    requireThat(size.every((n,i)=>n===source.size[i]),'Photo dimensions do not match the image');
  }
}

function bounded(text) {
  requireThat(text.length<=MAX_FILE && encoder.encode(text).length<=MAX_FILE,'Review exceeds 24 MiB');
  return text;
}

export async function encodeReview(input) {
  const packet=structuredClone(input);
  indexReview(packet);
  requireThat(packet.media.reduce((n,m)=>n+m.data.length,0)<=MAX_FILE,'Review exceeds 24 MiB');
  const body=bounded(canonical(packet));
  await verifyMedia(packet);
  const digest=await sha256(body);
  return bounded('{"format":"review-file/1","sha256":"'+digest+'","packet":'+body+'}\n');
}

export async function decodeReview(input,{project}={}) {
  let text=input;
  if (typeof input!=='string') {
    requireThat(input instanceof Uint8Array && input.byteLength<=MAX_FILE,'Expected review bytes up to 24 MiB');
    text=new TextDecoder('utf-8',{fatal:true}).decode(input);
  }
  const file=parseJSON(bounded(text));
  check(schemas.envelope,file,'file');
  const {packet}=file;
  requireThat(await sha256(canonical(packet))===file.sha256,'Review file integrity failure');
  requireThat(project===undefined || packet.project===project,'project_mismatch');
  indexReview(packet);
  await verifyMedia(packet);
  return packet;
}
