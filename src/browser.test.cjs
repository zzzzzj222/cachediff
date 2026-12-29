'use strict';
// Node 22+ with Playwright. Build CacheDiff.html first, then run node --test browser.test.cjs.
// CACHEDIFF_HTML and CHROMIUM_PATH can override the HTML and Chromium executable locations.
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {existsSync,readFileSync} = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const example=name=>readFileSync(path.join(__dirname,'../docs',name),'utf8').replaceAll('\r\n','\n');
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
    viewport:{width:1280,height:900},locale:'zh-CN',timezoneId:'UTC',acceptDownloads:true,offline:true,...options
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
  await page.keyboard.press('Escape');
  assert(await q('#tip').isHidden());
  assert(await q('#graph .hit').evaluate(e=>document.activeElement===e));
  await page.keyboard.press('ArrowRight');
  assert.match(await q('#tip').innerText(),/第 3 段/);
  await page.keyboard.press('ArrowLeft');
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

test('指针移到曲线读数上保持原分段，Esc 收起后仍可查看其他位置',async t=>{
  const page=await visit(t),q=s=>page.locator(s);
  const box=await q('#graph').boundingBox();
  await page.mouse.move(box.x+120,box.y+88);
  const tip=await q('#tip').boundingBox();
  const content=await q('#tip').innerText();
  await page.mouse.move(tip.x+60,tip.y+55);
  assert.equal(await q('#tip').innerText(),content);
  await page.keyboard.press('Escape');
  assert(await q('#tip').isHidden());
  await page.mouse.move(box.x+box.width-20,box.y+120);
  assert(await q('#tip').isVisible());
  assert.notEqual(await q('#tip').innerText(),content);
  await assertClean(page);
});

test('下载合成示例及报告，重新导入示例后统计不变',async t=>{
  const page=await visit(t), q=s=>page.locator(s);
  const initial=await q('#decomp').innerText();
  await q('#export').click();
  const demo=await download(page,'[data-act=save]');
  assert.match(demo.name,/demo\.md$/);
  assert.match(demo.buffer.toString(),/SYNTHETIC DEMO/);
  assert.equal(demo.buffer.toString().replaceAll('\r\n','\n'),example('example-report.md'));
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
  await q('#export').click();
  assert.match(await q('#preview').inputValue(),/Insufficient data for a comparison/);
  assert.doesNotMatch(await q('#preview').inputValue(),/Net writes|secret-/);
  await q('#close').click();
  await q('#toAll').click();
  assert.equal(await q('#records tbody tr').count(),1);
  await q('#swap').click();
  const one=JSON.parse((await saveBaseline(page)).buffer);
  assert.equal(one.scope,'all');
  assert.equal(one.totals.n,1);
  assert.equal(one.totals.write,12);
  await q('#swap').click();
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

async function saveBaseline(page,scope){
  await page.locator('#baseline').click();
  if(scope)await page.locator('#snapshotScope').selectOption(scope);
  const file=await download(page,'#saveSnapshot');
  await page.locator('#close').click();
  return {...file,mimeType:'application/json'};
}
async function reviewBaseline(page,file,ok=true){
  await page.locator('#baseline').click();
  const [picker]=await Promise.all([page.waitForEvent('filechooser'),page.locator('#loadSnapshot').click()]);
  assert.equal(picker.isMultiple(),false);
  await picker.setFiles(file);
  await page.locator(ok?'#confirmBaseline':'#panel [role=alert]').waitFor();
}
async function englishOnly(page){
  const text=await page.evaluate(()=>document.body.innerText.replaceAll('中文',''));
  assert.doesNotMatch(text,/\p{Script=Han}/u);
}

test('英文界面、说明、明细和报告无漏译，切换语言保留组别、会话、页码与排序',async t=>{
  const page=await visit(t,{locale:'en-US'}),q=s=>page.locator(s);
  assert.equal(await q('html').getAttribute('lang'),'en');
  assert.equal(await q('#a').getAttribute('aria-label'),'Baseline A');
  assert.equal(await q('#import').innerText(),'Import logs');
  assert.equal(await q('#sampleMark').innerText(),'Sample data');
  await englishOnly(page);
  for(const button of ['#guide','#method','#formula','#dataInfo','#rules','#import','#baseline','#export']){
    await q(button).click();
    await englishOnly(page);
    if(button==='#export'){
      const md=await q('#preview').inputValue();
      assert.equal(md,example('example-report.en.md'));
      assert.match(md,/Like-for-like comparison/);
      assert.doesNotMatch(md,/\p{Script=Han}/u);
      const file=await download(page,'[data-act=save]');
      assert.equal(file.buffer.toString().replaceAll('\r\n','\n'),md);
    }
    await q('#close').click();
  }
  const file=await saveBaseline(page,'A');
  await q('#match').click();
  await q('[data-tab=sessions]').click();
  await q('[data-session="0"]').click();
  await q('#next').click();
  const state=async()=>page.evaluate(()=>[
    ...['project','model','mode','a','b','role','side','compactSort'].map(id=>document.getElementById(id).value),
    document.querySelector('#decomp .total').innerText,
    ...Array.from(document.querySelectorAll('.records td.number'),e=>e.innerText)
  ]);
  const initial=await state();
  assert.match(await q('#sessionScope').innerText(),/Subagent #17/);
  await q('[data-row="0"]').click();
  await englishOnly(page);
  await q('#close').click();
  await q('#language').click();
  assert.equal(await q('html').getAttribute('lang'),'zh-CN');
  assert.match(await q('#sessionScope').innerText(),/子代理 #17/);
  assert.match(await q('#pager').innerText(),/9–16/);
  assert.equal(await q('#match').getAttribute('aria-expanded'),'true');
  assert.deepEqual(await state(),initial);
  assert.deepEqual((await saveBaseline(page,'A')).buffer,file.buffer);
  const stored=await page.evaluate(()=>{try{return Object.entries(localStorage)}catch{return null}});
  if(stored!==null){
    assert.deepEqual(stored,[['cachediff.language','zh']]);
    await page.reload();
    assert.equal(await q('html').getAttribute('lang'),'zh-CN');
  }
  await q('#language').click();
  await englishOnly(page);
  await assertClean(page);
});

test('浏览器禁止本地存储时仍可切换语言、导出和重载，320px 窄屏无横向溢出',async t=>{
  const page=await visit(t,{locale:'zh-TW',viewport:{width:320,height:740}}),q=s=>page.locator(s);
  await page.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new Error('Blocked')}}));
  await page.reload();
  assert.equal(await q('html').getAttribute('lang'),'zh-CN');
  await q('#language').click();
  assert.equal(await q('html').getAttribute('lang'),'en');
  const file=await saveBaseline(page,'B');
  await reviewBaseline(page,file);
  const fits=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&
    (!document.querySelector('dialog[open]')||document.getElementById('panelbody').scrollWidth<=document.getElementById('panelbody').clientWidth+1));
  assert(await fits());
  await q('#confirmBaseline').click();
  for(const width of [320,360,390,414,590,768,906,1131,1440]){
    await page.setViewportSize({width,height:800});
    assert(await fits(),'width '+width);
  }
  await page.reload();
  assert.equal(await q('html').getAttribute('lang'),'zh-CN');
  assert(await q('#savedNote').isHidden());
  await assertClean(page);
});

test('基线预览确认、B 组范围选择和键盘峰值，汇总与原始对比一致，可恢复原分组',async t=>{
  const page=await visit(t,{locale:'en-GB'}),q=s=>page.locator(s);
  const original=await q('#decomp').innerText();
  const f=await saveBaseline(page,'A');
  assert.equal(f.name,'cachediff-demo-baseline-2.1.337.json');
  assert.equal(f.buffer.toString().replaceAll('\r\n','\n'),example('example-baseline.json'));
  assert.equal(JSON.parse(f.buffer).totals.n,432);
  await reviewBaseline(page,f);
  assert.match(await q('#panelbody').innerText(),/Synthetic demo/);
  assert(await q('#savedNote').isHidden());
  await q('#confirmBaseline').click();
  assert(await q('#savedNote').isVisible());
  assert.equal(await q('#currentRange').inputValue(),'0');
  assert.match(await q('#scopeText').innerText(),/Choose the retest range/);
  assert(await q('#export').isDisabled());
  assert.equal(await q('.avgValue .change').count(),0);
  assert(await q('#match').isHidden());
  assert(await q('#side').isDisabled());
  assert.equal(await q('#side').inputValue(),'B');
  assert.equal(await q('#graph .savedLine').count(),1);
  await q('#currentRange').selectOption({label:'2.1.346'});
  assert.equal(await q('#decomp').innerText(),original);
  assert(await q('#scopeReview').isHidden());
  assert(await q('#export').isEnabled());
  assert(await q('#notice').isHidden());
  assert.match(await q('#savedSummary').innerText(),/432 calls/);
  assert.equal(await q('[data-tab=all] span').textContent(),'528');
  await q('.hit').press('Home');
  await q('.hit').press('ArrowUp');
  assert.match(await q('#tip').innerText(),/Saved mean/);
  await q('.hit').press('Enter');
  assert.match(await q('#dialogTitle').innerText(),/Group B/);
  await page.keyboard.press('Escape');
  await q('#export').click();
  const md=await q('#preview').inputValue();
  assert.match(md,/A = saved baseline \(version, CLI 2\.1\.337\) · B = CLI 2\.1\.346/);
  assert.match(md,/Net writes \+5,076,287 tokens/);
  assert.match(md,/## B · Largest flagged writes/);
  assert.doesNotMatch(md,/## A · Largest|Like-for-like comparison|Matched calls|\p{Script=Han}/u);
  await q('#close').click();
  await q('#language').click();
  assert.match(await q('#savedSummary').innerText(),/432 次/);
  assert.equal(await q('#currentRange option:checked').innerText(),'2.1.346');
  await q('#savedA').click();
  assert.match(await q('#panelbody').innerText(),/2\.1\.337/);
  await q('#close').click();
  await q('#language').click();
  await q('#exitBaseline').click();
  assert(await q('#match').isVisible());
  assert(await q('#side').isEnabled());
  assert.equal(await q('#currentRange option').count(),0);
  assert.equal(await q('#decomp').innerText(),original);
  await assertClean(page);
});

test('真实日志生成快照不带标识，重开后先选基线再选日志，中途取消或失败保留原结果',async t=>{
  const page=await visit(t,{locale:'en-US'}),q=s=>page.locator(s);
  const partial=JSON.parse(record('lost',0,40000,'secret-version'+injection,true));
  delete partial.message.usage.cache_read_input_tokens;
  await upload(page,[payload('secret-file.jsonl',[JSON.stringify(partial)])]);
  const snapshot=await saveBaseline(page);
  assert.equal(snapshot.name,'cachediff-baseline.json');
  assert.doesNotMatch(snapshot.buffer.toString(),/secret-|\/private|__probe|2026-11|06:07|<svg|\.jsonl/i);
  const saved=JSON.parse(snapshot.buffer);
  assert.equal(saved.totals.read,null);
  assert.equal(saved.totals.flags,0);
  assert.equal(saved.caution,true);
  assert.equal(saved.scope,'all');
  assert.equal(saved.cli,null);
  assert.equal(saved.sample,false);
  await page.reload();
  const original=await q('#decomp').innerText();
  const begin=async()=>{
    await reviewBaseline(page,snapshot);
    assert.match(await q('#panelbody').innerText(),/missing or conflicting/);
    assert.equal(await q('#confirmBaseline').innerText(),'Choose new logs');
    await q('#confirmBaseline').click();
    assert(await q('.pending').isVisible());
  };
  await begin();
  await q('#close').click();
  await q('#import').click();
  assert.equal(await q('.pending').count(),0);
  await q('#close').click();
  assert.equal(await q('#decomp').innerText(),original);
  await begin();
  await q('#files').setInputFiles([payload('invalid.jsonl',['{not json'])]);
  await q('#panel [role=alert]').waitFor();
  assert(await q('.pending').isVisible());
  assert.equal(await q('#decomp').innerText(),original);
  await q('#files').setInputFiles([payload('new.ndjson',[record('new',20,60000,'2.2.2')])]);
  await q('#panel').waitFor({state:'hidden'});
  assert(await q('#savedNote').isVisible());
  assert.match(await q('#notice').innerText(),/baseline source/);
  assert.match(await q('#decomp .total').innerText(),/\+20,000/);
  assert.equal(await q('#currentRange option').count(),1);
  assert(await q('#currentRange').isDisabled());
  assert(await q('#sampleMark').isHidden());
  await q('#export').click();
  const report=await q('#preview').inputValue();
  assert.match(report,/A = saved baseline \(all\) · B = all filtered calls \(CLI 2\.2\.2\)/);
  assert.match(report,/Cache read \| — \| 12/);
  assert.doesNotMatch(report,/secret-|2026-11|06:07|\.jsonl|\.ndjson|__probe|SYNTHETIC/);
  await q('#close').click();
  await upload(page,[payload('later.jsonl',[record('later',0,12000,'2.3.0')])]);
  assert.match(await q('#decomp .total').innerText(),/−28,000/);
  await q('#reset').click();
  assert(await q('#savedNote').isHidden());
  assert.equal(await q('#decomp').innerText(),original);
  assert.equal(await page.locator('body').evaluate(el=>el.innerHTML.includes('secret-')),false);
  await assertClean(page);
});

test('错误版本、额外字段、超大文件和示例混用均被拒绝，导入失败不破坏原有基线',async t=>{
  const page=await visit(t),q=s=>page.locator(s);
  const demo=await saveBaseline(page,'B');
  const sample=JSON.parse(demo.buffer);
  await q('#dataInfo').click();
  const demoLog={...await download(page,'[data-act=sample]'),mimeType:'application/x-ndjson'};
  await q('#close').click();
  const live=payload('live.jsonl',[record('a',0,100),record('b',5,400)]);
  await upload(page,[demoLog,live],false);
  assert.match(await q('#panel [role=alert]').innerText(),/分开导入/);
  await q('#close').click();
  await reviewBaseline(page,demo);
  await q('#confirmBaseline').click();
  await upload(page,[live]);
  assert(await q('#savedNote').isHidden());
  const real=await saveBaseline(page);
  assert.equal(JSON.parse(real.buffer).totals.write,500);
  await reviewBaseline(page,real);
  await q('#confirmBaseline').click();
  const original=await q('#decomp').innerText();
  const cases=[
    [demo.buffer,/示例快照/],
    [Buffer.alloc(16385),/16 KiB/],
    [JSON.stringify({...sample,schema:99}),/版本/],
    [JSON.stringify({...sample,extra:injection}),/有效/],
    [JSON.stringify({...sample,totals:{...sample.totals,write:-10}}),/有效/],
    [JSON.stringify({...sample,cli:injection}),/有效/],
    ['[]',/有效/],['{',/有效/]
  ];
  for(const [text,reason] of cases){
    await reviewBaseline(page,{...demo,buffer:Buffer.from(text)},false);
    assert.match(await q('#panel [role=alert]').innerText(),reason);
    assert.equal(await q('#confirmBaseline').count(),0);
    await q('#close').click();
    assert(await q('#savedNote').isVisible());
    assert.equal(await q('#decomp').innerText(),original);
  }
  await upload(page,[demoLog],false);
  assert.match(await q('#panel [role=alert]').innerText(),/不能混合/);
  await q('#close').click();
  assert.equal(await q('#decomp').innerText(),original);
  await assertClean(page);
});

test('拖放基线、按周切换、筛选到空集再恢复，退出后没有残留范围',async t=>{
  const page=await visit(t,{locale:'en-US'}),q=s=>page.locator(s);
  const demo=await saveBaseline(page,'A');
  await q('#baseline').click();
  await q('#snapshotLoad').evaluate((el,text)=>{
    const dataTransfer=new DataTransfer();
    dataTransfer.items.add(new File([text],'baseline.json',{type:'application/json'}));
    el.dispatchEvent(new DragEvent('drop',{dataTransfer,bubbles:true,cancelable:true}));
  },demo.buffer.toString());
  await q('#confirmBaseline').click();
  const week=await q('#currentRange optgroup[label=Week] option').last().textContent();
  assert.match(week,/^Week · \d{4}-\d{2}-\d{2}$/);
  await q('#currentRange').selectOption({label:week});
  await q('#export').click();
  const report=await q('#preview').inputValue();
  assert.match(report,/local week/);
  assert(!report.includes(week.slice(-10)));
  await q('#close').click();
  await q('#currentRange').selectOption({label:'2.1.346'});
  await q('#project').selectOption({index:1});
  assert.match(await q('#notice').innerText(),/counts differ/);
  await q('#model').selectOption({index:2});
  assert(await q('#export').isDisabled());
  assert.match(await q('#graph').innerText(),/No calls to plot/);
  await q('#baseline').click();
  assert.equal(await q('#saveSnapshot').count(),0);
  await q('#close').click();
  await q('#model').selectOption('');
  assert.equal(await q('#currentRange option:checked').textContent(),'2.1.346');
  await q('#project').selectOption('');
  assert.match(await q('#decomp .total').innerText(),/\+5,076,287/);
  await q('#savedA').click();
  await q('#confirmBaseline').click();
  assert.equal(await q('#currentRange option').count(),0);
  assert(await q('#regularGroups').isVisible());
  await assertClean(page);
});

test('切换明细分类后恢复已排序的记录，更改角色、组别或导入会更新范围',async t=>{
  const page=await visit(t,{locale:'en-US'}),q=s=>page.locator(s);
  const view=()=>q('.records td.number').allInnerTexts();
  const full=async()=>{
    await q('[data-tab=all]').click();
    return view();
  };
  const all=await full();
  for(const tab of ['marked','sessions','marked']){
    await q('[data-tab='+tab+']').click();
    assert.deepEqual(await full(),all);
  }
  await q('[data-sort=read]').click();
  const byRead=await view();
  assert.notDeepEqual(byRead,all);
  await q('[data-tab=marked]').click();
  assert.deepEqual(await full(),byRead);
  await q('#role').selectOption('sub');
  assert.notDeepEqual(await view(),byRead);
  assert((await q('.agent').allInnerTexts()).every(s=>s.includes('Subagent')));
  await q('#side').selectOption('A');
  assert.equal(await q('[data-tab=all] span').textContent(),'264');
  await q('#side').selectOption('B');
  await q('#role').selectOption('all');
  assert.deepEqual(await view(),byRead);
  await upload(page,[payload('short.jsonl',[record('late',1,32000),record('later',2,55000)])]);
  assert.deepEqual(await full(),['55,000','12']);
  await assertClean(page);
});

test('零写入的历史基线不生成百分比，图表、公式和规则直接打开对应说明',async t=>{
  const page=await visit(t,{locale:'en-US'}),q=s=>page.locator(s);
  const source=payload('zero.jsonl',[record('old',1,0),record('new',2,50000,'1.2.4')]);
  await upload(page,[source]);
  const zero=await saveBaseline(page,'A');
  await reviewBaseline(page,zero);
  await q('#confirmBaseline').click();
  await q('#currentRange').selectOption({label:'1.2.4'});
  assert.equal(await q('.avgValue .change').count(),0);
  assert.match(await q('#decomp .total').innerText(),/\+50,000/);
  assert.doesNotMatch(await q('main').innerText(),/Infinity|NaN|undefined/);
  for(const [id,heading,phrase] of [
    ['method','Writes per call and the chart','saved mean'],
    ['formula','Understand the change','no individual calls to match'],
    ['rules','Understand large writes','20,000 tokens']
  ]){
    await q('#'+id).click();
    assert.equal(await q('#dialogTitle').textContent(),heading);
    assert((await q('#panelbody').innerText()).includes(phrase));
    await q('#fullGuide').click();
    assert.equal(await q('#dialogTitle').textContent(),'Guide');
    assert.equal(await q('#panelbody .finePrint').textContent(),'CacheDiff v'+require('../package.json').version);
    assert.match(await q('#panelbody').innerText(),/What stays on this device/);
    await q('#close').click();
  }
  await q('#language').click();
  await q('#method').click();
  assert.match(await q('#dialogTitle').innerText(),/平均写入/);
  assert.match(await q('#panelbody').innerText(),/水平虚线/);
  await assertClean(page);
});

test('消息副本、同级冲突在两种文件顺序下结果一致，未决记录可在本机追溯',async t=>{
  const page=await visit(t),q=s=>page.locator(s);
  const large=record('large',300,40000,'1.1.0');
  const stripped=JSON.parse(large);
  delete stripped.message.id;
  const base=payload('main.jsonl',[
    ...Array.from({length:10},(_,i)=>record('a'+i,i,5000,'1.0.0')),
    ...Array.from({length:9},(_,i)=>record('b'+i,i+100,500,'1.1.0')),large]);
  const copy=payload('copy.jsonl',[JSON.stringify(stripped)]);
  const conflict=payload('conflict.jsonl',[record('large',300,80000,'1.1.0')]);
  for(const ordered of [[base,copy],[copy,base]]){
    await upload(page,ordered);
    assert.match(await q('#decomp .total').innerText(),/−5,500/);
    assert.equal(await q('[data-tab=all] span').textContent(),'10');
    await q('#export').click();
    const text=await q('#preview').inputValue();
    assert.match(text,/Copies linked by session, request and row IDs: 1/);
    assert.doesNotMatch(text,/\| pair \| 0 \||secret-/);
    await q('#close').click();
  }
  for(const ordered of [[base,conflict],[conflict,base]]){
    await upload(page,ordered);
    assert.match(await q('#notice').innerText(),/排除 1 次冲突调用/);
    assert.match(await q('#decomp .total').innerText(),/−45,500/);
    await q('#dataInfo').click();
    const details=await q('#panelbody').innerText();
    assert.match(details,/main\.jsonl · 第 20 行 · 40,000/);
    assert.match(details,/conflict\.jsonl · 第 1 行 · 80,000/);
    await q('#close').click();
    await q('#export').click();
    const text=await q('#preview').inputValue();
    assert.match(text,/Unresolved calls excluded: 1/);
    assert.doesNotMatch(text,/40,000|80,000|\.jsonl|secret-/);
    await q('#close').click();
  }
  await upload(page,[payload('only.jsonl',[large]),conflict],false);
  assert.match(await q('[role=alert]').innerText(),/互相冲突/);
  await q('#close').click();
  assert.match(await q('#decomp .total').innerText(),/−45,500/);
  await assertClean(page);
});

test('筛选不替换所选版本或日期，缺组时保留明细，清除筛选恢复原意',async t=>{
  const page=await visit(t),q=s=>page.locator(s);
  const sample=(i,v,project,n)=>JSON.stringify({...JSON.parse(record(i,86400*i,n,v)),cwd:'/example/'+project});
  await upload(page,[payload('versions.jsonl',[
    sample(1,'1.0.0','amber',10000),sample(2,'1.1.0','blue',20000),sample(3,'1.2.0','blue',50000)])]);
  const pair=()=>Promise.all(['#a','#b'].map(id=>q(id+' option:checked').textContent()));
  await q('#a').selectOption({label:'1.0.0'});
  await q('#b').selectOption({label:'1.1.0'});
  const initial=await pair();
  assert.match(await q('#decomp .total').innerText(),/\+10,000/);
  await q('#project').selectOption({label:'P2 · blue'});
  assert.deepEqual(await pair(),initial);
  assert.match(await q('#scopeText').innerText(),/A · 1\.0\.0 没有记录/);
  assert.equal(await q('.metrics tbody tr:nth-child(2) td:nth-child(2)').textContent(),'—');
  assert(await q('#export').isDisabled());
  assert(await q('#insight').isHidden());
  assert(await q('#match').isHidden());
  assert.equal(await q('.avgValue .change').count(),0);
  assert.equal(await q('[data-tab=all] span').textContent(),'1');
  await q('#language').click();
  assert.match(await q('#scopeText').innerText(),/Comparison paused/);
  assert.deepEqual(await pair(),initial);
  await q('#project').selectOption({index:1});
  assert.equal(await q('#mode').inputValue(),'version');
  assert.deepEqual(await pair(),initial);
  assert.equal(await q('#side').inputValue(),'A');
  assert(await q('#export').isDisabled());
  await q('#resetFilters').click();
  assert.deepEqual(await pair(),initial);
  assert.match(await q('#decomp .total').innerText(),/\+10,000/);
  assert(await q('#export').isEnabled());
  await q('#mode').selectOption('day');
  const dates=await pair();
  await q('#project').selectOption({index:1});
  assert.deepEqual(await pair(),dates);
  assert.equal(await q('#mode').inputValue(),'day');
  assert(await q('#export').isDisabled());
  await q('#resetFilters').click();
  await q('#mode').selectOption('version');
  assert.deepEqual(await pair(),initial);
  await q('#project').selectOption({index:2});
  await q('#a').selectOption({label:'1.2.0'});
  assert.match(await q('#decomp .total').innerText(),/−30,000/);
  assert(await q('#scopeReview').isHidden());
  assert(await q('#export').isEnabled());
  await q('#export').click();
  assert.match(await q('.reportRange').innerText(),/P2 · blue.*Local only/);
  assert.doesNotMatch(await q('#preview').inputValue(),/blue|amber|secret-/);
  await q('#close').click();
  await assertClean(page);
});

test('基线 B 缺组不会改选全部，清除筛选与导入同名新版本均使用正确数据',async t=>{
  const page=await visit(t),q=s=>page.locator(s);
  const batch=n=>payload('runs.jsonl',[
    record('first',0,10000,'1.0.0'),
    JSON.stringify({...JSON.parse(record('next',86400,n,'1.1.0')),cwd:'/example/blue'})]);
  await upload(page,[batch(40000)]);
  const snapshot=await saveBaseline(page,'A');
  await reviewBaseline(page,snapshot);
  await q('#confirmBaseline').click();
  await q('#currentRange').selectOption({label:'1.1.0'});
  await q('#project').selectOption({index:1});
  assert.equal(await q('#currentRange option:checked').textContent(),'1.1.0');
  assert.equal(await q('#currentRange').getAttribute('aria-invalid'),'true');
  assert.match(await q('#scopeText').innerText(),/B · 1\.1\.0 没有记录/);
  assert(await q('#export').isDisabled());
  assert(await q('#useAll').isHidden());
  await q('#language').click();
  assert.equal(await q('#currentRange option:checked').textContent(),'1.1.0');
  await q('#resetFilters').click();
  assert.equal(await q('#currentRange option:checked').textContent(),'1.1.0');
  assert.match(await q('#decomp .total').innerText(),/\+30,000/);
  await q('#exitBaseline').click();
  assert.match(await q('#decomp .total').innerText(),/\+30,000/);
  await q('#project').selectOption({index:2});
  await q('#resetFilters').click();
  assert.match(await q('#decomp .total').innerText(),/\+30,000/);
  await upload(page,[batch(2000)]);
  assert.match(await q('#decomp .total').innerText(),/−8,000/);
  await q('#project').selectOption({index:2});
  await q('#resetFilters').click();
  assert.match(await q('#decomp .total').innerText(),/−8,000/);
  await assertClean(page);
});

test('跨日同版本基线暂停差额，可只选复测日或明确使用全部，改变范围后重新核对',async t=>{
  const page=await visit(t),q=s=>page.locator(s);
  const first=Array.from({length:10},(_,i)=>record('a'+i,i,5000));
  const second=Array.from({length:10},(_,i)=>record('b'+i,i+86400,4000));
  await upload(page,[payload('day-1.jsonl',first)]);
  const snapshot=await saveBaseline(page,'all');
  const both=payload('both.jsonl',[...first,...second]);
  await upload(page,[both]);
  await reviewBaseline(page,snapshot);
  await q('#confirmBaseline').click();
  assert.match(await q('#scopeText').innerText(),/20 次.*2 天/);
  assert.equal(await q('.avgValue .change').count(),0);
  assert(await q('#export').isDisabled());
  assert(await q('#insight').isHidden());
  await q('#recentDay').click();
  assert.equal(await q('#currentRange option:checked').textContent(),'2026-12-01');
  assert.match(await q('#decomp .total').innerText(),/−10,000/);
  assert.match(await q('.change').innerText(),/20\.0%/);
  await q('#export').click();
  assert.match(await q('#preview').inputValue(),/Range selected manually/);
  assert.doesNotMatch(await q('#preview').inputValue(),/2026-12|secret-/);
  await q('#close').click();
  await q('#currentRange').selectOption('0');
  assert(await q('#export').isDisabled());
  await q('#useAll').click();
  assert.match(await q('#decomp .total').innerText(),/\+40,000/);
  await q('#language').click();
  assert(await q('#scopeReview').isHidden());
  await q('#export').click();
  assert.match(await q('#preview').inputValue(),/All filtered calls explicitly confirmed/);
  await q('#close').click();
  await q('#model').selectOption({index:1});
  assert(await q('#useAll').isVisible());
  await q('#useAll').click();
  await upload(page,[both]);
  assert(await q('#export').isDisabled());
  await q('#exitBaseline').click();
  assert(await q('#scopeReview').isHidden());
  assert.match(await q('#decomp .total').innerText(),/−10,000/);
  await assertClean(page);
});

test('导出只保留范围内前序用量，预览、复制、下载一致，快照模式只看 B',async t=>{
  const page=await visit(t),q=s=>page.locator(s);
  await upload(page,[payload('three.jsonl',[
    record('hidden',0,123456,'1.0.0'),record('a',17,45000,'1.1.0'),record('b',41,35000,'1.2.0')])]);
  await q('#side').selectOption('A');
  await q('[data-row="0"]').click();
  await q('#panelbody summary').click();
  assert.match(await q('#panelbody details').innerText(),/123,456/);
  await q('#close').click();
  // Intercept the exact text passed to the clipboard without modifying the host clipboard.
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{window.copied=t}}}));
  await q('#export').click();
  assert.match(await q('.reportRange').innerText(),/1\.1\.0.*1\.2\.0/s);
  const preview=await q('#preview').inputValue();
  assert.doesNotMatch(preview,/123,456|\| 17 \||1\.0\.0|secret-/);
  assert.match(preview,/\| main \| outside \| — \| — \| 45,000/);
  assert.match(preview,/\| main \| pair \| 24 \| 45,000 \| 35,000/);
  await q('[data-act=copy]').click();
  assert.equal(await page.evaluate(()=>window.copied),preview);
  const md=await download(page,'[data-act=save]');
  assert.equal(md.buffer.toString().replaceAll('\r\n','\n'),preview);
  await q('#close').click();
  const f=await saveBaseline(page,'B');
  await reviewBaseline(page,f);
  await q('#confirmBaseline').click();
  await q('#currentRange').selectOption({label:'1.2.0'});
  // This deliberately compares a saved summary with its own source.
  assert(await q('#export').isDisabled());
  assert.match(await q('#scopeText').innerText(),/汇总与基线一致/);
  await q('#useAll').click();
  await q('#export').click();
  const report=await q('#preview').inputValue();
  assert.match(report,/\| main \| outside \| — \| — \| 35,000/);
  assert.doesNotMatch(report,/123,456|45,000|\| 24 \||secret-/);
  await assertClean(page);
});

test('同类对比默认显示覆盖和反向提示，交换时按新 A 加权，零匹配及零基准不误报',async t=>{
  const page=await visit(t,{viewport:{width:390,height:844}}),q=s=>page.locator(s);
  const rows=(v,p,count,n,start)=>Array.from({length:count},(_,i)=>{
    const x=JSON.parse(record(start+i,start+i,n,v));
    x.cwd='/example/'+p;
    return JSON.stringify(x);
  });
  await upload(page,[payload('mix.jsonl',[
    ...rows('1.0.0','fast',90,1000,0),...rows('1.0.0','heavy',10,10000,100),
    ...rows('1.1.0','fast',10,500,200),...rows('1.1.0','heavy',90,5000,300)])]);
  assert(await q('#matched').isHidden());
  assert.match(await q('.change').innerText(),/139\.5%/);
  assert.match(await q('.mixCoverage').innerText(),/A 100% · B 100%/);
  assert.match(await q('.mixResult').innerText(),/减少 50.0%/);
  assert.match(await q('.mixNote').innerText(),/方向相反/);
  await q('#swap').click();
  assert.match(await q('.mixResult').innerText(),/增加 100.0%/);
  await q('#language').click();
  assert.match(await q('.mixNote').innerText(),/direction reverses/);
  await q('#match').click();
  assert.match(await q('#matched').innerText(),/A 4,550.*B 9,100/);
  await q('#export').click();
  assert.match(await q('#preview').inputValue(),/opposite directions/);
  await q('#close').click();
  await upload(page,[payload('zero.jsonl',[...rows('1.0.0','x',5,0,0),...rows('1.1.0','y',5,1000,90)])]);
  assert.match(await q('.mixResult').innerText(),/No shared calls/);
  assert.equal(await q('.metrics tbody tr:nth-child(2) td:nth-child(2)').textContent(),'0');
  assert.match(await q('.mixCoverage').innerText(),/A 0% · B 0%/);
  assert.equal(await q('.mixNote').count(),0);
  await upload(page,[payload('partial.jsonl',[...rows('1.0.0','x',5,0,0),
    ...rows('1.0.0','y',5,1000,10),...rows('1.1.0','x',5,1000,90)])]);
  assert.match(await q('.mixResult').innerText(),/Zero baseline/);
  assert.match(await q('.mixCoverage').innerText(),/A 50\.0% · B 100%/);
  assert.doesNotMatch(await q('main').innerText(),/NaN|Infinity|undefined/);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await assertClean(page);
});

test('Windows 日志目录指引、中文路径、CRLF 和大写 NDJSON 后缀，统一脱敏',async t=>{
  const page=await visit(t,{locale:'en-US',viewport:{width:320,height:785}}),q=s=>page.locator(s);
  await q('#import').click();
  assert((await q('.logPaths').innerText()).includes('%USERPROFILE%\\.claude\\projects\\'));
  assert(await q('#panelbody').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await q('#close').click();
  const data=[1,2].map(i=>JSON.stringify({...JSON.parse(record(i,i,i*30000,'1.0.'+i)),
    cwd:'C:\\Users\\Example\\Documents\\项目一'})).join('\r\n');
  await upload(page,[{name:'中文日志.NDJSON',mimeType:'application/x-ndjson',buffer:Buffer.from('\uFEFF'+data+'\r\n')}]);
  assert.match(await q('#project').textContent(),/P1 · 项目一/);
  assert.match(await q('#decomp .total').innerText(),/\+30,000/);
  await q('[data-row="0"]').click();
  assert.match(await q('#panelbody').innerText(),/中文日志\.NDJSON · Line 2/);
  await q('#close').click();
  await q('#export').click();
  assert.doesNotMatch(await q('#preview').inputValue(),/Users|Example|secret-|\.ndjson|\p{Script=Han}/iu);
  await assertClean(page);
});

test('升级日仍含旧调用时，限制版本保留日期，确认状态不跨筛选或快照复用',async t=>{
  const page=await visit(t,{viewport:{width:375,height:667}}),q=s=>page.locator(s);
  const run=(id,n,time,v,write,model)=>Array.from({length:n},(_,i)=>{
    const r=JSON.parse(record(id+i,time+i,write,v));
    r.message.model=model;
    return JSON.stringify(r);
  });
  const old=[...run('old',6,0,'1.0.0',5000,'model-one'),...run('later',4,86400,'1.0.0',5000,'model-one')];
  await upload(page,[payload('old.jsonl',old)]);
  const a=await saveBaseline(page,'all');
  const mixed=[...old,...run('extra',1,20,'1.1.0',20000,'model-two'),...run('new',10,86500,'1.1.0',4000,'model-two')];
  await upload(page,[payload('runs.jsonl',mixed)]);
  await reviewBaseline(page,a);
  await q('#confirmBaseline').click();
  await q('#recentDay').click();
  assert.match(await q('#scopeText').innerText(),/14 次.*4 次.*基线版本/);
  assert(await q('#export').isDisabled());
  assert.equal(await q('.change').count(),0);
  assert.match(await q('#onlyVersion').innerText(),/1\.1\.0/);
  await q('#onlyVersion').click();
  assert.match(await q('#currentRange option:checked').textContent(),/2026-12-01.*1\.1\.0/);
  assert.match(await q('#decomp .total').textContent(),/−10,000/);
  assert.equal(await q('[data-tab=all] span').textContent(),'10');
  await q('#export').click();
  assert.match(await q('#preview').inputValue(),/local day \(redacted\) \(CLI 1\.1\.0\)/);
  assert.doesNotMatch(await q('#preview').inputValue(),/model-one|model-two|secret-|2026-12/);
  await q('#close').click();
  await q('#currentRange').selectOption({label:'2026-12-01'});
  await q('#useAll').click();
  assert.match(await q('#decomp .total').textContent(),/\+10,000/);
  await q('#export').click();
  assert.match(await q('#preview').inputValue(),/4 of 14.*same CLI/);
  assert.match(await q('#preview').inputValue(),/Selected range explicitly confirmed/);
  await q('#close').click();
  await q('#model').selectOption({label:'model-one'});
  assert(await q('#export').isDisabled());
  assert.match(await q('#scopeText').innerText(),/4 次.*4 次/);
  await q('#model').selectOption({label:'model-two'});
  assert.match(await q('#decomp .total').textContent(),/−10,000/);
  await q('#model').selectOption('');
  assert(await q('#export').isDisabled());
  await q('#currentRange').selectOption({label:'1.0.0'});
  assert(await q('#export').isDisabled());
  await q('#language').click();
  assert.match(await q('#scopeText').innerText(),/totals match/);
  await q('#useAll').click();
  assert(await q('#export').isEnabled());
  await q('#currentRange').selectOption({label:'1.1.0'});
  assert.match(await q('#decomp .total').textContent(),/\+10,000/);
  await q('#currentRange').selectOption({label:'1.0.0'});
  assert(await q('#export').isDisabled());
  await assertClean(page);
});

test('时间相同的边界成组切分，导入顺序不翻转方向，整批同时只展示用量',async t=>{
  const page=await visit(t),q=s=>page.locator(s);
  const left=payload('left.jsonl',Array.from({length:10},(_,i)=>record('l'+i,i,1000)));
  const right=payload('right.jsonl',Array.from({length:10},(_,i)=>record('r'+i,i+9,i?1000:81000)));
  for(const sources of [[left,right],[right,left]]){
    await upload(page,sources);
    assert.match(await q('#notice').innerText(),/同一毫秒/);
    assert.match(await q('#decomp .total').textContent(),/\+82,000/);
    assert.match(await q('.metrics tbody tr').first().innerText(),/9\s+11/);
    await q('#swap').click();
    assert.match(await q('#decomp .total').textContent(),/−82,000/);
    await q('#export').click();
    assert.match(await q('#preview').inputValue(),/timestamp/);
    await q('#close').click();
  }
  await upload(page,[payload('tied.jsonl',[record('a',1,5000),record('b',1,20000)])]);
  assert.match(await q('#notice').innerText(),/无法.*先后/);
  assert(await q('#export').isDisabled());
  assert(await q('#swap').isDisabled());
  assert.equal(await q('[data-tab=all] span').textContent(),'2');
  assert.equal(JSON.parse((await saveBaseline(page)).buffer).totals.write,25000);
  await upload(page,[payload('ok.jsonl',[record('c',1,2000),record('d',2,1000)])]);
  assert(await q('#swap').isEnabled());
  assert.match(await q('#decomp .total').textContent(),/−1,000/);
  await assertClean(page);
});

test('疑似副本先核对再导出，排除和恢复都重算组别、前序及快照',async t=>{
  const page=await visit(t,{viewport:{width:390,height:844}}),q=s=>page.locator(s);
  const old=Array.from({length:10},(_,i)=>record('old'+i,i,5000));
  const fresh=Array.from({length:10},(_,i)=>record('new'+i,100+i,i===9?40000:500,'1.2.4'));
  const copy=JSON.parse(fresh.at(-1));delete copy.message.id;delete copy.uuid;
  const first=payload('private-original.jsonl',[...old,...fresh]),weak=payload('weak.jsonl',[JSON.stringify(copy)]);
  for(const order of [[first,weak],[weak,first]]){
    await upload(page,order);
    assert(await q('#export').isDisabled());
    assert(await q('#copyReview').isVisible());
    assert.match(await q('#copySummary').innerText(),/1 条/);
    assert.equal(await q('#decomp .total').innerText(),'— tokens');
    await q('#baseline').click();
    assert.equal(await q('#saveSnapshot').count(),0);
    await q('#close').click();
    await q('#reviewCopies').click();
    const summary=await q('#panelbody').innerText();
    assert.match(summary,/−5,500/);assert.match(summary,/\+34,500/);
    assert.match(summary,/private-original\.jsonl.*20/);
    assert.match(summary,/weak\.jsonl.*1/);
    await q('#excludeCopies').click();
    assert.match(await q('#decomp .total').innerText(),/−5,500/);
    assert.equal(await q('[data-tab=all] span').textContent(),'10');
    await q('#export').click();
    const report=await q('#preview').inputValue();
    assert.match(report,/Suspected copies: 1.*excluded: 1/);
    assert.doesNotMatch(report,/secret-|weak\.jsonl|private-original/);
    await q('#close').click();
    const b=JSON.parse((await saveBaseline(page,'B')).buffer);
    assert.equal(b.totals.write,44500);assert.equal(b.caution,true);
    await q('#reviewCopies').click();
    await q('#keepCopies').click();
    assert.match(await q('#decomp .total').innerText(),/\+34,500/);
    assert.equal(await q('[data-tab=all] span').textContent(),'11');
  }
  await upload(page,[first]);
  assert(await q('#copyReview').isHidden());
  assert.match(await q('#decomp .total').innerText(),/−5,500/);
  await assertClean(page);
});

test('同类复算样本极少时先显示分母，完整比率仍能核对',async t=>{
  const page=await visit(t,{viewport:{width:320,height:720}}),q=s=>page.locator(s);
  const chunk=(v,start,last)=>Array.from({length:100},(_,i)=>{
    const r=JSON.parse(record('id'+(start+i),start+i,i===99?last:2000,v));
    r.cwd=i===99?'/demo/shared':'/demo/project-'+start;
    return JSON.stringify(r);
  });
  await upload(page,[payload('few.ndjson',[...chunk('1.0.0',0,1000),...chunk('1.1.0',100,9000)])]);
  assert.match(await q('.change').innerText(),/4\.0%/);
  assert.match(await q('.mixNote').innerText(),/A 1 \/ 100 · B 1 \/ 100/);
  assert.doesNotMatch(await q('#match').innerText(),/800\.0%/);
  await q('#match').click();
  assert.match(await q('#matched').innerText(),/800\.0%/);
  await q('#language').click();
  assert.match(await q('.mixNote').innerText(),/fewer than 10/);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
  await assertClean(page);
});

test('1 对 241 次调用时单点无面积，两组互换后仍可鼠标和键盘定位大组峰值',async t=>{
  const page=await visit(t),q=s=>page.locator(s);
  const many=Array.from({length:241},(_,i)=>record('b'+i,i+1,i===240?388888:300,'1.2.4'));
  await upload(page,[payload('uneven.jsonl',[record('a',0,12000),...many])]);
  for(const side of ['B','A']){
    const all=await q('#caption').innerText();
    assert.match(all,side==='B'?/A 1 段，B 48 段/:/A 48 段，B 1 段/);
    assert.equal(await q('#graph .area').count(),side==='B'?1:0);
    assert.equal(await q('#graph .curve').count(),1);
    const peak=await q('#graph svg>circle').nth(side==='B'?1:0).boundingBox();
    await page.mouse.click(peak.x+peak.width/2,peak.y+peak.height/2);
    assert.match(await q('#panelbody').innerText(),/388,888/);
    await q('#close').click();
    await q('.hit').press('Home');
    if(!(await q('#tip').innerText()).includes('当前 '+side))await q('.hit').press('ArrowUp');
    await q('.hit').press('End');
    assert.match(await q('#tip').innerText(),/第 48 段/);
    await q('.hit').press('Enter');
    assert.match(await q('#panelbody').innerText(),/388,888/);
    await q('#close').click();
    await q('.hit').press('ArrowDown');
    await q('.hit').press('Enter');
    assert.match(await q('#panelbody').innerText(),/12,000/);
    await q('#close').click();
    await q('#swap').click();
  }
  await assertClean(page);
});

test('子代理 NDJSON 通过选文件与拖放归因一致，Windows 等价路径能匹配',async t=>{
  const page=await visit(t,{locale:'en-US'}),q=s=>page.locator(s);
  const make=(s,cwd,version)=>{
    const r=JSON.parse(record(s,s,9000,version));delete r.isSidechain;r.cwd=cwd;
    return JSON.stringify(r);
  };
  const body=[make(1,'C:\\Users\\Example\\app','1.0.0'),make(2,'C:/Users/Example/app/','1.1.0')];
  const name='agent-example.NDJSON';
  for(const drag of [false,true]){
    if(drag){
      await q('#import').click();
      await q('#drop').evaluate((target,{body,name})=>{
        const dataTransfer=new DataTransfer();dataTransfer.items.add(new File([body.join('\n')],name));
        target.dispatchEvent(new DragEvent('drop',{dataTransfer,bubbles:true,cancelable:true}));
      },{body,name});
      await q('#panel').waitFor({state:'hidden'});
    }else await upload(page,[payload(name,body)]);
    assert.equal(await q('#project option').count(),2);
    assert.match(await q('.mixCoverage').innerText(),/A 100% · B 100%/);
    await q('[data-tab=all]').click();
    await q('[data-row="0"]').click();
    assert.match(await q('#panelbody').innerText(),/Subagent.*inferred from file or folder/);
    await q('#close').click();
    await q('#export').click();
    assert.match(await q('#preview').inputValue(),/Subagent roles inferred.* 2 /);
    assert.doesNotMatch(await q('#preview').inputValue(),/Users|Example|secret-/);
    await q('#close').click();
  }
  await assertClean(page);
});

test('短屏下键盘翻页和导出操作保持可见，预览滚动不遮住操作',async t=>{
  const page=await visit(t),q=s=>page.locator(s);
  const visible=async selector=>q(selector).evaluate(e=>{
    const r=e.getBoundingClientRect();
    return r.top>=0&&r.bottom<=innerHeight&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===e;
  });
  for(const width of [320,375]){
    await page.setViewportSize({width,height:width===320?568:667});
    await q('[data-tab=all]').click();
    await q('#next').focus();await page.keyboard.press('Enter');
    assert(await visible('#next'));
    assert(await q('#next').evaluate(el=>el===document.activeElement));
    await q('#export').click();
    for(const more of [false,true]){
      if(more)await q('.reportContent summary').click();
      assert(await visible('[data-act=copy]'));
      assert(await visible('[data-act=save]'));
    }
    await q('#close').click();
    await q('#language').click();
  }
  await assertClean(page);
});

test('筛选后核对多页疑似副本，保持当前快照和筛选，重新核验范围',async t=>{
  const page=await visit(t),q=s=>page.locator(s);
  const old=Array.from({length:10},(_,i)=>record('old'+i,i,5000));
  await upload(page,[payload('base.jsonl',old)]);
  const saved=await saveBaseline(page,'all');
  const fresh=Array.from({length:10},(_,i)=>record('new'+i,100+i,4000,'1.2.4'));
  const weak=fresh.slice(0,6).map(s=>{
    const r=JSON.parse(s);delete r.message.id;delete r.uuid;
    return JSON.stringify(r);
  });
  await upload(page,[payload('first.jsonl',[...old,...fresh]),payload('second.ndjson',weak)]);
  await reviewBaseline(page,saved);await q('#confirmBaseline').click();
  await q('#project').selectOption('1');
  await q('#reviewCopies').click();
  await q('#toggleCopies').click();
  assert(await q('#excludeCopies').isDisabled());
  await q('#toggleCopies').click();
  assert.equal(await q('#copyList input:checked').count(),5);
  await q('#copyList input').first().uncheck();
  await q('#copiesNext').click();
  assert.equal(await q('#copyList input').count(),1);
  await q('#copiesPrev').click();
  assert.equal(await q('#copyList input').first().isChecked(),false);
  await q('#excludeCopies').click();
  assert.equal(await q('#project').inputValue(),'1');
  assert(await q('#scopeReview').isVisible());
  await q('#useAll').click();
  assert.match(await q('#decomp .total').textContent(),/\+44,000/);
  await q('#reviewCopies').click();
  await q('#copyList input').first().check();
  await q('#excludeCopies').click();
  assert(await q('#export').isDisabled());
  await q('#onlyVersion').click();
  assert.match(await q('#decomp .total').textContent(),/−10,000/);
  await assertClean(page);
});

test('角色无法推断时保留用量，显示实际口径且不与明确主会话配对',async t=>{
  const page=await visit(t,{viewport:{width:320,height:670}}),q=s=>page.locator(s);
  const noRole=JSON.parse(record('unmarked',3,25000,'1.0.2'));
  delete noRole.isSidechain;
  await upload(page,[payload('a.jsonl',[record('old',1,9000,'1.0.1'),JSON.stringify(noRole)])]);
  assert.match(await q('#notice').innerText(),/未标明/);
  assert.match(await q('.mixResult').innerText(),/无匹配/);
  assert.match(await q('#decomp .total').innerText(),/\+16,000/);
  await q('#role').selectOption('core');
  assert.match(await q('.records tbody').innerText(),/未标明/);
  await q('#language').click();
  assert.match(await q('#role option:checked').innerText(),/unknown/);
  await q('#export').click();
  const report=await q('#preview').inputValue();
  assert.match(report,/Unknown roles are included/);
  assert.match(report,/\| unknown \|/);
  assert.doesNotMatch(report,/secret|a\.jsonl/);
  await q('#close').click();await q('#reset').click();
  assert.equal(await q('#role option[value=core]').innerText(),'Main');
  await assertClean(page);
});

test('整理大文件时可取消并保留原结果，下一次导入与快照不会复用半成品',async t=>{
  const page=await visit(t),q=s=>page.locator(s);
  const original=await q('#decomp .total').innerText();
  // Hold the first cohort while the app still owns the previous analysis.
  await page.evaluate(()=>{
    const yieldToUI=CacheEngine.yieldToUI;
    CacheEngine.yieldToUI=signal=>new Promise(resolve=>{
      CacheEngine.yieldToUI=yieldToUI;
      window.resumeImport=()=>resolve(yieldToUI(signal));
    });
    const lines=Array.from({length:33000},(_,i)=>JSON.stringify({type:'assistant',
      sessionId:'run',cwd:'/test',isSidechain:false,version:i<16500?'2.0.0':'2.0.1',
      timestamp:new Date(Date.UTC(2026,11,2)+1000*i).toISOString(),
      message:{id:'local-'+i,model:'test',usage:{input_tokens:1,cache_read_input_tokens:0,
        cache_creation_input_tokens:i<16500?40:30}}}));
    window.putLarge=()=>{
      const dt=new DataTransfer();dt.items.add(new File([lines.join('\n')],'test.jsonl'));
      const input=document.getElementById('files');input.files=dt.files;
      input.dispatchEvent(new Event('change'));
    };
  });
  await q('#import').click();
  await page.evaluate(()=>window.putLarge());
  await page.waitForFunction(()=>!!window.resumeImport);
  await q('[data-act=stop]').click();
  await page.evaluate(()=>window.resumeImport());
  assert.equal(await q('#decomp .total').innerText(),original);
  assert(await q('#panel').isHidden());
  const retry=async()=>{
    await q('#import').click();await page.evaluate(()=>window.putLarge());
    await q('#panel').waitFor({state:'hidden'});
  };
  await retry();
  assert.match(await q('#decomp .total').innerText(),/−165,000/);
  const saved=await saveBaseline(page,'A');
  await reviewBaseline(page,saved);await q('#confirmBaseline').click();await q('#useAll').click();
  await retry();
  assert(await q('#export').isDisabled());
  await q('#onlyVersion').click();
  assert.match(await q('#decomp .total').innerText(),/−165,000/);
  await assertClean(page);
});

test('贡献条共用起点与刻度，短屏标签和强制颜色下的数值可核对',async t=>{
  const page=await visit(t,{locale:'en-US'}),q=s=>page.locator(s);
  async function scale(){
    const {tracks,swap,overflows}=await page.evaluate(()=>{
      const rect=el=>el.getBoundingClientRect();
      const tracks=Array.from(document.querySelectorAll('.impact i'),el=>({
        x:rect(el).left,width:rect(el).width,fill:rect(el.firstChild).width,
        amount:Math.abs(Number(el.nextElementSibling.textContent.replaceAll(',','').replace('−','-')))
      }));
      const swap=rect(document.querySelector('#swap')).width;
      const overflows=document.documentElement.scrollWidth>innerWidth+1;
      return {tracks,swap,overflows};
    });
    assert.equal(overflows,false);
    assert(swap>=24);
    assert.equal(tracks.length,2);
    assert(Math.abs(tracks[0].x-tracks[1].x)<1);
    assert(Math.abs(tracks[0].width-tracks[1].width)<1);
    const largest=Math.max(...tracks.map(r=>r.amount));
    for(const r of tracks){
      assert(r.width>12);
      assert(Math.abs(r.width*r.amount/largest-r.fill)<1);
    }
  }
  const large=Array.from({length:14},(_,i)=>record(i,i,i<5?6000000000:9000000000,i<5?'1.0.0':'1.1.0'));
  for(const rows of [null,large]){
    if(rows)await upload(page,[payload('large.jsonl',rows)]);
    for(const width of [320,390,768,905,1160,1440]){
      await page.setViewportSize({width,height:720});
      await scale();await q('#language').click();await scale();await q('#language').click();
    }
  }
  if(engine==='chromium'){
    await page.emulateMedia({forcedColors:'active'});
    await scale();
    for(const selector of ['.impact em','.share b']){
      if(selector==='.share b')await q('[data-tab=sessions]').click();
      assert(await q(selector).first().evaluate(el=>getComputedStyle(el).backgroundColor!==getComputedStyle(el.parentElement).backgroundColor));
    }
  }
  await assertClean(page);
});
