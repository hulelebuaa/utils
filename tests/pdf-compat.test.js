'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {pdf:fixture}=require('./document-fixtures.cjs');
const read=file=>fs.readFileSync('public/'+file,'utf8');
for(const file of ['browser-src/document-ui.js','public/document-ui.js']){
 test(file+': real bundled PDF.js 2.0 extracts text with finite viewport coordinates',async()=>{
  const c=vm.createContext({console:{log(){},warn(){},error(){}},URL,setTimeout,clearTimeout,TextDecoder,TextEncoder,fetch,
   document:{baseURI:'http://127.0.0.1/',currentScript:null,documentElement:{style:{}},createElement:()=>({classList:{toggle:()=>false}})},navigator:{userAgent:'Firefox/52.0',platform:'Win32'}});
  c.self=c;c.window=c;
  vm.runInContext('function Element(){};Element.prototype.remove=function(){};function Document(){};function DocumentFragment(){};',c);
  for(const f of ['compat.js','vendor/pdf-compat/pdf.worker.js','vendor/pdf-compat/pdf.js','document-core.js'])vm.runInContext(read(f),c);
  c.script=()=>Promise.resolve();c.D=c.DevDocuments;c.pdfModule=null;c.checkAbort=()=>{};
  const source=fs.readFileSync(file,'utf8');
  const start=source.indexOf('  function pdfViewport('),end=source.indexOf(file.startsWith('browser')?'  async function convertEntry(':'  function convertEntry(',start);
  const preamble=file.startsWith('public')?source.slice(source.indexOf('\n')+1,source.indexOf('(function () {')):'';
  vm.runInContext(preamble+source.slice(start,end),c);
  const result=await c.convertPdf(new Uint8Array(fixture()).buffer,{headings:true,pages:true},{aborted:false,addEventListener(){},removeEventListener(){}},()=>{});
  assert.match(result.markdown,/PDF Heading/);assert.match(result.markdown,/First paragraph/);assert.doesNotMatch(result.markdown,/NaN/);
  const doc=await c.pdfjsLib.getDocument({data:new Uint8Array(fixture()),isEvalSupported:false}).promise;
  const page=await doc.getPage(1);assert.ok(Number.isFinite(c.pdfViewport(page).height));await doc.destroy();
 });
}
for(const file of ['browser-src/document-ui.js','public/document-ui.js']){
 test(file+': PDF loader falls back when modern import fails or required APIs are absent',async()=>{
  const source=fs.readFileSync(file,'utf8');const code=source.slice(source.indexOf('  function loadPdfModule()'),source.indexOf(file.startsWith('browser')?'  async function convertPdf(':'  function convertPdf('));
  for(const available of [false,true]){
   let attempts=0;const module={version:'2.0.943',GlobalWorkerOptions:{}};
   const c=vm.createContext({navigator:{userAgent:'Firefox/115.0'},window:{pdfjsLib:module},script:(path,type)=>{if(path==='./vendor/pdf/pdf.mjs'){attempts++;assert.equal(type,'module');return Promise.reject(new SyntaxError('unsupported module syntax'));}assert.equal(path,'./vendor/pdf-compat/pdf.js');return Promise.resolve();},Promise,Map:function(){},Uint8Array:function(){},Function:function(){attempts++;throw new SyntaxError('unsupported module syntax');}});
   if(available){c.Map.prototype.getOrInsertComputed=()=>{};c.Uint8Array.prototype.toHex=()=>{};}
   vm.runInContext(code,c);assert.equal(await c.loadPdfModule(),module);assert.equal(attempts,available?1:0);assert.equal(module.GlobalWorkerOptions.workerSrc,'./vendor/pdf-compat/pdf.worker.js');
  }
 });
}
