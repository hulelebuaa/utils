(function (root) {
  'use strict';
  function destination(value) {
    return value.replace(/[\s<>()[\]\\]/g, c => c === '(' ? '%28' : c === ')' ? '%29' : encodeURIComponent(c));
  }
  function convert(html, options = {}) {
    const warnings = new Set(), template = document.createElement('template');
    // Template contents remain inert: no document scripts, images or frames are attached to the live page.
    template.innerHTML = html;
    const fragment = template.content;
    const nodes = fragment.querySelectorAll('*');
    if (nodes.length > 50000) throw new Error('HTML 元素超过 50000 个，请拆分文档后重试。');
    for (const node of nodes) {
      let depth = 0, parent = node;
      while (parent.parentElement) { if (++depth > 128) throw new Error('HTML 嵌套超过 128 层，请简化文档后重试。'); parent = parent.parentElement; }
    }
    fragment.querySelectorAll('script,style,title,meta,link,base,iframe,object,embed,form,button,textarea,select,svg,math,template,[hidden],[aria-hidden="true"]').forEach(node => node.remove());
    let base = null;
    if (options.baseUrl) {
      try { base = new URL(options.baseUrl); } catch (_) { throw new Error('HTML 基准网址无效，请填写完整的 http(s) 网址。'); }
      if (!['http:','https:'].includes(base.protocol)) throw new Error('HTML 基准网址仅支持 http(s)。');
    }
    for (const node of fragment.querySelectorAll('*')) {
      for (const attr of [...node.attributes]) if (/^on/i.test(attr.name) || ['style','srcset','srcdoc'].includes(attr.name)) node.removeAttribute(attr.name);
      for (const attr of ['href','src']) {
        if (!node.hasAttribute(attr)) continue;
        let value = node.getAttribute(attr).trim();
        const compact = value.replace(/[\x00-\x20\x7f-\x9f]/g,'');
        const scheme = compact.match(/^([a-z][a-z\d+.-]*):/i);
        const safeData = attr === 'src' && /^data:image\/(png|jpeg|gif|webp);base64,[a-z\d+/=]+$/i.test(compact);
        if (scheme && !['http','https','mailto','tel'].includes(scheme[1].toLowerCase()) && !safeData) {
          node.removeAttribute(attr); warnings.add('已移除不安全或不受支持的链接 / 图片地址。'); continue;
        }
        if (!scheme && value && !value.startsWith('#')) {
          if (base) value = new URL(value,base).href;
          else if (!options.docx) warnings.add('HTML 中的相对链接 / 图片已保留；可填写基准网址补全，外部图片不会下载。');
        }
        node.setAttribute(attr,value);
      }
    }
    const service = new root.TurndownService({headingStyle:'atx',codeBlockStyle:'fenced',bulletListMarker:'-',emDelimiter:'*',hr:'---'});
    service.use(root.turndownPluginGfm.gfm);
    service.addRule('safe-links',{filter:'a',replacement:(content,node) => {
      const href = node.getAttribute('href');
      return href ? '[' + content + '](' + destination(href) + ')' : content;
    }});
    service.addRule('safe-images',{filter:'img',replacement:(_,node) => {
      const src = node.getAttribute('src'), alt = (node.getAttribute('alt') || '').replace(/[\[\]\\]/g,'\\$&');
      return src ? '![' + alt + '](' + destination(src) + ')' : alt;
    }});
    service.addRule('fenced-code',{filter:'pre',replacement:(_,node) => {
      const text = node.textContent.replace(/\n$/,''), runs = text.match(/`+/g) || [];
      const fence = '`'.repeat(Math.max(3,...runs.map(run=>run.length+1)));
      const language = (node.firstElementChild?.className || '').match(/(?:language|lang)-([\w+-]+)/)?.[1] || '';
      return '\n\n' + fence + language + '\n' + text + '\n' + fence + '\n\n';
    }});
    service.addRule('tables',{filter:'table',replacement:(_,node) => {
      const rows = [...node.querySelectorAll('tr')].filter(row => row.closest('table') === node);
      if (!rows.length) return '';
      if (rows.length > 10000) throw new Error('表格最多支持 10000 行。');
      const grid = []; let merged = false;
      for (let r = 0; r < rows.length; r++) {
        grid[r] ||= []; let c = 0;
        for (const cell of rows[r].children) {
          if (!['TD','TH'].includes(cell.nodeName)) continue;
          while (grid[r][c] !== undefined) c++;
          const columns = Math.max(1,Number(cell.getAttribute('colspan')) || 1), rowCount = Math.max(1,Number(cell.getAttribute('rowspan')) || 1);
          if (columns > 200 || c+columns > 200 || rowCount > 10000) throw new Error('表格合并单元格范围过大。');
          merged ||= columns > 1 || rowCount > 1;
          const content = service.turndown(cell).replace(/\|/g,'\\|').replace(/\n+/g,'<br>');
          for (let dr = 0; dr < Math.min(rowCount,rows.length-r); dr++) {
            grid[r+dr] ||= [];
            for (let dc = 0; dc < columns; dc++) grid[r+dr][c+dc] = !dr && !dc ? content : '';
          }
          c += columns;
        }
      }
      if (merged) warnings.add('表格合并单元格已展开，合并范围内其余位置留空。');
      if (!rows[0].querySelector('th')) warnings.add('无显式表头的表格已将首行作为 Markdown 表头。');
      const width = Math.max(...grid.map(row=>row.length));
      const lines = grid.map(row=>'| ' + Array.from({length:width},(_,i)=>row[i] || '').join(' | ') + ' |');
      lines.splice(1,0,'| ' + Array(width).fill('---').join(' | ') + ' |');
      return '\n\n' + lines.join('\n') + '\n\n';
    }});
    const markdown = root.DevDocuments.checkedOutput(service.turndown(fragment).trim() + '\n');
    return {markdown,warnings:[...warnings]};
  }
  root.DevDocumentHTML = {convert};
})(globalThis);
