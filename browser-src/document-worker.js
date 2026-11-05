'use strict';
importScripts('./document-core.js');
self.onmessage = async event => {
  try {
    const {action, data} = event.data;
    if (action === 'unpack') {
      importScripts('./vendor/fflate.js');
      let total=0;
      const files=fflate.unzipSync(new Uint8Array(data),{filter:info=>{
        total+=info.originalSize;
        if(total > DevDocuments.limits.batchBytes) throw new Error('识别结果超过 128 MiB。');
        if(info.name.startsWith('/') || info.name.includes('\\') || info.name.split('/').includes('..')) throw new Error('识别结果包含非法路径。');
        return true;
      }});
      const metadata=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(files['result.json']));
      if(metadata.schema!==1 || metadata.markdown!=='document.md' || !Array.isArray(metadata.assets)) throw new Error('识别结果格式不受支持。');
      const markdown=DevDocuments.checkedOutput(new TextDecoder('utf-8',{fatal:true}).decode(files['document.md']));
      const assets=metadata.assets.map(path=>{
        if(!path.startsWith('assets/') || !files[path]) throw new Error('识别结果缺少图片。');
        return {path,bytes:files[path]};
      });
      self.postMessage({markdown,assets,warnings:metadata.warnings || [],stats:metadata.stats},assets.map(asset=>asset.bytes.buffer));return;
    }
    if (action === 'zip') {
      importScripts('./vendor/fflate.js');
      const bytes = fflate.zipSync(data,{level:6});
      self.postMessage({bytes},[bytes.buffer]); return;
    }
    if (action !== 'docx') throw new Error('未知文档操作。');
    const bytes = new Uint8Array(data);
    DevDocuments.inspectDocx(bytes);
    importScripts('./vendor/mammoth.browser.min.js');
    const assets = [], warnings = new Set(); let total = 0;
    const extensions = {'image/png':'png','image/jpeg':'jpg','image/gif':'gif','image/webp':'webp','image/bmp':'bmp','image/tiff':'tiff','image/x-emf':'emf','image/x-wmf':'wmf','image/svg+xml':'svg'};
    const result = await mammoth.convertToHtml({arrayBuffer:data},{
      externalFileAccess:false, includeEmbeddedStyleMap:false,
      styleMap:["p[style-name='标题 1'] => h1:fresh","p[style-name='标题 2'] => h2:fresh","p[style-name='标题 3'] => h3:fresh","p[style-name='代码'] => pre:fresh"],
      convertImage:mammoth.images.imgElement(async image => {
        const bytes = new Uint8Array(await image.readAsArrayBuffer()); total += bytes.length;
        if (total > 32*1024*1024) throw new Error('DOCX 图片总量超过 32 MiB，请压缩图片后重试。');
        const extension = extensions[image.contentType] || 'bin', path = 'assets/image-' + (assets.length+1) + '.' + extension;
        assets.push({path,bytes});
        if (!['png','jpg','gif','webp','svg'].includes(extension)) warnings.add('部分 Word 图片格式可能无法在 Markdown 阅读器中显示，请手动转换。');
        return {src:path};
      })
    });
    DevDocuments.checkedOutput(result.value);
    result.messages.forEach(message=>warnings.add(message.message));
    self.postMessage({html:result.value,assets,warnings:[...warnings]},assets.map(asset=>asset.bytes.buffer));
  } catch (error) { self.postMessage({error:error.message || String(error)}); }
};
