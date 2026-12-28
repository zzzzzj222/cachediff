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
  await q('#export').click();
  assert.match(await q('#preview').inputValue(),/SYNTHETIC DEMO/);
  await assertClean(page);
});
