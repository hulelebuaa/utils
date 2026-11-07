'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const C=require('../browser-src/core');

// Exercise the actual CRC UI handlers and Worker without optional DOM dependencies.
function harness(directory) {
  const elements=new Map();
  function element() {
    return {value:'',textContent:'',files:[],listeners:{},append(){},replaceChildren(){this.textContent='';},
      addEventListener(type,fn){(this.listeners[type]||(this.listeners[type]=[])).push(fn);},
      async emit(type){for(const fn of this.listeners[type]||[])await fn();}};
  }
  const $=id=>{if(!elements.has(id))elements.set(id,element());return elements.get(id);};
  let config=C.presets[0];
  class Worker {
    constructor() {
      this.context=vm.createContext({TextDecoder,Uint8Array,Blob,DevCore:C,importScripts(){}});
      this.context.self=this.context;
      this.context.postMessage=data=>{if(!this.terminated)this.onmessage({data});};
      vm.runInContext(fs.readFileSync(directory+'/file-processing.js','utf8'),this.context);
      vm.runInContext(fs.readFileSync(directory+'/file-worker.js','utf8'),this.context);
    }
    postMessage(data){this.context.onmessage({data}).catch(()=>this.onerror());}
    terminate(){this.terminated=true;}
  }
  const source=fs.readFileSync(directory+'/app.js','utf8');
  // Generated scripts use the same Babel helpers as the full app.
  const helpers=directory==='public'?source.slice(0,source.indexOf('\nvar C =')):'';
  const context=vm.createContext({$,C,Worker,readConfig:()=>config,document:{createElement:element},on:(id,type,fn)=>$(id).addEventListener(type,fn)});
  if(helpers)vm.runInContext(helpers,context);
  vm.runInContext(source.slice(source.indexOf('function calcCRC()'),source.indexOf('function generateCode()')),context);
  return {$,setConfig:p=>{config=p;},async import(id,bytes,name){const file=new Blob([bytes]);file.name=name;$(id).files=[file];await $(id).emit('change');}};
}

for(const directory of ['browser-src','public']) {
  test(directory+': CRC imports HEX and binary, retains format on recalculation and switches back to manual input',async()=>{
    const h=harness(directory),$=h.$;
    await h.import('crc-file','31 32 33 34 35 36 37 38 39','sample.hex');
    assert.equal($('crc-value').textContent,'0x4B37');assert.equal($('crc-byte-count').textContent,'9 字节');
    assert.ok($('crc-file-status').textContent.includes('HEX 文本解析字节'));
    await h.import('crc-binary-file','123456789','sample.bin');
    assert.equal($('crc-value').textContent,'0x4B37');assert.ok($('crc-file-status').textContent.includes('二进制原始字节'));
    h.setConfig(C.presets[9]);await $('crc-calculate').emit('click');
    assert.equal($('crc-value').textContent,'0xCBF43926');
    h.setConfig(C.presets[0]);
    await h.import('crc-binary-file','31 32','looks-like-hex.txt');
    assert.equal($('crc-byte-count').textContent,'5 字节');
    assert.equal($('crc-value').textContent,'0x'+C.hex(C.crc(new TextEncoder().encode('31 32'),C.presets[0]),16));
    await h.import('crc-binary-file',new Uint8Array([0,255,128]),'raw');
    assert.equal($('crc-byte-count').textContent,'3 字节');
    assert.equal($('crc-value').textContent,'0x'+C.hex(C.crc(new Uint8Array([0,255,128]),C.presets[0]),16));
    await h.import('crc-binary-file',new Uint8Array(),'empty.bin');
    assert.equal($('crc-value').textContent,'0xFFFF');assert.equal($('crc-byte-count').textContent,'0 字节');
    $('crc-input').value='01 03 00 00 00 0A';await $('crc-input').emit('input');await $('crc-calculate').emit('click');
    assert.equal($('crc-value').textContent,'0xCDC5');assert.equal($('crc-file-status').textContent,'');
    await $('crc-example').emit('click');assert.equal($('crc-value').textContent,'0x4B37');
    await assert.rejects(h.import('crc-file','GG','invalid.hex'));
    assert.equal($('crc-results').textContent,'文件导入失败');assert.equal($('checksum-results').textContent,'');
  });
}
