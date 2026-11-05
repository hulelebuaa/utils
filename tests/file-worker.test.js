const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),C=require('../browser-src/core');
async function job(file,mode,p=C.presets[0]) {
  let result;
  const ctx={TextDecoder,Uint8Array,Blob,DevCore:C,importScripts:()=>{},postMessage:data=>{if(data.progress===undefined)result=data;}};ctx.self=ctx;
  vm.runInNewContext(fs.readFileSync('browser-src/file-worker.js','utf8'),ctx);
  await ctx.onmessage({data:{file,mode,p}});return result;
}
test('Pi inputs encode with correct precision and sign in both byte orders',()=>{
  for(const width of [32,64])for(const le of [true,false]){
    const rows=C.floatBatch('Pi\npi\n+PI\nπ\n-Pi\n-π',width,le,'encode');
    rows.forEach((r,i)=>{assert.equal(r.error,'');assert.equal(r.output,C.bytesHex(C.floatEncode(i<4?Math.PI:-Math.PI,width,le)));});
  }
});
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
