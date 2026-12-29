// Browser UI benchmark using synthetic JSONL only. See README for the measurement scope.
'use strict';
const playwright = require('playwright');
const { mkdtempSync, appendFileSync, rmSync, statSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { strict: assert } = require('node:assert');
const engine=process.env.PW_ENGINE||'chromium';
assert(['chromium','webkit','firefox'].includes(engine));
const slowdown=Number(process.env.CACHEDIFF_CPU||1);
assert(slowdown===1||(engine==='chromium'&&slowdown===4),'Only Chromium supports CACHEDIFF_CPU=4');
const n=Number(process.env.CACHEDIFF_ROWS||100000);
assert([100000,300000].includes(n),'CACHEDIFF_ROWS must be 100000 or 300000');
const copies=process.env.CACHEDIFF_COPIES||'none';
assert(['none','exact','stripped'].includes(copies),'CACHEDIFF_COPIES must be none, exact or stripped');
const ids=process.env.CACHEDIFF_IDS==='1'||copies!=='none';
function sample(path) {
  let buffer='', seed=29;
  for(let i=0;i<n;i++) {
    seed=seed*16807%2147483647;
    const sub=i%3===1, write=seed%65000;
    const r={type:'assistant',sessionId:'s'+Math.floor(i/100),cwd:'/example/project-'+i%2,
      timestamp:new Date(Date.UTC(2026,11,1)+1000*i).toISOString(),
      version:i<n/2?'1.0.0':'1.1.0',isSidechain:sub,agentId:sub?'worker':undefined,
      message:{id:'msg_'+i,model:'claude-opus-4-6',role:'assistant',
        usage:{input_tokens:200,output_tokens:400,cache_read_input_tokens:seed%7000,cache_creation_input_tokens:write}}};
    if(ids){r.requestId='req-'+i;r.uuid='example-row-'+i}
    buffer+=JSON.stringify(r)+'\n';
    if(copies!=='none'){
      if(copies==='stripped')delete r.message.id;
      buffer+=JSON.stringify(r)+'\n';
    }
    if(i%1000===999){appendFileSync(path,buffer);buffer=''}
  }
  if(buffer)appendFileSync(path,buffer);
}
async function run(browser,html,file) {
  const page=await browser.newPage({offline:true,viewport:{width:1366,height:900},timezoneId:'UTC'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  try {
    await page.goto(pathToFileURL(resolve(html)).href);
    await page.locator('#import').click();
    const client=slowdown>1&&await page.context().newCDPSession(page);
    if(client)await client.send('Emulation.setCPUThrottlingRate',{rate:slowdown});
    await page.evaluate(()=>{
      window.longestTaskMs=null;
      if(PerformanceObserver.supportedEntryTypes?.includes('longtask')){
        // Zero denotes no observed task at the 50 ms reporting threshold.
        window.longestTaskMs=0;
        const obs=new PerformanceObserver(list=>collect(list.getEntries()));
        const collect=entries=>{
          for(const e of entries)if(e.startTime>=window.startRead&&(!window.readyTime||e.startTime<window.startRead+window.readyTime))
            window.longestTaskMs=Math.max(window.longestTaskMs,Math.round(e.duration));
        };
        obs.observe({type:'longtask'});
        window.finishTiming=()=>{collect(obs.takeRecords());obs.disconnect()};
      }
      document.querySelector('#files').addEventListener('change',()=>{window.startRead=performance.now()},{capture:true});
      const panel=document.querySelector('#panel');
      new MutationObserver(()=>{
        if(!panel.open && !window.readyTime)window.readyTime=performance.now()-window.startRead;
      }).observe(panel,{attributeFilter:['open']});
    });
    await page.locator('#files').setInputFiles(file);
    await page.waitForFunction(()=>window.readyTime);
    if(client)await client.send('Emulation.setCPUThrottlingRate',{rate:1});
    assert.equal(await page.locator('[data-tab=all] span').textContent(),(n/2).toLocaleString('en-US'));
    const result=await page.evaluate(n=>{
      window.finishTiming?.();
      const click=sel=>{
        const btn=document.querySelector(sel), t=performance.now();
        if(!btn||btn.disabled)throw Error('Benchmark action unavailable: '+sel);
        btn.click();
        void document.body.offsetHeight;
        return performance.now()-t;
      };
      const repeat=(n,fn)=>Array.from({length:n},fn);
      const first=click('[data-tab=all]');
      click('#next');
      const pages=repeat(15,()=>click('#next'));
      const swaps=repeat(5,()=>click('#swap'));
      const reopen=repeat(5,()=>{
        click('[data-tab=marked]');
        return click('[data-tab=all]');
      });
      window.measureProject=(index,expected)=>{
        const select=document.querySelector('#project'),t=performance.now();
        select.selectedIndex=index;
        select.dispatchEvent(new Event('change',{bubbles:true}));
        void document.body.offsetHeight;
        const elapsed=performance.now()-t;
        const count=document.querySelector('[data-tab=all] span').textContent;
        if(count!==expected.toLocaleString('en-US'))throw Error('Unexpected filter count: '+count);
        return +elapsed.toFixed(1);
      };
      const filterMs=window.measureProject(1,n/4),clearFilterMs=window.measureProject(0,n/2);
      const median=ns=>+ns.sort((a,b)=>a-b)[Math.floor(ns.length/2)].toFixed(1);
      click('#swap'); // Restore A=1.0.0 and B=1.1.0 for the snapshot check.
      return {importMs:Math.round(window.readyTime),longestTaskMs:window.longestTaskMs,firstSortMs:+first.toFixed(1),pageMs:median(pages),
        swapMs:median(swaps),reopenMs:median(reopen),filterMs,clearFilterMs};
    },n);
    if(await page.locator('#currentRange').count()){
      const q=s=>page.locator(s);
      const expected=await q('#decomp .total').innerText();
      await q('#baseline').click();
      await q('#snapshotScope').selectOption('A');
      const [download]=await Promise.all([page.waitForEvent('download'),q('#saveSnapshot').click()]);
      await q('#snapshotFile').setInputFiles(await download.path());
      await q('#confirmBaseline').click();
      await q('#currentRange').selectOption({label:'1.1.0'});
      await q('[data-tab=all]').click();
      Object.assign(result,await page.evaluate(n=>({
        snapshotFilterMs:window.measureProject(1,n/4),
        snapshotClearMs:window.measureProject(0,n/2),
        snapshotRefilterMs:window.measureProject(1,n/4),
        snapshotRepeatClearMs:window.measureProject(0,n/2)
      }),n));
      assert.equal(await q('#decomp .total').innerText(),expected);
      assert(await q('#export').isEnabled());
    }
    assert.deepEqual(errors,[]);
    return result;
  } finally {await page.close()}
}
async function main() {
  const dir=mkdtempSync(join(tmpdir(),'cachediff-bench-'));
  const file=join(dir,'fake.jsonl');
  let browser;
  try {
    const fallback=engine==='chromium'?process.env.CHROMIUM_PATH:engine==='webkit'?process.env.WEBKIT_PATH:undefined;
    browser=await playwright[engine].launch({executablePath:process.env.PW_EXECUTABLE||fallback});
    sample(file);
    console.log({engine,browser:browser.version(),slowdown,calls:n,rows:copies==='none'?n:2*n,ids,copies,bytes:statSync(file).size});
    const variants=process.argv.length>2?process.argv.slice(2):['CacheDiff.html'];
    for(let i=0;i<3;i++)for(const html of i%2?[...variants].reverse():variants){
      console.log(html,JSON.stringify(await run(browser,html,file)));
    }
  } finally {
    rmSync(dir,{recursive:true,force:true});
    await browser?.close();
  }
}
main().catch(e=>{console.error(e);process.exitCode=1});
