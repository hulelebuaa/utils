const test=require('node:test'),assert=require('node:assert/strict'),H=require('../browser-src/hexview');
test('HEX parsing shares byte syntax, rejects invalid, empty and oversized input',()=>{
 assert.deepEqual(Array.from(H.parse('0x0000,80:3f-FF\nFF')),[0,0,128,63,255,255]);
 for(const s of ['','0x0','GG','00000000: 00 |.|'])assert.throws(()=>H.parse(s));
 assert.throws(()=>H.parse('00'.repeat(H.MAX_BYTES+1)));
});
test('offsets and ranges accept decimal/HEX and reject partial or out-of-bounds values',()=>{
 assert.equal(H.offset('0x100'),256);assert.equal(H.offset('010'),10);
 const bytes=new Uint8Array(600);assert.deepEqual(H.range(bytes,'0xFF','2'),{start:255,length:2,end:256});
 for(const [start,length] of [['600','1'],['0','0'],['-1','1'],['599','2'],['1abc','1'],['0','1.5']])assert.throws(()=>H.range(bytes,start,length));
});
test('integer byte order, complement and 64-bit precision',()=>{
 const bytes=H.parse('FF FF FF FF FF FF FF FF'),r=H.inspect(bytes,0,8,true);
 assert.equal(r.Uint64,'18446744073709551615');assert.equal(r.Int64,'-1');assert.equal(r.Int32,'-1');
 const b=H.parse('01 02 03 04 05 06 07 08');assert.equal(H.inspect(b,0,8,false).Uint64,'72623859790382856');assert.equal(H.inspect(b,0,8,true).Uint16,'513');
 assert.equal(H.inspect(b,1,1,false).Uint8,'2');assert.equal(H.inspect(b,1,1,false).Uint16,'需至少 2 字节');
});
test('IEEE754 float byte order, special values and negative zero',()=>{
 assert.equal(H.inspect(H.parse('00 00 80 3F'),0,4,true).Float32,'1');assert.equal(H.inspect(H.parse('3F F0 00 00 00 00 00 00'),0,8,false).Float64,'1');
 assert.equal(H.inspect(H.parse('00 00 00 80'),0,4,true).Float32,'-0');assert.equal(H.inspect(H.parse('00 00 80 7F'),0,4,true).Float32,'Infinity');assert.equal(H.inspect(H.parse('00 00 C0 7F'),0,4,true).Float32,'NaN');
});
test('text is inert, UTF8 is strict and previews are bounded',()=>{
 const b=new TextEncoder().encode('<script>你好</script>');assert.equal(H.inspect(b,0,b.length,true)['UTF-8'],'<script>你好</script>');
 assert.match(H.inspect(H.parse('FF 00'),0,2,true)['UTF-8'],/不是有效 UTF-8/);assert.equal(H.ascii(H.parse('00 20 41 7E 7F')),'. A~.');
 const many=new Uint8Array(5000).fill(65),r=H.inspect(many,0,many.length,true);assert.equal(r['UTF-8'].length,4096);assert.match(r['文本预览'],/4096/);
});
test('sequence search counts overlapping matches and marks every matching byte',()=>{
 const r=H.search(H.parse('AA AA AA AA BB AA AA'),'AA AA');assert.deepEqual(Array.from(r.offsets),[0,1,2,5]);assert.equal(r.length,2);
 assert.equal(H.isMatch(3,r.offsets,r.length),true);assert.equal(H.isMatch(4,r.offsets,r.length),false);assert.equal(H.isMatch(6,r.offsets,r.length),true);
 assert.equal(H.search(H.parse('00 01'),'FF').offsets.length,0);assert.equal(H.search(H.parse('00'),'00 01').offsets.length,0);
 assert.throws(()=>H.search(H.parse('00'),''));assert.throws(()=>H.search(H.parse('00'),'0G'));assert.throws(()=>H.search(H.parse('00'),'AA'.repeat(4097)));
});
test('search finds boundary-spanning sequences and handles repetitive input without truncating count',()=>{
 const b=new Uint8Array(100000).fill(170),r=H.search(b,'AA AA AA');assert.equal(r.offsets.length,99998);assert.equal(r.offsets[99997],99997);
 const data=new Uint8Array(520);data.set([0xAB,0xCD,0xEF],255);assert.deepEqual(Array.from(H.search(data,'AB CD EF').offsets),[255]);
});
test('page capacity combines independent row width and row limit without rounding',()=>{
 assert.equal(H.pageSize(16,16),256);assert.equal(H.pageSize(10,3),30);assert.equal(H.pageSize(256,256),65536);assert.equal(H.pageSize(1,1),1);
 for(const [w,r] of [[0,16],[16,0],[257,16],[16,257],[16,1.5],[NaN,1]])assert.throws(()=>H.pageSize(w,r));
});
