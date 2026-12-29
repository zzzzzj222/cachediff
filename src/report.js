'use strict';
function canReport(){
  // One standalone call can still be shared without a directional claim.
  return !copies.unresolved()&&(!!diff||(!savedBaseline&&scoped.length===1&&comparison.mode==='half'));
}
function report(){
  if(!canReport())return '';
  const q=db.quality;
  const projects=new Set(),models=new Set();
  const topRows={A:[],B:[]};
  // Keep only the ten largest flagged calls per group. Never include the
  // project/model keys, paths, local session numbers or absolute dates.
  for(const side of ['A','B']){
    const top=topRows[side];
    for(const r of sets[side]){
      if(!savedBaseline){
        projects.add(r.project);
        if(r.model)models.add(r.model);
      }
      if(!r.large || (top.length===10&&r.write<=top[9].write))continue;
      const index=top.findIndex(x=>x.write<r.write);
      top.splice(index===-1?top.length:index,0,r);
      if(top.length>10)top.pop();
    }
  }
  function safeLabel(mode,label){
    if(mode==='all')return 'all filtered calls';
    if(mode==='half')return label==='second'?'second half':'first half';
    if(mode==='day')return 'local day (redacted)';
    if(mode==='week')return 'local week (Mon–Sun, dates redacted)';
    return Snapshot.cli(label)?'CLI '+label:'CLI (redacted)';
  }
  const labelA=savedBaseline?
    'saved baseline ('+savedBaseline.scope+(savedBaseline.cli?', CLI '+savedBaseline.cli:'')+')':
    safeLabel(comparison.mode,groupLabels[+$('a').value]);
  const versionB=savedBaseline&&baselines.range.mode!=='version'&&comparison.coverage.cli?
    ' (CLI '+comparison.coverage.cli+')':'';
  const labelB=savedBaseline?safeLabel(baselines.range.mode,baselines.range.label)+versionB:
    safeLabel(comparison.mode,groupLabels[+$('b').value]);
  const lines=['# CacheDiff · Claude Code cache-write comparison', '',
    isDemo||q.sample?L('**SYNTHETIC DEMO · 合成示例，请勿当作真实工单**','**SYNTHETIC DEMO · Do not submit as a real incident**'):
      L('**Local transcript analysis · 本地日志复盘**','**Local transcript analysis**'),
    '',`A = ${labelA} · B = ${labelB}`];
  if(savedBaseline){
    lines.push(`A is an imported summary with ${savedBaseline.projects} project group(s) and ${savedBaseline.models} known model(s).`,
      'No individual A calls or identifiers are available. Mix matching is unavailable. Check workload comparability manually.');
    if(savedBaseline.caution)lines.push('A was saved from an import with missing or conflicting records.');
    const all=baselines.range.mode==='all';
    const choice=baselines.confirmed?(all?'All filtered calls explicitly confirmed':'Selected range explicitly confirmed'):
      baselines.range.mode==='all'?'All filtered calls (default)':'Range selected manually';
    lines.push(`B range: ${choice}. Saved summaries cannot verify whether calls overlap.`);
    if(comparison.risk.same)lines.push(`${fmt(comparison.risk.same)} of ${fmt(stats.B.n)} B calls use the same CLI as A. This does not prove overlap.`);
    if(comparison.versions.size>1)lines.push('B includes multiple version groups.');
    if(comparison.risk.identical)lines.push('The usage totals match the baseline. Check for repeated data.');
  }
  if(comparison.tied)lines.push('Calls with the same timestamp at the split were kept together.');
  if(q.suspects.length)lines.push(`Suspected copies: ${q.suspects.length}, excluded: ${copies.removed} after local review (entire import).`);
  if(q.inferred)lines.push(`Subagent roles inferred from filenames or folders: ${q.inferred} (entire import, before manual exclusions).`);
  if(hasUnmarked())lines.push('Unknown roles are included in main totals.'+(savedBaseline?'':' Match mix pairs them only with other unknown roles.'));
  const counts=savedBaseline?comparison.coverage:{projects:projects.size,models:models.size};
  lines.push(`${savedBaseline?'B scope':'Scope'}: ${counts.projects} project group(s), ${counts.models} known model(s). Both main and subagent calls included when available.`,
    '','| Metric | A | B |','| --- | ---: | ---: |');
  const metric=(en,zh)=>L(en+' / '+zh,en);
  for(const [field,k] of [['n',metric('Calls','调用')],['write',metric('Cache write','写入')],['avg',metric('Write per call','单次写入')],
    ['read',metric('Cache read','读取')],['input',metric('Uncached input','新输入')],['output',metric('Output','输出')],
    ['short','5m writes'],['long','1h writes'],['subN','Subagent calls'],['subWrite',metric('Subagent writes','子代理写入')],
    ['flags',metric('Large writes','大额写入')],['sessions',metric('Sessions','会话')]]){
    lines.push(`| ${k} | ${fmt(stats.A[field])} | ${fmt(stats.B[field])} |`);
  }
  lines.push(`| ${metric('Largest session share of writes','单个会话最高写入占比')} | ${pct(stats.A.topShare)} | ${pct(stats.B.topShare)} |`,
    `| ${metric('Cache read share','读取占比')} | ${pct(stats.A.fraction)} | ${pct(stats.B.fraction)} |`,
    '','## B − A');
  if(diff)lines.push(`- ${metric('Net writes','总变化')} ${signed(diff.total)} tokens`,
    `- ${metric('Call volume','次数影响')} ${signed(diff.amount)} tokens (change in calls × A mean)`,
    `- ${metric('Intensity','单次影响')} ${signed(diff.intensity)} tokens (B calls × change in mean)`,
    `- ${metric('Split by role','按角色分解')} · main ${signed(diff.main)}, subagents ${signed(diff.sub)}`);
  else lines.push('Insufficient data for a comparison.');
  if(diff&&!savedBaseline){
    const m=matched();
    lines.push('','## '+metric('Like-for-like comparison','同类对比'),
      `${metric('Matched calls','匹配调用')} · A ${fmt(m.nA)} / ${fmt(stats.A.n)}, B ${fmt(m.nB)} / ${fmt(stats.B.n)}.`);
    if(m.nA){
      const raw=rateOf(stats.A.avg,stats.B.avg),adjusted=rateOf(m.avgA,m.avgB);
      lines.push(`${metric('Writes per call','每次平均写入')} · A ${fmt(m.avgA)}, B ${fmt(m.avgB)} tokens using A's matched call mix.`,
        `${metric('Raw mean','原始均值')} ${rateLabel(raw)} · ${metric("Mean with A's mix",'按 A 组构成复算')} ${rateLabel(adjusted)}.`,
        'Only shared project, model and role combinations with known identifiers are included. Tasks may still differ.');
      if(raw*adjusted<0)lines.push(L('两种口径的变化方向相反，请核对调用构成。','The changes point in opposite directions. Check the call mix.'));
      if(m.groups.some(g=>Math.min(g.a.n,g.b.n)<10))lines.push('At least one matched combination has fewer than 10 calls in one group.');
    }else lines.push('No shared combination with known project and model in the same role.');
  }
  for(const s of ['B','A']){
    const top=topRows[s];
    if(!top.length)continue;
    lines.push('',`## ${s} · Largest flagged writes (up to 10)`,'','| Role | Pattern | Gap (s) | Prior write | Write | Read | 5m / 1h writes |','| --- | --- | ---: | ---: | ---: | ---: | ---: |');
    for(const r of top){
      // At most 20 predecessors. Check row identity against the selected
      // sets, never the whole session or the table's transient role filter.
      const outside=r.prev&&!sets.A.includes(r.prev)&&!sets.B.includes(r.prev);
      const pattern=outside?'outside':r.kind;
      const gap=outside?'—':r.gap??'—',prior=outside?'—':fmt(r.prev?.write);
      lines.push(`| ${r.sub?'subagent':r.unmarked?'unknown':'main'} | ${pattern} | ${gap} | ${prior} | ${fmt(r.write)} | ${fmt(r.read)} | ${fmt(r.short)} / ${fmt(r.long)} |`);
    }
  }
  lines.push('','## '+metric(savedBaseline?'Checks for the current import':'Checks',savedBaseline?'本次导入核对范围':'核对范围'),`Files ${q.files}, duplicate rows merged ${q.duplicates}, conflicting snapshots ${q.conflict}, missing message and request IDs ${q.missingID}, invalid ${q.bad}, ignored ${q.ignored} (entire import).`,
    `Missing write count (excluded): ${q.missingWrite}. Missing read or uncached input (kept, ineligible for flags): ${q.incompleteInput}. Counts cover the entire import. A dash indicates unavailable data.`,
    `Copies linked by session, request and row IDs: ${q.linked}. Unresolved calls excluded: ${q.unresolved}. Ambiguous copies excluded: ${q.ambiguous}.`,
    'Deduplication prefers message IDs. A large write is ≥20,000 tokens and ≥50% of total input. Pair = consecutive large writes within 60s. Idle = gap ≥300s. First = first observed. Switch = model changed. Burst = other large write.',
    'Outside = prior call outside the selected data. Its write count, interval and dependent classification are withheld. Gap = preceding write unavailable. Unknown = missing model information. The 5m and 1h columns include only explicitly logged durations.','',
    'Can you check the request mix and cache behavior against a matched run? These observations do not prove a cache miss, a client regression or a billing error.',
    L('请用同一项目、模型和相近任务复测。写入量无法换算订阅额度或账单。','Repeat a similar task with the same project and model. Token counts cannot establish subscription usage or charges.'));
  if(Math.min(stats.A.n,stats.B.n)<10)lines.push('Small sample: fewer than 10 calls in at least one group.');
  return lines.join('\n')+'\n';
}

on('export',()=>{
  if(!canReport())return;
  const scope=!diff?L('只有一次调用，报告列出用量，无法计算变化。','Only one call is available. The report shows its usage without a comparison.'):savedBaseline?
    L('包含快照 A、当前 B 的汇总与 B 组最多 10 条标记记录。快照无法用于同类匹配。',
      'Includes the saved A summary, current B totals and up to 10 flagged B calls. The saved summary cannot be matched by workload.'):
    L('包含 A、B 两组统计、同类对比与各组最大的 10 条标记记录。','Includes both groups, matched averages and up to 10 flagged calls per group.');
  const privacy=L('上一条调用超出范围时，隐藏其用量、间隔和相关分类。质量计数覆盖整批文件。明细区筛选不影响导出。',
    'Prior writes, gaps and related patterns are hidden for calls outside the selection. Quality counts cover the entire import. Table filters do not affect exports.');
  const range=k=>{
    const name=savedBaseline?(k==='A'?(savedBaseline.cli||modeName(savedBaseline.scope)):
      baselines.rangeName()):
      groupLabel(comparison.mode,groupLabels[+$(k.toLowerCase()).value]);
    const week=comparison.mode==='week'&&(!savedBaseline||k==='B')?L('周 · ','Week · '):'';
    return `<span><strong>${k} · ${week}${esc(name)}</strong> · ${callCount(stats[k].n)}</span>`;
  };
  const filters=['project','model'].filter(id=>$(id).value).map(id=>esc($(id).selectedOptions[0].text));
  const local=filters.length?`<small>${savedBaseline?L('B 组筛选','B filters'):L('筛选','Filters')} · ${filters.join(' · ')} · ${L('仅本机可见','Local only')}</small>`:'';
  openPanel(L('导出脱敏报告','Export redacted report'),`<div class="reportContent" tabindex="0" role="region" aria-label="${L('核对分享内容','Check what you share')}">
      <div class="reportRange">${range('A')}${range('B')}${local}</div>
      <p>${scope}</p>
      <details><summary>${L('报告省略了哪些信息？','What stays private?')}</summary>
        <p>${L('不含项目名、路径、时间戳、会话 ID、模型名和对话。','Project names, paths, timestamps, session IDs, model names and conversations are omitted. ')}${privacy}</p>
      </details>
      <textarea id="preview" aria-label="${L('报告预览','Report preview')}" readonly spellcheck="false"></textarea>
    </div>
    <div class="actions"><button data-act="copy">${L('复制报告','Copy report')}</button><button class="primary" data-act="save">${icon('download')}${L('下载 Markdown','Download Markdown')}</button></div>`,true);
  $('preview').value=report();
});
on('panelbody',async e=>{
  const btn=e.target.closest('[data-act]');
  const act=btn?.dataset.act;
  if(act==='save')download($('preview').value,isDemo||db.quality.sample?'cachediff-demo.md':'cachediff-report.md');
  if(act==='copy'){
    const area=$('preview');area.select();
    let copied=false;
    try{await navigator.clipboard.writeText(area.value);copied=true}
    catch{try{copied=document.execCommand('copy')}catch{}}
    btn.textContent=copied?L('已复制','Copied'):L('已选中，请手动复制','Selected · Copy manually');
  }
});
