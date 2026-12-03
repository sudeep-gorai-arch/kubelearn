// Bounded JSON and restricted YAML reader. No host file access.
import {EngineError,assertJson} from '../core/index.js';
export const inputLimit=16384;
const invalid=(m:string):never=>{throw new EngineError('Invalid',m)};
const unsupported=(m:string):never=>{throw new EngineError('Unsupported',m)};
export const record=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function key(k:string){if(!k||['__proto__','constructor','prototype','<<'].includes(k))invalid('unsafe manifest key');return k}
function inspect(v:unknown){if(Array.isArray(v))v.forEach(inspect);else if(record(v))for(const [k,x] of Object.entries(v)){key(k);inspect(x)}}
// Native JSON.parse accepts duplicate object keys (including escaped equivalents).
// Walk the already syntax-validated input to reject ambiguous keys before use.
// Bound nesting independently: overwritten deep subtrees are absent from the parsed value.
function rejectDuplicateJSONKeys(s:string){
 let i=0;
 const ws=()=>{while(i<s.length&&/[\x20\t\r\n]/.test(s[i]))i++};
 const string=()=>{const start=i++;while(i<s.length){if(s[i]==='\\'){i+=2;continue}if(s[i++]==='"')return JSON.parse(s.slice(start,i)) as string}return invalid('invalid JSON string')};
 function value(depth:number):void{
  if(depth>64)throw new EngineError('LimitExceeded','JSON complexity');
  ws();const ch=s[i];
  if(ch==='{'){
   i++;ws();const seen=new Set<string>();
   if(s[i]==='}'){i++;return}
   while(i<s.length){ws();const k=string();if(seen.has(k))invalid('duplicate JSON key '+k);seen.add(k);ws();i++;value(depth+1);ws();if(s[i++]==='}')return}
  }else if(ch==='['){
   i++;ws();if(s[i]===']'){i++;return}
   while(i<s.length){value(depth+1);ws();if(s[i++]===']')return}
  }else if(ch==='"'){string()}
  else{while(i<s.length&&!/[\x20\t\r\n,}\]]/.test(s[i]))i++}
 }
 value(0);ws();if(i!==s.length)invalid('invalid JSON traversal')
}
export function parseJSON(s:string):unknown{
 if(typeof s!=='string'||new TextEncoder().encode(s).length>inputLimit)throw new EngineError('LimitExceeded','JSON input length');
 let v:unknown;try{v=JSON.parse(s)}catch{return invalid('invalid JSON')};
 rejectDuplicateJSONKeys(s);assertJson(v,inputLimit);inspect(v);return v
}
function scalar(s:string):unknown{
 if(s.startsWith('"')||s.startsWith('[')||s.startsWith('{'))return parseJSON(s);
 if(s.startsWith("'")){if(!/^'(?:[^']|'')*'$/.test(s))invalid('invalid quote');return s.slice(1,-1).replace(/''/g,"'")}
 if(/^[&*!|>@%]/.test(s)||/^[-?:](?:\s|$)/.test(s)||/:\s|[\[\]{}]/.test(s))return unsupported('YAML feature outside supported subset');
 if(s==='null'||s==='~')return null;
 if(s==='true'||s==='false')return s==='true';
 if(/^-?(0|[1-9]\d*)(\.\d+)?$/.test(s)){const n=Number(s);if(!Number.isFinite(n)||Math.abs(n)>Number.MAX_SAFE_INTEGER)invalid('numeric range');return n}
 if(/^(yes|no|on|off|y|n|true|false|null|\.nan|[+-]?\.inf)$/i.test(s)||/^[+-]?\d[\d.eE_+-]*$/.test(s)||/^\d{4}-\d\d-\d\d(?:$|[T ])/i.test(s)||/^[+-]?0[xob][0-9a-f]+$/i.test(s))return unsupported('quote ambiguous YAML scalar');
 return s
}
type Line={indent:number;text:string};
function strip(s:string){let q='';for(let i=0;i<s.length;i++){const ch=s[i];if(q==='"'&&ch==='\\'){i++;continue}if(q==="'"&&ch==="'"&&s[i+1]==="'"){i++;continue}if(q){if(ch===q)q='';continue}if((ch==="'"||ch==='"')&&(i===0||/[\s:[,]/.test(s[i-1])))q=ch;else if(ch==='#'&&(i===0||/\s/.test(s[i-1])))return s.slice(0,i).trimEnd()}return s.trimEnd()}
function pair(s:string):[string,string]|undefined{const m=/^([A-Za-z0-9_.\/-]+):(?:[ ]+(.*)|$)/.exec(s);return m?[key(m[1]),m[2]??'']:undefined}
export function parseManifest(s:string):Record<string,unknown>{
 if(typeof s!=='string'||new TextEncoder().encode(s).length>inputLimit)throw new EngineError('LimitExceeded','manifest input length');
 if(s.trimStart().startsWith('{')){const v=parseJSON(s);return record(v)?v:invalid('manifest root')}
 const lines:Line[]=[];let documentStart=false;
 for(const raw of s.replace(/\r\n/g,'\n').split('\n')){
  if(/[\t\r\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(raw))invalid('manifest control character');
  const indent=raw.match(/^ */)![0].length,text=strip(raw.slice(indent));
  if(!text)continue;
  if(text==='---'||text==='...'){if(text==='---'&&!lines.length&&!documentStart){documentStart=true;continue}return unsupported('multiple documents or end marker')}
  if(indent>64||lines.length>=1024)throw new EngineError('LimitExceeded','manifest complexity');lines.push({indent,text})
 }
 let i=0;
 const dash=(l:Line|undefined)=>!!l&&(l.text==='-'||l.text.startsWith('- '));
 const put=(o:Record<string,unknown>,k:string,v:unknown)=>{if(Object.hasOwn(o,k))invalid('duplicate manifest key '+k);Object.defineProperty(o,k,{value:v,enumerable:true,writable:true,configurable:true})};
 function value(rest:string,indent:number,depth:number):unknown{if(rest)return scalar(rest);const next=lines[i];return next&&(next.indent>indent||next.indent===indent&&dash(next))?block(next.indent,depth+1):null}
 function mapping(indent:number,depth:number,first?:[string,string]):Record<string,unknown>{
  const o:Record<string,unknown>={};if(first)put(o,first[0],value(first[1],indent,depth));
  while(i<lines.length&&lines[i].indent===indent&&!dash(lines[i])){const p=pair(lines[i++].text);if(!p)return invalid('invalid YAML mapping');put(o,p[0],value(p[1],indent,depth))}
  return o
 }
 function block(indent:number,depth:number):unknown{
  if(depth>32)throw new EngineError('LimitExceeded','manifest nesting');
  if(!dash(lines[i]))return mapping(indent,depth);
  const a:unknown[]=[];
  while(i<lines.length&&lines[i].indent===indent&&dash(lines[i])){
   const text=lines[i++].text.slice(1).trimStart(),p=pair(text);
   if(p)a.push(mapping(indent+2,depth+1,p));else if(text)a.push(scalar(text));else{if(!lines[i]||lines[i].indent<=indent)invalid('empty sequence item');a.push(block(lines[i].indent,depth+1))}
  }return a
 }
 if(!lines.length||lines[0].indent!==0)invalid('manifest root indentation');
 const v=block(0,0);if(i!==lines.length||!record(v))return invalid('unsupported YAML indentation or root');assertJson(v,inputLimit);inspect(v);return v
}
// Merge patch subset: arrays replace and null removes. No field ownership.
export function merge(base:unknown,patch:unknown):unknown{
 if(!record(patch))return patch;
 const result=Object.fromEntries(record(base)?Object.entries(base):[]);
 for(const [k,v] of Object.entries(patch)){key(k);if(v===null)delete result[k];else Object.defineProperty(result,k,{value:merge(Object.hasOwn(result,k)?result[k]:undefined,v),enumerable:true,writable:true,configurable:true})}
 return result
}
