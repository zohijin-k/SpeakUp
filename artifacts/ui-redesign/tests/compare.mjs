import { setup, browser, base } from '../../phase2/tests/browser.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const stage = process.argv[2];
assert(['before','after'].includes(stage));
const root=stage==='before' ? 'http://127.0.0.1:15176/' : base;
const b = await browser();
let problems=0;
const dir = 'artifacts/ui-redesign/'+stage+'/';
const sizes = process.argv.includes("compact") ? [[320,568,"light"],[375,667,"light"],[844,390,"dark"],[1024,640,"light"]] : [[1440,900,'light'],[1280,720,'dark'],[390,844,'light'],[390,844,'dark']];
async function shots(p, name){
  for(const [width,height,theme] of sizes){
    await p.setViewportSize({width,height});
    await p.evaluate(t=>document.documentElement.dataset.theme=t, theme);
    await p.waitForTimeout(180);
    const overflow=await p.evaluate(()=>{
      const d=document.documentElement;
      const issues=[];
      if (d.scrollWidth>innerWidth || d.scrollHeight>innerHeight || scrollX || scrollY) issues.push('page');
      for(const el of document.querySelectorAll('body *')){
        if(!el.clientHeight||!el.clientWidth||el.matches('svg *,input,select,textarea,audio,video'))continue;
        if(el.scrollWidth>el.clientWidth+2)issues.push('width '+(el.id||el.className||el.tagName));
        if(el.scrollHeight>el.clientHeight+2&&['clip','hidden'].includes(getComputedStyle(el).overflowY))issues.push('clip '+(el.id||el.className||el.tagName));
      }
      return issues;
    });
    if(overflow.length){problems++;console.log(name,width,theme,overflow.slice(0,5));}
    if(!process.argv.includes("compact"))await p.screenshot({path:dir+name+'-'+width+'-'+theme+'.jpg',quality:87});
  }
  console.log(name);
}
try {
  const guest=await b.newPage();
  await guest.route('https://**/*',r=>r.abort());
  await guest.goto(root); await guest.waitForSelector(stage==="before"?".home":".guide");
  await shots(guest,'entry');
  await guest.goto(root+'create-project.html?return=toeic');
  await guest.waitForSelector('#login-btn:enabled');
  await shots(guest,'login');
  const {p,trace}=await setup(b);
  await p.goto(root+'create-project.html');
  await p.evaluate(async ([result,wav])=>{
    const {save}=await import('/src/toeic/store.ts');
    const blob=new Blob([Uint8Array.from(atob(wav),x=>x.charCodeAt(0))],{type:'audio/wav'});
    const take={id:crypto.randomUUID(),question:'s1q3',elapsed:30000,bytes:blob.size,result};
    await save({id:crypto.randomUUID(),created:new Date('2026-12-17T14:30:00+09:00').getTime(),mode:'drill',questions:['s1q3'],timed:true,complete:true,reason:'',takes:[take]},take,blob);
  },[JSON.parse(fs.readFileSync('.venv/phase4-fixtures.json')).s1q3,fs.readFileSync('.venv/phase3.wav').toString('base64')]);
  await p.evaluate(async () => {
    const {savePendingMedia,saveCompletedSession}=await import('/src/session-store.ts');
    const {audio,list}=await import('/src/toeic/store.ts');
    const blob=await audio((await list())[0].takes[0].id);
    const mediaId=await savePendingMedia(blob,'speech.wav','audio/wav');
    saveCompletedSession({
      sessionId:'qa',attempt:'demo',project:'발표 리허설',goal:['말 속도'],type:'presentation',
      createdAt:'2026-12-17T11:30:00+09:00',mediaId,
      report:{
        session_id:'qa',overall_summary:'전달 속도와 문장 사이의 휴식을 확인하세요.',accuracy_overall:66,
        accuracy_per_axis:[],quality_buckets:{},top_priorities:[],improvements:[],strengths:[],
        training_prescriptions:[],evidence_clips:[],subtitle_segments:[],
        score_timeline:[{t:1,score:72},{t:4,score:66}],annotated_moments:[],
      },
    });
  });
  for(const [name,path,selector] of [
    ['toeic','toeic.html','.prompt'],['review','toeic.html?review#history','.entry'],['opic','english.html?exam=opic','#actions button'],
    ['speaking','create-project.html','#project-name'],['studio','practice.html?project=발표%20연습','[data-mode=voice]:enabled'],
    ['history','dashboard.html','#reports'],['report','report.html?session=demo','#replay'],...(stage==='after'?[['profile','profile.html','#goal']]:[])
  ]){
    await p.goto(root+path);
    await p.waitForSelector(selector,{timeout:6000});
    if(name==='review'){await p.locator('.entry').first().click();await p.waitForSelector('.review-grid')}
    await shots(p,name);
    if (stage==='after' && name==='report') {
      for(const view of ['timeline','metrics','summary']){
        await p.click('[data-report='+view+']');
        const section={timeline:'.chart-card',metrics:'.expert-metrics-card',summary:'.coaching-summary-card'}[view];
        await p.waitForSelector(section);
        assert(await p.isVisible('#replay'));
        assert(await p.isVisible('#retry-link'));
        if(view!=='summary')await shots(p,view);
      }
    }
    if(name==='toeic'){
      await p.getByLabel('유형',{exact:true}).selectOption({index:3});
      await shots(p,'schedule');
    }
  }
  assert.deepEqual(trace.errors,[]);
  assert.equal(problems,0);
} finally { await b.close(); }
