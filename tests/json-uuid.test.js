'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const C = require('../public/core');
test('JSON formatting and minification preserve large numbers, key order, escapes and duplicate keys',() => {
  const raw = '{"2":18446744073709551615,"1":-0,"x":1.2300e+400,"s":"\\u4f60\\u597d \\" \\\\ \\n","x":null,"a":[true,false,{},[]]}';
  const result = C.formatJSON(raw);
  assert.equal(result.type,'Object'); assert.equal(result.maxDepth,3);
  assert.ok(result.text.includes('18446744073709551615'));
  assert.ok(result.text.includes('1.2300e+400'));
  assert.ok(result.text.indexOf('"2"') < result.text.indexOf('"1"'));
  assert.equal(C.formatJSON(result.text,'  ',true).text,raw);
  assert.doesNotThrow(() => JSON.parse(result.text));
});
test('JSON formats nested arrays and empty containers with selected indentation',() => {
  assert.equal(C.formatJSON('{"a":[1,{}],"b":[]}').text,'{\n  "a": [\n    1,\n    {}\n  ],\n  "b": []\n}');
  assert.equal(C.formatJSON('{"a":1}','\t').text,'{\n\t"a": 1\n}');
  assert.equal(C.formatJSON('{"a":1}','    ').text,'{\n    "a": 1\n}');
  assert.equal(C.formatJSON('[]').text,'[]'); assert.equal(C.formatJSON('{}').text,'{}');
  for (const raw of ['null','true','false','0','-0','1e+10','"hello world"','""']) assert.equal(C.formatJSON('  '+raw+'\n').text,raw);
});
test('JSON rejects malformed syntax, non-JSON extensions, excess size and depth',() => {
  for (const raw of ['', '{a:1}', '{"a":1,}', '[1,]', '// comment\n{}', 'undefined','NaN','01','1 2','{"x":"bad\nstring"}']) assert.throws(() => C.formatJSON(raw));
  assert.throws(() => C.formatJSON(' '.repeat(2 * 1024 * 1024 + 1)));
  assert.doesNotThrow(() => C.formatJSON('['.repeat(256)+'0'+']'.repeat(256)));
  assert.throws(() => C.formatJSON('['.repeat(257)+'0'+']'.repeat(257)));
  assert.throws(() => C.formatJSON('{}','wrong'));
});
test('UUID v4 sets version/variant and preserves remaining bits without mutating entropy',() => {
  assert.equal(C.uuidV4(new Uint8Array(16)),'00000000-0000-4000-8000-000000000000');
  const bytes = new Uint8Array(16).fill(255), original = new Uint8Array(bytes);
  assert.equal(C.uuidV4(bytes),'ffffffff-ffff-4fff-bfff-ffffffffffff'); assert.deepEqual(bytes,original);
  assert.throws(() => C.uuidV4(new Uint8Array(15))); assert.throws(() => C.uuidV4([]));
});
test('UUID v4 random batches have standard version, variant and no duplicate values in test batch',() => {
  const values = Array.from({length:1000},() => C.uuidV4(new Uint8Array(crypto.randomBytes(16))));
  for (const value of values) assert.match(value,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(new Set(values).size,1000);
});
