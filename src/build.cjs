'use strict';
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname,file),'utf8');
let html=read('index.html');
for (const [label,file] of Object.entries({CSS:'style.css',ENGINE:'engine.js',DEMO:'demo.js',APP:'app.js',LEDGER:'ledger.js'})) {
  const marker='/*'+label+'*/';
  if(html.split(marker).length!==2)throw Error('Expected exactly one '+marker+' in the HTML template');
  html=html.replace(marker,()=>read(file));
}
if(process.argv[2]==='--check'){
  if(html!==read('../CacheDiff.html'))throw Error('CacheDiff.html is stale. Run npm run build and commit the rebuilt file.');
}else{
  fs.writeFileSync(process.argv[2]||path.join(__dirname,'../CacheDiff.html'),html);
}
