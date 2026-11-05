var JSBI = typeof module === 'object' && module.exports ? require('../public/vendor/jsbi.js') : self.JSBI;
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DevCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const presets = [
    ['CRC-16/MODBUS',16,0x8005,0xffff,true,true,0,0x4b37,'Modbus RTU'],
    ['CRC-16/ARC',16,0x8005,0,true,true,0,0xbb3d,'IBM / ARC'],
    ['CRC-16/IBM-3740',16,0x1021,0xffff,false,false,0,0x29b1,'CCITT-FALSE'],
    ['CRC-16/XMODEM',16,0x1021,0,false,false,0,0x31c3,'XMODEM'],
    ['CRC-16/KERMIT',16,0x1021,0,true,true,0,0x2189,'KERMIT'],
    ['CRC-16/IBM-SDLC',16,0x1021,0xffff,true,true,0xffff,0x906e,'X-25 / HDLC'],
    ['CRC-16/USB',16,0x8005,0xffff,true,true,0xffff,0xb4c8,'USB'],
    ['CRC-16/DNP',16,0x3d65,0,true,true,0xffff,0xea82,'DNP3'],
    ['CRC-16/MAXIM-DOW',16,0x8005,0,true,true,0xffff,0x44c2,'1-Wire'],
    ['CRC-32/ISO-HDLC',32,0x04c11db7,0xffffffff,true,true,0xffffffff,0xcbf43926,'Ethernet / ZIP / CRC-32'],
    ['CRC-32/ISCSI',32,0x1edc6f41,0xffffffff,true,true,0xffffffff,0xe3069283,'CRC-32C / Castagnoli'],
    ['CRC-32/MPEG-2',32,0x04c11db7,0xffffffff,false,false,0,0x0376e6e7,'MPEG-2'],
    ['CRC-32/BZIP2',32,0x04c11db7,0xffffffff,false,false,0xffffffff,0xfc891918,'BZIP2'],
    ['CRC-32/JAMCRC',32,0x04c11db7,0xffffffff,true,true,0,0x340bc6d9,'JAMCRC'],
    ['CRC-8/SMBUS',8,0x07,0,false,false,0,0xf4,'SMBus / CRC-8'],
    ['CRC-8/MAXIM-DOW',8,0x31,0,true,true,0,0xa1,'Dallas / 1-Wire']
  ].map(([name,width,poly,init,refin,refout,xorout,check,alias]) => ({name,width,poly,init,refin,refout,xorout,check,alias}));
  function hex(value, width = 8) { return (value >>> 0).toString(16).toUpperCase().padStart(width / 4, '0'); }
  function parseHex(input) {
    const source = input.trim();
    if (!source) return new Uint8Array();
    // Accept contiguous pairs or byte groups separated by spaces, commas, colons, hyphens.
    const groups = source.split(/[\s,:-]+/).filter(Boolean);
    const bytes = [];
    for (let group of groups) {
      group = group.replace(/^0x/i, '');
      if (!/^[0-9a-f]+$/i.test(group)) throw new Error('十六进制输入包含无效字符，请使用 00–FF 字节。');
      if (group.length % 2) throw new Error('十六进制必须成对输入，例如 01 0A FF。');
      for (let i = 0; i < group.length; i += 2) bytes.push(parseInt(group.slice(i, i + 2), 16));
    }
    return Uint8Array.from(bytes);
  }
  function bytesHex(bytes, separator = ' ') { return Array.from(bytes, b => hex(b)).join(separator); }
  function reflect(value, width) {
    let result = 0;
    for (let i = 0; i < width; i++) { result = ((result << 1) | (value & 1)) >>> 0; value >>>= 1; }
    return result;
  }
  function validateCRC(p) {
    if (![8,16,32].includes(p.width)) throw new Error('CRC 位宽必须为 8、16 或 32。');
    const max = p.width === 32 ? 0xffffffff : (1 << p.width) - 1;
    for (const field of ['poly','init','xorout']) {
      if (!Number.isInteger(p[field]) || p[field] < 0 || p[field] > max) throw new Error(field + ' 超出 ' + p.width + ' 位无符号整数范围。');
    }
    if (!p.poly || !(p.poly & 1)) throw new Error('Poly 必须为非零奇数，使用省略最高项的正常多项式。');
    if (typeof p.refin !== 'boolean' || typeof p.refout !== 'boolean') throw new Error('RefIn / RefOut 必须为布尔值。');
    return p;
  }
  function crcTable(p) {
    validateCRC(p);
    const mask = p.width === 32 ? 0xffffffff : (1 << p.width) - 1;
    const top = (1 << (p.width - 1)) >>> 0;
    const poly = p.refin ? reflect(p.poly,p.width) : p.poly;
    return Array.from({length:256}, (_,i) => {
      let value = p.refin ? i : i << (p.width - 8);
      for (let b = 0; b < 8; b++) value = p.refin ? ((value >>> 1) ^ ((value & 1) ? poly : 0)) : ((value << 1) ^ ((value & top) ? poly : 0));
      return (value & mask) >>> 0;
    });
  }
  function crc(bytes,p,tableMode = true) {
    validateCRC(p);
    const mask = p.width === 32 ? 0xffffffff : (1 << p.width) - 1;
    const top = (1 << (p.width - 1)) >>> 0;
    let value = p.init;
    if (tableMode) {
      const table = crcTable(p);
      for (const byte of bytes) value = p.refin ? (value >>> 8) ^ table[(value ^ byte) & 255] : (value << 8) ^ table[((value >>> (p.width - 8)) ^ byte) & 255];
    } else {
      const poly = p.refin ? reflect(p.poly,p.width) : p.poly;
      for (const byte of bytes) {
        value ^= p.refin ? byte : byte << (p.width - 8);
        for (let i = 0; i < 8; i++) value = p.refin ? (value >>> 1) ^ ((value & 1) ? poly : 0) : (value << 1) ^ ((value & top) ? poly : 0);
        value &= mask;
      }
    }
    if (p.refin !== p.refout) value = reflect(value,p.width);
    return ((value ^ p.xorout) & mask) >>> 0;
  }
  function checksums(bytes) {
    let sum = 0, xor = 0;
    for (const b of bytes) { sum = (sum + b) >>> 0; xor ^= b; }
    return {sum8:sum & 255,sum16:sum & 65535,sum32:sum,xor8:xor,lrc:(-sum) & 255};
  }
  function parseFloatValue(input) {
    const t = String(input).trim();
    if (/^[+-]?(?:pi|π)$/i.test(t)) return t[0] === '-' ? -Math.PI : Math.PI;
    if (/^[+-]?nan$/i.test(t)) return NaN;
    if (/^[+]?infinity$/i.test(t)) return Infinity;
    if (/^-infinity$/i.test(t)) return -Infinity;
    if (!/^[+-]?(?:(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)$/i.test(t)) throw new Error('请输入十进制浮点数、科学计数法、Pi、Infinity 或 NaN。');
    return Number(t);
  }
  function floatEncode(input,width,little) {
    const value = parseFloatValue(input);
    const bytes = new Uint8Array(width / 8), view = new DataView(bytes.buffer);
    if (width === 32) view.setFloat32(0,value,little); else if (width === 64) view.setFloat64(0,value,little); else throw new Error('仅支持 32 / 64 位浮点数。');
    return bytes;
  }
  function floatDecode(bytes,width,little) {
    if (![32,64].includes(width) || bytes.length !== width / 8) throw new Error('当前精度需要恰好 ' + (width / 8) + ' 个字节。');
    const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    return width === 32 ? view.getFloat32(0,little) : view.getFloat64(0,little);
  }
  function floatBatch(input,width,little,direction) {
    if (![32,64].includes(width)) throw new Error('仅支持 32 / 64 位浮点数。');
    if (!['encode','decode'].includes(direction)) throw new Error('请选择有效的转换方向。');
    if (input.length > 1048576) throw new Error('批量输入最多 1 Mi 字符。');
    const rows = [];
    for (const [index,line] of input.split(/\r\n|\r|\n/).entries()) {
      const value = line.trim();
      if (!value) continue;
      if (rows.length === 10000) throw new Error('每批最多转换 10000 项，请分批处理。');
      const row = {line:index + 1,input:value,output:'',error:''};
      try {
        if (direction === 'encode') row.output = bytesHex(floatEncode(value,width,little));
        else {
          const decoded = floatDecode(parseHex(value),width,little);
          row.output = Object.is(decoded,-0) ? '-0' : String(decoded);
        }
      } catch (e) { row.error = e.message; }
      rows.push(row);
    }
    if (!rows.length) throw new Error('请每行输入一个待转换的数值或 HEX 字节序列。');
    return rows;
  }
  function floatInfo(bytes,width,little) {
    const ordered = little ? [...bytes].reverse() : [...bytes];
    const bits = ordered.map(b => b.toString(2).padStart(8,'0')).join('');
    const exponentLength = width === 32 ? 8 : 11;
    const exponent = parseInt(bits.slice(1,1 + exponentLength),2);
    const fraction = bits.slice(1 + exponentLength);
    const max = (1 << exponentLength) - 1;
    const kind = exponent === max ? (fraction.includes('1') ? 'NaN' : '无穷大') : exponent === 0 ? (fraction.includes('1') ? '次正规数' : '零') : '正规数';
    return {bits,sign:bits[0],exponentBits:bits.slice(1,1 + exponentLength),fraction,exponent,unbiased:exponent === 0 ? 1 - (width === 32 ? 127 : 1023) : exponent - (width === 32 ? 127 : 1023),kind};
  }
  function generateC(p,tableMode = true,functionName = 'crc_compute') {
    validateCRC(p);
    const reserved = /^(?:auto|break|case|char|const|continue|default|do|double|else|enum|extern|float|for|goto|if|inline|int|long|register|restrict|return|short|signed|sizeof|static|struct|switch|typedef|union|unsigned|void|volatile|while|main|size_t|ptrdiff_t|wchar_t|NULL|offsetof|u?int(?:8|16|32|64|max|ptr|_least(?:8|16|32|64)|_fast(?:8|16|32|64))_t|U?INT(?:8|16|32|64|MAX|PTR|_LEAST(?:8|16|32|64)|_FAST(?:8|16|32|64))_(?:C|MIN|MAX)|SIZE_MAX|PTRDIFF_(?:MIN|MAX)|WCHAR_(?:MIN|MAX))$/;
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(functionName) || reserved.test(functionName) || functionName.startsWith('_')) throw new Error('请输入有效且非保留的 C 函数名。');
    const c = v => 'UINT32_C(0x' + hex(v,p.width) + ')';
    const mask = p.width === 32 ? 0xffffffff : (1 << p.width) - 1;
    const poly = p.refin ? reflect(p.poly,p.width) : p.poly;
    let out = `/* Generated by DevBench. C99, width=${p.width}.\n * poly=0x${hex(p.poly,p.width)}, init=0x${hex(p.init,p.width)}, xorout=0x${hex(p.xorout,p.width)}\n * refin=${p.refin}, refout=${p.refout}. Poly uses normal (not reflected) notation.\n * Returns the CRC value; serialize bytes in the order required by your protocol.\n * Check for ASCII "123456789": 0x${hex(crc(new TextEncoder().encode('123456789'),p),p.width)}\n */\n#include <stdint.h>\n#include <stddef.h>\n\n`;
    if (tableMode) {
      const rows = crcTable(p);
      out += `static const uint32_t ${functionName}_table[256] = {\n`;
      for (let i = 0; i < rows.length; i += 4) out += '    ' + rows.slice(i,i + 4).map(c).join(', ') + (i < 252 ? ',' : '') + '\n';
      out += '};\n\n';
    }
    out += `uint${p.width}_t ${functionName}(const uint8_t *data, size_t length)\n{\n    uint32_t crc = ${c(p.init)};\n    for (size_t i = 0; i < length; ++i) {\n`;
    if (tableMode) {
      out += p.refin ? `        crc = (crc >> 8) ^ ${functionName}_table[(crc ^ data[i]) & 0xFFu];\n` : `        crc = (crc << 8) ^ ${functionName}_table[((crc >> ${p.width - 8}) ^ data[i]) & 0xFFu];\n`;
    } else {
      out += p.refin ? '        crc ^= data[i];\n' : `        crc ^= (uint32_t)data[i] << ${p.width - 8};\n`;
      out += '        for (unsigned bit = 0; bit < 8; ++bit) {\n';
      out += p.refin ? `            crc = (crc >> 1) ^ ((crc & 1u) ? ${c(poly)} : 0u);\n` : `            crc = (crc << 1) ^ ((crc & ${c((1 << (p.width - 1)) >>> 0)}) ? ${c(poly)} : 0u);\n`;
      out += '        }\n';
    }
    out += `        crc &= ${c(mask)};\n    }\n`;
    if (p.refin !== p.refout) out += `    uint32_t reflected = 0;\n    for (unsigned bit = 0; bit < ${p.width}; ++bit) {\n        reflected = (reflected << 1) | (crc & 1u);\n        crc >>= 1;\n    }\n    crc = reflected;\n`;
    out += `    return (uint${p.width}_t)((crc ^ ${c(p.xorout)}) & ${c(mask)});\n}\n`;
    return out;
  }
  const shifts = [7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21];
  const constants = Array.from({length:64},(_,i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0);
  class MD5 {
    constructor() { this.state = new Int32Array([0x67452301,0xefcdab89,0x98badcfe,0x10325476]); this.buffer = new Uint8Array(64); this.used = 0; this.length = 0; this.finished = false; }
    block(bytes,offset) {
      const m = new Int32Array(16);
      for (let j = 0; j < 16; j++) { const o = offset + j * 4; m[j] = bytes[o] | bytes[o + 1] << 8 | bytes[o + 2] << 16 | bytes[o + 3] << 24; }
      let [a,b,c,d] = this.state;
      for (let i = 0; i < 64; i++) {
        let f,g;
        if (i < 16) { f = (b & c) | (~b & d); g = i; }
        else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
        else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
        else { f = c ^ (b | ~d); g = (7 * i) % 16; }
        const s = shifts[Math.floor(i / 16) * 4 + i % 4];
        const t = (a + f + constants[i] + m[g]) | 0;
        a = d; d = c; c = b; b = (b + ((t << s) | (t >>> (32 - s)))) | 0;
      }
      this.state[0] += a; this.state[1] += b; this.state[2] += c; this.state[3] += d;
    }
    update(bytes) {
      if (this.finished) throw new Error('MD5 已结束。');
      this.length += bytes.length;
      let i = 0;
      if (this.used) {
        const n = Math.min(64 - this.used,bytes.length);
        this.buffer.set(bytes.subarray(0,n),this.used); this.used += n; i = n;
        if (this.used === 64) { this.block(this.buffer,0); this.used = 0; }
      }
      for (; i + 64 <= bytes.length; i += 64) this.block(bytes,i);
      if (i < bytes.length) { this.buffer.set(bytes.subarray(i),0); this.used = bytes.length - i; }
      return this;
    }
    digest() {
      if (this.finished) throw new Error('MD5 已结束。');
      const length = this.length;
      const pad = new Uint8Array(this.used < 56 ? 64 - this.used : 128 - this.used);
      pad[0] = 0x80;
      const view = new DataView(pad.buffer);
      view.setUint32(pad.length - 8,(length * 8) >>> 0,true);
      view.setUint32(pad.length - 4,Math.floor(length / 536870912),true);
      this.update(pad); this.finished = true;
      const result = [];
      for (const word of this.state) for (let j = 0; j < 4; j++) result.push((word >>> (8 * j)) & 255);
      return bytesHex(result,'').toLowerCase();
    }
  }
  function encodeBase64(bytes,url = false) {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i,i + 0x8000));
    const encoded = btoa(binary);
    return url ? encoded.replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'') : encoded;
  }
  function decodeBase64(input,url = false) {
    let s = input.trim();
    if (/^data:/i.test(s)) {
      const match = /^data:[^,]*;base64,([\s\S]*)$/i.exec(s);
      if (!match) throw new Error('仅支持包含 ;base64 的 Data URL。');
      s = match[1];
    }
    s = s.replace(/\s/g,'');
    const pattern = url ? /^[A-Za-z0-9_-]*={0,2}$/ : /^[A-Za-z0-9+/]*={0,2}$/;
    if (!pattern.test(s)) throw new Error('Base64 字符无效，请确认标准 / URL-safe 模式。');
    if (s.length % 4 === 1 || (s.includes('=') && s.length % 4 !== 0)) throw new Error('Base64 长度或填充无效。');
    const normalized = s.replace(/-/g,'+').replace(/_/g,'/').replace(/=+$/,'');
    const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4);
    let bytes;
    try { bytes = Uint8Array.from(atob(padded),c => c.charCodeAt(0)); } catch (_) { throw new Error('Base64 编码格式无效。'); }
    if (encodeBase64(bytes).replace(/=+$/,'') !== normalized) throw new Error('Base64 末尾存在非零填充位。');
    return bytes;
  }
  function integerConvert(input,radix,width,signed,little) {
    if (![2,10,16].includes(radix) || ![8,16,32,64].includes(width)) throw new Error('不支持的进制或位宽。');
    let s = input.trim(), negative = s.startsWith('-');
    if (/^[+-]/.test(s)) s = s.slice(1);
    if (radix === 16) s = s.replace(/^0x/i,'');
    if (radix === 2) s = s.replace(/^0b/i,'');
    const re = radix === 16 ? /^[0-9a-f]+$/i : radix === 2 ? /^[01]+$/ : /^\d+$/;
    if (!re.test(s)) throw new Error('输入与所选进制不匹配。');
    let n = JSBI.BigInt((radix === 16 ? '0x' : radix === 2 ? '0b' : '') + s);
    if (negative) n = JSBI.unaryMinus(n);
    const limit = JSBI.leftShift(JSBI.BigInt(1), JSBI.BigInt(width)), half = JSBI.signedRightShift(limit, JSBI.BigInt(1));
    // Non-decimal inputs are raw bit patterns; decimal inputs honor signedness.
    if (JSBI.lessThan(n, signed ? JSBI.unaryMinus(half) : JSBI.BigInt(0)) || JSBI.greaterThanOrEqual(n, signed && radix === 10 ? half : limit)) throw new Error('数值超出当前位宽范围。');
    const raw = JSBI.lessThan(n, JSBI.BigInt(0)) ? JSBI.add(limit, n) : n;
    const dec = signed && JSBI.greaterThanOrEqual(raw, half) ? JSBI.subtract(raw, limit) : raw;
    const bytes = parseHex(raw.toString(16).padStart(width / 4,'0'));
    return {decimal:dec.toString(),hex:raw.toString(16).toUpperCase().padStart(width / 4,'0'),binary:raw.toString(2).padStart(width,'0'),bytes:little ? bytes.reverse() : bytes};
  }
  function formatJSON(input,indent = '  ',compact = false) {
    if (typeof input !== 'string' || input.length > 2 * 1024 * 1024) throw new Error('JSON 输入最大支持 2 MiB 字符。');
    if (!['  ','    ','\t'].includes(indent)) throw new Error('不支持的缩进格式。');
    try { JSON.parse(input); } catch (e) { throw new Error('JSON 语法无效：' + e.message); }
    // Parse only for validation. Emit original tokens to preserve large integers,
    // scientific notation, escaped strings, duplicate keys and property order.
    const tokens = input.match(/"(?:\\[\s\S]|[^"\\])*"|[{}\[\],:]|true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/g);
    let level = 0, maxDepth = 0;
    const output = [];
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (token === '{' || token === '[') {
        ++level; maxDepth = Math.max(maxDepth,level);
        if (level > 256) throw new Error('JSON 嵌套层数最多支持 256 层。');
        output.push(token);
        if (!compact && tokens[i + 1] !== '}' && tokens[i + 1] !== ']') output.push('\n',indent.repeat(level));
      } else if (token === '}' || token === ']') {
        --level;
        if (!compact && tokens[i - 1] !== '{' && tokens[i - 1] !== '[') output.push('\n',indent.repeat(level));
        output.push(token);
      } else if (token === ',') output.push(compact ? ',' : ',\n' + indent.repeat(level));
      else if (token === ':') output.push(compact ? ':' : ': ');
      else output.push(token);
    }
    const first = tokens[0], type = first === '{' ? 'Object' : first === '[' ? 'Array' : first[0] === '"' ? 'String' : first === 'null' ? 'Null' : first === 'true' || first === 'false' ? 'Boolean' : 'Number';
    return {text:output.join(''),type,maxDepth};
  }
  function uuidV4(bytes) {
    if (!(bytes instanceof Uint8Array) || bytes.length !== 16) throw new Error('UUID v4 需要 16 个安全随机字节。');
    const b = new Uint8Array(bytes);
    b[6] = (b[6] & 15) | 0x40;
    b[8] = (b[8] & 63) | 0x80;
    const h = bytesHex(b,'').toLowerCase();
    return h.slice(0,8) + '-' + h.slice(8,12) + '-' + h.slice(12,16) + '-' + h.slice(16,20) + '-' + h.slice(20);
  }
  function finiteAngle(input) {
    const value = parseFloatValue(input);
    if (!Number.isFinite(value)) throw new Error('角度与弧度必须是有限数值。');
    return value;
  }
  function parseDMS(input) {
    const text = String(input).trim().replace(/−/g,'-');
    const secondsPattern = '(\\d+(?:\\.\\d+)?|\\.\\d+)';
    const symbols = new RegExp('^([+-]?)(\\d+)\\s*(?:°|度|d)(?:\\s*(\\d+)\\s*(?:[\'′’]|分|m)(?:\\s*' + secondsPattern + '\\s*(?:["″”]|秒|s))?)?$','i');
    const separated = new RegExp('^([+-]?)(\\d+)(?:\\s*:\\s*(\\d+)(?:\\s*:\\s*' + secondsPattern + ')?)?$');
    const spaced = new RegExp('^([+-]?)(\\d+)(?:\\s+(\\d+)(?:\\s+' + secondsPattern + ')?)?$');
    const match = symbols.exec(text) || separated.exec(text) || spaced.exec(text);
    if (!match) throw new Error('度分秒格式无效，例如 30°15′20″、30:15:20 或 -30 15 20。');
    const degrees = Number(match[2]), minutes = Number(match[3] || 0), seconds = Number(match[4] || 0);
    if (!Number.isSafeInteger(degrees)) throw new Error('度数超出安全整数范围。');
    if (minutes >= 60 || seconds >= 60) throw new Error('分和秒必须大于等于 0 且小于 60；度和分须为整数。');
    const value = degrees + minutes / 60 + seconds / 3600;
    return match[1] === '-' ? -value : value;
  }
  function formatDMS(degrees) {
    if (!Number.isFinite(degrees) || Math.abs(degrees) > Number.MAX_SAFE_INTEGER) throw new Error('度数超出可转换范围。');
    const negative = degrees < 0 || Object.is(degrees,-0), absolute = Math.abs(degrees);
    let d = Math.floor(absolute), m = Math.floor((absolute - d) * 60);
    let s = Number((((absolute - d) * 60 - m) * 60).toFixed(6));
    if (s >= 60) { s = 0; ++m; }
    if (m >= 60) { m = 0; ++d; }
    return `${negative ? '-' : ''}${d}° ${String(m).padStart(2,'0')}′ ${String(s).padStart(2,'0')}″`;
  }
  function parseRadians(input) {
    const text = String(input).trim().replace(/−/g,'-');
    if (!/(?:pi|π)/i.test(text)) return finiteAngle(text);
    const number = '(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:e[+-]?\\d+)?';
    const pattern = new RegExp('^([+-]?)\\s*(?:(' + number + ')\\s*\\*?\\s*)?(?:pi|π)(?:\\s*/\\s*([+-]?' + number + '))?$','i');
    const match = pattern.exec(text);
    if (!match) throw new Error('弧度格式无效，支持数值、π、pi/2、-3*pi/4。');
    const coefficient = match[2] === undefined ? 1 : finiteAngle(match[2]);
    const divisor = match[3] === undefined ? 1 : finiteAngle(match[3]);
    if (divisor === 0) throw new Error('弧度表达式的分母不能为 0。');
    const value = ((match[1] === '-' ? -coefficient : coefficient) / divisor) * Math.PI;
    if (!Number.isFinite(value)) throw new Error('弧度表达式超出有限数值范围。');
    return value;
  }
  function convertAngle(input,mode = 'degrees') {
    let degrees, radians;
    if (mode === 'degrees') { degrees = finiteAngle(input); radians = degrees * (Math.PI / 180); }
    else if (mode === 'dms') { degrees = parseDMS(input); radians = degrees * (Math.PI / 180); }
    else if (mode === 'radians') { radians = parseRadians(input); degrees = radians * (180 / Math.PI); }
    else throw new Error('不支持的角度输入格式。');
    if (!Number.isFinite(degrees) || Math.abs(degrees) > Number.MAX_SAFE_INTEGER) throw new Error('角度绝对值不能超过 9007199254740991°。');
    return {degrees,radians,dms:formatDMS(degrees),piMultiple:degrees / 180};
  }
  function normalizeQuaternion(q) {
    if (!Array.isArray(q) || q.length !== 4 || !q.every(Number.isFinite)) throw new Error('四元数需要 4 个有限数值，分量顺序为 w（实部）、x、y、z（三个虚部系数）。');
    const scale = Math.max(...q.map(Math.abs));
    if (!scale) throw new Error('零四元数不能表示旋转。');
    const scaled = q.map(v => v / scale), length = Math.hypot(...scaled);
    const unit = scaled.map(v => v / length);
    // q and -q represent the same rotation. Choose a deterministic representative.
    const first = unit.find(v => v !== 0) || 0;
    const flip = unit[0] < 0 || (unit[0] === 0 && first < 0);
    return unit.map(v => (flip ? -v : v) || 0);
  }
  function quaternionToMatrix(q) {
    const [w,x,y,z] = normalizeQuaternion(q);
    return [
      [1 - 2 * (y*y + z*z),2 * (x*y - z*w),2 * (x*z + y*w)],
      [2 * (x*y + z*w),1 - 2 * (x*x + z*z),2 * (y*z - x*w)],
      [2 * (x*z - y*w),2 * (y*z + x*w),1 - 2 * (x*x + y*y)]
    ];
  }
  function rotationMatrixQuality(m) {
    if (!Array.isArray(m) || m.length !== 3 || !m.every(row => Array.isArray(row) && row.length === 3 && row.every(Number.isFinite))) throw new Error('旋转矩阵必须为 3 × 3，所有元素必须是有限数值。');
    const det = m[0][0]*(m[1][1]*m[2][2]-m[1][2]*m[2][1]) - m[0][1]*(m[1][0]*m[2][2]-m[1][2]*m[2][0]) + m[0][2]*(m[1][0]*m[2][1]-m[1][1]*m[2][0]);
    let orthogonalError = 0;
    for (let i = 0; i < 3; ++i) for (let j = 0; j < 3; ++j) {
      let dot = 0; for (let k = 0; k < 3; ++k) dot += m[k][i] * m[k][j];
      orthogonalError = Math.max(orthogonalError,Math.abs(dot - (i === j ? 1 : 0)));
    }
    return {det,orthogonalError};
  }
  function matrixToQuaternion(m) {
    const {det,orthogonalError} = rotationMatrixQuality(m);
    if (!Number.isFinite(det) || !Number.isFinite(orthogonalError) || Math.abs(det - 1) > 1e-5 || orthogonalError > 1e-5) throw new Error('输入不是有效旋转矩阵：须满足 RᵀR ≈ I 且 det(R) ≈ +1（容差 1e-5），不接受缩放或镜像。');
    const trace = m[0][0] + m[1][1] + m[2][2];
    let x,y,z,w,s;
    if (trace > 0) {
      s = Math.sqrt(trace + 1) * 2; w = s / 4;
      x = (m[2][1] - m[1][2]) / s; y = (m[0][2] - m[2][0]) / s; z = (m[1][0] - m[0][1]) / s;
    } else if (m[0][0] > m[1][1] && m[0][0] > m[2][2]) {
      s = Math.sqrt(1 + m[0][0] - m[1][1] - m[2][2]) * 2; x = s / 4;
      y = (m[0][1] + m[1][0]) / s; z = (m[0][2] + m[2][0]) / s; w = (m[2][1] - m[1][2]) / s;
    } else if (m[1][1] > m[2][2]) {
      s = Math.sqrt(1 + m[1][1] - m[0][0] - m[2][2]) * 2; y = s / 4;
      x = (m[0][1] + m[1][0]) / s; z = (m[1][2] + m[2][1]) / s; w = (m[0][2] - m[2][0]) / s;
    } else {
      s = Math.sqrt(1 + m[2][2] - m[0][0] - m[1][1]) * 2; z = s / 4;
      x = (m[0][2] + m[2][0]) / s; y = (m[1][2] + m[2][1]) / s; w = (m[1][0] - m[0][1]) / s;
    }
    return normalizeQuaternion([w,x,y,z]);
  }
  function eulerToQuaternion(roll,pitch,yaw) {
    if (![roll,pitch,yaw].every(Number.isFinite)) throw new Error('欧拉角必须是有限弧度值。');
    const cr = Math.cos(roll/2), sr = Math.sin(roll/2), cp = Math.cos(pitch/2), sp = Math.sin(pitch/2), cy = Math.cos(yaw/2), sy = Math.sin(yaw/2);
    // Active, right-handed, column vectors: R = Rz(yaw) Ry(pitch) Rx(roll).
    return normalizeQuaternion([cr*cp*cy+sr*sp*sy,sr*cp*cy-cr*sp*sy,cr*sp*cy+sr*cp*sy,cr*cp*sy-sr*sp*cy]);
  }
  // For an exact coordinate-axis quarter turn the matrix is a signed permutation.
  function coordinateQuarterTurn(axis, turns) {
    if (!Number.isSafeInteger(turns) || axis.filter(v => v !== 0).length !== 1) return null;
    const i = axis.findIndex(v => v !== 0);
    const k = ((Math.sign(axis[i]) * turns % 4) + 4) % 4;
    const cos = [1,0,-1,0][k], sin = [0,1,0,-1][k];
    const j = (i+1)%3, l = (i+2)%3;
    const matrix = [[1,0,0],[0,1,0],[0,0,1]];
    matrix[j][j] = matrix[l][l] = cos;
    matrix[j][l] = -sin || 0;
    matrix[l][j] = sin;
    const quaternion = [[1,Math.SQRT1_2,0,Math.SQRT1_2][k],0,0,0];
    quaternion[i+1] = [0,Math.SQRT1_2,1,-Math.SQRT1_2][k];
    return {matrix,quaternion};
  }
  function axisAngleToQuaternion(axis,angle) {
    if (!Array.isArray(axis) || axis.length !== 3 || !axis.every(Number.isFinite) || !Number.isFinite(angle)) throw new Error('旋转轴需要 3 个有限数值，角度必须是有限弧度值。');
    const scale = Math.max(...axis.map(Math.abs));
    if (!scale) throw new Error('旋转轴不能为零向量。');
    const unit = axis.map(v => v / scale), length = Math.hypot(...unit), sin = Math.sin(angle/2);
    return normalizeQuaternion([Math.cos(angle/2),...unit.map(v => v/length*sin)]);
  }
  function runRegex({pattern = '',flags = 'g',text = '',replacement = '',action = 'match'}) {
    if (![pattern,flags,text,replacement].every(v => typeof v === 'string')) throw new Error('正则输入必须是文本。');
    if (text.length > 262144 || pattern.length > 16384 || replacement.length > 8192) throw new Error('正则文本最多 256 Ki 字符，表达式最多 16 Ki 字符，替换模板最多 8 Ki 字符。');
    if (action === 'escape') return {action,output:text.replace(/[.*+?^${}()|[\]\\/]/g,'\\$&'),matches:[],truncated:false};
    if (!['match','replace','split'].includes(action)) throw new Error('不支持的正则操作。');
    if (!/^[dgimsuy]*$/.test(flags) || new Set(flags).size !== flags.length) throw new Error('Flags 仅支持不重复的 d g i m s u y。');
    let regex;
    try { regex = new RegExp(pattern,flags); } catch (e) { throw new Error('正则表达式无效：' + e.message); }
    if (action === 'split') {
      const parts = text.split(regex,1001), truncated = parts.length > 1000;
      return {action,output:JSON.stringify(parts.slice(0,1000),null,2),matches:[],truncated,count:Math.min(parts.length,1000)};
    }
    const matches = [], chunks = [];
    const outputLimit = 2 * 1024 * 1024;
    let count = 0, lastEnd = 0, outputLength = 0, truncated = false, match;
    const append = part => { outputLength += part.length; if (outputLength > outputLimit) throw new Error('替换结果超过 2 Mi 字符限制，请缩小输入或替换模板。'); chunks.push(part); };
    while ((match = regex.exec(text)) !== null) {
      ++count;
      if (count > 1000) {
        if (action === 'replace') throw new Error('替换匹配次数超过 1000，请缩小输入或调整表达式。');
        truncated = true; break;
      }
      matches.push({text:match[0],start:match.index,end:match.index + match[0].length,groups:match.slice(1).map(v => v === undefined ? null : v),named:match.groups ? {...match.groups} : null,indices:match.indices ? Array.from(match.indices,v => v || null) : undefined});
      if (action === 'replace') {
        append(text.slice(lastEnd,match.index));
        let expandedLength = replacement.length;
        const expanded = replacement.replace(/\$(\$|&|`|'|<[^>]*>|\d{1,2})/g,(token,key) => {
          let part;
          if (key === '$') part = '$'; else if (key === '&') part = match[0];
          else if (key === '`') part = text.slice(0,match.index); else if (key === "'") part = text.slice(match.index + match[0].length);
          else if (key[0] === '<') part = match.groups === undefined ? token : (match.groups[key.slice(1,-1)] || '');
          else {
            const n = Number(key), first = Number(key[0]);
            part = n > 0 && n < match.length ? (match[n] || '') : key.length === 2 && first > 0 && first < match.length ? (match[first] || '') + key[1] : token;
          }
          expandedLength += part.length - token.length;
          if (expandedLength + outputLength > outputLimit) throw new Error('替换结果超过 2 Mi 字符限制，请缩小输入或替换模板。');
          return part;
        });
        append(expanded); lastEnd = match.index + match[0].length;
      }
      if (!regex.global) break;
      if (match[0] === '') {
        // Advance one Unicode code point under /u, one UTF-16 code unit otherwise.
        const index = regex.lastIndex, cp = text.codePointAt(index);
        regex.lastIndex = index + (regex.unicode && cp > 0xffff ? 2 : 1);
      }
    }
    if (action === 'replace') append(text.slice(lastEnd));
    return {action,matches,count:matches.length,truncated,output:action === 'replace' ? chunks.join('') : ''};
  }
  function parseUTCOffset(input) {
    const text = String(input).trim();
    if (/^(?:Z|UTC)$/i.test(text)) return 0;
    const match = /^([+-])(\d{2}):(\d{2})$/.exec(text);
    if (!match) throw new Error('UTC 偏移格式应为 +08:00、-05:00 或 +00:00。');
    const hours = Number(match[2]), minutes = Number(match[3]);
    if (hours > 14 || minutes > 59 || (hours === 14 && minutes !== 0)) throw new Error('UTC 偏移必须在 -14:00 至 +14:00 之间。');
    return (match[1] === '-' ? -1 : 1) * (hours * 60 + minutes);
  }
  function formatUTCOffset(minutes) {
    if (!Number.isInteger(minutes) || Math.abs(minutes) > 840) throw new Error('UTC 偏移超出范围。');
    const n = Math.abs(minutes);
    return (minutes < 0 ? '-' : '+') + String(Math.floor(n / 60)).padStart(2,'0') + ':' + String(n % 60).padStart(2,'0');
  }
  function parseTimestamp(input,unit = 'milliseconds') {
    const text = String(input).trim();
    if (!['seconds','milliseconds'].includes(unit)) throw new Error('请选择秒或毫秒时间戳。');
    const match = /^([+-]?)(\d+)(?:\.(\d{1,3}))?$/.exec(text);
    if (!match || (unit === 'milliseconds' && match[3] !== undefined) || text.length > 32) throw new Error(unit === 'seconds' ? '秒时间戳须为十进制数，最多 3 位小数；不支持科学计数法。' : '毫秒时间戳须为十进制整数。');
    let value = JSBI.BigInt(match[2]);
    if (unit === 'seconds') value = JSBI.add(JSBI.multiply(value, JSBI.BigInt(1000)), JSBI.BigInt((match[3] || '').padEnd(3,'0')));
    if (match[1] === '-') value = JSBI.unaryMinus(value);
    const result = JSBI.toNumber(value);
    if (!Number.isSafeInteger(result) || !Number.isFinite(new Date(result).getTime())) throw new Error('时间戳超出可转换范围。');
    return result;
  }
  function formatTimestampSeconds(milliseconds) {
    if (!Number.isSafeInteger(milliseconds)) throw new Error('时间戳必须是安全范围内的整数毫秒。');
    const n = JSBI.BigInt(Math.abs(milliseconds)), whole = JSBI.divide(n, JSBI.BigInt(1000)), fraction = JSBI.remainder(n, JSBI.BigInt(1000));
    return (milliseconds < 0 ? '-' : '') + whole.toString() + (JSBI.toNumber(fraction) ? '.' + fraction.toString().padStart(3,'0').replace(/0+$/,'') : '');
  }
  function timestampInfo(milliseconds,offset = '+08:00') {
    const minutes = parseUTCOffset(offset), date = new Date(milliseconds), local = new Date(milliseconds + minutes * 60000);
    if (!Number.isSafeInteger(milliseconds) || !Number.isFinite(date.getTime()) || !Number.isFinite(local.getTime()) || date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999 || local.getUTCFullYear() < 1 || local.getUTCFullYear() > 9999) throw new Error('UTC 时间和所选偏移下的时间均须在 0001–9999 年之间。');
    const pad = (value,n = 2) => String(value).padStart(n,'0');
    const datetime = `${pad(local.getUTCFullYear(),4)}-${pad(local.getUTCMonth()+1)}-${pad(local.getUTCDate())} ${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:${pad(local.getUTCSeconds())}.${pad(local.getUTCMilliseconds(),3)}`;
    return {milliseconds:String(milliseconds),seconds:formatTimestampSeconds(milliseconds),integerSeconds:String(Math.floor(milliseconds/1000)),datetime,iso:date.toISOString(),offset:formatUTCOffset(minutes)};
  }
  function datetimeToTimestamp(input,offset = '+08:00') {
    const minutes = parseUTCOffset(offset);
    const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(String(input).trim());
    if (!m) throw new Error('日期时间格式应为 YYYY-MM-DD HH:mm:ss，可附加 1–3 位毫秒；请单独选择 UTC 偏移。');
    const [year,month,day,hour,minute,second,millisecond] = [Number(m[1]),Number(m[2]),Number(m[3]),Number(m[4]),Number(m[5]),Number(m[6] || 0),Number((m[7] || '').padEnd(3,'0'))];
    if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) throw new Error('日期或时间分量超出范围。');
    const date = new Date(0); date.setUTCFullYear(year,month-1,day); date.setUTCHours(hour,minute,second,millisecond);
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month-1 || date.getUTCDate() !== day) throw new Error('日期无效，请检查月份天数和闰年。');
    return timestampInfo(date.getTime() - minutes * 60000,offset);
  }
  return {presets,hex,parseHex,bytesHex,reflect,validateCRC,crcTable,crc,checksums,floatEncode,floatDecode,floatBatch,floatInfo,generateC,MD5,encodeBase64,decodeBase64,integerConvert,formatJSON,uuidV4,parseDMS,formatDMS,parseRadians,convertAngle,normalizeQuaternion,quaternionToMatrix,rotationMatrixQuality,matrixToQuaternion,eulerToQuaternion,coordinateQuarterTurn,axisAngleToQuaternion,runRegex,parseUTCOffset,formatUTCOffset,parseTimestamp,formatTimestampSeconds,timestampInfo,datetimeToTimestamp};
});
