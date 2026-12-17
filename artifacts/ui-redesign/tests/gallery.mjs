import {launch} from '../../phase1.1/tests/silent.mjs';
import assert from 'node:assert/strict';

const b=await launch();
try{
  const p=await b.newPage({viewport:{width:1440,height:900}});
  await p.goto(new URL('../compare.html',import.meta.url).href);
  const count=await p.evaluate(async()=>{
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
          const h=w==='390'?844:w==='1440'?900:720;
          if(img.naturalWidth!==Number(w)||img.naturalHeight!==h||!img.src.includes(mode))throw Error(img.src);
          images++;
        }
      }
    }
    return images;
  });
  assert.equal(count,92);
  console.log('PASS 40 paired captures and 12 new panel captures loaded at expected resolutions');
} finally {await b.close()}
