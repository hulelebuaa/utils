'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const D = require('../public/document-core.js');
const zip = require('../public/vendor/fflate.js');

test('High-quality PDF page ranges are explicit and bounded',()=>{
  assert.deepEqual(D.pageRange(''),{start:1,end:0});assert.deepEqual(D.pageRange('3'),{start:3,end:3});
  assert.deepEqual(D.pageRange(' 2–5 '),{start:2,end:5});assert.deepEqual(D.pageRange('1-200'),{start:1,end:200});
  for(const text of ['0','5-3','1-201','1,3','2-','abc','999999'])assert.throws(()=>D.pageRange(text),/页码/);
});

test('Document formats and portable collision-free export names',()=>{
  assert.equal(D.format('REPORT.PDF'),'pdf');assert.equal(D.format('中文.DOCX'),'docx');
  assert.throws(()=>D.format('legacy.doc'),/另存为/);assert.throws(()=>D.format('a.exe'),/不支持/);
  const used=new Set();
  assert.equal(D.uniqueStem('报告.html',used),'报告');assert.equal(D.uniqueStem('报告.docx',used),'报告-2');
  assert.equal(D.uniqueStem('REPORT.pdf',used),'REPORT');assert.equal(D.uniqueStem('report.md',used),'report-2');
  assert.ok(!/[\\/:]/.test(D.stem('../bad:filename.pdf')));assert.equal(D.stem('...'),'document');
  assert.equal(D.stem('CON.pdf'),'_CON');assert.equal(D.stem('COM1.txt'),'_COM1');
});
test('Text decoder supports UTF8, UTF16 BOM and GB18030 without silent replacement',()=>{
  assert.equal(D.decodeText(new TextEncoder().encode('中文\n😀')).text,'中文\n😀');
  assert.equal(D.decodeText(Uint8Array.from([255,254,45,78,135,101])).text,'中文');
  assert.equal(D.decodeText(Uint8Array.from([254,255,78,45,101,135])).text,'中文');
  const gb=D.decodeText(Uint8Array.from([0xd6,0xd0,0xce,0xc4]));assert.equal(gb.text,'中文');assert.match(gb.warning,/GB18030/);
  assert.throws(()=>D.decodeText(Uint8Array.from([0xff]),'utf-8'),/解码/);
  assert.throws(()=>D.checkedOutput('x'.repeat(D.limits.outputChars+1)),/超过/);
});
test('CSV/TSV handle quoted delimiters, multiline fields, empty cells and Markdown escaping',()=>{
  const result=D.delimitedToMarkdown('name,note\r\n"A,B","line1\nline2"\r\n"a""b",x|y\r\n',',');
  assert.match(result,/A,B/);assert.match(result,/line1<br>line2/);assert.match(result,/a"b/);assert.match(result,/x\\\|y/);
  assert.equal(D.delimitedToMarkdown('A\tB\n1\t\n','\t'),'| A | B |\n| --- | --- |\n| 1 |  |\n');
  assert.match(D.delimitedToMarkdown('a\n<script>*_[]',','),/&lt;script&gt;/);
  assert.equal(D.delimitedToMarkdown('',','),'');
  for (const text of ['"open','"a"x,b','a"b,c']) assert.throws(()=>D.delimitedToMarkdown(text,','),/引号/);
  assert.throws(()=>D.delimitedToMarkdown(Array(201).fill('a').join(','),','),/200 列/);
});
test('DOCX rejects corrupt, encrypted, non-Word and oversized expanded archives',()=>{
  const valid=zip.zipSync({'[Content_Types].xml':new Uint8Array(),'word/document.xml':new Uint8Array([1])});
  assert.equal(D.inspectDocx(valid),1);
  assert.throws(()=>D.inspectDocx(new Uint8Array([0,1,2])),/有效/);
  assert.throws(()=>D.inspectDocx(zip.zipSync({'other.txt':new Uint8Array()})),/Word/);
  const central=valid.findIndex((_,i)=>valid[i]===0x50&&valid[i+1]===0x4b&&valid[i+2]===1&&valid[i+3]===2);
  const huge=valid.slice();new DataView(huge.buffer).setUint32(central+24,D.limits.expandedBytes+1,true);
  assert.throws(()=>D.inspectDocx(huge),/64 MiB/);
  const encrypted=valid.slice();encrypted[central+8]|=1;assert.throws(()=>D.inspectDocx(encrypted),/加密/);
});
function item(str,x,y,size=12,width=str.length*6) { return {str,transform:[size,0,0,size,x,y],width,height:size}; }
test('PDF positions reconstruct rows, spaces, CJK, headings and escaped literal text',()=>{
  const viewport={transform:[1,0,0,-1,0,800]};
  const content={items:[item('Title',40,750,24),item('First',40,720),item('body',80,720),item('second line has more body words',40,704),item('中',40,680,12,12),item('文',52,680,12,12),item('[literal]',40,650)]};
  const md=D.pdfPageToMarkdown(content,viewport);
  assert.match(md,/^# Title/);assert.match(md,/First body/);assert.match(md,/中文/);assert.match(md,/\\\[literal\\\]/);
  assert.ok(!D.pdfPageToMarkdown(content,viewport,false).startsWith('#'));
  assert.equal(D.pdfPageToMarkdown({items:[]},viewport),'');
  // Coordinate transformation also honors a 90-degree page viewport rotation.
  assert.equal(D.pdfPageToMarkdown({items:[item('rotated',40,750)]},{transform:[0,1,1,0,0,0]}),'rotated');
});
test('Vendored conversion libraries and all font/CMap resources match the pinned manifest',()=>{
  const folder=path.resolve(__dirname,'../public/vendor'),manifest=JSON.parse(fs.readFileSync(path.join(folder,'manifest.json')));
  assert.equal(manifest.packages['pdfjs-dist'],'6.4.299');
  for (const [file,expected] of Object.entries(manifest.files)) assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(folder,file))).digest('hex'),expected,file);
  const licenses=fs.readFileSync(path.join(folder,'THIRD_PARTY_NOTICES.txt'),'utf8');
  for (const name of ['pdfjs-dist','mammoth','turndown','fflate']) assert.ok(licenses.includes(name));
});
