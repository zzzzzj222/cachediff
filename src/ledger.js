'use strict';
// The table owns its filters. None of them change the comparison or report.
const ledger=(()=>{
  const size=8;
  const defaults=()=>({sort:'write',order:-1,page:0});
  let tab, calls, ranking, session, activeRows, cache;
  const state=()=>tab==='sessions'?ranking:calls;
  const sessionName=r=>typeName(r)+' #'+String(r.session).padStart(2,'0');
  const roleEl=$('role'),sideEl=$('side');
  const focusTab=()=>{
    $('tabs').querySelector('[aria-pressed=true]').focus({preventScroll:true});
    $('tabs').scrollIntoView({block:'start'});
  };
  function reset(){
    tab='marked';calls=defaults();ranking=defaults();session=null;
    sideEl.value='B';roleEl.value='all';
    cache=new WeakMap();
  }
  function compare(){
    if(savedBaseline)sideEl.value='B';
    else if(!stats[sideEl.value].n)sideEl.value=stats.B.n?'B':'A';
    if(session)calls=defaults();
    session=null;
    ranking.page=calls.page=0;
    table();
  }
  function showRole(side,sub){
    sideEl.value=side;roleEl.value=sub?'sub':'core';
    tab='all';calls=defaults();ranking=defaults();session=null;
    table();focusTab();
  }
  function showSession(r,side){
    if(sideEl.value!==side || (roleEl.value!=='all' && r.sub!==(roleEl.value==='sub'))){
      sideEl.value=side;
      roleEl.value='all';
      ranking=defaults();
    }
    session={session:r.session,sub:r.sub,anchor:r.no!=null?r:null};
    calls={sort:'time',order:1,page:0};
    tab='all';
    table(session.anchor);
    const anchor=$('records').querySelector('[aria-current=true]');
    if(anchor){
      anchor.focus({preventScroll:true});
      anchor.scrollIntoView({block:'center'});
    }else focusTab();
  }
  function selectTab(next){
    if(next==='sessions'){
      if(session)calls=defaults();
      session=null;
    }else if(tab!==next)calls.page=0;
    tab=next;table();
  }
  function setSort(key,order){
    const current=state();
    current.order=order??(current.sort===key?-current.order:-1);
    current.sort=key;current.page=0;table();
  }

  // Cache at most one role and one selected session per live comparison group.
  // Paging only slices the existing ordered view. Never sort the timeline in place.
  function viewFor(rows,role){
    let scope=cache.get(rows);
    if(!scope || scope.role!==role){
      const all=role==='all'?rows:rows.filter(r=>r.sub===(role==='sub'));
      const count=role==='all'?stats[sideEl.value].sessions:new Set(all.map(r=>r.session)).size;
      scope={all,marked:all.filter(r=>r.large),count,role};
      cache.set(rows,scope);
    }
    let source=scope;
    if(session){
      if(scope.focus?.id!==session.session){
        const all=scope.all.filter(r=>r.session===session.session);
        scope.focus={id:session.session,all,marked:all.filter(r=>r.large)};
      }
      source=scope.focus;
    }
    if(tab==='sessions')scope.sessions??=E.sessionStats(scope.all);
    const {sort,order}=state();
    // A timeline visit or tab switch should not re-sort the previous tab.
    // Keep only its last order, dropping the views when this scope is released.
    const orders=source.orders??={};
    let view=orders[tab]?.view;
    if(!view||orders[tab].sort!==sort||orders[tab].order!==order){
      view=source[tab].slice();
      if(sort==='time'&&tab!=='sessions'){
        if(order===-1)view.reverse();
      }else if(sort==='write')view.sort((a,b)=>(a.write-b.write)*order||b.time-a.time);
      else if(sort==='read')view.sort((a,b)=>{
        if((a.read===null)!==(b.read===null))return a.read===null?1:-1;
        return (a.read-b.read)*order||b.time-a.time;
      });
      else view.sort((a,b)=>(a[sort]-b[sort])*order||b.time-a.time);
      orders[tab]={view,sort,order};
    }
    return {view,counts:{marked:source.marked.length,all:source.all.length,sessions:scope.count}};
  }
  function head(k,label){
    const {sort,order}=state();
    const direction=sort!==k?'none':order===-1?'descending':'ascending';
    return `<th aria-sort="${direction}"><button data-sort="${k}">${label}${sort===k?icon(order<0?'down':'up'):''}</button></th>`;
  }
  function callLine(r,i){
    const title=r.read===null||r.input===null?L('输入信息不全','Partial inputs'):kinds[r.kind][0];
    const name=`${title} · ${sessionName(r)} · ${time(r)} · ${L('写入','Writes')} ${fmt(r.write)}`;
    return `<tr data-index="${i}">
      <td><button class="link ${r.kind}" data-row="${i}" aria-label="${name}" ${r===session?.anchor?'aria-current="true"':''}>${icon(kinds[r.kind][1])}${title}</button></td>
      <td class="timing">${time(r)}</td>
      <td class="agent"><span>${icon(r.sub?'sub':'core')}${typeName(r)} <small>#${String(r.session).padStart(2,'0')}</small></span></td>
      <td class="model">${esc(displayModel(r.model))}</td>
      <td class="duration">${gap(r)}</td>
      <td class="number"><span>${fmt(r.write)}</span></td>
      <td class="number">${fmt(r.read)}</td><td>${icon('right')}</td></tr>`;
  }
  function sessionLine(r,i){
    const last=time({day:E.day(r.time),time:r.time});
    const title=L(`查看${sessionName(r)}的调用`,`Show calls for ${sessionName(r)}`);
    return `<tr data-index="${i}">
      <td><button class="link" data-session="${i}" aria-label="${title}">${icon(r.sub?'sub':'core')}${sessionName(r)}</button></td>
      <td class="timing">${last}</td>
      <td class="callCount">${callCount(r.n)}<span class="narrowMeta">${L(' · 占 ',' · ')}${pct(r.share)}</span></td>
      <td>${fmt(r.flags)}</td>
      <td>${fmt(r.peak)}</td>
      <td class="number"><span>${fmt(r.write)}</span></td>
      <td><span class="share"><i><b style="width:${(r.share??0)*100}%"></b></i>${pct(r.share)}</span></td>
      <td>${icon('right')}</td></tr>`;
  }
  function compactOptions(type){
    const columns=type==='sessions'?
      {write:L('写入','Writes'),n:L('次数','Calls'),flags:L('大额','Large'),peak:L('峰值','Peak'),time:L('时间','Time')}:
      {write:L('写入','Writes'),read:L('读取','Reads'),time:L('时间','Time')};
    return Object.entries(columns).flatMap(([k,label])=>{
      const latest=k==='time';
      return [[k+'-1',L(label+'降序',latest?'Newest':label+' · High first')],
        [k+'1',L(label+'升序',latest?'Oldest':label+' · Low first')]];
    });
  }
  function table(anchor){
    const isRank=tab==='sessions', {view,counts}=viewFor(sets[sideEl.value],roleEl.value);
    const current=state(), n=view.length;
    if(anchor)current.page=Math.max(0,Math.floor(view.indexOf(anchor)/size));
    current.page=Math.min(current.page,Math.max(0,Math.ceil(n/size)-1));
    const {page,sort,order}=current;
    activeRows=view.slice(page*size,page*size+size);
    for(const t of $('tabs').querySelectorAll('button')){
      t.setAttribute('aria-pressed',t.dataset.tab===tab);
      t.querySelector('span').textContent=fmt(counts[t.dataset.tab]);
    }
    const type=isRank?'sessions':'calls',compact=$('compactSort');
    if(compact.dataset.type!==type){
      compact.dataset.type=type;
      setOptions(compact,compactOptions(type));
    }
    compact.value=sort+order;compact.disabled=!n;
    $('sessionScope').hidden=!session;
    $('sessionScope').innerHTML=session?`<span><strong>${sessionName(session)}</strong> · ${groupName(sideEl.value)}</span><button class="plain" id="backSessions">${icon('left')}${L('会话排行','Sessions')}</button>`:'';
    const role=`<th>${L('角色 / 会话','Role / session')}</th>`, writes=head('write',L('写入 tokens','Writes'));
    const headers=isRank?
      `${role}${head('time',L('最后调用','Last call'))}${head('n',L('调用次数','Calls'))}${head('flags',L('大额写入','Large writes'))}${head('peak',L('单次峰值','Peak'))}${writes}<th>${L('写入占比','Share')}</th>`:
      `<th>${L('调用特征','Pattern')}</th>${head('time',L('本地时间','Local time'))}${role}<th>${L('模型','Model')}</th><th>${L('距上次调用','Time since last')}</th>${writes}${head('read',L('读取 tokens','Reads'))}`;
    const empty=counts.all?L('没有达到阈值的大额写入。','No calls reached the large-write threshold. ')+
      `<button id="toAll" class="plain">${L('查看全部调用','View all calls')}</button>`:
      L('此筛选范围内没有调用，请试试其他角色或组别。','No calls match this selection. Try another role or group.');
    $('records').innerHTML=n?`<table class="records ${type}" data-order-by="${sort}"><thead><tr>${headers}<th><span class="sr">${L('查看详情','Details')}</span></th></tr></thead><tbody>${activeRows.map(isRank?sessionLine:callLine).join('')}</tbody></table>`:
      `<div class="empty">${empty}</div>`;
    const unit=isRank?L('个会话',n===1?'session':'sessions'):L('条',n===1?'call':'calls');
    $('pager').innerHTML=`<span role="status">${n?`${page*size+1}–${page*size+activeRows.length} / `:''}${fmt(n)} ${unit}</span>
      ${tab==='marked'?`<button id="rules" class="plain">${L('大额写入规则','Flag rules')}</button>`:''}
      ${isRank?`<small>${L('占比按所选组别和角色计算','Share of writes within this group and role')}</small>`:''}
      ${n>size?`<button id="prev" aria-label="${L('上一页','Previous page')}" ${!page?'disabled':''}>${icon('left')}</button><button id="next" aria-label="${L('下一页','Next page')}" ${(page+1)*size>=n?'disabled':''}>${icon('right')}</button>`:''}`;
  }
  function relabel(){
    delete $('compactSort').dataset.type;
    table();
  }
  on('tabs',e=>{
    const button=e.target.closest('button');
    if(button)selectTab(button.dataset.tab);
  });
  for(const key of ['role','side'])on(key,()=>{
    if(session)calls=defaults();
    session=null;ranking.page=calls.page=0;table();
  },'change');
  on('compactSort',e=>{
    const [,key,order]=/^([a-z]+)(-?1)$/.exec(e.target.value);
    setSort(key,+order);
  },'change');
  on('sessionScope',e=>{
    if(!e.target.closest('#backSessions'))return;
    const id=session.session;
    selectTab('sessions');
    const i=activeRows.findIndex(r=>r.session===id);
    if(i>=0)$('records').querySelector(`[data-session="${i}"]`).focus();
    else focusTab();
  });
  on('records',e=>{
    const row=e.target.closest('tr[data-index]'),header=e.target.closest('[data-sort]');
    if(row){
      const r=activeRows[row.dataset.index];
      if(tab==='sessions')showSession(r,sideEl.value);
      else detail(r,sideEl.value);
    }
    if(header){
      setSort(header.dataset.sort);
      $('records').querySelector(`[data-sort="${state().sort}"]`).focus();
    }
    if(e.target.id==='toAll'){selectTab('all');focusTab()}
  });
  on('pager',e=>{
    const id=e.target.closest('button')?.id;
    if(id==='rules')guide('rules');
    if(id==='prev'||id==='next'){
      state().page+=id==='prev'?-1:1;table();
      ($(id).disabled?$(id==='prev'?'next':'prev'):$(id)).focus({preventScroll:true});
      $('tabs').scrollIntoView({block:'nearest'});
    }
  });
  return {reset,compare,showRole,showSession,relabel};
})();
