'use strict';
// Exact usage matches with a weak identity are review candidates, not proof.
// Keep the decision local to this import. Files on disk are never changed.
const copies=(()=>{
  let original,excluded;
  function init(){
    original=db.quality.suspects.length?db.rows:null;
    excluded=null;
  }
  const unresolved=()=>!!original&&excluded===null;
  function render(){
    $('copyReview').hidden=!original;
    if(!original){
      $('copySummary').textContent='';
      return;
    }
    const n=fmt(db.quality.suspects.length);
    const state=unresolved()?L('暂时计入用量，核对后再显示差额和导出。','Included provisionally. Review before comparing or exporting.'):
      excluded.size?L(`已排除 ${fmt(excluded.size)} 条。仅影响本次分析。`,`Excluded ${fmt(excluded.size)} for this analysis only.`):
      L('已全部保留。仅影响本次分析。','Kept all copies for this analysis.');
    $('copySummary').textContent=L(`发现 ${n} 条疑似副本。`,`Suspected copies in this import: ${n}. `)+state;
    $('reviewCopies').textContent=unresolved()?L('核对副本','Review copies'):L('更改选择','Change selection');
  }
  function selectedRows(omit){
    if(!omit.size)return original;
    // Preserve a missing-meter break even if its first following row is omitted.
    const rows=[],interrupted=new Set();
    for(let i=0;i<original.length;i++){
      const r=original[i];
      if(omit.has(i)){
        if(r.afterMissing)interrupted.add(r.session);
      }else rows.push(interrupted.delete(r.session)?{...r,afterMissing:true}:r);
    }
    return rows;
  }
  function difference(rows){
    const sum=records=>records.length?records.reduce((n,r)=>n+r.write,0):null;
    const current=filtered(rows);
    const total=k=>sum(rowsFor(comparison.mode,groupLabels[+$(k).value],current));
    const a=savedBaseline?stats.A.write:total('a');
    const b=savedBaseline?sum(currentRows(current)):total('b');
    return signed(a==null||b==null?null:b-a);
  }
  function apply(omit){
    excluded=omit;
    db.rows=E.annotate(selectedRows(omit));
    // Every candidate matches the project, model, version and time of a
    // surviving call. Keep the selection, invalidate all derived views.
    db.fullPair=db.fullRange=db.mixes=null;
    ledger.reset();
    resetGroups();
    modal.close();
    $('reviewCopies').focus();
  }
  on('reviewCopies',()=>{
    const candidates=db.quality.suspects;
    const all=()=>new Set(candidates.map(c=>c.index));
    let omit=excluded===null?all():new Set(excluded);
    const pendingScope=comparison.review;
    const kept=pendingScope?null:difference(original);
    const size=5;
    let page=0;
    openPanel(L('核对疑似副本','Review suspected copies'),`
      <p>${L('以下记录缺少消息 ID 和行 ID，但与另一条记录的会话、请求、时间和用量一致。同一请求可能有多次调用，请核对本机文件后再决定。原文件不会改变。',
        'These rows lack message and row IDs but match another call’s session, request, timestamp and usage. A request may produce several calls. Check the files before deciding. The originals stay unchanged.')}</p>
      <div id="copyDelta" role="status"></div>
      <div class="copyPages" ${candidates.length<2?'hidden':''}>
        <span>${L('勾选要排除的记录','Select rows to exclude')}</span>
        <button class="plain" id="toggleCopies"></button>
      </div>
      <div id="copyList"></div>
      <div class="copyPages" ${candidates.length<=size?'hidden':''}>
        <button id="copiesPrev">${L('上一页','Previous')}</button><span id="copyPage"></span><button id="copiesNext">${L('下一页','Next')}</button>
      </div>
      <div class="actions"><button id="keepCopies">${L('全部保留','Keep all')}</button>
      <button class="primary" id="excludeCopies"></button></div>`);
    const location=r=>esc(files[r.file])+L(' · 第 '+fmt(r.no)+' 行',' · Line '+fmt(r.no));
    const summarize=()=>{
      const count=fmt(omit.size);
      $('toggleCopies').textContent=omit.size===candidates.length?L('清空选择','Clear selection'):L('全部勾选','Select all');
      $('excludeCopies').disabled=!omit.size;
      $('excludeCopies').textContent=L(`排除勾选的 ${count} 条`,`Exclude selected (${count})`);
      if(pendingScope){
        $('copyDelta').textContent=L('请在核对副本后确认 B 组范围。','Confirm the B range after reviewing copies.');
        return;
      }
      const preview=omit.size?difference(selectedRows(omit)):kept;
      $('copyDelta').innerHTML=`<strong>${L('当前总差额','Net writes')} · B − A (tokens)</strong>
        <div>${L('全部保留','Keep all')} <b>${kept}</b></div>
        <div>${L('排除勾选项','Exclude selected')} <b>${preview}</b></div>`;
    };
    const show=()=>{
      const start=page*size;
      $('copyList').innerHTML=candidates.slice(start,start+size).map(({index,source})=>`
        <label><input type="checkbox" value="${index}" ${omit.has(index)?'checked':''}>
        <span><strong>${L('疑似副本','Possible copy')} · ${fmt(source.write)} tokens</strong>
          <span>${location(original[index])}</span>
          <small>${L('对照记录','Matching record')} · ${location(source)}</small></span></label>`).join('');
      $('copiesPrev').disabled=!page;
      $('copiesNext').disabled=start+size>=candidates.length;
      $('copyPage').textContent=fmt(page+1)+' / '+fmt(Math.ceil(candidates.length/size));
    };
    $('copyList').onchange=e=>{
      const i=+e.target.value;
      if(e.target.checked)omit.add(i);
      else omit.delete(i);
      summarize();
    };
    const move=dir=>{page+=dir;show();$('copyList').querySelector('input').focus()};
    $('toggleCopies').onclick=()=>{
      omit=omit.size===candidates.length?new Set():all();
      show();summarize();
    };
    $('copiesPrev').onclick=()=>move(-1);
    $('copiesNext').onclick=()=>move(1);
    $('excludeCopies').onclick=()=>apply(omit);
    $('keepCopies').onclick=()=>apply(new Set());
    show();summarize();
  });
  return {init,render,unresolved,get removed(){return excluded?.size??0}};
})();
