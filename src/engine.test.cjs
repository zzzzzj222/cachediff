'use strict';
// Node.js 22+ · node --test engine.test.cjs · synthetic fixtures only
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {reader, parse, annotate, stats, breakdown, bins, day, week, sessionStats, matchedMeans, pack, unpack} = require('./engine.js');

const base = Date.parse('2026-12-01T12:00:00.000Z');
const fixture = (id, seconds=0, usage={}, props={}, message={}) => JSON.stringify({
  type:'assistant', timestamp:new Date(base + seconds * 1000).toISOString(),
  sessionId:'s1', cwd:'/mock/测试', version:'2.0.0',
  message:{id, model:'test-model-a', usage:{input_tokens:1,output_tokens:1,
      cache_read_input_tokens:0,cache_creation_input_tokens:usage.cache_creation?undefined:0,...usage},...message},
  ...props
});
const read = (...lines) => {
  const r = reader();
  lines.forEach((line,i)=>r.add(line,'example.jsonl',i+1,0));
  return r.finish();
};
const write = n => ({cache_creation_input_tokens:n});
const sub = {agentId:'sub-1',isSidechain:true};

test('助手消息去重，选择最完整的输出快照，保留对应的行号和用量', ()=>{
  const {rows,quality} = read(
    fixture('a',0,{...write(150),output_tokens:1}),
    fixture('a',1,{...write(175),output_tokens:23}),
    fixture('a',2,{...write(190),output_tokens:7}),
    fixture('b',2,{...write(10),output_tokens:4}),
    fixture('b',2,{...write(10),output_tokens:4})
  );
  assert.equal(quality.duplicates,3);
  assert.equal(quality.conflict,2);
  assert.equal(rows.length,2);
  assert.equal(rows[0].no,2);
  assert.equal(stats(rows).write,185);
  assert.equal(stats(rows).output,27);
});

test('主记录与子代理副本输出相同，即使副本时间更晚，导入顺序也不应改变归属', ()=>{
  const entries = [
    [fixture('a',0,write(37000)),'main.jsonl',1,0],
    [fixture('a',1,write(37000),sub),'subagents/agent-a.jsonl',1,1]
  ];
  for (const ordered of [entries,[...entries].reverse()]) {
    const r=reader();
    ordered.forEach(args=>r.add(...args));
    const {rows,quality}=r.finish();
    assert.equal(quality.duplicates,1);
    assert.equal(quality.conflict,0);
    assert.equal(stats(rows).subWrite,0);
    assert.equal(rows[0].file,0);
  }
});

test('缺少消息 ID 时使用请求 ID、UUID，均缺失时按文件和行独立保留', ()=>{
  const r=reader();
  for(const file of [0,1]){
    r.add(fixture(undefined,0,{}, {requestId:'r7'}),'file.jsonl',1,file);
    r.add(fixture(undefined,1,{}, {uuid:'u7'}),'file.jsonl',2,file);
    r.add(fixture(undefined,2),'file.jsonl',3,file);
    r.add(fixture(undefined,2),'file.jsonl',4,file);
  }
  const {rows,quality}=r.finish();
  assert.equal(rows.length,6);
  assert.equal(quality.duplicates,2);
  assert.equal(quality.missingID,6);
});

test('跨文件只有一份副本缺消息 ID，按会话、请求和行 ID 唯一归并，顺序无关',()=>{
  const props={requestId:'req',uuid:'line'};
  const pairs=[fixture('m',3,write(40000),props),fixture(undefined,3,write(40000),props)];
  for(const order of [pairs,pairs.slice().reverse()]){
    const r=reader();
    order.forEach((line,i)=>r.add(line,'log-'+i+'.jsonl',1,i));
    const {rows,quality}=r.finish();
    assert.equal(rows.length,1);
    assert.equal(quality.duplicates,1);
    assert.equal(quality.linked,1);
    assert.equal(quality.conflict,0);
    assert.equal(stats(annotate(rows)).write,40000);
    assert.equal(rows[0].kind,'first');
  }
  const rescued=read(fixture('m',3,{cache_creation_input_tokens:undefined},props),
    fixture(undefined,3,write(40000),props));
  assert.equal(rescued.rows[0].write,40000);
  assert.equal(rescued.quality.missingWrite,0);
});

test('多个消息共用请求时不合并有效消息，不能唯一匹配的弱副本单列',()=>{
  const props={requestId:'req',uuid:'line'};
  const data=[fixture('m1',0,write(10),props),fixture('m2',0,write(20),props),
    fixture(undefined,0,write(10),props)];
  for(const order of [data,data.slice().reverse(),[data[1],data[2],data[0]]]){
    const {rows,quality}=read(...order);
    assert.equal(rows.length,2);
    assert.equal(stats(rows).write,30);
    assert.equal(quality.ambiguous,1);
    assert.equal(quality.linked,0);
  }
  const other=read(fixture('m1',0,write(10),props),
    fixture('m2',0,write(20),{...props,uuid:'next'}),
    fixture(undefined,0,write(20),{...props,uuid:'next'}),
    fixture(undefined,0,write(50),{...props,sessionId:'another'}),
    fixture(undefined,0,write(60),{...props,requestId:'another'}));
  assert.equal(other.rows.length,4);
  assert.equal(stats(other.rows).write,140);
  assert.equal(other.quality.linked,1);
});

test('去重使用完整标识，长前缀和分隔符不造成错误合并',()=>{
  const prefix='x'.repeat(650);
  const common={sessionId:'s',requestId:'a\u0000b',uuid:'c'};
  const result=read(
    fixture(prefix+'1',0,write(10),common),
    fixture(prefix+'2',1,write(20),{...common,uuid:prefix+'u'}),
    fixture(undefined,2,write(30),{...common,uuid:prefix+'v'}),
    fixture(undefined,3,write(40),{...common,sessionId:'s\u0000a',requestId:'b'}),
    fixture(undefined,0,write(10),common)
  );
  assert.equal(result.quality.linked,1);
  assert.equal(result.quality.duplicates,1);
  assert.equal(stats(result.rows).write,100);
});

test('同优先级冲突不猜测写入量，截断连续标记，后到的确定快照可消除冲突',()=>{
  const a=fixture('m',5,write(40000)),b=fixture('m',5,write(80000));
  const c=fixture('m',6,{...write(75000),output_tokens:2});
  for(const forms of [[a,b],[b,a],[b,a,b],[a,a,b]]){
    const {rows,quality}=read(fixture('before',0,write(26000)),...forms,fixture('after',10,write(30000)));
    assert.equal(quality.unresolved,1);
    assert.equal(quality.conflict,1);
    assert.equal(quality.missingWrite,0);
    assert.equal(stats(annotate(rows)).write,56000);
    assert.equal(rows[1].kind,'gap');
    assert.equal(rows[1].prev,undefined);
  }
  for(const forms of [[a,b,c],[a,c,b],[c,b,a]]){
    const {rows,quality}=read(...forms);
    assert.equal(quality.unresolved,0);
    assert.equal(quality.conflict,2);
    assert.equal(rows[0].write,75000);
  }
});

test('Windows 反斜线路径、UTF-8 BOM、CRLF 与中文项目可流式解析',async()=>{
  const props={cwd:'C:\\Users\\Example\\开发\\项目一'};
  const a=fixture('a',0,write(22000),props),b=fixture('b',3,write(24000),props);
  const file=new File(['\uFEFF'+a+'\r\n'+b+'\r\n'],'C:\\logs\\subagents\\nested.jsonl');
  const {rows,quality,names}=await parse([file]);
  assert.equal(quality.bad,0);
  assert.deepEqual(names,[props.cwd]);
  assert.deepEqual(rows.map(r=>r.no),[1,2]);
  assert.equal(stats(annotate(rows)).subWrite,46000);
  assert.equal(rows[1].kind,'pair');
});

test('过滤非计量消息，拒绝错误 JSON、非法时间、异常用量和超出总数的写入明细', ()=>{
  const {rows,quality}=read(
    '  ', 'null', '{}', '{"type":"user"}', '{"type":"assistant","message":{}}',
    fixture('internal',0,{}, {},{model:'<synthetic>'}),
    '{unfinished', fixture('no-time',0,{}, {timestamp:'not-a-date'}),
    fixture('empty',0,{input_tokens:0,output_tokens:0}),
    fixture('negative',0,{cache_read_input_tokens:-5}),
    fixture('fractional',0,{cache_creation_input_tokens:1.2}),
    fixture('string',0,{input_tokens:'42'}),
    fixture('giant',0,{output_tokens:10_000_000_000}),
    fixture('over',0,{...write(7),cache_creation:{ephemeral_5m_input_tokens:5,ephemeral_1h_input_tokens:3}}),
    fixture('ok')
  );
  assert.equal(quality.ignored,5);
  assert.equal(quality.bad,8);
  assert.equal(quality.lines,14);
  assert.equal(rows.length,1);
  assert.equal(rows[0].no,15);
});

test('识别子代理来源和跨文件分片，按会话隔离历史，按时间排序', ()=>{
  const r=reader();
  const source=[
    [fixture('1',30,{},sub),'part-B.jsonl'],
    [fixture('2',0,{}, {agentId:sub.agentId}),'part-A.jsonl'],
    [fixture('3',10,{}, {isSidechain:true}),'side.jsonl'],
    [fixture('4',20),'dir/subagents/nested.jsonl'],
    [fixture('5',40),'dir\\subagents\\nested.jsonl'],
    [fixture('6',50),'agent-xyz.jsonl'],
    [fixture('7',60),'not-agent-xyz.jsonl'],
    [fixture('8',70,{}, {sessionId:'s2',agentId:sub.agentId}),'another.jsonl']
  ];
  source.forEach(([line,name],file)=>r.add(line,name,1,file));
  const rows=annotate(r.finish().rows);
  assert.deepEqual(rows.map(r=>r.file),[1,2,3,0,4,5,6,7]);
  assert.equal(stats(rows).subN,7);
  assert.equal(stats(rows).sessions,7);
  assert.equal(rows[3].prev,rows[0]);
  assert.equal(rows[3].gap,30);
  for (const row of rows.filter(r=>r!==rows[3])) assert.equal(row.gap,null);
});

test('写入时长明细可缺失，缺总数时回填，含总数时不重复累加', ()=>{
  const parts={ephemeral_5m_input_tokens:120,ephemeral_1h_input_tokens:80};
  const {rows}=read(
    fixture('a',0,{cache_creation:parts,cache_read_input_tokens:400}),
    fixture('b',1,{...write(220),cache_creation:parts,cache_read_input_tokens:600},sub),
    fixture('c',2,{...write(80),output_tokens:1001},sub)
  );
  const s=stats(rows);
  assert.equal(s.short,240);
  assert.equal(s.long,160);
  assert.equal(s.write,500);
  assert.equal(s.write-s.short-s.long,100);
  assert.equal(s.read,1000);
  assert.equal(s.input,3);
  assert.equal(s.output,1003);
  assert.equal(s.fraction,1000/1503);
  assert.equal(s.avg,500/3);
  assert.equal(s.subWrite,300);
  assert.equal(s.sessions,2);
});

test('大额写入满足绝对量和占比两条边界，区分首次、短间隔、切换、间隔较长', ()=>{
  const {rows}=read(
    fixture('a',0,{...write(20000),input_tokens:20000}),
    fixture('b',60,write(20000)),
    fixture('c',121,write(20000)),
    fixture('d',421,write(20000)),
    fixture('e',422,write(20000),{},{model:'test-model-b'}),
    fixture('f',423,write(19999)),
    fixture('g',424,{...write(20000),cache_read_input_tokens:20000}),
    fixture('h',425,write(20000),sub)
  );
  annotate(rows);
  assert.deepEqual(rows.map(r=>r.kind),['first','pair','burst','idle','switch','normal','normal','first']);
  assert.equal(stats(rows).flags,6);
  assert.equal(rows[0].day,day(base));
  assert.equal(day(new Date(2026,0,2,0,0,0)), '2026-01-02');
});

test('双重拆解各自守恒，含请求减少、单次强度增加及四舍五入', ()=>{
  const a=stats(read(fixture('a',0,write(10)),fixture('b',1,write(1),sub),fixture('c',2,write(9))).rows);
  const b=stats(read(fixture('x',0,write(12)),fixture('y',1,write(6),sub)).rows);
  assert.deepEqual(breakdown(a,b),{total:-2,amount:-7,intensity:5,sub:5,main:-7});
  for (const d of [breakdown(a,b),breakdown(b,a),breakdown(a,a)]) {
    assert.equal(d.amount+d.intensity,d.total);
    assert.equal(d.main+d.sub,d.total);
  }
});

test('空集及只有输出的记录不会生成虚假的读缓存比例或除零结果', ()=>{
  const empty=stats([]);
  const out=stats(read(fixture('out',0,{input_tokens:0,output_tokens:99})).rows);
  assert.equal(empty.avg,null);
  assert.equal(empty.fraction,null);
  assert.equal(out.fraction,null);
  assert.equal(out.avg,0);
  assert.equal(breakdown(empty,out),null);
  assert.equal(breakdown(out,empty),null);
  assert.deepEqual(bins([],8),[]);
});

test('分桶保留每条请求一次，记录均值和峰值，桶数可以大于请求数', ()=>{
  const {rows}=read(...[10,30,16,22,18].map((n,i)=>fixture(String(i),i,write(n))));
  const grouped=bins(rows,2);
  assert.deepEqual(grouped.map(b=>[b.start,b.end,b.value,b.peak.write]),[[0,2,20,30],[2,5,56/3,22]]);
  assert.deepEqual(bins(rows,24).map(b=>b.peak),rows);
});

test('按字节分片读取 UTF-8、BOM、CRLF 和无尾换行，跨文件去重，隔离正文和工具结果',async ()=>{
  const privateText='sensitive_fixture_do_not_export';
  const line=fixture('plain',1,{}, {},{content:[{type:'text',text:privateText}]});
  const bytes=new TextEncoder().encode('\uFEFF'+line+'\r\n\r\n{bad}\r\n'+fixture('sub',0,write(3)));
  const file={
    name:'trace.jsonl', webkitRelativePath:'project/subagents/trace.jsonl',
    stream(){
      let i=0;
      return new ReadableStream({pull(c){ if(i<bytes.length)c.enqueue(bytes.slice(i,++i));else c.close(); }});
    }
  };
  const done=[];
  const result=await parse([file,new File([line+'\n'],'main.jsonl')],(i,bytesRead)=>done.push([i,bytesRead]));
  assert.deepEqual(done[0],[0,1]);
  assert.deepEqual(done.at(-1),[2,bytes.length+new TextEncoder().encode(line+'\n').length]);
  assert.equal(result.quality.files,2);
  assert.equal(result.quality.duplicates,1);
  assert.equal(result.quality.bad,1);
  assert.equal(result.quality.lines,4);
  assert.deepEqual(result.names,['/mock/测试']);
  assert.deepEqual(result.rows.map(r=>[r.sub,r.no]),[[true,4],[false,1]]);
  assert(!JSON.stringify(result).includes(privateText));
});

test('超长行只报错一次，继续读取同文件后续行',async ()=>{
  const file=new File(['x'.repeat(12*1024*1024+200000),'\n',fixture('after')],'long.jsonl');
  const {quality,rows}=await parse([file]);
  assert.equal(quality.lines,2);
  assert.equal(quality.bad,1);
  assert.equal(rows.length,1);
  assert.equal(rows[0].no,2);
});

test('明细字段意外为复合类型时，跳过该行后继续处理', ()=>{
  const {rows,quality}=read(
    fixture('bad-object',0,{cache_creation:{ephemeral_5m_input_tokens:{toString:null}}}),
    fixture('bad-array',0,{cache_creation:{ephemeral_1h_input_tokens:[3]}}),
    fixture('next',1,write(1200))
  );
  assert.equal(quality.bad,2);
  assert.equal(rows.length,1);
  assert.equal(stats(rows).write,1200);
});

test('间隔阈值按实际时长分类，避免显示时的四舍五入改变判断', ()=>{
  const {rows}=read(fixture('a',0,write(30000)),fixture('b',60.4,write(30000)),fixture('c',360,write(30000)));
  assert.deepEqual(annotate(rows).map(r=>r.kind),['first','burst','burst']);
});

// Published *rounded aggregates* only. No underlying transcript was available.
// https://github.com/anthropics/claude-code/issues/117010
test('用 #117010 公布的调用次数与四舍五入均值复算两种拆解',()=>{
  const aggregate=(n,mean,children,childMean)=>{
    const subWrite=children*childMean, write=n*mean+subWrite;
    return {n:n+children,write,avg:write/(n+children),subWrite};
  };
  const a=aggregate(173,7400,54,8300);
  const b=aggregate(550,13700,816,11300);
  assert.deepEqual(breakdown(a,b),{
    total:15027400,amount:8672456,intensity:6354944,sub:8772600,main:6254800
  });
});

test('支持精简日志文件的字段组合，同时排除与角色矛盾的消息',()=>{
  const stripped={type:undefined};
  const {rows,quality}=read(
    fixture('short',0,{cache_read_input_tokens:10},stripped),
    fixture('role',1,{cache_creation_input_tokens:undefined,cache_read_input_tokens:11},stripped,{role:'assistant'}),
    fixture('not-user',2,write(2),{type:'user'}),
    fixture('bad-role',3,write(3),{type:'assistant'},{role:'user'}),
    fixture('unrelated',4,{cache_read_input_tokens:undefined,cache_creation_input_tokens:undefined},stripped)
  );
  assert.equal(quality.ignored,3);
  assert.equal(rows.length,1);
  assert.equal(quality.missingWrite,1);
  assert.equal(stats(rows).read,10);
});

test('写入缺失与真实零值分离，补全快照优先，缺失记录切断连续标记',()=>{
  const absent={cache_creation_input_tokens:undefined,cache_read_input_tokens:9};
  const {rows,quality}=read(
    fixture('start',0,write(24000)),fixture('lost',2,absent),
    fixture('after',4,write(25000)),fixture('zero',6,write(0)),
    fixture('rescued',8,{...absent,output_tokens:20}),fixture('rescued',8,write(10))
  );
  annotate(rows);
  assert.equal(quality.missingWrite,1);
  assert.equal(quality.duplicates,1);
  assert.equal(quality.conflict,1);
  assert.equal(rows.length,4);
  assert.equal(rows[1].kind,'gap');
  assert.equal(rows[1].prev,undefined);
  assert.equal(rows[2].write,0);
  assert.equal(stats(rows).avg,49010/4);
});

test('读取或新输入缺失时隐藏比例，保留已知写入，避免误报大额',()=>{
  const {rows,quality}=read(
    fixture('a',0,{...write(30000),cache_read_input_tokens:null}),
    fixture('b',1,{...write(30000),input_tokens:undefined,output_tokens:undefined}),
    fixture('c',2,{...write(20000),input_tokens:0,cache_read_input_tokens:0})
  );
  const s=stats(annotate(rows));
  assert.equal(quality.incompleteInput,2);
  assert.equal(s.write,80000);
  assert.deepEqual([s.fraction,s.read,s.input,s.output],[null,null,null,null]);
  assert.equal(s.flags,1);
});

test('本地自然周以周一开头，跨年及夏令时周不偏移',()=>{
  assert.equal(week('2027-01-01'),'2026-12-28');
  assert.equal(week('2027-01-03'),'2026-12-28');
  assert.equal(week('2027-01-04'),'2027-01-04');
  assert.equal(week('2026-03-08'),'2026-03-02');
  assert.equal(week('2026-11-01'),'2026-10-26');
  const rows=annotate(read(fixture('a'),fixture('b',86400*7)).rows);
  assert.notEqual(rows[0].week,rows[1].week);
});

test('会话合计和最高单次写入可复核，角色隔离，零总量不生成百分比',()=>{
  const rows=annotate(read(fixture('a',0,write(10)),fixture('b',1,write(0)),
    fixture('c',2,write(20000),sub),fixture('d',3,write(25000),sub)).rows);
  const groups=sessionStats(rows);
  assert.equal(groups.length,2);
  assert.deepEqual(groups.map(g=>[g.n,g.write,g.peak,g.flags]),[[2,10,10,0],[2,45000,25000,2]]);
  assert.equal(groups.reduce((n,g)=>n+g.write,0),stats(rows).write);
  assert.equal(groups[1].share,45000/45010);
  assert.equal(sessionStats([rows[1]])[0].share,null);
  assert.deepEqual(sessionStats([]),[]);
});

test('同类调用按 A 组构成加权，剔除单边组合与缺少项目或模型的记录',()=>{
  // Both cohorts cut writes in half. The raw average rises only because B has more subagents.
  const {rows,names}=read(
    fixture('a',0,write(100)),fixture('b',1,write(100)),fixture('c',2,write(100)),fixture('d',3,write(1000),sub),
    fixture('e',4,write(50)),fixture('f',5,write(500),sub),fixture('g',6,write(500),sub),fixture('h',7,write(500),sub),
    fixture('new',8,write(1200),{cwd:'/unpaired'}),fixture('model',9,write(1200),{},{model:'other'}),
    fixture('x',10,write(9000),{cwd:undefined}),fixture('y',11,write(42),{cwd:undefined}),
    fixture('x2',12,write(9000),{},{model:undefined}),fixture('y2',13,write(42),{},{model:undefined})
  );
  const a=rows.slice(0,4),b=rows.slice(4,8);
  assert(stats(a).avg<stats(b).avg);
  const m=matchedMeans([...a,rows[10],rows[12]],[...b,rows[8],rows[9],rows[11],rows[13]],names);
  assert.deepEqual([m.nA,m.nB,m.avgA,m.avgB],[4,4,325,162.5]);
  assert.equal(m.groups[0].sub,true);
  assert.equal(m.groups.reduce((v,g)=>v+g.impact,0),m.avgB-m.avgA);
  assert.deepEqual(matchedMeans(a,[rows[8]],names),{groups:[],nA:0,nB:0,avgA:null,avgB:null});
  const reverse=matchedMeans(b,a,names);
  assert.deepEqual([reverse.avgA,reverse.avgB],[387.5,775]);
});

test('流式取消会终止底层读取，包括读取未完成的长行',async()=>{
  const controller=new AbortController();
  let cancelled=0,pulls=0;
  const file={name:'cancel.jsonl',stream:()=>new ReadableStream({
    pull(c){pulls++;c.enqueue(new Uint8Array(5000))},
    cancel(){cancelled++}
  })};
  await assert.rejects(parse([file],(done,bytesRead)=>{
    assert.equal(done,0);assert.equal(bytesRead,5000);controller.abort();
  },controller.signal),{name:'AbortError'});
  assert.equal(cancelled,1);
  assert(pulls<=2);
  await assert.rejects(parse([file],()=>{},controller.signal),{name:'AbortError'});
});

test('文件编号回退值与真的字符串 ID 分开，超长尾行不重复报错',async()=>{
  const {rows,quality}=await parse([new File([
    fixture('x',0,write(2),{sessionId:undefined}),'\n',fixture('y',1,write(1),{sessionId:'file-0'}),
    '\n','x'.repeat(12*1024*1024+1)
  ],'example.jsonl')]);
  assert.equal(stats(rows).sessions,2);
  assert.equal(quality.bad,1);
  assert.equal(quality.lines,3);
});

test('消息和请求 ID 不混用，缺模型的相邻大额调用不能认定为同模型',()=>{
  const {rows,quality}=read(fixture('shared',0,write(30000)),
    fixture(undefined,2,write(30000),{requestId:'shared'},{model:undefined}),
    fixture('next',3,write(30000),{},{model:undefined}));
  assert.equal(quality.duplicates,0);
  assert.deepEqual(annotate(rows).map(r=>r.kind),['first','unknown','unknown']);
});

test('多种数据规模下会话和分桶总量、读数和双向拆解均可复算',()=>{
  let seed=137;
  const next=n=>(seed=seed*16807%2147483647)%n;
  for(let trial=0;trial<60;trial++){
    const n=2+next(400),split=1+next(n-1);
    const calls=Array.from({length:n},(_,i)=>fixture('r'+i,i,
      {...write(next(100000)),cache_read_input_tokens:next(40000)},
      {sessionId:'s'+next(8),cwd:'/p'+next(3),...(next(2)?sub:{})},{model:'m'+next(3)}));
    const {rows,names}=read(...calls);
    annotate(rows);
    const a=rows.slice(0,split),b=rows.slice(split);
    for(const part of [a,b]){
      const s=stats(part),groups=sessionStats(part),segments=bins(part,1+next(48));
      assert.equal(s.write,groups.reduce((v,g)=>v+g.write,0));
      assert.equal(s.topShare,s.write?Math.max(...groups.map(g=>g.share)):null);
      assert.equal(s.flags,groups.reduce((v,g)=>v+g.flags,0));
      assert.equal(s.write,segments.reduce((v,g)=>v+Math.round(g.value*(g.end-g.start)),0));
      assert.equal(s.n,segments.reduce((v,g)=>v+g.end-g.start,0));
    }
    for(const [x,y] of [[a,b],[b,a]]){
      const d=breakdown(stats(x),stats(y)),m=matchedMeans(x,y,names);
      assert.equal(d.total,d.amount+d.intensity);
      assert.equal(d.total,d.main+d.sub);
      if(m.nA)assert(Math.abs(m.groups.reduce((v,g)=>v+g.impact,0)-m.avgB+m.avgA)<1e-6);
    }
  }
});

test('Worker 传输可逆，保留 32 位以上整数、零、缺失值、来源、断点与字符串',()=>{
  const result=read(
    fixture('first',0,{input_tokens:0,output_tokens:0,cache_read_input_tokens:undefined,...write(12345)}),
    fixture('lost',1,{cache_creation_input_tokens:null}),
    fixture('after',2,{input_tokens:null,output_tokens:undefined,...write(9_999_999_999),
      cache_creation:{ephemeral_5m_input_tokens:5_000_000_001,ephemeral_1h_input_tokens:4_999_999_998}}),
    fixture('sub',3,{...write(0),input_tokens:6_000_000_001},sub,{model:'模型💡'}),
    fixture('other',4,{...write(6),output_tokens:7_000_000_001,cache_read_input_tokens:9_000_000_001},{version:'本地版'})
  );
  const sample=read(...require('./demo.js')().trim().split('\n'));
  for(const source of [read(),result,sample]){
    const packed=pack(source),buf=packed.cells.buffer;
    const data=structuredClone(packed,{transfer:[buf]});
    assert.equal(buf.byteLength,0);
    const actual=unpack(data);
    assert.deepEqual(actual,source);
    assert.deepEqual(stats(annotate(actual.rows)),stats(annotate(source.rows)));
  }
});

test('本地午夜缓存跨越夏令时、自然周与跳日时仍与逐条计算一致',()=>{
  const times=[];
  for(const start of ['2026-03-07','2026-10-31','2026-04-04','2026-10-03','2011-12-28']){
    const t=Date.parse(start+'T00:00:00Z');
    for(let i=0;i<4*24*4;i++)times.push(t+i*15*60000);
  }
  const rows=times.map(time=>({time,session:1,read:0,input:1,write:1}));
  for(const r of annotate(rows)){
    assert.equal(r.day,day(r.time));
    assert.equal(r.week,week(day(r.time)));
  }
});

test('分界点不拆开同一毫秒内的调用，不能排序的批次保持为一个整体',()=>{
  const {splitAt}=require('./engine.js');
  const split=times=>splitAt(times.map(time=>({time})));
  assert.equal(split([1,2,3,4]),2);
  assert.equal(split([1,2,3,4,5]),2);
  assert.equal(split([1,2,2,3]),1);
  assert.equal(split([2,2,2,3]),3);
  assert.equal(split([1,2,2,2,2]),1);
  assert.equal(split([1,1,1]),0);
  assert.equal(split([1]),0);
  assert.equal(split([]),0);
  for(let n=2;n<=80;n++){
    for(let block=1;block<=n;block++){
      const times=Array.from({length:n},(_,i)=>Math.floor(i/block));
      const boundaries=times.map((v,i)=>i&&v!==times[i-1]?i:0).filter(Boolean);
      const index=split(times);
      const closest=boundaries.sort((i,j)=>Math.abs(n-2*i)-Math.abs(n-2*j))[0]??0;
      assert.equal(index,closest);
    }
  }
});

test('仅缺消息和行 ID 的副本可人工复核，保留强标识及不同调用',()=>{
  const strong=fixture('m',2,write(40000),{uuid:'u',requestId:'req'});
  const weak=fixture(undefined,2,write(40000),{requestId:'req'});
  for(const [left,right] of [[strong,weak],[weak,strong]]){
    const r=reader();
    r.add(left,'a.jsonl',3,0);r.add(right,'b.jsonl',5,1);
    const data=r.finish();
    assert.equal(data.quality.suspects.length,1);
    const candidate=data.quality.suspects[0];
    assert.equal(data.rows.length,2);
    assert.equal(data.rows[candidate.index].file,left===weak?0:1);
    assert.equal(candidate.source.file,left===strong?0:1);
    assert.equal(data.quality.duplicates,0);
    assert.deepEqual(unpack(pack(data)),data);
    assert(!JSON.stringify(data).includes('req'));
  }
  for(const other of [
    fixture('different',2,write(40000),{requestId:'req',uuid:'second'}),
    fixture(undefined,2,write(40001),{requestId:'req'}),
    fixture(undefined,2,write(40000),{requestId:'req',sessionId:'another'}),
    fixture(undefined,2,write(40000),{requestId:'req',version:'3.1.2'}),
    fixture(undefined,3,write(40000),{requestId:'req'}),
    fixture(undefined,2,write(40000),{requestId:'req',isSidechain:true}),
    fixture(undefined,2,write(40000),{requestId:'req'},{model:'other'})
  ]){
    const {rows,quality}=read(strong,other);
    assert.equal(rows.length,2);
    assert.deepEqual(quality.suspects,[]);
  }
  const separate=read(strong,weak,fixture(undefined,4,write(120),{requestId:'req'}));
  assert.equal(separate.rows.length,3);
  assert.equal(separate.quality.suspects.length,1);
  assert.equal(read(strong,weak,weak).quality.suspects.length,1);
  const noUuid=fixture('m',2,write(40000),{requestId:'req'});
  assert.equal(read(noUuid,weak).quality.suspects.length,1);
  const conflict=read(strong,weak,fixture('m',2,write(1000),{requestId:'req'}));
  assert.equal(conflict.quality.suspects.length,0);
  assert.equal(conflict.rows.length,1);
});

test('Windows 绝对路径仅规范化分隔符和尾斜杠，保留根与非 Windows 路径',()=>{
  const project=(...names)=>read(...names.map((cwd,i)=>fixture('m'+i,i,write(10),{cwd})));
  for(const forms of [
    ['C:\\Users\\Example\\app','C:/Users/Example/app/','C:\\Users\\Example\\app\\'],
    ['D:\\','D:/'],
    ['\\\\server\\share\\folder','\\\\server\\share/folder\\'],
    ['\\\\server\\share\\','\\\\server\\share']
  ]){
    const {rows,names}=project(...forms);
    assert.deepEqual(names,[forms[0]]);
    assert(rows.every(r=>r.project===1));
    assert.equal(matchedMeans(rows.slice(0,1),rows.slice(1),names).nA,1);
  }
  const distinct=['C:','C:\\','D:\\','C:\\Foo','C:\\foo','/work/app','/work/app/',
    '/mnt/c/Users/app','\\\\server1\\share','\\\\server2\\share','C:dir','C:/dir',
    '\\\\?\\C:\\dir','\\\\?\\C:\\dir\\'];
  assert.equal(project(...distinct).names.length,distinct.length);
});

test('两种日志后缀和目录导入对角色的推断一致，明确字段优先',()=>{
  for(const name of ['agent-x.jsonl','AGENT-X.NDJSON','dir/subagents/agent-x.ndjson','subagents\\x.jsonl']){
    const r=reader();
    r.add(fixture('inferred',0,write(10)),name,1,0);
    r.add(fixture('explicit',1,write(10),{isSidechain:false}),name,2,0);
    r.add(fixture('agent',2,write(10),{agentId:'worker'}),name,3,0);
    const data=r.finish();
    assert.deepEqual(data.rows.map(v=>v.sub),[true,false,true]);
    assert.deepEqual(data.rows.map(v=>!!v.inferred),[true,false,false]);
    assert.deepEqual(unpack(pack(data)),data);
    assert.equal(data.quality.inferred,1);
  }
});

test('分批整理两种导入结果，保留批次间的会话、断点、日历和筛选顺序',async()=>{
  const {prepare}=require('./engine.js');
  const baseRow=read(fixture('one',0,write(25000))).rows[0];
  const rows=Array.from({length:70001},(_,i)=>({...baseRow,time:base+1000*i,no:i+1,
    version:i<30000?'2.0.0':'2.0.1',project:i%2+1,model:i%2?'M2':'M1'}));
  rows[32768].afterMissing=true;
  const payload=pack({rows,names:['one','two'],quality:{}});
  const expected=annotate(rows);
  for(const source of [payload,unpack(payload)]){
    const result=await prepare(source);
    assert.equal(result.cells,undefined);
    assert.deepEqual(result.models,['M1','M2']);
    assert.deepEqual(result.projects,[1,2]);
    assert.deepEqual(result.labels.version,['2.0.0','2.0.1']);
    assert.deepEqual(result.labels.day,[...new Set(rows.map(r=>r.day))]);
    assert.deepEqual(result.labels.week,[...new Set(rows.map(r=>r.week))]);
    assert.deepEqual(stats(result.rows),stats(expected));
    for(let i=0;i<rows.length;i++){
      const actual=result.rows[i];
      assert.equal(actual.kind,expected[i].kind);
      assert.equal(actual.prev?.no,expected[i].prev?.no);
      assert.equal(actual.day,expected[i].day);
    }
  }
  for(const source of [payload,unpack(payload)]){
    const controller=new AbortController();
    const pending=prepare(source,controller.signal);
    controller.abort();
    await assert.rejects(pending,{name:'AbortError'});
  }
});

test('大列表按页取排名，与稳定全排序逐条一致，支持并列、空读取、跨页和回退',()=>{
  const {ranked}=require('./engine.js');
  for(const n of [0,1,35,4097,50000]){
    const rows=Array.from({length:n},(_,i)=>({i,time:Math.floor(i/37),write:i%47,
      peak:(i*7103)%313,read:i%11?i%19:null,n:i%5,flags:i%2}));
    for(const k of ['write','read','time','n','flags','peak'])for(const order of [1,-1]){
      const all=rows.slice().sort((a,b)=>{
        if((a[k]===null)!==(b[k]===null))return a[k]===null?1:-1;
        return order*(a[k]-b[k])||b.time-a.time;
      });
      const view=ranked(rows,k,order);
      assert.equal(view.length,n);
      for(const i of [0,8,24,16,0,Math.floor(n/2),n-1,n+1].filter(i=>i>=0))
        assert.deepEqual(view.slice(i,i+8),all.slice(i,i+8));
      assert.deepEqual(view.slice(0,n),all);
    }
    assert(rows.every((r,i)=>r.i===i));
  }
});

test('未标明的角色不冒充明确的主会话，保留写入与可核对的同类组',()=>{
  const data=read(fixture('unknown',0,write(2)),fixture('main',1,write(5),{isSidechain:false}),
    fixture('other',2,write(6)));
  const [a,b,c]=data.rows;
  assert.equal(data.quality.unmarked,2);
  assert.equal(stats([a,b,c]).write,13);
  assert.equal(stats([a,b,c]).subN,0);
  assert.equal(matchedMeans([a],[b],data.names).nA,0);
  assert.equal(matchedMeans([a],[c],data.names).groups[0].unmarked,true);
  assert.deepEqual(unpack(pack(data)),data);
});

test('同一消息有多种读数时，不借用其他版本的请求 ID 标记疑似副本',()=>{
  const first=fixture('m',1,write(1),{requestId:'first'});
  const winner=fixture('m',2,write(2),{requestId:'second'});
  const different=fixture(undefined,2,write(2),{requestId:'first'});
  const same=fixture(undefined,2,write(2),{requestId:'second'});
  for(const pair of [[first,winner],[winner,first]]){
    assert.equal(read(...pair,different).quality.suspects.length,0);
    assert.equal(read(...pair,same).quality.suspects.length,1);
  }
});

test('会话 ID 缺失时保留不同的行 ID，不把仅有请求号的记录强行并入',()=>{
  const line=(uuid)=>fixture(undefined,1,write(1000),{sessionId:undefined,requestId:'req',uuid});
  const result=read(line('one'),line('two'),line('two'),line(),line());
  assert.equal(result.quality.duplicates,1);
  assert.equal(result.rows.length,4);
  assert.equal(result.quality.suspects.length,0);
});
test('相同消息的多个等价请求可回溯到真实的匹配行，改变文件顺序也能发现副本',()=>{
  const first=fixture('m',1,write(120),{requestId:'first'});
  const second=fixture('m',1,write(120),{requestId:'second'});
  const copy=fixture(undefined,1,write(120),{requestId:'second'});
  for(const pair of [[first,second],[second,first]]){
    const result=read(...pair,copy);
    assert.equal(result.quality.suspects.length,1);
    assert.equal(result.quality.suspects[0].source.no,pair.indexOf(second)+1);
  }
});
test('同一条消息有明确角色和无角色两个等价版本时，优先使用日志标明的角色',()=>{
  const assumed=fixture('m',1,write(100));
  const explicit=fixture('m',1,write(100),{isSidechain:false});
  for(const pair of [[assumed,explicit],[explicit,assumed]]){
    const result=read(...pair);
    assert.equal(result.quality.unmarked,0);
    assert.equal(result.rows.length,1);
    assert.equal(result.rows[0].no,pair.indexOf(explicit)+1);
  }
});
