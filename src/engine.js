'use strict';
// Keep this module free of DOM and network APIs. Also loaded in the file worker.
const CacheEngine = (() => {
  const fields = ['input','output','write','read','short','long'];
  const str = v => typeof v === 'string' ? v.trim().slice(0,600) : '';
  const day = t => {
    const d = new Date(t);
    return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  };
  function reader(){
    const unique = new Map(), projects = new Map(), sessions = new Map();
    const quality = {files:0, lines:0, ignored:0, bad:0, duplicates:0, missingID:0, conflict:0};
    const index = (map,key) => {
      if (!map.has(key)) map.set(key, map.size + 1);
      return map.get(key);
    };
    function add(line, name, no, file) {
      if (!line.trim()) return;
      quality.lines++;
      let o;
      try {o = JSON.parse(line)} catch {quality.bad++; return}
      const msg = o?.message, u = msg?.usage;
      // Some stripped Claude Code exports omit top-level type and role.
      // Do not infer an assistant if any explicit tag contradicts it.
      const stripped = o?.type == null && (msg?.role === 'assistant' ||
        (msg?.role==null && str(msg?.id) && str(msg?.model) && u &&
        (u.cache_creation_input_tokens!=null || u.cache_read_input_tokens!=null)));
      if ((o?.type !== 'assistant' && !stripped) || (msg?.role!=null && msg.role!=='assistant') ||
          msg?.model === '<synthetic>' || !u) {quality.ignored++;return}
      if(o.cacheDiffSample===true)quality.sample=true;
      const time = Date.parse(str(o.timestamp));
      const short = u.cache_creation?.ephemeral_5m_input_tokens ?? 0;
      const long = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
      if (!Number.isSafeInteger(short) || !Number.isSafeInteger(long)) {quality.bad++;return}
      const write = u.cache_creation_input_tokens ?? (short+long);
      const input = u.input_tokens ?? 0, output = u.output_tokens ?? 0, read = u.cache_read_input_tokens ?? 0;
      if (!Number.isFinite(time) || ![input,output,read,write,short,long].every(x=>Number.isSafeInteger(x)&&x>=0&&x<1e10)
          || short+long>write || input+output+read+write===0) {quality.bad++;return}
      const sub = !!(o.isSidechain===true || str(o.agentId) || /(^|[\\/])subagents[\\/]|(^|[\\/])agent-[^\\/]+\.jsonl$/i.test(name));
      const id = str(msg.id) || str(o.requestId);
      if (!id) quality.missingID++;
      const key = id ? 'm:'+id : str(o.uuid) ? 'u:'+o.uuid : 'l:'+file+':'+no;
      const session = index(sessions,JSON.stringify([str(o.sessionId)||'file-'+file, sub ? str(o.agentId)||'agent-'+file : '']));
      const project = index(projects,str(o.cwd) || '(无工作目录)');
      const rec = {time,project,session,sub,file,no,version:str(o.version)||'未知版本',model:str(msg.model)||'未知模型',
        input,output,read,write,short,long};
      const prev = unique.get(key);
      if(prev){
        quality.duplicates++;
        if(fields.some(k=>rec[k]!==prev[k])) quality.conflict++;
        // Keep the most complete output snapshot, preferring the original (main) on ties.
        if (prev.output>output || (prev.output===output && ((!prev.sub&&sub) || (prev.sub===sub && prev.time>time)))) return;
      }
      unique.set(key,rec);
    }
    function finish(){
      const rows = Array.from(unique.values()).sort((a,b)=>a.time-b.time||a.file-b.file||a.no-b.no);
      const names = Array.from(projects.keys());
      return {rows,names,quality};
    }
    return {add,quality,finish};
  }
  async function parse(files, progress=()=>{}){
    const source = reader();
    for (let f=0;f<files.length;f++){
      const file=files[f], name=file.webkitRelativePath||file.name||'sample.jsonl';
      const handle=file.stream().getReader(), decoder=new TextDecoder();
      let pending='', number=0, dropping=false;
      const cap=12*1024*1024;
      while(true){
        const {done,value}=await handle.read();
        const lines=(pending+decoder.decode(value,{stream:!done})).split('\n');
        pending=done?'':lines.pop();
        for(const line of lines){
          number++;
          if(dropping || line.length>cap){source.quality.lines++;source.quality.bad++;dropping=false;continue}
          source.add(line,name,number,f);
        }
        if(pending.length>cap || dropping){dropping=true;pending=''}
        if(done) break;
      }
      source.quality.files++;
      progress(f+1);
    }
    return source.finish();
  }
  function annotate(rows) {
    const prior = new Map();
    for(const r of rows){
      r.day=day(r.time);
      r.prev=prior.get(r.session);
      r.gap=r.prev?Math.round((r.time-r.prev.time)/1000):null;
      r.large=r.write>=20000 && r.write*2>=r.write+r.input+r.read;
      r.kind=!r.large?'normal':!r.prev?'first':r.model!==r.prev.model?'switch':
        r.prev.large && r.time-r.prev.time<=60000?'pair':r.time-r.prev.time>=300000?'idle':'burst';
      prior.set(r.session,r);
    }
    return rows;
  }
  function stats(rows){
    const s={n:rows.length, sessions:new Set(rows.map(r=>r.session)).size,subWrite:0, subN:0, flags:0};
    for(const k of fields) s[k]=0;
    for(const r of rows){
      for(const k of fields) s[k]+=r[k];
      if (r.sub){s.subWrite+=r.write;s.subN++}
      if (r.large) s.flags++;
    }
    s.avg=s.n?s.write/s.n:null;
    s.fraction=s.read+s.input+s.write?s.read/(s.read+s.input+s.write):null;
    return s;
  }
  function breakdown(a,b){
    if(!a.n||!b.n)return null;
    const amount=Math.round((b.n-a.n)*a.avg);
    return {total:b.write-a.write,amount,intensity:b.write-a.write-amount,sub:b.subWrite-a.subWrite,
      main:b.write-b.subWrite-(a.write-a.subWrite)};
  }
  function bins(rows,count){
    const out=[];
    for(let i=0;i<count&&rows.length;i++){
      const start=Math.floor(i*rows.length/count),end=Math.floor((i+1)*rows.length/count);
      const list=rows.slice(start,end);
      if(list.length)out.push({value:stats(list).avg,start,end,peak:list.reduce((p,r)=>p.write>r.write?p:r)});
    }
    return out;
  }
  return {day,reader,parse,annotate,stats,breakdown,bins};
})();
if(typeof module!=='undefined')module.exports=CacheEngine;
