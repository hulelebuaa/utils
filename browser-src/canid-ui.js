(function () {
  'use strict';
  const CAN = DevCAN, ui = DevUI, el = id => document.getElementById(id);
  let mode = 'single', direction = 'decode', result = null;
  const base = () => Number(el('canid-base').value);
  function on(id,event,callback) { el(id).addEventListener(event,ui.safely(callback)); }
  function segment(id,callback) {
    el(id).querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed',String(button.classList.contains('selected'))));
    on(id,'click',event => {
      const button = event.target.closest('button');
      if (!button) return;
      el(id).querySelectorAll('button').forEach(item => { item.classList.toggle('selected',item === button); item.setAttribute('aria-pressed',String(item === button)); });
      callback(button.dataset.value);
    });
  }
  function invalidateSingle() {
    result = null;
    for (const id of ['canid-hex','canid-decimal','canid-binary']) el(id).textContent = '—';
    el('canid-bit-display').replaceChildren();
    el('canid-fields').replaceChildren();
    const row = document.createElement('tr'), cell = document.createElement('td');
    cell.colSpan = 6; cell.className = 'empty-state'; cell.textContent = '转换后显示各字段与位模式'; row.append(cell); el('canid-fields').append(row);
    el('canid-reverse').disabled = true;
    el('canid-single-copy').disabled = true;
    el('canid-result-status').textContent = '等待转换';
  }
  function invalidateBatch() {
    el('canid-batch-output').value = '';
    el('canid-batch-stats').textContent = '等待批量转换';
    el('canid-batch-copy').disabled = true; el('canid-batch-download').disabled = true;
  }
  function updateUI() {
    const decoding = direction === 'decode';
    el('canid-single').hidden = mode !== 'single'; el('canid-batch').hidden = mode !== 'batch';
    el('canid-decode-input').hidden = !decoding; el('canid-encode-input').hidden = decoding;
    el('canid-base-setting').hidden = !decoding;
    el('canid-convert').textContent = decoding ? '解析 CAN ID' : '编码为 CAN ID';
    el('canid-input-heading').textContent = decoding ? 'CAN ID → 字段' : '字段 → CAN ID';
    el('canid-batch-input').placeholder = decoding ? (base() === 16 ? '0x00000000\n0x0840C123\n0x1FFFFFFF' : base() === 10 ? '0\n138461475\n536870911' : '0b0\n0b1000010000001100000100100011\n0b11111111111111111111111111111') : '291, 0, 1, 2, 00\n0x123, 1, 0x3F, 0, 01\n16383, 1, 63, 63, 11';
    el('canid-batch-help').textContent = decoding ? '每行一个 CAN ID；无前缀时使用所选进制，0x / 0b 前缀优先。忽略空行；最多 10000 项、1 Mi 字符。' : '每行 5 列，依次为 PF, AF, SA, DA, 分包标识；用逗号、Tab 或空格分隔，无表头。前四列默认十进制，也可用 0x / 0b；分包填写 00 / 01 / 10 / 11（也接受 0–3）。最多 10000 项、1 Mi 字符。';
  }
  function showResult(value) {
    result = value;
    el('canid-hex').textContent = value.hex; el('canid-decimal').textContent = value.decimal; el('canid-binary').textContent = value.binary;
    el('canid-fields').replaceChildren();
    el('canid-bit-display').replaceChildren();
    for (const field of CAN.fields) {
      const bits = value[field.key].toString(2).padStart(field.width,'0');
      const meaning = field.key === 'af' ? CAN.ackLabels[value.af] : field.key === 'packet' ? CAN.packetLabels[value.packet] : '—';
      const row = document.createElement('tr');
      for (const text of [field.name,field.width === 1 ? 'bit ' + field.shift : `bit ${field.shift}–${field.shift + field.width - 1}`,String(value[field.key]),'0x' + value[field.key].toString(16).toUpperCase().padStart(Math.ceil(field.width / 4),'0'),bits,meaning]) {
        const cell = document.createElement('td'); cell.textContent = text; row.append(cell);
      }
      el('canid-fields').append(row);
    }
    // Display conventionally from bit 28 on the left to bit 0 on the right.
    for (const field of [...CAN.fields].reverse()) {
      const group = document.createElement('div'); group.className = 'canid-bit-group';
      const digits = document.createElement('strong'); digits.className = 'mono'; digits.textContent = value[field.key].toString(2).padStart(field.width,'0');
      const caption = document.createElement('span'); caption.textContent = field.name + ' · ' + field.width + ' bit';
      group.append(digits,caption); el('canid-bit-display').append(group);
    }
    el('canid-result-status').textContent = direction === 'decode' ? '解析完成' : '编码完成';
    el('canid-reverse').disabled = false; el('canid-single-copy').disabled = false;
  }
  function convertSingle() {
    invalidateSingle();
    showResult(direction === 'decode' ? CAN.decode(el('canid-input').value,base()) : CAN.encode(Object.fromEntries(CAN.fields.map(field => [field.key,el('canid-' + field.key).value]))));
  }
  function convertBatch() {
    invalidateBatch();
    const rows = CAN.batch(el('canid-batch-input').value,{direction,base:base()});
    const header = ['原始行号','CAN ID (HEX)','CAN ID (DEC)','PF','AF','SA','DA','分包标识 (BIN)','应答含义','分包含义','错误'];
    const lines = rows.map(row => {
      if (row.error) return [row.line,...Array(9).fill(''),row.error].join('\t');
      const r = row.result;
      return [row.line,r.hex,r.decimal,r.pf,r.af,r.sa,r.da,r.packet.toString(2).padStart(2,'0'),CAN.ackLabels[r.af],CAN.packetLabels[r.packet],''].join('\t');
    });
    el('canid-batch-output').value = [header.join('\t'),...lines].join('\n');
    const failed = rows.filter(row => row.error).length;
    el('canid-batch-stats').textContent = `共 ${rows.length} 项 · 成功 ${rows.length - failed} 项 · 失败 ${failed} 项 · 保留原始行号`;
    el('canid-batch-copy').disabled = false; el('canid-batch-download').disabled = false;
  }
  segment('canid-mode',value => { mode = value; updateUI(); });
  segment('canid-direction',value => { direction = value; invalidateSingle(); invalidateBatch(); updateUI(); });
  on('canid-base','change',() => { invalidateSingle(); invalidateBatch(); updateUI(); });
  on('canid-input','input',invalidateSingle);
  for (const field of CAN.fields) on('canid-' + field.key,field.key === 'af' || field.key === 'packet' ? 'change' : 'input',invalidateSingle);
  on('canid-convert','click',convertSingle);
  on('canid-single','keydown',event => { if (event.key === 'Enter' && event.target.matches('input')) { event.preventDefault(); convertSingle(); } });
  on('canid-reverse','click',() => {
    if (!result) throw new Error('请先完成一次转换。');
    const value = result;
    if (direction === 'decode') {
      for (const field of CAN.fields) el('canid-' + field.key).value = field.key === 'packet' ? value.packet.toString(2).padStart(2,'0') : String(value[field.key]);
    } else el('canid-input').value = value.hex;
    el('canid-direction').querySelector(`[data-value="${direction === 'decode' ? 'encode' : 'decode'}"]`).click();
    showResult(value);
  });
  on('canid-single-copy','click',() => {
    if (!result) throw new Error('请先完成一次转换。');
    return ui.copy([`CAN ID (HEX): ${result.hex}`,`CAN ID (DEC): ${result.decimal}`,`CAN ID (BIN): ${result.binary}`,...CAN.fields.map(field => `${field.name}: ${field.key === 'packet' ? result.packet.toString(2).padStart(2,'0') : result[field.key]}${field.key === 'af' ? ' · ' + CAN.ackLabels[result.af] : field.key === 'packet' ? ' · ' + CAN.packetLabels[result.packet] : ''}`)].join('\n'));
  });
  on('canid-example','click',() => {
    if (direction === 'decode') el('canid-input').value = '0x0840C123';
    else for (const [key,value] of Object.entries({pf:'0x123',af:'1',sa:'1',da:'2',packet:'01'})) el('canid-' + key).value = value;
    convertSingle();
  });
  on('canid-batch-input','input',invalidateBatch);
  on('canid-batch-convert','click',convertBatch);
  on('canid-batch-input','keydown',event => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); convertBatch(); } });
  on('canid-batch-clear','click',() => { el('canid-batch-input').value = ''; invalidateBatch(); });
  on('canid-batch-example','click',() => { el('canid-batch-input').value = el('canid-batch-input').placeholder; convertBatch(); });
  on('canid-batch-download','click',() => {
    if (!el('canid-batch-output').value) throw new Error('请先完成批量转换。');
    ui.download('\uFEFF' + el('canid-batch-output').value + '\n',`canid-29bit-${direction}.tsv`,'text/tab-separated-values;charset=utf-8');
  });
  updateUI(); convertSingle();
})();
