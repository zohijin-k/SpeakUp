import {launch} from '../../phase1.1/tests/silent.mjs';
import assert from 'node:assert/strict';

const b=await launch();
try{
  const p=await b.newPage({viewport:{width:1440,height:900}});
  await p.goto(new URL('../compare.html',import.meta.url).href);
  for(const [reference,expected] of [['previous',104],['before',92]]){
    await p.selectOption('#baseline', reference);
    const count=await p.evaluate(async reference=>{
      const screen=document.querySelector('#screen'),size=document.querySelector('#size');
      let images=0;
      for(const entry of screen.options){
        screen.value=entry.value;
        for(const variant of size.options){
          size.value=variant.value;
          size.dispatchEvent(new Event('change'));
          const [w,mode]=variant.value.split('-');
          for(const img of document.querySelectorAll('figure:not([hidden]) img')){
            await img.decode();
            const folder=img.closest('figure').id==='before'?reference:'after';
            if(!img.src.includes('/'+folder+'/'))throw Error(img.src);
            const h=w==='390'?844:w==='1440'?900:720;
            if(img.naturalWidth!==Number(w)||img.naturalHeight!==h||!img.src.includes(mode))throw Error(img.src);
            images++;
          }
        }
      }
      return images;
    },reference);
    assert.equal(count,expected);
    console.log('PASS',reference,count,'captures at expected resolutions');
  }
} finally {await b.close()}
