import { toDisplay } from '../src/location.mjs';

const ink='#344b5b', gray='#6e858d', accent='#bc602d';
const secondaryText='#405d6d', accentText='#952f0e';
const line=(x1,y1,x2,y2,color=ink,w=1,dash='none')=>
  `<path d="M${x1} ${y1}L${x2} ${y2}" fill="none" stroke="${color}" stroke-width="${w}" stroke-dasharray="${dash}"/>`;
const label=(x,y,str,size=15,color=ink,align='start')=>
  `<text x="${x}" y="${y}" text-anchor="${align}" font-family="Arial,sans-serif" font-size="${size}" font-weight="600" fill="${color}">${str}</text>`;

function dimension(x,x2,y,caption) {
  return line(x,y,x2,y,gray)+[x,x2].map(a=>line(a-6,y+6,a+6,y-6,gray,1.8)+line(a,y-13,a,y+15,gray)).join('')+
    label((x+x2)/2,y-9,caption,16,ink,'middle');
}

export function planScene({shelf,light,sign}) {
  const cx=100+light[0]/10,cy=470-light[1]/10;
  return `<g stroke-linejoin="round">
    <rect x="100" y="70" width="600" height="400" fill="#fbfaf5" stroke="${ink}" stroke-width="5"/>
    <path d="M100 470V70H289M390 70H700" stroke="${ink}" stroke-width="11" fill="none"/>
    <path d="M289 70H390" stroke="#fbfaf5" stroke-width="6"/>
    <path d="M289 70V171A101 101 0 0 0 390 70" fill="none" stroke="${gray}" stroke-width="2"/>
    <path d="M457 70H661" stroke="#afced0" stroke-width="7"/>
    <path d="M105 248V454" stroke="#c78754" stroke-width="7"/>
    <g fill="#e2e9e5" stroke="${ink}" stroke-width="1.6">
      <rect x="113" y="78" width="164" height="104"/>
      <rect x="${100+shelf[0]/10-76}" y="136" width="152" height="34" fill="#ebcc9d"/>
      <rect x="264" y="295" width="222" height="99" rx="3" fill="#ebcc9d"/>
      <circle cx="305" cy="424" r="22"/><circle cx="419" cy="424" r="22"/>
      <rect x="${100+sign[0]/10-7}" y="76" width="34" height="6"/>
      <circle cx="653" cy="154" r="35" fill="#c1d1bf"/>
      <circle cx="${cx}" cy="${cy}" r="36" fill="none" stroke-dasharray="5 3"/>
    </g>
    ${dimension(100,700,37,'6 000 mm')}
    <g transform="translate(64,470) rotate(-90)">${dimension(0,400,0,'4 000 mm')}</g>
    ${label(193,210,'Shelf',15,ink,'middle')}${label(420,108,'Sign',15,ink,'middle')}
    ${label(cx,cy+61,'Pendant',15,ink,'middle')}${label(375,352,'Worktable',16,ink,'middle')}
    ${line(cx-15,cy-15,cx+15,cy+15)}${line(cx-15,cy+15,cx+15,cy-15)}
    ${label(100,506,'0, 0',14)}${line(151,501,251,501,ink,3)}${label(269,506,'+X',13)}
    ${line(735,456,735,366,ink,2)}${label(735,351,'+Y',13,ink,'middle')}
    <path d="M735 357L728 373H742Z" fill="${ink}"/>
  </g>`;
}

function bracket({hole:[x,y],datum}) {
  const bolt=(cx,cy)=>`<g stroke="${ink}"><circle cx="${cx}" cy="${cy}" r="28" fill="#fff" stroke-width="3"/>
    <circle cx="${cx}" cy="${cy}" r="38" fill="none" stroke-width="1.5" stroke-dasharray="4 3"/>
    ${line(cx-55,cy,cx+55,cy,gray,1.4,'12 5 2 5')}${line(cx,cy-55,cx,cy+55,gray,1.4,'12 5 2 5')}</g>`;
  return `<path d="M164 232H780Q800 232 800 252V373Q800 393 780 393H380V477Q380 495 362 495H164Z"
    fill="#e9f0f1" stroke="${ink}" stroke-width="4"/>
    <path d="M164 232H205V495H164Z" fill="#c5d6d9" stroke="${ink}" stroke-width="2"/>
    ${Array.from({length:14},(_,i)=>line(164,263+16*i,205,241+16*i,gray)).join('')}
    ${bolt(x,y)}${bolt(290,421)}
    ${line(205,228,205,155,gray)}${line(x,251,x,155,gray)}
    ${dimension(205,x,176,datum+' mm')}
    ${line(205,501,205,546,gray)}${line(800,403,800,546,gray)}${dimension(205,800,530,'370 mm')}
    <path d="M${x+25} ${y-22}L728 186H825" stroke="${gray}" stroke-width="1.5" fill="none"/>
    ${label(740,175,'Ø 35',16)}
    ${line(164,440,126,440,accent,2)}${label(108,446,'A',17,accentText)}
    ${line(152,232,152,495,gray,1.5,'8 6')}
    ${label(399,428,'BENT PLATE  /  FRONT',15,secondaryText)}`;
}

function service({sleeve:[x,y],conduit}) {
  return `<rect x="142" y="189" width="700" height="288" fill="#ecf0ef" stroke="${ink}" stroke-width="3"/>
    ${Array.from({length:12},(_,i)=>line(164+i*58,190,164+i*58,477,'#d0dcde')).join('')}
    ${line(143,y,841,y,gray,1.5,'24 6 3 6')}${line(x,144,x,495,gray,1.5,'24 6 3 6')}
    <circle cx="${x}" cy="${y}" r="86" stroke="${ink}" stroke-width="6" fill="#bfcfd2"/>
    <circle cx="${x}" cy="${y}" r="69" stroke="${ink}" stroke-width="2" fill="#fff"/>
    ${line(x-14,y,x+14,y)}${line(x,y-14,x,y+14)}
    ${line(conduit,140,conduit,515,accent,19)}${line(conduit,140,conduit,515,'#f3b689',12)}
    ${line(162,217,x-64,y-65,gray,1.7)}${label(164,208,'SLEEVE',16)}
    ${line(conduit,245,740,217,gray,1.7)}${label(742,214,'POWER',16,accentText)}
    ${line(x,477,x,538,gray)}${line(conduit,476,conduit,538,gray)}
    ${dimension(x,conduit,534,'CL to CL')}${label(165,464,'BAY B',18)}
    `;
}

export function sheetScene({source,geometry}) {
  const [tx,ty]=toDisplay(source,[0,0]);
  const detail=source.id==='D-104';
  const title=detail?'MOUNTING BRACKET':'SERVICE OPENING';
  return `<g transform="translate(${tx} ${ty}) rotate(${source.rotation})">
    <rect width="1000" height="700" fill="white"/>
    <rect x="19" y="19" width="962" height="662" fill="none" stroke="${ink}" stroke-width="2"/>
    ${label(100,114,title,24)}${label(896,111,source.id+' / REV '+source.revision,17,ink,'end')}
    ${line(100,132,900,132,ink,2)}
    ${detail?bracket(geometry):service(geometry)}
    ${line(100,560,900,560,ink,2)}
    ${label(100,590,'REVIEW ONLY',17,accentText)}
    ${label(310,590,'ILLUSTRATIVE  /  DO NOT SCALE',15)}
    ${label(897,590,'SHEET 0'+source.page,15,ink,'end')}
    ${label(970,668,source.id+'  ·  '+source.revision,16,ink,'end')}
  </g>`;
}
