'use strict';
// Bind static template content once, before importing any external strings.
// Only a manual language choice may be stored. Storage can be unavailable on file:.
const language=(()=>{
  const key='cachediff.language';
  let english=!/^zh(?:-|$)/i.test(navigator.language);
  try{
    const preferred=localStorage.getItem(key);
    if(preferred==='en'||preferred==='zh')english=preferred==='en';
  }catch{}
  const local=(zh,en)=>english?en:zh;
  const bindings=[];
  for(const el of document.querySelectorAll('[data-en]')){
    const node=Array.from(el.childNodes).find(n=>n.nodeType===3&&n.textContent.trim());
    const original=node.textContent;
    bindings.push(()=>{node.textContent=local(original,el.dataset.en)});
  }
  for(const attr of ['title','aria-label']){
    for(const el of document.querySelectorAll('[data-en-'+attr+']')){
      const original=el.getAttribute(attr),en=el.getAttribute('data-en-'+attr);
      bindings.push(()=>el.setAttribute(attr,local(original,en)));
    }
  }
  const button=document.getElementById('language');
  function apply(){
    document.documentElement.lang=local('zh-CN','en');
    button.lang=local('en','zh-CN');
    button.lastChild.textContent=local('English','中文');
    button.setAttribute('aria-label',local('Switch to English','切换到中文'));
    bindings.forEach(bind=>bind());
  }
  function toggle(){
    english=!english;
    try{localStorage.setItem(key,english?'en':'zh')}catch{}
    apply();
  }
  apply();
  return {local,toggle};
})();
const L=language.local;
