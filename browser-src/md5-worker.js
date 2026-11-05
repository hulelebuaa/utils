'use strict';
importScripts('./core.js');
const jobs = [];
let running = false;
self.onmessage = event => { jobs.push(...event.data); run(); };
async function run() {
  if (running) return;
  running = true;
  while (jobs.length) {
    const {id,file} = jobs.shift();
    try {
      const md5 = new DevCore.MD5(), chunkSize = 2 * 1024 * 1024;
      for (let offset = 0; offset < file.size; offset += chunkSize) {
        const bytes = new Uint8Array(await file.slice(offset,offset + chunkSize).arrayBuffer());
        md5.update(bytes);
        self.postMessage({id,progress:Math.min(1,(offset + bytes.length) / file.size)});
      }
      self.postMessage({id,hash:md5.digest(),progress:1});
    } catch (e) { self.postMessage({id,error:e.message || '无法读取文件'}); }
  }
  running = false;
}
