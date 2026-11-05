(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./core'));else root.DevHexView=factory(root.DevCore);})(typeof globalThis!=='undefined'?globalThis:this,function(C){
  'use strict';
  const MAX_BYTES=4*1024*1024,PAGE_BYTES=256;
  function parse(text){
    if(typeof text!=='string'||text.length>MAX_BYTES*3+2)throw Error('HEX 文本最多支持 12 Mi 字符，解码后最多 4 MiB。');
    const bytes=C.parseHex(text);
    if(!bytes.length)throw Error('请先输入 HEX 字节。');
    if(bytes.length>MAX_BYTES)throw Error('报文最多支持 4 MiB。');
    return bytes;
  }
  // KMP keeps repeated-byte searches linear; overlapping occurrences are included.
  function search(bytes,text){
    if(typeof text!=='string'||text.length>12290)throw Error('查询序列最多 4096 字节。');
    const pattern=parse(text);if(pattern.length>4096)throw Error('查询序列最多 4096 字节。');
    const failure=new Uint32Array(pattern.length);
    for(let i=1,j=0;i<pattern.length;i++){while(j&&pattern[i]!==pattern[j])j=failure[j-1];if(pattern[i]===pattern[j])j++;failure[i]=j;}
    const found=new Uint32Array(bytes.length);let count=0;
    for(let i=0,j=0;i<bytes.length;i++){while(j&&bytes[i]!==pattern[j])j=failure[j-1];if(bytes[i]===pattern[j])j++;if(j===pattern.length){found[count++]=i-pattern.length+1;j=failure[j-1];}}
    return {offsets:found.subarray(0,count),length:pattern.length};
  }
  function isMatch(offset,offsets,size){
    let lo=0,hi=offsets.length;while(lo<hi){const mid=Math.floor((lo+hi)/2);if(offsets[mid]<=offset)lo=mid+1;else hi=mid;}
    return lo>0&&offset<offsets[lo-1]+size;
  }
  function pageSize(width,rows){
    if(!Number.isInteger(width)||width<1||width>256||!Number.isInteger(rows)||rows<1||rows>256)throw Error('每行字节数和每页行数必须是 1–256 的整数。');
    return width*rows;
  }
  function offset(value){
    const s=String(value).trim();
    if(!/^(?:\d+|0x[0-9a-f]+)$/i.test(s))throw Error('偏移和长度支持十进制或 0x 前缀十六进制整数。');
    const n=Number(s);if(!Number.isSafeInteger(n))throw Error('偏移或长度超出精确整数范围。');return n;
  }
  function range(bytes,start,length){
    const from=offset(start),count=offset(length);
    if(count<1||from>=bytes.length||count>bytes.length-from)throw Error('选择范围超出报文，长度必须至少为 1 字节。');
    return {start:from,length:count,end:from+count-1};
  }
  function ascii(bytes){return Array.from(bytes,b=>b>=32&&b<=126?String.fromCharCode(b):'.').join('');}
  function inspect(bytes,start,length,little){
    const r=range(bytes,start,length),head=bytes.subarray(r.start,r.start+Math.min(r.length,4096));
    const result={'起始偏移':'0x'+r.start.toString(16).toUpperCase(),'选择长度':r.length+' 字节','字节序':little?'Little-endian（小端）':'Big-endian（大端）'};
    for(const width of [8,16,32,64]){
      if(r.length<width/8){result['Uint'+width]=result['Int'+width]='需至少 '+width/8+' 字节';continue;}
      const slice=Array.from(head.subarray(0,width/8));if(little)slice.reverse();const hex=C.bytesHex(slice,'');
      result['Uint'+width]=C.integerConvert(hex,16,width,false,false).decimal;
      result['Int'+width]=C.integerConvert(hex,16,width,true,false).decimal;
    }
    for(const width of [32,64]){const n=width/8;if(r.length<n){result['Float'+width]='需至少 '+n+' 字节';continue;}const value=C.floatDecode(head.subarray(0,n),width,little);result['Float'+width]=Object.is(value,-0)?'-0':String(value);}
    result['ASCII（不可打印字节用 .）']=ascii(head);
    try{result['UTF-8']=new TextDecoder('utf-8',{fatal:true}).decode(head,{stream:r.length>head.length});}catch(_){result['UTF-8']='所选字节不是有效 UTF-8（可能截断了多字节字符）';}
    if(r.length>head.length)result['文本预览']='仅展示前 4096 字节；数字解释均从选区起点读取所需字节';
    return result;
  }
  return {MAX_BYTES,PAGE_BYTES,parse,search,isMatch,pageSize,offset,range,ascii,inspect};
});
