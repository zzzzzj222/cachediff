'use strict';
// Synthetic conversations. The sample download goes through the same reader as user files.
function sampleText(){
  const lines=[];
  let seed=137;
  const noise=()=>((seed=seed*16807%2147483647)/2147483647);
  const spikes = [
    {4:38000,15:32000,24:58000,25:39000,37:52000},
    {6:44000,14:76000,15:56000,23:51000,31:61000,41:48000},
    {3:61000,10:105000,11:137000,17:97000,23:121000,24:164000,25:98000,32:146000,33:221000,34:154000,40:97000,44:136000}
  ];
  for(let g=0;g<3;g++) {
    const cols=48, size=[8,9,11][g];
    const agents=[1,2,3,4,5,6,7,8];
    let stamp=Date.UTC(2026,11,3+g*6,4);
    for(let x=0;x<cols;x++) for(let j=0;j<size;j++){
      const i=x*size+j;
      const peak=spikes[g][x] && j===0;
      const extra=g===2&&[11,24,33,40].includes(x)&&j===1;
      const selected=peak||extra;
      const lane=selected?(x%3?2:1):agents[Math.floor(noise()*agents.length)];
      const sub=lane%2===0||lane===7;
      const id='s-'+g+'-'+Math.ceil(lane/2);
      const high=selected?Math.round(spikes[g][x]*(extra?.85:1)+noise()*1200):0;
      const wave=1+.22*Math.sin(x*.85+g)+.21*Math.sin(.43*x)+.14*Math.sin(1.7*x);
      const write=high||Math.round((g===2?8100:5400)*(sub&&g===2?1.65:1)*wave*(.36+noise()*1.1));
      stamp+=Math.floor((15+noise()*20)*1000);
      if(peak&&x%3)stamp+=330000;
      const msg={cacheDiffSample:true,type:'assistant',sessionId:id,version:['2.1.330','2.1.337','2.1.346'][g],uuid:'uuid-'+g+'-'+i,
        cwd: lane>=7?'/demo/atlas-api':'/demo/orbit-web',timestamp:new Date(stamp).toISOString(),
        isSidechain:sub, agentId:sub?'worker-'+lane:undefined, requestId:'req-'+g+'-'+i,
        message:{id:'msg-'+g+'-'+i,model:lane>=7?'claude-sonnet-4-6':'claude-opus-4-6',role:'assistant',
          usage:{input_tokens:Math.floor(noise()*180)+5,output_tokens:Math.floor(noise()*850+50),
            cache_read_input_tokens:Math.floor((selected?7400:52000)+noise()*(selected?1800:183000)),
            cache_creation_input_tokens:write,cache_creation:{ephemeral_5m_input_tokens:sub?write:0,ephemeral_1h_input_tokens:sub?0:write}}}};
      lines.push(JSON.stringify(msg));
      if(i%23===3)lines.push(JSON.stringify({...msg,uuid:msg.uuid+'-2'}));
    }
  }
  return lines.join('\n')+'\n';
}
if(typeof module!=='undefined')module.exports=sampleText;
