// Local-only browser gate; start the qualified candidate with the KubeSim Playground flag enabled.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium,firefox,webkit} from './browser-tools/node_modules/playwright/index.mjs';
const [engine='chromium',profile='desktop']=process.argv.slice(2);
const browser=await ({chromium,firefox,webkit}[engine]).launch({headless:true});
try{
 const ctx=await browser.newContext({viewport:profile==='mobile'?{width:390,height:844}:{width:1280,height:900}});
 // Verify a local synthetic authenticated session, not a guest (which could never write activity).
 await ctx.addCookies([{name:'access',value:readFileSync('/tmp/kubesim-phase64-token','utf8'),url:'http://127.0.0.1:3000',httpOnly:true}]);
 const page=await ctx.newPage();
 const errors=[],writes=[],external=[];
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('request',r=>{if(r.method()==='POST'&&r.url().includes('/me/playground'))writes.push(r.url())});
 await page.route('**/*',route=>{const url=new URL(route.request().url());if(['http:','https:'].includes(url.protocol)&&!['127.0.0.1','localhost'].includes(url.hostname)){external.push(url.origin);return route.abort()}return route.continue()});
 await page.addInitScript(()=>{localStorage.setItem('kubelearn.visual.tutorial.v2','seen');localStorage.setItem('kubelearn.playground.tour.v1','seen');sessionStorage.setItem('kubelearn.guest.warning.v1','seen')});
 const base='http://127.0.0.1:3000';
 const profileResponse=await ctx.request.get(base+'/api/kubelearn/me/dashboard/core');
 assert(profileResponse.ok(),'Local authenticated fixture unavailable; start the synthetic API and build with NEXT_PUBLIC_API_URL=http://127.0.0.1:4000');
 assert.equal((await profileResponse.json()).id,'ci-user','Refusing to test with a non-fixture account');
 await page.goto(base);
 for(const removed of ['Free to explore · No cluster setup needed','01 / THE LEARNING EXPERIENCE','02 / INTERACTIVE SANDBOX','Review topics'])assert.equal(await page.getByText(removed,{exact:true}).filter({visible:true}).count(),0);
 const credit=page.getByRole('link',{name:'Designed by Sudeep Gorai'});
 assert.equal(await credit.getAttribute('href'),'https://www.linkedin.com/in/sudeep-gorai-38150b228/');
 // Check the actual section gaps and footer rows rather than relying on CSS class presence.
 await page.evaluate(()=>document.fonts.ready);
 const rhythm=await page.evaluate(()=>{
  const main=document.querySelector('.shell.home'),sections=[...main.children],rect=e=>e.getBoundingClientRect(),gaps=[rect(sections[0]).top-rect(main).top];
  for(let i=1;i<sections.length;i++)gaps.push(rect(sections[i]).top-rect(sections[i-1]).bottom);
  gaps.push(rect(main).bottom-rect(sections.at(-1)).bottom);
  const row=document.querySelector('.footer-link-row'),credit=document.querySelector('.footer-credit'),copy=document.querySelector('.home-lab-copy'),heading=copy.querySelector('h2'),description=copy.querySelector('.home-lab-description'),paragraphs=description.querySelectorAll('p'),cta=copy.querySelector('a');
  return {gaps,footerGap:rect(credit).top-rect(row).bottom,icon:credit.querySelector('[aria-hidden=true]')?.textContent,headingGap:rect(description).top-rect(heading).bottom,paragraphGap:rect(paragraphs[1]).top-rect(paragraphs[0]).bottom,buttonGap:rect(cta).top-rect(description).bottom,overflow:document.documentElement.scrollWidth>innerWidth+2};
 });
 assert(rhythm.gaps.every(g=>Math.abs(g-rhythm.gaps[0])<=1),JSON.stringify(rhythm));
 assert(rhythm.footerGap>=8&&rhythm.icon==='🔗'&&rhythm.headingGap>=14&&rhythm.paragraphGap>=6&&rhythm.buttonGap>=14&&!rhythm.overflow,JSON.stringify(rhythm));
 console.log('PHASE8_HOME_RHYTHM '+JSON.stringify(rhythm));
 // The first fold should contain only navigation, the hero and matching outer gaps.
 const initialSize=page.viewportSize();
 for(const size of (profile==='mobile'?[{width:390,height:844},{width:360,height:640}]:[{width:1280,height:720},{width:1920,height:1080}])){
  await page.setViewportSize(size);
  await page.waitForFunction(()=>{const main=document.querySelector('.shell.home'),nav=document.querySelector('.site-nav');return Math.abs(parseFloat(main.style.getPropertyValue('--home-nav-height'))-nav.getBoundingClientRect().height)<=1});
  const fold=await page.evaluate(()=>{const rect=s=>document.querySelector(s).getBoundingClientRect(),hero=rect('.home-hero'),nav=rect('.site-nav'),next=rect('.home-features'),copy=rect('.home-hero .hero-copy'),art=rect('.home-hero .hero-art');return {topGap:hero.top-nav.bottom,bottomGap:innerHeight-hero.bottom,nextGap:next.top-hero.bottom,nextTop:next.top,height:innerHeight,copyFits:copy.top>=hero.top&&copy.bottom<=hero.bottom+1,artFits:art.top>=hero.top&&art.bottom<=hero.bottom+1,overflow:document.documentElement.scrollWidth>innerWidth+2}});
  assert(Math.abs(fold.topGap-fold.nextGap)<=1&&fold.nextTop>=fold.height-2&&fold.copyFits&&fold.artFits&&!fold.overflow,JSON.stringify(fold));
  if(profile!=='mobile')assert(Math.abs(fold.topGap-fold.bottomGap)<=2,JSON.stringify(fold));
  console.log('PHASE8_HOME_FOLD '+JSON.stringify({engine,profile,size,...fold}));
 }
 await page.setViewportSize(initialSize);
 await page.goto(base+'/learn?mode=visual');
 const catalog=page.getByLabel('Explore a module');
 await catalog.selectOption('containers');
 const original=page.getByRole('group',{name:'From image to running process',exact:true});
 await original.waitFor();
 const models=original.locator('image[data-model-asset]');
 await models.first().waitFor();
 assert.deepEqual(await models.evaluateAll(es=>es.map(e=>e.getAttribute('data-model-asset'))),['learning/terminal','learning/store','learning/container','learning/controller','rack','learning/container']);
 const urls=await models.evaluateAll(es=>es.map(e=>e.getAttribute('href')));
 for(const url of new Set(urls))assert((await ctx.request.get(base+url)).ok(),'Model not served: '+url);
 await original.getByRole('button',{name:'Inspect Registry'}).click();
 assert.equal(await original.getByRole('button',{name:'Inspect Registry'}).getAttribute('aria-pressed'),'true');
 await catalog.selectOption('pods');
 const evidence=page.locator('[data-engine-walkthrough="pods"]');
 await page.locator('.vis-engine-evidence>summary').click();
 await evidence.locator('[data-spatial-scene]').waitFor({timeout:60000});
 const ids=()=>evidence.locator('[data-spatial-uid]').evaluateAll(els=>els.map(e=>e.getAttribute('data-spatial-uid')).sort());
 const first=await ids();
 await page.getByRole('button',{name:'Next scene step'}).click();
 await page.waitForFunction(()=>document.querySelector('[data-engine-walkthrough="pods"]')?.getAttribute('data-engine-frame')==='1');
 await page.getByRole('button',{name:'Previous scene step'}).click();
 await page.waitForFunction(()=>document.querySelector('[data-engine-walkthrough="pods"]')?.getAttribute('data-engine-frame')==='0');
 assert.deepEqual(await ids(),first);
 await page.getByRole('button',{name:'Module practice',exact:true}).click();
 const lab=page.locator('[data-engine-concept="pods"]:visible');
 await lab.and(page.locator('[data-engine-concept-state="ready"]')).waitFor({timeout:60000});
 await lab.getByLabel('Container image').selectOption('nginx:1.27');
 await lab.getByRole('combobox',{name:/^Replicas/}).selectOption('3');
 await lab.and(page.locator('[data-engine-concept-state="ready"]')).waitFor({timeout:60000});
 await lab.getByText('3 ready',{exact:true}).first().waitFor({timeout:60000});
 assert.equal(await lab.locator('[data-spatial-uid]').count(),3);
 await page.getByRole('button',{name:'Cluster sandbox',exact:true}).click();
 const sandbox=page.locator('[data-engine="kubesim"][data-worker-ready="true"]:visible');
 await sandbox.waitFor({timeout:60000});
 assert.equal(await sandbox.getByText('KubeSim Worker ready',{exact:true}).count(),0);
 await sandbox.getByRole('button',{name:'Pause auto time',exact:true}).click();
 // Actually execute a command before asserting no activity write.
 const commandInput=sandbox.getByRole('textbox',{name:'kubectl command',exact:true});
 await commandInput.fill('kubectl get pods');
 await sandbox.getByRole('button',{name:'Run ↵',exact:true}).click();
 await sandbox.getByRole('log').getByText(/kubectl get pods/).last().waitFor({timeout:30000});
 await page.waitForFunction(()=>!document.querySelector('.lab-terminal-wait')&&!document.querySelector('input[aria-label="kubectl command"]')?.value);
 const before=await sandbox.locator('[data-spatial-uid]').evaluateAll(els=>els.map(e=>e.getAttribute('data-spatial-uid')).sort());
 await page.getByRole('button',{name:'Walkthrough',exact:true}).click();
 await evidence.waitFor();
 await page.getByRole('button',{name:'Cluster sandbox',exact:true}).click();
 await sandbox.waitFor();
 assert.deepEqual(await sandbox.locator('[data-spatial-uid]').evaluateAll(els=>els.map(e=>e.getAttribute('data-spatial-uid')).sort()),before);
 assert(await sandbox.getByRole('button',{name:'Resume auto time',exact:true}).isVisible());
 assert.equal(writes.length,0);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Horizontal overflow');
 assert.deepEqual(errors,[]);
 // A separate, unauthenticated context exercises the real guest warning and dismissal.
 const guestCtx=await browser.newContext({viewport:profile==='mobile'?{width:390,height:844}:{width:1280,height:900}});
 try{
  await guestCtx.route('**/*',route=>{const url=new URL(route.request().url());return ['http:','https:'].includes(url.protocol)&&!['127.0.0.1','localhost'].includes(url.hostname)?route.abort():route.continue()});
  const guestPage=await guestCtx.newPage();
  await guestPage.goto(base+'/learn?mode=guided');
  const banner=guestPage.locator('.guest-banner');
  await guestPage.getByRole('button',{name:'Skip for now',exact:true}).click({timeout:30000});
  await banner.waitFor();
  assert.equal(await banner.getByRole('link',{name:'Sign in to save progress →'}).getAttribute('href'),'/login');
  const close=banner.getByRole('button',{name:'Dismiss guest progress warning'});
  await close.focus();
  await guestPage.keyboard.press('Enter');
  await banner.waitFor({state:'hidden'});
  await guestPage.reload();
  await guestPage.getByRole('heading',{name:/Cluster quest/}).waitFor();
  assert.equal(await banner.count(),0);
  assert.equal(await guestPage.evaluate(()=>sessionStorage.getItem('kubelearn.guest.banner.dismissed.v1')),'seen');
  const newTab=await guestCtx.newPage();
  await newTab.goto(base+'/learn?mode=guided');
  await newTab.getByRole('button',{name:'Skip for now',exact:true}).click({timeout:30000});
  await newTab.locator('.guest-banner').waitFor();
  console.log('PHASE8_GUEST_DISMISS_PASS '+JSON.stringify({engine,profile}));
  for(const [path,title] of [['/playground','Cluster playground.'],['/challenges','Repair the cluster.'],['/library','Knowledge library.'],['/review','Review your knowledge.'],['/leaderboard','Weekly leaderboard']]){
   await guestPage.goto(base+path);
   const heading=guestPage.getByRole('heading',{level:1,name:title,exact:true});
   await heading.waitFor({timeout:30000});
   const header=guestPage.locator('header.compact-page-header').filter({has:heading});
   await header.waitFor();
   assert.equal(await header.locator('.page-title-copy p').count(),0,path+' has introductory paragraph');
   assert(await header.evaluate(el=>el.scrollWidth<=el.clientWidth+2),path+' header overflow');
  }
  console.log('PHASE8_COMPACT_HEADERS_PASS '+JSON.stringify({engine,profile}));
  for(const size of (profile==='mobile'?[{width:390,height:844}]:[{width:1280,height:720},{width:1920,height:1080}])){
   await guestPage.setViewportSize(size);
   for(const path of ['/profile','/login']){
    await guestPage.goto(base+path);
    await guestPage.locator('main.auth-guest').waitFor({timeout:30000});
    await guestPage.evaluate(()=>document.fonts.ready);
    await guestPage.getByRole('link',{name:'Continue as a guest →',exact:true}).waitFor();
    const layout=await guestPage.evaluate(()=>{
     const card=document.querySelector('.auth-guest .auth-card'),art=document.querySelector('.auth-guest .auth-art'),footer=document.querySelector('.account-links');
     return {width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,scrollHeight:document.documentElement.scrollHeight,cardBottom:card.getBoundingClientRect().bottom,artBottom:art.getBoundingClientRect().bottom,footerBottom:footer.getBoundingClientRect().bottom,logo:!!art.querySelector('.hero-art .kube-wheel')};
    });
    assert(layout.logo&&layout.scrollWidth<=size.width+2,path+' '+JSON.stringify(layout));
    if(profile!=='mobile')assert(layout.scrollHeight<=size.height+2&&layout.footerBottom<=size.height+2,path+' '+JSON.stringify(layout));
    console.log('PHASE8_AUTH_LAYOUT '+JSON.stringify({path,engine,profile,...layout}));
   }
  }
 }finally{await guestCtx.close()}
 console.log('PHASE8_BROWSER '+JSON.stringify({engine,profile,pass:true,externalRequestsBlocked:external.length}));
}finally{await browser.close()}
