// Room coordinates are local millimetres with +Z up. All projections preserve
// the full viewport. A saved perspective is never replaced by an overview.
const dot=(a,b)=>a.reduce((n,v,i)=>n+v*b[i],0);
const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
const identity=points=>points;

export function roomProjection() {
  return {width:992,height:646,clip:identity,depth:([x,y,z])=>y-x-z,
    screen:([x,y,z])=>[82+.089*x+.071*y,420+.030*x-.038*y-.084*z]};
}

export function planProjection() {
  return {width:800,height:548,clip:identity,depth:([,,z])=>-z,
    screen:([x,y])=>[100+x/10,470-y/10],
    pick:([u,v],z)=>[Math.round((u-100)*10),Math.round((470-v)*10),z]};
}

export function cameraProjection({eye_mm,direction,up,projection}) {
  const right=cross(direction,up);
  const width=1280,height=width/projection.aspect;
  const ortho=projection.kind==='orthographic';
  const span=ortho?projection.height_mm:2*Math.tan(projection.fov*Math.PI/360);
  const near=0.1;
  const offset=point=>point.map((v,i)=>v-eye_mm[i]);
  const depth=point=>dot(offset(point),direction);
  function screen(point) {
    const d=depth(point);
    if (d<near-1e-7) return null;
    const relative=offset(point);
    const scale=height/(span*(ortho?1:d));
    return [width/2+dot(relative,right)*scale,height/2-dot(relative,up)*scale];
  }
  function clip(points) {
    const visible=[];
    let a=points.at(-1),da=depth(a);
    for (const b of points) {
      const db=depth(b);
      if ((da<near)!==(db<near)) {
        const t=(near-da)/(db-da);
        visible.push(a.map((v,i)=>v+(b[i]-v)*t));
      }
      if (db>=near) visible.push(b);
      a=b; da=db;
    }
    return visible;
  }
  return {width,height,clip,depth,screen};
}
