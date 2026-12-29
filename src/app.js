'use strict';
const $=id=>document.getElementById(id);
const E=CacheEngine;
const paths={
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
const uniq=a=>[...new Set(a)];
const displayModel=m=>!m?'未知模型':m.replace(/^claude-(\w+)-(\d+)-(\d+)$/i,(_,n,x,y)=>n[0].toUpperCase()+n.slice(1)+' '+x+'.'+y);
const time=r=>r.day.slice(5).replace('-','/')+' '+new Date(r.time).toTimeString().slice(0,8);
const gap=r=>r.gap==null?'—':r.gap<60?r.gap+' 秒':r.gap<3600?Math.floor(r.gap/60)+' 分 '+r.gap%60+' 秒':(r.gap/3600).toFixed(1)+' 小时';
const typeName=r=>r.sub?'子代理':'主会话';
const kinds={
  pair:['连续大额写入','repeat','相邻两次大额写入相隔不超过 60 秒。核对这两行之间的模型设置、工具清单和上下文压缩记录，先确认前缀是否相同。'],
  idle:['间隔后大额写入','clock','距同一会话的上次记录至少 5 分钟。检查是否在等待长任务，并核对前一条的缓存期限。日志间隔无法证明缓存过期。'],
  gap:['记录缺失后写入','file','同一会话上一条用量没有写入计数，无法判断两次大额写入是否连续。可补齐日志后复查。'],
  unknown:['模型信息不全','info','本条为大额写入。当前或上一条记录缺少模型名，无法判断相邻调用是否使用了同一模型。'],
  first:['首条大额写入','file','导入范围内没有更早的同会话记录。首次载入上下文可能需要大量写入，补齐之前的日志再判断。'],
  switch:['切换模型后写入','swap','上一条调用使用了不同的模型。可在同一模型下复测，避免把切换模型的影响算到版本上。'],
  burst:['单次大额写入','spike','查看前后是否发生上下文压缩、工具清单变更或大量新内容注入。一次大额写入也可能是必要的。'],
  normal:['常规调用','spike','本条未达到大额写入阈值。可与同一会话中相邻调用的写入和读取量比较。']
};
let db,files=[],isDemo=true,sets={},stats={},diff,groupLabels=[],worker,controller,job=0;
let scoped, labels, selectedMode, comparison, cachedMatch;
const choices=new Map();
const on=(name,fn,event='click')=>$(name).addEventListener(event,fn);
function setOptions(el,entries,selected){
  const fragment=document.createDocumentFragment();
  for(const [value,label] of entries)fragment.append(new Option(label,value));
  el.replaceChildren(fragment);
  if(selected!=null)el.value=selected;
}
const projectName=i=>'P'+i+' · '+(db.names[i-1].split(/[\\/]/).filter(Boolean).at(-1)||'未知目录');
function start(data,sources,demo){
  db=data;files=sources;isDemo=demo;
  E.annotate(db.rows);
  const projects=uniq(db.rows.map(r=>r.project));
  db.models=uniq(db.rows.map(r=>r.model));
  setOptions($('project'),[['','全部项目'],...projects.map(i=>[i,projectName(i)])]);
  setOptions($('model'),[['','全部模型'],...db.models.map((m,i)=>[i+1,displayModel(m)])]);
  $('dataInfo').innerHTML=icon('data')+(demo?'示例数据':data.quality.files+' 个文件'+(data.quality.sample?' · 示例':''))+icon('right');
  $('reset').hidden=demo;
  $('sampleMark').hidden=!data.quality.sample;
  $('match').setAttribute('aria-expanded','false');
  choices.clear();selectedMode=null;
  ledger.reset();
  resetGroups();
}
function resetGroups(){
  const project=+$('project').value, model=+$('model').value;
  scoped=project||model?db.rows.filter(r=>(!project||r.project===project)&&(!model||r.model===db.models[model-1])):db.rows;
  labels={half:['前半段','后半段']};
  for(const k of ['version','day','week'])labels[k]=uniq(scoped.map(r=>r[k]));
  const modes=[['version','按版本'],['day','按日期'],['week','按周'],['half','按顺序']];
  const enabled=modes.filter(([k])=>labels[k].length>1);
  selectedMode??=enabled[0][0];
  setOptions($('mode'),enabled,labels[selectedMode].length>1?selectedMode:enabled[0][0]);
  comparison=null;
  choose();
}
function choose(){
  const mode=$('mode').value;
  groupLabels=labels[mode];
  const opts=groupLabels.map((name,i)=>[i,name]);
  const saved=choices.get(mode);
  let a=groupLabels.indexOf(saved?.a), b=groupLabels.indexOf(saved?.b);
  if(b<0)b=a===opts.length-1?opts.length-2:opts.length-1;
  if(a<0)a=b===opts.length-1?opts.length-2:opts.length-1;
  setOptions($('a'),opts,a);
  setOptions($('b'),opts,b);
  compare();
}
function compare(){
  const rows=scoped, mode=$('mode').value;
  const n=Math.floor(rows.length/2);
  // Retain just the last two groups. Swapping them requires no new log scans.
  const last=comparison?.mode===mode?comparison.groups:new Map();
  const groups=new Map();
  for(const k of ['a','b']){
    const i=+$(k).value;
    let group=last.get(i);
    if(!group){
      const set=mode==='half'?(i?rows.slice(n):rows.slice(0,n)):rows.filter(r=>r[mode]===groupLabels[i]);
      group={rows:set,stats:E.stats(set)};
    }
    groups.set(i,group);
    sets[k.toUpperCase()]=group.rows;
    stats[k.toUpperCase()]=group.stats;
    $(k).title=mode==='week'?'本地周，开始于 '+groupLabels[i]:groupLabels[i];
  }
  comparison={mode,groups,a:$('a').value,b:$('b').value};
  if(!choices.has(mode))rememberGroups();
  cachedMatch=null;
  const {A:a,B:b}=stats;
  diff=E.breakdown(a,b);
  const cautions=[];
  if(!rows.length)cautions.push('此项目和模型没有共同记录，请更换筛选条件。');
  else if(!diff)cautions.push('只有一条调用，无法计算两组变化。可查看下方记录，或重新导入更多日志。');
  else {
    if(Math.min(a.n,b.n)<10)cautions.push('至少一组不足 10 次调用，结果仅供排查。');
    if(mode==='half')cautions.push('按调用时间排序后平分记录，奇数时后半段多一条。');
    if(mode==='week')cautions.push('日期为本地周一，统计至周日。导入的日志可能只覆盖部分日期。');
    if(mode==='version'&&groupLabels.length>2&&!isDemo)cautions.push('当前仅比较所选的两个版本。');
    if(!isDemo && (!$('model').value && db.models.length>1 || !$('project').value && $('project').options.length>2))
      cautions.push('可能包含不同的项目或模型，可展开“同类对比”核对。');
  }
  const q=db.quality;
  if(!isDemo&&q.sample)cautions.push('包含合成示例，不能作为真实工单。');
  if(q.missingWrite)cautions.push('整批导入有 '+fmt(q.missingWrite)+' 次调用缺少写入计数，已排除。');
  if(q.incompleteInput)cautions.push('有 '+fmt(q.incompleteInput)+' 次调用缺少读取或新输入量，无法判断是否达到大额阈值。');
  if(q.bad||q.missingID||q.conflict)cautions.push('部分记录不完整或存在冲突，请查看数据详情。');
  $('notice').textContent=cautions.join(' ');$('notice').hidden=!cautions.length;
  $('export').disabled=!rows.length;
  $('match').disabled=!diff;
  renderMatch();
  $('insight').hidden=!diff||!diff.total;
  if(diff&&diff.total){
    const sub=Math.abs(diff.sub)>Math.abs(diff.main);
    const delta=sub?diff.sub:diff.main;
    const target=delta>0?'B':'A';
    const name=sub?'子代理':'主会话';
    const amount=Math.abs(diff.intensity)>Math.abs(diff.amount)?'单次写入量':'调用次数';
    const lead=Math.abs(diff.intensity)===Math.abs(diff.amount)?'两项影响相同。':'<strong>'+amount+'</strong>对总量的影响更大。';
    $('insight').innerHTML=icon('spike')+'<span>'+lead+'按角色看，'+name+'写入'+(delta>0?'增加':'减少')+'了 <strong>'+fmt(Math.abs(delta))+'</strong> tokens。</span><button class="plain" id="focusRole">查看 '+target+' 组'+name+icon('right')+'</button>';
    $('focusRole').onclick=()=>ledger.showRole(target,sub);
  }
  const rate=diff&&a.avg?b.avg/a.avg-1:null;
  $('avgs').innerHTML=`<div class="avgValue"><span>${fmt(b.avg)}</span> <small>tokens</small>
  ${rate===null?'':`<span class="change ${rate>0?'rise':''}"><span class="sr">${rate>0?'增加':rate<0?'减少':'持平'}</span>${rate?icon(rate>0?'up':'down'):''}${pct(Math.abs(rate))}</span>`}</div>
  <div class="legend"><span><i></i>A 基准组 <strong>${fmt(a.avg)}</strong></span><span><i></i>B 对比组 <strong>${fmt(b.avg)}</strong></span></div>`;
  const metrics=[['调用次数',fmt(a.n),fmt(b.n)],['总写入',compact(a.write),compact(b.write)],['子代理写入',compact(a.subWrite),compact(b.subWrite)],['缓存读取占比',pct(a.fraction),pct(b.fraction)]];
  const bars=diff?[['调用次数变化',diff.amount],['单次写入变化',diff.intensity]]:[];
  const scale=Math.max(1,...bars.map(x=>Math.abs(x[1])));
  $('decomp').innerHTML=`<div class="total">${signed(diff?.total)} <small>tokens</small></div>
  <div class="impact">${bars.map(([name,v])=>`<div><span>${name}</span><i><em style="width:${Math.abs(v)/scale*100}%"></em></i><strong>${signed(v)}</strong></div>`).join('')||'<p>需要两组记录才能计算变化。</p>'}</div>
  <table class="metrics"><thead><tr><th>指标</th><th>A 基准组</th><th>B 对比组</th></tr></thead><tbody>${metrics.map(([k,x,y])=>`<tr><td>${k}</td><td>${x}</td><td>${y}</td></tr>`).join('')}</tbody></table>`;
  const count=Math.min(48,...[a.n,b.n].filter(Boolean));
  for(const group of groups.values()){
    if(group.count!==count){
      group.count=count;
      group.points=E.bins(group.rows,count);
    }
  }
  comparison.count=count;
  comparison.points=[groups.get(+$('a').value).points,groups.get(+$('b').value).points];
  graph();ledger.compare();
}
function rememberGroups(){
  choices.set($('mode').value,{a:groupLabels[+$('a').value],b:groupLabels[+$('b').value]});
}
for(const k of ['project','model'])on(k,resetGroups,'change');
for(const k of ['a','b'])on(k,()=>{
  // Choosing the opposite group exchanges the pair, never a third unrelated label.
  if($('a').value===$('b').value)$(k==='a'?'b':'a').value=comparison[k];
  rememberGroups();compare();
},'change');
on('mode',()=>{selectedMode=$('mode').value;choose()},'change');
on('swap',()=>{
  const a=$('a').value;$('a').value=$('b').value;$('b').value=a;
  rememberGroups();compare();
});

function matched(){
  return cachedMatch??=E.matchedMeans(sets.A,sets.B,db.names);
}
function renderMatch(){
  const panel=$('matched');
  if(!diff)$('match').setAttribute('aria-expanded','false');
  panel.hidden=$('match').getAttribute('aria-expanded')!=='true';
  if(panel.hidden){panel.replaceChildren();return}
  const m=matched();
  if(!m.nA){
    panel.innerHTML='<h3>两组没有可匹配的调用</h3><p>需要同时出现在 A、B 两组的相同项目、模型和角色。缺少项目目录或模型名的调用无法参与。试试其他版本或日期。</p>';
    return;
  }
  const limit=5;
  const coverage=(n,total)=>fmt(n)+' / '+fmt(total)+' 次（'+pct(n/total)+'）';
  const change=m.avgA?m.avgB/m.avgA-1:null;
  const trend=change===null?'':change===0?'持平':(change>0?'增加 ':'减少 ')+pct(Math.abs(change));
  const thin=m.groups.some(g=>Math.min(g.a.n,g.b.n)<10);
  const row=g=>`<tr>
    <td><strong title="${esc(projectName(g.project))}">${esc(projectName(g.project))}</strong>
      <small><span title="${esc(g.model)}">${esc(displayModel(g.model))}</span> · ${typeName(g)}</small></td>
    <td>${fmt(g.a.avg)}<small>${fmt(g.a.n)} 次</small></td>
    <td>${fmt(g.b.avg)}<small>${fmt(g.b.n)} 次</small></td>
    <td>${signed(g.impact)}</td></tr>`;
  panel.innerHTML=`<h3>按 A 组的调用构成复算</h3>
    <p>只比较项目、模型和角色相同的调用。A 组匹配 ${coverage(m.nA,stats.A.n)}，B 组匹配 ${coverage(m.nB,stats.B.n)}。</p>
    <p class="adjusted">每次平均写入 <strong>A ${fmt(m.avgA)}</strong> <strong>B ${fmt(m.avgB)}</strong> tokens${trend?'，'+trend:''}。</p>
    <table class="matchTable"><thead><tr><th>项目与角色</th><th>A 单次</th><th>B 单次</th><th>均值影响</th></tr></thead>
      <tbody>${m.groups.slice(0,limit).map(row).join('')}</tbody></table>
    <p>${m.groups.length>limit?'显示 '+fmt(m.groups.length)+' 种组合中影响最大的 '+limit+' 种。':''}均值影响 = 该组合单次写入差 × 它在 A 组匹配调用中的占比。任务内容仍可能不同。${thin?'部分组合不足 10 次，仅供参考。':''}</p>`;
}
on('match',()=>{
  $('match').setAttribute('aria-expanded',$('matched').hidden?'true':'false');
  renderMatch();
});
function graph(){
  const el=$('graph'), width=el.clientWidth, height=el.clientHeight;
  if(!width||!height)return;
  const {count,points:[A,B]}=comparison;
  const focused=el.querySelector('.hit')===document.activeElement;
  if(!A.length&&!B.length){el.innerHTML='<p>没有可绘制的记录</p>';$('caption').textContent='';return}
  const high=Math.max(1,...[...A,...B].map(s=>s.value));
  const power=10**Math.floor(Math.log10(high/4)), step=[1,1.25,1.5,2,2.5,3,4,5,6,7.5,8,10].find(v=>v*power>=high/4)*power;
  const mx=Math.max(4,4*step);
  const ticks=Array.from({length:5},(_,i)=>axisValue(mx*i/4));
  const left=Math.max(44,...ticks.map(t=>String(t).length*7+12)), right=width-16, top=16, bottom=height-25;
  const x=i=>count>1?left+i/(count-1)*(right-left):(right+left)/2;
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
    const coords=points.map((p,i)=>[x(i),y(p.value)]);
    let d=`M${coords[0].join(' ')}`;
    for(let i=1;i<coords.length;i++){
      const [a,b]=coords[i-1],[c,e]=coords[i], tension=(c-a)*.32;
      d+=`C${a+tension},${b} ${c-tension},${e} ${c},${e}`;
    }
    const peak=points.reduce((best,p,i)=>p.value>points[best].value?i:best,0);
    return (main?`<path d="${d}V${bottom}H${left}Z" fill="url(#ink)"/>`:'')+
      `<path d="${d}" fill="none" stroke="${main?'var(--accent)':'#8695aa'}" stroke-linejoin="round" stroke-linecap="round" stroke-width="${main?2.6:2}" ${main?'':'stroke-dasharray="5 5"'}/>`+
      (main||count===1?`<circle cx="${x(peak)}" cy="${y(points[peak].value)}" r="4.6" fill="${main?'var(--accent)':'#8695aa'}" stroke="white" stroke-width="2"/>`:'');
  };
  el.innerHTML=`<svg width="${width}" height="${height}" aria-hidden="true"><defs><linearGradient id="ink" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#27af92" stop-opacity=".32"/><stop offset="1" stop-color="#27af92" stop-opacity=".02"/></linearGradient></defs>
    ${lines.join('')}${draw(A,false)}${draw(B,true)}<g id="cursor"></g></svg>
    <div id="tip" hidden></div><button class="hit" aria-label="左右键选择分段，上下键选择 A 或 B，回车查看峰值调用"></button>`;
  $('caption').textContent=count===1?'单段均值 · 点击查看峰值调用':`按调用顺序等分为 ${count} 段 · 点击曲线查看分段峰值调用`;
  let idx=comparison.idx??0, series=comparison.series??(B.length?'B':'A');
  const hit=el.querySelector('.hit'), tip=$('tip');
  function show(i){
    idx=Math.max(0,Math.min(count-1,i));
    if(!tip.hidden&&idx===comparison.idx&&series===comparison.series)return;
    comparison.idx=idx;comparison.series=series;
    const px=x(idx);
    $('cursor').innerHTML=`<path stroke="#63788c" stroke-dasharray="3 3" d="M${px} ${top}V${bottom}"/>`+[A,B].map((c,j)=>c[idx]?`<circle cx="${px}" cy="${y(c[idx].value)}" fill="${j?'var(--accent)':'#8695aa'}" r="4" stroke="white" stroke-width="1.5"/>`:'').join('');
    tip.innerHTML='<strong>第 '+(idx+1)+' 段 · 平均写入</strong>'+[A,B].map((v,j)=>v[idx]?`<div>${series===(j?'B':'A')?'当前 ':''}${j?'B':'A'} · 第 ${v[idx].start+1}–${v[idx].end} 次 <b>${fmt(v[idx].value)}</b></div>`:'').join('');
    tip.hidden=false;
    tip.style.left=Math.max(0,Math.min(width-tip.offsetWidth,px>width/2?px-tip.offsetWidth-12:px+12))+'px';
    hit.setAttribute('aria-label',tip.innerText.replaceAll('\n','，')+'，左右键切换分段，上下键选择组别，回车查看该段峰值');
  }
  const hide=()=>{tip.hidden=true;$('cursor').innerHTML=''};
  hit.onpointermove=ev=>{
    const box=el.getBoundingClientRect();
    const segment=Math.max(0,Math.min(count-1,Math.round((ev.clientX-box.left-left)*(count-1)/(right-left))));
    const dy=ev.clientY-box.top;
    series=A[segment]&&(!B[segment]||Math.abs(dy-y(A[segment].value))<Math.abs(dy-y(B[segment].value)))?'A':'B';
    show(segment);
  };
  hit.onpointerleave=hide;hit.onblur=hide;
  hit.onfocus=()=>show(idx);
  hit.onkeydown=ev=>{
    if(ev.key==='ArrowUp'||ev.key==='ArrowDown'){
      ev.preventDefault();
      if(A[idx]&&B[idx])series=series==='A'?'B':'A';
      show(idx);
    }
    if(['ArrowLeft','ArrowRight','End','Home'].includes(ev.key)){
      ev.preventDefault();show(ev.key==='End'?count-1:ev.key==='Home'?0:idx+(ev.key==='ArrowLeft'?-1:1));
    }
  };
  hit.onclick=ev=>{
    if(ev.detail) hit.onpointermove(ev);
    detail((series==='A'?A:B)[idx].peak,series);
  };
  if(focused)hit.focus({preventScroll:true});
}
new ResizeObserver(()=>{if(db)graph()}).observe($('graph'));
const modal=$('panel');
function openPanel(title,body,wide=false){
  $('dialogTitle').textContent=title;
  $('panelbody').innerHTML=body;
  modal.classList.toggle('wide',wide);
  if(!modal.open)modal.showModal();
  $('panelbody').scrollTop=0;
}
const kv=rows=>`<dl>${rows.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
function detail(r,side){
  const incomplete=r.read===null||r.input===null;
  const evidence=t=>kv([
    ['本地时间',t.day.slice(0,4)+'/'+time(t)],['会话',typeName(t)+' #'+t.session],['客户端与模型',esc(t.version)+' · '+esc(t.model||'未知模型')],
    ['缓存写入',fmt(t.write)],['5 分钟 / 1 小时',fmt(t.short)+' / '+fmt(t.long)],['期限未标明',fmt(t.write-t.short-t.long)],['缓存读取',fmt(t.read)],
    ['新输入 / 输出',fmt(t.input)+' / '+fmt(t.output)],
    ['日志位置',esc(files[t.file])+' · 第 '+fmt(t.no)+' 行']
  ]);
  openPanel(`${side} 组 · ${incomplete?'输入信息不全':kinds[r.kind][0]}`,`<p>${incomplete?'读取或新输入计数缺失。已保留写入量，无法判断此次写入是否占总输入的一半。':kinds[r.kind][2]}</p>${evidence(r)}
    ${r.prev?`<details><summary>上一条调用 · 相隔 ${gap(r)}</summary><p>取自全部导入记录，可能在所选比较范围之外。</p>${evidence(r.prev)}</details>`:''}
    <button id="seeSession">按时间查看本组会话${icon('right')}</button>
    <p>文件名和行号仅用于本地核对。导出的报告不含这两项。</p>`);
  $('seeSession').onclick=()=>{modal.close();ledger.showSession(r,side)};
}
function guide(){
  openPanel('使用说明',`<h3>比较同一项目的两次运行</h3>
    <p>点击“导入日志”，选择 <code>~/.claude/projects/</code> 下一个项目目录，或多选 .jsonl 文件。Windows 通常在 <code>%USERPROFILE%\\.claude\\projects\\</code>。建议包含 subagents 目录。</p>
    <p>选 A 作为基准，B 作为对比。可按客户端版本、本地日期或自然周分组，只有一个版本和日期时会按时间顺序平分调用。周一为一周的第一天。</p>
    <h3>定位写入集中的会话</h3>
    <p>选择“会话排行”，按写入总量、单次峰值或大额次数排序。点击会话可按时间检查本组调用，再点击任意一条核对文件与行号。明细筛选不会改变上方对比和导出范围。</p>
    <h3>如何读图</h3>
    <p>两组按各自调用顺序等分，横轴表示进度。每点是该段的平均写入量，点击靠近某条线的位置查看该段的最大写入。键盘左右键切换分段，上下键切换 A、B 组，回车打开当前组的峰值调用。虚线代表 A 组，实线代表 B 组。</p>
    <h3>写入变化如何计算</h3>
    <p>以 A 组单次平均写入为基准。次数影响为 (B 次数 − A 次数) × A 均值，单次影响为 B 次数 × (B 均值 − A 均值)。两项相加等于总写入变化。横条长度按贡献的绝对值显示。</p>
    <p>“同类对比”只保留两组共有的项目、模型与角色组合，用 A 组各组合的调用占比重新计算 B 组均值。先看两组匹配率，覆盖较少时谨慎解读。</p>
    <p>缓存读取占比 = 缓存读取 ÷ (缓存读取 + 缓存写入 + 新输入)。缺少任一项时隐藏该组比例。Token 计数不等同于费用，变化可能来自任务差异。</p>
    <h3>哪些记录会被标出</h3>
    <p>大额写入指写入至少 20,000 tokens 且占全部输入至少一半。相同会话和模型下，相邻两次大额写入相隔不超过 60 秒标为连续，间隔达到 5 分钟标为长间隔。标记仅供复核，不能证明缓存过期、内容相同或多扣费。</p>
    <p>只统计 Claude Code 的 assistant 用量。优先按 message.id 去重，缺失时依次尝试 requestId、uuid、文件行号。有写入计数的快照优先，其次看输出量。点击标题旁的数据来源查看导入质量。</p>
    <button class="primary" data-act="pick">导入日志</button>`);
}
on('guide',guide);on('method',guide);on('formula',guide);
on('dataInfo',()=>{
  const q=db.quality;
  openPanel(isDemo?'示例数据':'本次导入',`<p>${isDemo?'以下是合成的 Claude Code 日志，包含三个版本及两组项目，可下载后重新导入测试。':'统计涵盖全部导入文件。关闭标签页或恢复示例会释放本次导入的数据。'}</p>`+
    kv([['JSONL 文件',fmt(q.files)],['非空行',fmt(q.lines)],['有效调用',fmt(db.rows.length)],['其中输入信息不全',fmt(q.incompleteInput)],['缺少写入计数，已排除',fmt(q.missingWrite)],['合并的重复行',fmt(q.duplicates)],['其中用量冲突',fmt(q.conflict)],['缺少消息及请求 ID 的行',fmt(q.missingID)],['忽略的非用量行',fmt(q.ignored)],['损坏或无效的行',fmt(q.bad)]])+
    `<p>不支持导出的聊天文本、其他工具的日志或整个账单。缺失用量的记录无法计入，缺少 ID 时可能重复统计。超过 12,582,912 个 UTF-16 码元的单行会跳过。</p>
    <button data-act="sample">${icon('download')}下载示例 JSONL</button>
    ${isDemo?'':'<button data-act="reset">清除并恢复示例</button>'}`);
});
function loader(message=''){
  openPanel('导入 Claude Code 日志',`
    ${message?`<div role="alert">${esc(message)}</div>`:''}
    <p>选择 <code>~/.claude/projects/</code> 下的项目文件夹，或多选其中的 JSONL 文件。包含子代理日志时，角色对比会更完整。</p>
    <div id="drop">${icon('upload')}<strong>拖放 .jsonl 文件到这里</strong>
      <div class="actions"><button class="primary" data-act="files">选择文件</button><button data-act="folder">选择文件夹</button></div></div>
    <p>文件只在本机读取。成功后替换当前数据，若导入失败则保留原结果。支持 UTF-8 格式的 .jsonl 和 .ndjson。</p>
    <button class="plain" data-act="sample">${icon('download')}下载示例文件试用</button>`);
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
  if (!sources.length)return loader('未找到 .jsonl 或 .ndjson 文件，请选择 Claude Code 项目日志。');
  stop();
  const token=job,total=sources.reduce((n,f)=>n+f.size,0);
  openPanel('正在本机读取',`<p id="progress">将分析 ${fmt(sources.length)} 个文件…</p><progress aria-labelledby="progress" max="${total||1}" value="0"></progress><button data-act="stop">取消导入</button>`);
  const progress=(n,bytes)=>{
    if(token!==job||!modal.open)return;
    $('progress').textContent=n===sources.length?'正在合并调用并计算统计量…':
      `已读取 ${pct(bytes/(total||1))} · 完成 ${fmt(n)} / ${fmt(sources.length)} 个文件`;
    $('panelbody').querySelector('progress').value=bytes;
  };
  const done=data=>{
    if(token!==job||!modal.open)return;
    stop();
    if(!data.rows.length)return loader(`没有可分析的 Claude Code 调用。缺少写入计数 ${data.quality.missingWrite} 次，非用量记录 ${data.quality.ignored} 条，损坏或无效记录 ${data.quality.bad} 条。请检查日志格式。`);
    start(data,sources.map(f=>f.webkitRelativePath||f.name),false);modal.close();
    toast(`已导入 ${fmt(data.rows.length)} 次调用，合并 ${fmt(data.quality.duplicates)} 条重复记录`);
  };
  const fail=()=>{if(token===job&&modal.open){stop();loader('读取失败，请检查文件是否可访问，或分批选择较小的日志。')}};
  const fallback=()=>{
    if(token!==job||controller||!modal.open)return;
    worker?.terminate();worker=null;
    controller=new AbortController();
    E.parse(sources,progress,controller.signal).then(done,fail);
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
      else done(E.unpack(data.payload));
    };
    worker.onerror=e=>{e.preventDefault();if(token===job)fallback()};
    worker.postMessage(sources);
  }catch{fallback()}
  finally{if(url)URL.revokeObjectURL(url)}
}
function demo(){
  clearTimeout(toastTimer);$('toast').hidden=true;
  const rd=E.reader();
  sampleText().split('\n').forEach((s,i)=>rd.add(s,'cachediff-sample.jsonl',i+1,0));
  rd.quality.files=1;start(rd.finish(),['cachediff-sample.jsonl'],true);
}
on('import',()=>loader());
on('reset',demo);
on('close',()=>{stop();modal.close()});
on('panel',stop,'cancel');
on('panel',()=>{
  if(modal.open)return;
  stop();$('panelbody').replaceChildren();
},'close');
on('panel',e=>{if(e.target===modal){
  const r=modal.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom){stop();modal.close()}
}});
for(const name of ['files','folder'])on(name,e=>{const list=[...e.target.files];e.target.value='';if(list.length)loadFiles(list)},'change');
function download(content,name){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([content],{type:'text/plain;charset=utf-8'}));
  a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
function report(){
  const q=db.quality;
  const projects=new Set(),models=new Set();
  const topRows={A:[],B:[]};
  // Keep only the ten largest flagged calls per group. Never include the
  // project/model keys, paths, local session numbers or absolute dates.
  for(const side of ['A','B']){
    const top=topRows[side];
    for(const r of sets[side]){
      projects.add(r.project);
      if(r.model)models.add(r.model);
      if(!r.large || (top.length===10&&r.write<=top[9].write))continue;
      const index=top.findIndex(x=>x.write<r.write);
      top.splice(index===-1?top.length:index,0,r);
      if(top.length>10)top.pop();
    }
  }
  const safeLabel=k=>{
    const label=groupLabels[+$(k).value];
    if($('mode').value==='half')return +$(k).value?'second half':'first half';
    if($('mode').value==='day')return 'local day (redacted)';
    if($('mode').value==='week')return 'local week (Mon–Sun, dates redacted)';
    return /^v?\d{1,4}\.\d{1,4}\.\d{1,5}$/.test(label)?'CLI '+label:'CLI (redacted)';
  };
  const lines=['# CacheDiff · Claude Code cache-write comparison', '',
    isDemo||q.sample?'**SYNTHETIC DEMO · 合成示例，请勿当作真实工单**':'**Local transcript analysis · 本地日志复盘**',
    '',`A = ${safeLabel('a')} · B = ${safeLabel('b')}`,
    `Scope: ${projects.size} project group(s), ${models.size} known model(s). Both main and subagent calls included when available.`,
    '','| Metric | A | B |','| --- | ---: | ---: |'];
  for(const [field,k] of [['n','Calls / 调用'],['write','Cache write / 写入'],['avg','Write per call / 单次写入'],['read','Cache read / 读取'],['input','Uncached input / 新输入'],['output','Output / 输出'],['short','5m writes'],['long','1h writes'],['subN','Subagent calls'],['subWrite','Subagent writes / 子代理写入'],['flags','Large writes / 大额写入']]){
    lines.push(`| ${k} | ${fmt(stats.A[field])} | ${fmt(stats.B[field])} |`);
  }
  lines.push(`| Sessions / 会话 | ${fmt(stats.A.sessions)} | ${fmt(stats.B.sessions)} |`,
    `| Largest session share of writes / 单个会话最高写入占比 | ${pct(stats.A.topShare)} | ${pct(stats.B.topShare)} |`,
    `| Cache read share / 读取占比 | ${pct(stats.A.fraction)} | ${pct(stats.B.fraction)} |`,
    '','## B − A');
  if(diff) lines.push(`- Net writes / 总变化 ${signed(diff.total)} tokens`,
    `- Call volume / 次数影响 ${signed(diff.amount)} tokens (change in calls × A mean)`,
    `- Intensity / 单次影响 ${signed(diff.intensity)} tokens (B calls × change in mean)`,
    `- Split by role / 按角色分解 · main ${signed(diff.main)}, subagents ${signed(diff.sub)}`);
  else lines.push('Insufficient data for a comparison.');
  if(diff){
    const m=matched();
    lines.push('','## Like-for-like comparison / 同类对比',
      `Matched calls / 匹配调用 · A ${fmt(m.nA)} / ${fmt(stats.A.n)}, B ${fmt(m.nB)} / ${fmt(stats.B.n)}.`);
    if(m.nA){
      lines.push(`Writes per call / 每次平均写入 · A ${fmt(m.avgA)}, B ${fmt(m.avgB)} tokens using A's matched call mix.`,
        'Only shared project, model and role combinations with known identifiers are included. Tasks may still differ.');
      if(m.groups.some(g=>Math.min(g.a.n,g.b.n)<10))lines.push('At least one matched combination has fewer than 10 calls in one group.');
    }else lines.push('No shared combination with known project and model in the same role.');
  }
  for(const s of ['B','A']){
    const top=topRows[s];
    if(!top.length)continue;
    lines.push('',`## ${s} · Largest flagged writes (up to 10)`,'','| Role | Pattern | Gap (s) | Prior write | Write | Read | 5m / 1h writes |','| --- | --- | ---: | ---: | ---: | ---: | ---: |');
    for(const r of top)lines.push(`| ${r.sub?'subagent':'main'} | ${r.kind} | ${r.gap??'—'} | ${fmt(r.prev?.write)} | ${fmt(r.write)} | ${fmt(r.read)} | ${fmt(r.short)} / ${fmt(r.long)} |`);
  }
  lines.push('','## Checks / 核对范围',`Files ${q.files}, duplicate rows merged ${q.duplicates}, conflicting snapshots ${q.conflict}, missing message and request IDs ${q.missingID}, invalid ${q.bad}, ignored ${q.ignored} (entire import).`,
    `Missing write count (excluded): ${q.missingWrite}. Missing read or uncached input (kept, ineligible for flags): ${q.incompleteInput}. Counts cover the entire import. A dash indicates unavailable data.`,
    'Deduplicated by message ID, then request ID, UUID or file line. A large write is ≥20,000 tokens and ≥50% of total input. Pair = consecutive large writes within 60s. Idle = gap ≥300s. First = first observed. Switch = model changed. Burst = other large write.',
    'Gap = prior call missing a write count. Unknown = missing model information. Prior calls are from the same observed session across the full import. The 5m and 1h columns include only explicitly logged durations.','',
    'Can you check the request mix and cache behavior against a matched run? These observations do not prove a cache miss, a client regression or a billing error.',
    '请用同一项目、模型和相近任务复测。写入量无法换算订阅额度或账单。');
  if(Math.min(stats.A.n,stats.B.n)<10)lines.push('Small sample: fewer than 10 calls in at least one group.');
  return lines.join('\n')+'\n';
}
on('export',()=>{
  openPanel('导出脱敏报告',`<p>包含 A、B 两组统计、同类对比与各组最大的 10 条标记记录。明细区的角色和会话筛选不影响报告。保留常规版本号、间隔和用量，省略项目名、路径、时间戳、会话 ID、模型名及对话。分享前请检查预览。</p>
    <textarea id="preview" aria-label="报告预览" readonly spellcheck="false"></textarea>
    <div class="actions"><button data-act="copy">复制报告</button><button class="primary" data-act="save">${icon('download')}下载 Markdown</button></div>`,true);
  $('preview').value=report();
});
on('panelbody',async e=>{
  const act=e.target.closest('[data-act]')?.dataset.act;
  if(act==='files'||act==='folder')$(act).click();
  if(act==='sample')download(sampleText(),'cachediff-sample.jsonl');
  if(act==='stop'){stop();modal.close()}
  if(act==='reset'){modal.close();demo()}
  if(act==='pick')loader();
  if(act==='save')download($('preview').value,isDemo||db.quality.sample?'cachediff-demo.md':'cachediff-report.md');
  if(act==='copy'){
    const area=$('preview');area.select();
    try{await navigator.clipboard.writeText(area.value);e.target.closest('button').textContent='已复制'}
    catch{e.target.closest('button').textContent=document.execCommand('copy')?'已复制':'已选中，请手动复制'}
  }
});
