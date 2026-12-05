// Focused regression: existing local production build, no provider writes.
import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from './browser-tools/node_modules/playwright/index.mjs';
const [engine='webkit',profile='mobile']=process.argv.slice(2);
const browser=await ({chromium,firefox,webkit}[engine]).launch({headless:true});
try {
 const page=await browser.newPage({viewport:profile==='mobile'?{width:375,height:812}:{width:1280,height:900}});
 await page.addInitScript(()=>localStorage.setItem('kubelearn.playground.tour.v1','seen'));
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.goto('http://127.0.0.1:3000/playground');
 await page.locator('[data-engine="kubesim"][data-worker-ready="true"]').waitFor();
 await page.getByRole('button',{name:'Pause auto time',exact:true}).click();
 const log=page.getByRole('log',{name:'Terminal output',exact:true});
 const input=page.getByRole('textbox',{name:'kubectl command',exact:true});
 for(let i=0;i<6&&!await log.evaluate(e=>e.scrollHeight>e.clientHeight+20);i++){
  await input.fill('kubectl get nodes -o yaml');
  await page.getByRole('button',{name:'Run ↵',exact:true}).click();
  await page.waitForFunction(()=>!document.querySelector('.lab-terminal-wait')&&!document.querySelector('input[aria-label="kubectl command"]').value);
 }
 assert(await log.evaluate(e=>e.scrollHeight>e.clientHeight+20),'Expected overflow');
 assert.equal(await log.getAttribute('tabindex'),'0');
 await page.getByRole('button',{name:'Clear output',exact:true}).focus();
 await page.keyboard.press('Tab');
 assert(await log.evaluate(e=>document.activeElement===e),'Tab must reach terminal output');
 const before=await log.evaluate(e=>{e.scrollTop=e.scrollHeight;return e.scrollTop});
 assert(before>20);
 await page.keyboard.press('Home');
 await page.waitForFunction(()=>document.querySelector('.sim-output').scrollTop<=1);
 assert(await log.evaluate(e=>e.matches(':focus-visible')&&getComputedStyle(e).outlineStyle!=='none'&&parseFloat(getComputedStyle(e).outlineWidth)>0));
 await page.keyboard.press('Tab');
 assert(await input.evaluate(e=>document.activeElement===e),'Tab must leave terminal output for command input');
 const pod=page.locator('[data-spatial-uid] small').first();await pod.waitFor();
 assert(await pod.evaluate(e=>{const c=getComputedStyle(e).color;return !c.startsWith('rgba(')||Number(c.match(/,\s*([\d.]+)\)$/)?.[1])===1}),'Status text must not use reduced foreground alpha');
 assert.deepEqual(errors,[]);
 console.log('SPATIAL_ACCESSIBILITY_FOCUS_PASS',engine,profile,{before,after:0});
} finally {await browser.close()}
