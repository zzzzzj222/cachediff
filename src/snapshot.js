'use strict';
// A baseline travels between runs as a deliberately small, closed JSON format.
// Never spread raw records or quality objects into an exported file.
const Snapshot=(()=>{
  const format='cachediff.baseline';
  const schema=1;
  const limit=16*1024;
  const scopes=['all','version','day','week','first','second'];
  const fields=['n','sessions','subN','flags','write','subWrite','topWrite','short','long','input','read','output'];
  const cli=v=>typeof v==='string'&&/^v?\d{1,4}\.\d{1,4}\.\d{1,5}$/.test(v)?v:null;
  const exact=(o,keys)=>o!==null && typeof o==='object' && !Array.isArray(o) &&
    Object.keys(o).length===keys.length && keys.every(k=>Object.hasOwn(o,k));
  const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
  function requireValid(ok){
    if(!ok)throw new Error('invalid');
  }
  function validate(b){
    requireValid(b?.format===format);
    if(b.schema!==schema)throw new Error('schema');
    requireValid(exact(b,['format','schema','sample','caution','scope','cli','projects','models','totals']));
    requireValid(typeof b.sample==='boolean' && typeof b.caution==='boolean' && scopes.includes(b.scope));
    requireValid(b.cli===null || cli(b.cli)!==null);
    const s=b.totals;
    requireValid(exact(s,fields) && integer(s.n,1,0xffffffff));
    const max=s.n*9_999_999_999;
    requireValid(integer(b.projects,1,s.n) && integer(b.models,0,s.n));
    requireValid(integer(s.sessions,1,s.n) && integer(s.flags,0,s.n) && integer(s.subN,0,s.n));
    requireValid(integer(s.write,s.flags*20000,max) && integer(s.subWrite,0,s.write));
    requireValid(integer(s.short,0,s.write) && integer(s.long,0,s.write-s.short));
    requireValid(integer(s.topWrite,Math.ceil(s.write/s.sessions),s.write));
    requireValid(s.subWrite<=s.subN*9_999_999_999 && s.write-s.subWrite<=(s.n-s.subN)*9_999_999_999);
    if(s.subN>0 && s.subN<s.n)requireValid(s.sessions>=2 && s.topWrite<=Math.max(s.subWrite,s.write-s.subWrite));
    for(const k of ['input','read','output'])requireValid(s[k]===null||integer(s[k],0,max));
    if(s.flags)requireValid(s.topWrite>=20000);
    if(s.input===null||s.read===null)requireValid(b.caution&&s.flags<s.n);
    if(s.input!==null&&s.read!==null&&s.output!==null)
      requireValid(s.write+s.input+s.read+s.output>=s.n);
    return b;
  }
  function coverage(rows,versions){
    const projects=new Set(),models=new Set();
    let version=rows[0]?.version;
    for(const r of rows){
      projects.add(r.project);
      if(r.model)models.add(r.model);
      if(versions)versions.set(r.version,(versions.get(r.version)??0)+1);
      if(r.version!==version)version=null;
    }
    return {cli:cli(version),projects:projects.size,models:models.size};
  }
  // The schema has no dates or IDs. A matching CLI or aggregate is a reason
  // to ask the user, never proof that a particular call was previously saved.
  function review(a,b,versions,mode,multipleVersions,days){
    const known=a.cli?.replace(/^v/,'');
    let same=0;
    const others=[];
    for(const [version,n] of versions){
      if(known&&cli(version)?.replace(/^v/,'')===known)same+=n;
      else others.push(version);
    }
    const identical=['n','write','read','input','output','subN','subWrite'].every(k=>a.totals[k]===b[k]);
    const required=!!b.n&&(versions.size>1||identical||
      (mode==='all'&&(days>1||same>=a.totals.n))||
      (same>0&&(multipleVersions||mode==='version')));
    const alternative=same&&others.length===1?cli(others[0]):null;
    return {required,identical,same,alternative};
  }
  function create(rows,stats,scope,quality){
    requireValid(!quality.mixed);
    const {cli,projects,models}=coverage(rows);
    const totals=Object.fromEntries(fields.map(k=>[k,stats[k]]));
    requireValid(rows.length===stats.n);
    return validate({format,schema,sample:!!quality.sample,
      caution:!!(quality.bad||quality.missingID||quality.conflict||quality.unresolved||quality.ambiguous||quality.suspects?.length||quality.missingWrite||quality.incompleteInput),
      scope,cli,projects,models,totals});
  }
  function parse(text){
    if(typeof text!=='string'||new TextEncoder().encode(text).length>limit)throw new Error('size');
    let b;
    try{b=JSON.parse(text.replace(/^\uFEFF/,''))}catch{throw new Error('invalid')}
    return validate(b);
  }
  function stats(b){
    const s=validate(b).totals;
    const inputs=s.input===null||s.read===null?null:s.input+s.read+s.write;
    return {...s,avg:s.write/s.n,topShare:s.write?s.topWrite/s.write:null,fraction:inputs?s.read/inputs:null};
  }
  return {create,parse,stats,coverage,review,limit,cli};
})();
if(typeof module!=='undefined')module.exports=Snapshot;
