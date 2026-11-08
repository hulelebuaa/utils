'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
for (const file of ['browser-src/theme.js','public/theme.js']) {
  test(file + ': layout probe detects actual Flex gap and removes its temporary node',()=>{
    const source=fs.readFileSync(file,'utf8');
    const probe=source.slice(source.indexOf('  function detectFlexGap()'),source.indexOf("  document.addEventListener('DOMContentLoaded', detectFlexGap)"));
    for(const height of [2,3]){
      let result, attached=0;
      const document={createElement:()=>({style:{},scrollHeight:height,appendChild:()=>{}}),
        body:{appendChild:()=>attached++,removeChild:()=>attached--},
        documentElement:{classList:{toggle:(name,value)=>{assert.equal(name,'no-flex-gap');result=value;}}}};
      vm.runInNewContext(probe+'detectFlexGap();',{document});
      assert.equal(result,height===2);assert.equal(attached,0);
    }
  });
}
test('all gap declarations have matching legacy Grid aliases, including responsive overrides',()=>{
  for(const file of ['public/style.css','public/theme.css']){
    const css=fs.readFileSync(file,'utf8');
    for(const block of css.match(/\{[^{}]*\}/g)||[]){
      for(const match of block.matchAll(/(?<![\w-])(gap|column-gap|row-gap)\s*:\s*([^;{}]+)/g)){
        const alias=new RegExp('grid-'+match[1]+'\\s*:\\s*'+match[2].trim().replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\s*[;}]');
        assert.match(block,alias,file+': '+match[0]);
      }
    }
  }
});
test('legacy browsers receive valid font weights and centered overlays at each sidebar breakpoint',()=>{
  const css=fs.readFileSync('public/style.css','utf8');
  for(const [weight,fallback] of [['550','600'],['650','700'],['680','700'],['750','700']]) {
    const declarations=css.match(new RegExp('font-weight:\\s*'+weight+';', 'g')) || [];
    assert.ok(declarations.length);
    assert.equal((css.match(new RegExp('font-weight:\\s*'+fallback+';\\s*font-weight:\\s*'+weight+';', 'g')) || []).length,declarations.length);
  }
  for(const [width,half] of [['244','122'],['224','112'],['0','0']])
    assert.match(css,new RegExp('--sidebar-width:\\s*'+width+'px;\\s*--sidebar-half:\\s*'+half+'px;'));
  for(const selector of ['#error-banner','#toast']) {
    const rule=css.match(new RegExp(selector.replace('#','\\#')+'\\s*\\{([^}]*)\\}'));
    assert.ok(rule);assert.match(rule[1],/left:\s*calc\(50% \+ var\(--sidebar-half\)\)/);
  }
});
