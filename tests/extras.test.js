'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const C = require('../public/core');
const X = require('../public/extras');
const utf8 = text=>new TextEncoder().encode(text);
test('Text encoding round trips preserve Unicode, quotes, backslashes and control characters',()=>{
  const text='你好 👋\n"\\ <a id=\'x\'>& value\t';
  for (const pair of [['unicode-encode','unicode-decode'],['json-encode','json-decode'],['html-encode','html-decode'],['utf8-encode','utf8-decode']]) assert.equal(X.textConvert(X.textConvert(text,pair[0]),pair[1]),text,pair[0]);
  assert.equal(X.textConvert('\\u{1F600} \\u4f60\\u597d','unicode-decode'),'😀 你好');
  assert.equal(X.textConvert('&#x1f600; &#20320; &amp;lt;','html-decode'),'😀 你 &lt;');
  assert.equal(X.textConvert('&unknown;','html-decode'),'&unknown;');
});
test('Text conversion rejects malformed UTF8, JSON type and Unicode escapes',()=>{
  for (const [text,action] of [['FF','utf8-decode'],['\\uXYZ1','unicode-decode'],['\\u{110000}','unicode-decode'],['{}','json-decode'],['"bad\nvalue"','json-decode'],['&#xD800;','html-decode']]) assert.throws(()=>X.textConvert(text,action));
  assert.throws(()=>X.textConvert('x'.repeat(262145),'json-encode'));
});
test('URL component and form rules distinguish literal plus from spaces',()=>{
  const text='你好 world + /?&=';
  for (const pair of [['component-encode','component-decode'],['form-encode','form-decode'],['uri-encode','uri-decode']]) assert.equal(X.urlConvert(X.urlConvert(text,pair[0]),pair[1]),text);
  assert.equal(X.urlConvert('a+b%2Bc','component-decode'),'a+b+c');
  assert.equal(X.urlConvert('a+b%2Bc','form-decode'),'a b+c');
  for (const value of ['%','%ZZ','%FF']) assert.throws(()=>X.urlConvert(value,'component-decode'));
  assert.throws(()=>X.urlConvert('\ud800','component-encode'));
});
test('URL query parse/build preserves duplicate keys, empty values and prototype-like names',()=>{
  const pairs=[['q','你好 world'],['tag','a'],['tag','b'],['',''],['__proto__','ok']];
  const query=X.urlConvert(JSON.stringify(pairs),'build-query');
  assert.deepEqual(JSON.parse(X.urlConvert(query,'query')),pairs);
  const parsed=JSON.parse(X.urlConvert('https://example.com:8443/a?q=a+value&tag=a&tag=b#x','parse'));
  assert.equal(parsed.hostname,'example.com'); assert.equal(parsed.port,'8443'); assert.deepEqual(parsed.query,[['q','a value'],['tag','a'],['tag','b']]);
  assert.throws(()=>X.urlConvert('javascript:alert(1)','parse'));
  assert.throws(()=>X.urlConvert('{"q":1}','build-query'));
  assert.throws(()=>X.urlConvert('[["q",1]]','build-query'));
});
const jwt=(header,payload,sig='')=>C.encodeBase64(utf8(JSON.stringify(header)),true)+'.'+C.encodeBase64(utf8(JSON.stringify(payload)),true)+'.'+sig;
test('JWT decodes claims locally and never claims signature verification',()=>{
  const token=jwt({alg:'none',typ:'JWT'},{sub:'你好',iat:100,nbf:200,exp:300});
  const result=X.decodeJWT('Bearer '+token,250000);
  assert.equal(result.verified,false); assert.equal(result.algorithm,'none'); assert.equal(result.signatureBytes,0);
  assert.equal(JSON.parse(result.payload).sub,'你好');
  assert.equal(result.claims.find(c=>c.name==='exp').state,'尚未过期');
  assert.equal(X.decodeJWT(token,300000).claims.find(c=>c.name==='exp').state,'已过期');
  assert.equal(X.decodeJWT(token,199999).claims.find(c=>c.name==='nbf').state,'尚未生效');
  const signed=jwt({alg:'HS256'},{exp:'not-a-number'},C.encodeBase64(utf8('fake-signature'),true));
  assert.equal(X.decodeJWT(signed).verified,false);
  assert.equal(X.decodeJWT(signed).claims[0].utc,'无效 NumericDate');
});
test('JWT preserves large numeric payload lexemes and rejects malformed token structures',()=>{
  const payload='{"serial":18446744073709551615}';
  const token=C.encodeBase64(utf8('{"alg":"none"}'),true)+'.'+C.encodeBase64(utf8(payload),true)+'.';
  assert.match(X.decodeJWT(token).payload,/18446744073709551615/);
  for (const value of ['a.b.c.d.e','a.b.c',jwt({alg:'none'},[]),jwt({alg:'HS256'},{}),jwt({alg:'none'},{},'YQ'),jwt({alg:'none',b64:false},{})]) assert.throws(()=>X.decodeJWT(value));
});
test('Line diff supports additions, deletions, repeats, final newline and whitespace mode',()=>{
  const r=X.diffLines('a\nb\nc','a\nx\nc\nd');
  assert.equal(r.added,2);assert.equal(r.removed,1);assert.equal(r.equal,2);
  assert.equal(X.diffLines('a\r\nb','a\nb').removed,0);
  assert.equal(X.diffLines(' a \nb','a\nb',true).removed,0);
  assert.equal(X.diffLines('a b','ab',true).removed,1);
  assert.equal(X.diffLines('a','a\n').added,1);
  assert.deepEqual(X.diffLines('',''),{rows:[],added:0,removed:0,equal:0});
  for (const [left,right] of [['a\na\nb','a\nb\na'],['x',''],['','x'],['a\nb','b\na'],['😀\na','😀\nb']]) {
    const {rows}=X.diffLines(left,right);
    assert.equal(rows.filter(r=>r.type!=='add').map(r=>r.left).join('\n'),left);
    assert.equal(rows.filter(r=>r.type!=='remove').map(r=>r.right).join('\n'),right);
  }
  assert.throws(()=>X.diffLines('a\n'.repeat(1501),''));
});
test('SHA256 standard vectors and padding/chunk boundaries match node:crypto',()=>{
  for (const [text,hash] of [['','e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],['abc','ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad']]) assert.equal(new X.SHA256().update(utf8(text)).digest(),hash);
  for (const length of [1,55,56,63,64,65,119,120,127,128,129,1025,2*1024*1024+173]) {
    const bytes=Buffer.alloc(length);for(let i=0;i<length;i++) bytes[i]=(i*23+93)&255;
    const expected=crypto.createHash('sha256').update(bytes).digest('hex');
    for (const chunk of length>10000 ? [65537,2*1024*1024] : [1,7,63,64,65,513]) {
      const hash=new X.SHA256(); for(let i=0;i<length;i+=chunk) hash.update(bytes.subarray(i,i+chunk));
      assert.equal(hash.digest(),expected,'length '+length+' chunk '+chunk);assert.throws(()=>hash.update(bytes));assert.throws(()=>hash.digest());
    }
  }
});
