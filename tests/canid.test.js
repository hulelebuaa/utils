'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const CAN = require('../public/canid');

test('CAN ID: independent bit-position vectors match the requested low-to-high layout',() => {
  const zero = CAN.decode('0');
  assert.deepEqual([zero.pf,zero.af,zero.sa,zero.da,zero.packet],[0,0,0,0,0]);
  assert.equal(zero.binary,'0'.repeat(29)); assert.equal(zero.hex,'0x00000000');
  const max = CAN.decode('1FFFFFFF');
  assert.deepEqual([max.pf,max.af,max.sa,max.da,max.packet],[16383,1,63,63,3]);
  assert.equal(max.decimal,'536870911'); assert.equal(max.binary,'1'.repeat(29));
  for (let bit = 0; bit < 29; bit++) {
    const decoded = CAN.decode(2 ** bit);
    const expected = {pf:0,af:0,sa:0,da:0,packet:0};
    if (bit < 14) expected.pf = 2 ** bit;
    else if (bit === 14) expected.af = 1;
    else if (bit < 21) expected.sa = 2 ** (bit - 15);
    else if (bit < 27) expected.da = 2 ** (bit - 21);
    else expected.packet = 2 ** (bit - 27);
    for (const [key,value] of Object.entries(expected)) assert.equal(decoded[key],value,'bit ' + bit + ': ' + key);
    assert.equal(CAN.encode(expected).id,2 ** bit);
  }
  const example = CAN.decode('0x0840C123');
  assert.deepEqual([example.pf,example.af,example.sa,example.da,example.packet],[291,1,1,2,1]);
  assert.equal(example.decimal,'138461475');
});

test('CAN ID: radix selection, explicit prefixes, all AF and packet meanings',() => {
  assert.equal(CAN.decode('10').id,16);
  assert.equal(CAN.decode('10',10).id,10);
  assert.equal(CAN.decode('10',2).id,2);
  assert.equal(CAN.decode('0X0840c123',2).id,138461475);
  assert.equal(CAN.decode(' 0B10 ',16).id,2);
  assert.equal(CAN.decode('00010',10).id,10);
  const source = {pf:'0x123',af:'0b1',sa:'0x3f',da:'0b101010'};
  for (const [packet,bits,label] of [[0,'00','单包'],[1,'01','多包首包'],[2,'10','多包的中间包'],[3,'11','多包的尾包']]) {
    for (const input of [packet,String(packet),bits,'0b' + bits,'0x' + packet]) {
      const encoded = CAN.encode({...source,packet:input});
      assert.equal(encoded.packet,packet); assert.equal(encoded.pf,291); assert.equal(encoded.af,1); assert.equal(encoded.sa,63); assert.equal(encoded.da,42);
      assert.equal(CAN.packetLabels[encoded.packet],label);
    }
  }
  assert.deepEqual(CAN.ackLabels,['需要应答','不需要应答']);
  assert.equal(CAN.encode({pf:16383,af:1,sa:63,da:63,packet:3}).hex,'0x1FFFFFFF');
});

test('CAN ID: full-range samples match an independent BigInt encoding and round trip',() => {
  for (let index = 0; index < 4096; index++) {
    const id = (index * 1301081 + 76543) % 0x20000000;
    const decoded = CAN.decode(id);
    const expected = BigInt(decoded.pf) | BigInt(decoded.af) << 14n | BigInt(decoded.sa) << 15n | BigInt(decoded.da) << 21n | BigInt(decoded.packet) << 27n;
    assert.equal(BigInt(id),expected);
    assert.equal(CAN.encode(decoded).id,id);
    assert.equal(CAN.decode(decoded.hex).id,id);
    assert.equal(CAN.decode(decoded.decimal,10).id,id);
    assert.equal(CAN.decode(decoded.binary,2).id,id);
  }
});

test('CAN ID: reject overflow, invalid unsigned integers and field spillover',() => {
  for (const input of ['', ' ', '-1', '+1', '0x', '0b', '0b2', '0o7', '1.5', '12 34', '0x20000000', 'FFFFFFFF', null, undefined, true, [], {}, Infinity, NaN, -1, 1.5, 0x20000000]) assert.throws(() => CAN.decode(input),String(input));
  for (const input of ['1e3','12abc','0.0','536870912','9007199254740993']) assert.throws(() => CAN.decode(input,10));
  assert.throws(() => CAN.decode('102',2)); assert.throws(() => CAN.decode('10',8));
  const valid = {pf:0,af:0,sa:0,da:0,packet:0};
  for (const [key,limit] of [['pf',16383],['af',1],['sa',63],['da',63],['packet',3]]) {
    for (const value of [limit + 1,-1,'',null,true,'1.1','-0','0x' + (limit + 1).toString(16)]) assert.throws(() => CAN.encode({...valid,[key]:value}),key + '=' + value);
    const missing = {...valid}; delete missing[key]; assert.throws(() => CAN.encode(missing));
  }
  for (const value of [null,undefined,{},[]]) assert.throws(() => CAN.encode(value));
});

test('CAN ID batch: both directions, separators, CR/LF, blank lines and isolated errors',() => {
  const rows = CAN.batch('0\r\n\r\n0x0840C123\r20000000\n 1FFFFFFF ');
  assert.deepEqual(rows.map(row => row.line),[1,3,4,5]);
  assert.deepEqual(rows.filter(row => row.result).map(row => row.result.id),[0,138461475,536870911]);
  assert.match(rows[2].error,/29 位/);
  const encoded = CAN.batch('291, 1, 1, 2, 01\n\n0x123\t0\t63\t42\t10\r16383，1，63，63，11\n0, 2, 0, 0, 00\n1,0,,0,00\n1 0 1 2\n1,0,1,2,0,3',{direction:'encode'});
  assert.deepEqual(encoded.map(row => row.line),[1,3,4,5,6,7,8]);
  assert.equal(encoded[0].result.hex,'0x0840C123'); assert.equal(encoded[1].result.packet,2); assert.equal(encoded[2].result.hex,'0x1FFFFFFF');
  for (const row of encoded.slice(3)) assert.ok(row.error);
  assert.deepEqual(CAN.batch('10\n0x10\n0b10',{base:10}).map(row => row.result.id),[10,16,2]);
});

test('CAN ID batch: empty input, invalid options and resource limits',() => {
  assert.throws(() => CAN.batch(' \r\n\t'));
  assert.throws(() => CAN.batch('0',{direction:'other'}));
  assert.throws(() => CAN.batch('0',{base:8}));
  assert.throws(() => CAN.batch('0'.repeat(1048577)));
  assert.throws(() => CAN.batch('0\n'.repeat(10001)));
  assert.equal(CAN.batch('0\n'.repeat(10000)).length,10000);
});
