'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const C = require('../public/core');
const close = (a,b,tolerance = 1e-12) => assert.ok(Math.abs(a-b) <= tolerance,`${a} != ${b}`);
const matrixClose = (a,b,tolerance = 1e-12) => a.forEach((row,i) => row.forEach((v,j) => close(v,b[i][j],tolerance)));
const I = [[1,0,0],[0,1,0],[0,0,1]];
test('Angles: known values, reverse conversion and multiple turns',() => {
  for (const [deg,rad] of [[0,0],[90,Math.PI/2],[180,Math.PI],[-45,-Math.PI/4],[720,4*Math.PI]]) {
    close(C.convertAngle(String(deg)).radians,rad);
    close(C.convertAngle(String(rad),'radians').degrees,deg);
  }
  assert.equal(C.convertAngle('720').dms,'720° 00′ 00″');
  assert.equal(C.convertAngle('pi/2','radians').degrees,90);
  assert.equal(C.convertAngle('-3 * π / 4','radians').degrees,-135);
  assert.equal(C.convertAngle('2pi','radians').degrees,360);
  close(C.parseRadians('1e-309*pi/1e-309'),Math.PI);
});
test('DMS: symbols, Chinese, ASCII, colon and spaces; negative sign applies to whole value',() => {
  for (const value of ['30°15′20″','30度15分20秒','30d15m20s',"30°15\'20\"",'30:15:20','30 15 20']) close(C.parseDMS(value),30+15/60+20/3600);
  assert.equal(C.parseDMS('-0°30′00″'),-0.5);
  assert.equal(C.parseDMS('−0 0 1.5'),-1.5/3600);
  assert.equal(C.parseDMS('12°'),12); assert.equal(C.parseDMS('12:30'),12.5);
  assert.ok(Object.is(C.parseDMS('-0 0 0'),-0));
  assert.equal(C.formatDMS(-0.5),'-0° 30′ 00″');
  assert.equal(C.formatDMS(12 + 59/60 + 59.9999999/3600),'13° 00′ 00″');
  for (const value of [-720,-0.000001,0,12.3456789,359.9999999]) close(C.parseDMS(C.formatDMS(value)),value,2e-10);
});
test('Angles reject malformed values, out-of-range minutes/seconds and nonfinite inputs',() => {
  for (const value of ['30 60 0','30 0 60','30 -1 0','30:15:20:1','30.5 15 0','-0 0 -1','','NaN']) assert.throws(() => C.parseDMS(value));
  for (const value of ['Infinity','NaN','1e999','1abc','9007199254740992']) assert.throws(() => C.convertAngle(value));
  for (const value of ['pi/0','pi/Infinity','pi + 1','2*pi/','π/1e999']) assert.throws(() => C.parseRadians(value));
});
test('Quaternion convention: identity and right-handed Z rotation map X to Y',() => {
  matrixClose(C.quaternionToMatrix([1,0,0,0]),I);
  const z90 = [[0,-1,0],[1,0,0],[0,0,1]];
  matrixClose(C.quaternionToMatrix([Math.SQRT1_2,0,0,Math.SQRT1_2]),z90);
  matrixClose(C.quaternionToMatrix(C.eulerToQuaternion(0,0,Math.PI/2)),z90);
  matrixClose(C.quaternionToMatrix(C.axisAngleToQuaternion([0,0,100],Math.PI/2)),z90);
});
test('Euler composition matches independent multiplication Rz * Ry * Rx',() => {
  const multiply = (a,b) => a.map(row => b[0].map((_,j) => row.reduce((s,v,k) => s+v*b[k][j],0)));
  for (const [r,p,y] of [[0.3,-0.7,1.2],[0,Math.PI/2,0.7],[Math.PI,-Math.PI/2,-2]]) {
    const rx = [[1,0,0],[0,Math.cos(r),-Math.sin(r)],[0,Math.sin(r),Math.cos(r)]];
    const ry = [[Math.cos(p),0,Math.sin(p)],[0,1,0],[-Math.sin(p),0,Math.cos(p)]];
    const rz = [[Math.cos(y),-Math.sin(y),0],[Math.sin(y),Math.cos(y),0],[0,0,1]];
    matrixClose(C.quaternionToMatrix(C.eulerToQuaternion(r,p,y)),multiply(multiply(rz,ry),rx));
  }
});
test('Matrix/quaternion round trips include all 180 degree branches and general rotations',() => {
  const quaternions = [[0,1,0,0],[0,0,1,0],[0,0,0,1],[0,1,1,0],[-4,1,-2,3]];
  for (let i=0;i<200;i++) quaternions.push([Math.sin(i+0.1),Math.cos(i*0.7),Math.sin(i*0.3),Math.cos(i*1.7)]);
  for (const q of quaternions) {
    const m = C.quaternionToMatrix(q), restored = C.matrixToQuaternion(m), quality = C.rotationMatrixQuality(m);
    matrixClose(C.quaternionToMatrix(restored),m); close(quality.det,1); close(quality.orthogonalError,0);
    matrixClose(C.quaternionToMatrix(q.map(v=>-v)),m); close(Math.hypot(...restored),1);
    assert.ok(restored[0] >= 0);
  }
});
test('Quaternion normalization avoids overflow/underflow and rejects zero; matrices reject reflection/scale',() => {
  matrixClose(C.quaternionToMatrix([1e300,0,0,1e300]),C.quaternionToMatrix([1,0,0,1]));
  matrixClose(C.quaternionToMatrix([1e-300,0,0,1e-300]),C.quaternionToMatrix([1,0,0,1]));
  for (const q of [[0,0,0,0],[0,0,NaN,1],[1,2,3]]) assert.throws(() => C.normalizeQuaternion(q));
  for (const m of [[[1,0,0],[0,1,0],[0,0,-1]],[[2,0,0],[0,1,0],[0,0,1]],[[0,0,0],[0,0,0],[0,0,0]],[[1,0],[0,1]],[[1,0,0],[0,Infinity,0],[0,0,1]]]) assert.throws(() => C.matrixToQuaternion(m));
  const m = C.quaternionToMatrix(C.eulerToQuaternion(0.3,0.4,0.5)).map(row=>row.map(v=>Number(v.toFixed(6))));
  assert.doesNotThrow(() => C.matrixToQuaternion(m));
  assert.throws(() => C.axisAngleToQuaternion([0,0,0],0));
});
test('Scalar-first [w,x,y,z] outputs and conjugate inverse rotation',() => {
  const a = Math.SQRT1_2;
  for (const actual of [C.eulerToQuaternion(0,0,Math.PI/2),C.axisAngleToQuaternion([0,0,1],Math.PI/2),C.matrixToQuaternion([[0,-1,0],[1,0,0],[0,0,1]])]) {
    actual.forEach((v,i) => close(v,[a,0,0,a][i]));
  }
  const q = C.normalizeQuaternion([-4,1,-2,3]);
  q.forEach((v,i) => close(v,[4,-1,2,-3][i]/Math.sqrt(30)));
  const conjugate = q.map((v,i) => i === 0 ? v : -v);
  const m = C.quaternionToMatrix(q);
  matrixClose(C.quaternionToMatrix(conjugate),m[0].map((_,i) => m.map(row => row[i])));
  for (const [q180,m180] of [
    [[0,1,0,0],[[1,0,0],[0,-1,0],[0,0,-1]]],
    [[0,0,1,0],[[-1,0,0],[0,1,0],[0,0,-1]]],
    [[0,0,0,1],[[-1,0,0],[0,-1,0],[0,0,1]]]
  ]) assert.deepEqual(C.matrixToQuaternion(m180),q180);
  assert.deepEqual(C.normalizeQuaternion([0,-1,0,0]),[0,1,0,0]);
});
