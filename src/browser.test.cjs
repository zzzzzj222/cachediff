'use strict';
// Node 22+ with Playwright. Build CacheDiff.html first, then run node --test browser.test.cjs.
// CACHEDIFF_HTML and CHROMIUM_PATH can override the HTML and Chromium executable locations.
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {existsSync} = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const playwright = require('playwright');
const engine = process.env.PW_ENGINE || 'chromium';
assert(['chromium','webkit','firefox'].includes(engine));

const html = process.env.CACHEDIFF_HTML || [
  'CacheDiff.html',path.join(__dirname,'CacheDiff.html'),path.join(__dirname,'../CacheDiff.html')
].find(existsSync);
let browser;
before(async () => {
  assert(html && existsSync(html),'请先运行构建脚本，或用 CACHEDIFF_HTML 指向生成的 CacheDiff.html');
  browser=await playwright[engine].launch({executablePath:process.env.PW_EXECUTABLE || (engine==='chromium' ? process.env.CHROMIUM_PATH : undefined)});
});
after(async () => { await browser?.close(); });

async function visit(t, options={}) {
  const context=await browser.newContext({
    viewport:{width:1280,height:900},timezoneId:'UTC',acceptDownloads:true,offline:true,...options
  });
  const errors=[], network=[];
  t.after(async () => {
    await context.close();
    assert.deepEqual(network,[],'存在意外网络请求');
    assert.deepEqual(errors,[],'浏览器内发生错误');
  });
  context.on('request',request=>{
    if (/^(https?|wss?|ftp):/i.test(request.url())) network.push(request.url());
  });
  await context.route(/^https?:/i,route=>route.abort());
  const page=await context.newPage();
  page.setDefaultTimeout(6000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('websocket',socket=>network.push(socket.url()));
  page.on('dialog',async d=>{errors.push(d.message());await d.dismiss()});
  await page.addInitScript(()=>{
    window.__probe=0;
    window.__blocked=[];
    document.addEventListener('securitypolicyviolation',e=>{
      window.__blocked.push([e.violatedDirective,e.blockedURI]);
    });
  });
  await page.goto(pathToFileURL(path.resolve(html)).href);
  await page.locator('#graph svg').waitFor();
  assert.equal(new URL(page.url()).protocol,'file:');
  return page;
}

async function assertClean(page){
  assert.deepEqual(await page.evaluate(()=>[window.__probe,window.__blocked]),[0,[]]);
  assert.equal(await page.locator('[onload], [onerror]').count(),0);
  assert.equal(await page.locator('script[src],link[rel=stylesheet]').count(),0);
}
async function download(page,selector) {
  const [file]=await Promise.all([page.waitForEvent('download'),page.locator(selector).click()]);
  const chunks=[];
  for await(const chunk of await file.createReadStream())chunks.push(chunk);
  assert.equal(await file.failure(),null);
  return {name:file.suggestedFilename(),buffer:Buffer.concat(chunks)};
}
async function upload(page, files, success=true){
  await page.locator('#import').click();
  const [picker]=await Promise.all([
    page.waitForEvent('filechooser'),page.locator('[data-act=files]').click()
  ]);
  assert(picker.isMultiple());
  await picker.setFiles(files);
  await page.locator(success?'#panel':'#panel [role=alert]').waitFor({state:success?'hidden':'visible'});
}
const payload=(name,lines)=>({name,mimeType:'application/x-ndjson',buffer:Buffer.from(lines.join('\n'))});
const injection='<svg onload="window.__probe=1">';
const record=(id,offset,n,v='1.2.3',sub=false)=>JSON.stringify({
  type:'assistant',sessionId:'secret-session',requestId:'secret-request-'+id,uuid:'secret-uuid-'+id,
  cwd:'/private/secret-project'+injection,version:v,
  timestamp:new Date(Date.UTC(2026,10,30,6,7,offset)).toISOString(),
  isSidechain:sub,agentId:sub?'secret-agent':undefined,
  message:{id:'secret-message-'+id,model:'secret-model'+injection,
    content:[{type:'text',text:'secret-prompt'+injection},{type:'tool_use',input:{file_path:'secret-file'}}],
    usage:{input_tokens:19,output_tokens:45,cache_creation_input_tokens:n,cache_read_input_tokens:12,
      cache_creation:{ephemeral_5m_input_tokens:sub?n:0,ephemeral_1h_input_tokens:sub?0:n}}}
});

test('离线示例可查看、切换日期和版本、交换组别、定位曲线峰值、翻页和筛选',async t=>{
  const page=await visit(t), q=s=>page.locator(s);
  assert.match(await q('#dataInfo').innerText(),/示例/);
  assert.equal(await q('#sampleMark').innerText(),'合成示例');
  assert(await q('#sampleMark').isVisible());
  assert.equal(await q('#mode').inputValue(),'version');
  const [a,b]=await Promise.all(['#a','#b'].map(s=>q(s).inputValue()));
  assert.notEqual(a,b);
  const baseline=await q('#decomp .total').innerText();
  await q('#swap').click();
  assert.equal(await q('#a').inputValue(),b);
  assert.equal(await q('#b').inputValue(),a);
  assert.notEqual(await q('#decomp .total').innerText(),baseline);
  await q('#a').selectOption(a);
  assert.notEqual(await q('#a').inputValue(),await q('#b').inputValue());
  await q('#mode').selectOption('day');
  assert.match(await q('#a option:checked').innerText(),/^\d{4}-\d{2}-\d{2}$/);
  await q('#mode').selectOption('half');
  assert.match(await q('#notice').innerText(),/平分/);
  await q('#mode').selectOption('version');
  await q('#graph .hit').press('Home');
  await q('#graph .hit').press('ArrowRight');
  assert.match(await q('#tip').innerText(),/第 2 段/);
  await q('#graph .hit').press('Enter');
  assert.match(await q('#dialogTitle').innerText(),/B 组/);
  assert.match(await q('#panelbody').innerText(),/cachediff-sample\.jsonl/);
  await page.keyboard.press('Escape');
  await q('[data-tab=all]').click();
  const first=await q('#pager').innerText();
  await q('#next').click();
  assert.notEqual(await q('#pager').innerText(),first);
  await q('#prev').click();
  assert.equal(await q('#pager').innerText(),first);
  await q('[data-sort=read]').click();
  const reads=(await q('.records td.number + td.number').allTextContents()).map(v=>Number(v.replaceAll(',','')));
  assert(reads.length>1);
  assert.deepEqual(reads,[...reads].sort((a,b)=>b-a));
  assert.equal(await q('[data-sort=read]').evaluate(el=>el.closest('th').getAttribute('aria-sort')),'descending');
  await q('#side').selectOption('A');
  await q('#role').selectOption('sub');
  const agents=await q('.records .agent').allInnerTexts();
  assert(agents.length>0 && agents.every(x=>x.includes('子代理')));
  await q('#project').selectOption({index:1});
  await q('#model').selectOption({index:2});
  assert(await q('#export').isDisabled());
  await q('#model').selectOption('');
  assert(await q('#export').isEnabled());
  await assertClean(page);
});

test('下载合成示例及报告，重新导入示例后统计不变',async t=>{
  const page=await visit(t), q=s=>page.locator(s);
  const initial=await q('#decomp').innerText();
  await q('#export').click();
  const demo=await download(page,'[data-act=save]');
  assert.match(demo.name,/demo\.md$/);
  assert.match(demo.buffer.toString(),/SYNTHETIC DEMO/);
  await q('#close').click();
  await q('#dataInfo').click();
  const sample=await download(page,'[data-act=sample]');
  assert.match(sample.name,/\.jsonl$/);
  assert(sample.buffer.toString().trim().split('\n').every(line=>JSON.parse(line).type==='assistant'));
  await q('#close').click();
  await upload(page,[{...sample,mimeType:'application/x-ndjson'}]);
  assert.equal(await q('#decomp').innerText(),initial);
  assert.match(await q('#dataInfo').innerText(),/1 个文件/);
  await q('#reset').click();
  assert.match(await q('#dataInfo').innerText(),/示例/);
  await assertClean(page);
});

test('多文件导入、明细溯源、转义不可信文本、报告脱敏及 Markdown 下载',async t=>{
  const page=await visit(t), q=s=>page.locator(s);
  const custom='secret-version'+injection, filename='secret-filename'+injection+'.ndjson';
  const b1=record('b',20,30000,custom,true);
  await upload(page,[
    payload('a.jsonl',[record('a',0,1000),record('a2',5,3000),'{bad']),
    payload(filename,[b1,b1,record('b2',25,52000,custom,true)])
  ]);
  assert.match(await q('#dataInfo').innerText(),/2 个文件/);
  assert(await q('#sampleMark').isHidden());
  assert.match(await q('#decomp .total').innerText(),/\+78,000/);
  await q('#dataInfo').click();
  const summary=await q('#panelbody dl>div').evaluateAll(rows=>Object.fromEntries(
    rows.map(r=>[r.querySelector('dt').innerText,r.querySelector('dd').innerText])
  ));
  assert.equal(summary['有效调用'],'4');
  assert.equal(summary['合并的重复行'],'1');
  assert.equal(summary['损坏或无效的行'],'1');
  await q('#close').click();
  await q('[data-row="0"]').click();
  assert.match(await q('#dialogTitle').innerText(),/连续大额/);
  const detail=await q('#panelbody').innerText();
  assert(detail.includes(filename) && detail.includes('第 3 行') && detail.includes('52,000'));
  assert(detail.includes('secret-model'+injection) && detail.includes(custom));
  assert(!detail.includes('secret-prompt'));
  await q('#panelbody summary').click();
  assert.match(await q('#panelbody details').innerText(),/30,000/);
  await assertClean(page);
  await q('#close').click();
  await q('#role').selectOption('core');
  assert(await q('#records .empty').isVisible());
  await q('#export').click();
  const report=await q('#preview').inputValue();
  assert.match(report,/CLI 1\.2\.3/);
  assert.match(report,/CLI \(redacted\)/);
  assert.match(report,/\| Cache write \/ 写入 \| 4,000 \| 82,000 \|/);
  assert.match(report,/\| subagent \| pair \| 5 \| 30,000 \| 52,000 \|/);
  assert.doesNotMatch(report,/secret-|\/private|__probe|\.jsonl|\.ndjson|2026-11-30|06:07|<svg/i);
  const saved=await download(page,'[data-act=save]');
  assert.equal(saved.name,'cachediff-report.md');
  assert.equal(saved.buffer.toString().replaceAll('\r\n','\n'),report);
  await q('#close').click();
  await assertClean(page);
});

test('无效输入保留当前结果，单条调用仍可查看，窄屏支持恢复示例',async t=>{
  const page=await visit(t,{viewport:{width:390,height:844}}), q=s=>page.locator(s);
  await upload(page,[payload('single.jsonl',[record('x',0,12)])]);
  assert.match(await q('#notice').innerText(),/一条/);
  assert.equal(await q('#mode').inputValue(),'half');
  await q('#toAll').click();
  assert.equal(await q('#records tbody tr').count(),1);
  const initial=await q('#decomp').innerText();
  for(const bad of [payload('bad.txt',['{}']),payload('bad.jsonl',['{"type":"user"}','{bad'])]){
    await upload(page,[bad],false);
    assert.match(await q('[role=alert]').innerText(),/未找到|没有可分析/);
    await q('#close').click();
    assert.equal(await q('#decomp').innerText(),initial);
  }
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'窄屏整体横向溢出');
  await q('#reset').click();
  assert(await q('#reset').isHidden());
  await assertClean(page);
});

test('无 Web Worker 时，拖放文件仍可对比本地日期且报告隐藏日期',async t=>{
  const page=await visit(t), q=s=>page.locator(s);
  await q('#import').click();
  await q('#drop').evaluate((el,lines)=>{
    Object.defineProperty(window,'Worker',{value:undefined});
    const dataTransfer=new DataTransfer();
    dataTransfer.items.add(new File([lines],'dropped.jsonl',{type:'application/x-ndjson'}));
    el.dispatchEvent(new DragEvent('drop',{dataTransfer,bubbles:true,cancelable:true}));
  },[record('base',0,25000),record('after',86400,36000)].join('\n'));
  await q('#panel').waitFor({state:'hidden'});
  assert.equal(await q('#mode').inputValue(),'day');
  assert.match(await q('#decomp .total').innerText(),/\+11,000/);
  await q('#export').click();
  const report=await q('#preview').inputValue();
  assert.match(report,/local day \(redacted\)/);
  assert.doesNotMatch(report,/2026-11-30|2026-12-01|secret-|dropped/);
  await assertClean(page);
});

test('键盘查看两组同一分段、方向提示、角色下钻，示例重导后仍标识合成',async t=>{
  const page=await visit(t), q=s=>page.locator(s);
  const changed=()=>q('.change .sr').textContent();
  assert.equal(await changed(),'增加');
  await q('#swap').click();
  assert.equal(await changed(),'减少');
  await q('#swap').click();
  await q('.hit').press('Home');
  await q('.hit').press('ArrowUp');
  await q('.hit').press('Enter');
  assert.match(await q('#dialogTitle').textContent(),/A 组/);
  await page.keyboard.press('Escape');
  await q('.hit').press('ArrowDown');
  await q('.hit').press('Enter');
  assert.match(await q('#dialogTitle').textContent(),/B 组/);
  await page.keyboard.press('Escape');
  await q('#focusRole').click();
  assert.equal(await q('#role').inputValue(),'sub');
  assert.equal(await q('#side').inputValue(),'B');
  await q('#dataInfo').click();
  const sample=await download(page,'[data-act=sample]');
  await q('#close').click();
  await upload(page,[{...sample,mimeType:'application/x-ndjson'}]);
  assert(await q('#sampleMark').isVisible());
  await q('#export').click();
  assert.match(await q('#preview').inputValue(),/SYNTHETIC DEMO/);
  await assertClean(page);
});

test('排行合计、进入会话、从峰值回到准确位置，导出范围始终不变',async t=>{
  const page=await visit(t), q=s=>page.locator(s);
  const getReport=async()=>{
    await q('#export').click();
    const report=await q('#preview').inputValue();
    await q('#close').click();
    return report;
  };
  const initial=await getReport();
  assert.match(initial,/Matched calls .*A 432 \/ 432, B 528 \/ 528/);
  assert.match(initial,/A 5,801, B 14,211/);
  assert.match(initial,/Largest session share[^\n]+29\.4%/);
  assert.doesNotMatch(initial,/orbit-web|atlas-api|sonnet|opus|#17/i);
  await q('#match').click();
  assert.equal(await q('#match').getAttribute('aria-expanded'),'true');
  assert.equal(await q('.matchTable tbody tr').count(),3);
  assert.match(await q('.adjusted').textContent(),/B 14,211/);
  await q('[data-tab=sessions]').click();
  const writes=(await q('.sessions .number').allTextContents()).map(s=>Number(s.replaceAll(',','')));
  assert.equal(writes.length,8);
  assert.equal(writes.reduce((a,b)=>a+b,0),7582534);
  assert.deepEqual(writes,[...writes].sort((a,b)=>b-a));
  assert.match(await q('.share').first().innerText(),/29.4%/);
  await q('[data-session="0"]').press('Enter');
  assert.match(await q('#sessionScope').innerText(),/子代理 #17/);
  assert.equal(await q('[data-tab=all] span').textContent(),'86');
  assert.equal(await q('[data-sort=time]').evaluate(e=>e.closest('th').getAttribute('aria-sort')),'ascending');
  await q('[data-tab=marked]').click();
  assert.equal(await q('[data-tab=marked] span').textContent(),'11');
  assert((await q('.agent').allInnerTexts()).every(s=>s.includes('#17')));
  assert.equal(await getReport(),initial);
  await q('#backSessions').click();
  assert.equal(await q('[data-tab=sessions]').getAttribute('aria-pressed'),'true');
  assert.equal(await q('[data-session="0"]').evaluate(el=>el===document.activeElement),true);
  await q('[data-tab=marked]').click();
  await q('[data-sort=write]').click();
  await q('[data-row="0"]').click();
  const label=await q('#panelbody dl').first().innerText();
  await q('#seeSession').click();
  const current=q('[data-row][aria-current=true]');
  assert.equal(await current.count(),1);
  await current.press('Enter');
  assert.equal(await q('#panelbody dl').first().innerText(),label);
  await page.keyboard.press('Escape');
  await q('#side').selectOption('A');
  assert(await q('#sessionScope').isHidden());
  assert.equal(await q('[data-tab=all] span').textContent(),'432');
  await assertClean(page);
});

test('筛选保留已选的版本对，按本地自然周比较时隐藏所有日期',async t=>{
  const page=await visit(t,{timezoneId:'America/Los_Angeles'}),q=s=>page.locator(s);
  const current=async()=>Promise.all(['a','b'].map(id=>q('#'+id+' option:checked').textContent()));
  await q('#a').selectOption('0');
  const pair=await current();
  assert.deepEqual(pair,['2.1.330','2.1.346']);
  await q('#project').selectOption({index:1});
  assert.deepEqual(await current(),pair);
  await q('#a').selectOption('2');
  assert.deepEqual(await current(),[pair[1],pair[0]]);
  await q('#mode').selectOption('week');
  assert.match(await q('#notice').innerText(),/周一/);
  await q('#mode').selectOption('version');
  assert.deepEqual(await current(),[pair[1],pair[0]]);
  // UTC Monday 06:07 is still Sunday on the Pacific coast.
  await upload(page,[payload('week.jsonl',[record('a',0,10),record('b',7200,30),record('c',86400,60)])]);
  await q('#mode').selectOption('week');
  assert.deepEqual(await current(),['2026-11-23','2026-11-30']);
  assert.match(await q('#decomp .total').innerText(),/\+80/);
  await q('#match').click();
  assert.match(await q('#matched').innerText(),/1 \/ 1/);
  assert.match(await q('#matched').innerText(),/2 \/ 2/);
  await q('#export').click();
  const report=await q('#preview').inputValue();
  assert.match(report,/local week/);
  assert.doesNotMatch(report,/2026-11|2026-12|secret-|<svg|__probe/);
  await assertClean(page);
});

test('未匹配的角色不产生加权结论，缺写入时保留旧结果并明确解释',async t=>{
  const page=await visit(t),q=s=>page.locator(s);
  const missing=JSON.parse(record('lost',11,0));
  delete missing.message.usage.cache_creation_input_tokens;
  delete missing.message.usage.cache_creation;
  const partial=JSON.parse(record('partial',9,63000,'1.2.4',true));
  delete partial.message.usage.cache_read_input_tokens;
  await upload(page,[payload('partial.jsonl',[record('zero',1,0),JSON.stringify(partial),JSON.stringify(missing)])]);
  assert.match(await q('#notice').innerText(),/1 次调用缺少写入计数/);
  assert.match(await q('#notice').innerText(),/1 次调用缺少读取/);
  assert.match(await q('#decomp .total').innerText(),/\+63,000/);
  await q('#match').click();
  assert.match(await q('#matched').innerText(),/没有可匹配/);
  assert.equal(await q('[data-tab=marked] span').textContent(),'0');
  await q('#toAll').click();
  await q('[data-row="0"]').click();
  assert.match(await q('#dialogTitle').innerText(),/输入信息不全/);
  await q('#close').click();
  await q('#export').click();
  const report=await q('#preview').inputValue();
  assert.match(report,/Missing write count \(excluded\): 1/);
  assert.match(report,/No shared combination/);
  assert.match(report,/\| Cache read \/ 读取 \| 12 \| — \|/);
  assert.doesNotMatch(report,/secret-|<svg|__probe/);
  await q('#close').click();
  await upload(page,[payload('missing.jsonl',[JSON.stringify(missing)])],false);
  assert.match(await q('[role=alert]').innerText(),/缺少写入计数 1 次/);
  await q('#close').click();
  assert.match(await q('#decomp .total').innerText(),/\+63,000/);
  await assertClean(page);
});

test('窄屏会话排序和跨页返回，筛选后不会复用旧会话缓存',async t=>{
  const page=await visit(t,{viewport:{width:320,height:720}}),q=s=>page.locator(s);
  const many=Array.from({length:24},(_,i)=>{
    const msg=JSON.parse(record('row'+i,i,23000+i,i<3?'1.0.0':'1.2.3',i%2===1));
    msg.sessionId='session'+i;
    msg.cwd='/'+'very-long-name'.repeat(38);
    return JSON.stringify(msg);
  });
  await upload(page,[payload('long.ndjson',many)]);
  await q('#match').click();
  await q('[data-tab=sessions]').click();
  assert(await q('#compactSort').isVisible());
  await q('#compactSort').selectOption('write1');
  assert.equal(await q('.sessions .number').first().textContent(),'23,003');
  await q('#next').click();
  const onPage=await q('.sessions .number').allTextContents();
  assert.equal(onPage[0],'23,011');
  await q('[data-session="1"]').click();
  assert.equal(await q('.calls td.number').first().textContent(),onPage[1]);
  await q('#backSessions').click();
  assert.deepEqual(await q('.sessions .number').allTextContents(),onPage);
  await q('#role').selectOption('sub');
  assert.equal(await q('[data-tab=sessions] span').textContent(),'11');
  assert((await q('[data-session]').allInnerTexts()).every(s=>s.includes('子代理')));
  for(const width of [320,375,390,430,768,905,1131,1366]){
    await page.setViewportSize({width,height:844});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'横向溢出 '+width);
  }
  await assertClean(page);
});

test('无 Worker 时也显示单文件的字节进度，取消会中断流并允许重新导入',async t=>{
  const page=await visit(t),q=s=>page.locator(s);
  const initial=await q('#decomp').innerText();
  await q('#import').click();
  await q('#drop').evaluate(el=>{
    Object.defineProperty(window,'Worker',{value:undefined});
    const original=File.prototype.stream;
    File.prototype.stream=function(){
      if(this.name!=='in-progress.jsonl')return original.call(this);
      return new ReadableStream({
        start(c){c.enqueue(new Uint8Array(25))},
        cancel(){window.__streamCancelled=true}
      });
    };
    const dt=new DataTransfer();
    dt.items.add(new File([new Uint8Array(100)],'in-progress.jsonl'));
    el.dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));
  });
  await page.waitForFunction(()=>document.querySelector('progress')?.value===25);
  assert.match(await q('#progress').innerText(),/25.0%/);
  await q('[data-act=stop]').click();
  await page.waitForFunction(()=>window.__streamCancelled);
  assert.equal(await q('#decomp').innerText(),initial);
  await upload(page,[payload('small.jsonl',[record('a',0,10),record('b',12,25)])]);
  assert.match(await q('#decomp .total').innerText(),/\+15/);
  await assertClean(page);
});
