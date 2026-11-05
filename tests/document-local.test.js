'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const D=require('../public/document-core.js');
const source=fs.readFileSync(require('node:path').join(__dirname,'../public/document-local.js'),'utf8');
function client(fetch){const context=vm.createContext({fetch,URLSearchParams,DevDocuments:D,setTimeout:fn=>setTimeout(fn,0),clearTimeout});vm.runInContext(source,context);return context.DevLocalPDF;}
function response(body,status=200){return {ok:status<400,status,headers:new Headers(),json:async()=>body,arrayBuffer:async()=>new Uint8Array([80,75]).buffer};}
test('Installation skips vision weights by default and downloads only a requested vision tier',async()=>{
  const paths=[],api=client(async(path)=>{paths.push(path);return response({id:'install',state:'complete'});});
  await api.install(new AbortController().signal,()=>{});
  await api.install(new AbortController().signal,()=>{},'fast');
  assert.deepEqual(paths,['/api/pdf/engine/install?vision=none','/api/pdf/engine/install?vision=fast']);
});
test('Local engine client submits only same-origin jobs and preserves selected recognition options',async()=>{
  const calls=[],progress=[];
  const api=client(async(path,options)=>{calls.push({path,options});
    if(path==='/api/pdf/engine')return response({installed:true});
    if(path.startsWith('/api/pdf/jobs?'))return response({id:'abc',state:'running',stage:'loading'});
    if(path==='/api/pdf/jobs/abc')return response({id:'abc',state:'complete',stage:'done'});
    if(path==='/api/pdf/jobs/abc/result')return response({});
    throw new Error('Unexpected request');
  });
  assert.equal((await api.status()).installed,true);
  const file=new Blob(['%PDF-1.4']);
  const buffer=await api.convert(file,{range:'2-4',formula:true,describe:false},new AbortController().signal,job=>progress.push(job.stage));
  assert.equal(buffer.byteLength,2);assert.deepEqual(progress,['loading','done']);
  const submitted=calls.find(call=>call.options.method==='POST');assert.equal(submitted.path,'/api/pdf/jobs?start=2&end=4&formula=1&describe=0&vision=quality');assert.equal(submitted.options.body,file);
  for(const call of calls)assert.equal(call.options.headers['X-DevBench-Local'],'1');
});
test('Local engine reports unavailable backends and does not hide failed conversions',async()=>{
  const absent=client(async()=>response({},404));await assert.rejects(absent.status(),/新版独立程序/);
  const failed=client(async()=>response({id:'job',state:'failed',error:'model failed'}));
  await assert.rejects(failed.install(new AbortController().signal,()=>{}),/model failed/);
});
test('Cancelling a local conversion sends cancellation to its server job',async()=>{
  const calls=[],controller=new AbortController();
  const api=client(async(path,options)=>{calls.push(options.method || 'GET');return response({id:'job',state:'running'});});
  await assert.rejects(api.install(controller.signal,()=>controller.abort(new Error('cancelled by test'))),/cancelled/);
  assert.ok(calls.includes('DELETE'));
});
