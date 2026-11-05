(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DevCAN = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  // This application's custom extended-frame layout, from least to most significant bit.
  const fields = Object.freeze([
    {key:'pf',name:'主题号 PF',width:14,shift:0},
    {key:'af',name:'应答标识 AF',width:1,shift:14},
    {key:'sa',name:'源地址 SA',width:6,shift:15},
    {key:'da',name:'目的地址 DA',width:6,shift:21},
    {key:'packet',name:'分包标识',width:2,shift:27}
  ].map(field => Object.freeze(field)));
  const ackLabels = Object.freeze(['需要应答','不需要应答']);
  const packetLabels = Object.freeze(['单包','多包首包','多包的中间包','多包的尾包']);
  const maxID = 0x1fffffff;
  function unsigned(input, base, max, label) {
    if (![2,10,16].includes(base)) throw new Error('进制必须为 2、10 或 16。');
    let value;
    if (typeof input === 'number') value = input;
    else {
      if (typeof input !== 'string') throw new Error(label + ' 不能为空，且必须为无符号整数。');
      let source = input.trim();
      if (/^0x/i.test(source)) { base = 16; source = source.slice(2); }
      else if (/^0b/i.test(source)) { base = 2; source = source.slice(2); }
      const pattern = base === 16 ? /^[0-9a-f]+$/i : base === 2 ? /^[01]+$/ : /^\d+$/;
      if (!pattern.test(source)) throw new Error(label + ' 需要有效的无符号整数（当前为 ' + base + ' 进制，可用 0x / 0b 前缀指定进制）。');
      value = parseInt(source,base);
    }
    if (!Number.isSafeInteger(value) || value < 0 || value > max) throw new Error(label + ' 超出范围，应为 0–' + max + (max === maxID ? '（0x1FFFFFFF，29 位）' : '') + '。');
    return value;
  }
  function decode(input, base = 16) {
    const id = unsigned(input,base,maxID,'CAN ID');
    const result = {id,hex:'0x' + id.toString(16).toUpperCase().padStart(8,'0'),decimal:String(id),binary:id.toString(2).padStart(29,'0')};
    for (const field of fields) result[field.key] = (id >>> field.shift) & (2 ** field.width - 1);
    return result;
  }
  function encode(values) {
    if (!values || typeof values !== 'object') throw new Error('请填写 PF、AF、SA、DA 和分包标识。');
    let id = 0;
    for (const field of fields) {
      const input = values[field.key];
      // Bare two-bit strings are packet flags: "10" means binary 10, not decimal ten.
      const base = field.key === 'packet' && typeof input === 'string' && /^[01]{2}$/.test(input.trim()) ? 2 : 10;
      id += unsigned(input,base,2 ** field.width - 1,field.name) * 2 ** field.shift;
    }
    return decode(id);
  }
  function batch(input, {direction = 'decode',base = 16} = {}) {
    if (!['decode','encode'].includes(direction)) throw new Error('请选择解析或编码。');
    if (![2,10,16].includes(base)) throw new Error('进制必须为 2、10 或 16。');
    if (typeof input !== 'string' || input.length > 1048576) throw new Error('批量输入最多 1 Mi 字符。');
    const lines = input.split(/\r\n|\r|\n/), rows = [];
    for (let i = 0; i < lines.length; i++) {
      const source = lines[i].trim();
      if (!source) continue;
      if (rows.length >= 10000) throw new Error('每批最多 10000 项。');
      const row = {line:i + 1,input:source};
      try {
        if (direction === 'decode') row.result = decode(source,base);
        else {
          // Commas preserve empty columns; whitespace-only input also supports pasted TSV.
          const columns = /[,，]/.test(source) ? source.split(/[,，]/).map(value => value.trim()) : source.split(/\s+/);
          if (columns.length !== 5) throw new Error('每行需要 5 列：PF, AF, SA, DA, 分包标识（逗号、Tab 或空格分隔）。');
          row.result = encode(Object.fromEntries(fields.map((field,index) => [field.key,columns[index]])));
        }
      } catch (error) { row.error = error.message; }
      rows.push(row);
    }
    if (!rows.length) throw new Error('请至少输入一项待转换数据。');
    return rows;
  }
  return {fields,ackLabels,packetLabels,decode,encode,batch};
});
