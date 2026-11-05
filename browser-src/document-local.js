(function(root) {
  'use strict';
  const headers = {'X-DevBench-Local':'1'};
  async function request(path,options = {}) {
    const response = await fetch(path,{...options,headers:{...headers,...options.headers}});
    if (!response.ok) {
      let body; try {body=await response.json();}catch (_) {}
      throw new Error(body?.error || (response.status === 404 ? '当前服务不支持本地识别，请使用新版独立程序启动工具箱。' : '本地引擎请求失败：'+response.status));
    }
    return response;
  }
  function aborted(signal) {if(signal.aborted) throw signal.reason || new Error('已取消处理。');}
  function pause(signal) {
    return new Promise((resolve,reject)=>{
      const cancel=()=>{clearTimeout(timer);reject(signal.reason || new Error('已取消处理。'));};
      const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve();},2000);
      signal.addEventListener('abort',cancel,{once:true});
      if(signal.aborted) cancel();
    });
  }
  async function waitJob(job,signal,progress) {
    const cancel=()=>{void request('/api/pdf/jobs/'+job.id,{method:'DELETE',keepalive:true}).catch(()=>{});};
    signal.addEventListener('abort',cancel,{once:true});
    try {
      for (;;) {
        aborted(signal);progress(job);
        if (job.state === 'complete') return job;
        if (job.state === 'failed' || job.state === 'cancelled') throw new Error(job.error || '本地识别失败，请查看日志。');
        await pause(signal);
        job=await (await request('/api/pdf/jobs/'+job.id,{signal})).json();
      }
    } finally { signal.removeEventListener('abort',cancel);if(signal.aborted)cancel(); }
  }
  async function install(signal,progress,vision='none') {
    const job=await (await request('/api/pdf/engine/install?vision='+encodeURIComponent(vision),{method:'POST',signal})).json();
    return waitJob(job,signal,progress);
  }
  async function convert(file,options,signal,progress) {
    const range=root.DevDocuments.pageRange(options.range), query=new URLSearchParams({start:String(range.start),end:String(range.end),formula:options.formula?'1':'0',describe:options.describe?'1':'0',vision:options.vision || 'quality'});
    const job=await (await request('/api/pdf/jobs?'+query,{method:'POST',headers:{'Content-Type':'application/pdf'},body:file,signal})).json();
    await waitJob(job,signal,progress);aborted(signal);
    const response=await request('/api/pdf/jobs/'+job.id+'/result',{signal});
    const length=Number(response.headers.get('Content-Length'));
    if(length > root.DevDocuments.limits.batchBytes) throw new Error('识别结果超过 128 MiB，请缩小页码范围。');
    const buffer=await response.arrayBuffer();
    if(buffer.byteLength > root.DevDocuments.limits.batchBytes) throw new Error('识别结果超过 128 MiB，请缩小页码范围。');
    return buffer;
  }
  root.DevLocalPDF={status:async signal=>(await request('/api/pdf/engine',{signal})).json(),install,convert};
})(globalThis);
