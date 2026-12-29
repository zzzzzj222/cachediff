'use strict';
const modal=$('panel');
function openPanel(title,body,wide=false){
  $('dialogTitle').textContent=title;
  $('panelbody').innerHTML=body;
  modal.classList.toggle('wide',wide);
  if(!modal.open)modal.showModal();
  else $('close').focus({preventScroll:true});
  $('panelbody').scrollTop=0;
}
const kv=rows=>`<dl>${rows.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
function detail(r,side){
  const incomplete=r.read===null||r.input===null;
  const evidence=t=>kv([
    [L('本地时间','Local time'),t.day.slice(0,4)+'/'+time(t)],
    [L('会话','Session'),typeName(t)+' #'+t.session+(t.inferred?L('（按文件名或目录推断）',' (inferred from file or folder)'):'')],
    [L('客户端与模型','Client / model'),esc(t.version||L('未知版本','Unknown version'))+' · '+esc(t.model||L('未知模型','Unknown model'))],
    [L('缓存写入','Cache writes'),fmt(t.write)],[L('5 分钟 / 1 小时','5 min / 1 hour'),fmt(t.short)+' / '+fmt(t.long)],
    [L('期限未标明','Unspecified duration'),fmt(t.write-t.short-t.long)],[L('缓存读取','Cache reads'),fmt(t.read)],
    [L('新输入 / 输出','New input / output'),fmt(t.input)+' / '+fmt(t.output)],
    [L('日志位置','Source'),esc(files[t.file])+L(' · 第 '+fmt(t.no)+' 行',' · Line '+fmt(t.no))]
  ]);
  const title=incomplete?L('输入信息不全','Partial input counts'):kinds[r.kind][0];
  const body=incomplete?L('读取或新输入计数缺失。已保留写入量，无法判断此次写入是否占总输入的一半。',
    'Reads or new input are missing. Writes are counted, but their share of total input is unknown.'):kinds[r.kind][2];
  openPanel(`${groupName(side)} · ${title}`,`<p>${body}</p>${evidence(r)}
    ${r.prev?`<details><summary>${L('上一条调用 · 相隔 ','Previous call · Gap ')}${gap(r)}</summary>
    <p>${L('取自全部导入记录，可能在所选比较范围之外。','This call may be outside the selected range. History covers the entire import.')}</p>${evidence(r.prev)}</details>`:''}
    <button id="seeSession">${L('按时间查看本组会话','View in session timeline')}${icon('right')}</button>
    <p>${L('文件名和行号仅用于本地核对。导出的报告不含这两项。','Filenames and line numbers stay local and are omitted from exports.')}</p>`);
  $('seeSession').onclick=()=>{modal.close();ledger.showSession(r,side)};
}
function guide(topic){
  const sections=[
    ['runs',L('比较同一项目的两次运行','Compare two runs'),
      L('点击“导入日志”，选择 <code>~/.claude/projects/</code> 下一个项目目录，或多选 .jsonl 文件。Windows 通常在 <code>%USERPROFILE%\\.claude\\projects\\</code>。建议包含 subagents 目录。',
        'Choose Import logs and select .jsonl files or a project folder inside <code>~/.claude/projects/</code> or <code>%USERPROFILE%\\.claude\\projects\\</code>. Include subagents when possible.'),
      L('A 是基准，B 是对比。可按版本、本地日期或周一开始的自然周分组。只有一个版本和日期时按顺序分段，同一毫秒内的调用留在同一组。筛选后缺少某组时，清除筛选或手动选择其他组别。',
        'A is the baseline and B is the current run. Group by version, local date or week starting on Monday. A single version and day defaults to chronological halves. Tied timestamps stay together. If a group is empty, clear the filters or select another group.')],
    ['baseline',L('保存一次运行，日后复测','Save a run for later'),
      L('打开“基线快照”，选择一组或筛选后的全部调用，下载 JSON。下次导入新日志后打开这个文件，用作 A。虚线是 A 的平均值，退出基线即可恢复原来的对比。',
        'Open Baseline, select a group or all filtered calls and download a JSON file. Next time, load it as A. The dashed line shows the saved mean. Remove the baseline to restore your original comparison.'),
      L('快照只有汇总，无法识别重复的历史调用。B 选复测当天后，如果还含旧版本，可点“仅选”保留当天的新版本。只有确认这些调用都属于复测时才使用混合范围。切换筛选后需要重新核对。',
        'A summary cannot identify repeated calls. If the retest day includes an earlier version, choose Only to keep the new version within that day. Confirm a mixed range only if every call belongs to the retest. Check again after changing filters.')],
    ['sessions',L('定位写入集中的会话','Investigate a session'),
      L('选择“会话排行”，按写入总量、单次峰值或大额次数排序。点击会话可按时间检查本组调用，再点击任意一条核对文件与行号。明细筛选不会改变上方对比和导出范围。',
        'Select Sessions and sort by total writes, peak size or large writes. Open a session to see its timeline and select a call for its file and line. Table filters do not alter the comparison or report.')],
    ['method',L('每次平均写入与曲线','Writes per call and the chart'),
      L('每次平均写入 = 该组缓存写入总量 ÷ 有写入计数的调用次数。百分比表示 B 对 A 的均值变化。A 的均值为零或未知时不显示百分比。',
        'Writes per call = total cache writes divided by calls with a recorded write count. The percentage compares B’s mean with A’s. It is hidden when A’s mean is zero or unknown.'),
      savedBaseline?L('水平虚线表示 A 保存的均值。实线是 B 按调用顺序分段后的均值。左右键切换分段，回车查看该段写入量最大的调用。',
        'The dashed line is A’s saved mean. The solid line shows segment means for B in call order. Use left and right to select a segment and Enter to open its largest write.'):
      L('两组按各自调用顺序等分，横轴表示进度。每点是该段的平均写入量，点击靠近某条线的位置查看该段的最大写入。键盘左右键切换分段，上下键切换 A、B 组，回车打开当前组的峰值调用。虚线代表 A 组，实线代表 B 组。',
        'The horizontal axis tracks progress through each group in call order. Each point is a segment mean. Click near the dashed A line or solid B line to inspect a peak. Left and right select segments, up and down switch groups, and Enter opens the peak call.')],
    ['formula',L('写入变化如何计算','Understand the change'),
      L('以 A 组单次平均写入为基准。次数影响为 (B 次数 − A 次数) × A 均值，单次影响为 B 次数 × (B 均值 − A 均值)。两项相加等于总写入变化。横条长度按贡献的绝对值显示。',
        'Call count effect = (B calls − A calls) × A mean. Per-call effect = B calls × (B mean − A mean). These effects sum to the change in writes. Bars show their absolute sizes.'),
      savedBaseline?L('A 只有汇总，无法进行同类对比。请核对任务、模型和项目是否相似。需要按调用构成复算时，请退出基线并一起导入两组原始日志。',
        'A has no individual calls to match. Check the task, model and project manually. To use Match mix, remove the baseline and import the original logs together.'):
      L('“同类对比”只保留两组共有的项目、模型与角色组合，用 A 组各组合的调用占比重新计算 B 组均值。先看两组匹配率，覆盖较少时谨慎解读。',
        'Match mix uses only shared project, model and role combinations. It applies the mix of matched A calls to B. Check coverage before drawing conclusions.'),
      L('同类对比中，任一侧匹配不足 10 次时，先显示匹配数量。展开后可查看均值和各组合样本量。10 次只是提醒阈值，不能保证任务可比。',
        'If fewer than 10 calls match on either side, check the sample sizes first. Expand Match mix to inspect means and counts. The threshold is a reminder. Task comparability still needs judgment.'),
      L('缓存读取占比 = 缓存读取 ÷ (缓存读取 + 缓存写入 + 新输入)。缺少任一项时隐藏该组比例。Token 计数不等同于费用，变化可能来自任务差异。',
        'Read share = reads ÷ (reads + writes + new input). Missing counts hide this ratio. Tasks can differ, and token counts do not establish charges.')],
    ['rules',L('哪些记录会被标出','Understand large writes'),
      L('大额写入指写入至少 20,000 tokens 且占全部输入至少一半。相同会话和模型下，相邻两次大额写入相隔不超过 60 秒标为连续，间隔达到 5 分钟标为长间隔。标记仅供复核，不能证明缓存过期、内容相同或多扣费。',
        'A large write is at least 20,000 tokens and at least half of total input. For the same session and model, consecutive large writes up to 60 seconds apart are paired. A pause is at least five minutes. Neither label proves expiry, repeated content or an incorrect charge.'),
      L('只统计 Claude Code 的 assistant 用量。按消息 ID 去重。缺少消息 ID 的副本仅在会话、请求和行 ID 能唯一对应时并入已知消息。优先保留有写入计数、输出更完整的记录。同优先级仍冲突的调用会排除。点击标题旁的文件数量可核对。',
        'Only Claude Code assistant usage is counted. Messages are deduplicated by ID. A stripped copy needs a unique session, request and row ID match to join a known message. A recorded write count and more complete output take priority. Unresolved ties are excluded. Select the file count for details.'),
      L('只剩请求 ID 的记录可能是副本，也可能是另一次调用。点“核对副本”检查文件与行号，预览差额，再保留全部或排除勾选项。可随时更改本次选择，原文件保持不变。',
        'A row with only a request ID may be a copy or a separate call. Select Review copies to compare file locations and preview totals before deciding. You can change the selection. Source files stay unchanged.')],
    ['privacy',L('哪些数据会保留','What stays on this device'),
      L('文件只在本机读取。明细可查看整批日志的前序调用。报告只保留所选范围内的调用用量和前序信息，质量计数覆盖整批文件。分享前请核对预览。刷新或关闭页面会清空日志和快照。仅手动切换的语言会被记住，已下载文件仍保留在本机。',
        'Files stay local. Details can show earlier calls from the whole import. Reports limit usage and prior calls to the selected range. Quality counts cover all files. Check the preview before sharing. Reloading clears the analysis and baseline. Only a language you select is remembered. Downloads stay on disk.')]
  ];
  const paragraphs=items=>items.map(s=>`<p>${s}</p>`).join('');
  if(topic){
    const [,title,...items]=sections.find(([key])=>key===topic);
    openPanel(title,paragraphs(items)+`<button id="fullGuide">${L('查看完整说明','Open full guide')}${icon('right')}</button>`);
    $('fullGuide').onclick=()=>guide();
    return;
  }
  openPanel(L('使用说明','Guide'),sections.map(([,title,...items])=>`<h3>${title}</h3>${paragraphs(items)}`).join('')+
    `<button class="primary" data-act="pick">${L('导入日志','Import logs')}</button>
    <p class="finePrint">CacheDiff v${esc(document.documentElement.dataset.version)}</p>`);
}
on('guide',()=>guide());on('method',()=>guide('method'));on('formula',()=>guide('formula'));
on('dataInfo',()=>{
  const q=db.quality;
  const source=r=>esc(files[r.file])+L(' · 第 '+fmt(r.no)+' 行',' · Line '+fmt(r.no))+' · '+fmt(r.write)+' tokens';
  const examples=q.examples.map(pair=>`<p>${pair.map(source).join('<br>')}</p>`).join('');
  const desc=isDemo?L('以下是合成的 Claude Code 日志，包含三个版本及两组项目，可下载后重新导入测试。',
    'These synthetic Claude Code logs cover three versions and two projects. Download and reimport them to try the workflow.'):
    L('统计涵盖全部导入文件。关闭标签页或恢复示例会释放本次导入的数据。','Counts cover the entire import. Close this tab or restore the demo to clear imported data.');
  openPanel(isDemo?L('示例数据','Demo data'):L('本次导入','Import details'),`<p>${desc}</p>`+
    kv([[L('JSONL 文件','JSONL files'),fmt(q.files)],[L('非空行','Non-empty lines'),fmt(q.lines)],
      [L('有效调用','Usable calls'),fmt(db.rows.length)],[L('输入信息不全','Partial inputs'),fmt(q.incompleteInput)],
      [L('缺少写入计数，已排除','Excluded missing writes'),fmt(q.missingWrite)],[L('合并的重复行','Duplicates merged'),fmt(q.duplicates)],
      [L('其中跨标识合并的副本','Copies linked to messages'),fmt(q.linked)],
      [L('疑似副本 / 手动排除','Suspected copies / excluded'),fmt(q.suspects.length)+' / '+fmt(copies.removed)],
      [L('按文件名或目录推断子代理','Subagents inferred from path'),fmt(q.inferred)],
      [L('角色未标明','Unknown roles'),fmt(q.unmarked)],
      [L('不同的冲突用量','Conflicting readings'),fmt(q.conflict)],
      [L('无法裁决的调用，已排除','Unresolved calls excluded'),fmt(q.unresolved)],
      [L('归属不明的副本，已排除','Ambiguous copies excluded'),fmt(q.ambiguous)],
      [L('缺少消息及请求 ID 的行','Missing both IDs'),fmt(q.missingID)],
      [L('忽略的非用量行','Non-usage lines'),fmt(q.ignored)],[L('损坏或无效的行','Invalid lines'),fmt(q.bad)]])+
    (copies.removed?`<p>${L('有效调用已扣除手动排除的副本，其余质量计数覆盖原始导入。','Usable calls exclude copies removed during review. Quality counts cover the original import.')}</p>`:'')+
    (examples?`<h3>${L('冲突位置（最多 5 组）','Conflicting sources (up to 5 pairs)')}</h3>
    <p>${L('同一调用的记录优先级相同，无法确认应采用哪条。当前结果已将其排除。请核对原始记录后重新导入。','Equally ranked copies disagree. These calls are excluded. Check the original records and reimport the correct files.')}</p>${examples}`:'')+
    `<p>${L('不支持导出的聊天文本、其他工具的日志或整个账单。缺失用量的记录无法计入，缺少 ID 时可能重复统计。超过 12,582,912 个 UTF-16 码元的单行会跳过。','Chat exports, other tools and bills are unsupported. Missing IDs can cause duplicate counts. Lines longer than 12,582,912 UTF-16 code units are skipped.')}</p>
    <button data-act="sample">${icon('download')}${L('下载示例 JSONL','Download demo JSONL')}</button>
    ${isDemo?'':`<button data-act="reset">${L('清除并恢复示例','Clear and restore demo')}</button>`}`);
});

function loader(message=''){
  const pending=baselines.pending;
  openPanel(L('导入 Claude Code 日志','Import Claude Code logs'),`
    ${message?`<div role="alert">${esc(message)}</div>`:''}
    ${pending?`<p class="pending">${L('已选中基线。导入新日志后即可比较。取消将保留当前结果。','Baseline selected. Import fresh logs to compare, or cancel to keep the current result.')}</p>`:''}
    <p>${L('选择一个项目文件夹，或多选 JSONL 文件。建议包含 subagents 子目录。',
      'Choose a project folder or select JSONL files. Include the subagents folder when possible.')}</p>
    <div class="logPaths"><span>Windows</span><code>%USERPROFILE%\\.claude\\projects\\</code>
      <span>macOS / Linux</span><code>~/.claude/projects/</code></div>
    <div id="drop">${icon('upload')}<strong>${L('拖放 .jsonl 文件到这里','Drop .jsonl files here')}</strong>
      <div class="actions"><button class="primary" data-act="files">${L('选择文件','Choose files')}</button><button data-act="folder">${L('选择文件夹','Choose folder')}</button></div></div>
    <p>${L('文件只在本机读取。成功后替换当前数据，若导入失败则保留原结果。支持 UTF-8 格式的 .jsonl 和 .ndjson。',
      'Files stay on this device. A successful import replaces current logs. A failed import keeps your results. Use UTF-8 .jsonl or .ndjson files.')}</p>
    <button class="plain" data-act="sample">${icon('download')}${L('下载示例文件试用','Download a sample file')}</button>`);
  $('drop').ondragover=e=>{e.preventDefault();$('drop').classList.add('drag')};
  $('drop').ondragleave=()=>$('drop').classList.remove('drag');
  $('drop').ondrop=e=>{e.preventDefault();loadFiles([...e.dataTransfer.files])};
}
let toastTimer;
function toast(t){
  clearTimeout(toastTimer);$('toast').textContent=t;$('toast').hidden=false;
  toastTimer=setTimeout(()=>$('toast').hidden=true,4000);
}
function stop(){
  job++;
  worker?.terminate();worker=null;
  controller?.abort();controller=null;
}
function loadFiles(list){
  const sources=list.filter(f=>/\.(jsonl|ndjson)$/i.test(f.name));
  if(!sources.length)return loader(L('未找到 .jsonl 或 .ndjson 文件，请选择 Claude Code 项目日志。','No .jsonl or .ndjson files found. Select Claude Code project logs.'));
  stop();
  const token=job,total=sources.reduce((n,f)=>n+f.size,0);
  openPanel(L('正在本机读取','Reading locally'),`<p id="progress">${L('将分析 ','Reading ')}${fileCount(sources.length)}…</p>
    <progress aria-labelledby="progress" max="${total||1}" value="0"></progress><button data-act="stop">${L('取消导入','Cancel import')}</button>`);
  const progress=(n,bytes)=>{
    if(token!==job||!modal.open)return;
    const amount=pct(bytes/(total||1)),count=fmt(n)+' / '+fileCount(sources.length);
    $('progress').textContent=n===sources.length?L('正在合并调用并计算统计量…','Merging calls and calculating totals…'):
      L(`已读取 ${amount} · 完成 ${count}`,`Read ${amount} · ${count} complete`);
    $('panelbody').querySelector('progress').value=bytes;
  };
  const done=data=>{
    if(token!==job||!modal.open)return;
    stop();
    const q=data.quality;
    if(q.mixed)return loader(L('本次同时选中了合成示例和真实日志，请分开导入。','This import mixes demo and real logs. Import them separately.'));
    if(!data.rows.length&&q.unresolved)return loader(L(
      `有 ${fmt(q.unresolved)} 次调用的记录互相冲突，无法确认用量。请核对文件后只导入可信的副本。原分析已保留。`,
      `No usable calls. Conflicting copies of ${callCount(q.unresolved)} could not be resolved. Check the original files and import a trusted copy. Your previous analysis is unchanged.`));
    if(!data.rows.length)return loader(L(
      `没有可分析的 Claude Code 调用。缺少写入计数 ${q.missingWrite} 次，非用量记录 ${q.ignored} 条，损坏或无效记录 ${q.bad} 条。请检查日志格式。`,
      `No usable Claude Code calls. Missing write counts: ${q.missingWrite}. Non-usage lines: ${q.ignored}. Invalid lines: ${q.bad}. Check the log format.`));
    const baseline=baselines.pending??savedBaseline;
    if(baseline&&!baseline.sample&&q.sample)return loader(L('示例与真实日志不能混合比较，请选择与基线类型相同的日志。','Demo and real logs cannot be compared. Select logs of the same type as the baseline.'));
    const clearDemo=baseline?.sample&&!q.sample;
    start(data,sources.map(f=>f.webkitRelativePath||f.name),false,clearDemo?null:baseline);
    modal.close();
    toast((clearDemo?L('示例基线已移除。','Demo baseline removed. '):'')+
      L(`已导入 ${fmt(data.rows.length)} 次调用，合并 ${fmt(q.duplicates)} 条重复记录`,
        `Imported ${callCount(data.rows.length)} · Duplicates merged ${fmt(q.duplicates)}`));
  };
  const fail=()=>{if(token===job&&modal.open){stop();loader(L('读取失败，请检查文件是否可访问，或分批选择较小的日志。','Could not read the files. Check access or try smaller batches.'))}};
  const prepare=data=>{
    if(token!==job||!modal.open)return;
    worker?.terminate();worker=null;
    controller??=new AbortController();
    prepareImport(data,controller.signal).then(done,fail);
  };
  const fallback=()=>{
    if(token!==job||controller||!modal.open)return;
    worker?.terminate();worker=null;
    controller=new AbortController();
    E.parse(sources,progress,controller.signal).then(prepare,fail);
  };
  // WebKit can deny blob workers access to a disk-backed File under file://.
  if(location.protocol==='file:' && navigator.vendor==='Apple Computer, Inc.')return fallback();
  let url;
  try{
    const code=$('engine').textContent+`
      self.onmessage=async e=>{
        try{
          const result=await CacheEngine.parse(e.data,(n,bytes)=>self.postMessage({n,bytes}));
          const payload=CacheEngine.pack(result);
          self.postMessage({payload},[payload.cells.buffer]);
        }catch{self.postMessage({error:true})}
      };`;
    url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
    worker=new Worker(url);
    worker.onmessage=({data})=>{
      if(token!==job||controller||!modal.open)return;
      if(data.error)fallback();
      else if(data.n!=null)progress(data.n,data.bytes);
      else prepare(data.payload);
    };
    worker.onerror=e=>{e.preventDefault();if(token===job)fallback()};
    worker.postMessage(sources);
  }catch{fallback()}
  finally{if(url)URL.revokeObjectURL(url)}
}
async function demo(){
  clearTimeout(toastTimer);$('toast').hidden=true;
  const rd=E.reader();
  sampleText().split('\n').forEach((s,i)=>rd.add(s,'cachediff-sample.jsonl',i+1,0));
  rd.quality.files=1;start(await E.prepare(rd.finish()),['cachediff-sample.jsonl'],true);
}
on('import',()=>loader());
on('reset',demo);
function cancelPanel(){
  stop();
  baselines.discardPending();
  modal.close();
}
on('close',cancelPanel);
on('panel',()=>{stop();baselines.discardPending()},'cancel');
on('panel',()=>{
  if(modal.open)return;
  stop();baselines.discardPending();$('panelbody').replaceChildren();
},'close');
on('panel',e=>{if(e.target===modal){
  const r=modal.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)cancelPanel();
}});
for(const name of ['files','folder'])on(name,e=>{const list=[...e.target.files];e.target.value='';if(list.length)loadFiles(list)},'change');
function download(content,name){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([content],{type:name.endsWith('.json')?'application/json':'text/plain;charset=utf-8'}));
  a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
on('panelbody',async e=>{
  const act=e.target.closest('[data-act]')?.dataset.act;
  if(act==='files'||act==='folder')$(act).click();
  if(act==='sample')download(sampleText(),'cachediff-sample.jsonl');
  if(act==='stop')cancelPanel();
  if(act==='reset'){modal.close();demo()}
  if(act==='pick')loader();
});
