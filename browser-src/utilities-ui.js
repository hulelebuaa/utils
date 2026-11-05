(function(){
'use strict';
const U=window.DevUtilities,D=window.DevUI,$=id=>document.getElementById(id),keys=['batchtext','scaling','subnet','statistics'];
function reset(key){$(key+'-output').value='';$(key+'-metrics').replaceChildren();$(key+'-status').textContent='输入或设置已变更，等待计算';$(key+'-copy').disabled=true;$(key+'-download').disabled=true;}
function show(key,result,status){const object=typeof result==='object';$(key+'-output').value=object?Object.keys(result).map(k=>k+'\t'+result[k]).join('\n'):result;if(object){Object.keys(result).forEach(k=>{const cell=document.createElement('div'),label=document.createElement('span'),v=document.createElement('strong');cell.className='utility-metric';label.textContent=k;v.textContent=String(result[k]);cell.append(label,v);$(key+'-metrics').append(cell);});}$(key+'-status').textContent=status||'计算完成 · 数据仅在本地处理';$(key+'-copy').disabled=!$(key+'-output').value;$(key+'-download').disabled=!$(key+'-output').value;}
function run(key){reset(key);try{
if(key==='batchtext'){const r=U.text($('batchtext-input').value,{trim:$('batchtext-trim').checked,empty:$('batchtext-empty').checked,unique:$('batchtext-unique').checked,case:$('batchtext-case').value,sort:$('batchtext-sort').value,prefix:$('batchtext-prefix').value,suffix:$('batchtext-suffix').value});show(key,r.output,'完成：'+r.before+' 行 → '+r.after+' 行 · '+r.characters+' 个字符（含换行）');}
if(key==='scaling'){if(!$('scaling-input').value.trim())throw Error('请先输入数值。');if($('scaling-mode').value==='fixed'){const r=U.fixed($('scaling-input').value,{radix:$('scaling-radix').value,bits:$('scaling-bits').value,frac:$('scaling-frac').value,signed:$('scaling-signed').value==='signed',decode:$('scaling-fixed-direction').value==='decode'});show(key,{'实际数值':r.value,'整数值':r.raw,'HEX 原始码':r.hex,'二进制':r.binary,'最小步长':r.step,'最小可表示值':r.min,'最大可表示值':r.max,'量化误差（实际−输入）':r.error});}else{const output=U.scale($('scaling-input').value,{radix:$('scaling-radix').value,factor:$('scaling-factor').value,offset:$('scaling-offset').value,reverse:$('scaling-direction').value==='reverse'}),errors=output.split('\n').filter(x=>/^第 \d+ 行：/.test(x)).length;show(key,output,errors?'换算结束 · '+errors+' 行错误，请检查结果中的行号':'批量换算完成 · 空行保持原样');}}
if(key==='subnet')show(key,U.subnet($('subnet-input').value,$('subnet-mask').value,$('subnet-other').value));
if(key==='statistics')show(key,U.stats($('statistics-input').value,$('statistics-percentile').value));
}catch(e){$(key+'-status').textContent='无法计算：'+e.message;throw e;}}
keys.forEach(key=>{
$(key+'-run').addEventListener('click',D.safely(()=>run(key)));
$(key+'-copy').addEventListener('click',D.safely(()=>D.copy($(key+'-output').value)));
$(key+'-download').addEventListener('click',()=>D.download($(key+'-output').value,'DevBench-'+key+'.txt','text/plain;charset=utf-8'));
$(key+'-clear').addEventListener('click',()=>{$(key+'-input').value='';reset(key);});
$('tool-'+key).querySelectorAll('input,select,textarea:not([readonly])').forEach(el=>{el.addEventListener('input',()=>reset(key));el.addEventListener('change',()=>reset(key));});
$(key+'-example').addEventListener('click',D.safely(()=>{
if(key==='batchtext'){$('batchtext-input').value='  apple\nbanana\napple\n\n orange  ';['trim','empty','unique'].forEach(x=>$('batchtext-'+x).checked=true);$('batchtext-sort').value='asc';$('batchtext-case').value='none';$('batchtext-prefix').value='';$('batchtext-suffix').value='';}
if(key==='scaling'){const hex=$('scaling-radix').value==='hex';$('scaling-input').value=$('scaling-mode').value==='fixed'?($('scaling-fixed-direction').value==='decode'?(hex?'0xFFE0':'65504'):(hex?'-0x1':'-0.125')):(hex?'0x0000\n0x0190\n04E2':'0\n400\n1250');$('scaling-factor').value='0.1';$('scaling-offset').value='-40';$('scaling-direction').value='forward';$('scaling-bits').value='16';$('scaling-frac').value='8';$('scaling-signed').value='signed';}
if(key==='subnet'){$('subnet-input').value='192.168.1.100/24';$('subnet-mask').value='24';$('subnet-other').value='192.168.1.200';}
if(key==='statistics'){$('statistics-input').value='12, 15, 18, 18, 21, 24, 30';$('statistics-percentile').value='95';}
run(key);}));
});
$('scaling-mode').addEventListener('change',()=>{const fixed=$('scaling-mode').value==='fixed';$('scaling-scale-settings').hidden=fixed;$('scaling-fixed-settings').hidden=!fixed;});
})();
