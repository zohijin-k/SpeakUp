import {browser, setup, base} from '../../phase2/tests/browser.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const b = await browser();
const dir = 'artifacts/ui-redesign/home/';
try {
  const {p,trace} = await setup(b);
  p.setDefaultTimeout(8000);
  await p.goto(base+'create-project.html');
  await p.waitForSelector('#project-name');
  await p.evaluate(async ([wav,result])=>{
    const {scoped} = await import('/src/app-api.ts');
    const {saveCompletedSession,savePendingMedia} = await import('/src/session-store.ts');
    const {save} = await import('/src/toeic/store.ts');
    const drills = await import('/src/drills.ts');
    const policy = (await (await fetch('/api/english')).json()).opic;
    const question = policy.items[0];
    const audio = new Blob([Uint8Array.from(atob(wav), x=>x.charCodeAt(0))],{type:'audio/wav'});
    const date = Date.parse('2026-12-17T14:30:00+09:00');
    localStorage.setItem(scoped('speakup-goal'),'토익스피킹 주 3회 연습');
    localStorage.setItem(scoped('speakup-exam-date'),'2027-02-21');
    const mediaId = await savePendingMedia(audio,'speech.wav','audio/wav');
    saveCompletedSession({
      sessionId:'qa',attempt:'general',project:'발표 리허설',goal:['말 속도'],type:'presentation',
      createdAt:new Date(date-3600000).toISOString(),mediaId,
      report:{
        session_id:'qa',overall_summary:'전달 속도를 확인하세요.',accuracy_overall:66,
        accuracy_per_axis:[],quality_buckets:{},top_priorities:[],improvements:[],strengths:[],
        training_prescriptions:[],evidence_clips:[],subtitle_segments:[],score_timeline:[],annotated_moments:[],
      },
    });
    const take = {id:crypto.randomUUID(),question:'s1q3',elapsed:30000,bytes:audio.size,result};
    const run = {id:crypto.randomUUID(),created:date,mode:'drill',questions:['s1q3'],timed:true,complete:true,reason:'',takes:[take]};
    await save(run,take,audio);
    await save({...run, id:crypto.randomUUID(),created:date+1000,takes:[],complete:false});
    const attempt = {id:'opic', exam:'opic',question:question.id,title:policy.label + ' · ' + question.title,created:date-7200000,audio};
    await drills.save(attempt);
    await drills.save({...attempt,id:'old',title:'이전 기록',created:date-86400000});
  },[readFileSync('.venv/phase3.wav').toString('base64'),JSON.parse(readFileSync('.venv/phase4-fixtures.json')).s1q3]);
  const visit = async () => {
    await p.click('.wordmark');
    await p.waitForSelector('#recent-practice[aria-busy=false]');
  };
  await visit();
  const links=p.locator('#recent-practice a');
  assert.deepEqual(await links.locator('span').allTextContents(),['토익스피킹','일반 스피킹','오픽']);
  for(const [width,height,theme] of [[1440,900,'light'],[1280,720,'dark'],[390,844,'light'],[390,844,'dark'],[320,568,'light']]) {
    await p.setViewportSize({width,height});
    if(await p.getAttribute('html','data-theme')!==theme) await p.click('#theme');
    await p.waitForTimeout(120);
    assert(await p.evaluate(()=>{
      const root=document.documentElement;
      const content=document.querySelector('.overview-content').getBoundingClientRect();
      return !document.querySelector('.context-list') && root.scrollWidth<=innerWidth &&
        root.scrollHeight<=innerHeight && Math.abs(content.left+content.right-innerWidth)<1;
    }));
    if(width>320) await p.screenshot({path:dir+'recent-'+width+'-'+theme+'.jpg',quality:90});
  }
  console.log('PASS latest three saved attempts across stores, no sidebar or page overflow');
  await p.setViewportSize({width:1280,height:800});
  const review = await links.nth(0).getAttribute('href');
  for(const [index,ready] of [[0,'.review-grid'],[1,'#replay'],[2,'body[data-state=pending]']]) {
    await links.nth(index).click();
    await p.waitForSelector(ready);
    if(index===1) assert.equal(await p.innerText('#report-heading'),'발표 리허설');
    await visit();
  }
  await p.click('.section-heading a[href="dashboard.html"]');
  await p.waitForSelector('#recent-sessions a');
  for(const view of ['reports','english','growth']) {
    await p.click('[data-view='+view+']');
    await p.waitForSelector('#'+view);
    assert.equal(await p.locator('.context-list').count(),0);
  }
  await p.click('[data-view=reports]');
  await p.click('#projects a');
  await p.waitForSelector('[data-mode=voice]:enabled');
  await p.click('.account');
  await p.click('[data-panel=account]');
  await p.click('#logout-btn');
  await p.waitForSelector('#login-btn:enabled');
  await p.fill('#email',crypto.randomUUID()+'@example.test');
  await p.fill('#password',crypto.randomUUID());
  await p.click('#signup-btn');
  await p.click('#signup-submit');
  await p.waitForSelector('#goal');
  await visit();
  assert.equal(await links.count(),0);
  await p.goto(base+review);
  await p.waitForSelector('#head button');
  assert.equal(await p.locator('.review-grid').count(),0);
  assert.deepEqual(trace.errors,[]);
  console.log('PASS three review links, dashboard tabs, project continuation and account isolation');
} finally { await b.close(); }
