'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=file=>fs.readFileSync('public/'+file,'utf8');
function runtime(extra={}){
 const c=vm.createContext({console,URL,TextEncoder,TextDecoder,setTimeout,clearTimeout,fetch,...extra});c.self=c;
 vm.runInContext('BigInt=undefined;Array.prototype.flat=undefined;Object.fromEntries=undefined;String.prototype.padStart=undefined;globalThis=undefined;',c);
 vm.runInContext(read('compat.js'),c);return c;
}
test('vendored compatibility bundle restores missing APIs and keeps 64-bit integers exact without native BigInt',()=>{
 const c=runtime();for(const f of ['core.js','extras.js','canid.js','hexview.js','utilities.js'])vm.runInContext(read(f),c);
 assert.equal(vm.runInContext("[1,[2]].flat().join(',')",c),'1,2');
 assert.equal(vm.runInContext("Object.fromEntries([['x',3]]).x",c),3);
 assert.equal(vm.runInContext("DevCore.bytesHex(DevHexView.parse('00 80 FF'))",c),'00 80 FF');
 assert.equal(vm.runInContext("JSBI.add(JSBI.BigInt('18446744073709551614'),JSBI.BigInt(1)).toString()",c),'18446744073709551615');
});
test('actual generated file Worker converts both directions and calculates binary CRC using FileReader Blob polyfills',async()=>{
 class LegacyBlob {
  constructor(parts,options){this.native=new Blob(parts.map(p=>p instanceof LegacyBlob?p.native:p),options);this.size=this.native.size;}
  slice(a,b){const out=new LegacyBlob([]);out.native=this.native.slice(a,b);out.size=out.native.size;return out;}
 }
 class FileReader {
  readAsArrayBuffer(blob){blob.native.arrayBuffer().then(value=>{this.result=value;this.onload();},e=>{this.error=e;this.onerror();});}
  readAsText(blob){blob.native.text().then(value=>{this.result=value;this.onload();},e=>{this.error=e;this.onerror();});}
 }
 const c=runtime({Blob:LegacyBlob,FileReader});
 c.importScripts=(...files)=>files.forEach(file=>vm.runInContext(read(file.replace(/^\.\//,'')),c));
 vm.runInContext(read('file-worker.js'),c);
 for(const [mode,input,expected] of [['to-hex',new Uint8Array([0,128,255]),'00 80 FF'],['to-bin','00 80 FF',new Uint8Array([0,128,255])]]){
  let result;c.postMessage=data=>{if(data.error)throw Error(data.error);if(data.blob)result=data;};
  await c.onmessage({data:{file:new LegacyBlob([input]),mode,p:null}});
  assert.equal(result.count,3);
  if(mode==='to-hex')assert.equal(await result.blob.text(),expected);
  else assert.deepEqual(new Uint8Array(await result.blob.arrayBuffer()),expected);
 }
 for(const [input,expected,count] of [['123456789',0x4b37,9],[new Uint8Array(),0xffff,0]]){
  let result;c.postMessage=data=>{if(data.error)throw Error(data.error);if(data.crc!==undefined)result=data;};
  await c.onmessage({data:{file:new LegacyBlob([input]),mode:'crc-binary',p:c.DevCore.presets[0]}});
  assert.equal(result.crc,expected);assert.equal(result.count,count);
 }
});
for(const file of ['browser-src/app.js','public/app.js']){
 test(file+': legacy clipboard focuses before copying and restores focus/selection on success and failure',async()=>{
  const source=fs.readFileSync(file,'utf8');const code=source.slice(source.indexOf('function copy('),source.indexOf("document.addEventListener('click'"));
  for(const result of [true,false,'throw']){
   let focused=false,removed=false,restored=false,rangeRestored=false,toastCount=0;
   const range={cloneRange(){return this;}},selection={rangeCount:1,getRangeAt:()=>range,removeAllRanges(){},addRange:r=>{assert.equal(r,range);rangeRestored=true;}};
   const area={style:{},focus(){focused=true;},select(){assert.equal(focused,true);},setSelectionRange(a,b){assert.deepEqual([a,b],[0,5]);},remove(){removed=true;}};
   const c=vm.createContext({navigator:{},window:{getSelection:()=>selection},document:{activeElement:{focus(){restored=true;}},createElement:()=>area,body:{appendChild(){}},execCommand:()=>{assert.equal(focused,true);if(result==='throw')throw Error('denied');return result;}},Promise,toast:()=>toastCount++});
   vm.runInContext(code,c);
   if(result===true){await c.copy('AA BB');assert.equal(toastCount,1);}else{assert.throws(()=>c.copy('AA BB'));assert.equal(toastCount,0);}
   assert.equal(removed,true);assert.equal(restored,true);assert.equal(rangeRestored,true);
  }
 });
}
for(const file of ['browser-src/app.js','public/app.js']){
 test(file+': built-in date regex works when named captures are unavailable',()=>{
  const source=fs.readFileSync(file,'utf8');const begin=source.indexOf('// Keep the built-in date example');
  const c=vm.createContext({regexPresets:{date:{pattern:'unsupported'}},RegExp:function(pattern){if(pattern.includes('?<'))throw new SyntaxError('named groups unsupported');return new RegExp(pattern);}});
  vm.runInContext(source.slice(begin,source.indexOf('function regexUI()',begin)),c);
  const match=new RegExp(c.regexPresets.date.pattern).exec('2026-11-06');assert.deepEqual(Array.from(match).slice(0,4),['2026-11-06','2026','11','06']);
 });
}
