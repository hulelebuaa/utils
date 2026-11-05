const test=require('node:test'),assert=require('node:assert/strict'),U=require('../browser-src/utilities');
test('text pipeline normalizes lines, deduplicates after case conversion and bounds output',()=>{
 const r=U.text(' A\r\na\r\n\r\nb ',{trim:true,empty:true,unique:true,case:'lower',sort:'desc',prefix:'[',suffix:']'});assert.equal(r.output,'[b]\n[a]');assert.equal(r.before,4);assert.equal(r.after,2);assert.equal(U.text('',{}).after,0);assert.throws(()=>U.text('a\n'.repeat(1000),{prefix:'x'.repeat(2000)}));
});
test('batch scaling preserves lines and reports individual invalid values',()=>{assert.equal(U.scale('0\n400\n\nabc',{factor:'.1',offset:'-40'}),'-40\n0\n\n第 4 行：请输入有效十进制数，支持科学计数法。');assert.equal(U.scale('0',{factor:'.1',offset:'-40',reverse:true}),'400');assert.throws(()=>U.scale('1',{factor:'0',offset:'0',reverse:true}));});
test('fixed point signed limits, complement and quantization',()=>{const o={bits:16,frac:8,signed:true};const r=U.fixed('-.125',o);assert.equal(r.hex,'0xFFE0');assert.equal(r.value,-.125);assert.equal(U.fixed('65504',{...o,decode:true}).value,-.125);assert.equal(U.fixed('-128',o).hex,'0x8000');assert.throws(()=>U.fixed('128',o));assert.throws(()=>U.fixed('1',{...o,frac:16}));assert.equal(U.fixed('0.1',o).error,0.1015625-.1);assert.equal(U.fixed('4294967295',{bits:32,frac:0,signed:false,decode:true}).value,4294967295);});
test('IPv4 subnet handles masks, high addresses, /0, /31, /32 and rejects noncontiguous masks',()=>{let r=U.subnet('192.168.1.100','255.255.255.0','192.168.2.1');assert.equal(r.CIDR,'192.168.1.0/24');assert.equal(r['广播地址'],'192.168.1.255');assert.equal(r['可用地址数'],254);assert.equal(r['同网段判断'],'不同网段');r=U.subnet('255.255.255.255/0','','');assert.equal(r['地址总数'],4294967296);assert.equal(U.subnet('10.0.0.1/31','','')['首个可用地址'],'10.0.0.0');assert.equal(U.subnet('10.0.0.1/32','','')['可用地址数'],1);for(const s of ['1.2.3.256','1.2.3','1e2.0.0.1'])assert.throws(()=>U.subnet(s,'24',''));assert.throws(()=>U.subnet('1.2.3.4','255.0.255.0',''));});
test('statistics reference values, linear interpolation, invalid data, extreme range',()=>{const r=U.stats('1,2;3\n4，5','95');assert.equal(r['均值'],3);assert.equal(r['中位数'],3);assert.ok(Math.abs(r['总体标准差']-Math.sqrt(2))<1e-12);assert.ok(Math.abs(r['样本标准差']-Math.sqrt(2.5))<1e-12);assert.equal(r.P95,4.8);assert.equal(U.stats('7','0')['样本标准差'],'至少需要 2 个数据');assert.equal(U.stats('-1e308 1e308','50')['均值'],0);assert.equal(U.stats('1e308 1e308','50')['总体标准差'],0);assert.throws(()=>U.stats('1 bad 3','50'));assert.throws(()=>U.stats('1','101'));assert.throws(()=>U.stats('','50'));});
test('hex scaling accepts optional prefix, signs and case, preserves decimal factors and rejects precision loss',()=>{
 const o={factor:'.1',offset:'-40',radix:'hex'};
 assert.equal(U.scale('0x0190\n0190\n0X04e2\n\n-FF\n+0xA',o),'0\n0\n85\n\n-65.5\n-39');
 assert.equal(U.scale('FFFF',{...o,factor:'1',offset:'0'}),'65535');
 assert.equal(U.scale('0x10',{...o,reverse:true}),'560');
 assert.equal(U.scale('1FFFFFFFFFFFFF',{...o,factor:'1',offset:'0'}),'9007199254740991');
 for(const s of ['0x','12GG','01 90','1.5','20000000000000','-20000000000000'])assert.match(U.scale(s,o),/^第 1 行：/);
 assert.match(U.scale('FF',{factor:'1',offset:'0'}),/^第 1 行：/);
});
test('hex fixed point decodes width-specific complement, handles unsigned and rejects out-of-range codes',()=>{
 const o={bits:16,frac:8,signed:true,decode:true,radix:'hex'};
 assert.equal(U.fixed('0xFFE0',o).value,-.125);
 assert.equal(U.fixed('8000',o).value,-128);
 assert.equal(U.fixed('FFFF',{...o,signed:false}).value,255.99609375);
 assert.equal(U.fixed('FFFFFFFF',{...o,bits:32,frac:0}).value,-1);
 for(const s of ['10000','-1','0xGG'])assert.throws(()=>U.fixed(s,o));
});
