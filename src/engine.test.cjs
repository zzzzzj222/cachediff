'use strict';
// Node.js 22+ · node --test engine.test.cjs · synthetic fixtures only
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {reader, parse, annotate, stats, breakdown, bins, day} = require('./engine.js');

const base = Date.parse('2026-12-01T12:00:00.000Z');
const fixture = (id, seconds=0, usage={}, props={}, message={}) => JSON.stringify({
  type:'assistant', timestamp:new Date(base + seconds * 1000).toISOString(),
  sessionId:'s1', cwd:'/mock/测试', version:'2.0.0',
  message:{id, model:'test-model-a', usage:{input_tokens:1,output_tokens:1,...usage},...message},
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
  const result=await parse([file,new File([line+'\n'],'main.jsonl')],i=>done.push(i));
  assert.deepEqual(done,[1,2]);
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
    fixture('role',1,{cache_read_input_tokens:11},stripped,{role:'assistant'}),
    fixture('not-user',2,write(2),{type:'user'}),
    fixture('bad-role',3,write(3),{type:'assistant'},{role:'user'}),
    fixture('unrelated',4,{},stripped)
  );
  assert.equal(quality.ignored,3);
  assert.equal(rows.length,2);
  assert.equal(stats(rows).read,21);
});
