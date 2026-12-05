// Local-only challenge filter regression. Requires the synthetic API and built web app.
import assert from 'node:assert/strict';
import {chromium} from './browser-tools/node_modules/playwright/index.mjs';
const browser=await chromium.launch({headless:true});
try{
 for(const viewport of [{width:1280,height:900},{width:390,height:844}]){
  const ctx=await browser.newContext({viewport,reducedMotion:'reduce'});
  try{
   await ctx.addInitScript(()=>localStorage.setItem('kubelearn.challenges.tour.v1','seen'));
   await ctx.route('**/*',route=>{const url=new URL(route.request().url());return ['http:','https:'].includes(url.protocol)&&!['127.0.0.1','localhost'].includes(url.hostname)?route.abort():route.continue()});
   const page=await ctx.newPage();
   await page.goto('http://127.0.0.1:3000/challenges');
   const catalog=page.locator('.challenge-catalog'),cards=catalog.locator('.challenge-card');
   const category=catalog.getByRole('combobox',{name:'Challenge category'}),difficulty=catalog.getByRole('combobox',{name:'Difficulty and completion'});
   await category.waitFor();await cards.first().waitFor();
   assert.equal(await catalog.getByRole('combobox').count(),2);
   const all=await cards.evaluateAll(els=>els.map(el=>({category:el.querySelector('.challenge-category').textContent,difficulty:el.querySelector('.challenge-difficulty').textContent,completed:el.querySelector('.challenge-stars').getAttribute('aria-label')!=='Not completed'})));
   assert.equal(all.length,10);
   let cases=0;
   for(const c of ['All','Workloads','Networking','Configuration']){
    await category.selectOption(c);
    for(const progress of ['all','completed','uncompleted']){
     for(const level of ['All','Beginner','Intermediate','Advanced']){
      await difficulty.selectOption(progress+':'+level);
      const expected=all.filter(x=>(c==='All'||x.category===c)&&(level==='All'||x.difficulty===level)&&(progress==='all'||(progress==='completed')===x.completed)).length;
      await page.waitForFunction(n=>document.querySelectorAll('.challenge-catalog .challenge-card').length===n,expected);
      assert.equal(await catalog.locator('.challenge-filter-toolbar .lab-status').textContent(),expected+' scenarios');cases++;
     }
    }
   }
   await category.selectOption('All');await difficulty.selectOption('all:All');
   assert.equal(await cards.count(),10);
   assert.equal(await page.locator('.challenge-active,.challenge-terminal,.challenge-editor').count(),0,'Catalog must not mount an incident workspace');
   const layout=await catalog.locator('.challenge-filter-controls').evaluate(el=>{const r=el.getBoundingClientRect(),selects=[...el.querySelectorAll('select')].map(s=>s.getBoundingClientRect());return {overflow:r.right>innerWidth+1||r.left<0,aligned:Math.abs(selects[0].top-selects[1].top)<2}});
   assert(!layout.overflow&&layout.aligned,JSON.stringify(layout));
   const destinations=await cards.evaluateAll(els=>els.map(el=>el.getAttribute('href')));
   assert.equal(new Set(destinations).size,10);
   for(const href of destinations){
    await page.goto('http://127.0.0.1:3000'+href);
    await page.getByRole('heading',{name:'kubectl console',exact:true}).waitFor();
    await page.getByRole('heading',{name:'YAML editor',exact:true}).waitFor();
    assert.equal(await page.locator('.challenge-catalog').count(),0);
    assert.equal(await page.locator('.challenge-active').count(),1);
    assert(await page.getByRole('link',{name:'← Back to challenges',exact:true}).isVisible());
   }
   await page.getByRole('link',{name:'← Back to challenges',exact:true}).click();
   await page.waitForURL('**/challenges');
   await cards.first().waitFor();
   assert.equal(await page.locator('.challenge-terminal').count(),0);
   console.log('CHALLENGE_FILTERS_PASS '+JSON.stringify({viewport,cases,routes:destinations.length}));
  }finally{await ctx.close()}
 }
}finally{await browser.close()}
