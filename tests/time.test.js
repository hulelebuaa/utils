'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const C = require('../public/core');
test('Unix epoch, offsets, negative timestamps and millisecond precision',() => {
  assert.equal(C.timestampInfo(0,'+08:00').datetime,'1970-01-01 08:00:00.000');
  assert.equal(C.timestampInfo(0,'-05:00').datetime,'1969-12-31 19:00:00.000');
  assert.equal(C.datetimeToTimestamp('1970-01-01T08:00:00.123','+08:00').milliseconds,'123');
  const negative = C.datetimeToTimestamp('1969-12-31 23:59:59.999','UTC');
  assert.equal(negative.milliseconds,'-1'); assert.equal(negative.seconds,'-0.001'); assert.equal(negative.integerSeconds,'-1');
  assert.equal(C.parseTimestamp('-0.001','seconds'),-1);
  assert.equal(C.parseTimestamp('1700000000.123','seconds'),1700000000123);
  assert.equal(C.parseTimestamp('1700000000123','milliseconds'),1700000000123);
  assert.equal(C.datetimeToTimestamp('2000-01-01T00:00','+00:00').iso,'2000-01-01T00:00:00.000Z');
});
test('Calendar validation, leap years and low years do not silently normalize',() => {
  assert.equal(C.datetimeToTimestamp('0099-01-01 00:00:00','UTC').iso,'0099-01-01T00:00:00.000Z');
  assert.equal(C.datetimeToTimestamp('0001-01-01 00:00:00','UTC').iso,'0001-01-01T00:00:00.000Z');
  assert.equal(C.datetimeToTimestamp('2000-02-29 12:34:56.7','UTC').iso,'2000-02-29T12:34:56.700Z');
  assert.equal(C.datetimeToTimestamp('2024-02-29 12:34:56.07','UTC').iso,'2024-02-29T12:34:56.070Z');
  for (const value of ['1900-02-29 00:00:00','2023-02-29 00:00:00','2026-04-31 00:00:00','2026-13-01 00:00:00','2026-00-01 00:00:00','2026-01-00 00:00:00','2026-01-01 24:00:00','2026-01-01 00:60:00','2026-01-01 00:00:60','0000-01-01 00:00:00','2026-01-01T00:00Z']) assert.throws(()=>C.datetimeToTimestamp(value,'UTC'),value);
});
test('Fixed UTC offsets include fractional hours and strict bounds',() => {
  for (const offset of ['+00:00','+08:00','-05:00','+05:30','+05:45','-03:30','+14:00','-14:00']) {
    assert.equal(C.formatUTCOffset(C.parseUTCOffset(offset)),offset);
    const info = C.timestampInfo(1700000000123,offset);
    assert.equal(C.datetimeToTimestamp(info.datetime,offset).milliseconds,'1700000000123');
  }
  assert.equal(C.datetimeToTimestamp('1970-01-01 05:45:00','+05:45').milliseconds,'0');
  for (const offset of ['+14:01','+15:00','+08:60','8','+8:00','Asia/Shanghai','+08:00abc']) assert.throws(()=>C.parseUTCOffset(offset));
});
test('Timestamp input rejects precision loss, invalid unit and unsupported date ranges',() => {
  for (const value of ['1e9','NaN','Infinity','','1.0001','--1','1.']) assert.throws(()=>C.parseTimestamp(value,'seconds'));
  assert.throws(()=>C.parseTimestamp('1.0','milliseconds'));
  assert.throws(()=>C.parseTimestamp('1','microseconds'));
  assert.throws(()=>C.parseTimestamp('9999999999999999999999','milliseconds'));
  assert.throws(()=>C.timestampInfo(8640000000000000,'UTC'));
  assert.throws(()=>C.timestampInfo(0.5,'UTC'));
  for (const n of [-2208988800123,-1001,-1000,-1,0,1,999,1001,1700000000123,253402300799999]) assert.equal(C.parseTimestamp(C.formatTimestampSeconds(n),'seconds'),n);
});
