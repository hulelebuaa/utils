'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
for (const file of ['browser-src/hexview-ui.js', 'public/hexview-ui.js']) {
  function setup() {
    const source = fs.readFileSync(file, 'utf8');
    const nodes = {'hexview-copy':{disabled:false}, 'hexview-copy-status':{textContent:''}};
    let active = false, clipboard = '', finish;
    const toasts = [];
    const context = vm.createContext({navigator:{}, window:{}, Promise,
      bytes:new Uint8Array([0, 128, 255]), start:0, length:3, selectionToken:1, sourceFile:null,
      $:id=>nodes[id], H:{range:()=>{}}, C:{bytesHex:b=>Array.from(b,x=>x.toString(16).padStart(2,'0').toUpperCase()).join(' ')},
      U:{copy:text=>{assert.equal(active,true,'legacy copy must run before the user event returns');clipboard=text;return Promise.resolve();},toast:(...args)=>toasts.push(args)},
      read:()=>new Promise(resolve=>{finish=resolve;})});
    const helper = source.slice(source.indexOf('  var legacyCopy = null;'),source.indexOf('  async function updateSelection()') > -1 ? source.indexOf('  async function updateSelection()') : source.indexOf('  function updateSelection()'));
    const copy = source.slice(source.indexOf('  function copySelected()'),source.indexOf("  on('hexview-copy'"));
    vm.runInContext(helper + copy,context);
    return {context,nodes,toasts,clipboard:()=>clipboard,finish:b=>finish(b),click:()=>{active=true;try{return context.copySelected();}finally{active=false;}}};
  }
  test(file + ': legacy button and shortcut copy stay inside the user event',async()=>{
    const s=setup();s.context.prepareLegacyCopy();
    const copying = s.click();
    assert.equal(s.nodes['hexview-copy-status'].textContent,'','the toolbar stays empty while copying');
    await copying;assert.equal(s.clipboard(),'00 80 FF');
    assert.equal(s.nodes['hexview-copy-status'].textContent,'');
    assert.deepEqual(s.toasts,[['已复制 3 字节 HEX','copy-success']]);
  });
  test(file + ': file selection is prepared before copying and stale reads stay disabled',async()=>{
    const s=setup();s.context.sourceFile={};s.context.prepareLegacyCopy();
    assert.equal(s.nodes['hexview-copy'].disabled,true);
    s.finish(new Uint8Array([1,2,3]));await Promise.resolve();
    assert.equal(s.nodes['hexview-copy'].disabled,false);await s.click();assert.equal(s.clipboard(),'01 02 03');
    s.context.prepareLegacyCopy();s.context.selectionToken++;s.finish(new Uint8Array([4,5,6]));await Promise.resolve();
    assert.equal(s.nodes['hexview-copy'].disabled,true);assert.equal(s.clipboard(),'01 02 03');
  });
}
