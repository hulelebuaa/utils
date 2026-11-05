'use strict';
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const root = path.join(__dirname,'public');
const port = Number(process.env.PORT || 8765);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('PORT must be between 1024 and 65535');
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8','.json':'application/json; charset=utf-8'};
const server = http.createServer((req,res) => {
  if (!['GET','HEAD'].includes(req.method)) { res.writeHead(405,{'Allow':'GET, HEAD'}).end(); return; }
  let file;
  try {
    const url = new URL(req.url,'http://localhost');
    if (url.pathname === '/healthz') {
      const body = JSON.stringify({application:'devbench-toolbox',version:require('./package.json').version});
      res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Content-Length':Buffer.byteLength(body),'Cache-Control':'no-store'});
      res.end(req.method === 'HEAD' ? undefined : body); return;
    }
    file = path.resolve(root,'.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!file.startsWith(root + path.sep)) throw new Error('Forbidden');
  } catch (_) { res.writeHead(400).end('Bad request'); return; }
  fs.stat(file,(err,stat) => {
    if (err || !stat.isFile()) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200,{'Content-Type':types[path.extname(file)] || 'application/octet-stream','Content-Length':stat.size,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"});
    if (req.method === 'HEAD') res.end(); else fs.createReadStream(file).pipe(res);
  });
});
server.on('error',e => { console.error('Cannot start DevBench:',e.message); process.exitCode = 1; });
server.listen(port,'127.0.0.1',() => console.log(`DevBench is ready: http://127.0.0.1:${port}\nPress Ctrl+C to stop.`));
