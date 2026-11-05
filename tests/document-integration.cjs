'use strict';
// Uses the actual vendored HTML converter, Mammoth bundle, worker and ZIP writer.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {JSDOM}=require(process.env.DEVBENCH_JSDOM_PATH || 'jsdom');
const {docx,html}=require('./document-fixtures.cjs');
const fflate=require('../public/vendor/fflate.js');
const root=path.resolve(__dirname,'../public');
const dom=new JSDOM('<!doctype html><body></body>',{runScripts:'outside-only',url:'http://127.0.0.1/'}),w=dom.window;
w.TextDecoder=TextDecoder;w.TextEncoder=TextEncoder;
for (const file of ['document-core.js','vendor/turndown.js','vendor/turndown-plugin-gfm.js','document-html.js']) w.eval(fs.readFileSync(path.join(root,file),'utf8'));
function job(action,data) {
  return new Promise((resolve,reject)=>{
    const context=vm.createContext({TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,DataView,setTimeout,clearTimeout,console});
    context.self=context;context.postMessage=value=>value.error ? reject(new Error(value.error)) : resolve(value);
    context.importScripts=(...files)=>files.forEach(file=>vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),context,{filename:file}));
    vm.runInContext(fs.readFileSync(path.join(root,'document-worker.js'),'utf8'),context);
    context.onmessage({data:{action,data}});
  });
}
(async()=>{
  try {
    const result=w.DevDocumentHTML.convert(html,{baseUrl:'https://example.com/docs/page.html'});
    assert.match(result.markdown,/# HTML 中文标题/);assert.match(result.markdown,/\*\*加粗\*\*/);assert.match(result.markdown,/-\s+第一项/);
    assert.match(result.markdown,/https:\/\/example.com\/guide/);assert.match(result.markdown,/A \\\| B/);assert.match(result.markdown,/```js\nconst value = 42;/);
    assert.ok(!result.markdown.includes('must stay inert'));assert.equal(w.document.images.length,0);assert.ok(result.warnings.some(message=>message.includes('首行')));
    const malicious=w.DevDocumentHTML.convert('<a href="java&#x0a;script:alert(1)">bad</a><img src="file:///secret"><iframe src="https://example.com"></iframe><p hidden>hidden</p>');
    assert.equal(malicious.markdown,'bad\n');assert.ok(malicious.warnings.length);
    const merged=w.DevDocumentHTML.convert('<table><tr><th colspan="2">H</th></tr><tr><td rowspan="2">A</td><td>B</td></tr><tr><td>C</td></tr></table>');
    assert.match(merged.markdown,/\|  \| C \|/);assert.ok(merged.warnings.some(message=>message.includes('合并')));
    const code=w.DevDocumentHTML.convert('<pre><code>```\na\n```</code></pre>');assert.ok(code.markdown.startsWith('````'));
    assert.match(w.DevDocumentHTML.convert('<a href="notes/a(b.html">link</a>').markdown,/notes\/a%28b.html/);
    assert.throws(()=>w.DevDocumentHTML.convert('<div>'.repeat(130)+'deep'+'</div>'.repeat(130)),/128 层/);
    const input=docx(), converted=await job('docx',input.buffer.slice(input.byteOffset,input.byteOffset+input.byteLength));
    assert.equal(converted.assets.length,1);assert.equal(converted.assets[0].path,'assets/image-1.png');assert.equal(converted.assets[0].bytes[0],137);
    const markdown=w.DevDocumentHTML.convert(converted.html,{docx:true}).markdown;
    assert.match(markdown,/# 中文 DOCX 标题/);assert.match(markdown,/\*\*加粗正文\*\*/);assert.match(markdown,/\| 状态 \| 成功 \|/);assert.match(markdown,/!\[测试图片\]\(assets\/image-1.png\)/);
    const packed=await job('zip',{'sample.md':new TextEncoder().encode(markdown),'assets/image-1.png':converted.assets[0].bytes});
    const unpacked=fflate.unzipSync(packed.bytes);assert.equal(new TextDecoder().decode(unpacked['sample.md']),markdown);assert.deepEqual(Array.from(unpacked['assets/image-1.png']),Array.from(converted.assets[0].bytes));
    await assert.rejects(job('docx',new Uint8Array([1,2,3]).buffer),/有效/);
    console.log('Document integration passed: inert HTML, GFM tables/merged cells/code/links, Chinese DOCX with actual Mammoth worker, image bytes, ZIP round trip and corrupt file errors.');
  } finally {dom.window.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
