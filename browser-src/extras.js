(function(root,factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core'));
  else root.DevExtras = factory(root.DevCore);
})(typeof globalThis !== 'undefined' ? globalThis : this,function(C) {
  'use strict';
  function checkText(text,max = 262144) { if (typeof text !== 'string' || text.length > max) throw new Error('文本最多支持 ' + (max / 1024) + ' Ki 字符。'); }
  function textConvert(text,action) {
    checkText(text);
    if (action === 'unicode-encode') return text.split('').map(c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0')).join('');
    if (action === 'unicode-decode') {
      let out = '';
      for (let i=0;i<text.length;) {
        if (text[i] !== '\\' || text[i+1] !== 'u') { out += text[i++]; continue; }
        const match = /^\\u(?:\{([0-9a-f]{1,6})\}|([0-9a-f]{4}))/i.exec(text.slice(i));
        if (!match) throw new Error('Unicode 转义无效，支持 \\u4F60 和 \\u{1F600}。');
        const value = parseInt(match[1] || match[2],16);
        if (value > 0x10ffff) throw new Error('Unicode 码点超出范围。');
        out += String.fromCodePoint(value); i += match[0].length;
      }
      return out;
    }
    if (action === 'json-encode') return JSON.stringify(text);
    if (action === 'json-decode') { let value; try { value = JSON.parse(text); } catch (_) { throw new Error('请输入带双引号的有效 JSON 字符串。'); } if (typeof value !== 'string') throw new Error('输入必须是 JSON 字符串，不能是对象或数组。'); return value; }
    const entities = {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'};
    if (action === 'html-encode') return text.replace(/[&<>"']/g,c=>entities[c]);
    if (action === 'html-decode') return text.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi,(raw,key)=>{
      const map = {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
      if (key[0] !== '#') return map[key.toLowerCase()];
      const n = key[1].toLowerCase() === 'x' ? parseInt(key.slice(2),16) : Number(key.slice(1));
      if (!Number.isInteger(n) || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) throw new Error('HTML 数字实体含无效 Unicode 码点。');
      return String.fromCodePoint(n);
    });
    if (action === 'utf8-encode') return C.bytesHex(new TextEncoder().encode(text));
    if (action === 'utf8-decode') { try { return new TextDecoder('utf-8',{fatal:true}).decode(C.parseHex(text)); } catch (e) { if (e instanceof TypeError) throw new Error('这些字节不是有效 UTF-8。'); throw e; } }
    throw new Error('不支持的文本转换。');
  }
  function urlConvert(text,action) {
    checkText(text);
    try {
      if (action === 'component-encode') return encodeURIComponent(text);
      if (action === 'component-decode') return decodeURIComponent(text);
      if (action === 'uri-encode') return encodeURI(text);
      if (action === 'uri-decode') return decodeURI(text);
      if (action === 'form-encode') return new URLSearchParams([['v',text]]).toString().slice(2);
      if (action === 'form-decode') return decodeURIComponent(text.replace(/\+/g,' '));
      if (action === 'query') return JSON.stringify(Array.from(new URLSearchParams(text.trim().replace(/^\?/,''))),null,2);
      if (action === 'build-query') {
        const rows = JSON.parse(text);
        if (!Array.isArray(rows) || !rows.every(row=>Array.isArray(row) && row.length === 2 && row.every(v=>typeof v === 'string'))) throw new Error('需要 [["参数名","参数值"], ...] 形式的 JSON 数组。');
        return new URLSearchParams(rows).toString();
      }
      if (action === 'parse') {
        const url = new URL(text.trim());
        if (!['http:','https:'].includes(url.protocol)) throw new Error('结构解析仅支持完整 HTTP(S) URL。');
        return JSON.stringify({href:url.href,protocol:url.protocol,origin:url.origin,hostname:url.hostname,port:url.port,pathname:url.pathname,hash:url.hash,query:Array.from(url.searchParams)},null,2);
      }
    } catch (e) { if (e instanceof URIError) throw new Error('URL 编码无效：存在非法百分号、UTF-8 字节或未配对代理字符。'); if (e instanceof SyntaxError) throw new Error('参数数组的 JSON 格式无效。'); if (e instanceof TypeError) throw new Error('请输入完整有效的 URL，例如 https://example.com/?a=1。'); throw e; }
    throw new Error('不支持的 URL 操作。');
  }
  function decodeJWT(input,now = Date.now()) {
    checkText(input,65536);
    const token = input.trim().replace(/^Bearer\s+/i,''), parts = token.split('.');
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts.every(p=>/^[A-Za-z0-9_-]*$/.test(p))) throw new Error('需要三段 Base64URL 格式的 JWT；不支持五段式 JWE。');
    let headerText,payloadText,header,payload;
    try {
      const decode = part => new TextDecoder('utf-8',{fatal:true}).decode(C.decodeBase64(part,true));
      headerText = decode(parts[0]); payloadText = decode(parts[1]); header = JSON.parse(headerText); payload = JSON.parse(payloadText);
      C.decodeBase64(parts[2],true);
    } catch (_) { throw new Error('JWT 包含无效 Base64URL、UTF-8 或 JSON。'); }
    if (!header || typeof header !== 'object' || Array.isArray(header) || !payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('JWT Header 和 Payload 必须是 JSON 对象。');
    if (typeof header.alg !== 'string' || !header.alg) throw new Error('JWT Header 缺少 alg。');
    if (header.b64 === false) throw new Error('不支持未编码 Payload 的 JWS。');
    if ((header.alg === 'none') !== (parts[2] === '')) throw new Error('JWT 的 alg 与签名是否为空不一致。');
    const claims = [];
    for (const key of ['iat','nbf','exp']) if (Object.prototype.hasOwnProperty.call(payload,key)) {
      const value = payload[key], date = typeof value === 'number' && Number.isFinite(value) ? new Date(value*1000) : new Date(NaN);
      claims.push({name:key,value,utc:Number.isFinite(date.getTime()) ? date.toISOString() : '无效 NumericDate',state:key === 'exp' && Number.isFinite(date.getTime()) ? (now >= date.getTime() ? '已过期' : '尚未过期') : key === 'nbf' && Number.isFinite(date.getTime()) ? (now < date.getTime() ? '尚未生效' : '已到生效时间') : ''});
    }
    return {header:C.formatJSON(headerText).text,payload:C.formatJSON(payloadText).text,algorithm:header.alg,signatureBytes:C.decodeBase64(parts[2],true).length,claims,verified:false};
  }
  function diffLines(left,right,ignoreWhitespace = false) {
    checkText(left); checkText(right);
    const lines = text => text === '' ? [] : text.replace(/\r\n?/g,'\n').split('\n');
    const a = lines(left), b = lines(right), n = a.length, m = b.length;
    if (n > 1500 || m > 1500) throw new Error('每侧最多 1500 行，请缩小对比范围。');
    const norm = line => ignoreWhitespace ? line.trim() : line;
    const na = a.map(norm), nb = b.map(norm), width = m+1, table = new Uint16Array((n+1)*(m+1));
    for (let i=n-1;i>=0;--i) for (let j=m-1;j>=0;--j) table[i*width+j] = na[i] === nb[j] ? table[(i+1)*width+j+1]+1 : Math.max(table[(i+1)*width+j],table[i*width+j+1]);
    const rows = []; let i=0,j=0,added=0,removed=0;
    while (i<n || j<m) {
      if (i<n && j<m && na[i] === nb[j]) { rows.push({type:'equal',oldLine:i+1,newLine:j+1,left:a[i++],right:b[j++]}); }
      else if (i<n && (j===m || table[(i+1)*width+j] >= table[i*width+j+1])) { rows.push({type:'remove',oldLine:i+1,newLine:null,left:a[i++],right:''}); ++removed; }
      else { rows.push({type:'add',oldLine:null,newLine:j+1,left:'',right:b[j++]}); ++added; }
    }
    return {rows,added,removed,equal:rows.length-added-removed};
  }
  const K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  const rr = (n,b) => (n>>>b)|(n<<(32-b));
  class SHA256 {
    constructor() { this.state = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]); this.buffer = new Uint8Array(64); this.words = new Uint32Array(64); this.used=0; this.length=0; this.finished=false; }
    block(bytes,offset) {
      const w = this.words;
      for (let i=0;i<16;++i) { const k=offset+i*4; w[i]=(bytes[k]<<24)|(bytes[k+1]<<16)|(bytes[k+2]<<8)|bytes[k+3]; }
      for (let i=16;i<64;++i) { const x=w[i-15],y=w[i-2],s0=rr(x,7)^rr(x,18)^(x>>>3),s1=rr(y,17)^rr(y,19)^(y>>>10); w[i]=(w[i-16]+s0+w[i-7]+s1)>>>0; }
      let [a,b,c,d,e,f,g,h] = this.state;
      for (let i=0;i<64;++i) {
        const s1=rr(e,6)^rr(e,11)^rr(e,25),ch=(e&f)^(~e&g),t1=(h+s1+ch+K[i]+w[i])>>>0;
        const s0=rr(a,2)^rr(a,13)^rr(a,22),maj=(a&b)^(a&c)^(b&c),t2=(s0+maj)>>>0;
        h=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;
      }
      [a,b,c,d,e,f,g,h].forEach((v,i)=>this.state[i]=(this.state[i]+v)>>>0);
    }
    update(bytes) {
      if (this.finished) throw new Error('SHA-256 已结束。');
      this.length += bytes.length; if (!Number.isSafeInteger(this.length)) throw new Error('文件长度超出安全范围。');
      let i=0;
      if (this.used) { const count=Math.min(64-this.used,bytes.length); this.buffer.set(bytes.subarray(0,count),this.used); this.used+=count; i=count; if (this.used===64) { this.block(this.buffer,0); this.used=0; } }
      for (;i+64<=bytes.length;i+=64) this.block(bytes,i);
      if (i<bytes.length) { this.buffer.set(bytes.subarray(i)); this.used=bytes.length-i; }
      return this;
    }
    digest() {
      if (this.finished) throw new Error('SHA-256 已结束。');
      const length=this.length, pad=new Uint8Array(this.used<56 ? 64-this.used : 128-this.used), view=new DataView(pad.buffer);
      pad[0]=0x80; view.setUint32(pad.length-8,Math.floor(length/536870912),false); view.setUint32(pad.length-4,(length*8)>>>0,false);
      this.update(pad); this.finished=true;
      return Array.from(this.state,n=>n.toString(16).padStart(8,'0')).join('');
    }
  }
  return {textConvert,urlConvert,decodeJWT,diffLines,SHA256};
});
