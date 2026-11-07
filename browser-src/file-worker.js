importScripts('./core.js');
// Files are read in bounded chunks; binary CRC consumes raw bytes without decoding.
self.onmessage=async({data:{file,mode,p}})=>{
  try {
    const parts=[],decoder=new TextDecoder('utf-8',{fatal:true});
    let count=0,sum=0,xor=0,state=p ? p.init : 0,nibble=-1,group=0,prefix=false,first=true;
    function consume(bytes){
      count+=bytes.length;
      if(mode==='to-bin')parts.push(bytes);
      else {state=DevCore.crc(bytes,{...p,init:state,xorout:0,refout:p.refin});for(const b of bytes){sum=(sum+b)>>>0;xor^=b;}}
    }
    function parse(text,final){
      const out=new Uint8Array(Math.ceil(text.length/2)+1);let used=0;
      for(const c of text){
        if(first){if(/\s/.test(c)||c==='\uFEFF')continue;if(c===':')throw Error('不支持 Intel HEX 记录，请使用纯 HEX 字节文本。');first=false;}
        if(/[\s,:-]/.test(c)){
          if(nibble!==-1||prefix&&group===0)throw Error('十六进制必须成对输入，例如 01 0A FF。');group=0;prefix=false;continue;
        }
        if((c==='x'||c==='X')&&group===1&&nibble===0&&!prefix){prefix=true;group=0;nibble=-1;continue;}
        if(!/^[0-9a-f]$/i.test(c))throw Error('十六进制输入包含无效字符，请使用 00–FF 字节。');
        const n=parseInt(c,16);group++;if(nibble===-1)nibble=n;else{out[used++]=(nibble<<4)|n;nibble=-1;}
      }
      if(final&&(nibble!==-1||prefix&&group===0))throw Error('十六进制必须成对输入，例如 01 0A FF。');
      if(used)consume(out.slice(0,used));
    }
    for(let offset=0;offset<file.size;offset+=262144){
      const bytes=new Uint8Array(await file.slice(offset,offset+262144).arrayBuffer());
      if(mode==='to-hex'){parts.push((offset?'\n':'')+DevCore.bytesHex(bytes));count+=bytes.length;}
      else if(mode==='crc-binary')consume(bytes);
      else parse(decoder.decode(bytes,{stream:true}),false);
      self.postMessage({progress:Math.min(1,(offset+bytes.length)/file.size)});
    }
    if(mode==='crc'||mode==='to-bin')parse(decoder.decode(),true);
    if(!count&&mode!=='crc-binary')throw Error('文件没有可转换或计算的字节。');
    if(mode==='crc'||mode==='crc-binary'){
      if(p.refin!==p.refout)state=DevCore.reflect(state,p.width);
      self.postMessage({crc:((state^p.xorout)&(p.width===32?0xffffffff:(2**p.width-1)))>>>0,count,sums:{sum8:sum&255,sum16:sum&65535,sum32:sum,xor8:xor,lrc:(-sum)&255}});
    }else self.postMessage({blob:new Blob(parts,{type:mode==='to-bin'?'application/octet-stream':'text/plain;charset=utf-8'}),count});
  }catch(e){self.postMessage({error:e.message});}
};
