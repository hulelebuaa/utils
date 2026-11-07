'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const H=require('../browser-src/hexview');

// Exercise the source and shipped pager without installing development dependencies.
function pager(file,size=0){
  const source=fs.readFileSync(file,'utf8'),nodes={};
  let context;
  function element(){return {
    children:[],dataset:{},attributes:{},style:{setProperty(){}},disabled:false,value:'',
    append(child){this.children.push(child);},
    replaceChildren(fragment){this.children=fragment.children;},
    contains(child){return this.children.includes(child);},
    setAttribute(name,value){this.attributes[name]=value;},
    querySelector(){return this.children.find(child=>child.attributes['aria-current']==='page');},
    focus(){context.document.activeElement=this;}
  };}
  context=vm.createContext({H,bytes:{length:size},page:0,rowWidth:16,rowLimit:16,start:37,length:4,anchor:37,
    $:id=>nodes[id]||(nodes[id]=element()),
    document:{activeElement:null,createElement:element,createDocumentFragment:element},
    on:(id,event,handler)=>{const node=nodes[id]||(nodes[id]=element());node[event]=handler;},renders:[]});
  vm.runInContext('function render(){renders.push(page);renderPagination();}',context);
  vm.runInContext(source.slice(source.indexOf('  function pageCount()'),source.indexOf('  function clearSearch(')),context);
  const begin=source.indexOf("  on('hexview-prev',");
  vm.runInContext(source.slice(begin,source.indexOf("  on('hexview-select',",begin)),context);
  context.renderPagination();
  return {context,nodes,buttons:()=>nodes['hexview-pages'].children,
    jump(value,event='change'){const input=nodes['hexview-page-input'];input.value=value;return input[event]({key:'Enter',preventDefault(){}});},
    click(button){return nodes['hexview-pages'].click({target:{closest:()=>button}});}};
}
for(const file of ['browser-src/hexview-ui.js','public/hexview-ui.js']){
  test(file+': empty and single-page packets disable boundaries and reset the jumper',()=>{
    const p=pager(file);assert.equal(p.nodes['hexview-page-total'].textContent,'共 0 页');
    for(const id of ['hexview-prev','hexview-next','hexview-page-input'])assert.equal(p.nodes[id].disabled,true);
    assert.equal(p.buttons()[0].disabled,true);p.context.goToPage(2);assert.equal(p.context.renders.length,0);
    p.context.bytes.length=20;p.context.renderPagination();assert.equal(p.buttons().length,1);
    assert.equal(p.buttons()[0].attributes['aria-current'],'page');assert.equal(p.nodes['hexview-page-input'].disabled,false);
    p.jump('99');assert.equal(p.nodes['hexview-page-input'].value,'1');assert.equal(p.context.renders.length,0);
  });
  test(file+': numbered pages, arrows and typed jumps keep the byte selection',()=>{
    const p=pager(file,600);p.click(p.buttons()[2]);assert.equal(p.context.page,2);assert.equal(p.nodes['hexview-next'].disabled,true);
    p.nodes['hexview-prev'].click();assert.equal(p.context.page,1);p.nodes['hexview-next'].click();assert.equal(p.context.page,2);
    p.jump('1','keydown');assert.equal(p.context.page,0);assert.equal(p.nodes['hexview-prev'].disabled,true);
    p.jump('999');assert.equal(p.context.page,2);p.jump('0');assert.equal(p.context.page,0);
    assert.deepEqual([p.context.start,p.context.length,p.context.anchor],[37,4,37]);
    for(const value of ['1.5','-1','abc','0x2','9007199254740992']){assert.throws(()=>p.jump(value),/页码必须是整数/);assert.equal(p.nodes['hexview-page-input'].value,'1');}
    p.jump('');assert.equal(p.nodes['hexview-page-input'].value,'1');
  });
  test(file+': large files have bounded page buttons and five-page shortcuts',()=>{
    const p=pager(file,8*1024*1024+3);assert.equal(p.context.pageCount(),32769);assert.equal(p.buttons().length,8);
    p.click(p.buttons().find(b=>b.dataset.direction==='next'));assert.equal(p.context.page,5);assert.equal(p.buttons().length,9);
    p.click(p.buttons().find(b=>b.dataset.direction==='prev'));assert.equal(p.context.page,0);
    p.click(p.buttons().at(-1));assert.equal(p.context.page,32768);assert.equal(p.nodes['hexview-next'].disabled,true);
    p.context.rowLimit=256;p.context.page=0;p.context.renderPagination();assert.equal(p.context.pageCount(),2049);
  });
  test(file+': first, current and last pages remain reachable throughout the collapsed range',()=>{
    const p=pager(file);
    for(let total=1;total<=30;total++)for(let current=1;current<=total;current++){
      p.context.bytes.length=total*256;p.context.page=current-1;p.context.renderPagination();
      const buttons=p.buttons(),numbers=buttons.filter(b=>!b.dataset.direction).map(b=>Number(b.dataset.page));
      assert.equal(numbers[0],1);assert.equal(numbers.at(-1),total);assert.ok(numbers.includes(current));
      assert.equal(new Set(numbers).size,numbers.length);assert.ok(buttons.length<=9);
      assert.equal(buttons.filter(b=>b.attributes['aria-current']==='page').length,1);
    }
  });
  test(file+': keyboard focus follows the active page when page buttons are replaced',()=>{
    const p=pager(file,4096);p.context.document.activeElement=p.buttons()[1];p.click(p.buttons()[1]);
    assert.equal(p.context.document.activeElement.attributes['aria-current'],'page');
    assert.equal(p.context.document.activeElement.dataset.page,'2');
    p.context.bytes.length=0;assert.doesNotThrow(()=>p.context.renderPagination());
  });
}
