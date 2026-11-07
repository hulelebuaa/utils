const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),C=require('../browser-src/core');
async function job(file,mode,p=C.presets[0],source='browser-src/file-worker.js') {
  let result;
  const ctx=vm.createContext({TextDecoder,Uint8Array,Blob,DevCore:C,importScripts:()=>{},postMessage:data=>{if(data.progress===undefined)result=data;}});ctx.self=ctx;
  vm.runInContext(fs.readFileSync(source.replace('file-worker.js','file-processing.js'),'utf8'),ctx);
  vm.runInContext(fs.readFileSync(source,'utf8'),ctx);
  await ctx.onmessage({data:{file,mode,p}});return result;
}
test('Pi inputs encode with correct precision and sign in both byte orders',()=>{
  for(const width of [32,64])for(const le of [true,false]){
    const rows=C.floatBatch('Pi\npi\n+PI\nπ\n-Pi\n-π',width,le,'encode');
    rows.forEach((r,i)=>{assert.equal(r.error,'');assert.equal(r.output,C.bytesHex(C.floatEncode(i<4?Math.PI:-Math.PI,width,le)));});
  }
});
for(const source of ['browser-src/file-worker.js','public/file-worker.js']) {
  test(source+': binary CRC streams raw bytes across chunks for every preset and reflection combination',async()=>{
    const bytes=Uint8Array.from({length:262144*2+17},(_,i)=>(i*73+255)%256),reads=[];
    const blob=new Blob([bytes]),file={size:blob.size,slice:(from,to)=>{reads.push([from,to]);return blob.slice(from,to);}};
    for(const p of [...C.presets,...[false,true].flatMap(refin=>[false,true].map(refout=>({...C.presets[2],refin,refout})))]){
      const r=await job(file,'crc-binary',p,source);
      assert.equal(r.error,undefined);assert.equal(r.count,bytes.length);assert.equal(r.crc,C.crc(bytes,p),p.name);assert.deepEqual({...r.sums},C.checksums(bytes));
    }
    assert.ok(reads.length>1);assert.ok(reads.every(([from,to])=>to-from<=262144));
  });
  test(source+': binary input preserves ASCII HEX, BOM, invalid UTF-8 and empty files',async()=>{
    for(const bytes of [new TextEncoder().encode('31 32'),new Uint8Array([239,187,191,0,255,192,128,13,10]),new Uint8Array()]){
      const r=await job(new Blob([bytes]),'crc-binary',C.presets[0],source);
      assert.equal(r.error,undefined);assert.equal(r.crc,C.crc(bytes,C.presets[0]));assert.equal(r.count,bytes.length);assert.deepEqual({...r.sums},C.checksums(bytes));
    }
    const file=new Blob(['31 32']);
    assert.equal((await job(file,'crc',C.presets[0],source)).crc,C.crc(C.parseHex('31 32'),C.presets[0]));
    assert.notEqual((await job(file,'crc-binary',C.presets[0],source)).crc,(await job(file,'crc',C.presets[0],source)).crc);
  });
  test(source+': HEX conversion reports encoding failures and locates invalid characters across chunks',async()=>{
    const encoding=await job(new Blob([new Uint8Array([0xff,0x80])]),'to-bin',null,source);
    assert.match(encoding.error,/第 1–2 字节.*UTF-8/);
    const invalid=await job(new Blob([' '.repeat(262143)+'\r\n00 G1']),'to-bin',null,source);
    assert.match(invalid.error,/第 2 行、第 4 列.*"G"/);
    assert.equal(invalid.blob,undefined);
    assert.match((await job(new Blob(['00 0']),'to-bin',null,source)).error,/文件末尾.*不完整/);
    assert.match((await job(new Blob([':1000000000']),'to-bin',null,source)).error,/不支持 Intel HEX/);
  });
}
test('streaming CRC agrees with every catalogue and reflection combination across chunk boundaries',async()=>{
  const bytes=Uint8Array.from({length:140000},(_,i)=>i%256),file=new Blob([C.bytesHex(bytes)]);
  for(const p of [...C.presets,...[false,true].flatMap(refin=>[false,true].map(refout=>({...C.presets[2],refin,refout})))]){
    const r=await job(file,'crc',p);assert.equal(r.error,undefined);assert.equal(r.count,bytes.length);assert.equal(r.crc,C.crc(bytes,p),p.name);assert.deepEqual({...r.sums},C.checksums(bytes));
  }
});
test('HEX file conversion roundtrip exceeds former size limit and handles split 0x prefixes',async()=>{
  const text=' '.repeat(262143)+'0x00 01,FF:'+ 'AB'.repeat(2200000);
  const bin=await job(new Blob([text]),'to-bin');assert.equal(bin.error,undefined);assert.equal(bin.count,2200003);
  const encoded=await job(bin.blob,'to-hex');assert.equal(encoded.error,undefined);
  const actual=C.parseHex(await encoded.blob.text());assert.deepEqual(actual,new Uint8Array(await bin.blob.arrayBuffer()));
});
test('file parser rejects invalid, odd, unsupported and empty HEX without partial downloads',async()=>{
  for(const text of ['',' ','0x','0x 00','0','00 0','GG',':1000000000','00\uFFFD']){
    const result=await job(new Blob([text]),'to-bin');assert.ok(result.error,text);assert.equal(result.blob,undefined);
  }
  const r=await job(new Blob(['\uFEFF0x00,12:AB-CD\nff']),'to-bin');assert.equal(r.error,undefined);assert.deepEqual(Array.from(new Uint8Array(await r.blob.arrayBuffer())),[0,18,171,205,255]);
});
