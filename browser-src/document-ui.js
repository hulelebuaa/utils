(function () {
  'use strict';
  const {safely,copy,download,toast} = DevUI;
  const D = DevDocuments, $ = id => document.getElementById(id), scripts = new Map();
  let entries = [], selected = null, busy = false, controller = null, pdfModule = null, installation = null;
  let previewURL = null, previewAsset = null;
  let offlineEngine = false;
  let offlineVisionModels = [];
  function offlineControls() {
    if (!offlineEngine) return;
    $('document-engine-install').disabled = true;
    $('document-describe').disabled = busy || !!installation || !offlineVisionModels.length;
    $('document-vision').disabled = busy || !!installation || !offlineVisionModels.length;
    for (const option of $('document-vision').options) option.disabled = !offlineVisionModels.includes(option.value);
  }
  function bind(id,event,fn) { $(id).addEventListener(event,safely(fn)); }
  function script(path, type) {
    if (!scripts.has(path)) scripts.set(path,new Promise((resolve,reject) => {
      const element = document.createElement('script'); element.src = path; if (type) element.type = type;
      element.onload = resolve; element.onerror = () => { scripts.delete(path); element.remove(); reject(new Error('无法加载本地转换组件，请重新启动最新版工具箱。')); };
      document.head.append(element);
    }));
    return scripts.get(path);
  }
  async function htmlLibraries() { await script('./vendor/turndown.js'); await script('./vendor/turndown-plugin-gfm.js'); }
  function abortError() { return new Error('已取消转换。'); }
  function checkAbort(signal) { if (signal.aborted) throw signal.reason || abortError(); }
  function workerJob(action,data,signal,transfer = []) {
    return new Promise((resolve,reject) => {
      checkAbort(signal); const worker = new Worker('./document-worker.js');
      let timer;
      const finish = (fn,value) => { clearTimeout(timer); signal.removeEventListener('abort',abort); worker.terminate(); fn(value); };
      const abort = () => finish(reject,signal.reason || abortError());
      signal.addEventListener('abort',abort,{once:true});
      worker.onmessage = event => event.data.error ? finish(reject,new Error(event.data.error)) : finish(resolve,event.data);
      worker.onerror = () => finish(reject,new Error('本地转换组件执行失败，请检查文件或升级浏览器。'));
      timer = setTimeout(()=>finish(reject,new Error('处理超过 90 秒，已停止；请拆分文档后重试。')),90000);
      worker.postMessage({action,data},transfer);
    });
  }
  function setBusy(value) {
    busy = value;
    for (const id of ['document-files','document-convert','document-add-html','document-encoding','document-base','document-pdf-headings','document-pdf-pages','document-pdf-engine','document-formula','document-describe','document-page-range','document-engine-install','document-vision']) $(id).disabled = value || !!installation;
    offlineControls();
    $('document-cancel').hidden = !value;
    render();
  }
  function render() {
    const list = $('document-list'); list.replaceChildren();
    if (!entries.length) { const item = document.createElement('p'); item.className = 'empty-state'; item.textContent = '添加文件后，在这里查看每份文档的转换进度。'; list.append(item); }
    entries.forEach(entry => {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'document-entry' + (entry === selected ? ' selected' : '');
      button.setAttribute('aria-pressed',String(entry === selected));
      const name = document.createElement('strong'); name.textContent = entry.file.name;
      const detail = document.createElement('span'); detail.textContent = (entry.file.size/1024).toFixed(1) + ' KiB · ' + entry.status;
      if (entry.error) detail.className = 'document-failed';
      button.append(name,detail); button.addEventListener('click',()=>{selected=entry;render();}); list.append(button);
    });
    const done = entries.filter(entry=>entry.result).length;
    $('document-summary').textContent = entries.length ? `共 ${entries.length} 个文件 · 已完成 ${done} 个${busy ? ' · 正在处理' : ''}` : '尚未添加文件';
    $('document-convert').disabled = busy || !!installation || !entries.length;
    $('document-export-all').disabled = busy || !done;
    $('document-clear').disabled = !entries.length && !busy;
    $('document-output').value = selected?.result?.markdown || '';
    $('document-output').disabled = !selected?.result;
    $('document-result-name').textContent = selected ? selected.stem + '.md' : '选择文件以查看结果';
    const stats=selected?.result?.stats;
    $('document-result-meta').textContent = selected?.result ? `${selected.result.markdown.length.toLocaleString()} 字符${selected.result.assets.length ? ' · ' + selected.result.assets.length + ' 张图片' : ''}${stats ? ` · ${stats.formulas || 0} 个公式 · ${stats.pictures || 0} 个图像区域` : ''}` : '转换后可直接编辑';
    $('document-copy').disabled = !selected?.result?.markdown.trim();
    $('document-download').disabled = busy || !selected?.result;
    $('document-download').textContent = selected?.result?.assets.length ? '下载 Markdown 与图片 .zip' : '下载 .md';
    const notes = $('document-notes'); notes.replaceChildren();
    const messages = selected?.error ? [selected.error] : selected?.result?.warnings || [];
    notes.hidden = !messages.length;
    for (const message of messages) { const line=document.createElement('p'); line.textContent=message; notes.append(line); }
    renderPreview();
  }
  function renderPreview() {
    const assets=(selected?.result?.assets || []).filter(asset=>/\.(png|jpe?g|gif|webp)$/i.test(asset.path));
    $('document-preview').hidden=!assets.length;
    $('document-image-select').replaceChildren();
    for(let i=0;i<assets.length;i++) {const option=document.createElement('option');option.value=String(i);option.textContent=assets[i].path;$('document-image-select').append(option);}
    const index=Math.min(selected?.preview || 0,Math.max(0,assets.length-1));
    $('document-image-select').value=String(index);
    const asset=assets[index] || null;
    if(asset!==previewAsset) {
      if(previewURL) URL.revokeObjectURL(previewURL);previewURL=null;previewAsset=asset;
      if(asset) {previewURL=URL.createObjectURL(new Blob([asset.bytes],{type:/\.png$/i.test(asset.path)?'image/png':'image/jpeg'}));$('document-image-preview').src=previewURL;$('document-image-preview').alt=asset.path;}
      else $('document-image-preview').removeAttribute('src');
    }
  }
  function engineProgress(job) {$('document-engine-status').textContent=job.stage || '正在处理';$('document-engine-log').textContent=job.log || '';}
  async function refreshEngine() {
    try {
      const status=await DevLocalPDF.status();
      offlineEngine=!!status.offline;
      offlineVisionModels=status.visionModels || [];
      if(offlineEngine) {
        if(!offlineVisionModels.length) $('document-describe').checked=false;
        else if(!offlineVisionModels.includes($('document-vision').value)) $('document-vision').value=offlineVisionModels[0];
      }
      else for(const option of $('document-vision').options) option.disabled=false;
      offlineControls();
      const missing=status.installed && $('document-describe').checked && !(status.visionModels || []).includes($('document-vision').value);
      $('document-engine-status').textContent=!status.installed ? '尚未安装 · 首次需要下载 Python 依赖及识别模型' : missing ? '基础引擎已就绪，所选识图模型未安装；请点击修复 / 更新' : 'Docling 已就绪 · 全部识别在本机完成';
      $('document-engine-install').textContent=status.installed ? '修复 / 更新本地引擎' : '安装本地识别引擎';
      $('document-engine-help').textContent=offlineEngine ? '完全离线版已内置 Python、OCR、版面、表格和公式模型。' + (offlineVisionModels.length ? '随包图像说明模型可直接离线使用。' : '此包未包含可选图像说明模型，图片与原页仍会保留。') + '修复请重新运行完整离线安装包。' : '需 Python 3.10–3.12。安装时只下载所选模型；关闭图像说明可跳过大型识图模型。安装完成后离线识别。';
      if(offlineEngine) $('document-engine-status').textContent=status.installed ? '离线引擎已就绪 · 无需联网或另装 Python' : '离线引擎不完整，请重新运行离线安装包。';
      if(status.activeJob) engineProgress(status.activeJob);
    } catch(e) {$('document-engine-status').textContent=e.message;}
  }
  function engineUI() {$('document-local-options').hidden=$('document-pdf-engine').value!=='local';}
  bind('document-pdf-engine','change',engineUI);
  bind('document-engine-check','click',refreshEngine);
  for(const id of ['document-vision','document-describe'])bind(id,'change',()=>{if(typeof fetch==='function')return refreshEngine();});
  bind('document-engine-stop','click',()=>installation?.abort(new Error('安装已取消。')));
  bind('document-engine-install','click',async()=>{
    if(installation || busy) return;
    installation=new AbortController();const operation=installation;setBusy(false);$('document-engine-stop').hidden=false;
    try {await DevLocalPDF.install(operation.signal,engineProgress,$('document-describe').checked ? $('document-vision').value : 'none');await refreshEngine();toast('本地 PDF 识别引擎已就绪');}
    catch(e) {$('document-engine-status').textContent=e.message;throw e;}
    finally {installation=null;$('document-engine-stop').hidden=true;setBusy(false);}
  });
  bind('document-image-select','change',()=>{if(selected)selected.preview=Number($('document-image-select').value);renderPreview();});
  window.addEventListener('hashchange',()=>{if(location.hash==='#markdown' && typeof fetch==='function')void refreshEngine();});
  window.addEventListener('pagehide',()=>{controller?.abort(new Error('页面已关闭，已取消处理。'));installation?.abort(new Error('页面已关闭，已取消安装。'));});
  if(location.hash==='#markdown' && typeof fetch==='function')void refreshEngine();
  engineUI();
  function addFiles(files, encoding) {
    if (busy) throw new Error('正在处理文件，请完成或取消后再添加。');
    const incoming = Array.from(files);
    if (entries.length+incoming.length > D.limits.files) throw new Error('每批最多 30 个文件。');
    if (entries.reduce((n,e)=>n+e.file.size,0)+incoming.reduce((n,f)=>n+f.size,0) > D.limits.batchBytes) throw new Error('每批文件合计最大 128 MiB。');
    const used = new Set(entries.map(entry=>entry.stem.toLowerCase()));
    for (const file of incoming) {
      let problem = '';
      try { D.format(file.name); if (file.size > D.limits.fileBytes) throw new Error('单个文件最大 32 MiB。'); }
      catch (e) { problem=e.message; }
      const entry = {file,stem:D.uniqueStem(file.name,used),encoding,status:problem ? '文件不可转换' : '等待转换',error:problem,result:null};
      entries.push(entry); selected ||= entry;
    }
    render();
  }
  function pdfViewport(page) {
    // Bundled PDF.js 2.0 expects a number; later versions expect an options object.
    return page.getViewport(/^2\.0\./.test(pdfModule.version) ? 1 : {scale:1});
  }
  function loadPdfModule() {
    function compatible() {
      return script('./vendor/pdf-compat/pdf.js').then(function () {
        var module = window.pdfjsLib;
        module.GlobalWorkerOptions.workerSrc = './vendor/pdf-compat/pdf.worker.js';
        return module;
      });
    }
    if (typeof Map.prototype.getOrInsertComputed !== 'function' || typeof Uint8Array.prototype.toHex !== 'function') return compatible();
    if (/Firefox\/(?:[1-5]?[0-9])\./.test(navigator.userAgent) || /Chrome\/(?:[1-8]?[0-9])\./.test(navigator.userAgent)) return compatible();
    // Load the ES module without eval so the local server's strict CSP is respected.
    return script('./vendor/pdf/pdf.mjs', 'module').then(function () {
      var module = window.pdfjsLib;
      module.GlobalWorkerOptions.workerSrc = './vendor/pdf/pdf.worker.mjs';
      return module;
    }).catch(compatible);
  }
  async function convertPdf(buffer,options,signal,progress) {
    checkAbort(signal);
    if (!pdfModule) pdfModule = await loadPdfModule();
    checkAbort(signal);
    const task = pdfModule.getDocument({isEvalSupported:false,data:new Uint8Array(buffer), cMapUrl:new URL('./vendor/pdf/cmaps/',document.baseURI).href,
      standardFontDataUrl:new URL('./vendor/pdf/standard_fonts/',document.baseURI).href, cMapPacked:true,
      useWasm:false,disableFontFace:true,isEvalSupported:false,enableXfa:false,useSystemFonts:true});
    const abort = () => { void task.destroy(); };
    signal.addEventListener('abort',abort,{once:true});
    try {
      const pdf = await task.promise; checkAbort(signal);
      if (pdf.numPages > D.limits.pages) throw new Error('PDF 最多支持 500 页，请拆分后重试。');
      const pages = [], empty = [], warnings = ['PDF 按文本位置提取；分栏、表格、公式和阅读顺序可能需要手动整理，图片不导出。'];
      let length = 0;
      for (let number = 1; number <= pdf.numPages; number++) {
        checkAbort(signal); progress(`读取 PDF 第 ${number} / ${pdf.numPages} 页`);
        const page = await pdf.getPage(number), content = await page.getTextContent(); checkAbort(signal);
        const markdown = D.pdfPageToMarkdown(content,pdfViewport(page),options.headings); page.cleanup();
        if (!markdown.trim()) empty.push(number);
        const text = options.pages ? `<!-- 第 ${number} 页 -->\n\n${markdown}` : markdown;
        pages.push(text); length += text.length;
        if (length > D.limits.outputChars) throw new Error('转换结果超过 4 Mi 字符，请拆分 PDF 后重试。');
      }
      if (empty.length === pdf.numPages) throw new Error('未提取到文字：这可能是扫描 PDF 或缺少文字映射的文档，需要先执行 OCR。');
      if (empty.length) warnings.push(`第 ${empty.slice(0,40).join('、')}${empty.length > 40 ? ' 等' : ''} 页没有提取到文字，可能需要 OCR；这些页面的内容未转换。`);
      return {markdown:D.checkedOutput(pages.join(options.pages ? '\n\n---\n\n' : '\n\n').trim()+'\n'),assets:[],warnings};
    } catch (e) {
      if (signal.aborted) throw signal.reason || abortError();
      if (e.name === 'PasswordException') throw new Error('PDF 受密码保护，请先解密后重试。');
      if (['InvalidPDFException','UnknownErrorException'].includes(e.name)) throw new Error('无法读取 PDF，文件可能已损坏或使用了不受支持的格式。');
      throw e;
    } finally { signal.removeEventListener('abort',abort); await task.destroy(); }
  }
  async function convertEntry(entry,options,signal) {
    const ext = D.format(entry.file.name);
    if (entry.file.size > D.limits.fileBytes) throw new Error('单个文件最大 32 MiB。');
    if (!['pdf','docx'].includes(ext) && entry.file.size > D.limits.textBytes) throw new Error('文本类文件最大 4 MiB。');
    if(ext==='pdf' && options.engine==='local') {
      const buffer=await DevLocalPDF.convert(entry.file,options,signal,job=>{entry.status=job.stage || '本地识别中';engineProgress(job);render();});checkAbort(signal);
      return workerJob('unpack',buffer,signal,[buffer]);
    }
    const buffer = await entry.file.arrayBuffer(); checkAbort(signal);
    if (ext === 'pdf') return convertPdf(buffer,options,signal,status=>{entry.status=status;render();});
    if (ext === 'docx') {
      const result = await workerJob('docx',buffer,signal,[buffer]); checkAbort(signal);
      await htmlLibraries(); checkAbort(signal);
      const converted = DevDocumentHTML.convert(result.html,{docx:true});
      return {...converted,assets:result.assets,warnings:[...converted.warnings,...result.warnings]};
    }
    const decoded = D.decodeText(new Uint8Array(buffer),entry.encoding || options.encoding), warnings = decoded.warning ? [decoded.warning] : [];
    if (['html','htm'].includes(ext)) {
      await htmlLibraries(); checkAbort(signal);
      const result = DevDocumentHTML.convert(decoded.text,{baseUrl:options.baseUrl});
      return {...result,assets:[],warnings:[...warnings,...result.warnings]};
    }
    const markdown = ['csv','tsv'].includes(ext) ? D.delimitedToMarkdown(decoded.text,ext === 'csv' ? ',' : '\t') : D.checkedOutput(decoded.text);
    if (['csv','tsv'].includes(ext)) warnings.push('首行作为表头；字段作为文本保留，不计算公式。');
    return {markdown,assets:[],warnings};
  }
  bind('document-files','change',event=>{addFiles(event.target.files);event.target.value='';});
  for (const event of ['dragenter','dragover']) bind('document-drop',event,e=>{e.preventDefault();$('document-drop').classList.add('dragging');});
  for (const event of ['dragleave','drop']) bind('document-drop',event,e=>{e.preventDefault();$('document-drop').classList.remove('dragging');});
  bind('document-drop','drop',event=>addFiles(event.dataTransfer.files));
  bind('document-add-html','click',()=>{
    const text=$('document-html-input').value;
    if (!text.trim()) throw new Error('请先粘贴 HTML 源码。');
    addFiles([new File([text],'pasted.html',{type:'text/html'})],'utf-8');
    $('document-html-input').value=''; toast('HTML 已添加，点击开始转换');
  });
  bind('document-clear','click',()=>{controller?.abort(abortError());entries=[];selected=null;$('document-files').value='';render();});
  bind('document-cancel','click',()=>controller?.abort(abortError()));
  bind('document-convert','click',async()=>{
    if (busy || !entries.length) return;
    const options = {encoding:$('document-encoding').value,baseUrl:$('document-base').value.trim(),headings:$('document-pdf-headings').checked,pages:$('document-pdf-pages').checked,
      engine:$('document-pdf-engine').value,formula:$('document-formula').checked,describe:$('document-describe').checked,range:$('document-page-range').value,vision:$('document-vision').value};
    if(options.engine==='local' && entries.some(entry=>/\.pdf$/i.test(entry.file.name)))D.pageRange(options.range);
    const batch=entries.slice(), operation=new AbortController(); controller=operation; setBusy(true);
    try {
      for (const entry of batch) {
        if (operation.signal.aborted) break;
        entry.result=null;entry.error='';entry.status='正在转换';render();
        const duration=options.engine==='local' && /\.pdf$/i.test(entry.file.name) ? 31*60*1000 : 90000;
        const timer=setTimeout(()=>operation.abort(new Error('转换超时，已停止本批任务；请缩小页码范围或拆分文档。')),duration);
        try {
          entry.result=await convertEntry(entry,options,operation.signal);checkAbort(operation.signal);
          const bytes = new TextEncoder().encode(entry.result.markdown).length + entry.result.assets.reduce((n,asset)=>n+asset.bytes.length,0);
          const existing = entries.filter(other=>other !== entry && other.result).reduce((n,other)=>n+new TextEncoder().encode(other.result.markdown).length+other.result.assets.reduce((m,asset)=>m+asset.bytes.length,0),0);
          if (existing+bytes > D.limits.batchBytes) throw new Error('本批结果合计超过 128 MiB，请清空列表并分批转换。');
          if (!entry.result.markdown.trim()) entry.result.warnings.push('没有提取到正文，请检查文件内容。');
          entry.status=entry.result.warnings.length ? '已完成 · 请查看提示' : '已完成';
        } catch(e) { entry.result=null;entry.error=e.message;entry.status=operation.signal.aborted ? '已取消' : '转换失败'; }
        finally { clearTimeout(timer); }
        render();
      }
    } finally { controller=null;setBusy(false); }
  });
  bind('document-output','input',()=>{
    if (!selected?.result) return;
    selected.result.markdown=$('document-output').value;
    $('document-result-meta').textContent=`${selected.result.markdown.length.toLocaleString()} 字符 · 已编辑`;
    $('document-copy').disabled=!selected.result.markdown.trim();
  });
  bind('document-copy','click',()=>copy(selected?.result?.markdown || ''));
  function archiveFiles(batch) {
    const files=Object.create(null); let total=0;
    for (const entry of batch) {
      const prefix=batch.length > 1 ? entry.stem+'/' : '';
      const text=D.checkedOutput(entry.result.markdown), bytes=new TextEncoder().encode(text);
      files[prefix+entry.stem+'.md']=bytes;total+=bytes.length;
      for (const asset of entry.result.assets) { files[prefix+asset.path]=asset.bytes;total+=asset.bytes.length; }
    }
    if (total > D.limits.batchBytes) throw new Error('导出内容超过 128 MiB，请分别下载文件。');
    return files;
  }
  async function exportZip(batch,name) {
    if (busy) return;
    const files=archiveFiles(batch), operation=new AbortController();controller=operation;setBusy(true);
    try { const result=await workerJob('zip',files,operation.signal);download(result.bytes,name,'application/zip'); }
    finally {controller=null;setBusy(false);}
  }
  bind('document-download','click',async()=>{
    if (!selected?.result || busy) return;
    if (selected.result.assets.length) await exportZip([selected],selected.stem+'.zip');
    else download(D.checkedOutput(selected.result.markdown),selected.stem+'.md','text/markdown;charset=utf-8');
  });
  bind('document-export-all','click',()=>{const done=entries.filter(entry=>entry.result);return done.length ? exportZip(done,'markdown-batch.zip') : undefined;});
  render();
})();
