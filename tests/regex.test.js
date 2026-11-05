'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {runRegex} = require('../public/core');
test('Regex matching returns positions, numbered/named groups and optional indices',() => {
  const result = runRegex({pattern:'(?<key>[a-z]+)=(\\d+)',flags:'gd',text:'a=12 b=34'});
  assert.equal(result.count,2);
  assert.deepEqual(result.matches[0],{text:'a=12',start:0,end:4,groups:['a','12'],named:{key:'a'},indices:[[0,4],[0,1],[2,4]]});
  assert.equal(result.matches[1].start,5);
  assert.equal(runRegex({pattern:'a',flags:'i',text:'AaA'}).count,1);
  assert.equal(runRegex({pattern:'a',flags:'gi',text:'AaA'}).count,3);
  assert.equal(runRegex({pattern:'^x$',flags:'gm',text:'x\nx'}).count,2);
  assert.equal(runRegex({pattern:'a.b',flags:'s',text:'a\nb'}).count,1);
});
test('Regex zero-width matches terminate with correct Unicode code point advance',() => {
  assert.deepEqual(runRegex({pattern:'(?:)',flags:'gu',text:'😀a'}).matches.map(m=>m.start),[0,2,3]);
  assert.deepEqual(runRegex({pattern:'(?:)',flags:'g',text:'😀a'}).matches.map(m=>m.start),[0,1,2,3]);
  const result = runRegex({pattern:'a',text:'a'.repeat(1001)});
  assert.equal(result.count,1000); assert.equal(result.truncated,true);
});
test('Regex replacement follows JavaScript template semantics, including named/unmatched/two-digit groups',() => {
  const patterns = ['(?<a>a)(b)?','(a)(b)?','(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)','(?:)','^|$'];
  const templates = ['$&','$1:$2:$<a>','$$$&$`$\'','$01|$00|$10|$11|$99|$0','$<unknown>'];
  for (const pattern of patterns) for (const replacement of templates) for (const flags of ['','g','gu']) {
    const text = 'abc abcdefghij 😀 a';
    assert.equal(runRegex({pattern,flags,text,replacement,action:'replace'}).output,text.replace(new RegExp(pattern,flags),replacement),JSON.stringify({pattern,replacement,flags}));
  }
});
test('Regex split, literal escape and malformed input handling',() => {
  assert.equal(runRegex({pattern:'[,;]\\s*',text:'a, b;c',action:'split'}).output,JSON.stringify(['a','b','c'],null,2));
  const literal = 'a.b[c](d)+?^$|/\\{x}';
  const escaped = runRegex({action:'escape',text:literal}).output;
  assert.ok(new RegExp('^'+escaped+'$').test(literal));
  for (const input of [{pattern:'['},{pattern:'a',flags:'gg'},{pattern:'a',flags:'z'},{text:'x'.repeat(262145)}]) assert.throws(()=>runRegex(input));
  assert.throws(()=>runRegex({pattern:'',flags:'g',text:'a'.repeat(1001),action:'replace'}));
  assert.throws(()=>runRegex({pattern:'$',flags:'',text:'a'.repeat(262144),replacement:'$`'.repeat(100),action:'replace'}));
});
