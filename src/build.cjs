'use strict';
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname,file),'utf8');
let html=read('index.html');
for (const [label,file] of Object.entries({CSS:'style.css',ENGINE:'engine.js',DEMO:'demo.js',APP:'app.js'})) {
  html=html.replace('/*'+label+'*/',()=>read(file));
}
fs.writeFileSync(process.argv[2]||'CacheDiff.html',html);
