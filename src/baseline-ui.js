'use strict';
const baselines=(()=>{
  let pending=null,ranges,range,confirmed=false,sequence=0;
  function resetRange(){
    range={mode:'all',label:''};
    recheck();
  }
  function recheck(){confirmed=false}
  function rangeName(){
    const label=range.mode==='all'?modeName('all'):groupLabel(range.mode,range.label);
    return range.only?label+' · '+range.only:label;
  }
  function discardPending(){sequence++;pending=null}
  function controls(){
    const active=!!savedBaseline;
    $('regularGroups').hidden=active;
    $('savedGroups').hidden=!active;
    $('savedNote').hidden=!active;
    $('match').hidden=active;
    $('side').disabled=active;
    if(!active){
      ranges=[];
      $('currentRange').replaceChildren();
      $('savedSummary').textContent='';
      $('savedA').querySelector('span').textContent='';
      $('savedA').removeAttribute('aria-label');
      $('currentRange').removeAttribute('aria-invalid');
      return;
    }
    $('side').value='B';
    const label=savedBaseline.cli||modeName(savedBaseline.scope);
    $('savedA').querySelector('span').textContent=label;
    $('savedA').setAttribute('aria-label','A '+label+L(' · 查看基线快照',' · View saved baseline'));
    const n=callCount(savedBaseline.totals.n);
    $('savedSummary').textContent=L(
      `A 为快照（${n}），没有明细，无法做同类对比。筛选只影响 B。`,
      `A is a saved summary (${n}). Mix matching needs the original calls. Filters apply only to B.`);
  }
  function rangeOptions(){
    const select=$('currentRange');
    ranges=[{mode:'all',label:''}];
    select.replaceChildren(new Option(modeName('all'),'0'));
    for(const mode of modes){
      if(mode==='half'&&!E.splitAt(scoped))continue;
      if(mode!==range.mode&&(labels[mode].length<2||scoped.length<2))continue;
      const group=document.createElement('optgroup');
      group.label=modeName(mode);
      for(const label of labels[mode]){
        const prefix=mode==='week'?L('周 · ','Week · '):'';
        group.append(new Option(prefix+groupLabel(mode,label),String(ranges.length)));
        ranges.push({mode,label});
      }
      select.append(group);
    }
    let i=ranges.findIndex(r=>r.mode===range.mode&&r.label===range.label);
    if(range.only&&i>=0){
      i=ranges.length;
      const prefix=range.mode==='week'?L('周 · ','Week · '):'';
      select.append(new Option(prefix+rangeName(),String(i)));
      ranges.push(range);
    }
    if(i<0){
      i=ranges.length;
      const option=new Option(rangeName(),String(i));
      option.disabled=true;
      select.append(option);
      ranges.push(range);
    }
    select.setAttribute('aria-invalid',String(!scoped.length||select.options[i].disabled));
    select.value=String(i);
    select.title=select.options[i].text;
    select.disabled=ranges.length===1;
    controls();
  }
  on('currentRange',()=>{
    range=ranges[+$('currentRange').value];
    recheck();rangeOptions();compare();
  },'change');
  on('recentDay',()=>{
    range={mode:'day',label:labels.day.at(-1)};
    recheck();rangeOptions();compare();
    $('currentRange').focus({preventScroll:true});
  });
  on('onlyVersion',()=>{
    const only=comparison.risk?.alternative;
    if(!only)return;
    // A version shortcut must not silently widen a selected day or week.
    range=range.mode==='all'?{mode:'version',label:only}:{...range,only};
    recheck();rangeOptions();compare();
    $('currentRange').focus({preventScroll:true});
  });
  on('useAll',()=>{
    confirmed=true;
    compare();
    $($('currentRange').disabled?'savedA':'currentRange').focus({preventScroll:true});
  });
  function exit(){
    if(modal.open)modal.close();
    savedBaseline=null;
    resetRange();comparison=null;
    ledger.reset();configureGroups();
    $('baseline').focus({preventScroll:true});
  }
  on('exitBaseline',exit);
  const scopeOf=(mode,label)=>mode==='half'?label:mode;
  function options(){
    if(copies.unresolved())return [];
    const items=[];
    const mode=comparison.mode;
    if(!savedBaseline&&(scoped.length===1||comparison.unsplit))
      return [{key:'all',name:modeName('all'),scope:'all',rows:scoped}];
    for(const key of savedBaseline?['B']:['B','A']){
      if(!sets[key].length)continue;
      const label=savedBaseline?range.label:groupLabels[+$(key.toLowerCase()).value];
      const name=savedBaseline?rangeName():groupLabel(mode,label);
      items.push({key,name:groupName(key)+' · '+name,scope:scopeOf(mode,label),rows:sets[key],stats:stats[key]});
    }
    if(scoped.length&&!items.some(item=>item.rows.length===scoped.length))
      items.push({key:'all',name:L('筛选后的全部调用','All filtered calls'),scope:'all',rows:scoped});
    if(!savedBaseline&&mode==='half'&&items.length>1)items.unshift(items.pop());
    return items;
  }
  function show(message=''){
    discardPending();
    const items=options();
    const synthetic=!!db.quality.sample;
    const foot=L('文件只含汇总数字、范围类型、质量提示及常规版本号。不会保存对话、调用明细、日期、路径、模型名或会话 ID。请自行保管下载的文件。',
      'The file contains totals, scope type, a quality flag and a standard version number when available. It omits conversations, individual calls, dates, paths, model names and session IDs. Keep the downloaded file for later.');
    openPanel(L('基线快照','Baseline snapshots'),`
      ${message?`<div role="alert">${esc(message)}</div>`:''}
      <h3>${L('保存本次用量','Save this run')}</h3>
      <p>${L('选择要保留的范围，日后可和新日志比较。','Choose a range to compare with future logs.')}</p>
      ${items.length?`<label class="select sourceSelect"><select id="snapshotScope" aria-label="${L('保存范围','Range to save')}"></select></label>
        <div class="saveSummary" id="saveSummary" role="status"></div>
        <button class="primary" id="saveSnapshot">${icon('download')}${synthetic?L('下载示例快照','Download demo snapshot'):L('下载基线快照','Download snapshot')}</button>`:
        `<p>${copies.unresolved()?L('请先核对疑似副本，再保存本次快照。','Review suspected copies before saving this run.'):L('当前无可保存记录，请调整项目或模型。','No calls to save. Change the project or model filter.')}</p>`}
      <section class="snapshotLoad" id="snapshotLoad">
        <h3>${L('载入历史快照','Load a saved baseline')}</h3>
        <p>${L('选择或拖入 CacheDiff 的 JSON 快照。先预览，再将它作为 A 组。','Choose or drop a CacheDiff JSON snapshot here. Preview it before using it as group A.')}</p>
        <button id="loadSnapshot">${icon('folder')}${L('选择快照文件','Choose snapshot')}</button>
      </section>
      <p class="finePrint">${foot}</p>`);
    const select=$('snapshotScope');
    if(select){
      setOptions(select,items.map(i=>[i.key,i.name]));
      const selected=()=>items.find(i=>i.key===select.value);
      const summarize=()=>{
        const item=selected();
        const s=item.stats??=E.stats(item.rows);
        $('saveSummary').textContent=(synthetic?L('合成示例 · ','Synthetic demo · '):'')+callCount(s.n)+
          ' · '+L('单次平均 ','Mean ')+fmt(s.avg)+' tokens'+
          (comparison.review?L('。B 的复测范围尚未确认，保存前请核对是否含旧调用。',' · B is unconfirmed. Check for older calls before saving.'):'')+
          (s.n===1?L('。仅有一条记录，汇总将显示该次用量。',' · With one call, the totals reveal its usage.'):'');
      };
      select.onchange=summarize;
      summarize();
      $('saveSnapshot').onclick=()=>{
        const item=selected();
        let snapshot;
        try{snapshot=Snapshot.create(item.rows,item.stats,item.scope,db.quality)}
        catch{return show(L('该范围的汇总无法安全保存，请缩小范围再试。','This summary cannot be saved safely. Try a smaller range.'))}
        const name='cachediff-'+(snapshot.sample?'demo-':'')+'baseline'+(snapshot.cli?'-'+snapshot.cli:'')+'.json';
        download(JSON.stringify(snapshot,null,2)+'\n',name);
      };
    }
    $('loadSnapshot').onclick=()=>$('snapshotFile').click();
    const target=$('snapshotLoad');
    target.ondragover=e=>{e.preventDefault();target.classList.add('drag')};
    target.ondragleave=()=>target.classList.remove('drag');
    target.ondrop=e=>{
      e.preventDefault();target.classList.remove('drag');
      if(e.dataTransfer.files.length===1)read(e.dataTransfer.files[0]);
      else show(L('请选择一个快照文件。','Choose one snapshot file.'));
    };
  }
  async function read(file){
    if(!modal.open||!$('snapshotLoad'))return;
    const thisRead=++sequence;
    const valid=()=>sequence===thisRead&&modal.open&&$('snapshotLoad');
    try{
      if(file.size>Snapshot.limit)throw new Error('size');
      const snapshot=Snapshot.parse(await file.text());
      if(!valid())return;
      if(snapshot.sample&&!db.quality.sample)return show(L('示例快照只可与合成示例比较。请先恢复示例，或选择真实日志的快照。','Demo snapshots can only be used with demo logs. Restore the demo or choose a real baseline.'));
      preview(snapshot);
    }catch(error){
      if(!valid())return;
      const message=error.message==='size'?L('快照上限为 16 KiB，请检查是否误选了日志文件。','Snapshot limit is 16 KiB. Check that you did not select a log.'):
        error.message==='schema'?L('暂不支持这个快照版本，请使用格式版本 1。','Unsupported snapshot version. Choose a schema 1 file.'):
        L('无法读取有效的 CacheDiff 快照，请选择从应用下载的 JSON 文件。','Invalid CacheDiff snapshot. Choose a JSON file downloaded from this app.');
      show(message);
    }
  }
  on('snapshotFile',e=>{
    const file=e.target.files[0];e.target.value='';
    if(file)read(file);
  },'change');
  function preview(snapshot,active=false){
    const s=Snapshot.stats(snapshot);
    const needsLogs=!snapshot.sample&&db.quality.sample;
    const group=L('基线快照','Saved baseline');
    const summary=kv([
      [L('范围','Scope'),modeName(snapshot.scope)],
      [L('客户端版本','CLI version'),snapshot.cli||L('未保留','Omitted')],
      [L('项目组 / 已知模型','Projects / known models'),fmt(snapshot.projects)+' / '+fmt(snapshot.models)],
      [L('调用 / 会话','Calls / sessions'),fmt(s.n)+' / '+fmt(s.sessions)],
      [L('每次平均写入','Writes per call'),fmt(s.avg)+' tokens'],
      [L('总写入','Total writes'),fmt(s.write)],
      [L('子代理写入','Subagent writes'),fmt(s.subWrite)],
      [L('缓存读取占比','Cache read share'),pct(s.fraction)]
    ]);
    const text=active?L('A 使用这份汇总。移除后将恢复当前日志的分组对比。','Group A uses this summary. Removing it restores comparisons within the current logs.'):
      needsLogs?L('当前为示例。请选择新日志作为 B，导入成功后再应用这份基线。','You are viewing demo data. Choose fresh logs for B. The baseline applies after a successful import.'):
      L('A 使用这份快照。若 B 可能包含旧记录，请在对比前选择复测日期、版本，或确认使用全部调用。',
        'A will use this summary. If B may include older calls, choose a retest date or version, or confirm the full range.');
    openPanel(active?group:L('确认基线快照','Review baseline'),`
      ${snapshot.sample?`<strong class="sampleLabel">${L('合成示例','Synthetic demo')}</strong>`:''}
      <p>${text}</p>${summary}
      ${snapshot.caution?`<p class="caution">${L('原始导入含缺失或冲突的记录。','The original import had missing or conflicting records.')}</p>`:''}
      <p>${L('快照不含明细。请自行确认项目与任务可比，无法恢复历史曲线或匹配调用构成。','Check that the project and task are comparable. Aggregates cannot recover individual calls, the original curve or the mix of projects and models.')}</p>
      <div class="actions"><button id="chooseAgain">${L('选择其他快照','Choose another')}</button>
      <button id="confirmBaseline" class="primary">${active?L('退出基线','Remove baseline'):needsLogs?L('选择新日志','Choose new logs'):L('用作基线 A','Use as baseline A')}</button></div>`);
    $('chooseAgain').onclick=()=>show();
    $('confirmBaseline').onclick=()=>{
      if(active)return exit();
      if(needsLogs){pending=snapshot;loader();return}
      modal.close();
      savedBaseline=snapshot;resetRange();ledger.reset();configureGroups();
      $('savedA').focus({preventScroll:true});
    };
  }
  on('baseline',()=>show());
  on('savedA',()=>preview(savedBaseline,true));
  return {controls,rangeOptions,rangeName,resetRange,recheck,discardPending,
    get range(){return range},get pending(){return pending},get confirmed(){return confirmed}};
})();
