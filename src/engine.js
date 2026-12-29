'use strict';
// This module also runs inside a blob worker. It has no DOM or network dependencies.
const CacheEngine = (() => {
  const fields = ['input','output','write','read','short','long'];
  const earliest=Date.UTC(1000,0,2),latest=Date.UTC(9999,11,31);
  const identity = v => typeof v === 'string' ? v.trim() : '';
  const str = v => identity(v).slice(0,600);
  const day = t => {
    const d = new Date(t);
    return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  };
  // Work with the local calendar label. Subtracting a fixed number of hours from
  // a local timestamp could select the wrong date across a daylight saving change.
  function week(localDay) {
    const d=new Date(localDay+'T12:00:00Z');
    d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
    return d.toISOString().slice(0,10);
  }
  function reader(){
    const unique = new Map(), projects = new Map(), sessions = new Map();
    const sources=[], pending=[], variants=new Map();
    let sampleType;
    const quality = {files:0, lines:0, ignored:0, bad:0, duplicates:0, missingID:0, conflict:0,
      linked:0, ambiguous:0, unresolved:0, examples:[], missingWrite:0, incompleteInput:0};
    const index = (map,key) => {
      if (!map.has(key)) map.set(key, map.size + 1);
      return map.get(key);
    };
    // Shared folders often contain many identical copies. Track distinct
    // readings only if we actually see a disagreement.
    const reading=r=>JSON.stringify(fields.map(k=>r[k]));
    const completeness=r=>Number(r.input!==null)+Number(r.read!==null);
    function merge(key,rec){
      const prev=unique.get(key);
      if(!prev){unique.set(key,rec);return}
      quality.duplicates++;
      // Prefer a usable meter, more output, the main copy, then the latest
      // observation. Never break a tie in conflicting counts by file order.
      const rank=Number(rec.write!==null)-Number(prev.write!==null) ||
        (rec.output??-1)-(prev.output??-1) || Number(prev.sub)-Number(rec.sub) ||
        rec.time-prev.time || completeness(rec)-completeness(prev);
      const changed=fields.some(k=>prev[k]!==rec[k]);
      const tie=!rank&&(changed||rec.project!==prev.project||rec.version!==prev.version||rec.model!==prev.model);
      let info=variants.get(key);
      if((changed||tie)&&!info){
        info={values:new Set([reading(prev)]),tie:null};
        variants.set(key,info);
      }
      if(changed){
        const value=reading(rec);
        if(!info.values.has(value)){info.values.add(value);quality.conflict++}
      }
      if(rank>0){
        unique.set(key,rec);
        if(info)info.tie=null;
      }else if(tie)info.tie=rec;
    }
    function add(line, name, no, file) {
      if (!line.trim()) return;
      quality.lines++;
      let o;
      try {o = JSON.parse(line)} catch {quality.bad++; return}
      const msg = o?.message, u = msg?.usage;
      // Some stripped Claude Code exports omit top-level type and role.
      // Do not infer an assistant if any explicit tag contradicts it.
      const creation=u?.cache_creation;
      const hasParts=creation?.ephemeral_5m_input_tokens!=null || creation?.ephemeral_1h_input_tokens!=null;
      const stripped = o?.type == null && (msg?.role === 'assistant' ||
        (msg?.role==null && str(msg?.id) && str(msg?.model) && u &&
        (u.cache_creation_input_tokens!=null || u.cache_read_input_tokens!=null || hasParts)));
      if ((o?.type !== 'assistant' && !stripped) || (msg?.role!=null && msg.role!=='assistant') ||
          msg?.model === '<synthetic>' || !u) {quality.ignored++;return}
      const time = Date.parse(str(o.timestamp));
      const short = creation?.ephemeral_5m_input_tokens ?? 0;
      const long = creation?.ephemeral_1h_input_tokens ?? 0;
      if (!Number.isSafeInteger(short) || !Number.isSafeInteger(long)) {quality.bad++;return}
      const write = u.cache_creation_input_tokens ?? (hasParts ? short+long : null);
      const input = u.input_tokens ?? null, output = u.output_tokens ?? null, read = u.cache_read_input_tokens ?? null;
      // Use dates whose local year is representable by the four-digit labels.
      if (!Number.isFinite(time) || time<earliest || time>=latest ||
          ![input,output,read,write,short,long].every(x=>x===null||(Number.isSafeInteger(x)&&x>=0&&x<1e10))
          || short+long>write || input+output+read+write===0) {quality.bad++;return}
      if(write!==null){
        const sample=o.cacheDiffSample===true;
        sampleType??=sample;
        if(sampleType!==sample)quality.mixed=true;
        if(sample)quality.sample=true;
      }
      const sub = !!(o.isSidechain===true || str(o.agentId) || /(^|[\\/])subagents[\\/]|(^|[\\/])agent-[^\\/]+\.jsonl$/i.test(name));
      const id=identity(msg.id), request=identity(o.requestId), uuid=identity(o.uuid), sid=identity(o.sessionId);
      if (!id&&!request) quality.missingID++;
      // Numeric fallback IDs cannot collide with a literal session or agent string.
      const session = index(sessions,JSON.stringify([sid||file, sub ? identity(o.agentId)||file : null]));
      const project = index(projects,str(o.cwd));
      const rec = {time,project,session,sub,file,no,version:str(o.version),model:str(msg.model),
        input,output,read,write,short,long};
      // A request may yield several messages. Only connect a stripped copy
      // to a message when the full session/request/row tuple has one owner.
      if(id){
        const key='m:'+id;
        if(sid&&request&&uuid)sources.push({sid,request,uuid,key});
        merge(key,rec);
      }else if(sid&&request&&uuid){
        pending.push({sid,request,uuid,rec});
      }else{
        const key=request?'r:'+JSON.stringify([sid,request]):uuid?'u:'+JSON.stringify([sid,uuid]):'l:'+file+':'+no;
        merge(key,rec);
      }
    }
    function linkCopies(){
      // Usually every message has an ID. Only build a secondary index for
      // row IDs actually seen in a stripped copy, regardless of file order.
      const wanted=new Set(pending.map(p=>p.uuid)),owners=new Map();
      const tuple=p=>JSON.stringify([p.sid,p.request,p.uuid]);
      for(const source of sources){
        if(!wanted.has(source.uuid))continue;
        const link=tuple(source),owner=owners.get(link);
        if(owner!==source.key)owners.set(link,owner===undefined?source.key:null);
      }
      for(const copy of pending){
        const link=tuple(copy),owner=owners.get(link);
        if(owner===null){quality.ambiguous++;continue}
        if(owner)quality.linked++;
        merge(owner??'p:'+link,copy.rec);
      }
    }
    function finish(){
      if(pending.length)linkCopies();
      sources.length=pending.length=0;
      const location=r=>({file:r.file,no:r.no,write:r.write});
      for(const [key,info] of variants){
        if(!info.tie)continue;
        const best=unique.get(key);
        quality.unresolved++;
        if(quality.examples.length<5)quality.examples.push([location(best),location(info.tie)]);
        best.unresolved=true;
      }
      const rows = Array.from(unique.values()).sort((a,b)=>a.time-b.time||a.file-b.file||a.no-b.no);
      const names = Array.from(projects.keys()), interrupted=new Set();
      // Do not count a missing meter as a zero or join two large writes across it.
      // Exclude only after deduplication so a complete snapshot can rescue a call.
      let kept=0;
      quality.incompleteInput=0;
      for(const r of rows){
        if(r.unresolved||r.write===null){interrupted.add(r.session);continue}
        if(interrupted.delete(r.session))r.afterMissing=true;
        if(r.input===null || r.read===null)quality.incompleteInput++;
        rows[kept++]=r;
      }
      quality.missingWrite=rows.length-kept-quality.unresolved;
      rows.length=kept;
      return {rows,names,quality};
    }
    return {add,quality,finish};
  }

  async function parse(files, progress=()=>{}, signal){
    const source=reader(), cap=12*1024*1024;
    let bytes=0, lastProgress=-Infinity, lastYield=performance.now();
    for(let f=0;f<files.length;f++){
      signal?.throwIfAborted();
      const file=files[f], name=file.webkitRelativePath||file.name||'sample.jsonl';
      const handle=file.stream().getReader(), decoder=new TextDecoder();
      const cancel=()=>{handle.cancel().catch(()=>{})};
      signal?.addEventListener('abort',cancel,{once:true});
      let pending=[], length=0, number=0;
      function consume(part,complete){
        if(complete && !length && part.length<=cap){
          source.add(part,name,++number,f);
          return;
        }
        length+=part.length;
        if(length>cap)pending=[];
        else if(part)pending.push(part);
        if(!complete)return;
        number++;
        if(length>cap){source.quality.lines++;source.quality.bad++}
        else if(length)source.add(pending.length===1?pending[0]:pending.join(''),name,number,f);
        length=0;pending=[];
      }
      try{
        while(true){
          const {done,value}=await handle.read();
          signal?.throwIfAborted();
          if(done){consume(decoder.decode(),true);break}
          const chunk=decoder.decode(value,{stream:true});
          // Scan only new text. Re-scanning a long, unfinished JSON line on every
          // chunk is quadratic, especially with embedded tool results.
          let start=0, end;
          while((end=chunk.indexOf('\n',start))!==-1){
            consume(chunk.slice(start,end),true);
            start=end+1;
          }
          if(start<chunk.length)consume(chunk.slice(start),false);
          bytes+=value.byteLength;
          const now=performance.now();
          if(now-lastProgress>=80){progress(f,bytes);lastProgress=now}
          if(signal && now-lastYield>=16){
            await new Promise(resolve=>setTimeout(resolve,0));
            lastYield=performance.now();
          }
          signal?.throwIfAborted();
        }
      }finally{
        signal?.removeEventListener('abort',cancel);
        handle.releaseLock();
      }
      source.quality.files++;
      if(f+1===files.length || performance.now()-lastProgress>=80){
        progress(f+1,bytes);lastProgress=performance.now();
      }
    }
    signal?.throwIfAborted();
    return source.finish();
  }
  function annotate(rows) {
    const prior = new Map();
    let today, monday, first, next;
    for(const r of rows){
      // Rows normally arrive in time order. Use the next local midnight,
      // since a day that crosses a clock change can be 23 or 25 hours long.
      if(!(r.time>=first&&r.time<next)){
        first=r.time;
        today=day(first);
        monday=week(today);
        next=new Date(first).setHours(24,0,0,0);
      }
      r.day=today;r.week=monday;
      r.prev=r.afterMissing?undefined:prior.get(r.session);
      r.gap=r.prev?Math.round((r.time-r.prev.time)/1000):null;
      r.large=r.read!==null && r.input!==null && r.write>=20000 && r.write>=r.input+r.read;
      r.kind=!r.large?'normal':r.afterMissing?'gap':!r.prev?'first':
        (!r.model||!r.prev.model)?'unknown':r.model!==r.prev.model?'switch':
        r.prev.large && r.time-r.prev.time<=60000?'pair':r.time-r.prev.time>=300000?'idle':'burst';
      prior.set(r.session,r);
    }
    return rows;
  }
  function stats(rows){
    const sessions=new Map();
    let highest=0;
    const s={n:rows.length, sessions:0, subWrite:0, subN:0, flags:0,
      input:0,output:0,write:0,read:0,short:0,long:0};
    for(const r of rows){
      const subtotal=(sessions.get(r.session)??0)+r.write;
      sessions.set(r.session,subtotal);
      highest=Math.max(highest,subtotal);
      s.write+=r.write;s.short+=r.short;s.long+=r.long;
      s.input=r.input===null||s.input===null?null:s.input+r.input;
      s.output=r.output===null||s.output===null?null:s.output+r.output;
      s.read=r.read===null||s.read===null?null:s.read+r.read;
      if (r.sub){s.subWrite+=r.write;s.subN++}
      if (r.large) s.flags++;
    }
    s.sessions=sessions.size;
    s.topWrite=highest;
    s.topShare=s.write?highest/s.write:null;
    s.avg=s.n?s.write/s.n:null;
    s.fraction=s.read!==null&&s.input!==null&&s.read+s.input+s.write?s.read/(s.read+s.input+s.write):null;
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
    count=Math.min(count,rows.length);
    for(let i=0;i<count;i++){
      const start=Math.floor(i*rows.length/count),end=Math.floor((i+1)*rows.length/count);
      let peak=rows[start], sum=0;
      for(let j=start;j<end;j++){
        const r=rows[j];sum+=r.write;
        if(r.write>=peak.write)peak=r;
      }
      out.push({value:sum/(end-start),start,end,peak});
    }
    return out;
  }
  // Keep this independent of the selected page and sort direction.
  function sessionStats(rows){
    const bySession=new Map();
    let total=0;
    for(const r of rows){
      let s=bySession.get(r.session);
      if(!s){
        s={session:r.session,sub:r.sub,time:r.time,n:0,flags:0,write:0,peak:0};
        bySession.set(r.session,s);
      }
      s.time=r.time;
      s.n++;
      s.write+=r.write;
      if(r.large)s.flags++;
      s.peak=Math.max(s.peak,r.write);
      total+=r.write;
    }
    const groups=Array.from(bySession.values());
    for(const s of groups)s.share=total?s.write/total:null;
    return groups;
  }

  // Compare like-for-like means under A's observed project/model/role mix.
  // Missing identities and combinations present on only one side carry no weight.
  function matchedMeans(a,b,names,cache){
    // Only immutable selected groups are cached by the app. Swapping them
    // reuses the counts but always recomputes weights from the new A.
    function mix(rows){
      if(cache?.has(rows))return cache.get(rows);
      const byRole=new Map();
      for(const r of rows){
        if(!names[r.project-1]||!r.model)continue;
        const key=r.project*2+Number(r.sub);
        let models=byRole.get(key);
        if(!models){models=new Map();byRole.set(key,models)}
        let cell=models.get(r.model);
        if(!cell){cell={n:0,write:0};models.set(r.model,cell)}
        cell.n++;
        cell.write+=r.write;
      }
      cache?.set(rows,byRole);
      return byRole;
    }
    const left=mix(a),right=mix(b),groups=[];
    let nA=0,nB=0,writeA=0,weightedB=0;
    for(const [key,models] of left){
      const other=right.get(key);
      if(!other)continue;
      for(const [model,x] of models){
        const y=other.get(model);
        if(!y)continue;
        nA+=x.n;nB+=y.n;
        writeA+=x.write;
        weightedB+=y.write/y.n*x.n;
        groups.push({project:Math.floor(key/2),sub:!!(key%2),model,
          a:{...x,avg:x.write/x.n},b:{...y,avg:y.write/y.n}});
      }
    }
    for(const g of groups)g.impact=(g.b.avg-g.a.avg)*g.a.n/nA;
    groups.sort((x,y)=>Math.abs(y.impact)-Math.abs(x.impact));
    return {groups,nA,nB,avgA:nA?writeA/nA:null,avgB:nA?weightedB/nA:null};
  }

  // Transfer numeric cells by ownership, without structured-cloning thousands
  // of records containing the same version and model strings.
  // Only measured, deduplicated rows cross this boundary. Float64 preserves
  // timestamps and counters above 2^32. Negative counters are never valid,
  // so -1 can represent a missing optional field without obscuring a real zero.
  const width=15;
  function pack({rows,names,quality}){
    const ids=new Map(),text=[];
    function code(s){
      if(!ids.has(s)){ids.set(s,text.length);text.push(s)}
      return ids.get(s);
    }
    const cells=new Float64Array(rows.length*width);
    let i=0;
    for(const r of rows){
      cells[i++]=r.time;cells[i++]=r.project;cells[i++]=r.session;
      cells[i++]=Number(r.sub);cells[i++]=r.file;cells[i++]=r.no;
      cells[i++]=code(r.version);cells[i++]=code(r.model);
      cells[i++]=r.input??-1;cells[i++]=r.output??-1;cells[i++]=r.read??-1;
      cells[i++]=r.write;cells[i++]=r.short;cells[i++]=r.long;
      cells[i++]=r.afterMissing?1:0;
    }
    return {cells,text,names,quality};
  }
  function unpack({cells,text,names,quality}){
    const rows=new Array(cells.length/width);
    const optional=x=>x===-1?null:x;
    let i=0;
    for(let row=0;row<rows.length;row++){
      const r={time:cells[i++],project:Math.trunc(cells[i++]),session:Math.trunc(cells[i++]),
        sub:!!cells[i++],file:Math.trunc(cells[i++]),no:Math.trunc(cells[i++]),
        version:text[cells[i++]],model:text[cells[i++]],
        input:optional(cells[i++]),output:optional(cells[i++]),read:optional(cells[i++]),
        write:Math.trunc(cells[i++]),short:Math.trunc(cells[i++]),long:Math.trunc(cells[i++])};
      if(cells[i++])r.afterMissing=true;
      rows[row]=r;
    }
    return {rows,names,quality};
  }
  return {pack,unpack,day,week,reader,parse,annotate,stats,breakdown,bins,sessionStats,matchedMeans};
})();
if(typeof module!=='undefined')module.exports=CacheEngine;
