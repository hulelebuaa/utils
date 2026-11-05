(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DevDocuments = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const limits = Object.freeze({fileBytes:32*1024*1024, batchBytes:128*1024*1024, files:30,
    textBytes:4*1024*1024, outputChars:4*1024*1024, expandedBytes:64*1024*1024, pages:500});
  function pageRange(value) {
    const text = String(value).trim();
    if (!text) return {start:1,end:0};
    const match = text.match(/^(\d+)(?:\s*[-–~]\s*(\d+))?$/);
    if (!match) throw new Error('页码请填写如 1-5 或 3；留空转换全部（最多 200 页）。');
    const start = Number(match[1]), end = Number(match[2] || match[1]);
    if (start < 1 || end < start || end > 100000 || end-start >= 200) throw new Error('页码范围无效；高质量模式每次最多 200 页。');
    return {start,end};
  }
  function format(name) {
    const ext = String(name).toLowerCase().split('.').pop();
    if (['pdf','docx','html','htm','txt','md','markdown','csv','tsv'].includes(ext)) return ext;
    if (ext === 'doc') throw new Error('旧版 .doc 暂不支持，请先用 Word 或 LibreOffice 另存为 .docx。');
    throw new Error('不支持此格式。请选择 PDF、DOCX、HTML、TXT、Markdown、CSV 或 TSV。');
  }
  function stem(name) {
    let value = String(name).replace(/\.[^.]*$/, '').replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g,'_').replace(/^\.+|[. ]+$/g,'').slice(0,100) || 'document';
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(value)) value = '_' + value;
    return value;
  }
  function uniqueStem(name, used) {
    const base = stem(name); let value = base, number = 2;
    while (used.has(value.toLowerCase())) value = base + '-' + number++;
    used.add(value.toLowerCase()); return value;
  }
  function checkedOutput(text) {
    if (text.length > limits.outputChars) throw new Error('转换结果超过 4 Mi 字符，请拆分文档后重试。');
    return text.replace(/\r\n?/g,'\n');
  }
  function decodeText(bytes, encoding = 'auto') {
    if (bytes.byteLength > limits.textBytes) throw new Error('文本类文件最大 4 MiB，请拆分后重试。');
    let selected = encoding, warning = '';
    if (selected === 'auto') {
      if (bytes[0] === 0xff && bytes[1] === 0xfe) selected = 'utf-16le';
      else if (bytes[0] === 0xfe && bytes[1] === 0xff) selected = 'utf-16be';
      else {
        try { return {text:new TextDecoder('utf-8',{fatal:true}).decode(bytes), warning}; }
        catch (_) { selected = 'gb18030'; warning = '文件不是有效 UTF-8，已按 GB18030 解码；如有乱码，请切换文本编码。'; }
      }
    }
    try { return {text:new TextDecoder(selected,{fatal:true}).decode(bytes), warning}; }
    catch (_) { throw new Error('无法按所选编码解码文件，请选择正确的文本编码。'); }
  }
  function tableCell(text) {
    return String(text).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
      .replace(/\\/g,'\\\\').replace(/\|/g,'\\|').replace(/([`*_\[\]])/g,'\\$1').replace(/\r\n?|\n/g,'<br>').trim();
  }
  function delimitedToMarkdown(text, delimiter) {
    const rows = []; let row = [], cell = '', quoted = false, closed = false;
    function addCell() { row.push(cell); cell = ''; closed = false; if (row.length > 200) throw new Error('表格最多支持 200 列。'); }
    function addRow() { addCell(); rows.push(row); row = []; if (rows.length > 10000) throw new Error('表格最多支持 10000 行。'); }
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"') { if (text[i+1] === '"') { cell += '"'; i++; } else { quoted = false; closed = true; } }
        else cell += c;
      } else if (c === delimiter) addCell();
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i+1] === '\n') i++; addRow(); }
      else if (c === '"' && cell === '' && !closed) quoted = true;
      else { if (closed || c === '"') throw new Error('CSV / TSV 引号格式无效，请检查双引号与分隔符。'); cell += c; }
    }
    if (quoted) throw new Error('CSV / TSV 存在未闭合的双引号。');
    if (cell || row.length || closed) addRow();
    if (!rows.length) return '';
    const columns = Math.max(...rows.map(r => r.length));
    const lines = rows.map(r => '| ' + Array.from({length:columns},(_,i) => tableCell(r[i] || '')).join(' | ') + ' |');
    lines.splice(1,0,'| ' + Array(columns).fill('---').join(' | ') + ' |');
    return checkedOutput(lines.join('\n') + '\n');
  }
  // Inspect ZIP metadata before Mammoth expands a DOCX. No archive is written to disk.
  function inspectDocx(bytes) {
    const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    let end = -1;
    for (let i = bytes.length-22; i >= Math.max(0,bytes.length-65557); i--) {
      if (view.getUint32(i,true) === 0x06054b50 && i+22+view.getUint16(i+20,true) === bytes.length) { end = i; break; }
    }
    if (end < 0) throw new Error('DOCX 不是有效的 ZIP 文档，文件可能已损坏或被加密。');
    const count = view.getUint16(end+10,true), offset = view.getUint32(end+16,true), size = view.getUint32(end+12,true);
    if (view.getUint16(end+4,true) || view.getUint16(end+6,true) || count === 65535 || count > 5000 || offset+size > end) throw new Error('DOCX 压缩包结构不受支持或条目过多。');
    let position = offset, total = 0; const names = new Set();
    for (let i = 0; i < count; i++) {
      if (position+46 > end || view.getUint32(position,true) !== 0x02014b50) throw new Error('DOCX 压缩包目录损坏。');
      if (view.getUint16(position+8,true)&1) throw new Error('DOCX 已加密，请先解密后重试。');
      const length = view.getUint16(position+28,true), extra = view.getUint16(position+30,true), comment = view.getUint16(position+32,true);
      total += view.getUint32(position+24,true);
      if (total > limits.expandedBytes) throw new Error('DOCX 解压后超过 64 MiB，请压缩图片或拆分文档。');
      if (position+46+length+extra+comment > offset+size) throw new Error('DOCX 压缩包目录损坏。');
      names.add(new TextDecoder().decode(bytes.subarray(position+46,position+46+length)));
      position += 46+length+extra+comment;
    }
    if (!names.has('[Content_Types].xml') || !names.has('word/document.xml')) throw new Error('文件中没有有效的 Word DOCX 内容。');
    return total;
  }
  function escapeText(text) { return text.replace(/\\/g,'\\\\').replace(/([`*_\[\]<>#])/g,'\\$1'); }
  function pdfPageToMarkdown(content, viewport, headings = true) {
    const items = content.items.filter(item => typeof item.str === 'string' && item.str.trim());
    if (items.length > 100000) throw new Error('PDF 单页文本过多，请拆分后重试。');
    const points = items.map(item => {
      const t = item.transform, v = viewport.transform;
      return {text:item.str, x:v[0]*t[4]+v[2]*t[5]+v[4], y:v[1]*t[4]+v[3]*t[5]+v[5],
        size:Math.hypot(t[2],t[3]) || item.height || 12, width:item.width || 0, eol:item.hasEOL, dir:item.dir};
    }).sort((a,b) => a.y-b.y || a.x-b.x);
    const lines = [];
    for (const point of points) {
      let line = lines[lines.length-1];
      if (!line || Math.abs(point.y-line.y) > Math.max(2,Math.min(line.size,point.size)*0.35)) {
        line = {y:point.y,size:point.size,points:[]}; lines.push(line);
      }
      line.points.push(point); line.size = Math.max(line.size,point.size);
    }
    const weights = new Map();
    for (const line of lines) { const s = Math.round(line.size); weights.set(s,(weights.get(s)||0)+line.points.reduce((n,p)=>n+p.text.length,0)); }
    const body = [...weights].sort((a,b) => b[1]-a[1])[0]?.[0] || 12;
    const output = []; let previous = null;
    for (const line of lines) {
      // Keep the stream order for RTL runs. Coordinate sorting is suitable for common horizontal LTR documents.
      if (!line.points.some(p => p.dir === 'rtl')) line.points.sort((a,b)=>a.x-b.x);
      let text = '', last = null;
      for (const p of line.points) {
        const gap = last ? p.x-last.x-last.width : 0;
        const cjk = last && /[\u3000-\u9fff\uf900-\ufaff]$/.test(last.text) && /^[\u3000-\u9fff\uf900-\ufaff]/.test(p.text);
        if (last && !/\s$/.test(text) && !/^\s/.test(p.text) && gap > (cjk ? p.size*0.5 : p.size*0.15)) text += ' ';
        text += p.text; last = p;
      }
      text = text.trim();
      const heading = headings && text.length < 160 && line.size >= body*1.3;
      const list = /^[•●▪◦‣–]\s*/.test(text);
      text = list ? '- ' + escapeText(text.replace(/^[•●▪◦‣–]\s*/,'')) : escapeText(text).replace(/^(\s*\d+)\./,'$1\\.');
      if (heading) text = (line.size >= body*1.9 ? '# ' : line.size >= body*1.5 ? '## ' : '### ') + text;
      if (previous && (heading || previous.heading || list || line.y-previous.y > Math.max(line.size,previous.size)*1.65)) output.push('');
      output.push(text); previous = {...line,heading};
    }
    return checkedOutput(output.join('\n'));
  }
  return {limits,pageRange,format,stem,uniqueStem,checkedOutput,decodeText,tableCell,delimitedToMarkdown,inspectDocx,pdfPageToMarkdown};
});
