(function(){
  'use strict';
  const H=DevHexView,C=DevCore,U=DevUI,$=id=>document.getElementById(id);
  let bytes=new Uint8Array(),page=0,start=0,length=1,anchor=0,loadToken=0,matches=new Uint32Array(),matchLength=0,matchIndex=-1,rowWidth=16,rowLimit=16;
  let sourceFile=null,renderToken=0,selectionToken=0,searchToken=0;
  async function read(from,to){return sourceFile?new Uint8Array(await sourceFile.slice(from,to).arrayBuffer()):bytes.subarray(from,to);}
  const on=(id,event,fn)=>$(id).addEventListener(event,U.safely(fn));
  function pageCount(){return Math.ceil(bytes.length/H.pageSize(rowWidth,rowLimit));}
  function renderPagination(){
    const total=pageCount(),current=page+1,pages=$('hexview-pages'),hadFocus=pages.contains(document.activeElement);
    pages.dataset.collapsed=String(total>7);
    pages.style.setProperty('--hexview-page-extra-digits',String(Math.max(0,String(total).length-3)));
    $('hexview-page-total').textContent='共 '+total+' 页';
    $('hexview-prev').disabled=!total||page===0;$('hexview-next').disabled=!total||current>=total;
    const input=$('hexview-page-input');input.disabled=!total;input.value=total?String(current):'';input.title=total?'输入 1–'+total+' 的页码，Enter 跳转':'请先载入报文';
    const fragment=document.createDocumentFragment();
    function button(target,text,label,quick){
      const b=document.createElement('button');b.type='button';b.className='hexview-page-button'+(quick?' hexview-page-more':'');b.dataset.page=String(target);b.textContent=text;b.setAttribute('aria-label',label);b.title=label;b.disabled=!total;
      if(!quick&&target===current&&total)b.setAttribute('aria-current','page');
      if(quick){b.dataset.direction=target<current?'prev':'next';}
      fragment.append(b);
    }
    function number(n){button(n,String(n),'第 '+n+' 页',false);}
    number(1);
    if(total>7){
      const first=Math.max(2,Math.min(current-2,total-5)),last=first+4;
      if(first>2)button(Math.max(1,current-5),'…','向前跳 5 页',true);
      for(let n=first;n<=last;n++)number(n);
      if(last<total-1)button(Math.min(total,current+5),'…','向后跳 5 页',true);
    }else{for(let n=2;n<total;n++)number(n);}
    if(total>1)number(total);
    pages.replaceChildren(fragment);
    if(hadFocus&&total){pages.querySelector('[aria-current="page"]').focus();}
  }
  function goToPage(n){
    const total=pageCount();if(!total)return;
    const target=Math.max(1,Math.min(total,n));$('hexview-page-input').value=String(target);
    if(target===page+1)return;
    page=target-1;return render();
  }
  function jumpToPage(){
    const input=$('hexview-page-input'),value=input.value.trim();
    if(!value){input.value=bytes.length?String(page+1):'';return;}
    const n=Number(value);
    if(!/^\d+$/.test(value)||!Number.isSafeInteger(n)){input.value=String(page+1);throw Error('页码必须是整数。');}
    return goToPage(n);
  }
  function clearSearch(message){++searchToken;matches=new Uint32Array();matchLength=0;matchIndex=-1;$('hexview-search-status').textContent=message||'输入 HEX 字节序列，查询整个报文（包含重叠匹配）';$('hexview-match-index').value='';for(const id of ['search-prev','search-next','search-jump'])$('hexview-'+id).disabled=true;$('hexview-grid').querySelectorAll('.search-hit').forEach(b=>b.classList.remove('search-hit'));}
  function locateMatch(index){
    if(!matches.length)return;
    matchIndex=(index+matches.length)%matches.length;start=anchor=matches[matchIndex];length=matchLength;page=Math.floor(start/H.pageSize(rowWidth,rowLimit));render();
    $('hexview-match-index').value=String(matchIndex+1);$('hexview-search-status').textContent='共 '+matches.length+' 处匹配（包含重叠） · 当前第 '+(matchIndex+1)+' 处 · 偏移 0x'+start.toString(16).toUpperCase();
  }
  async function find(){
    clearSearch();if(!bytes.length)throw Error('请先载入报文。');
    const token=searchToken;
    try{
      const query=$('hexview-query').value,pattern=H.parse(query);if(pattern.length>4096)throw Error('查询序列最多 4096 字节。');
      const found=[];let tail=new Uint8Array();const total=bytes.length;
      for(let offset=0;offset<total;offset+=262144){
        const chunk=await read(offset,Math.min(total,offset+262144));if(token!==searchToken)return;
        const joined=new Uint8Array(tail.length+chunk.length);joined.set(tail);joined.set(chunk,tail.length);
        const result=H.search(joined,query);for(const n of result.offsets)found.push(offset-tail.length+n);
        tail=joined.slice(Math.max(0,joined.length-pattern.length+1));
        $('hexview-search-status').textContent='正在查询 '+Math.round(Math.min(total,offset+chunk.length)/total*100)+'%';
        await new Promise(resolve=>setTimeout(resolve,0));if(token!==searchToken)return;
      }
      matches=found;matchLength=pattern.length;if(!matches.length){$('hexview-search-status').textContent='共 0 处匹配';return;}for(const id of ['search-prev','search-next','search-jump'])$('hexview-'+id).disabled=false;locateMatch(0);
    }catch(e){if(token!==searchToken)return;clearSearch('无法查询：'+e.message);throw e;}
  }
  function clear(){legacyCopy = null;
    $('hexview-filename').textContent='未选择文件';$('hexview-filename').removeAttribute('title');++renderToken;++selectionToken;sourceFile=null;clearSearch();$('hexview-copy-status').textContent='';bytes=new Uint8Array();page=0;start=anchor=0;length=1;$('hexview-grid').replaceChildren();$('hexview-values').replaceChildren();$('hexview-output').value='';$('hexview-start').value='0';$('hexview-length').value='1';$('hexview-page').textContent='尚未载入报文';$('hexview-status').textContent='粘贴 HEX 或导入二进制文件开始查看';renderPagination();for(const id of ['select','jump','copy','download'])$('hexview-'+id).disabled=true;}
  var legacyCopy = null;
  function prepareLegacyCopy() {
    legacyCopy = null;
    if (navigator.clipboard && window.isSecureContext) return;
    var data = bytes, from = start, count = length, token = selectionToken;
    $('hexview-copy').disabled = true;
    function ready(chunk) {
      if (token !== selectionToken || bytes !== data || start !== from || length !== count) return;
      legacyCopy = {data:data, from:from, count:count, text:C.bytesHex(chunk)};
      $('hexview-copy').disabled = false;
      $('hexview-copy-status').textContent = '';
    }
    if (!sourceFile) { ready(bytes.subarray(from, from + count)); return; }
    $('hexview-copy-status').textContent = '正在准备选区 HEX…';
    read(from, from + count).then(ready).catch(function () {
      if (token === selectionToken && bytes === data) $('hexview-copy-status').textContent = '选区读取失败，请重新应用选区';
    });
  }
  async function updateSelection(){
    if(!bytes.length)return;
    $('hexview-copy-status').textContent='';
    $('hexview-copy').disabled=false;$('hexview-download').disabled=false;
    const token=++selectionToken,from=start,count=length,little=$('hexview-endian').value==='little';
    prepareLegacyCopy();
    const head=sourceFile?await read(from,from+Math.min(count,4096)):null;
    if(token!==selectionToken)return;
    const result=head?H.inspect(head,0,head.length,little):H.inspect(bytes,from,count,little);
    result['起始偏移']='0x'+from.toString(16).toUpperCase();result['选择长度']=count+' 字节';
    if(head&&count>head.length)result['文本预览']='仅展示前 4096 字节；数字解释均从选区起点读取所需字节';
    $('hexview-values').replaceChildren();Object.keys(result).filter(k=>!/^ASCII|^UTF-8|^文本预览/.test(k)).forEach(k=>{const cell=document.createElement('div'),label=document.createElement('span'),value=document.createElement('strong');cell.className='utility-metric';label.textContent=k;value.textContent=result[k];cell.append(label,value);$('hexview-values').append(cell);});
    $('hexview-output').value=Object.keys(result).map(k=>k+'\t'+result[k]).join('\n');
    $('hexview-start').value='0x'+start.toString(16).toUpperCase();$('hexview-length').value=String(length);
    $('hexview-grid').querySelectorAll('[data-offset]').forEach(button=>{const n=Number(button.dataset.offset),active=n>=start&&n<start+length;button.classList.toggle('selected',active);button.classList.toggle('search-hit',H.isMatch(n,matches,matchLength));button.setAttribute('aria-pressed',String(active));});
    $('hexview-grid').querySelectorAll('[data-ascii-offset]').forEach(char=>{const n=Number(char.dataset.asciiOffset);char.classList.toggle('selected',n>=start&&n<start+length);char.classList.toggle('search-hit',H.isMatch(n,matches,matchLength));});
  }
  async function render(){
    const token=++renderToken;
    renderPagination();
    const width=rowWidth;$('hexview-scroll').className='hexview-scroll hexview-width-'+width;
    const header=$('hexview-header');header.replaceChildren();for(const text of ['OFFSET',...Array.from({length:width},(_,i)=>C.hex(i)),'ASCII']){const span=document.createElement('span');span.textContent=text;header.append(span);}
    const from=page*H.pageSize(rowWidth,rowLimit),to=Math.min(bytes.length,from+H.pageSize(rowWidth,rowLimit)),fragment=document.createDocumentFragment();
    const chunk=sourceFile?await read(from,to):bytes.subarray(from,to);if(token!==renderToken)return;
    for(let offset=from;offset<to;offset+=width){const row=document.createElement('div');row.className='hexview-row';const address=document.createElement('span');address.className='hexview-address';address.textContent=offset.toString(16).toUpperCase().padStart(8,'0');row.append(address);
      for(let i=0;i<width;i++){const n=offset+i;if(n>=to){const empty=document.createElement('span');row.append(empty);continue;}const button=document.createElement('button');button.type='button';button.className='hexview-byte';button.dataset.offset=String(n);button.textContent=C.hex(chunk[n-from]);button.setAttribute('aria-label','偏移 0x'+n.toString(16).toUpperCase()+'，字节 '+C.hex(chunk[n-from]));row.append(button);}
      const text=document.createElement('span');text.className='hexview-ascii';
      for(let n=offset;n<Math.min(offset+width,to);n++){const char=document.createElement('span');char.className='hexview-ascii-char';char.dataset.asciiOffset=String(n);char.textContent=H.ascii(chunk.subarray(n-from,n-from+1));text.append(char);}
      row.append(text);fragment.append(row);
    }
    $('hexview-grid').replaceChildren(fragment);
    $('hexview-page').textContent='第 '+(page+1)+' / '+Math.ceil(bytes.length/H.pageSize(rowWidth,rowLimit))+' 页 · 本页 '+Math.ceil((to-from)/rowWidth)+' 行 / 最多 '+rowLimit+' 行 · 偏移 0x'+from.toString(16).toUpperCase()+'–0x'+(to-1).toString(16).toUpperCase();updateSelection();
  }
  function load(data,name){clear();if(!data.length)throw Error('文件或报文为空。');if(data.length>H.MAX_BYTES)throw Error('文件或报文最多支持 4 MiB。');bytes=data;for(const id of ['select','jump','copy','download'])$('hexview-'+id).disabled=false;$('hexview-status').textContent=name+' · '+bytes.length+' 字节 · 单击选择字节，Shift+单击扩展选区';render();}
  on('hexview-parse','click',()=>{++loadToken;clear();load(H.parse($('hexview-input').value),'HEX 文本');});
  on('hexview-input','input',()=>{++loadToken;$('hexview-file').value='';clear();});
  on('hexview-file','change',async()=>{
    const token=++loadToken,file=$('hexview-file').files[0];clear();$('hexview-input').value='';if(!file)return;$('hexview-filename').textContent=file.name;$('hexview-filename').title=file.name;
    $('hexview-status').textContent='正在读取 '+file.name;
    try{if(file.slice){if(!file.size)throw Error('文件为空。');sourceFile=file;bytes={length:file.size};for(const id of ['select','jump','copy','download'])$('hexview-'+id).disabled=false;$('hexview-status').textContent=file.name+' · '+file.size+' 字节 · 按页读取';await render();}else{const buffer=await file.arrayBuffer();if(token!==loadToken)return;load(new Uint8Array(buffer),file.name);}}catch(e){if(token!==loadToken)return;clear();throw e;}
  });
  on('hexview-example','click',()=>{++loadToken;$('hexview-file').value='';$('hexview-input').value='00 00 80 3F FF FF FF FF 48 65 6C 6C 6F 00 E4 BD A0 E5 A5 BD';$('hexview-endian').value='little';load(H.parse($('hexview-input').value),'内置示例');length=4;updateSelection();});
  on('hexview-clear','click',()=>{++loadToken;$('hexview-input').value='';$('hexview-file').value='';clear();});
  on('hexview-prev','click',()=>goToPage(page));on('hexview-next','click',()=>goToPage(page+2));
  on('hexview-pages','click',e=>{const b=e.target.closest('[data-page]');if(b&&!b.disabled)return goToPage(Number(b.dataset.page));});
  on('hexview-page-input','change',jumpToPage);
  on('hexview-page-input','keydown',e=>{if(e.key==='Enter'){e.preventDefault();return jumpToPage();}});
  on('hexview-select','click',()=>{const r=H.range(bytes,$('hexview-start').value,$('hexview-length').value);start=anchor=r.start;length=r.length;page=Math.floor(start/H.pageSize(rowWidth,rowLimit));render();});
  on('hexview-jump','click',()=>{const r=H.range(bytes,$('hexview-start').value,'1');start=anchor=r.start;length=1;page=Math.floor(start/H.pageSize(rowWidth,rowLimit));render();});
  for(const id of ['hexview-start','hexview-length'])on(id,'input',()=>{++selectionToken;$('hexview-copy').disabled=true;$('hexview-download').disabled=true;});
  function applyWidth(){const n=Number($('hexview-custom-width').value);if(!Number.isInteger(n)||n<1||n>256)throw Error('自定义每行字节数必须是 1–256 的整数。');rowWidth=n;if(bytes.length){page=Math.floor(start/H.pageSize(rowWidth,rowLimit));render();}}
  on('hexview-width','change',()=>{const custom=$('hexview-width').value==='custom';$('hexview-custom-controls').hidden=!custom;if(custom){applyWidth();}else{rowWidth=Number($('hexview-width').value);if(bytes.length){page=Math.floor(start/H.pageSize(rowWidth,rowLimit));render();}}});
  on('hexview-apply-width','click',applyWidth);
  on('hexview-custom-width','keydown',e=>{if(e.key==='Enter'){e.preventDefault();applyWidth();}});
  function applyRows(){const n=Number($('hexview-custom-rows').value);H.pageSize(rowWidth,n);rowLimit=n;if(bytes.length){page=Math.floor(start/H.pageSize(rowWidth,rowLimit));render();}}
  on('hexview-rows','change',()=>{const custom=$('hexview-rows').value==='custom';$('hexview-custom-row-controls').hidden=!custom;if(custom){applyRows();}else{rowLimit=Number($('hexview-rows').value);if(bytes.length){page=Math.floor(start/H.pageSize(rowWidth,rowLimit));render();}}});
  on('hexview-apply-rows','click',applyRows);
  on('hexview-custom-rows','keydown',e=>{if(e.key==='Enter'){e.preventDefault();applyRows();}});
  on('hexview-search','click',find);
  on('hexview-query','input',()=>clearSearch('查询内容已更改，等待查询'));
  on('hexview-query','keydown',e=>{if(e.key==='Enter'){e.preventDefault();find();}});
  on('hexview-search-prev','click',()=>locateMatch(matchIndex-1));
  on('hexview-search-next','click',()=>locateMatch(matchIndex+1));
  on('hexview-search-jump','click',()=>{const n=H.offset($('hexview-match-index').value);if(n<1||n>matches.length)throw Error('匹配序号必须在 1–'+matches.length+' 内。');locateMatch(n-1);});
  on('hexview-endian','change',updateSelection);
  on('hexview-grid','click',e=>{const b=e.target.closest('[data-offset]');if(!b)return;const n=Number(b.dataset.offset);if(e.shiftKey){start=Math.min(anchor,n);length=Math.abs(anchor-n)+1;}else{start=anchor=n;length=1;}updateSelection();});
  function copySelected() {
    if ($('hexview-copy').disabled || !bytes.length) throw Error('请先应用有效的字节选区。');
    H.range(bytes, start, length);
    var data = bytes, from = start, count = length;
    $('hexview-copy-status').textContent = '正在复制…';
    function failed(e) {
      if (bytes === data) $('hexview-copy-status').textContent = '复制失败，请重试';
      U.toast('复制失败，请重试');
      throw e;
    }
    var pending;
    try {
      if (!(navigator.clipboard && window.isSecureContext)) {
        if (!legacyCopy || legacyCopy.data !== data || legacyCopy.from !== from || legacyCopy.count !== count) throw Error('选区尚未准备完成，请重新应用选区。');
        // Keep execCommand inside the original user event on Firefox 52.
        pending = U.copy(legacyCopy.text);
      } else if (!sourceFile) {
        pending = U.copy(C.bytesHex(bytes.subarray(from, from + count)));
      } else {
        pending = read(from, from + count).then(function (chunk) { return U.copy(C.bytesHex(chunk)); });
      }
    } catch (e) { return failed(e); }
    return Promise.resolve(pending).then(function () {
      var message = '已复制 ' + count + ' 字节 HEX';
      U.toast(message, 'copy-success');
      if (bytes === data && start === from && length === count) $('hexview-copy-status').textContent = message;
    }, failed);
  }
  on('hexview-copy','click',copySelected);
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.repeat||e.altKey||e.shiftKey||!(e.ctrlKey||e.metaKey)||String(e.key).toLowerCase()!=='c')return;
    if($('tool-hexview').hidden||$('hexview-copy').disabled||!bytes.length)return;
    const target=e.target;if(target.closest&&target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]'))return;
    if(window.getSelection&&String(window.getSelection()))return;
    e.preventDefault();U.safely(copySelected)();
  });
  on('hexview-download','click',()=>{H.range(bytes,start,length);U.download(sourceFile?sourceFile.slice(start,start+length):bytes.slice(start,start+length),'selection-'+start.toString(16).toUpperCase()+'.bin');});
  const settings=document.querySelector('.hexview-settings');
  document.addEventListener('pointerdown',e=>{if(settings.open&&!settings.contains(e.target))settings.open=false;});
  // Mouse fallback also covers the older supported browsers without Pointer Events.
  document.addEventListener('mousedown',e=>{if(settings.open&&!settings.contains(e.target))settings.open=false;});
  settings.addEventListener('focusout',()=>{setTimeout(()=>{if(settings.open&&!settings.contains(document.activeElement))settings.open=false;},0);});
  settings.addEventListener('keydown',e=>{if(e.key==='Escape'){settings.open=false;settings.querySelector('summary').focus();e.preventDefault();}});
  clear();
})();
