// The same closed shapes drive input checks and the portable JSON Schema.
const text = (maxLength=4000) => ({type:'string', maxLength, pattern:'\\S'});
const id = {type:'string', pattern:'^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$'};
const digest = {type:'string', pattern:'^[0-9a-f]{64}$'};
const at = {type:'string', pattern:'^\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d(?:\\.\\d{3})?Z$'};
const integer = (minimum=-Number.MAX_SAFE_INTEGER, maximum=Number.MAX_SAFE_INTEGER) =>
  ({type:'integer', minimum, maximum});
const list = (items,maxItems,minItems=0) => ({type:'array', items, minItems, maxItems});
const tuple = (n,item=integer()) => list(item,n,n);
const record = (fields,optional={}) => ({
  type:'object', required:Object.keys(fields), additionalProperties:false, properties:{...fields,...optional}
});
const tag = (kind,fields,optional) => record({kind:{const:kind},...fields},optional);
const vector = tuple(3);
const pair = tuple(2,integer(1,32768));
const source = {key:id, id, revision:text(96), fingerprint:digest};
const artifact = {oneOf:[
  tag('room',{...source, frame:{const:'RH_Z_UP'}, origin_mm:vector,
    bounds_mm:tuple(3,integer(1)), components:list(id,5000)}),
  tag('sheet',{...source, frame:{const:'PAGE_PX'}, page:integer(1,10000), size:pair,
    crop:tuple(4,integer(0,32768)), rotation:{enum:[0,90,180,270]}}),
  tag('photo',{...source, frame:{const:'IMAGE_PX'}, size:pair, image:id})
]};
const aspect={type:'number',minimum:0.05,maximum:20};
const projection={oneOf:[
  tag('perspective',{aspect,fov:{type:'number',minimum:1,maximum:170}}),
  tag('orthographic',{aspect,height_mm:integer(1)})
]};
const description=text(600);
const location={oneOf:[
  record({description,unit:text(24),pin:vector,eye:vector,direction:vector,up:vector,projection},
    {component:id}),
  record({description,point:tuple(2,integer(0,32768))},{region:tuple(4,integer(0,32768))}),
  record({description})
]};
const who={author:text(96),at};
const event={id,...who,trade:text(96)};
const attachments=list(id,8);
const linked={...event,issue:id};
const decision={...linked,parents:list(id,5000,1),reason:text()};
const observation={source:id,location};
const row={oneOf:[
  tag('issue',{...event,...observation,title:text(140),text:text(),attachments}),
  tag('reply',{...linked,text:text(),attachments}),
  tag('receipt',{...linked,targets:list(id,5000,1)}),
  tag('relocate',{...decision,...observation,confirmed:{const:true}}),
  tag('hold',decision)
]};
const image=record({id,...who,caption:description,type:{enum:['image/jpeg','image/png']},
  sha256:digest,data:{type:'string',minLength:12,maxLength:5600000}});
const packet=record({format:{const:'review/1'},project:id,artifacts:list(artifact,500,1),
  events:list(row,5000),media:list(image,100)});
export const schemas={
  packet, image, event:row, artifact, context:record({quote:id,configuration:id,position:id}),
  envelope:record({format:{const:'review-file/1'},sha256:digest,packet})
};

export function requireThat(condition,message) {
  if (!condition) throw new TypeError(message);
}

const patterns=new Map();
// Only the fixed keywords used above. No user-defined schemas or executable validators.
export function check(rule, value, path='packet') {
  const ok=(condition,why) => requireThat(condition,path+' '+why);
  if (rule.oneOf) {
    const branches=rule.oneOf;
    const match=branches.find(s => s.properties.kind
      ? s.properties.kind.const===value?.kind
      : s.required.every(key=>Object.hasOwn(value??{},key)));
    ok(match,'has an unsupported kind');
    return check(match,value,path);
  }
  if ('const' in rule) return ok(value===rule.const,'must be '+rule.const);
  if (rule.enum) return ok(rule.enum.includes(value),'has an unsupported value');
  switch(rule.type) {
    case 'object':
      ok(value && Object.getPrototypeOf(value)===Object.prototype,'must be a plain record');
      for (const name of rule.required) ok(Object.hasOwn(value,name),'needs '+name);
      for (const [key,item] of Object.entries(value)) {
        ok(Object.hasOwn(rule.properties,key),'has unexpected field '+key);
        check(rule.properties[key],item,path+'.'+key);
      }
      break;
    case 'array':
      ok(Array.isArray(value) && value.length>=rule.minItems && value.length<=rule.maxItems,
        'requires '+rule.minItems+' to '+rule.maxItems+' entries');
      for (let i=0;i<value.length;i++) check(rule.items,value[i],path+'['+i+']');
      break;
    case 'string':
      ok(typeof value==='string' && value.length>=(rule.minLength??0) &&
        value.length<=(rule.maxLength??Infinity) && value.isWellFormed(),'has invalid text or length');
      if (rule.pattern) {
        if (!patterns.has(rule.pattern)) patterns.set(rule.pattern,new RegExp(rule.pattern,'u'));
        ok(patterns.get(rule.pattern).test(value),'is not in the required format');
      }
      if (rule===at) {
        const d=new Date(value);
        ok(Number.isFinite(d.getTime()) && d.toISOString()===value.replace(/(?<!\.\d{3})Z$/,'.000Z'),
          'must be a UTC date and time');
      }
      break;
    case 'number':
    case 'integer':
      ok((rule.type==='integer'?Number.isSafeInteger(value):Number.isFinite(value))
        && value>=rule.minimum && value<=rule.maximum,'must be a valid '+rule.type);
      break;
    default: throw new TypeError('Unknown local schema');
  }
}
