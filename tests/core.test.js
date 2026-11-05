'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const C = require('../public/core');
const utf8 = s => new TextEncoder().encode(s);
test('CRC catalogue check values, both implementations',() => {
  for (const p of C.presets) {
    assert.equal(C.crc(utf8('123456789'),p),p.check,p.name + ' table');
    assert.equal(C.crc(utf8('123456789'),p,false),p.check,p.name + ' bitwise');
    assert.equal(C.crc(new Uint8Array(),p),(p.init ^ p.xorout) >>> 0,p.name + ' empty');
  }
});
test('CRC-16/MODBUS protocol frame, serialization is independent of reflection',() => {
  const value = C.crc(C.parseHex('01 03 00 00 00 0A'),C.presets[0]);
  assert.equal(value,0xcdc5);
  assert.equal(C.bytesHex(C.parseHex(C.hex(value,16)).reverse()),'C5 CD');
});
test('Custom reflection combinations and random payloads: table equals bitwise',() => {
  for (const width of [8,16,32]) for (const refin of [false,true]) for (const refout of [false,true]) {
    const p = {width,poly:width === 8 ? 0x31 : width === 16 ? 0x1021 : 0x04c11db7,init:0x57,xorout:0x9b,refin,refout};
    const bytes = Uint8Array.from({length:1025},(_,i) => (i * 37 + 19) & 255);
    assert.equal(C.crc(bytes,p),C.crc(bytes,p,false),JSON.stringify(p));
  }
});
test('HEX parser accepts documented formats and rejects malformed bytes',() => {
  for (const s of ['0123abcd','01 23 AB CD','0x01,0x23,0xAB,0xCD','01:23:AB:CD','01-23-AB-CD']) assert.equal(C.bytesHex(C.parseHex(s)),'01 23 AB CD');
  assert.equal(C.parseHex(' \n ').length,0);
  for (const s of ['1','0x1','00GG','00 0','hello','0x','0x010x02','01;02']) assert.throws(() => C.parseHex(s));
});
test('CRC rejects unsupported width, overflow and reflected polynomial notation',() => {
  for (const change of [{width:64},{poly:0},{poly:0xa0010},{poly:0xa000},{init:65536},{xorout:-1},{refin:1}]) assert.throws(() => C.crc(utf8('abc'),{...C.presets[0],...change}));
});
test('IEEE754: precision, endian, special values, subnormals and byte views',() => {
  assert.equal(C.bytesHex(C.floatEncode('1',32,false)),'3F 80 00 00');
  assert.equal(C.bytesHex(C.floatEncode('1',32,true)),'00 00 80 3F');
  assert.equal(C.bytesHex(C.floatEncode('1',64,false)),'3F F0 00 00 00 00 00 00');
  for (const width of [32,64]) for (const little of [false,true]) for (const value of ['0','-0','1','-0.125','3.1415926','1e-40','Infinity','-Infinity','NaN']) {
    const bytes = C.floatEncode(value,width,little);
    assert.ok(Object.is(C.floatDecode(bytes,width,little),width === 32 ? Math.fround(Number(value)) : Number(value)),value);
    assert.equal(C.floatInfo(bytes,width,little).bits.length,width);
  }
  assert.equal(C.floatInfo(C.parseHex('00 00 00 01'),32,false).kind,'次正规数');
  assert.equal(C.floatInfo(C.floatEncode('-0',32,false),32,false).kind,'零');
  assert.equal(C.floatDecode(C.parseHex('FF 3F 80 00 00').subarray(1),32,false),1);
  for (const value of ['','1abc','0xff','1.2.3']) assert.throws(() => C.floatEncode(value,32,false));
  assert.throws(() => C.floatDecode(new Uint8Array(3),32,false));
});
test('Float batches convert both precisions and byte orders, including IEEE754 edge cases',() => {
  const values = ['0','-0','1','-0.125','3.1415926','1e-40','5e-324','Infinity','-Infinity','NaN','1e400'];
  for (const width of [32,64]) for (const little of [false,true]) {
    const encoded = C.floatBatch(values.join('\r\n'),width,little,'encode');
    const decoded = C.floatBatch(encoded.map(row => row.output).join('\n'),width,little,'decode');
    assert.equal(encoded.length,values.length);
    decoded.forEach((row,index) => {
      const expected = width === 32 ? Math.fround(Number(values[index])) : Number(values[index]);
      assert.equal(row.error,'');
      assert.equal(row.output,Object.is(expected,-0) ? '-0' : String(expected));
    });
  }
  assert.equal(C.floatBatch('1\n-0.125',32,false,'encode')[0].output,'3F 80 00 00');
  assert.equal(C.floatBatch('0x3F,0x80,0x00,0x00\n80000000',32,false,'decode')[1].output,'-0');
});
test('Float batches isolate bad rows, skip blanks and preserve original line numbers',() => {
  const rows = C.floatBatch(' \r\n 1 \r\nnope\r\n\r\n-0\rNaN',32,false,'encode');
  assert.deepEqual(rows.map(row => row.line),[2,3,5,6]);
  assert.equal(rows[0].input,'1'); assert.equal(rows[0].output,'3F 80 00 00');
  assert.match(rows[1].error,/请输入十进制/); assert.equal(rows[1].output,'');
  assert.equal(rows[2].output,'80 00 00 00'); assert.equal(rows[3].error,'');
  const decoded = C.floatBatch('GG\n00 00\n3F800000\n3F8000003F800000',32,false,'decode');
  assert.match(decoded[0].error,/无效字符/); assert.match(decoded[1].error,/恰好 4 个字节/);
  assert.equal(decoded[2].output,'1'); assert.match(decoded[3].error,/恰好 4 个字节/);
  assert.ok(C.floatBatch('bad\ninvalid',32,false,'encode').every(row => row.error));
});
test('Float batches reject empty input, invalid settings and oversized batches',() => {
  assert.throws(() => C.floatBatch(' \n\t',32,false,'encode'),/每行输入/);
  assert.throws(() => C.floatBatch('1',16,false,'encode'),/32 \/ 64/);
  assert.throws(() => C.floatBatch('1',32,false,'other'),/转换方向/);
  assert.equal(C.floatBatch('1\n'.repeat(10000),32,true,'encode').length,10000);
  assert.throws(() => C.floatBatch('1\n'.repeat(10001),32,true,'encode'),/10000 项/);
  assert.throws(() => C.floatBatch('1'.repeat(1048577),32,true,'encode'),/1 Mi 字符/);
});
test('MD5 RFC1321 vectors',() => {
  for (const [input,expected] of [
    ['','d41d8cd98f00b204e9800998ecf8427e'],['a','0cc175b9c0f1b6a831c399e269772661'],['abc','900150983cd24fb0d6963f7d28e17f72'],
    ['message digest','f96b697d7cb7938d525a2f31aaf161d0'],['abcdefghijklmnopqrstuvwxyz','c3fcd3d76192e4007dfb496cca67e13b'],
    ['ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789','d174ab98d277d9f5a5611c2c9f419d9f'],
    ['12345678901234567890123456789012345678901234567890123456789012345678901234567890','57edf4a22be3c955ac49da2e2107b67a']
  ]) assert.equal(new C.MD5().update(utf8(input)).digest(),expected);
});
test('Incremental MD5 against node:crypto across padding, chunk boundaries and multi-MiB payloads',() => {
  for (const length of [0,1,55,56,63,64,65,119,120,127,128,129,1025,2 * 1024 * 1024 + 173]) {
    const bytes = Buffer.alloc(length); for (let i = 0; i < length; i++) bytes[i] = (i * 23 + 93) & 255;
    const expected = crypto.createHash('md5').update(bytes).digest('hex');
    for (const chunk of length > 10000 ? [2 * 1024 * 1024,65537] : [1,7,63,64,65,513]) {
      const md5 = new C.MD5(); for (let i = 0; i < bytes.length; i += chunk) md5.update(bytes.subarray(i,i + chunk));
      assert.equal(md5.digest(),expected,'length=' + length + ' chunk=' + chunk);
      assert.throws(() => md5.update(bytes));
    }
  }
});
test('Base64 RFC4648 vectors, UTF8, binary, URL-safe and Data URL',() => {
  for (const [plain,encoded] of [['',''],['f','Zg=='],['fo','Zm8='],['foo','Zm9v'],['foob','Zm9vYg=='],['fooba','Zm9vYmE='],['foobar','Zm9vYmFy']]) {
    assert.equal(C.encodeBase64(utf8(plain)),encoded); assert.deepEqual(C.decodeBase64(encoded),utf8(plain));
  }
  const input = utf8('你好 👩‍💻\n'); assert.deepEqual(C.decodeBase64(C.encodeBase64(input)),input);
  const bytes = Uint8Array.from({length:256},(_,i) => i);
  assert.equal(C.encodeBase64(bytes),Buffer.from(bytes).toString('base64'));
  assert.deepEqual(C.decodeBase64(C.encodeBase64(bytes,true),true),bytes);
  assert.equal(C.encodeBase64(C.parseHex('FB FF'),true),'-_8');
  assert.deepEqual(C.decodeBase64('data:application/octet-stream;base64,AP8='),C.parseHex('00 FF'));
  assert.deepEqual(C.decodeBase64(' Zm9v\n'),utf8('foo'));
  for (const value of ['Z','Zg=','Zm9v====','Zg===','Zm=v','Zh==','Zg!!','data:text/plain,abc','-_8=']) assert.throws(() => C.decodeBase64(value));
});
test('Integer conversion preserves 64 bit precision and signed bit patterns',() => {
  assert.equal(C.integerConvert('18446744073709551615',10,64,false,true).hex,'FFFFFFFFFFFFFFFF');
  assert.equal(C.integerConvert('FFFFFFFFFFFFFFFF',16,64,true,true).decimal,'-1');
  assert.equal(C.integerConvert('-9223372036854775808',10,64,true,false).hex,'8000000000000000');
  assert.equal(C.bytesHex(C.integerConvert('305419896',10,32,false,true).bytes),'78 56 34 12');
  for (const [input,base,width,signed] of [['256',10,8,false],['128',10,8,true],['-129',10,8,true],['-1',10,8,false],['FF',10,8,false],['18446744073709551616',10,64,false]]) assert.throws(() => C.integerConvert(input,base,width,signed,false));
});
test('Checksum overflow and empty input',() => {
  assert.deepEqual(C.checksums(C.parseHex('FF 02 03')),{sum8:4,sum16:260,sum32:260,xor8:254,lrc:252});
  assert.deepEqual(C.checksums(new Uint8Array()),{sum8:0,sum16:0,sum32:0,xor8:0,lrc:0});
});
test('C generator rejects invalid identifiers and handles all reflection combinations',() => {
  for (const name of ['a-b','123a','while','static','_private','main','uint32_t','size_t','UINT32_C','NULL','int_fast16_t']) assert.throws(() => C.generateC(C.presets[0],true,name));
  assert.match(C.generateC(C.presets[0],true,'modbus_crc'),/static const uint32_t modbus_crc_table\[256\]/);
  assert.doesNotMatch(C.generateC(C.presets[0],false),/\[256\]/);
});
