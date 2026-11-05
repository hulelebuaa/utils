'use strict';
importScripts('./core.js','./extras.js');
const queue = []; let running = false;
self.onmessage = event => { queue.push(...event.data); run(); };
async function run() {
  if (running) return; running = true;
  while (queue.length) {
    const {id,file} = queue.shift();
    try {
      const hash = new DevExtras.SHA256(), chunk = 2 * 1024 * 1024;
      for (let offset=0;offset<file.size;offset+=chunk) {
        const bytes = new Uint8Array(await file.slice(offset,offset+chunk).arrayBuffer()); hash.update(bytes);
        self.postMessage({id,progress:Math.min(1,(offset+bytes.length)/file.size)});
      }
      self.postMessage({id,hash:hash.digest(),progress:1});
    } catch(e) { self.postMessage({id,error:e.message || '无法读取文件'}); }
  }
  running = false;
}
