// Browser UI benchmark using synthetic JSONL only. See README for the measurement scope.
'use strict';
const { chromium } = require('playwright');
const { mkdtempSync, appendFileSync, rmSync, statSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { strict: assert } = require('node:assert');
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
  try {
    await page.goto(pathToFileURL(resolve(html)).href);
    await page.locator('#import').click();
    await page.evaluate(()=>{
      window.startRead=0;
      document.querySelector('#files').addEventListener('change',()=>{window.startRead=performance.now()},{capture:true});
      const panel=document.querySelector('#panel');
      new MutationObserver(()=>{
        if(!panel.open && !window.readyTime)window.readyTime=performance.now()-window.startRead;
      }).observe(panel,{attributeFilter:['open']});
    });
    await page.locator('#files').setInputFiles(file);
    await page.waitForFunction(()=>window.readyTime);
    assert.equal(await page.locator('[data-tab=all] span').textContent(),(n/2).toLocaleString('en-US'));
    return await page.evaluate(n=>{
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
      const filter=(index,expected)=>{
        const select=document.querySelector('#project'),t=performance.now();
        select.selectedIndex=index;
        select.dispatchEvent(new Event('change',{bubbles:true}));
        void document.body.offsetHeight;
        const elapsed=performance.now()-t;
        const count=document.querySelector('[data-tab=all] span').textContent;
        if(count!==expected.toLocaleString('en-US'))throw Error('Unexpected filter count: '+count);
        return +elapsed.toFixed(1);
      };
      const filterMs=filter(1,n/4),clearFilterMs=filter(0,n/2);
      const median=ns=>+ns.sort((a,b)=>a-b)[Math.floor(ns.length/2)].toFixed(1);
      return {importMs:Math.round(window.readyTime),firstSortMs:+first.toFixed(1),pageMs:median(pages),
        swapMs:median(swaps),reopenMs:median(reopen),filterMs,clearFilterMs};
    },n);
  } finally {await page.close()}
}
async function main() {
  const dir=mkdtempSync(join(tmpdir(),'cachediff-bench-'));
  const file=join(dir,'fake.jsonl');
  let browser;
  try {
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
    sample(file);
    console.log({browser:browser.version(),calls:n,rows:copies==='none'?n:2*n,ids,copies,bytes:statSync(file).size});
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
