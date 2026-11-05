'use strict';
// Compile actual generated C against independent catalogue check values, then
// exercise custom models with all reflection combinations and several payloads.
const C = require('../public/core');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
const directory = fs.mkdtempSync(path.join(os.tmpdir(),'devbench-c-'));
try {
  const models = [...C.presets];
  for (const width of [8,16,32]) for (const refin of [true,false]) for (const refout of [true,false]) models.push({width,poly:width === 8 ? 0x31 : width === 16 ? 0x1021 : 0x1edc6f41,init:0x73,xorout:0x19,refin,refout});
  let source = '#include <stdio.h>\n#include <string.h>\n';
  const checks = [];
  for (let i = 0; i < models.length; i++) for (const table of [false,true]) {
    const p = models[i], name = `test_crc_${i}_${Number(table)}`;
    source += C.generateC(p,table,name);
    checks.push(`if (${name}(text,9) != UINT32_C(0x${C.hex(p.check === undefined ? C.crc(new TextEncoder().encode('123456789'),p,false) : p.check,p.width)})) { puts("${name}: check failed"); return 1; }`);
    for (const bytes of [new Uint8Array(),Uint8Array.from({length:257},(_,i) => i & 255)]) {
      const data = bytes.length ? 'data' : 'NULL';
      checks.push(`if (${name}(${data},${bytes.length}) != UINT32_C(0x${C.hex(C.crc(bytes,p,false),p.width)})) { puts("${name}: payload failed"); return 1; }`);
    }
  }
  source += 'int main(void) {\n const uint8_t text[] = "123456789";\n uint8_t data[257];\n for (unsigned i=0;i<257;++i) data[i]=(uint8_t)i;\n' + checks.join('\n') + '\n puts("All generated C implementations passed."); return 0; }\n';
  const filename = path.join(directory,'crc.c'), binary = path.join(directory,process.platform === 'win32' ? 'crc.exe' : 'crc');
  fs.writeFileSync(filename,source);
  cp.execFileSync(process.env.CC || 'cc',['-std=c99','-Wall','-Wextra','-Werror','-fsanitize=undefined',filename,'-o',binary],{stdio:'inherit'});
  cp.execFileSync(binary,[],{stdio:'inherit'});
  console.log(`${models.length * 2} C implementations, ${checks.length} assertions, compiled with warnings as errors and UBSan.`);
} finally { fs.rmSync(directory,{recursive:true,force:true}); }
