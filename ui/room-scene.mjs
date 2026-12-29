// A small cutaway of the pilot room. Architectural surfaces are projected from
// model-space vertices for both the overview and the saved eye.
const circle=(x,y,z,r,n=28)=>Array.from({length:n},(_,i)=>{
  const a=i*2*Math.PI/n;
  return [x+r*Math.cos(a),y+r*Math.sin(a),z];
});
const tint=(hex,k)=>'#'+hex.slice(1).match(/../g)
  .map(s=>Math.round(parseInt(s,16)*k).toString(16).padStart(2,'0')).join('');
const oak='#c28b59', ink='#254354', teal='#4d7874', porcelain='#f5f1e8';

export function roomScene(projection,geometry,eye) {
  const {screen,clip}=projection;
  const out=[];
  const [ex,ey,ez]=eye??[13000,-8000,11000];
  function face(vertices,fill,stroke='none',width=.7,opacity=1) {
    const visible=clip(vertices);
    if (visible.length<3) return;
    const points=visible.map(p=>screen(p).map(n=>n.toFixed(2)).join(',')).join(' ');
    out.push(`<polygon points="${points}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" opacity="${opacity}"/>`);
  }
  function flat(x,y,z,w,d,...style) {
    face([[x,y,z],[x+w,y,z],[x+w,y+d,z],[x,y+d,z]],...style);
  }
  function north(x,y,z,w,h,...style) {
    face([[x,y,z],[x+w,y,z],[x+w,y,z+h],[x,y,z+h]],...style);
  }
  function west(x,y,z,d,h,...style) {
    face([[x,y,z],[x,y+d,z],[x,y+d,z+h],[x,y,z+h]],...style);
  }
  function box(x,y,z,w,d,h,fill,top=fill) {
    if (ex>x+w || ex<x) west(ex>x+w?x+w:x,y,z,d,h,tint(fill,.76));
    if (ey<y || ey>y+d) north(x,ey<y?y:y+d,z,w,h,tint(fill,.91));
    if (ez>=z+h || ez<z) flat(x,y,ez>=z+h?z+h:z,w,d,ez>=z+h?top:tint(fill,.65));
  }
  function round(x,y,z,r1,r2,h,fill) {
    const lower=circle(x,y,z,r1),upper=circle(x,y,z+h,r2);
    const distance=i=>(lower[i][0]-ex)**2+(lower[i][1]-ey)**2;
    const order=lower.map((_,i)=>i).sort((a,b)=>distance(b)-distance(a));
    for (const i of order) {
      const j=(i+1)%lower.length;
      const color=tint(fill,.84+.15*Math.sin(i*.224-2.5));
      face([lower[i],lower[j],upper[j],upper[i]],color,color,.35);
    }
    if (ez>=z+h) face(upper,fill);
    if (ez<z) face(lower,tint(fill,.79));
  }
  // Floor plate and polished joint lines.
  box(-95,-5,-185,6190,4100,185,'#b5bfc2','#ebe6d9');
  for (let x=0;x<6000;x+=750) for (let y=0;y<4000;y+=800) {
    flat(x,y,0,750,800,(x/750+y/800)%3?'#e8e4d9':'#e3e0d6','#ccc9c0',.65);
  }
  flat(0,0,1,300,4000,'#65767a','none',0,.12);
  flat(0,3630,1,6000,370,'#65767a','none',0,.14);
  // West wall with recessed timber battens and a glazed panel.
  box(-125,-5,0,125,4130,3000,'#eef0ec','#ffffff');
  west(0,0,0,4000,3000,'#ccd7d9');
  west(1,120,0,2040,2900,'#876349');
  for (let y=140;y<2140;y+=92) box(2,y,50,45,68,2820,'#d3a16e');
  west(50,480,900,1280,1390,ink);
  west(56,520,940,1200,1310,'#f4f1e7');
  west(60,610,1030,1020,1130,'#94b1b0');
  face([[61,610,1030],[61,1630,1030],[61,1630,1490],[61,1280,1700],[61,980,1370]],'#3e666c');
  face([[63,610,1030],[63,610,1450],[63,1630,1100],[63,1630,1030]],'#bd7953');
  box(1,0,0,46,3900,110,ink);
  // Back wall, door and clerestory.
  box(-125,4000,0,6200,130,3000,'#f5f3ed','#fff');
  north(0,3999,0,6000,3000,'#f1efe8');
  box(0,3960,0,6000,40,110,ink);
  for (let x=0;x<=6000;x+=1200) north(x,3997,111,6,2889,'#d8d9d4');
  box(1840,3930,0,1100,70,2320,ink);
  box(1900,3926,0,980,5,2260,teal);
  north(1960,3923,1020,860,1160,'#b5cdcd');
  north(2000,3922,1090,780,1010,'#d7e4df');
  box(2715,3890,860,40,35,365,'#dec398');
  box(2600,3855,994,145,38,35,'#edc786');
  const sx=geometry.sign[0],sz=geometry.sign[2];
  north(sx-70,3980,sz-105,340,210,ink);
  north(sx-26,3979,sz+30,225,20,porcelain);
  north(sx-26,3979,sz-24,140,13,porcelain);
  north(sx-26,3979,sz-60,205,13,porcelain);
  box(3530,3945,840,2080,55,1730,ink);
  north(3590,3940,900,1960,1610,'#b5d7de');
  north(3590,3939,905,1960,820,'#d6e4df');
  for (const [x,w,h,color] of [[3590,380,670,'#a9bdb4'],[4010,520,890,'#c4d2c9'],
    [4490,190,740,'#b4c6c2'],[4750,510,620,'#92aeb0'],[5300,250,810,'#b5c8c2']]) {
    north(x,3938,910,w,h,color);
  }
  for (const x of [4220,4900]) box(x,3925,900,35,13,1620,ink);
  box(3525,3925,2070,2095,12,45,ink);
  box(3450,3800,820,2210,200,70,'#cfb798','#f3ebdb');
  face([[3650,3840,5],[5460,3840,5],[5000,1000,5],[2700,1000,5]],'#fffaf1','none',0,.52);
  // Shelf wall and low joinery.
  const [s,t,u]=geometry.shelf;
  flat(0,t-300,8,1820,900,ink,'none',0,.14);
  box(100,t+340,0,1690,640,2610,'#b9c9c5','#e2e8e4');
  north(145,t+335,760,1590,1790,'#edf0e9');
  box(140,t+265,0,1560,600,180,ink);
  box(85,t-95,170,1670,550,550,teal);
  for (let x=100;x<1710;x+=549) {
    north(x,t-100,185,535,520,'#3d6565');
    box(x+215,t-132,610,112,31,20,'#f0cf96');
  }
  box(50,t-135,720,1740,590,65,oak,'#dfb27d');
  for (const h of [u-55,u+600]) {
    north(s-752,t+330,h-100,1500,110,'#b4c2bf');
    box(s-760,t,h,1520,340,55,oak,'#edbd85');
    for (const x of [s-600,s+500]) box(x,t+200,h-130,42,130,130,ink);
  }
  for (const [i,color] of ['#3d5c65','#c58258','#ecd4ab','#889891','#556b7c'].entries()) {
    box(s-590+i*62,t+70,u,58,150,208+(i%3)*48,color);
  }
  round(s+430,t+170,u,90,130,240,'#e0b58b');
  round(s+430,t+170,u+240,130,50,125,'#e0b58b');
  round(s+430,t+170,u+365,50,50,80,'#e0b58b');
  // Table and two stools.
  flat(1300,650,9,2680,1270,ink,'none',0,.08);
  for (const x of [1750,3600]) for (const y of [860,1590]) {
    box(x,y,0,70,70,730,ink);
  }
  box(1640,760,700,2220,990,85,oak,'#e3b784');
  for (const x of [2040,3190]) {
    round(x+85,470,10,264,264,20,'#cfc9bd');
    round(x,470,25,198,115,445,ink);
    round(x,470,470,225,225,85,'#cb744b');
  }
  box(2350,1065,788,490,360,40,'#f5f1e8');
  box(2300,1010,830,450,320,18,teal);
  // Planter by the window.
  round(5530,3160,10,315,365,530,'#d5c4ac');
  round(5530,3160,540,304,300,5,'#765f50');
  for (let i=0;i<18;i++) {
    const a=i*2.4,x=5530+Math.cos(a)*(i%4+2)*92,y=3160+Math.sin(a)*(i%4+2)*92;
    const z=1860-i*48;
    const leaf=[[5520,3160,525],[x-115,y-40,z-240],[x,y,z],[x+105,y+50,z-230]];
    face(leaf,['#3b6558','#618470','#76937b','#2b5251'][i%4]);
  }
  // The pendant moves between revisions. Its bottom centre is the marked point.
  const [lx,ly,lz]=geometry.light;
  box(lx-9,ly-9,lz+240,18,18,3000-lz-240,ink);
  round(lx,ly,lz,360,112,270,'#305765');
  round(lx,ly,lz+270,85,85,95,'#c9964f');
  round(lx,ly,lz-18,335,335,22,'#ffe5a2');
  return out.join('');
}
