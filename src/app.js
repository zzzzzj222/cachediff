'use strict';
const $=id=>document.getElementById(id);
const E=CacheEngine;
const paths={
  archive:'M3 4h18v4H3z M5 8v12h14V8 M10 12h4',
  language:'M3 5h12 M9 3v2 M6 8c1.1 3.1 3.3 5.7 6 7.2 M12 5c-.4 5-4 9-9 11 M13 21l4.5-11 4.5 11 M15 17h5',
  shield:'M12 3 4 6v5c0 5 3 8 8 10 5-2 8-5 8-10V6z M8.5 12l2.3 2.3L16 9',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 4.4 2.65q-1.4.8-1.4 2.25 M12 17h.01',
  info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 11v5 M12 7.6h.01',
  upload:'M12 16V3m-5 5 5-5 5 5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5',
  download:'M12 3v13m-5-5 5 5 5-5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5',
  swap:'M3 8h17l-4-4m5 12H4l4 4', folder:'M2 7V5a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zM2 9h20',
  layers:'M2 7 12 2l10 5-10 5z M2 12l10 5 10-5M2 17l10 5 10-5',
  filter:'M3 7h4m4 0h10M3 17h10m4 0h4 M7 5h4v4H7z M13 15h4v4h-4z',
  close:'m6 6 12 12M6 18 18 6',right:'m9 6 6 6-6 6',left:'m15 6-6 6 6 6',down:'M12 4v16m6-6-6 6-6-6',up:'M12 20V4m-6 6 6-6 6 6',
  sub:'M4 4h6v6H4zM14 14h6v6h-6zM7 10v5a2 2 0 0 0 2 2h5', core:'M3 4h18v16H3z M7 9l3 3-3 3 M13 15h4',
  data:'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0M4 6v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
  repeat:'M3 11V9a3 3 0 0 1 3-3h14l-3-3m3 3-3 3m4 4v2a3 3 0 0 1-3 3H4l3 3m-3-3 3-3',
  clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
  spike:'M2 13h5l4-9 4 16 3-7h4', file:'M5 3h9l5 5v13H5z M14 3v6h5M9 13h6M9 17h6'
};
const icon=k=>`<svg class="ic" aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[k]}"/></svg>`;
document.querySelectorAll('[data-i]').forEach(el=>el.outerHTML=icon(el.dataset.i));
const fmt=x=>x==null?'—':Math.round(x).toLocaleString('en-US');
const signed=x=>x==null?'—':(Math.abs(x)<0.5?'':x>0?'+':'−')+fmt(Math.abs(x));
const pct=x=>x==null?'—':(100*x).toFixed(1)+'%';
const compact=x=>x>=1e12?(x/1e12).toFixed(2)+'T':x>=1e9?(x/1e9).toFixed(2)+'B':
  x>=1e6?(x/1e6).toFixed(2)+'M':x>=1000?(x/1000).toFixed(x>=10000?0:1)+'k':fmt(x);
const axisValue=x=>x>=1e9?+(x/1e9).toFixed(2)+'B':x>=1e6?+(x/1e6).toFixed(2)+'M':
  x>=1000?+(x/1000).toFixed(2)+'k':+x.toFixed(1);
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const displayModel=m=>!m?L('未知模型','Unknown model'):m.replace(/^claude-(\w+)-(\d+)-(\d+)$/i,(_,n,x,y)=>n[0].toUpperCase()+n.slice(1)+' '+x+'.'+y);
const time=r=>r.day.slice(5).replace('-','/')+' '+new Date(r.time).toTimeString().slice(0,8);
const gap=r=>{
  const s=r.gap;
  if(s==null)return '—';
  if(s<60)return s+L(' 秒','s');
  if(s<3600)return Math.floor(s/60)+L(' 分 ','m ')+s%60+L(' 秒','s');
  return (s/3600).toFixed(1)+L(' 小时','h');
};
const typeName=r=>r.sub?L('子代理','Subagent'):r.unmarked?L('未标明','Unknown'):L('主会话','Main');
const hasUnmarked=()=>!!(stats.A.unmarked||stats.B.unmarked);
const callCount=n=>fmt(n)+L(' 次',n===1?' call':' calls');
const fileCount=n=>fmt(n)+L(' 个文件',n===1?' file':' files');
const groupName=k=>L(k+' 组','Group '+k);
const changeName=x=>x>0?L('增加','up'):x<0?L('减少','down'):L('持平','unchanged');
function callKinds(){
  return {
    pair:[L('连续大额写入','Back-to-back writes'),'repeat',L(
      '相邻两次大额写入相隔不超过 60 秒。核对这两行之间的模型设置、工具清单和上下文压缩记录，先确认前缀是否相同。',
      'Two large writes occurred within 60 seconds. Check the model, available tools and context compaction between these calls. Verify that the prompt prefix actually matched.')],
    idle:[L('间隔后大额写入','After a pause'),'clock',L(
      '距同一会话的上次记录至少 5 分钟。检查是否在等待长任务，并核对前一条的缓存期限。日志间隔无法证明缓存过期。',
      'At least five minutes passed since the last call in this session. Check for long-running work and inspect the previous cache duration. A pause alone cannot prove expiry.')],
    gap:[L('前序用量不明','Prior count unavailable'),'file',L(
      '上一条调用的写入量缺失或存在未解决的冲突，无法判断两次大额写入是否连续。请核对原始日志。',
      'The preceding write count is missing or in conflict. Check the source logs before treating these writes as consecutive.')],
    unknown:[L('模型信息不全','Missing model'),'info',L(
      '本条为大额写入。当前或上一条记录缺少模型名，无法判断相邻调用是否使用了同一模型。',
      'This is a large write. A missing model name makes it impossible to confirm that both calls used the same model.')],
    first:[L('首条大额写入','First call'),'file',L(
      '导入范围内没有更早的同会话记录。首次载入上下文可能需要大量写入，补齐之前的日志再判断。',
      'No earlier call was imported for this session. Loading context can require a large first write. Check earlier logs if available.')],
    switch:[L('切换模型后写入','Model changed'),'swap',L(
      '上一条调用使用了不同的模型。可在同一模型下复测，避免把切换模型的影响算到版本上。',
      'The preceding call used a different model. Repeat the task with the same model before attributing a change to the client version.')],
    burst:[L('单次大额写入','Large write'),'spike',L(
      '查看前后是否发生上下文压缩、工具清单变更或大量新内容注入。一次大额写入也可能是必要的。',
      'Check for context compaction, changes to tools or a large amount of new content. A single large write can be necessary.')],
    normal:[L('常规调用','Regular call'),'spike',L(
      '本条未达到大额写入阈值。可与同一会话中相邻调用的写入和读取量比较。',
      'This call is below the large-write threshold. Compare reads and writes with nearby calls in the same session.')]
  };
}
let kinds=callKinds();
let db,files=[],isDemo=true,sets={},stats={},diff,groupLabels=[],worker,controller,job=0;
let scoped,labels,selectedMode,comparison,cachedMatch,savedBaseline=null;
const choices=new Map();
const on=(name,fn,event='click')=>$(name).addEventListener(event,fn);
function setOptions(el,entries,selected){
  const fragment=document.createDocumentFragment();
  for(const [value,label,disabled] of entries){
    const option=new Option(label,value);
    option.disabled=!!disabled;
    fragment.append(option);
  }
  el.replaceChildren(fragment);
  if(selected!=null)el.value=selected;
}
const projectName=i=>'P'+i+' · '+(db.names[i-1].split(/[\\/]/).filter(Boolean).at(-1)||L('未知目录','Unknown directory'));
const modeName=key=>({
  all:L('全部调用','All calls'),version:L('按版本','Version'),day:L('按日期','Day'),
  week:L('按周','Week'),half:L('按顺序','Halves'),
  first:L('前半段','First half'),second:L('后半段','Second half')
})[key];
const groupLabel=(mode,label)=>mode==='half'?modeName(label):label||L('未知版本','Unknown version');
function labelSources(reset=false){
  const project=reset?'':$('project').value,model=reset?'':$('model').value;
  setOptions($('project'),[['',L('全部项目','All projects')],...db.projects.map(i=>[i,projectName(i)])],project);
  setOptions($('model'),[['',L('全部模型','All models')],...db.models.map((m,i)=>[i+1,displayModel(m)])],model);
  $('dataInfo').innerHTML=icon('data')+(isDemo?L('示例数据','Demo'):fileCount(db.quality.files)+(db.quality.sample?L(' · 示例',' · Demo'):''))+icon('right');
  $('reset').hidden=isDemo;
  $('sampleMark').hidden=!db.quality.sample;
}
function start(data,sources,demo,baseline=null){
  db=data;files=sources;isDemo=demo;
  copies.init();
  labelSources(true);
  $('match').setAttribute('aria-expanded','false');
  choices.clear();selectedMode=null;
  savedBaseline=baseline;
  if(savedBaseline){
    groupLabels=[];
    for(const id of ['a','b','mode']){
      $(id).replaceChildren();
      $(id).removeAttribute('title');
    }
  }
  baselines.resetRange();
  ledger.reset();
  resetGroups();
}
function filtered(rows){
  const project=+$('project').value, model=+$('model').value;
  return project||model?rows.filter(r=>(!project||r.project===project)&&(!model||r.model===db.models[model-1])):rows;
}
function resetGroups(){
  baselines.recheck();
  scoped=filtered(db.rows);
  if(scoped===db.rows)labels=db.labels;
  else{
    const version=new Set(),day=new Set(),week=new Set();
    for(const r of scoped){version.add(r.version);day.add(r.day);week.add(r.week)}
    labels={version:[...version],day:[...day],week:[...week],half:['first','second']};
  }
  comparison=null;
  configureGroups();
}
const modes=['version','day','week','half'];
function configureGroups(){
  baselines.controls();
  if(savedBaseline){
    baselines.rangeOptions();
    compare();
    return;
  }
  const enabled=modes.filter(k=>labels[k].length>1||choices.has(k));
  selectedMode??=enabled[0];
  setOptions($('mode'),enabled.map(k=>[k,modeName(k)]),selectedMode);
  choose();
}
function groupOptions(mode){
  return groupLabels.map((name,i)=>[i,groupLabel(mode,name),i>=labels[mode].length]);
}
function choose(){
  const mode=$('mode').value;
  // Keep the user's pair even when filtering removes a group. A missing
  // label stays selected but cannot be picked as a new comparison target.
  const saved=choices.get(mode);
  groupLabels=labels[mode].slice();
  if(saved)for(const name of [saved.a,saved.b])if(!groupLabels.includes(name))groupLabels.push(name);
  const opts=groupOptions(mode);
  const a=saved?groupLabels.indexOf(saved.a):opts.length-2;
  const b=saved?groupLabels.indexOf(saved.b):opts.length-1;
  setOptions($('a'),opts,a);
  setOptions($('b'),opts,b);
  compare();
}
function rowsFor(mode,label,rows=scoped){
  if(mode==='all')return rows;
  if(mode==='half'){
    const n=E.splitAt(rows);
    return label==='first'?rows.slice(0,n):rows.slice(n);
  }
  return rows.filter(r=>r[mode]===label);
}
function currentRows(rows){
  const {mode,label,only}=baselines.range;
  if(mode==='half'&&!E.splitAt(rows))return [];
  const selected=rowsFor(mode,label,rows);
  return only?selected.filter(r=>r.version===only):selected;
}
function rangeGroup(rows,{mode,label,only}){
  const versions=new Map();
  return {mode,label,only,rows,versions,stats:E.stats(rows),
    coverage:Snapshot.coverage(rows,versions),points:E.bins(rows,48)};
}
function baselineGroup(){
  const {mode,label,only}=baselines.range;
  // Keep one unfiltered B, never its approval or a previous baseline's risk.
  const cached=scoped===db.rows&&db.fullRange;
  if(cached&&cached.mode===mode&&cached.label===label&&cached.only===only)return cached;
  const group=rangeGroup(currentRows(scoped),baselines.range);
  if(scoped===db.rows)db.fullRange=group;
  return group;
}
// Stage just the groups that will open by default. Holding the new state
// locally keeps cancellation safe until the last calculation has finished.
async function prepareImport(source,signal){
  const data=await E.prepare(source,signal);
  if(data.rows.length<32768||data.quality.mixed)return data;
  const baseline=baselines.pending??savedBaseline;
  if(baseline&&baseline.sample===!!data.quality.sample){
    data.fullRange=rangeGroup(data.rows,{mode:'all',label:''});
    await E.yieldToUI(signal);
  }else{
    const mode=modes.find(k=>data.labels[k].length>1);
    const names=data.labels[mode],groups=new Map();
    data.mixes=new WeakMap();
    for(let i=names.length-2;i<names.length;i++){
      const rows=rowsFor(mode,names[i],data.rows);
      groups.set(i,{rows,stats:E.stats(rows)});
      await E.yieldToUI(signal);
      if(rows.length){
        E.mix(rows,data.names,data.mixes);
        await E.yieldToUI(signal);
      }
    }
    data.fullPair={mode,groups};
  }
  return data;
}
function compare(){
  if(savedBaseline){
    const group=baselineGroup();
    const {mode,versions,coverage,points}=group;
    sets.A=[];sets.B=group.rows;
    stats.A=Snapshot.stats(savedBaseline);
    stats.B=group.stats;
    const risk=Snapshot.review(savedBaseline,stats.B,versions,mode,db.labels.version.length>1,labels.day.length);
    comparison={mode,count:points.length,coverage,risk,versions,points:[[],points]};
    $('currentRange').setAttribute('aria-invalid',String(!stats.B.n));
  }else{
    const mode=$('mode').value;
    // A filter changes the option indexes. Reuse groups only inside the
    // active scope, or when returning to the last unfiltered pair. Holding
    // one full pair also preserves its WeakMap-backed ordering and call mix.
    const prior=comparison??(scoped===db.rows?db.fullPair:null);
    const last=prior?.mode===mode?prior.groups:new Map();
    const groups=new Map();
    for(const k of ['a','b']){
      const i=+$(k).value;
      let group=last.get(i);
      if(!group){
        const set=rowsFor(mode,groupLabels[i]);
        group={rows:set,stats:E.stats(set)};
      }
      groups.set(i,group);
      sets[k.toUpperCase()]=group.rows;
      stats[k.toUpperCase()]=group.stats;
    }
    const unsplit=mode==='half'&&scoped.length>1&&scoped[0].time===scoped.at(-1).time;
    const count=unsplit?1:Math.min(48,Math.max(stats.A.n,stats.B.n));
    for(const group of groups.values())group.points??=E.bins(group.rows,count);
    const a=$('a').value,b=$('b').value;
    comparison={mode,groups,a,b,count,unsplit,points:[groups.get(+a).points,groups.get(+b).points]};
    for(const id of ['a','b','swap'])$(id).disabled=comparison.unsplit;
    if(scoped===db.rows)db.fullPair={mode,groups};
    if(!choices.has(mode))rememberGroups();
  }
  cachedMatch=null;
  comparison.review=!!savedBaseline&&comparison.risk.required&&!baselines.confirmed;
  const mid=Math.floor(scoped.length/2);
  comparison.tied=comparison.mode==='half'&&mid>0&&scoped[mid-1].time===scoped[mid].time;
  diff=comparison.review||copies.unresolved()?null:E.breakdown(stats.A,stats.B);
  renderComparison();
  ledger.compare();
}
function renderScope(){
  const {mode,risk}=comparison;
  const review=comparison.review&&!copies.unresolved();
  const missing=[];
  if(!savedBaseline){
    for(const k of ['a','b']){
      const unavailable=mode!=='half'&&!stats[k.toUpperCase()].n;
      $(k).setAttribute('aria-invalid',String(unavailable));
      if(unavailable)missing.push(k.toUpperCase()+' · '+groupLabel(mode,groupLabels[+$(k).value]));
    }
  }else if(!stats.B.n)missing.push('B · '+baselines.rangeName());
  const empty=!scoped.length;
  $('scopeReview').hidden=!review&&!empty&&!missing.length;
  $('resetFilters').hidden=review||(!empty&&!missing.length);
  $('useAll').hidden=!review;
  $('recentDay').hidden=!review||mode!=='all'||labels.day.length<2;
  $('onlyVersion').hidden=!review||!risk?.alternative;
  let message='';
  if(empty){
    message=L('该项目和模型没有共同记录。请调整或清除筛选。','No calls match both filters. Change the project or model, or clear the filters.');
  }else if(missing.length){
    const names=missing.join(' · ');
    message=L(`当前筛选下，${names} 没有记录。已暂停对比，请重新选择组别或清除筛选。`,
      `No calls for ${names} with these filters. Comparison paused. Select another group or clear the filters.`);
  }else if(review){
    const n=callCount(stats.B.n),date=labels.day.at(-1);
    const scopes=[];
    if(mode==='all'&&labels.day.length>1)scopes.push(L(`跨 ${fmt(labels.day.length)} 天`,`${fmt(labels.day.length)} days`));
    if(comparison.versions.size>1)scopes.push(L('含多个版本','multiple versions'));
    const scope=scopes.length?L('，'+scopes.join('，'),' across '+scopes.join(' and ')):'';
    const same=risk.same?L(`其中 ${callCount(risk.same)}与基线版本相同。`,
      `${fmt(risk.same)} ${risk.same===1?'uses':'use'} the same CLI as A. `):'';
    const equal=risk.identical?L('用量汇总与基线一致。','The usage totals match A. '):'';
    message=L(`B 共 ${n}${scope}。${same}${equal}可能含有旧调用，请核对复测范围。`,
      `B contains ${n}${scope}. ${same}${equal}Choose the retest range to avoid counting old calls.`);
    $('recentDay').textContent=L('仅选 ','Only ')+date;
    $('onlyVersion').textContent=risk.alternative?L('仅选 ','Only ')+risk.alternative:'';
    $('useAll').textContent=mode==='all'?L(`使用全部 ${n}`,`Use all ${n}`):L(`确认使用这 ${n}`,`Confirm ${n}`);
  }
  if(!review)for(const id of ['recentDay','onlyVersion','useAll'])$(id).textContent='';
  $('scopeText').textContent=message;
  for(const id of ['a','b','currentRange']){
    if(message&&($(id).getAttribute('aria-invalid')==='true'||(id==='currentRange'&&review)))
      $(id).setAttribute('aria-describedby','scopeText');
    else $(id).removeAttribute('aria-describedby');
  }
}
on('resetFilters',()=>{
  $('project').value=$('model').value='';
  resetGroups();
  $(savedBaseline?'savedA':'project').focus({preventScroll:true});
});
function renderComparison(){
  const {mode}=comparison;
  if(!savedBaseline){
    for(const k of ['a','b']){
      const label=comparison.unsplit?(stats[k.toUpperCase()].n?modeName('all'):'—'):groupLabel(mode,groupLabels[+$(k).value]);
      if(comparison.unsplit)$(k).selectedOptions[0].textContent=label;
      $(k).title=mode==='week'?L('本地周，开始于 ','Local week starting ')+label:label;
    }
  }
  const {A:a,B:b}=stats;
  copies.render();
  renderScope();
  const cautions=[];
  if(comparison.unsplit)cautions.push(L('所有调用都在同一毫秒，无法判断先后。下方仅列出用量，请选择其他分组或导入不同时间的记录。',
    'All calls have the same timestamp. They cannot be ordered into halves. Choose another grouping or import calls from a different time.'));
  if(scoped.length===1&&!savedBaseline&&mode==='half')cautions.push(L('只有一条调用，无法计算两组变化。可查看下方记录，或重新导入更多日志。','Only one call is available. Inspect it below, import more logs or load a saved baseline.'));
  if(diff){
    if(Math.min(a.n,b.n)<10)cautions.push(L('至少一组不足 10 次调用，结果仅供排查。','At least one group has fewer than 10 calls. Treat changes as preliminary.'));
    if(mode==='half')cautions.push(comparison.tied?
      L('分界处有多次调用发生在同一毫秒，已放入同一组。两组调用数可能不同。',
        'Calls at the boundary share a timestamp and stay together. Group sizes may differ.'):
      L('按调用时间排序后平分记录，奇数时后半段多一条。','Calls are split in time order. The second half gets the extra call for an odd count.'));
    if(mode==='week')cautions.push(L('日期为本地周一，统计至周日。导入的日志可能只覆盖部分日期。','Weeks start on the Monday shown and end on Sunday, in local time. Logs may cover a partial week.'));
    if(!savedBaseline&&mode==='version'&&labels.version.length>2&&!isDemo)cautions.push(L('当前仅比较所选的两个版本。','Only the two selected versions are compared.'));
    if(savedBaseline?.caution)cautions.push(L('基线来源包含不完整或冲突记录。','The baseline source contained incomplete or conflicting records.'));
    if(savedBaseline){
      const c=comparison.coverage;
      if(baselines.confirmed)cautions.push(L('已确认 B 的范围。快照不含明细，无法排除重复调用。',
        'B range confirmed. The saved summary cannot rule out overlap.'));
      if(c.projects!==savedBaseline.projects||c.models!==savedBaseline.models)
        cautions.push(L(`项目组 / 已知模型数量不同（A 为 ${fmt(savedBaseline.projects)} / ${fmt(savedBaseline.models)}，B 为 ${fmt(c.projects)} / ${fmt(c.models)}）。请核对任务是否可比。`,
          `Project / known model counts differ (A ${fmt(savedBaseline.projects)} / ${fmt(savedBaseline.models)}, B ${fmt(c.projects)} / ${fmt(c.models)}). Check that the tasks are comparable.`));
    }
  }
  const q=db.quality;
  $('role').querySelector('[value=core]').textContent=hasUnmarked()?L('主会话和未标明','Main + unknown'):L('主会话','Main');
  if(hasUnmarked())cautions.push(savedBaseline?
    L('B 中角色未标明的调用和主会话合计。','Calls with unknown roles in B are included in the main total.'):
    L('未标明角色的调用和主会话合计，同类对比时只与未标明的调用匹配。','Unknown roles count toward the main total. Match mix pairs them only with other unknown roles.'));
  if(!isDemo&&q.sample)cautions.push(L('包含合成示例，不能作为真实工单。','Contains synthetic data. Do not submit as a real incident.'));
  if(q.missingWrite)cautions.push(L(`整批导入有 ${fmt(q.missingWrite)} 次调用缺少写入计数，已排除。`,`Calls excluded across the import for missing write counts: ${fmt(q.missingWrite)}.`));
  if(q.incompleteInput)cautions.push(L(`有 ${fmt(q.incompleteInput)} 次调用缺少读取或新输入量，无法判断是否达到大额阈值。`,`Calls with missing input or read counts cannot be flagged (${fmt(q.incompleteInput)} across the import).`));
  if(q.unresolved||q.ambiguous){
    const skipped=[];
    if(q.unresolved)skipped.push(fmt(q.unresolved)+L(' 次冲突调用',q.unresolved===1?' unresolved call':' unresolved calls'));
    if(q.ambiguous)skipped.push(fmt(q.ambiguous)+L(' 条归属不明的副本',q.ambiguous===1?' ambiguous copy':' ambiguous copies'));
    cautions.push(L(`整批已排除 ${skipped.join('和')}。结果仅覆盖剩余调用。点击文件数量查看详情。`,
      `The import excluded ${skipped.join(' and ')}. Results cover the remaining calls. Select the file count for details.`));
  }else if(q.bad||q.missingID||q.conflict)cautions.push(L('部分记录不完整或存在冲突，请查看数据详情。','Some records are incomplete or inconsistent. Check the import details.'));
  $('notice').textContent=cautions.join(' ');$('notice').hidden=!cautions.length;
  $('export').disabled=!canReport();
  $('match').disabled=!diff;
  renderMatch();
  renderInsight();
  const rate=diff?rateOf(a.avg,b.avg):null;
  const titleA=savedBaseline?L('A 基线均值','A Saved mean'):L('A 基准组','A Baseline');
  const titleB=L('B 对比组','B Current');
  $('avgs').innerHTML=`<div class="avgValue"><span>${fmt(b.avg)}</span> <small>tokens</small>
  ${rate===null?'':`<span class="change ${rate>0?'rise':''}"><span class="sr">${changeName(rate)}</span>${rate?icon(rate>0?'up':'down'):''}${pct(Math.abs(rate))}</span>`}</div>
  <div class="legend"><span><i></i>${titleA} <strong>${fmt(a.avg)}</strong></span><span><i></i>${titleB} <strong>${fmt(b.avg)}</strong></span></div>`;
  const usage=(s,field)=>s.n?compact(s[field]):'—';
  const metrics=[[L('调用次数','Calls'),fmt(a.n),fmt(b.n)],[L('总写入','Total writes'),usage(a,'write'),usage(b,'write')],
    [L('子代理写入','Subagent writes'),usage(a,'subWrite'),usage(b,'subWrite')],[L('缓存读取占比','Cache read share'),pct(a.fraction),pct(b.fraction)]];
  const bars=diff?[[L('调用次数变化','Call count'),diff.amount],[L('单次写入变化','Writes per call'),diff.intensity]]:[];
  const scale=Math.max(1,...bars.map(x=>Math.abs(x[1])));
  $('decomp').innerHTML=`<div class="total">${signed(diff?.total)} <small>tokens</small></div>
  <div class="impact">${bars.map(([name,v])=>`<div><span>${name}</span><i><em style="width:${Math.abs(v)/scale*100}%"></em></i><strong>${signed(v)}</strong></div>`).join('')||`<p>${copies.unresolved()?L('请先核对疑似副本。','Review suspected copies first.'):comparison.review?L('请先确认 B 的复测范围。','Confirm the range for B first.'):L('需要两组记录才能计算变化。','Two groups are needed to calculate a change.')}</p>`}</div>
  <table class="metrics"><thead><tr><th>${L('指标','Metric')}</th><th>${L('A 基准组','A Baseline')}</th><th>${titleB}</th></tr></thead><tbody>${metrics.map(([k,x,y])=>`<tr><td>${k}</td><td>${x}</td><td>${y}</td></tr>`).join('')}</tbody></table>`;
  graph();
}
function renderInsight(){
  $('insight').hidden=!diff?.total;
  $('insight').replaceChildren();
  if(!diff?.total)return;
  const sub=Math.abs(diff.sub)>Math.abs(diff.main);
  const delta=sub?diff.sub:diff.main;
  const target=savedBaseline||delta>0?'B':'A';
  const name=sub?L('子代理','Subagent'):hasUnmarked()?L('主会话和未标明角色的调用','Main and unknown role'):L('主会话','Main session');
  const amount=Math.abs(diff.intensity)>Math.abs(diff.amount)?L('单次写入量','Writes per call'):L('调用次数','Call count');
  const lead=Math.abs(diff.intensity)===Math.abs(diff.amount)?L('两项影响相同。','Both effects are equal in size. '):
    L(`<strong>${amount}</strong>对总量的影响更大。`,`<strong>${amount}</strong> had the larger effect. `);
  const v=fmt(Math.abs(delta));
  const body=L(`按角色看，${name}写入${changeName(delta)}了 <strong>${v}</strong> tokens。`,
    `${name} writes ${delta>0?'rose':'fell'} by <strong>${v}</strong> tokens.`);
  const open=L(`查看 ${target} 组${sub?'子代理':hasUnmarked()?'主会话及未标明':'主会话'}`,
    `View ${target} · ${sub?'subagents':hasUnmarked()?'main + unknown':'main calls'}`);
  const canOpen=!savedBaseline||(sub?stats.B.subN:stats.B.n-stats.B.subN)>0;
  $('insight').innerHTML=icon('spike')+'<span>'+lead+body+'</span>'+(canOpen?`<button class="plain" id="focusRole">${open}${icon('right')}</button>`:'');
  if(canOpen)$('focusRole').onclick=()=>ledger.showRole(target,sub);
}
function rememberGroups(){
  choices.set($('mode').value,{a:groupLabels[+$('a').value],b:groupLabels[+$('b').value]});
}
for(const k of ['project','model'])on(k,resetGroups,'change');
for(const k of ['a','b'])on(k,()=>{
  if($('a').value===$('b').value)$(k==='a'?'b':'a').value=comparison[k];
  rememberGroups();compare();
},'change');
on('mode',()=>{selectedMode=$('mode').value;choose()},'change');
on('swap',()=>{
  const a=$('a').value;$('a').value=$('b').value;$('b').value=a;
  rememberGroups();compare();
});
on('language',()=>{
  language.toggle();kinds=callKinds();
  $('toast').hidden=true;
  labelSources();
  baselines.controls();
  if(savedBaseline)baselines.rangeOptions();
  else{
    for(const o of $('mode').options)o.textContent=modeName(o.value);
    for(const k of ['a','b'])setOptions($(k),groupOptions(comparison.mode),$(k).value);
  }
  renderComparison();
  ledger.relabel();
});

function matched(){
  return cachedMatch??=E.matchedMeans(sets.A,sets.B,db.names,db.mixes??=new WeakMap());
}
function rateOf(a,b){
  if(!a||b==null)return null;
  const change=b/a-1;
  return Math.abs(change)<1e-12?0:change;
}
const rateLabel=rate=>rate==null?L('基准均值为零','Zero baseline'):
  changeName(rate)+(rate?' '+pct(Math.abs(rate)):'');
function renderMatchSummary(m){
  const raw=rateOf(stats.A.avg,stats.B.avg),adjusted=rateOf(m.avgA,m.avgB);
  const opposite=raw*adjusted<0;
  const coverage=(n,total)=>n===total?'100%':!n?'0%':n/total<.0005?'&lt;0.1%':
    n/total>=.9995?'&gt;99.9%':pct(n/total);
  const thin=m.groups.some(g=>Math.min(g.a.n,g.b.n)<10);
  const tooFew=m.nA>0&&Math.min(m.nA,m.nB)<10;
  const label=!m.nA?L('无匹配调用','No shared calls'):tooFew&&adjusted!==null?
    L('匹配样本较少','Few matched calls'):rateLabel(adjusted);
  const detail=[];
  if(m.nA&&(thin||m.nA<stats.A.n||m.nB<stats.B.n)){
    const counts=`A ${fmt(m.nA)} / ${fmt(stats.A.n)} · B ${fmt(m.nB)} / ${fmt(stats.B.n)}`;
    detail.push(L('匹配调用 ','Matched calls ')+counts+(thin?
      L('。部分组合不足 10 次，请展开核对。',' · Some groups have fewer than 10 calls. Expand to check.'):''));
  }
  if(opposite)detail.push(L(`原始均值${rateLabel(raw)}，按 A 组构成复算后方向相反。请核对项目、模型和角色占比。`,
    `Raw mean ${rateLabel(raw)}. The direction reverses with A’s mix. Check project, model and role shares.`));
  $('match').innerHTML=`<span class="mixLink">${L('同类对比','Match mix')}${icon('right')}</span>
    <span class="mixResult">${m.nA&&!tooFew?L('按 A 组构成 ','With A’s mix '):''}<strong>${label}</strong></span>
    <span class="mixCoverage">${L('覆盖率','Coverage')} · A ${coverage(m.nA,stats.A.n)} · B ${coverage(m.nB,stats.B.n)}</span>
    ${detail.length?`<span class="mixNote">${detail.join(' ')}</span>`:''}`;
}
function renderMatch(){
  const panel=$('matched'),button=$('match');
  button.hidden=!diff||!!savedBaseline;
  if(button.hidden){
    button.setAttribute('aria-expanded','false');
    button.replaceChildren();
  }else renderMatchSummary(matched());
  panel.hidden=button.getAttribute('aria-expanded')!=='true';
  if(panel.hidden){panel.replaceChildren();return}
  const m=matched();
  if(!m.nA){
    panel.innerHTML=L('<h3>两组没有可匹配的调用</h3><p>需要同时出现在 A、B 两组的相同项目、模型和角色。缺少项目目录或模型名的调用无法参与。试试其他版本或日期。</p>',
      '<h3>No shared combinations</h3><p>Each combination needs the same known project, model and role in both groups. Try another pair of versions or dates.</p>');
    return;
  }
  const limit=5;
  const coverage=(n,total)=>fmt(n)+' / '+callCount(total)+' ('+pct(n/total)+')';
  const trend=rateLabel(rateOf(m.avgA,m.avgB));
  const thin=m.groups.some(g=>Math.min(g.a.n,g.b.n)<10);
  const row=g=>`<tr>
    <td><strong title="${esc(projectName(g.project))}">${esc(projectName(g.project))}</strong>
      <small><span title="${esc(g.model)}">${esc(displayModel(g.model))}</span> · ${typeName(g)}</small></td>
    <td>${fmt(g.a.avg)}<small>${callCount(g.a.n)}</small></td>
    <td>${fmt(g.b.avg)}<small>${callCount(g.b.n)}</small></td>
    <td>${signed(g.impact)}</td></tr>`;
  const shown=m.groups.length>limit?L(`显示 ${fmt(m.groups.length)} 种组合中影响最大的 ${limit} 种。`,`Showing the top ${limit} of ${fmt(m.groups.length)} combinations. `):'';
  panel.innerHTML=`<h3>${L('按 A 组的调用构成复算',"Using the mix of calls in A")}</h3>
    <p>${L('只比较项目、模型和角色相同的调用。匹配数量','Matched by project, model and role. Coverage')} · A ${coverage(m.nA,stats.A.n)} · B ${coverage(m.nB,stats.B.n)}</p>
    <p class="adjusted">${L('每次平均写入','Writes per call')} <strong>A ${fmt(m.avgA)}</strong> <strong>B ${fmt(m.avgB)}</strong> tokens${trend?' · '+trend:''}</p>
    <table class="matchTable"><thead><tr><th>${L('项目与角色','Project / role')}</th><th>${L('A 单次','A mean')}</th><th>${L('B 单次','B mean')}</th><th>${L('均值影响','Impact')}</th></tr></thead>
      <tbody>${m.groups.slice(0,limit).map(row).join('')}</tbody></table>
    <p>${shown}${L('均值影响 = 该组合单次写入差 × 它在 A 组匹配调用中的占比。任务内容仍可能不同。','Impact is the change in mean writes multiplied by the share of matched A calls in that combination. Tasks can still differ.')}${thin?L('部分组合不足 10 次，仅供参考。',' Some combinations have fewer than 10 calls on one side.'):''}</p>`;
}
on('match',()=>{
  $('match').setAttribute('aria-expanded',$('matched').hidden?'true':'false');
  renderMatch();
  if(!$('matched').hidden)$('matched').scrollIntoView({block:'nearest'});
});
function hideTip(){
  if(!$('tip')||$('tip').hidden)return;
  $('tip').hidden=true;
  $('cursor').replaceChildren();
}
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&!$('panel').open)hideTip();
});
function graph(){
  const el=$('graph'), width=el.clientWidth, height=el.clientHeight;
  if(!width||!height)return;
  const {count,points:[A,B]}=comparison;
  const focused=el.querySelector('.hit')===document.activeElement;
  if(!A.length&&!B.length){el.innerHTML='<p>'+L('没有可绘制的记录','No calls to plot')+'</p>';$('caption').textContent='';return}
  const high=Math.max(1,savedBaseline?stats.A.avg:0,...[...A,...B].map(s=>s.value));
  const power=10**Math.floor(Math.log10(high/4)), step=[1,1.25,1.5,2,2.5,3,4,5,6,7.5,8,10].find(v=>v*power>=high/4)*power;
  const mx=Math.max(4,4*step);
  const ticks=Array.from({length:5},(_,i)=>axisValue(mx*i/4));
  const left=Math.max(44,...ticks.map(t=>String(t).length*7+12)), right=width-16, top=16, bottom=height-25;
  // Each side has its own resolution. Align progress, never array offsets.
  const fraction=(i,v)=>v.length>1?i/(v.length-1):.5;
  const nearest=(f,v)=>Math.round(f*Math.max(0,v.length-1));
  const x=(i,v)=>left+fraction(i,v)*(right-left);
  const y=v=>bottom-v*(bottom-top)/mx;
  const lines=Array.from({length:5},(_,i)=>{
    const v=mx*i/4;
    return `<path class="grid" d="M${left} ${y(v)}H${right}"/><text x="${left-10}" y="${y(v)+4}" text-anchor="end">${ticks[i]}</text>`;
  });
  for(let i=0;i<=4;i++){
    if(count===1)break;
    lines.push(`<text x="${left+(right-left)*i/4}" y="${bottom+20}" text-anchor="middle">${i*25}%</text>`);
  }
  const draw=(points,main)=>{
    if (!points.length)return '';
    const coords=points.map((p,i)=>[x(i,points),y(p.value)]);
    let d=`M${coords[0].join(' ')}`;
    for(let i=1;i<coords.length;i++){
      const [a,b]=coords[i-1],[c,e]=coords[i], tension=(c-a)*.32;
      d+=`C${a+tension},${b} ${c-tension},${e} ${c},${e}`;
    }
    const peak=points.reduce((best,p,i)=>p.value>points[best].value?i:best,0);
    const color=main?'var(--accent)':'var(--baseline)';
    return (main&&points.length>1?`<path class="area" d="${d}V${bottom}H${left}Z" fill="url(#ink)"/>`:'')+
      (points.length>1?`<path class="curve" d="${d}" fill="none" stroke="${color}" stroke-linejoin="round" stroke-linecap="round" stroke-width="${main?2.6:2}" ${main?'':'stroke-dasharray="5 5"'}/>`:'')+
      (main||points.length===1||B.length===1||!B.length?`<circle cx="${x(peak,points)}" cy="${y(points[peak].value)}" r="4.6" fill="${color}" stroke="var(--paper)" stroke-width="2"/>`:'');
  };
  const reference=savedBaseline?
    `<path class="savedLine" d="M${left} ${y(stats.A.avg)}H${right}" stroke="var(--saved-mean)" stroke-width="2" stroke-dasharray="5 5"/>`:'';
  const keys=savedBaseline?
    L('左右键切换 B 组分段，回车查看峰值调用','Left or right selects a B segment. Enter opens the peak call.'):
    L('左右键选择分段，上下键选择 A 或 B，回车查看峰值调用','Left or right selects a segment. Up or down switches groups. Enter opens the peak call.');
  el.innerHTML=`<svg width="${width}" height="${height}" aria-hidden="true"><defs><linearGradient id="ink" x1="0" x2="0" y1="0" y2="1"><stop stop-color="var(--area)" stop-opacity=".32"/><stop offset="1" stop-color="var(--area)" stop-opacity=".02"/></linearGradient></defs>
    ${lines.join('')}${draw(A,false)}${draw(B,true)}${reference}<g id="cursor"></g></svg>
    <div id="tip" hidden></div><button class="hit" aria-label="${keys}"></button>`;
  $('caption').textContent=savedBaseline?L('虚线为 A 组保存的均值 · 点击 B 组曲线查看峰值调用','Dashed line = saved mean for A. Select a B segment to inspect its peak.'):
    A.length&&B.length&&A.length!==B.length?L(`按调用进度对齐 · A ${A.length} 段，B ${B.length} 段 · 选择分段查看峰值`,
      `By call progress · Segments A ${A.length}, B ${B.length} · Select to inspect a peak`):
    count===1?L('单段均值 · 点击查看峰值调用','One segment · Select to inspect its peak'):
    L(`按调用顺序等分为 ${count} 段 · 点击曲线查看分段峰值调用`,`${count} segments in call order · Select a segment to inspect its peak`);
  let idx=comparison.idx??0, series=comparison.series??(B.length?'B':'A');
  const hit=el.querySelector('.hit'), tip=$('tip');
  const active=()=>series==='A'?A:B;
  function show(i){
    idx=Math.max(0,Math.min(active().length-1,i));
    if(!tip.hidden&&idx===comparison.idx&&series===comparison.series)return;
    comparison.idx=idx;comparison.series=series;
    const px=x(idx,active()),f=fraction(idx,active());
    $('cursor').innerHTML=`<path stroke="var(--muted)" stroke-dasharray="3 3" d="M${px} ${top}V${bottom}"/>`+[A,B].map((c,j)=>{
      const k=nearest(f,c);
      return c.length?`<circle cx="${x(k,c)}" cy="${y(c[k].value)}" fill="${j?'var(--accent)':'var(--baseline)'}" r="4" stroke="var(--paper)" stroke-width="1.5"/>`:'';
    }).join('');
    const segment=L(`第 ${idx+1} 段 · 平均写入`,`Segment ${idx+1} · Mean writes`);
    tip.innerHTML=`<strong>${segment}</strong>`+(savedBaseline?`<div>A · ${L('基线均值','Saved mean')} <b>${fmt(stats.A.avg)}</b></div>`:'')+
      [A,B].map((v,j)=>{
        if(!v.length)return '';
        const point=v[nearest(f,v)];
        const id=j?'B':'A', range=`${point.start+1}–${point.end}`;
        return `<div>${series===id?L('当前 ','Selected '):''}${id} · ${L('第 '+range+' 次','calls '+range)} <b>${fmt(point.value)}</b></div>`;
      }).join('');
    tip.hidden=false;
    tip.style.left=Math.max(0,Math.min(width-tip.offsetWidth,px>width/2?px-tip.offsetWidth-12:px+12))+'px';
    hit.setAttribute('aria-label',tip.innerText.replaceAll('\n',', ')+'. '+keys);
  }
  hit.onpointermove=ev=>{
    // The readout floats over the plot. Moving onto its text should keep
    // the current segment in view instead of choosing a point behind it.
    if(ev.type==='pointermove'&&!tip.hidden&&ev.pointerType==='mouse'){
      const t=tip.getBoundingClientRect();
      if(ev.clientX>=t.left&&ev.clientX<t.right&&ev.clientY>=t.top&&ev.clientY<t.bottom)return;
    }
    const box=el.getBoundingClientRect();
    const dx=ev.clientX-box.left,dy=ev.clientY-box.top;
    const f=Math.max(0,Math.min(1,(dx-left)/Math.max(1,right-left)));
    const distance=v=>{
      if(!v.length)return Infinity;
      const i=nearest(f,v);
      return Math.hypot(dx-x(i,v),dy-y(v[i].value));
    };
    series=distance(A)<distance(B)?'A':'B';
    show(nearest(f,active()));
  };
  hit.onpointerleave=hideTip;hit.onblur=hideTip;
  hit.onfocus=()=>show(idx);
  hit.onkeydown=ev=>{
    if(ev.key==='ArrowUp'||ev.key==='ArrowDown'){
      ev.preventDefault();
      const f=fraction(idx,active());
      if(A.length&&B.length)series=series==='A'?'B':'A';
      show(nearest(f,active()));
    }
    if(['ArrowLeft','ArrowRight','End','Home'].includes(ev.key)){
      ev.preventDefault();show(ev.key==='End'?active().length-1:ev.key==='Home'?0:idx+(ev.key==='ArrowLeft'?-1:1));
    }
  };
  hit.onclick=ev=>{
    if(ev.detail) hit.onpointermove(ev);
    detail((series==='A'?A:B)[idx].peak,series);
  };
  if(focused)hit.focus({preventScroll:true});
}
new ResizeObserver(()=>{if(db)graph()}).observe($('graph'));
