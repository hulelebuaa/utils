'use strict';
// Optional offline DOM integration check. No browser or network requests.
// Set DEVBENCH_JSDOM_PATH to an installed jsdom module outside the app runtime.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const {File} = require('node:buffer');
const {JSDOM,VirtualConsole} = require(process.env.DEVBENCH_JSDOM_PATH || 'jsdom');
const root = path.resolve(__dirname,'../public');
const errors = [], downloads = [], blobs = new Map();
const virtualConsole = new VirtualConsole(); virtualConsole.on('jsdomError',e=>errors.push(e.message));
const dom = new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{url:'https://devbench.invalid/#text',runScripts:'outside-only',virtualConsole});
const w = dom.window, $ = id=>w.document.getElementById(id);
let systemDark = true, themeChanged;
w.matchMedia=()=>({get matches(){return systemDark;},addEventListener(type,listener){if(type==='change')themeChanged=listener;}});
w.localStorage.setItem('devbench.theme','dark');
w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder; w.Blob = Blob; w.File = File;
Object.defineProperty(w,'isSecureContext',{value:true});
let clipboard=''; Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async text=>{clipboard=text;}}});
w.URL.createObjectURL = blob=>{const key='blob:local-'+blobs.size;blobs.set(key,blob);return key;}; w.URL.revokeObjectURL=()=>{};
w.HTMLAnchorElement.prototype.click=function(){downloads.push({name:this.download,blob:blobs.get(this.href)});};
class OfflineWorker {
  constructor(file) {
    this.terminated=false; this.onmessage=null; this.onerror=null;
    const context = {TextEncoder,TextDecoder,Uint8Array,Uint32Array,Int32Array,DataView,ArrayBuffer,Blob,setTimeout,clearTimeout};
    context.self=context;
    context.postMessage=data=>setImmediate(()=>{if(!this.terminated && this.onmessage)this.onmessage({data});});
    context.importScripts=(...files)=>files.forEach(name=>vm.runInContext(fs.readFileSync(path.join(root,name),'utf8'),this.context,{filename:name}));
    this.context=vm.createContext(context);
    vm.runInContext(fs.readFileSync(path.join(root,path.basename(file)),'utf8'),this.context,{filename:file});
  }
  postMessage(data) {setImmediate(()=>{if(!this.terminated)this.context.onmessage({data});});}
  terminate(){this.terminated=true;}
}
w.Worker=OfflineWorker;
const event=(id,name='input')=>$(id).dispatchEvent(new w.Event(name,{bubbles:true}));
const input=(id,value)=>{$(id).value=value;event(id);};
const select=(id,value)=>{$(id).value=value;event(id,'change');};
const click=id=>$(id).click();
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function waitFor(predicate){const deadline=Date.now()+5000;while(!predicate()){if(Date.now()>deadline)throw new Error('Offline DOM result timeout');await new Promise(r=>setTimeout(r,5));}}
(async()=>{
 try {
  for(const file of ['compat.js','theme.js','core.js','extras.js','canid.js','document-core.js','document-html.js','document-local.js','utilities.js','hexview.js','file-processing.js','app.js','hexview-ui.js','utilities-ui.js','canid-ui.js','document-ui.js']) w.eval(fs.readFileSync(path.join(root,file),'utf8'));
  w.location.hash='#hexview';w.dispatchEvent(new w.Event('hashchange'));assert.equal($('tool-hexview').hidden,false);
  const assertAsciiSelection=()=>assert.deepEqual(Array.from($('hexview-grid').querySelectorAll('[data-offset].selected'),x=>x.dataset.offset),Array.from($('hexview-grid').querySelectorAll('[data-ascii-offset].selected'),x=>x.dataset.asciiOffset));
  click('hexview-example');await tick();assert.equal($('hexview-grid').querySelectorAll('[data-offset]').length,20);assertAsciiSelection();assert.equal($('hexview-grid').querySelectorAll('[data-ascii-offset].selected').length,4);assert.ok($('hexview-output').value.includes('Float32\t1'));
  select('hexview-endian','big');await tick();assert.ok(!$('hexview-output').value.includes('Float32\t1\n'));
  input('hexview-start','0x4');input('hexview-length','4');click('hexview-select');await tick();assert.ok($('hexview-output').value.includes('Int32\t-1'));click('hexview-copy');await tick();assert.equal(clipboard,'FF FF FF FF');click('hexview-download');assert.deepEqual(Array.from(new Uint8Array(await downloads.at(-1).blob.arrayBuffer())),[255,255,255,255]);
  input('hexview-input','GG');assert.equal($('hexview-output').value,'');assert.equal($('hexview-download').disabled,true);click('hexview-parse');await tick();assert.equal($('hexview-grid').children.length,0);
  const hexFixture=Uint8Array.from({length:600},(_,i)=>i%256);
  click('hexview-example');await tick();clipboard='';
  const copyKey=(target,options={})=>{const e=new w.KeyboardEvent('keydown',{key:'c',ctrlKey:true,bubbles:true,cancelable:true,...options});target.dispatchEvent(e);return e;};
  assert.equal(copyKey($('hexview-grid')).defaultPrevented,true);await tick();assert.equal(clipboard,'00 00 80 3F');assert.equal($('hexview-copy-status').textContent,'');assert.equal($('toast').textContent,'已复制 4 字节 HEX');
  clipboard='';assert.equal(copyKey($('hexview-grid'),{ctrlKey:false,metaKey:true}).defaultPrevented,true);await tick();assert.equal(clipboard,'00 00 80 3F');
  for(const id of ['hexview-input','hexview-query','hexview-start','hexview-output']){clipboard='unchanged';assert.equal(copyKey($(id)).defaultPrevented,false);await tick();assert.equal(clipboard,'unchanged');}
  assert.equal(copyKey($('hexview-grid'),{shiftKey:true}).defaultPrevented,false);
  const textRange=w.document.createRange();textRange.selectNodeContents($('hexview-status'));w.getSelection().addRange(textRange);assert.equal(copyKey($('hexview-grid')).defaultPrevented,false);w.getSelection().removeAllRanges();
  const writeHexClipboard=w.navigator.clipboard.writeText;w.navigator.clipboard.writeText=async()=>{throw Error('clipboard blocked');};copyKey($('hexview-grid'));await tick();assert.equal($('hexview-copy-status').textContent,'复制失败，请重试');assert.equal($('toast').textContent,'复制失败，请重试');w.navigator.clipboard.writeText=writeHexClipboard;
  input('hexview-start','2');assert.equal(copyKey($('hexview-grid')).defaultPrevented,false);click('hexview-clear');assert.equal(copyKey($('hexview-grid')).defaultPrevented,false);
  Object.defineProperty($('hexview-file'),'files',{configurable:true,value:[new File([hexFixture],'packet.bin')]});event('hexview-file','change');await waitFor(()=>$('hexview-grid').querySelectorAll('[data-offset]').length===256);await tick();
  assert.ok($('hexview-copy').closest('article').contains($('hexview-grid')));assert.ok($('hexview-copy').classList.contains('primary'));
  assert.equal($('hexview-page-total').textContent,'共 3 页');assert.equal($('hexview-page-input').value,'1');
  $('hexview-pages').querySelector('[data-page="3"]').click();await waitFor(()=>$('hexview-grid').querySelector('[data-offset="512"]'));await tick();
  assert.equal($('hexview-next').disabled,true);assert.equal($('hexview-pages').querySelector('[aria-current="page"]').textContent,'3');assert.equal($('hexview-start').value,'0x0');
  input('hexview-page-input','2');$('hexview-page-input').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));await waitFor(()=>$('hexview-grid').querySelector('[data-offset="256"]'));await tick();
  input('hexview-page-input','999');event('hexview-page-input','change');await waitFor(()=>$('hexview-grid').querySelector('[data-offset="512"]'));await tick();assert.equal($('hexview-page-input').value,'3');
  for(const value of ['1.5','abc','9007199254740992']){input('hexview-page-input',value);event('hexview-page-input','change');await tick();assert.equal($('hexview-page-input').value,'3');}
  input('hexview-page-input','');event('hexview-page-input','change');await tick();assert.equal($('hexview-page-input').value,'3');
  input('hexview-page-input','0');event('hexview-page-input','change');await waitFor(()=>$('hexview-grid').querySelector('[data-offset="0"]'));await tick();assert.equal($('hexview-prev').disabled,true);
  select('hexview-width','8');await tick();assert.equal($('hexview-grid').firstChild.querySelectorAll('[data-offset]').length,8);assert.equal($('hexview-header').children.length,10);
  select('hexview-width','32');await tick();assert.equal($('hexview-grid').firstChild.querySelectorAll('[data-offset]').length,32);assert.equal($('hexview-header').children.length,34);select('hexview-width','16');await tick();
  for(const width of [64,128,256]){select('hexview-width',String(width));await tick();assert.equal($('hexview-grid').firstChild.querySelectorAll('[data-offset]').length,width);assert.equal($('hexview-header').children.length,width+2);assertAsciiSelection();}
  select('hexview-width','custom');await tick();input('hexview-custom-width','10');click('hexview-apply-width');await tick();assert.equal($('hexview-grid').firstChild.querySelectorAll('[data-offset]').length,10);assert.equal($('hexview-grid').lastChild.querySelectorAll('[data-offset]').length,10);assert.equal($('hexview-header').children.length,12);
  input('hexview-custom-width','257');click('hexview-apply-width');await tick();assert.equal($('hexview-header').children.length,12);input('hexview-custom-width','1.5');click('hexview-apply-width');await tick();assert.equal($('hexview-header').children.length,12);
  input('hexview-custom-width','1');click('hexview-apply-width');await tick();assert.equal($('hexview-grid').children.length,16);select('hexview-width','16');await tick();
  select('hexview-rows','8');await tick();assert.equal($('hexview-grid').children.length,8);assert.equal($('hexview-grid').querySelectorAll('[data-offset]').length,128);click('hexview-next');await tick();assert.ok($('hexview-page').textContent.includes('0x80'));
  input('hexview-start','300');input('hexview-length','4');click('hexview-select');await tick();select('hexview-rows','32');await tick();assert.equal($('hexview-start').value,'0x12C');assert.equal($('hexview-length').value,'4');assert.equal($('hexview-grid').children.length,32);assert.ok($('hexview-grid').querySelector('[data-offset="300"]').classList.contains('selected'));
  select('hexview-rows','custom');await tick();input('hexview-custom-rows','3');click('hexview-apply-rows');await tick();assert.equal($('hexview-grid').children.length,3);assert.ok($('hexview-page').textContent.includes('最多 3 行'));assert.equal($('hexview-start').value,'0x12C');
  input('hexview-custom-rows','0');click('hexview-apply-rows');await tick();assert.equal($('hexview-grid').children.length,3);input('hexview-custom-rows','257');click('hexview-apply-rows');await tick();assert.equal($('hexview-grid').children.length,3);
  select('hexview-rows','256');await tick();assert.equal($('hexview-grid').querySelectorAll('[data-offset]').length,600);assert.equal($('hexview-next').disabled,true);select('hexview-rows','16');await tick();
  input('hexview-query','FF 00');click('hexview-search');await waitFor(()=>$('hexview-search-status').textContent.includes('共 2 处'));await tick();assert.ok($('hexview-search-status').textContent.includes('共 2 处'));assert.equal($('hexview-start').value,'0xFF');assert.equal($('hexview-length').value,'2');assert.ok($('hexview-grid').querySelector('[data-offset="255"]').classList.contains('search-hit'));assertAsciiSelection();assert.ok($('hexview-grid').querySelector('[data-ascii-offset="255"]').classList.contains('search-hit'));
  click('hexview-search-next');await tick();assert.equal($('hexview-start').value,'0x1FF');click('hexview-search-next');await tick();assert.equal($('hexview-start').value,'0xFF');click('hexview-search-prev');await tick();assert.equal($('hexview-start').value,'0x1FF');
  input('hexview-match-index','1');click('hexview-search-jump');await tick();assert.equal($('hexview-start').value,'0xFF');
  input('hexview-query','FF FF');assert.equal($('hexview-search-next').disabled,true);assert.equal($('hexview-grid').querySelectorAll('.search-hit').length,0);click('hexview-search');await waitFor(()=>$('hexview-search-status').textContent==='共 0 处匹配');await tick();assert.equal($('hexview-search-status').textContent,'共 0 处匹配');
  input('hexview-query','GG');click('hexview-search');await waitFor(()=>!$('hexview-search-status').textContent.includes('正在查询'));await tick();assert.ok($('hexview-search-status').textContent.includes('无法查询'));assert.equal($('hexview-search-jump').disabled,true);
  input('hexview-start','0');click('hexview-jump');await tick();
  assert.equal($('hexview-grid').querySelectorAll('[data-offset]').length,256);assert.equal($('hexview-prev').disabled,true);click('hexview-next');await tick();assert.ok($('hexview-page').textContent.includes('0x100'));
  $('hexview-grid').querySelector('[data-offset="260"]').click();click('hexview-next');await tick();$('hexview-grid').querySelector('[data-offset="520"]').dispatchEvent(new w.MouseEvent('click',{bubbles:true,shiftKey:true}));await tick();assert.equal($('hexview-start').value,'0x104');assert.equal($('hexview-length').value,'261');assertAsciiSelection();
  input('hexview-start','0x1FF');input('hexview-length','2');click('hexview-select');await tick();assert.ok($('hexview-page').textContent.includes('0x100'));assert.equal($('hexview-grid').querySelector('[aria-pressed="true"]').dataset.offset,'511');assertAsciiSelection();
  click('hexview-download');assert.deepEqual(Array.from(new Uint8Array(await downloads.at(-1).blob.arrayBuffer())),[255,0]);
  input('hexview-start','600');click('hexview-jump');await tick();assert.equal($('hexview-start').value,'600');
  assert.equal($('hexview-copy').disabled,true);
  let finishHexRead;Object.defineProperty($('hexview-file'),'files',{configurable:true,value:[{name:'delayed.bin',size:1,arrayBuffer:()=>new Promise(resolve=>{finishHexRead=resolve;})}]});event('hexview-file','change');await tick();input('hexview-input','AA BB');click('hexview-parse');await tick();finishHexRead(new Uint8Array([255]).buffer);await tick();assert.equal($('hexview-grid').querySelector('[data-offset="0"]').textContent,'AA');
  const largeSize=8*1024*1024+3,reads=[];
  const lazyFile={name:'large.bin',size:largeSize,slice:(from,to)=>{reads.push([from,to]);return new Blob([Uint8Array.from({length:Math.min(to,largeSize)-from},(_,i)=>(from+i)%256)]);}};
  Object.defineProperty($('hexview-file'),'files',{configurable:true,value:[lazyFile]});event('hexview-file','change');await waitFor(()=>$('hexview-grid').querySelector('[data-offset="0"]'));await tick();
  assert.equal($('hexview-grid').querySelectorAll('[data-offset]').length,256);assert.ok(reads.every(([a,b])=>b-a<=4096));
  assert.equal($('hexview-pages').children.length,8);assert.equal($('hexview-page-total').textContent,'共 32769 页');
  $('hexview-pages').querySelector('[data-direction="next"]').click();await waitFor(()=>$('hexview-grid').querySelector('[data-offset="1280"]'));await tick();assert.equal($('hexview-page-input').value,'6');
  assert.equal($('hexview-pages').children.length,9);$('hexview-pages').querySelector('[data-direction="prev"]').click();await waitFor(()=>$('hexview-grid').querySelector('[data-offset="0"]'));await tick();
  $('hexview-pages').querySelector('[data-page="32769"]').click();await waitFor(()=>$('hexview-grid').querySelector('[data-offset="8388608"]'));await tick();assert.equal($('hexview-next').disabled,true);assert.equal($('hexview-grid').querySelectorAll('[data-offset]').length,3);assert.ok(reads.every(([a,b])=>b-a<=4096));
  input('hexview-start',String(largeSize-3));input('hexview-length','3');click('hexview-select');await waitFor(()=>$('hexview-grid').querySelector('[data-offset="'+(largeSize-3)+'"]'));await tick();
  assert.equal($('hexview-start').value,'0x800000');click('hexview-download');assert.deepEqual(Array.from(new Uint8Array(await downloads.at(-1).blob.arrayBuffer())),[0,1,2]);
  Object.defineProperty($('hexconvert-file'),'files',{configurable:true,value:[new File(['00 0x01 FF'],'bytes.hex')]});click('hexconvert-run');await waitFor(()=>$('hexconvert-status').textContent.includes('转换完成'));
  assert.equal(downloads.at(-1).name,'bytes.bin');assert.deepEqual(Array.from(new Uint8Array(await downloads.at(-1).blob.arrayBuffer())),[0,1,255]);
  select('hexconvert-direction','to-hex');Object.defineProperty($('hexconvert-file'),'files',{configurable:true,value:[new File([new Uint8Array([0,1,255])],'bytes.bin')]});click('hexconvert-run');await waitFor(()=>$('hexconvert-run').disabled===false);assert.ok($('hexconvert-status').textContent.includes('转换完成'),$('hexconvert-status').textContent);assert.equal(downloads.at(-1).name,'bytes.hex');assert.equal(await downloads.at(-1).blob.text(),'00 01 FF');
  click('hexview-clear');assert.equal($('hexview-grid').children.length,0);assert.equal($('hexview-copy').disabled,true);assert.equal($('hexview-page-total').textContent,'共 0 页');assert.equal($('hexview-page-input').disabled,true);assert.equal($('hexview-pages').querySelector('button').disabled,true);
  for(const key of ['batchtext','scaling','subnet','statistics']) {w.location.hash='#'+key;w.dispatchEvent(new w.Event('hashchange'));assert.equal($('tool-'+key).hidden,false);click(key+'-example');await tick();assert.ok($(key+'-output').value);assert.equal($(key+'-copy').disabled,false);click(key+'-copy');await tick();assert.equal(clipboard,$(key+'-output').value);click(key+'-download');assert.equal(downloads.at(-1).name,'DevBench-'+key+'.txt');}
  assert.equal($('batchtext-output').value,'apple\nbanana\norange');
  assert.ok($('subnet-output').value.includes('192.168.1.255'));
  select('scaling-mode','fixed');assert.equal($('scaling-fixed-settings').hidden,false);click('scaling-example');await tick();assert.ok($('scaling-output').value.includes('0xFFE0'));
  select('scaling-radix','hex');select('scaling-fixed-direction','decode');click('scaling-example');await tick();assert.equal($('scaling-input').value,'0xFFE0');assert.ok($('scaling-output').value.includes('-0.125'));
  select('scaling-mode','scale');click('scaling-example');await tick();assert.equal($('scaling-output').value,'-40\n0\n85');
  select('scaling-radix','decimal');assert.equal($('scaling-output').value,'');assert.equal($('scaling-copy').disabled,true);
  input('statistics-input','bad');assert.equal($('statistics-copy').disabled,true);click('statistics-run');await tick();assert.equal($('statistics-output').value,'');assert.ok($('statistics-status').textContent.includes('无效'));
  Object.defineProperty($('crc-file'),'files',{configurable:true,value:[new File(['31 32\n33 34 35 36 37 38 39'],'sample.hex')]});
  event('crc-file','change'); await waitFor(()=>$('crc-file-status').textContent.includes('sample.hex'));
  assert.equal($('crc-value').textContent,'0x4B37');
  Object.defineProperty($('crc-binary-file'),'files',{configurable:true,value:[new File(['123456789'],'sample.bin')]});
  event('crc-binary-file','change');await waitFor(()=>$('crc-file-status').textContent.includes('sample.bin'));
  assert.equal($('crc-value').textContent,'0x4B37');assert.equal($('crc-byte-count').textContent,'9 字节');assert.ok($('crc-file-status').textContent.includes('二进制原始字节'));
  select('crc-preset','9');click('crc-calculate');await waitFor(()=>$('crc-value'));
  assert.equal($('crc-value').textContent,'0xCBF43926');
  select('crc-preset','0');
  input('crc-input','01 03 00 00 00 0A');click('crc-calculate');assert.equal($('crc-value').textContent,'0xCDC5');assert.equal($('crc-file-status').textContent,'');
  Object.defineProperty($('crc-file'),'files',{configurable:true,value:[new File(['GG'],'invalid.txt')]});
  event('crc-file','change'); await waitFor(()=>$('crc-results').textContent==='文件导入失败');
  assert.equal($('checksum-results').textContent,'');
  click('crc-example');
  click('rotation-example');
  assert.equal($('rotation-matrix-output').textContent,'0  -1  0\n1  0  0\n0  0  1');
  for (const [axis, field] of ['rotation-roll','rotation-pitch','rotation-yaw'].entries()) {
    for (const degrees of [90,180]) {
      for (const id of ['rotation-roll','rotation-pitch','rotation-yaw']) input(id,id===field ? String(degrees) : '0');
      click('rotation-convert');
      click('rotation-copy-json'); await tick();
      assert.ok(JSON.parse(clipboard).matrix.flat().every(Number.isInteger));
      const scalar=degrees===180 ? 0 : Math.SQRT1_2;
      const vector=[0,0,0]; vector[axis]=degrees===180 ? 1 : Math.SQRT1_2;
      for (const [kind,signW,signV] of [['quaternion',1,1],['conjugate',1,-1],['negative',-1,-1]]) {
        const actual=JSON.parse($('rotation-'+kind+'-output').textContent);
        [scalar*signW,...vector.map(v=>v*signV)].forEach((expected,i)=>{
          if(expected===0) assert.equal(actual[i],0);
          else assert.ok(Math.abs(actual[i]-expected)<1e-14);
        });
      }
    }
  }
  click('rotation-copy-json'); await tick();
  assert.equal(JSON.parse(clipboard).quaternion.w,0);
  input('rotation-yaw','89.999999'); click('rotation-convert'); click('rotation-copy-json'); await tick();
  assert.ok(Math.abs(JSON.parse(clipboard).matrix[0][0]-1.74532924e-8)<1e-14);
  click('rotation-example');
  select('rotation-unit','radians');
  for (const angles of [[0,0,29.845130209103036],[0,0,-0.7],[0.3,-0.7,1.2]]) {
    ['rotation-roll','rotation-pitch','rotation-yaw'].forEach((id,i)=>input(id,String(angles[i])));
    click('rotation-convert'); click('rotation-copy-json'); await tick();
    const q=w.DevCore.eulerToQuaternion(...angles);
    assert.equal(JSON.stringify(JSON.parse(clipboard).matrix),JSON.stringify(w.DevCore.quaternionToMatrix(q)));
  }
  select('rotation-source','axis'); input('rotation-axis-input','1 2 3'); input('rotation-axis-angle','pi/2');
  click('rotation-convert'); click('rotation-copy-json'); await tick();
  const oblique=w.DevCore.axisAngleToQuaternion([1,2,3],Math.PI/2);
  assert.equal(JSON.stringify(JSON.parse(clipboard).matrix),JSON.stringify(w.DevCore.quaternionToMatrix(oblique)));
  select('rotation-source','euler'); click('rotation-example');
  // Load the same lazy vendor scripts without permitting any network requests.
  const appendHead=w.document.head.append.bind(w.document.head);
  w.document.head.append=function(element){appendHead(element);if(element.tagName==='SCRIPT' && element.src){w.eval(fs.readFileSync(path.join(root,new URL(element.src).pathname),'utf8'));element.dispatchEvent(new w.Event('load'));}};
  assert.equal(w.document.documentElement.dataset.theme,'dark');assert.equal($('theme-choice').value,'dark');
  select('theme-choice','light');assert.equal(w.document.documentElement.dataset.theme,'light');assert.equal(w.localStorage.getItem('devbench.theme'),'light');themeChanged();assert.equal(w.document.documentElement.dataset.theme,'light');
  select('theme-choice','system');assert.equal(w.document.documentElement.dataset.theme,'dark');systemDark=false;themeChanged();assert.equal(w.document.documentElement.dataset.theme,'light');
  select('theme-choice','dark');assert.equal(w.document.querySelector('meta[name="theme-color"]').content,'#141518');
  w.localStorage.setItem('devbench.theme','light');w.dispatchEvent(new w.StorageEvent('storage',{key:'devbench.theme',newValue:'light'}));assert.equal(w.document.documentElement.dataset.theme,'light');assert.equal($('theme-choice').value,'light');
  const themeSource=fs.readFileSync(path.join(root,'theme.js'),'utf8');
  for(const blocked of [false,true]) {
    const fixture=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{url:'https://devbench.invalid/',runScripts:'outside-only'});const fw=fixture.window;
    fw.matchMedia=()=>({matches:true,addEventListener(){}});
    if(blocked)Object.defineProperty(fw,'localStorage',{get(){throw new Error('Storage disabled');}});else fw.localStorage.setItem('devbench.theme','light');
    fw.eval(themeSource);assert.equal(fw.document.documentElement.dataset.theme,blocked ? 'dark' : 'light');
    assert.equal(fw.DevTheme.setPreference('dark'),!blocked);assert.equal(fw.document.documentElement.dataset.theme,'dark');
    assert.throws(()=>fw.DevTheme.setPreference('invalid'));fixture.window.close();
  }
  assert.equal(w.document.querySelectorAll('[data-nav]').length,24);
  // Batch conversion uses the shared float settings and never drops failed rows.
  const segmentClick=(id,value)=>$(id).querySelector(`[data-value="${value}"]`).click();
  // Custom 29-bit CAN layout: actual controls, reverse fill, invalidation and TSV exports.
  w.location.hash='#canid';await waitFor(()=>!$('tool-canid').hidden);
  assert.equal($('tool-canid').hidden,false);assert.equal($('breadcrumb').textContent,'CAN ID 解析与编码');
  assert.equal($('canid-hex').textContent,'0x0840C123');
  assert.equal($('canid-fields').rows.length,5);assert.equal($('canid-fields').rows[0].cells[2].textContent,'291');
  assert.equal($('canid-fields').rows[1].cells[5].textContent,'不需要应答');
  assert.equal($('canid-bit-display').children[0].textContent,'01分包标识 · 2 bit');
  click('canid-reverse');assert.equal($('canid-encode-input').hidden,false);assert.equal($('canid-pf').value,'291');
  assert.equal($('canid-af').value,'1');assert.equal($('canid-packet').value,'01');
  select('canid-packet','10');assert.equal($('canid-hex').textContent,'—');assert.equal($('canid-reverse').disabled,true);
  click('canid-convert');assert.equal($('canid-hex').textContent,'0x1040C123');
  assert.equal($('canid-fields').rows[4].cells[5].textContent,'多包的中间包');
  select('canid-af','0');click('canid-convert');assert.equal($('canid-hex').textContent,'0x10408123');
  assert.equal($('canid-fields').rows[1].cells[5].textContent,'需要应答');
  click('canid-single-copy');await tick();assert.ok(clipboard.includes('分包标识: 10 · 多包的中间包'));
  click('canid-reverse');assert.equal($('canid-input').value,'0x10408123');assert.equal($('canid-decode-input').hidden,false);
  input('canid-input','20000000');click('canid-convert');await tick();assert.equal($('error-banner').hidden,false);assert.equal($('canid-hex').textContent,'—');
  assert.equal($('canid-fields').rows.length,1);assert.equal($('canid-single-copy').disabled,true);
  select('canid-base','10');input('canid-input','536870911');
  $('canid-input').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  assert.equal($('canid-hex').textContent,'0x1FFFFFFF');assert.equal($('canid-binary').textContent,'1'.repeat(29));
  select('canid-base','2');input('canid-input','10');click('canid-convert');assert.equal($('canid-decimal').textContent,'2');
  click('canid-example');assert.equal($('canid-decimal').textContent,'138461475');assert.equal($('error-banner').hidden,true);
  segmentClick('canid-mode','batch');assert.equal($('canid-single').hidden,true);assert.equal($('canid-batch').hidden,false);
  assert.equal($('canid-batch-copy').disabled,true);
  select('canid-base','16');input('canid-batch-input','0\n\n20000000\n0840C123');click('canid-batch-convert');
  assert.match($('canid-batch-stats').textContent,/成功 2 项 · 失败 1 项/);
  const canLines=$('canid-batch-output').value.split('\n');assert.equal(canLines.length,4);
  assert.ok(canLines[2].startsWith('3\t'));assert.match(canLines[2],/29 位/);assert.ok(canLines[3].startsWith('4\t0x0840C123\t138461475\t291\t1\t1\t2\t01'));
  for(const line of canLines)assert.equal(line.split('\t').length,11);
  click('canid-batch-copy');await tick();assert.equal(clipboard,$('canid-batch-output').value);
  click('canid-batch-download');await tick();assert.equal(downloads.at(-1).name,'canid-29bit-decode.tsv');
  assert.equal(await downloads.at(-1).blob.text(),$('canid-batch-output').value+'\n');
  // Blob.text strips a UTF-8 BOM, while the exported file retains it for spreadsheet apps.
  assert.deepEqual(Array.from(new Uint8Array(await downloads.at(-1).blob.arrayBuffer()).slice(0,3)),[239,187,191]);
  input('canid-batch-input','0');assert.equal($('canid-batch-output').value,'');assert.equal($('canid-batch-download').disabled,true);
  segmentClick('canid-direction','encode');assert.equal($('canid-base-setting').hidden,true);
  input('canid-batch-input','291,1,1,2,10\n0,0,0,0,11\n0,0,64,0,00');
  $('canid-batch-input').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',metaKey:true,bubbles:true}));
  assert.match($('canid-batch-output').value,/0x1040C123/);assert.match($('canid-batch-output').value,/0x18000000/);assert.match($('canid-batch-stats').textContent,/成功 2 项 · 失败 1 项/);
  click('canid-batch-download');await tick();assert.equal(downloads.at(-1).name,'canid-29bit-encode.tsv');
  click('canid-batch-example');assert.match($('canid-batch-stats').textContent,/成功 3 项 · 失败 0 项/);
  click('canid-batch-clear');assert.equal($('canid-batch-input').value,'');assert.equal($('canid-batch-copy').disabled,true);
  click('canid-batch-convert');await tick();assert.equal($('error-banner').hidden,false);assert.equal($('canid-batch-output').value,'');
  segmentClick('canid-mode','single');input('canid-pf','16384');click('canid-convert');await tick();assert.equal($('canid-hex').textContent,'—');assert.equal($('error-banner').hidden,false);
  click('canid-example');assert.equal($('canid-hex').textContent,'0x0840C123');
  input('tool-search-input','扩展帧');assert.equal(w.document.querySelectorAll('[data-nav]:not([hidden])').length,1);assert.equal(w.document.querySelector('[data-nav="canid"]').hidden,false);input('tool-search-input','');
  assert.equal($('float-batch').hidden,true);
  segmentClick('float-mode','batch');assert.equal($('float-single').hidden,true);assert.equal($('float-batch').hidden,false);
  assert.equal($('float-batch-copy').disabled,true);
  input('float-batch-input',' \n\t');segmentClick('float-endian','big');segmentClick('float-endian','little');
  assert.equal($('float-batch-output').value,'');assert.equal($('error-banner').hidden,true);assert.equal($('float-batch-copy').disabled,true);
  input('float-batch-input','1\n\nbad\n-0');click('float-batch-convert');
  assert.equal($('float-batch-output').value.split('\n')[0],'00 00 80 3F');
  assert.ok($('float-batch-output').value.includes('错误（第 3 行）'));
  assert.ok($('float-batch-stats').textContent.includes('成功 2 项 · 失败 1 项'));
  click('float-batch-copy');await tick();assert.equal(clipboard,$('float-batch-output').value);
  click('float-batch-download');await tick();assert.equal(downloads.at(-1).name,'float32-le-encode.txt');
  assert.equal(await downloads.at(-1).blob.text(),$('float-batch-output').value+'\n');
  input('float-batch-input','1\n\nbad\n-0');assert.equal($('float-batch-output').value,'');assert.equal($('float-batch-download').disabled,true);
  segmentClick('float-endian','big');
  assert.equal($('float-batch-output').value.split('\n')[0],'3F 80 00 00');
  assert.ok($('float-batch-output').value.includes('错误（第 3 行）'));
  assert.ok($('float-batch-output').value.endsWith('80 00 00 00'));
  input('float-batch-input','1');segmentClick('float-width','64');assert.equal($('float-batch-output').value,'');
  segmentClick('float-endian','little');assert.equal($('float-batch-output').value,'00 00 00 00 00 00 F0 3F');
  segmentClick('float-endian','big');
  assert.equal($('float-batch-output').value,'3F F0 00 00 00 00 00 00');
  assert.equal($('float-batch-copy').disabled,false);assert.equal($('float-batch-download').disabled,false);
  click('float-batch-copy');await tick();assert.equal(clipboard,'3F F0 00 00 00 00 00 00');
  click('float-batch-download');await tick();assert.equal(downloads.at(-1).name,'float64-be-encode.txt');
  assert.equal(await downloads.at(-1).blob.text(),'3F F0 00 00 00 00 00 00\n');
  select('float-batch-direction','decode');assert.equal($('float-batch-output').value,'');assert.equal($('float-batch-copy').disabled,true);
  assert.ok($('float-batch-label').textContent.includes('8 字节'));
  input('float-batch-input','8000000000000000\n3FF0000000000000');click('float-batch-convert');assert.equal($('float-batch-output').value,'-0\n1');
  segmentClick('float-endian','little');
  assert.equal($('float-batch-output').value,['8000000000000000','3FF0000000000000'].map(hex=>String(Buffer.from(hex,'hex').readDoubleLE())).join('\n'));
  segmentClick('float-endian','big');assert.equal($('float-batch-output').value,'-0\n1');
  segmentClick('float-width','32');
  input('float-batch-input','3F800000\ninvalid\n80000000');segmentClick('float-endian','little');
  assert.equal($('float-batch-output').value.split('\n')[0],String(Buffer.from('3F800000','hex').readFloatLE()));
  assert.ok($('float-batch-output').value.includes('错误（第 2 行）'));
  segmentClick('float-endian','big');assert.equal($('float-batch-output').value.split('\n')[0],'1');
  assert.ok($('float-batch-output').value.endsWith('\n-0'));
  segmentClick('float-width','64');segmentClick('float-endian','little');
  click('float-batch-example');assert.ok($('float-batch-stats').textContent.includes('成功 7 项 · 失败 0 项'));
  assert.ok($('float-batch-output').value.includes('\n-0\n'));assert.ok($('float-batch-output').value.endsWith('NaN'));
  click('float-batch-clear');assert.equal($('float-batch-input').value,'');assert.equal($('float-batch-output').value,'');
  click('float-batch-convert');await tick();assert.equal($('error-banner').hidden,false);assert.equal($('float-batch-download').disabled,true);
  input('float-batch-input','00 00 00 00 00 00 F0 3F');
  $('float-batch-input').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true}));
  assert.equal($('float-batch-output').value,'1');assert.equal($('error-banner').hidden,true);
  segmentClick('float-mode','single');assert.equal($('float-single').hidden,false);assert.equal($('float-batch').hidden,true);
  assert.equal($('float-batch-output').value,'');
  segmentClick('float-endian','big');assert.equal($('float-batch-output').value,'');
  assert.ok($('float-value-label').textContent.includes('Float64'));
  segmentClick('float-width','32');segmentClick('float-endian','little');
  input('float-input','1');click('float-encode');assert.equal($('float-hex').textContent,'00 00 80 3F');
  segmentClick('float-mode','batch');select('float-batch-direction','encode');
  const longBatch = value => (' '.repeat(110)+value+'\n').repeat(10001);
  input('float-batch-input',longBatch('1')+'\nbad');click('float-batch-convert');
  assert.match($('float-batch-stats').textContent,/正在分块转换/);
  await waitFor(() => !$('float-batch-copy').disabled);
  assert.match($('float-batch-output').value,/错误（第 10003 行）/);
  assert.match($('float-batch-stats').textContent,/成功 10001 项 · 失败 1 项/);
  input('float-batch-input',longBatch('2'));click('float-batch-convert');
  input('float-batch-input','1');click('float-batch-convert');
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal($('float-batch-output').value,'00 00 80 3F');
  segmentClick('canid-mode','batch');segmentClick('canid-direction','decode');
  input('canid-batch-input',longBatch('0')+'\nnot-ID');click('canid-batch-convert');
  assert.match($('canid-batch-stats').textContent,/正在分块转换/);
  await waitFor(() => !$('canid-batch-copy').disabled);
  assert.match($('canid-batch-output').value,/\n10003\t/);
  assert.match($('canid-batch-stats').textContent,/成功 10001 项 · 失败 1 项/);
  // The IE notice must work without the modern application scripts.
  const noticeHTML=fs.readFileSync(path.join(root,'browser-notice.html'),'utf8');
  const noticeScript=fs.readFileSync(path.join(root,'browser-notice.js'),'utf8');
  const originalAddress='http://127.0.0.1:8877/index.html#json';
  for(const [query,expected] of [
    ['?from='+encodeURIComponent(originalAddress),originalAddress],
    ['', 'http://127.0.0.1:8877/'],
    ['?from=%E0%A4%A','http://127.0.0.1:8877/'],
    ['?from='+encodeURIComponent('https://example.com/'),'http://127.0.0.1:8877/'],
    ['?from='+encodeURIComponent('javascript:alert(1)'),'http://127.0.0.1:8877/']
  ]) {
    const fixture=new JSDOM(noticeHTML,{url:'http://127.0.0.1:8877/browser-notice.html'+query,runScripts:'outside-only'});
    const fw=fixture.window;
    fw.eval(noticeScript);
    const address=fw.document.getElementById('browser-address');
    assert.equal(address.value,expected);
    fw.document.getElementById('select-address').click();
    assert.equal(address.selectionStart,0);assert.equal(address.selectionEnd,expected.length);
    assert.ok(fw.document.getElementById('address-help').textContent.includes('地址已选中'));
    fixture.window.close();
  }
  input('tool-search-input','jwt');assert.equal(w.document.querySelectorAll('[data-nav]:not([hidden])').length,1);input('tool-search-input','不存在的工具');assert.equal($('tool-search-empty').hidden,false);input('tool-search-input','');assert.equal(w.document.querySelectorAll('[data-nav]:not([hidden])').length,24);
  click('text-example');assert.ok($('text-output').value.includes('\\u4f60'));click('text-reverse');assert.ok($('text-output').value.startsWith('你好'));
  select('text-action','json-encode');input('text-input','"hello"\n你好');click('text-convert');click('text-reverse');assert.equal($('text-output').value,'"hello"\n你好');
  select('text-action','utf8-decode');input('text-input','FF');click('text-convert');assert.equal($('error-banner').hidden,false);assert.equal($('text-output').value,'');
  select('url-action','query');click('url-example');assert.equal(JSON.parse($('url-output').value).filter(row=>row[0]==='tag').length,2);click('url-use-output');assert.equal($('url-action').value,'build-query');click('url-convert');assert.ok($('url-output').value.includes('tag=a&tag=b'));
  click('jwt-example');assert.equal(JSON.parse($('jwt-header').value).alg,'none');assert.ok($('jwt-status').textContent.includes('未校验签名'));assert.equal($('jwt-claims').rows.length,3);
  click('diff-example');click('diff-compare');assert.ok($('diff-summary').textContent.includes('新增 2 行 · 删除 2 行'));assert.equal($('diff-results').rows.length,4);$('diff-only').checked=false;event('diff-only','change');assert.equal($('diff-results').rows.length,6);
  click('sha-text-calculate');assert.equal($('sha-text-result').textContent,crypto.createHash('sha256').update('').digest('hex'));
  const bytes=Buffer.alloc(2*1024*1024+173,0x5a);
  const files=[new File(['abc'],'abc.txt'),new File([],'empty.txt'),new File([bytes],'large.bin')];
  Object.defineProperty($('sha-files'),'files',{configurable:true,value:files});event('sha-files','change');
  await waitFor(()=>$('sha-summary').textContent.includes('3 个已完成'));
  assert.ok($('sha-list').textContent.includes(crypto.createHash('sha256').update(bytes).digest('hex')));
  input('sha-expected',crypto.createHash('sha256').update('abc').digest('hex'));assert.ok($('sha-list').textContent.includes('✓ 一致'));assert.ok($('sha-list').textContent.includes('不一致'));
  click('sha-export');await tick();assert.equal(downloads.at(-1).name,'checksums.sha256');assert.equal((await downloads.at(-1).blob.text()).trim().split('\r\n').length,3);
  input('json-input','{"n":18446744073709551615,"s":" a b "}');click('json-format');click('json-reverse');assert.equal($('json-output').value,'{"n":18446744073709551615,"s":" a b "}');click('json-use-output');assert.ok($('json-input').value.includes('18446744073709551615'));
  $('angle-mode').querySelector('[data-value="dms"]').click();select('angle-input-dms-sign','-');input('angle-input-dms-degrees','0');input('angle-input-dms-minutes','30');input('angle-input-dms-seconds','0');click('angle-convert');assert.equal($('angle-degrees').textContent,'-0.5');assert.equal($('angle-input').hidden,true);
  segmentClick('angle-view','batch');
  for (const [mode, value, degrees] of [['degrees','90','90'],['dms','-0:30:00','-0.5'],['radians','pi/2','90']]) {
    segmentClick('angle-mode',mode);
    input('angle-batch-input',value+'\n\ninvalid');click('angle-batch-convert');
    const lines = $('angle-batch-output').value.split('\n');
    assert.equal(lines[1].split('\t')[1],degrees);
    assert.match(lines[2],/^3\t/);
    assert.match($('angle-batch-stats').textContent,/成功 1 项 · 失败 1 项/);
  }
  select('rotation-unit','dms');click('rotation-convert');assert.ok($('rotation-quaternion-output').textContent.includes('0.707106'));click('rotation-example');assert.equal($('rotation-yaw-dms-fields').hidden,true);
  input('time-stamp-input','-0.001');click('time-stamp-convert');assert.equal($('time-date-output').textContent,'1970-01-01 07:59:59.999');
  const documentFixtures=require('./document-fixtures.cjs'),fflate=require('../public/vendor/fflate.js');
  input('tool-search-input','pdf');assert.equal(w.document.querySelectorAll('[data-nav]:not([hidden])').length,1);assert.equal(w.document.querySelector('[data-nav="markdown"]').hidden,false);input('tool-search-input','');
  const documentFiles=[new File([documentFixtures.html],'same.html'),new File([documentFixtures.docx()],'same.docx'),new File(['a,b\n1,2'],'same.csv'),new File(['bad'],'broken.docx')];
  Object.defineProperty($('document-files'),'files',{configurable:true,value:documentFiles});event('document-files','change');click('document-convert');
  await waitFor(()=>!$('document-convert').disabled);
  assert.ok($('document-summary').textContent.includes('已完成 3 个'));assert.match($('document-output').value,/# HTML 中文标题/);
  input('document-output','# edited');click('document-copy');await tick();assert.equal(clipboard,'# edited');
  click('document-download');await tick();assert.equal(downloads.at(-1).name,'same.md');assert.equal(await downloads.at(-1).blob.text(),'# edited');
  $('document-list').children[1].click();assert.match($('document-output').value,/# 中文 DOCX 标题/);assert.ok($('document-result-meta').textContent.includes('1 张图片'));
  $('document-list').children[0].click();assert.equal($('document-output').value,'# edited');
  click('document-export-all');await waitFor(()=>!$('document-convert').disabled);
  assert.equal(downloads.at(-1).name,'markdown-batch.zip');
  const exported=fflate.unzipSync(new Uint8Array(await downloads.at(-1).blob.arrayBuffer()));
  assert.equal(new TextDecoder().decode(exported['same/same.md']),'# edited');assert.ok(exported['same-2/assets/image-1.png']);assert.ok(exported['same-3/same-3.md']);assert.equal(Object.keys(exported).length,4);
  $('document-list').children[3].click();assert.match($('document-notes').textContent,/有效的 ZIP/);assert.equal($('document-download').disabled,true);
  click('document-clear');assert.equal($('document-list').children.length,1);assert.equal($('document-convert').disabled,true);
  input('document-html-input','<h1>Pasted</h1>');click('document-add-html');click('document-convert');click('document-cancel');
  await waitFor(()=>!$('document-convert').disabled);assert.equal($('document-download').disabled,true);assert.match($('document-notes').textContent,/取消/);
  click('document-convert');click('document-clear');await waitFor(()=>$('document-cancel').hidden);assert.equal($('document-summary').textContent,'尚未添加文件');
  const image=fflate.unzipSync(documentFixtures.docx())['word/media/image1.png'];
  const recognized=fflate.zipSync({'document.md':new TextEncoder().encode('# Recognized\n\n$$x^2$$\n\n![page](assets/page-0001.png)'),'assets/page-0001.png':image,'result.json':new TextEncoder().encode(JSON.stringify({schema:1,markdown:'document.md',assets:['assets/page-0001.png'],warnings:['model output'],stats:{formulas:1}}))});
  let localOptions;
  w.DevLocalPDF.convert=async(file,options,signal,progress)=>{localOptions=options;progress({stage:'识别公式',log:'local test'});return recognized.buffer.slice(recognized.byteOffset,recognized.byteOffset+recognized.byteLength);};
  Object.defineProperty($('document-files'),'files',{configurable:true,value:[new File(['%PDF-1.4'],'formulas.pdf')]});event('document-files','change');input('document-page-range','2-4');click('document-convert');
  await waitFor(()=>!$('document-convert').disabled);assert.match($('document-output').value,/\$\$x\^2\$\$/);assert.equal(localOptions.range,'2-4');assert.equal(localOptions.formula,true);assert.equal(localOptions.describe,false);
  assert.equal($('document-preview').hidden,false);assert.match($('document-image-preview').src,/blob:local-/);assert.equal($('document-download').textContent,'下载 Markdown 与图片 .zip');
  select('document-pdf-engine','browser');assert.equal($('document-local-options').hidden,true);select('document-pdf-engine','local');assert.equal($('document-local-options').hidden,false);
  click('document-clear');assert.equal($('document-preview').hidden,true);
  // Offline distribution must keep downloads disabled through busy-state changes.
  w.DevLocalPDF.status=async()=>({offline:true,installed:true,visionModels:[]});
  $('document-describe').checked=true;click('document-engine-check');await tick();
  assert.match($('document-engine-status').textContent,/离线引擎已就绪/);
  assert.match($('document-engine-help').textContent,/内置 Python/);
  for(const id of ['document-engine-install','document-describe','document-vision'])assert.equal($(id).disabled,true);
  assert.equal($('document-describe').checked,false);
  input('document-html-input','<p>Offline</p>');click('document-add-html');click('document-convert');
  await waitFor(()=>!$('document-convert').disabled);
  for(const id of ['document-engine-install','document-describe','document-vision'])assert.equal($(id).disabled,true);
  click('document-clear');
  // Full offline media enables only the models physically included in the package.
  w.DevLocalPDF.status=async()=>({offline:true,installed:true,visionModels:['fast']});
  select('document-vision','quality');click('document-engine-check');await tick();
  assert.equal($('document-engine-install').disabled,true);
  assert.equal($('document-describe').disabled,false);
  assert.equal($('document-vision').disabled,false);
  assert.equal($('document-vision').value,'fast');
  assert.equal($('document-vision').querySelector('[value="quality"]').disabled,true);
  w.DevLocalPDF.status=async()=>({offline:true,installed:true,visionModels:['fast','quality']});
  click('document-engine-check');await tick();
  assert.equal($('document-vision').querySelector('[value="quality"]').disabled,false);
  $('document-describe').checked=true;
  input('document-html-input','<p>Full offline</p>');click('document-add-html');click('document-convert');
  assert.equal($('document-describe').disabled,true);
  await waitFor(()=>!$('document-convert').disabled);
  assert.equal($('document-describe').checked,true);
  assert.equal($('document-describe').disabled,false);
  assert.equal($('document-vision').disabled,false);
  assert.equal($('document-engine-install').disabled,true);
  click('document-clear');
  assert.deepEqual(errors,[]);
  console.log('Offline DOM integration passed: 24 panels; CAN ID single/batch, reverse, radix, validation, copy/TSV export; all existing regressions and document conversion.');
 } finally {w.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
