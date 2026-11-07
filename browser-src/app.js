'use strict';
const C = DevCore;
const $ = id => document.getElementById(id);
const encoder = new TextEncoder();
const decoder = () => new TextDecoder('utf-8',{fatal:true});
let currentTool = 'float', toastTimer;
function toast(message, tone) {
  const node = $('toast');
  node.textContent = message;
  node.classList.toggle('copy-success', tone === 'copy-success');
  node.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('visible'), tone === 'copy-success' ? 3600 : 2400);
}
function clearError() { $('error-banner').hidden = true; }
function error(message) { $('error-banner').querySelector('p').textContent = message; $('error-banner').hidden = false; }
function safely(fn) { return async (...args) => { clearError(); try { await fn(...args); } catch (e) { error(e.message || String(e)); } }; }
function on(id,event,fn) { $(id).addEventListener(event,safely(fn)); }
$('theme-choice').value = DevTheme.getPreference();
on('theme-choice','change',() => { DevTheme.setPreference($('theme-choice').value); });
function getSegment(id) { return $(id).querySelector('.selected').dataset.value; }
function segment(id,callback) { $(id).addEventListener('click',safely(event => { const button = event.target.closest('button'); if (!button) return; $(id).querySelectorAll('button').forEach(b => { b.classList.toggle('selected',b === button); b.setAttribute('aria-pressed',String(b === button)); }); return callback(); })); $(id).querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed',String(b.classList.contains('selected')))); }
function textValue(value) { return Object.is(value,-0) ? '-0' : String(value); }
function download(content, name, type = 'application/octet-stream') {
  var blob = new Blob([content], {type:type});
  var url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.style.display = 'none';
  // Firefox 52 ignores clicks on download links detached from the document.
  document.body.appendChild(a);
  try { a.click(); }
  finally {
    setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 60000);
  }
}
function copy(value) {
  if (!value || value === '—') throw new Error('暂无可复制的结果。');
  function copied() { toast('已复制到剪贴板'); }
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(value).then(copied);
  var active = document.activeElement, selection = window.getSelection ? window.getSelection() : null, ranges = [];
  if (selection) for (var i = 0; i < selection.rangeCount; i++) ranges.push(selection.getRangeAt(i).cloneRange());
  var area = document.createElement('textarea'), ok;
  area.value = value;
  area.style.cssText = 'position:fixed;left:-9999px;top:0;';
  document.body.appendChild(area);
  try {
    area.focus();
    area.select();
    area.setSelectionRange(0, value.length);
    ok = document.execCommand('copy');
  } finally {
    area.remove();
    if (active && typeof active.focus === 'function') active.focus();
    if (selection) { selection.removeAllRanges(); for (var j = 0; j < ranges.length; j++) selection.addRange(ranges[j]); }
  }
  if (!ok) throw new Error('复制失败，请手动选择结果复制。');
  copied();
  return Promise.resolve();
}
document.addEventListener('click',e => {
  const button = e.target.closest('[data-copy]');
  if (button) safely(async () => { const target = $(button.dataset.copy); await copy('value' in target ? target.value : target.textContent); })();
});
// Convert bounded groups of complete lines and yield between groups for large inputs.
var lineBatchRevisions = {};
function invalidateLineBatch(prefix, message) {
  lineBatchRevisions[prefix] = (lineBatchRevisions[prefix] || 0) + 1;
  $(prefix + '-output').value = '';
  $(prefix + '-stats').textContent = message || '等待批量转换';
  $(prefix + '-copy').disabled = true;
  $(prefix + '-download').disabled = true;
}
function runLineBatch(prefix, convertChunk, formatRow, header) {
  invalidateLineBatch(prefix);
  var revision = lineBatchRevisions[prefix];
  var input = $(prefix + '-input').value;
  var breaks = /\r\n|\r|\n/g;
  var parts = header ? [header] : [];
  var position = 0, lineOffset = 0, count = 0, failed = 0;
  function step() {
    if (revision !== lineBatchRevisions[prefix]) return;
    var end = input.length, next = input.length, lineCount = 0;
    for (var i = 0; i < 512; i++) {
      var match = breaks.exec(input);
      if (!match) break;
      lineCount++;
      if (lineCount === 512 || breaks.lastIndex - position >= 65536) {
        end = match.index;
        next = breaks.lastIndex;
        break;
      }
    }
    var chunk = input.slice(position, end);
    if (chunk.trim()) {
      var rows = convertChunk(chunk);
      parts.push(rows.map(function (row) {
        if (row.error) failed++;
        count++;
        return formatRow(row, row.line + lineOffset);
      }).join('\n'));
    }
    lineOffset += lineCount;
    position = next;
    if (position < input.length) {
      $(prefix + '-stats').textContent = '正在分块转换 ' + Math.floor(position / input.length * 100) + '%';
      return new Promise(function (resolve) { setTimeout(resolve, 0); }).then(step);
    }
    if (!count) throw new Error('请每行输入一项待转换数据。');
    $(prefix + '-output').value = parts.join('\n');
    $(prefix + '-stats').textContent = '共 ' + count + ' 项 · 成功 ' + (count - failed) + ' 项 · 失败 ' + failed + ' 项' + (failed ? ' · 错误已标出原始行号' : '');
    $(prefix + '-copy').disabled = false;
    $(prefix + '-download').disabled = false;
  }
  return step();
}
window.DevUI = {safely,copy,download,toast,runLineBatch,invalidateLineBatch};
$('error-banner').querySelector('button').addEventListener('click',clearError);
const pageMeta = {
  hexview:['HEX 报文查看器','HEX & ASCII','BYTES & INTERPRETATION','按偏移查看字节，选择字段，解释整数、浮点数与文本。','hexview'],
  batchtext:['文本批量处理','LOCAL TOOLS','COMPUTE & ORGANIZE','去重、排序、空行、前后缀，在本地完成计算与整理。','batchtext'],
  scaling:['数值缩放与定点数','LOCAL TOOLS','COMPUTE & ORGANIZE','比例、偏移、Q格式、补码、量化，在本地完成计算与整理。','scaling'],
  subnet:['IPv4 子网计算','LOCAL TOOLS','COMPUTE & ORGANIZE','ip、cidr、掩码、网络，在本地完成计算与整理。','subnet'],
  statistics:['数据统计','LOCAL TOOLS','COMPUTE & ORGANIZE','均值、标准差、中位数、百分位，在本地完成计算与整理。','statistics'],

  float:['浮点数转换','IEEE 754','BINARY & PRECISION','在数值与字节之间，准确转换每一位。','float'],
  crc:['CRC 与校验和','16 PRESETS','CHECKSUM & INTEGRITY','从一段报文开始，找到准确的校验结果。','shield'],
  md5:['MD5 文件校验','BATCH READY','FILES & FINGERPRINTS','一个文件，或一整个批次，快速核对每份内容。','fingerprint'],
  base64:['Base64 编解码','RFC 4648','ENCODING & DECODING','文本、字节与文件，在不同形式间自由转换。','encode'],
  codegen:['CRC 代码生成','C99','FROM PARAMETERS TO CODE','选好参数，带走可以直接集成的 C 代码。','code'],
  bytes:['进制与字节工具','PROTOCOL KIT','BITS & BYTES','为寄存器、协议报文与底层调试，多准备一把工具。','bytes'],
  canid:['CAN ID 解析与编码','29 BIT','CAN & PROTOCOL','按字段拆分扩展帧标识符，或组合生成 CAN ID，支持单个与批量转换。','can'],
  json:['JSON 格式化','PRECISION SAFE','STRUCTURE & READABILITY','让复杂数据清晰可读，每一个数字都保持原样。','braces'],
  uuid:['UUID 生成器','UUID v4','IDENTITY & RANDOMNESS','为接口、测试数据和本地开发，生成一批独立标识。','identity'],
  angle:['角度与弧度','DEG · DMS · RAD','ANGLES & ROTATION','十进制度、度分秒与弧度，一次转换，三种表达。','angle'],
  rotation:['三维旋转与四元数','SO(3)','ROTATION & ORIENTATION','从欧拉角到旋转矩阵，让每一种姿态表达都有明确约定。','rotation'],
  regex:['正则表达式','REGEXP','PATTERNS & TEXT','验证模式、检查捕获组，让文本处理更直观。','regex'],
  time:['时间与时间戳','UNIX TIME','DATES & TIMESTAMPS','在日期时间与 Unix 时间戳之间，明确单位与 UTC 偏移。','clock'],
  text:['文本编码与转义','UNICODE · UTF-8','TEXT & ENCODING','Unicode、JSON、HTML 与字节，在不同表达间转换。','letter'],
  url:['URL 与参数','URI · QUERY','URLS & PARAMETERS','分清编码规则，展开地址结构与每一个参数。','link'],
  jwt:['JWT 解析','DECODE ONLY','TOKENS & CLAIMS','在本地查看 Header、Payload 和时间声明。','key'],
  diff:['文本差异对比','LINE DIFF','COMPARE & INSPECT','对照配置、日志与代码，找出每一行变化。','swap'],
  sha256:['SHA-256 校验','256 BIT','FILES & INTEGRITY','分块计算文件指纹，核对下载、固件与构建产物。','hash'],
  markdown:['文件转 Markdown','PDF · DOCX · HTML','DOCUMENTS & MARKDOWN','把文档整理成 Markdown，在本地查看、编辑与打包带走。','markdown']
};
function navigate() {
  currentTool = Object.prototype.hasOwnProperty.call(pageMeta,location.hash.slice(1)) ? location.hash.slice(1) : 'float';
  const [title,badge,eyebrow,description,icon] = pageMeta[currentTool];
  document.querySelectorAll('.tool-panel').forEach(p => { p.hidden = p.id !== 'tool-' + currentTool; });
  document.querySelectorAll('[data-nav]').forEach(a => { a.classList.toggle('active',a.dataset.nav === currentTool); if (a.dataset.nav === currentTool) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current'); });
  $('breadcrumb').textContent = title; $('page-title').textContent = title;
  const chip = document.createElement('span'); chip.textContent = badge; $('page-title').append(chip);
  $('eyebrow').textContent = eyebrow; $('page-description').textContent = description;
  $('heading-icon').querySelector('use').setAttribute('href','#i-' + icon);
  document.title = title + ' · DevBench'; clearError();
}
window.addEventListener('hashchange',navigate);
on('tool-search-input','input',() => {
  const query=$('tool-search-input').value.trim().toLowerCase(); let visible=0;
  document.querySelectorAll('[data-nav]').forEach(link=>{ link.hidden=!(link.textContent+' '+link.dataset.nav+' '+(link.dataset.keywords || '')).toLowerCase().includes(query); if (!link.hidden) ++visible; });
  document.querySelectorAll('[data-nav-group]').forEach(group => { group.hidden = !group.querySelector('[data-nav]:not([hidden])'); });
  $('tool-search-empty').hidden=visible>0;
});
function showBits(bytes,width,little,origin) {
  const info = C.floatInfo(bytes,width,little);
  $('bit-display').replaceChildren();
  for (const [className,bits,caption] of [['sign',info.sign,'符号 · 1 bit'],['exponent',info.exponentBits,'指数 · ' + info.exponentBits.length + ' bits'],['fraction',info.fraction,'尾数 · ' + info.fraction.length + ' bits']]) {
    const group = document.createElement('div'); group.className = 'bit-group bit-' + className;
    const digits = document.createElement('div'); digits.className = 'bit-digits';
    for (const bit of bits) { const span = document.createElement('span'); span.textContent = bit; digits.append(span); }
    const cap = document.createElement('div'); cap.className = 'bit-caption'; cap.textContent = caption;
    group.append(digits,cap); $('bit-display').append(group);
  }
  $('bit-origin').textContent = origin;
  const exponent = info.exponent === (width === 32 ? 255 : 2047) ? '特殊值' : info.unbiased.toString();
  $('bit-details').replaceChildren();
  for (const [label,value,desc] of [['符号位 Sign',info.sign,info.sign === '1' ? '负数' : '正数'],['指数 Exponent',info.exponent.toString(),'实际指数 ' + exponent],['数值类型',info.kind,width === 32 ? 'Float32 · bias 127' : 'Float64 · bias 1023']]) {
    const cell = document.createElement('div'); cell.textContent = label;
    const strong = document.createElement('strong'); strong.textContent = value;
    const small = document.createElement('small'); small.textContent = desc; strong.append(small); cell.append(strong); $('bit-details').append(cell);
  }
}
function floatSettings() { return {width:Number(getSegment('float-width')),little:getSegment('float-endian') === 'little'}; }
function encodeFloat() {
  $('float-hex').textContent = '—';
  const {width,little} = floatSettings(), bytes = C.floatEncode($('float-input').value,width,little);
  $('float-hex').textContent = C.bytesHex(bytes);
  $('float-byte-label').textContent = `${width / 8} 字节 · ${little ? 'Little' : 'Big'}-endian`;
  showBits(bytes,width,little,'来自左侧编码结果');
}
function decodeFloat() {
  $('float-decimal').textContent = '—';
  const {width,little} = floatSettings(), bytes = C.parseHex($('hex-input').value);
  $('float-decimal').textContent = textValue(C.floatDecode(bytes,width,little));
  $('float-value-label').textContent = `IEEE 754 · Float${width}`;
  showBits(bytes,width,little,'来自右侧解码输入');
}
function refreshFloat() {
  floatBatchUI();
  if (getSegment('float-mode') === 'batch') return;
  const {width} = floatSettings(); encodeFloat(); $('hex-input').value = $('float-hex').textContent; decodeFloat();
  $('hex-required').textContent = '需要 ' + width / 8 + ' 个字节';
  $('bit-origin').textContent = '来自左侧编码结果';
}
function invalidateFloatBatch() {
  invalidateLineBatch('float-batch', '输入或设置已变更，等待批量转换');
}
function floatBatchUI() {
  const {width,little} = floatSettings(), decode = $('float-batch-direction').value === 'decode';
  $('float-batch-label').firstChild.textContent = decode ? '十六进制字节 ' : '浮点数值 ';
  $('float-batch-label').querySelector('span').textContent = decode ? `每行恰好 ${width / 8} 字节，支持空格或 0x 前缀` : '每行一个，支持 Pi / π、科学计数法';
  $('float-batch-input').placeholder = decode ? [1,-0.125,3.1415926].map(value => C.bytesHex(C.floatEncode(value,width,little))).join('\n') : '1.0\n-0.125\nPi\nInfinity';
  $('float-batch-meta').textContent = `Float${width} · ${little ? 'LE' : 'BE'} · ${decode ? 'HEX → 浮点数' : '浮点数 → HEX'}`;
  invalidateFloatBatch();
}
function convertFloatBatch() {
  var settings = floatSettings(), direction = $('float-batch-direction').value;
  return runLineBatch('float-batch', function (chunk) {
    return C.floatBatch(chunk, settings.width, settings.little, direction);
  }, function (row, line) {
    return row.error ? '错误（第 ' + line + ' 行）：' + row.error : row.output;
  });
}
segment('float-mode',() => {
  const batch = getSegment('float-mode') === 'batch';
  $('float-single').hidden = batch; $('float-batch').hidden = !batch; clearError();
  if (!batch) refreshFloat();
});
segment('float-width',refreshFloat);
segment('float-endian',() => {
  refreshFloat();
  if (getSegment('float-mode') === 'batch' && $('float-batch-input').value.trim()) return convertFloatBatch();
});
on('float-batch-direction','change',floatBatchUI);
on('float-batch-input','input',invalidateFloatBatch);
on('float-batch-convert','click',convertFloatBatch);
on('float-batch-input','keydown',e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); return convertFloatBatch(); } });
on('float-batch-clear','click',() => { $('float-batch-input').value = ''; invalidateFloatBatch(); });
on('float-batch-example','click',() => {
  const {width,little} = floatSettings(), values = ['1','-0.125','3.1415926','-0','1e-40','Infinity','NaN'];
  $('float-batch-input').value = ($('float-batch-direction').value === 'decode' ? values.map(value => C.bytesHex(C.floatEncode(value,width,little))) : values).join('\n');
  return convertFloatBatch();
});
on('float-batch-download','click',() => {
  if (!$('float-batch-output').value) throw new Error('请先完成批量转换。');
  const {width,little} = floatSettings();
  download($('float-batch-output').value + '\n',`float${width}-${little ? 'le' : 'be'}-${$('float-batch-direction').value}.txt`,'text/plain;charset=utf-8');
});
on('float-encode','click',encodeFloat); on('float-decode','click',decodeFloat);
on('float-input','keydown',e => { if (e.key === 'Enter') encodeFloat(); });
on('hex-input','keydown',e => { if (e.key === 'Enter') decodeFloat(); });
on('float-transfer','click',() => { if ($('float-hex').textContent === '—') encodeFloat(); $('hex-input').value = $('float-hex').textContent; decodeFloat(); });
document.querySelectorAll('[data-float-example]').forEach(button => button.addEventListener('click',safely(() => { $('float-input').value = button.dataset.floatExample; encodeFloat(); })));
function createConfig(prefix) {
  $(prefix + '-config').innerHTML = `<label for="${prefix}-preset">内置算法</label><select id="${prefix}-preset">${C.presets.map((p,i) => `<option value="${i}">${p.name} · ${p.alias}</option>`).join('')}<option value="custom">自定义参数</option></select><div class="form-grid space-top"><div><label for="${prefix}-width">Width 位宽</label><select id="${prefix}-width"><option>8</option><option>16</option><option>32</option></select></div><div><label for="${prefix}-poly">Poly 多项式 · HEX</label><input id="${prefix}-poly" class="mono" spellcheck="false"></div><div><label for="${prefix}-init">Init 初始值 · HEX</label><input id="${prefix}-init" class="mono" spellcheck="false"></div><div><label for="${prefix}-xorout">XorOut 异或值 · HEX</label><input id="${prefix}-xorout" class="mono" spellcheck="false"></div></div><div class="check-row"><label class="check-label"><input type="checkbox" id="${prefix}-refin">RefIn 输入反射</label><label class="check-label"><input type="checkbox" id="${prefix}-refout">RefOut 输出反射</label></div><p class="param-help">Poly 使用正常表示，省略最高项。<br>Check 是 ASCII “123456789” 的标准校验值。</p><div class="preset-check" id="${prefix}-check"></div>`;
  function load() {
    const value = $(prefix + '-preset').value;
    if (value === 'custom') return;
    const p = C.presets[Number(value)];
    $(prefix + '-width').value = String(p.width);
    for (const k of ['poly','init','xorout']) $(prefix + '-' + k).value = C.hex(p[k],p.width);
    for (const k of ['refin','refout']) $(prefix + '-' + k).checked = p[k];
    $(prefix + '-check').textContent = 'Check = 0x' + C.hex(p.check,p.width) + ' · ' + p.alias;
  }
  $(prefix + '-preset').addEventListener('change',() => { load(); invalidate(); });
  function invalidate() {
    if (prefix === 'crc') { ++crcFileRevision; $('crc-results').textContent = '参数已变更，请重新计算'; $('checksum-results').replaceChildren(); }
    else { $('codegen-output').textContent = ''; $('codegen-meta').textContent = '参数已变更，请重新生成'; }
  }
  for (const k of ['width','poly','init','xorout','refin','refout']) $(prefix + '-' + k).addEventListener(k === 'poly' || k === 'init' || k === 'xorout' ? 'input' : 'change',() => { $(prefix + '-preset').value = 'custom'; $(prefix + '-check').textContent = '自定义参数 · 计算 / 生成时验证'; invalidate(); });
  load();
}
function readConfig(prefix) {
  const p = {width:Number($(prefix + '-width').value)};
  for (const k of ['poly','init','xorout']) { const value = $(prefix + '-' + k).value.trim().replace(/^0x/i,''); if (!/^[a-f0-9]{1,8}$/i.test(value)) throw new Error(k + ' 需要 1–8 位十六进制数。'); p[k] = parseInt(value,16); }
  for (const k of ['refin','refout']) p[k] = $(prefix + '-' + k).checked;
  return C.validateCRC(p);
}
createConfig('crc'); createConfig('codegen');
function calcCRC() {
  $('crc-results').textContent = '等待有效输入'; $('checksum-results').replaceChildren();
  const bytes = C.parseHex($('crc-input').value), p = readConfig('crc');
  showCRC(C.crc(bytes,p),C.checksums(bytes),bytes.length,p);
}
function showCRC(result,sums,count,p) {
  const h=C.hex(result,p.width),be=C.parseHex(h);
  $('checksum-results').replaceChildren();
  $('crc-byte-count').textContent = count + ' 字节';
  $('crc-results').innerHTML = '<div class="result-label">CRC 校验结果<button class="icon-button" data-copy="crc-value" aria-label="复制 CRC"><svg><use href="#i-copy"/></svg></button></div><output id="crc-value" class="crc-main-result"></output><div class="byte-orders"><div>大端 BE<strong id="crc-be"></strong></div><div>小端 LE<strong id="crc-le"></strong></div></div>';
  $('crc-value').textContent = '0x' + h; $('crc-be').textContent = C.bytesHex(be); $('crc-le').textContent = C.bytesHex([...be].reverse());
  for (const [key,label,width] of [['sum8','SUM-8 累加和',8],['sum16','SUM-16 累加和',16],['sum32','SUM-32 累加和',32],['xor8','XOR-8 异或和',8],['lrc','LRC-8 纵向校验',8]]) {
    const cell = document.createElement('div'); cell.className = 'checksum-item';
    const title = document.createElement('span'); title.textContent = label;
    const value = document.createElement('strong'); value.textContent = C.hex(sums[key],width); cell.append(title,value); $('checksum-results').append(cell);
  }
}
on('crc-calculate','click',()=>crcImportedFile ? calculateCRCFile(crcImportedFile) : calcCRC());
let crcFileRevision = 0;
let crcImportedFile=null;
function runFileJob(file, mode, p, onProgress) {
  function localJob() {
    return Promise.resolve().then(function () {
      return DevFileProcessing(file, mode, p, onProgress, true);
    });
  }
  if (typeof Worker !== 'function' || (typeof location !== 'undefined' && location.protocol === 'file:')) return localJob();
  return new Promise(function (resolve, reject) {
    var worker;
    function fallback() {
      if (worker) worker.terminate();
      resolve(localJob());
    }
    try {
      worker = new Worker('./file-worker.js');
      worker.onmessage = function (event) {
        var data = event.data;
        if (data.progress !== undefined) {
          if (onProgress) onProgress(data.progress);
          return;
        }
        worker.terminate();
        if (data.error) reject(Error(data.error));
        else resolve(data);
      };
      worker.onerror = fallback;
      worker.postMessage({file:file, mode:mode, p:p});
    } catch (_) { fallback(); }
  });
}
async function calculateCRCFile({file,mode}) {
  const revision=++crcFileRevision,p=readConfig('crc');
  $('crc-results').textContent='正在分块计算文件';$('checksum-results').replaceChildren();
  try {
    const data=await runFileJob(file,mode,p,progress=>{if(revision===crcFileRevision)$('crc-file-status').textContent='正在计算 '+Math.round(progress*100)+'%';});
    if(revision!==crcFileRevision)return;
    showCRC(data.crc,data.sums,data.count,p);$('crc-file-status').textContent='已计算：'+file.name+'（'+(mode==='crc-binary'?'二进制原始字节':'HEX 文本解析字节')+'，分块读取）';
  } catch(e) {if(revision!==crcFileRevision)return;$('crc-results').textContent='文件导入失败';$('crc-file-status').textContent=e.message;throw e;}
}
function bindCRCFile(id,mode) {
  on(id,'change',async()=>{const file=$(id).files[0];if(!file)return;const imported={file,mode};crcImportedFile=imported;$('crc-input').value='';try{await calculateCRCFile(imported);}finally{$(id).value='';}});
}
bindCRCFile('crc-file','crc');
bindCRCFile('crc-binary-file','crc-binary');
$('crc-input').addEventListener('input',() => { ++crcFileRevision; crcImportedFile=null; $('crc-file-status').textContent = ''; });
$('crc-example').addEventListener('click',() => { ++crcFileRevision; crcImportedFile=null; $('crc-file-status').textContent = ''; });

on('crc-example','click',() => { $('crc-input').value = '31 32 33 34 35 36 37 38 39'; calcCRC(); });
on('crc-input','input',() => { $('crc-results').textContent = '数据已变更，请重新计算'; $('checksum-results').replaceChildren(); try { $('crc-byte-count').textContent = C.parseHex($('crc-input').value).length + ' 字节'; } catch (_) { $('crc-byte-count').textContent = 'HEX 格式待修正'; } });
function generateCode() {
  $('codegen-output').textContent = '';
  const p = readConfig('codegen'), mode = $('codegen-method').value === 'table';
  const code = C.generateC(p,mode,$('codegen-name').value.trim());
  $('codegen-output').textContent = code;
  $('codegen-meta').textContent = `C99 · CRC-${p.width} · ${mode ? '256 项查表' : '逐位运算'} · Check 0x${C.hex(C.crc(encoder.encode('123456789'),p),p.width)}`;
}
on('codegen-generate','click',generateCode);
for (const id of ['codegen-method','codegen-name']) on(id,id.endsWith('name') ? 'input' : 'change',() => { $('codegen-output').textContent = ''; $('codegen-meta').textContent = '设置已变更，请重新生成'; });
on('codegen-download','click',() => { if (!$('codegen-output').textContent) throw new Error('请先生成有效代码。'); download($('codegen-output').textContent,$('codegen-name').value.trim() + '.c','text/x-c;charset=utf-8'); });
let md5Rows = [], md5Id = 0, worker;
function fileSize(n) { return n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KiB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MiB' : (n / 1073741824).toFixed(2) + ' GiB'; }
function renderMD5() {
  const body = $('md5-list'); body.replaceChildren();
  if (!md5Rows.length) { const row = body.insertRow(); const cell = row.insertCell(); cell.colSpan = 4; cell.className = 'empty-state'; cell.textContent = '每个文件都会拥有独立的进度和校验结果。'; }
  const expected = $('md5-expected').value.trim().toLowerCase(), validExpected = /^[0-9a-f]{32}$/.test(expected);
  for (const item of md5Rows) {
    const row = body.insertRow(), file = row.insertCell(), hash = row.insertCell(), status = row.insertCell(), action = row.insertCell();
    const name = document.createElement('span'); name.className = 'filename'; name.textContent = item.name;
    const size = document.createElement('small'); size.textContent = fileSize(item.size); file.append(name,size);
    const result = document.createElement('span'); result.className = 'hash'; result.textContent = item.hash || '—'; hash.append(result);
    const label = document.createElement('span');
    if (item.error) { label.textContent = '失败：' + item.error; label.className = 'status-bad'; }
    else if (item.hash) { label.textContent = validExpected ? (expected === item.hash ? '✓ 一致' : '不一致') : '✓ 已完成'; label.className = validExpected && expected !== item.hash ? 'status-bad' : 'status-ok'; }
    else { label.textContent = item.progress ? Math.floor(item.progress * 100) + '%' : '排队中'; const progress = document.createElement('progress'); progress.max = 1; progress.value = item.progress || 0; progress.setAttribute('aria-label',item.name + ' 计算进度'); status.append(progress); }
    status.prepend(label);
    const button = document.createElement('button'); button.className = 'text-button'; button.textContent = '复制'; button.disabled = !item.hash; button.addEventListener('click',safely(() => copy(item.hash))); action.append(button);
  }
  const completed = md5Rows.filter(i => i.hash).length;
  $('md5-summary').textContent = md5Rows.length ? `${md5Rows.length} 个文件 · ${completed} 个已完成${expected && !validExpected ? ' · 期望 MD5 格式无效' : ''}` : '尚未添加文件';
  $('md5-export').disabled = !completed;
}
function addFiles(files) {
  if (!files.length) return;
  if (md5Rows.length + files.length > 500) throw new Error('单次最多保留 500 个文件，请清空已完成的列表后重试。');
  if (!worker) {
    worker = new Worker('./md5-worker.js');
    worker.onmessage = e => { const row = md5Rows.find(i => i.id === e.data.id); if (!row) return; Object.assign(row,e.data); renderMD5(); };
    worker.onerror = () => { for (const row of md5Rows) if (!row.hash) row.error = 'Worker 启动或运行失败，请通过本地服务器访问'; renderMD5(); worker.terminate(); worker = null; };
  }
  const jobs = Array.from(files,file => { const id = ++md5Id; md5Rows.push({id,name:file.name,size:file.size,progress:0}); return {id,file}; });
  renderMD5(); worker.postMessage(jobs);
}
on('md5-files','change',() => { addFiles($('md5-files').files); $('md5-files').value = ''; });
for (const event of ['dragenter','dragover']) $('md5-drop').addEventListener(event,e => { e.preventDefault(); $('md5-drop').classList.add('dragging'); });
for (const event of ['dragleave','drop']) $('md5-drop').addEventListener(event,e => { e.preventDefault(); $('md5-drop').classList.remove('dragging'); });
on('md5-drop','drop',e => addFiles(e.dataTransfer.files));
on('md5-clear','click',() => { if (worker) worker.terminate(); worker = null; md5Rows = []; renderMD5(); toast('已清空文件列表'); });
on('md5-expected','input',renderMD5);
on('md5-export','click',() => { const completed = md5Rows.filter(i => i.hash); if (!completed.length) throw new Error('暂无已完成的校验结果。'); download(completed.map(i => i.hash + '  ' + i.name.replace(/[\r\n]/g,'_')).join('\r\n') + '\r\n','checksums.md5','text/plain;charset=utf-8'); });
on('md5-text-calculate','click',() => { $('md5-text-result').textContent = new C.MD5().update(encoder.encode($('md5-text').value)).digest(); });
on('md5-text','input',() => { $('md5-text-result').textContent = '—'; });
let b64Result = null, b64Revision = 0;
function invalidateBase64() { ++b64Revision; b64Result = null; $('b64-output').value = ''; $('b64-stats').textContent = '输入已变更，等待转换'; $('b64-download').disabled = true; }
function base64UI() {
  const isFile = $('b64-source').value === 'file', decode = getSegment('b64-direction') === 'decode';
  $('b64-file-wrap').hidden = !isFile; $('b64-input').hidden = isFile; $('b64-input-label').hidden = isFile;
  $('b64-input-label').textContent = decode ? 'Base64 / Data URL' : $('b64-source').value === 'hex' ? '十六进制字节' : '待编码文本';
  // Hex input has no meaning when decoding Base64; retain a meaningful source selection.
  $('b64-source').options[1].disabled = decode;
  if (decode && $('b64-source').value === 'hex') $('b64-source').value = 'text';
  $('b64-view').disabled = !decode;
  if (!decode) $('b64-view').value = 'text';
  invalidateBase64();
}
segment('b64-direction',base64UI);
on('b64-source','change',base64UI); on('b64-url','change',invalidateBase64); on('b64-input','input',invalidateBase64);
on('b64-file','change',() => { $('b64-file-name').textContent = $('b64-file').files[0]?.name || '选择本地文件'; invalidateBase64(); });
function renderBase64() {
  if (!b64Result) return;
  if (b64Result.direction === 'encode') $('b64-output').value = b64Result.text;
  else if ($('b64-view').value === 'hex') $('b64-output').value = C.bytesHex(b64Result.bytes);
  else {
    try { $('b64-output').value = decoder().decode(b64Result.bytes); }
    catch (_) { $('b64-view').value = 'hex'; $('b64-output').value = C.bytesHex(b64Result.bytes); toast('结果含二进制数据，已切换 HEX 查看'); }
  }
  const b = b64Result; $('b64-stats').textContent = `${b.inputLength.toLocaleString()} ${b.direction === 'encode' ? '字节' : '字符'} → ${b.direction === 'encode' ? b.text.length.toLocaleString() + ' 字符' : b.bytes.length.toLocaleString() + ' 字节'}`;
  $('b64-download').disabled = false;
}
on('b64-view','change',renderBase64);
on('b64-convert','click',async () => {
  invalidateBase64();
  const revision = b64Revision;
  const direction = getSegment('b64-direction'), source = $('b64-source').value, url = $('b64-url').checked;
  const file = $('b64-file').files[0];
  if (source === 'file' && !file) throw new Error('请先选择文件。');
  const limit = 32 * 1024 * 1024;
  if (source === 'file' && file.size > limit) throw new Error('Base64 文件最大支持 32 MiB。');
  if (source !== 'file' && $('b64-input').value.length > limit) throw new Error('Base64 输入最大支持 32 MiB 字符。');
  const button = $('b64-convert'); button.disabled = true;
  try {
    if (direction === 'encode') {
      const bytes = source === 'file' ? new Uint8Array(await file.arrayBuffer()) : source === 'hex' ? C.parseHex($('b64-input').value) : encoder.encode($('b64-input').value);
      if (bytes.length > limit) throw new Error('编码数据最大支持 32 MiB。');
      if (revision !== b64Revision) return;
      b64Result = {direction,text:C.encodeBase64(bytes,url),inputLength:bytes.length,name:(file && source === 'file' ? file.name : 'encoded') + '.base64.txt'};
    } else {
      const input = source === 'file' ? await file.text() : $('b64-input').value;
      if (revision !== b64Revision) return;
      b64Result = {direction,bytes:C.decodeBase64(input,url),inputLength:input.length,name:source === 'file' ? (file.name.replace(/\.(?:base64|b64|txt)$/i,'') + '.decoded') : 'decoded.bin'};
    }
    renderBase64();
  } finally { button.disabled = false; }
});
on('b64-clear','click',() => { $('b64-input').value = ''; $('b64-file').value = ''; $('b64-file-name').textContent = '选择本地文件'; invalidateBase64(); });
on('b64-download','click',() => { if (!b64Result) throw new Error('请先完成转换。'); download(b64Result.direction === 'encode' ? b64Result.text : b64Result.bytes,b64Result.name); });
function convertInteger() {
  $('int-results').replaceChildren();
  const result = C.integerConvert($('int-input').value,Number($('int-base').value),Number($('int-width').value),$('int-signed').checked,$('int-little').checked);
  for (const [name,value] of [['DEC',result.decimal],['HEX',result.hex],['BIN',result.binary],['BYTES',C.bytesHex(result.bytes)]]) {
    const row = document.createElement('div'), label = document.createElement('span'), output = document.createElement('output'), button = document.createElement('button');
    label.textContent = name; output.textContent = value; button.className = 'text-button'; button.textContent = '复制'; button.addEventListener('click',safely(() => copy(value))); row.append(label,output,button); $('int-results').append(row);
  }
}
on('int-convert','click',convertInteger);
for (const id of ['int-input','int-base','int-width','int-signed','int-little']) on(id,id === 'int-input' ? 'input' : 'change',() => $('int-results').replaceChildren());
function reverseBytes() {
  $('bytes-output').textContent = '—';
  const bytes = C.parseHex($('bytes-input').value), group = $('bytes-group').value === 'all' ? bytes.length || 1 : Number($('bytes-group').value);
  if (bytes.length % group) throw new Error('字节数必须是分组大小的整数倍。');
  const result = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i += group) for (let j = 0; j < group; j++) result[i + j] = bytes[i + group - j - 1];
  $('bytes-output').textContent = C.bytesHex(result);
}
on('bytes-reverse','click',reverseBytes);
on('bytes-input','input',() => { $('bytes-output').textContent = '—'; });
on('bytes-group','change',() => { $('bytes-output').textContent = '—'; });
on('text-to-bytes','click',() => { $('bytes-input').value = C.bytesHex(encoder.encode($('bytes-text').value)); $('bytes-output').textContent = '—'; });
on('bytes-to-text','click',() => { let value; try { value = decoder().decode(C.parseHex($('bytes-input').value)); } catch (e) { if (e instanceof TypeError) throw new Error('这些字节不是有效的 UTF-8 文本。'); throw e; } $('bytes-text').value = value; });
let jsonRevision = 0, jsonMode = false;
function invalidateJSON() { ++jsonRevision; $('json-output').value = ''; $('json-stats').textContent = '输入已变更，等待转换'; for (const id of ['json-download','json-reverse','json-use-output']) $(id).disabled = true; }
function convertJSON(compact,input = $('json-input').value) {
  invalidateJSON();
  const indent = $('json-indent').value === 'tab' ? '\t' : ' '.repeat(Number($('json-indent').value));
  const result = C.formatJSON(input,indent,compact);
  $('json-output').value = result.text; jsonMode = compact;
  $('json-stats').textContent = `✓ ${compact ? '已压缩为单行' : '已格式化'} · ${result.type} · ${result.maxDepth} 层 · ${result.text.length.toLocaleString()} 字符`;
  $('json-download').disabled = false;
  $('json-reverse').disabled = compact; $('json-use-output').disabled = false;
}
on('json-format','click',() => convertJSON(false)); on('json-minify','click',() => convertJSON(true));
on('json-reverse','click',() => {
  const output = $('json-output').value;
  if (!output) throw new Error('请先生成格式化结果。');
  // Read-only output has the same tokens as its input. If indentation alone
  // exceeds the input size limit, compact the original tokens instead.
  convertJSON(true,output.length > 2 * 1024 * 1024 ? $('json-input').value : output);
});
on('json-use-output','click',() => { const output = $('json-output').value; if (!output) throw new Error('暂无可回填的结果。'); $('json-input').value = output; $('json-file').value = ''; invalidateJSON(); toast('结果已回填到输入，可继续格式化或压缩'); });
on('json-input','input',invalidateJSON);
on('json-indent','change',() => { if ($('json-output').value) convertJSON(jsonMode); });
on('json-example','click',() => { $('json-input').value = '{"device":"sensor-01","serial":18446744073709551615,"values":[3.1415926,true,null],"config":{"baudRate":115200,"enabled":true}}'; convertJSON(false); });
on('json-clear','click',() => { $('json-input').value = ''; $('json-file').value = ''; invalidateJSON(); });
on('json-file','change',async () => {
  const file = $('json-file').files[0]; if (!file) return;
  invalidateJSON(); const revision = jsonRevision;
  try {
    if (file.size > 2 * 1024 * 1024) throw new Error('JSON 文件最大支持 2 MiB。');
    const input = await file.text(); if (revision !== jsonRevision) return;
    $('json-input').value = input.replace(/^\uFEFF/,''); convertJSON(false);
  } finally { $('json-file').value = ''; }
});
on('json-download','click',() => { if (!$('json-output').value) throw new Error('请先格式化或压缩有效 JSON。'); download($('json-output').value,'formatted.json','application/json;charset=utf-8'); });
let uuidValues = [];
function renderUUID() {
  const style = $('uuid-style').value, upper = $('uuid-uppercase').checked;
  $('uuid-output').value = uuidValues.map(uuid => {
    const value = upper ? uuid.toUpperCase() : uuid;
    return style === 'compact' ? value.replace(/-/g,'') : style === 'braces' ? '{' + value + '}' : style === 'urn' ? 'urn:uuid:' + value : value;
  }).join('\n');
  $('uuid-download').disabled = !uuidValues.length;
  $('uuid-stats').textContent = uuidValues.length ? `${uuidValues.length} 个 UUID v4 · 安全随机数 · 每行一个` : '使用浏览器 crypto.getRandomValues · 122 位随机数据';
}
on('uuid-generate','click',() => {
  const raw = $('uuid-count').value.trim(), count = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isInteger(count) || count < 1 || count > 1000) throw new Error('生成数量必须是 1–1000 的整数。');
  if (!window.crypto || !window.crypto.getRandomValues) throw new Error('当前浏览器不支持安全随机数，请使用现代浏览器。');
  const bytes = window.crypto.getRandomValues(new Uint8Array(count * 16));
  uuidValues = Array.from({length:count},(_,i) => C.uuidV4(bytes.subarray(i * 16,i * 16 + 16)));
  renderUUID();
});
on('uuid-style','change',renderUUID); on('uuid-uppercase','change',renderUUID);
on('uuid-count','input',() => { if (uuidValues.length) $('uuid-stats').textContent = `当前结果 ${uuidValues.length} 个 · 新数量将在再次生成时生效`; });
on('uuid-download','click',() => { if (!uuidValues.length) throw new Error('请先生成 UUID。'); download($('uuid-output').value + '\n','uuids.txt','text/plain;charset=utf-8'); });
function createDMSFields(id,title,degrees = 0) {
  const group = document.createElement('fieldset'); group.id = id + '-dms-fields'; group.className = 'dms-input'; group.hidden = true;
  const legend = document.createElement('legend'); legend.className = 'sr-only'; legend.textContent = title + '度分秒'; group.append(legend);
  for (const [part,label,value] of [['sign','正负号','+'],['degrees','度 °',String(degrees)],['minutes','分 ′','0'],['seconds','秒 ″','0']]) {
    const cell = document.createElement('div'), caption = document.createElement('label'); caption.htmlFor = id + '-dms-' + part; caption.textContent = label;
    const field = document.createElement(part === 'sign' ? 'select' : 'input'); field.id = caption.htmlFor; field.className = 'mono'; field.setAttribute('aria-label',title + ' ' + label);
    if (part === 'sign') { for (const [v,text] of [['+','+'],['-','−']]) { const option = document.createElement('option'); option.value = v; option.textContent = text; field.append(option); } }
    else { field.type = 'text'; field.inputMode = part === 'seconds' ? 'decimal' : 'numeric'; field.autocomplete = 'off'; field.spellcheck = false; }
    field.value = value; cell.append(caption,field); group.append(cell);
  }
  $(id).after(group);
  return group;
}
function readDMSFields(id) {
  const values = ['degrees','minutes','seconds'].map(part => $(id + '-dms-' + part).value.trim());
  if (values.some(v => !v)) throw new Error('请完整填写度、分、秒；没有的分量请填 0。');
  return C.parseDMS($(id + '-dms-sign').value + values.join(' '));
}
function setDMSFields(id,value) {
  const match = /^(-?)(\d+)° (\d+)′ ([\d.]+)″$/.exec(C.formatDMS(C.parseDMS(value)));
  $(id + '-dms-sign').value = match[1] || '+';
  ['degrees','minutes','seconds'].forEach((part,i) => $(id + '-dms-' + part).value = match[i + 2]);
}
createDMSFields('angle-input','角度',180);
const angleModes = {
  degrees:{label:'十进制度',help:'支持正负数与科学计数法，例如 180、-45.5、1e2。',examples:[['0','0°'],['90','90°'],['180','180°'],['-45.5','−45.5°']]},
  dms:{label:'度分秒',help:'分别选择正负号，填写度、分、秒。度和分为非负整数，秒可含小数；分、秒小于 60。负号作用于整个角度。',examples:[['30°15′20″','30°15′20″'],['-0°30′00″','−0°30′00″'],['180 0 0','180 0 0']]},
  radians:{label:'弧度',help:'支持有限数值和 π 表达式，例如 1.5707963267948966、pi/2、-3*pi/4。',examples:[['π/2','π/2'],['pi','π'],['2*pi','2π'],['-3*pi/4','−3π/4']]}
};
function invalidateAngle() {
  for (const id of ['angle-radians','angle-degrees','angle-dms','angle-pi']) $(id).textContent = '—';
  $('angle-status').textContent = '输入已变更，等待转换';
}
function convertAngle() {
  invalidateAngle();
  const mode = getSegment('angle-mode');
  const result = mode === 'dms' ? C.convertAngle(textValue(readDMSFields('angle-input')),'degrees') : C.convertAngle($('angle-input').value,mode);
  $('angle-radians').textContent = textValue(result.radians);
  $('angle-degrees').textContent = textValue(result.degrees);
  $('angle-dms').textContent = result.dms;
  $('angle-pi').textContent = '≈ ' + textValue(Number(result.piMultiple.toPrecision(15))) + ' × π rad';
  $('angle-status').textContent = '✓ 转换完成';
}
segment('angle-mode',() => {
  const mode = getSegment('angle-mode'), meta = angleModes[mode];
  $('angle-input-label').textContent = meta.label; $('angle-help').textContent = meta.help;
  $('angle-input').hidden = mode === 'dms'; $('angle-input-label').hidden = mode === 'dms'; $('angle-input-dms-fields').hidden = mode !== 'dms';
  $('angle-input').value = ''; $('angle-input').placeholder = meta.examples[0][0];
  const label = document.createElement('span'); label.textContent = '试一试'; $('angle-examples').replaceChildren(label);
  for (const [value,title] of meta.examples) { const button = document.createElement('button'); button.dataset.angleExample = value; button.textContent = title; $('angle-examples').append(button); }
  invalidateAngle(); updateAngleBatchMode();
  if (getSegment('angle-view') === 'batch') $('angle-batch-input').focus();
  else $(mode === 'dms' ? 'angle-input-dms-degrees' : 'angle-input').focus();
});
$('angle-examples').addEventListener('click',safely(e => { const button = e.target.closest('[data-angle-example]'); if (button) { if (getSegment('angle-mode') === 'dms') setDMSFields('angle-input',button.dataset.angleExample); else $('angle-input').value = button.dataset.angleExample; convertAngle(); } }));
on('angle-convert','click',convertAngle); on('angle-input','input',invalidateAngle);
on('angle-input','keydown',e => { if (e.key === 'Enter') convertAngle(); });
on('angle-input-dms-fields','input',invalidateAngle); on('angle-input-dms-fields','change',invalidateAngle);
on('angle-input-dms-fields','keydown',e => { if (e.key === 'Enter') convertAngle(); });
function updateAngleBatchMode() {
  var mode = getSegment('angle-mode'), meta = angleModes[mode];
  $('angle-batch-label').textContent = meta.label + '（每行一项）';
  $('angle-batch-input').placeholder = meta.examples.map(function (example) { return example[0]; }).join('\n');
  invalidateLineBatch('angle-batch');
}
function convertAngleBatch() {
  var mode = getSegment('angle-mode');
  return runLineBatch('angle-batch', function (chunk) {
    var rows = [];
    chunk.split(/\r\n|\r|\n/).forEach(function (line, index) {
      if (!line.trim()) return;
      try { rows.push({line:index + 1, result:C.convertAngle(line, mode)}); }
      catch (e) { rows.push({line:index + 1, error:e.message}); }
    });
    return rows;
  }, function (row, line) {
    if (row.error) return [line, '', '', '', row.error].join('\t');
    var result = row.result;
    return [line, textValue(result.degrees), result.dms, textValue(result.radians), ''].join('\t');
  }, '原始行号\t十进制度 °\t度分秒 DMS\t弧度 rad\t错误');
}
segment('angle-view', function () {
  var batch = getSegment('angle-view') === 'batch';
  $('angle-single').hidden = batch;
  $('angle-batch').hidden = !batch;
  if (batch) $('angle-batch-input').focus();
});
on('angle-batch-input', 'input', function () { invalidateLineBatch('angle-batch'); });
on('angle-batch-input', 'keydown', function (event) {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    return convertAngleBatch();
  }
});
on('angle-batch-convert', 'click', convertAngleBatch);
on('angle-batch-example', 'click', function () {
  $('angle-batch-input').value = $('angle-batch-input').placeholder;
  return convertAngleBatch();
});
on('angle-batch-clear', 'click', function () {
  $('angle-batch-input').value = '';
  invalidateLineBatch('angle-batch');
});
on('angle-batch-download', 'click', function () {
  var output = $('angle-batch-output').value;
  if (output) download('\uFEFF' + output + '\n', 'angles.tsv', 'text/tab-separated-values;charset=utf-8');
});
updateAngleBatchMode();
const rotationAngleFields = [['rotation-roll','Roll',0],['rotation-pitch','Pitch',0],['rotation-yaw','Yaw',90],['rotation-axis-angle','轴角',90]];
for (const [id,title,value] of rotationAngleFields) createDMSFields(id,title,value);
function syncRotationDMS() {
  const dms = $('rotation-unit').value === 'dms';
  for (const [id] of rotationAngleFields) {
    $(id).hidden = dms; $(id + '-dms-fields').hidden = !dms;
    $(id).previousElementSibling.htmlFor = dms ? id + '-dms-degrees' : id;
  }
}
let rotationResult = null;
function invalidateRotation() {
  for (const kind of ['conjugate','negative']) $('rotation-' + kind + '-output').textContent = '—';
  rotationResult = null; $('rotation-matrix-output').textContent = '—'; $('rotation-quaternion-output').textContent = '—';
  $('rotation-quality').textContent = '—'; $('rotation-status').textContent = '参数已变更，等待转换';
  $('rotation-copy-json').disabled = true; $('rotation-download').disabled = true;
}
function rotationUI() {
  const source = $('rotation-source').value;
  for (const kind of ['euler','axis','matrix','quaternion']) $('rotation-' + kind).hidden = source !== kind;
  $('rotation-unit-wrap').hidden = !['euler','axis'].includes(source); invalidateRotation();
}
function rotationNumbers(input,size) {
  let values;
  const text = input.trim();
  if (text.startsWith('[')) {
    try { const parsed = JSON.parse(text); values = size === 9 && Array.isArray(parsed) && parsed.length === 3 && parsed.every(row => Array.isArray(row) && row.length === 3) ? parsed.flat() : parsed; }
    catch (_) { throw new Error('旋转参数 JSON 格式无效。'); }
    if (!Array.isArray(values) || values.length !== size || !values.every(Number.isFinite)) throw new Error('需要恰好 ' + size + ' 个有限数值。');
  } else {
    const tokens = text.split(/[\s,]+/).filter(Boolean);
    if (tokens.length !== size) throw new Error('需要恰好 ' + size + ' 个数值。');
    values = tokens.map(value => { const number = Number(value); if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value) || !Number.isFinite(number)) throw new Error('旋转参数需要有限十进制数值。'); return number; });
  }
  return values;
}
function rotationDisplayNumber(value) { return Math.abs(value) <= 4 * Number.EPSILON ? '0' : Number(value.toPrecision(15)).toString(); }
function convertRotation() {
  invalidateRotation();
  const source = $('rotation-source').value, mode = $('rotation-unit').value;
  const angle = id => mode === 'dms' ? C.convertAngle(textValue(readDMSFields(id)),'degrees') : C.convertAngle($(id).value,mode);
  const turns = a => {
    if (mode !== 'radians') return a.degrees % 90 === 0 ? a.degrees / 90 : NaN;
    const count = a.radians / (Math.PI/2);
    return count * (Math.PI/2) === a.radians ? count : NaN;
  };
  let q, exact;
  if (source === 'euler') {
    const angles = ['rotation-roll','rotation-pitch','rotation-yaw'].map(angle);
    const active = angles.findIndex(a => a.radians !== 0);
    if (angles.filter(a => a.radians !== 0).length <= 1) {
      const index = Math.max(active,0);
      exact = C.coordinateQuarterTurn([0,1,2].map(i => Number(i === index)),turns(angles[index]));
    }
    q = exact ? exact.quaternion : C.eulerToQuaternion(...angles.map(a => a.radians));
  } else if (source === 'axis') {
    const axis = rotationNumbers($('rotation-axis-input').value,3), a = angle('rotation-axis-angle');
    exact = C.coordinateQuarterTurn(axis,turns(a));
    q = exact ? exact.quaternion : C.axisAngleToQuaternion(axis,a.radians);
  }
  else if (source === 'quaternion') q = C.normalizeQuaternion(rotationNumbers($('rotation-quaternion-input').value,4));
  else {
    const entries = rotationNumbers($('rotation-matrix-input').value,9);
    q = C.matrixToQuaternion([entries.slice(0,3),entries.slice(3,6),entries.slice(6,9)]);
  }
  const matrix = exact ? exact.matrix : C.quaternionToMatrix(q), quality = C.rotationMatrixQuality(matrix);
  rotationResult = {convention:'right-handed active rotation; column vectors v_prime = R * v; Hamilton quaternion [w,x,y,z]; R = Rz(yaw) * Ry(pitch) * Rx(roll)',matrix,quaternion:{w:q[0],x:q[1],y:q[2],z:q[3]}};
  const conjugate = q.map((v,i) => (i === 0 ? v : -v) || 0), negative = q.map(v => -v || 0);
  rotationResult.conjugateQuaternion = {w:conjugate[0],x:conjugate[1],y:conjugate[2],z:conjugate[3]};
  rotationResult.equivalentQuaternion = {w:negative[0],x:negative[1],y:negative[2],z:negative[3]};
  for (const [kind,values] of [['conjugate',conjugate],['negative',negative]]) $('rotation-' + kind + '-output').textContent = '[' + values.map(rotationDisplayNumber).join(', ') + ']';
  $('rotation-matrix-output').textContent = matrix.map(row => row.map(rotationDisplayNumber).join('  ')).join('\n');
  $('rotation-quaternion-output').textContent = '[' + q.map(rotationDisplayNumber).join(', ') + ']';
  $('rotation-quality').textContent = `det(R) = ${rotationDisplayNumber(quality.det)} · 正交误差 ${quality.orthogonalError.toExponential(2)} · |q| = ${rotationDisplayNumber(Math.hypot(...q))}`;
  $('rotation-status').textContent = '✓ 转换完成'; $('rotation-copy-json').disabled = false; $('rotation-download').disabled = false;
}
on('rotation-source','change',rotationUI); on('rotation-unit','change',() => { syncRotationDMS(); invalidateRotation(); });
for (const [id] of rotationAngleFields) { on(id + '-dms-fields','input',invalidateRotation); on(id + '-dms-fields','change',invalidateRotation); }
for (const id of ['rotation-roll','rotation-pitch','rotation-yaw','rotation-axis-input','rotation-axis-angle','rotation-matrix-input','rotation-quaternion-input']) on(id,'input',invalidateRotation);
on('rotation-convert','click',convertRotation);
on('rotation-example','click',() => {
  $('rotation-unit').value = 'degrees'; $('rotation-roll').value = '0'; $('rotation-pitch').value = '0'; $('rotation-yaw').value = '90';
  $('rotation-axis-input').value = '0 0 1'; $('rotation-axis-angle').value = '90'; $('rotation-matrix-input').value = '0 -1 0\n1 0 0\n0 0 1';
  for (const [id,,value] of rotationAngleFields) setDMSFields(id,String(value)); syncRotationDMS();
  $('rotation-quaternion-input').value = '0.7071067811865476 0 0 0.7071067811865476'; convertRotation();
});
on('rotation-copy-json','click',() => { if (!rotationResult) throw new Error('请先完成旋转转换。'); return copy(JSON.stringify(rotationResult,null,2)); });
on('rotation-download','click',() => { if (!rotationResult) throw new Error('请先完成旋转转换。'); download(JSON.stringify(rotationResult,null,2),'rotation.json','application/json;charset=utf-8'); });
const regexPresets = {
  email:{pattern:'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}',flags:'g',text:'联系 dev@example.com 或 test+tool@example.org'},
  ipv4:{pattern:'\\b(?:(?:25[0-5]|2[0-4]\\d|1\\d{2}|[1-9]?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1\\d{2}|[1-9]?\\d)\\b',flags:'g',text:'服务器 192.168.1.10，回环 127.0.0.1，错误 256.1.2.3'},
  hex:{pattern:'\\b(?:0x)?[0-9A-F]{2}\\b',flags:'gi',text:'01 03 0xAB ff 1234'},
  uuid:{pattern:'\\b[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\b',flags:'gi',text:'550e8400-e29b-41d4-a716-446655440000'},
  date:{pattern:'\\b(?<year>\\d{4})-(?<month>0[1-9]|1[0-2])-(?<day>0[1-9]|[12]\\d|3[01])\\b',flags:'g',text:'2026-10-25 / 2026-13-01 / 2026-02-31（最后一项仅格式有效）'},
  number:{pattern:'[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?',flags:'gi',text:'电压 -3.5 V，电流 +0.12 A，采样率 1e3 Hz'},
  url:{pattern:'https?://[^\\s<>"\']+',flags:'gi',text:'文档 https://example.com/docs?q=1 与 http://localhost:8765/'}
};
let regexWorker = null, regexTimer = null, regexOutputAction = null;
function stopRegex() { if (regexWorker) regexWorker.terminate(); regexWorker = null; clearTimeout(regexTimer); $('regex-run').disabled = false; }
function invalidateRegex() {
  stopRegex(); $('regex-status').textContent = '输入已变更，等待执行'; $('regex-matches').replaceChildren();
  $('regex-output').value = ''; $('regex-download').disabled = true; regexOutputAction = null;
}
// Keep the built-in date example usable on engines without named groups.
try { new RegExp('(?<year>\\d{4})'); }
catch (_) { regexPresets.date.pattern = '\\b(\\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])\\b'; }
function regexUI() {
  invalidateRegex(); const action = $('regex-action').value;
  $('regex-replacement-wrap').hidden = action !== 'replace'; $('regex-matches').hidden = action !== 'match';
  $('regex-output-wrap').hidden = action === 'match'; $('regex-pattern').disabled = action === 'escape'; $('regex-flags').disabled = action === 'escape';
}
function renderRegex(result) {
  $('regex-status').textContent = result.action === 'escape' ? '✓ 已转义' : `${result.count} ${result.action === 'split' ? '项' : '处匹配'}${result.truncated ? ' · 结果已截断' : ''}`;
  if (result.action !== 'match') { $('regex-output').value = result.output; regexOutputAction = result.action; $('regex-download').disabled = false; return; }
  const container = $('regex-matches'); container.replaceChildren();
  if (!result.matches.length) { const empty = document.createElement('p'); empty.className = 'quiet'; empty.textContent = '没有找到匹配。'; container.append(empty); }
  result.matches.forEach((match,index) => {
    const item = document.createElement('div'); item.className = 'regex-match';
    const heading = document.createElement('strong'); heading.textContent = `#${index + 1} · [${match.start}, ${match.end})`;
    const content = document.createElement('code'); content.textContent = JSON.stringify(match.text);
    const groups = document.createElement('pre'); groups.textContent = JSON.stringify({groups:match.groups,named:match.named,indices:match.indices},null,2);
    item.append(heading,content,groups); container.append(item);
  });
}
on('regex-action','change',regexUI);
on('regex-preset','change',() => { const preset = regexPresets[$('regex-preset').value]; if (!preset) return; $('regex-pattern').value = preset.pattern; $('regex-flags').value = preset.flags; $('regex-text').value = preset.text; invalidateRegex(); });
for (const id of ['regex-pattern','regex-flags','regex-text','regex-replacement']) on(id,'input',() => { if (['regex-pattern','regex-flags'].includes(id)) $('regex-preset').value = 'custom'; invalidateRegex(); });
on('regex-run','click',() => {
  invalidateRegex(); $('regex-status').textContent = '正在执行…'; $('regex-run').disabled = true;
  regexWorker = new Worker('./regex-worker.js');
  const instance = regexWorker;
  regexTimer = setTimeout(() => { if (instance !== regexWorker) return; stopRegex(); $('regex-status').textContent = '执行超时'; error('正则执行超过 1.5 秒，已终止。请缩小输入或调整表达式。'); },1500);
  regexWorker.onmessage = event => { if (instance !== regexWorker) return; stopRegex(); if (event.data.error) { $('regex-status').textContent = '执行失败'; error(event.data.error); } else renderRegex(event.data.result); };
  regexWorker.onerror = () => { if (instance !== regexWorker) return; stopRegex(); $('regex-status').textContent = '执行失败'; error('正则 Worker 无法启动，请通过本地 HTTP 服务访问。'); };
  regexWorker.postMessage({pattern:$('regex-pattern').value,flags:$('regex-flags').value,text:$('regex-text').value,replacement:$('regex-replacement').value,action:$('regex-action').value});
});
on('regex-download','click',() => { if (!regexOutputAction) throw new Error('请先执行正则操作。'); download($('regex-output').value,regexOutputAction === 'split' ? 'regex-split.json' : 'regex-result.txt','text/plain;charset=utf-8'); });
function invalidateTimeStamp() { for (const id of ['time-date-output','time-date-zone','time-stamp-iso']) $(id).textContent = '—'; }
function invalidateTimeDate() { for (const id of ['time-seconds-output','time-milliseconds-output','time-integer-seconds','time-date-iso']) $(id).textContent = '—'; }
function invalidateTime() { invalidateTimeStamp(); invalidateTimeDate(); }
function convertTimeStamp() {
  invalidateTimeStamp();
  const result = C.timestampInfo(C.parseTimestamp($('time-stamp-input').value,$('time-stamp-unit').value),$('time-offset').value);
  $('time-date-output').textContent = result.datetime; $('time-date-zone').textContent = 'UTC' + result.offset;
  $('time-stamp-iso').textContent = result.iso;
}
function convertTimeDate() {
  invalidateTimeDate(); const result = C.datetimeToTimestamp($('time-date-input').value,$('time-offset').value);
  $('time-seconds-output').textContent = result.seconds; $('time-milliseconds-output').textContent = result.milliseconds;
  $('time-integer-seconds').textContent = '向下取整的 Unix 整秒：' + result.integerSeconds;
  $('time-date-iso').textContent = 'UTC：' + result.iso;
}
on('time-zone','change',() => { if ($('time-zone').value !== 'custom') $('time-offset').value = $('time-zone').value; invalidateTime(); });
on('time-offset','input',() => { $('time-zone').value = 'custom'; invalidateTime(); });
on('time-local-offset','click',() => { $('time-offset').value = C.formatUTCOffset(-new Date().getTimezoneOffset()); $('time-zone').value = 'custom'; invalidateTime(); toast('已使用本机此刻的 UTC 偏移'); });
on('time-stamp-input','input',invalidateTimeStamp); on('time-stamp-unit','change',invalidateTimeStamp);
on('time-date-input','input',invalidateTimeDate);
on('time-stamp-convert','click',convertTimeStamp); on('time-date-convert','click',convertTimeDate);
on('time-stamp-input','keydown',e => { if (e.key === 'Enter') convertTimeStamp(); });
on('time-date-input','keydown',e => { if (e.key === 'Enter') convertTimeDate(); });
on('time-fill-stamp','click',() => { const now = Date.now(); $('time-stamp-input').value = $('time-stamp-unit').value === 'seconds' ? C.formatTimestampSeconds(now) : String(now); convertTimeStamp(); });
on('time-fill-date','click',() => { $('time-date-input').value = C.timestampInfo(Date.now(),$('time-offset').value).datetime.replace(' ','T'); convertTimeDate(); });
function refreshTimeClock() { const now = Date.now(); $('time-now-seconds').textContent = String(Math.floor(now/1000)); $('time-now-milliseconds').textContent = String(now); }
refreshTimeClock(); setInterval(refreshTimeClock,1000);
const X = DevExtras;
function invalidateText() { $('text-output').value = ''; for (const id of ['text-reverse','text-use-output','text-download']) $(id).disabled = true; }
const textPairs = {'unicode-encode':'unicode-decode','unicode-decode':'unicode-encode','json-encode':'json-decode','json-decode':'json-encode','html-encode':'html-decode','html-decode':'html-encode','utf8-encode':'utf8-decode','utf8-decode':'utf8-encode'};
function convertText() { invalidateText(); $('text-output').value = X.textConvert($('text-input').value,$('text-action').value); for (const id of ['text-reverse','text-use-output','text-download']) $(id).disabled = false; }
on('text-convert','click',convertText); on('text-input','input',invalidateText); on('text-action','change',invalidateText);
on('text-clear','click',() => { $('text-input').value=''; invalidateText(); });
on('text-use-output','click',() => { $('text-input').value=$('text-output').value; invalidateText(); });
on('text-reverse','click',() => { $('text-input').value=$('text-output').value; $('text-action').value=textPairs[$('text-action').value]; convertText(); });
on('text-download','click',() => download($('text-output').value,'converted.txt','text/plain;charset=utf-8'));
on('text-example','click',() => { const action=$('text-action').value, plain='你好 👋\n<device id="1"> & test'; $('text-input').value=action.endsWith('decode') ? X.textConvert(plain,textPairs[action]) : plain; convertText(); });
function invalidateURL() { $('url-output').value=''; $('url-use-output').disabled=true; $('url-download').disabled=true; }
function convertURL() { invalidateURL(); $('url-output').value=X.urlConvert($('url-input').value,$('url-action').value); $('url-use-output').disabled=false; $('url-download').disabled=false; }
on('url-convert','click',convertURL); on('url-input','input',invalidateURL); on('url-action','change',invalidateURL);
on('url-clear','click',() => { $('url-input').value=''; invalidateURL(); });
on('url-use-output','click',() => { const pairs={'query':'build-query','build-query':'query','component-encode':'component-decode','component-decode':'component-encode','uri-encode':'uri-decode','uri-decode':'uri-encode','form-encode':'form-decode','form-decode':'form-encode'}; $('url-input').value=$('url-output').value; if (pairs[$('url-action').value]) $('url-action').value=pairs[$('url-action').value]; invalidateURL(); });
on('url-download','click',() => download($('url-output').value,'url-result.txt','text/plain;charset=utf-8'));
on('url-example','click',() => { const action=$('url-action').value; $('url-input').value=action==='parse' ? 'https://example.com:8443/api?q=%E4%BD%A0%E5%A5%BD&tag=a&tag=b#section' : action==='query' ? '?q=%E4%BD%A0%E5%A5%BD&tag=a&tag=b&empty=' : action==='build-query' ? '[["q","你好 world"],["tag","a"],["tag","b"]]' : action.endsWith('decode') ? 'q%3D%E4%BD%A0%E5%A5%BD+world' : 'q=你好 world + / ? &'; convertURL(); });
function invalidateJWT() { $('jwt-header').value=''; $('jwt-payload').value=''; $('jwt-status').textContent='仅解析内容，未校验签名。解析结果不能证明 Token 可信。'; $('jwt-claims').replaceChildren(); }
function decodeJWT() {
  invalidateJWT(); const result=X.decodeJWT($('jwt-input').value);
  $('jwt-header').value=result.header; $('jwt-payload').value=result.payload;
  $('jwt-status').textContent=`未校验签名 · alg=${result.algorithm} · 签名字节数 ${result.signatureBytes} · 时间状态仅解释未验证声明`;
  for (const claim of result.claims) { const row=$('jwt-claims').insertRow(); for (const value of [claim.name,typeof claim.value==='object' ? JSON.stringify(claim.value) : String(claim.value),claim.utc,claim.state || '—']) row.insertCell().textContent=value; }
  if (!result.claims.length) { const row=$('jwt-claims').insertRow(); const cell=row.insertCell(); cell.colSpan=4; cell.textContent='没有 iat / nbf / exp 声明。'; }
}
on('jwt-input','input',invalidateJWT); on('jwt-decode','click',decodeJWT);
on('jwt-example','click',() => { const now=Math.floor(Date.now()/1000); $('jwt-input').value=C.encodeBase64(encoder.encode('{"alg":"none","typ":"JWT"}'),true)+'.'+C.encodeBase64(encoder.encode(JSON.stringify({sub:'demo-user',name:'本地演示',iat:now,nbf:now,exp:now+3600})),true)+'.'; decodeJWT(); });
let diffResult=null;
function invalidateDiff() { diffResult=null; $('diff-results').replaceChildren(); $('diff-summary').textContent='输入已变更，等待比较'; $('diff-download').disabled=true; }
function renderDiff() {
  if (!diffResult) return;
  const body=$('diff-results'); body.replaceChildren(); const only=$('diff-only').checked;
  for (const item of diffResult.rows) {
    if (only && item.type==='equal') continue;
    const row=body.insertRow(); row.className='diff-'+item.type;
    for (const value of [item.type==='add' ? '+' : item.type==='remove' ? '−' : '=',item.oldLine || '',item.left,item.newLine || '',item.right]) row.insertCell().textContent=String(value);
  }
  if (!body.children.length) { const row=body.insertRow(),cell=row.insertCell(); cell.colSpan=5; cell.className='empty-state'; cell.textContent='没有差异行。'; }
  $('diff-summary').textContent=`新增 ${diffResult.added} 行 · 删除 ${diffResult.removed} 行 · 相同 ${diffResult.equal} 行`;
}
on('diff-left','input',invalidateDiff); on('diff-right','input',invalidateDiff); on('diff-whitespace','change',invalidateDiff); on('diff-only','change',renderDiff);
on('diff-compare','click',() => { invalidateDiff(); diffResult=X.diffLines($('diff-left').value,$('diff-right').value,$('diff-whitespace').checked); renderDiff(); $('diff-download').disabled=false; });
on('diff-swap','click',() => { const left=$('diff-left').value; $('diff-left').value=$('diff-right').value; $('diff-right').value=left; invalidateDiff(); });
on('diff-example','click',() => { $('diff-left').value='device=sensor-01\nbaud=9600\nparity=none\nretry=3'; $('diff-right').value='device=sensor-01\nbaud=115200\nparity=none\ntimeout=1000'; invalidateDiff(); });
on('diff-download','click',() => { if (!diffResult) throw new Error('请先比较文本。'); download(diffResult.rows.map(r=>r.type==='add' ? '+'+r.right : r.type==='remove' ? '-'+r.left : ' '+r.left).join('\n'),'diff.txt','text/plain;charset=utf-8'); });
let shaRows=[],shaId=0,shaWorker=null;
function renderSHA() {
  const body=$('sha-list'); body.replaceChildren(); const expected=$('sha-expected').value.trim().toLowerCase(),valid=/^[a-f0-9]{64}$/.test(expected);
  for (const item of shaRows) {
    const row=body.insertRow(),file=row.insertCell(),hash=row.insertCell(),status=row.insertCell(),action=row.insertCell();
    const name=document.createElement('span'); name.className='filename'; name.textContent=item.name; const size=document.createElement('small'); size.textContent=fileSize(item.size); file.append(name,size);
    hash.textContent=item.hash || '—'; hash.className='hash-wide mono';
    status.textContent=item.error ? '失败：'+item.error : item.hash ? valid ? (expected===item.hash ? '✓ 一致' : '不一致') : '✓ 已完成' : item.progress ? Math.floor(item.progress*100)+'%' : '排队中';
    status.className=item.error || (item.hash && valid && expected!==item.hash) ? 'status-bad' : item.hash ? 'status-ok' : '';
    if (!item.hash && !item.error) { const p=document.createElement('progress'); p.max=1; p.value=item.progress || 0; p.setAttribute('aria-label',item.name+' SHA-256 进度'); status.append(p); }
    const button=document.createElement('button'); button.className='text-button'; button.textContent='复制'; button.disabled=!item.hash; button.addEventListener('click',safely(()=>copy(item.hash))); action.append(button);
  }
  if (!shaRows.length) { const row=body.insertRow(),cell=row.insertCell(); cell.colSpan=4; cell.className='empty-state'; cell.textContent='等待文件。'; }
  const completed=shaRows.filter(r=>r.hash).length; $('sha-summary').textContent=shaRows.length ? `${shaRows.length} 个文件 · ${completed} 个已完成${expected && !valid ? ' · 期望值格式无效' : ''}` : '尚未添加文件'; $('sha-export').disabled=!completed;
}
function addSHAFiles(files) {
  if (!files.length) return; if (shaRows.length+files.length>500) throw new Error('最多保留 500 个文件，请清空列表后重试。');
  if (!shaWorker) {
    const instance=new Worker('./hash-worker.js'); shaWorker=instance;
    instance.onmessage=e=>{ if (instance!==shaWorker) return; const row=shaRows.find(r=>r.id===e.data.id); if (row) { Object.assign(row,e.data); renderSHA(); } };
    instance.onerror=()=>{ if (instance!==shaWorker) return; for (const row of shaRows) if (!row.hash) row.error='Worker 运行失败，请通过本地 HTTP 服务访问'; renderSHA(); instance.terminate(); shaWorker=null; };
  }
  const jobs=Array.from(files,file=>{ const id=++shaId; shaRows.push({id,name:file.name,size:file.size,progress:0}); return {id,file}; }); renderSHA(); shaWorker.postMessage(jobs);
}
on('sha-files','change',()=>{ addSHAFiles($('sha-files').files); $('sha-files').value=''; });
for (const event of ['dragenter','dragover']) $('sha-drop').addEventListener(event,e=>{e.preventDefault();$('sha-drop').classList.add('dragging');});
for (const event of ['dragleave','drop']) $('sha-drop').addEventListener(event,e=>{e.preventDefault();$('sha-drop').classList.remove('dragging');});
on('sha-drop','drop',e=>addSHAFiles(e.dataTransfer.files));
on('sha-clear','click',()=>{ if (shaWorker) shaWorker.terminate(); shaWorker=null; shaRows=[]; renderSHA(); });
on('sha-expected','input',renderSHA);
on('sha-export','click',()=>{ const rows=shaRows.filter(r=>r.hash); if (!rows.length) throw new Error('暂无已完成的结果。'); download(rows.map(r=>r.hash+'  '+r.name.replace(/[\r\n]/g,'_')).join('\r\n')+'\r\n','checksums.sha256','text/plain;charset=utf-8'); });
function invalidateSHAText() { $('sha-text-result').textContent='—'; }
on('sha-text','input',invalidateSHAText); on('sha-text-mode','change',invalidateSHAText);
on('sha-text-calculate','click',()=>{ invalidateSHAText(); const text=$('sha-text').value; if (text.length>262144) throw new Error('文本 / HEX 输入最多 256 Ki 字符。'); const bytes=$('sha-text-mode').value==='hex' ? C.parseHex(text) : encoder.encode(text); $('sha-text-result').textContent=new X.SHA256().update(bytes).digest(); });
refreshFloat(); calcCRC(); generateCode(); convertInteger(); renderMD5(); base64UI(); convertAngle(); convertRotation(); regexUI(); convertTimeStamp(); convertTimeDate(); renderSHA(); navigate();

var hexconvertURL = null;
function clearHexconvertDownload() {
  var link = $('hexconvert-download');
  link.hidden = true;
  link.removeAttribute('href');
  link.removeAttribute('download');
  if (hexconvertURL) URL.revokeObjectURL(hexconvertURL);
  hexconvertURL = null;
}
on('hexconvert-file', 'change', function () {
  var file = $('hexconvert-file').files[0], filename = $('hexconvert-filename');
  filename.textContent = file ? file.name : '未选择文件';
  filename.title = file ? file.name : '';
  clearHexconvertDownload();
  $('hexconvert-status').textContent = '';
});
on('hexconvert-direction', 'change', function () { clearHexconvertDownload(); $('hexconvert-status').textContent = ''; });
window.addEventListener('pagehide', clearHexconvertDownload);
on('hexconvert-run', 'click', function () {
  var file = $('hexconvert-file').files[0];
  if (!file) throw Error('请先选择文件。');
  var mode = $('hexconvert-direction').value, button = $('hexconvert-run');
  clearHexconvertDownload();
  button.disabled = true;
  $('hexconvert-file').disabled = true;
  $('hexconvert-direction').disabled = true;
  $('hexconvert-status').textContent = '正在转换…';
  function restore() {
    button.disabled = false;
    $('hexconvert-file').disabled = false;
    $('hexconvert-direction').disabled = false;
  }
  return Promise.resolve().then(function () {
    return runFileJob(file, mode, null, function (progress) {
      $('hexconvert-status').textContent = '正在转换 ' + Math.round(progress * 100) + '%';
    });
  }).then(function (result) {
    var previous = $('hexconvert-download'), link = previous.cloneNode(false);
    link.textContent = previous.textContent;
    previous.parentNode.replaceChild(link, previous);
    hexconvertURL = URL.createObjectURL(result.blob);
    link.href = hexconvertURL;
    link.download = file.name.replace(/\.[^.]*$/, '') + (mode === 'to-bin' ? '.bin' : '.hex');
    link.hidden = false;
    restore();
    $('hexconvert-status').textContent = '转换完成，文件已生成 · ' + result.count + ' 字节。若未自动下载，请点击“下载转换文件”。';
    // This persistent, attached link also allows a direct user-initiated retry.
    try { link.click(); } catch (_) { /* The visible link remains available. */ }
  }).catch(function (e) {
    clearHexconvertDownload();
    $('hexconvert-status').textContent = '转换失败（' + file.name + '）：' + e.message;
    restore();
    throw e;
  });
});
