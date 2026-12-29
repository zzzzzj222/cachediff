'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const E=require('./engine.js');
const Snapshot=require('./snapshot.js');
const demo=require('./demo.js');

function load(lines){
  const r=E.reader();
  lines.forEach((line,i)=>r.add(line,'secret-name.jsonl',i+1,0));
  const result=r.finish();
  E.annotate(result.rows);
  return result;
}
const data=load(demo().trim().split('\n'));
const save=(rows,scope='all',q=data.quality)=>Snapshot.create(rows,E.stats(rows),scope,q);
const encode=b=>JSON.stringify(b,null,2)+'\n';
const read=b=>Snapshot.parse(encode(b));
const one=(usage,version='1.0.0')=>JSON.stringify({
  type:'assistant',sessionId:'secret-session',cwd:'/secret-path',timestamp:'2026-12-03T11:26:02Z',version,
  message:{id:'secret-id',content:'secret-content',model:'secret-model',usage}
});

test('未决冲突或归属不明的记录只在快照中保留质量提示，隐藏冲突证据',()=>{
  const usage={input_tokens:1,cache_read_input_tokens:1,cache_creation_input_tokens:24000};
  const source=JSON.parse(one(usage));
  const line=(id,v)=>JSON.stringify({...source,version:v,requestId:'secret-request',
    uuid:'secret-row',message:{...source.message,id}});
  for(const [key,lines] of [
    ['unresolved',[line('a','1.0.0'),line('a','2.0.0')]],
    ['ambiguous',[line('a','1.0.0'),line('b','1.0.0'),line(undefined,'1.0.0')]]
  ]){
    const {rows,quality}=load([...lines,one(usage)]);
    assert.equal(quality[key],1);
    assert.equal(quality.conflict,0);
    const b=read(save(rows,'all',quality));
    assert.equal(b.caution,true);
    assert.equal(b.totals.n,key==='unresolved'?1:3);
    assert.doesNotMatch(encode(b),/secret|examples|linked|ambiguous|unresolved|\.jsonl/);
  }
});

test('快照还原全部指标，用原始记录或汇总做变化拆解结果相同',()=>{
  const a=data.rows.filter(r=>r.version==='2.1.337');
  const b=data.rows.filter(r=>r.version==='2.1.346');
  const baseline=save(a,'version');
  assert.deepEqual(baseline,require('../docs/example-baseline.json'));
  assert.equal(baseline.format,'cachediff.baseline');
  assert.equal(baseline.schema,1);
  assert.equal(baseline.sample,true);
  assert.equal(baseline.cli,'2.1.337');
  assert.equal(baseline.caution,false);
  const restored=Snapshot.stats(Snapshot.parse('\uFEFF'+encode(baseline)));
  assert.deepEqual(restored,E.stats(a));
  assert.deepEqual(E.breakdown(restored,E.stats(b)),E.breakdown(E.stats(a),E.stats(b)));
  assert.equal(E.breakdown(restored,E.stats(b)).total,5076287);
  assert.equal(save(data.rows).cli,null);
  for(const scope of ['all','version','day','week','first','second']){
    const slice=a.slice(0,39);
    assert.deepEqual(Snapshot.stats(read(save(slice,scope))),E.stats(slice));
  }
});

test('快照严格限制字段，省略原始内容、时间、标识和非常规版本名',()=>{
  for(const version of [undefined,'v1.22.10000','1.2.3-beta','release-branch','数字','<img onerror=alert()>','1.2.3/secret-path']){
    const {rows,quality}=load([one({cache_creation_input_tokens:500},version)]);
    const b=save(rows,'all',quality);
    assert.deepEqual(Object.keys(b).sort(),['caution','cli','format','models','projects','sample','schema','scope','totals']);
    assert.deepEqual(Object.keys(b.totals).sort(),['flags','input','long','n','output','read','sessions','short','subN','subWrite','topWrite','write']);
    assert.doesNotMatch(encode(b),/secret|2026|11:26|数字|onerror|beta|branch|jsonl/);
    assert.equal(b.cli,version===undefined?'1.0.0':version.startsWith('v1.')?version:null);
    assert.equal(b.sample,false);
    assert.equal(b.caution,true);
    assert.equal(Snapshot.stats(read(b)).fraction,null);
  }
});

test('写入为零、读取或输出缺失、未标期限，往返后仍可区分零和未知值',()=>{
  const make=usage=>{
    const {rows,quality}=load([one(usage)]);
    return read(save(rows,'all',quality));
  };
  const empty=make({cache_creation_input_tokens:0,input_tokens:1,cache_read_input_tokens:0});
  const s=Snapshot.stats(empty);
  assert.equal(s.topShare,null);
  assert.equal(s.fraction,0);
  assert.equal(s.avg,0);
  assert.equal(s.output,null);
  assert.equal(empty.caution,false);
  const partial=make({cache_creation_input_tokens:45000,input_tokens:1});
  assert.equal(partial.caution,true);
  assert.equal(partial.totals.flags,0);
  assert.equal(partial.totals.read,null);
  assert.equal(partial.totals.long,0);
  assert.equal(Snapshot.stats(partial).fraction,null);
  assert.equal(Snapshot.stats(partial).topShare,1);
});

test('格式、数量、计数范围和字段关系不正确时拒绝文件',()=>{
  const good=save(data.rows);
  const reject=changes=>assert.throws(()=>read({...good,...changes}),/invalid/);
  for(const changes of [{format:'other'},{sample:1},{path:'private'},{projects:0},{models:-1},
    {caution:0},{scope:'recent'},{cli:'2.1.0 injected'},{totals:null},{totals:[]},
    {projects:good.totals.n+1},{models:good.totals.n+1}])reject(changes);
  for(const changes of [{n:0},{n:2**32},{n:1.1},{subN:-1},{subN:0},{subN:good.totals.n},
    {sessions:0},{sessions:1},{sessions:good.totals.n+1},{flags:good.totals.n+1},
    {write:0},{write:1e16},{short:good.totals.write+1},{long:good.totals.write+1},
    {subWrite:good.totals.write+1},{topWrite:good.totals.write},{topWrite:1},
    {read:-1},{read:null},{output:'100'},{input:1.1},{extra:5},{write:undefined}])
    reject({totals:{...good.totals,...changes}});
  const {rows,quality}=load([one({cache_creation_input_tokens:0,input_tokens:1,cache_read_input_tokens:0,output_tokens:0})]);
  const zero=save(rows,'all',quality);
  assert.throws(()=>read({...zero,totals:{...zero.totals,input:0}}),/invalid/);
  assert.throws(()=>read({...good,schema:2}),/schema/);
  assert.throws(()=>save([]),/invalid/);
  assert.throws(()=>Snapshot.create(data.rows.slice(1),E.stats(data.rows),'all',{}),/invalid/);
});

test('16 KiB 上限按字节执行，解析异常不会补值或改变原快照',()=>{
  const good=save(data.rows),text=encode(good);
  assert.deepEqual(Snapshot.parse(text.padEnd(Snapshot.limit)),good);
  assert.throws(()=>Snapshot.parse(text.padEnd(Snapshot.limit+1)),/size/);
  assert.throws(()=>Snapshot.parse('字'.repeat(6000)),/size/);
  for(const bad of ['null','[]','0','{"__proto__":{"format":"cachediff.baseline"}}',text+text,'{'])
    assert.throws(()=>Snapshot.parse(bad),/invalid/);
  const s=Snapshot.stats(good);
  s.n=0;
  assert.equal(encode(good),text);
});

test('合成与非合成记录混入同一批时拒绝生成快照，无论文件顺序如何',()=>{
  const lines=[one({cache_creation_input_tokens:25000}),demo().split('\n')[0]];
  for(const input of [lines,[...lines].reverse()]){
    const {rows,quality}=load(input);
    assert.equal(quality.mixed,true);
    assert.throws(()=>save(rows,'all',quality),/invalid/);
  }
});

test('复测范围按最终 B 计数，跨版本同日、仅剩旧模型和相同汇总都须核对',()=>{
  const old=data.rows.filter(r=>r.version==='2.1.337').slice(0,10);
  const fresh=data.rows.filter(r=>r.version==='2.1.346').slice(0,10);
  const a=save(old);
  const check=(rows,mode='day',multiple=true,days=1)=>{
    const versions=new Map();
    const c=Snapshot.coverage(rows,versions);
    assert.equal(c.projects,new Set(rows.map(r=>r.project)).size);
    return Snapshot.review(a,E.stats(rows),versions,mode,multiple,days);
  };
  const mixed=check([...old.slice(-4),...fresh]);
  assert.equal(mixed.required,true);
  assert.equal(mixed.same,4);
  assert.equal(mixed.alternative,'2.1.346');
  assert.equal(check(old.slice(-4)).required,true);
  assert.equal(check(old,'version').required,true);
  assert.equal(check(old,'day',false).required,true);
  assert.equal(check(old.map(r=>({...r,version:'v2.1.337'}))).same,10);
  assert.equal(check(fresh).required,false);
  assert.equal(check(fresh,'all',true,2).required,true);
  assert.equal(check(old.slice(0,4),'day',false).required,false);
  assert.equal(check([]).required,false);
  assert.equal(check([...old,...fresh,{...old[0],version:'local'}]).alternative,null);
  assert.equal(check([...old,{...fresh[0],version:'not-a-version'}]).alternative,null);
  assert.equal(check([...old,...fresh],'week').required,true);
});

test('疑似副本只在快照保留质量标志',()=>{
  const usage={input_tokens:1,output_tokens:1,cache_read_input_tokens:3,cache_creation_input_tokens:500};
  const row={...JSON.parse(one(usage)),requestId:'secret-request',uuid:'secret-row'};
  const weak=structuredClone(row);
  delete weak.message.id;
  delete weak.uuid;
  const {rows,quality}=load([JSON.stringify(row),JSON.stringify(weak)]);
  assert.equal(quality.suspects.length,1);
  const b=save(rows.slice(0,1),'all',quality);
  assert.equal(b.caution,true);
  assert.doesNotMatch(encode(b),/secret|suspect|filename|\\.jsonl/);
});
