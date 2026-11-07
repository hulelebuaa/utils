'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const file of ['browser-src/app.js','public/app.js']){
 const source=fs.readFileSync(file,'utf8');
 test(file+': generic download attaches its anchor and delays URL cleanup',()=>{
  let attached=false,clicked=false,cleanup,delay,revoked=false;
  const a={style:{},click(){assert.equal(attached,true);clicked=true;},remove(){attached=false;}};
  const ctx={Blob,document:{createElement:()=>a,body:{appendChild:()=>attached=true}},URL:{createObjectURL:()=> 'blob:output',revokeObjectURL:()=>revoked=true},setTimeout:(fn,ms)=>{cleanup=fn;delay=ms;}};
  const begin=source.indexOf('function download('),end=source.indexOf('function copy(',begin);
  vm.runInNewContext(source.slice(begin,end)+"download('00 FF','bytes.hex','text/plain');",ctx);
  assert.equal(clicked,true);assert.equal(a.download,'bytes.hex');assert.equal(revoked,false);assert.ok(delay>=60000);cleanup();assert.equal(attached,false);assert.equal(revoked,true);
 });
 test(file+': conversion retains a real download after blocked automatic clicks, cleans stale output and restores controls on failure',async()=>{
  const handlers={},nodes={},urls=new Map(),revoked=[];let id=0,fail=false;
  for(const name of ['hexconvert-run','hexconvert-file','hexconvert-direction','hexconvert-download','hexconvert-status','hexconvert-filename'])nodes[name]={disabled:false,hidden:true,textContent:'',removeAttribute(name){delete this[name];}};
  nodes['hexconvert-download'].cloneNode=function(){return {...this};};nodes['hexconvert-download'].parentNode={replaceChild(next){nodes['hexconvert-download']=next;}};
  nodes['hexconvert-file'].files=[{name:'sample.bin'}];nodes['hexconvert-direction'].value='to-hex';
  nodes['hexconvert-download'].click=()=>{assert.equal(nodes['hexconvert-run'].disabled,false,'completion must restore controls before exposing the download');assert.ok(nodes['hexconvert-download'].href);throw Error('automatic download blocked');};
  const ctx={$:name=>nodes[name],on:(name,event,fn)=>handlers[name+event]=fn,window:{addEventListener:()=>{}},URL:{createObjectURL:blob=>{const url='blob:'+ ++id;urls.set(url,blob);return url;},revokeObjectURL:url=>revoked.push(url)},runFileJob:async()=>{if(fail)throw Error('read failed');return {blob:new Blob(['00 01 FF']),count:3};},Promise};
  vm.runInNewContext(source.slice(source.indexOf('var hexconvertURL = null;')),ctx);
  await handlers['hexconvert-runclick']();
  let link=nodes['hexconvert-download'];assert.equal(link.hidden,false);assert.equal(link.download,'sample.hex');assert.equal(await urls.get(link.href).text(),'00 01 FF');assert.match(nodes['hexconvert-status'].textContent,/文件已生成/);assert.equal(nodes['hexconvert-run'].disabled,false);
  const first=link.href;handlers['hexconvert-filechange']();assert.equal(link.hidden,true);assert.equal(link.href,undefined);assert.deepEqual(revoked,[first]);assert.equal(nodes['hexconvert-filename'].textContent,'sample.bin');
  nodes['hexconvert-direction'].value='to-bin';await handlers['hexconvert-runclick']();link=nodes['hexconvert-download'];assert.equal(link.download,'sample.bin');
  fail=true;await assert.rejects(handlers['hexconvert-runclick'](),/read failed/);assert.equal(link.hidden,true);assert.equal(link.href,undefined);assert.equal(nodes['hexconvert-run'].disabled,false);assert.equal(nodes['hexconvert-file'].disabled,false);assert.match(nodes['hexconvert-status'].textContent,/转换失败/);
 });
}
