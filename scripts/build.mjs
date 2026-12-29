import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { buildPilot } from '../pilot/fixtures.mjs';
import { encodeReview, selectIssues } from '../src/index.mjs';
import { schemas } from '../src/schema.mjs';

const pilot=await buildPilot();
const escapeText=text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;');
const license=await readFile('LICENSE','utf8');
const notice=await readFile('NOTICE','utf8');
const notices=(await Promise.all(['fflate','@xmldom/xmldom','@noble/hashes'].map(async name=>
  name+'\n\n'+(await readFile('node_modules/'+name+'/LICENSE','utf8')).trim()
))).join('\n\n')+'\n';
const bundle=await build({entryPoints:['ui/application.mjs'],platform:'browser',bundle:true,
  minify:true,format:'iife',write:false,target:['es2023'],legalComments:'inline'});
const js=bundle.outputFiles[0].text;
const css=(await Promise.all(['app','dialogs'].map(f=>readFile('ui/'+f+'.css','utf8')))).join('\n');
const html=`<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'">
<title>Review Exchange · Construction &amp; Engineering</title>
<style>${css}</style></head>
<body><div id="app"><p>Opening local review…</p><noscript>Use a browser with JavaScript enabled to open this file offline.</noscript></div>
<dialog aria-labelledby="dialog-title"></dialog>
<div id="status" role="status" aria-live="polite"></div>
<template id="project-notices">${escapeText(notice+'\n'+license)}</template>
<template id="third-party-notices">${escapeText(notices)}</template>
<script type="application/json" id="pilot">${JSON.stringify(pilot).replaceAll('<','\\u003c')}</script>
<script>${js.replace(/<\/script/gi,'<\\/script')}</script>
</body></html>\n`;

await mkdir('dist/examples',{recursive:true});
await writeFile('dist/review.html',html);
await writeFile('dist/THIRD-PARTY-NOTICES.txt',notices);
await writeFile('dist/pilot-sources.json',JSON.stringify(pilot.packet.artifacts,null,2)+'\n');
const examples={room:['N1','N2','N3'],bracket:['D1'],field:['M1','F1']};
for (const [key,ids] of Object.entries(examples)) {
  const selection=selectIssues(pilot.packet,ids);
  await writeFile('dist/examples/'+key+'.review.json',await encodeReview(selection));
}
const schema={$schema:'https://json-schema.org/draft/2020-12/schema',title:'Review Exchange 1',...schemas.envelope};
await writeFile('dist/review.schema.json',JSON.stringify(schema,null,2)+'\n');
console.log('Built offline review ('+Buffer.byteLength(html)+' bytes), schema and three examples.');
