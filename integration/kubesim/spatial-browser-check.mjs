// Run against an already running local KubeLearn with the existing worker flag enabled.
import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from './browser-tools/node_modules/playwright/index.mjs';
const [engine='chromium',profile='desktop']=process.argv.slice(2);
const browser=await ({chromium,firefox,webkit}[engine]).launch({headless:true});
try {
 const page=await browser.newPage({viewport:profile==='mobile'?{width:375,height:812}:{width:1280,height:900}});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.addInitScript(()=>localStorage.setItem('kubelearn.playground.tour.v1','seen'));
 await page.goto('http://127.0.0.1:3000/playground');
 await page.locator('[data-engine="kubesim"][data-worker-ready="true"]').waitFor();
 await page.getByRole('button',{name:'Pause auto time',exact:true}).click();
 const scene=page.locator('[data-spatial-scene]');await scene.waitFor();
 const ids=()=>scene.locator('[data-spatial-uid]').evaluateAll(els=>els.map(e=>e.getAttribute('data-spatial-uid')).sort());
 const placements=()=>scene.locator('[data-spatial-uid]').evaluateAll(els=>els.map(e=>[e.getAttribute('data-spatial-uid'),e.closest('[data-spatial-worker]')?.getAttribute('data-spatial-worker'),e.closest('[data-spatial-slot]').getAttribute('data-spatial-slot')]));
 const button=(name)=>page.getByRole('button',{name,exact:true});
 const waitIdle=()=>page.waitForFunction(()=>!document.querySelector('.lab-terminal-wait'));
 const run=async command=>{await page.getByRole('textbox',{name:'kubectl command'}).fill(command);await button('Run ↵').click();await page.waitForFunction(()=>!document.querySelector('.lab-terminal-wait')&&!document.querySelector('input[aria-label="kubectl command"]').value)};
 const tick=async()=>{await button('Advance time +4s').click();await waitIdle()};
 const count=async n=>page.waitForFunction(n=>document.querySelectorAll('[data-spatial-uid]').length===n,n);
 await run('kubectl scale deployment web --replicas=3');await tick();await count(3);
 const before=await ids(),positions=await placements();assert.equal(new Set(before).size,3);
 assert(positions.every(([id,worker,slot])=>id.startsWith('uid:')&&worker&&slot!==null));
 // Phase 7.6: exercise accessible keyboard activation and focus at real Pod controls.
 const keyboardPod=scene.locator('[data-spatial-uid]').first();
 const keyboardId=await keyboardPod.getAttribute('data-spatial-uid');
 assert((await keyboardPod.getAttribute('aria-label'))?.includes('Pod / '));
 await keyboardPod.focus();await page.keyboard.press('Enter');
 assert.equal(await page.getByRole('combobox',{name:'Select a resource'}).inputValue(),keyboardId);
 // A keyboard Tab must move away, and Shift+Tab must return with a visible inset ring.
 await page.keyboard.press('Tab');await page.keyboard.press('Shift+Tab');
 assert(await keyboardPod.evaluate(e=>document.activeElement===e&&e.matches(':focus-visible')&&getComputedStyle(e).outlineStyle!=='none'&&parseFloat(getComputedStyle(e).outlineWidth)>=2&&parseFloat(getComputedStyle(e).outlineOffset)<=0));
 const terminalBefore=await page.getByRole('log').innerText();
 await button('List').click();await scene.waitFor({state:'hidden'});await button('Spatial').click();await scene.waitFor();assert.deepEqual(await ids(),before);assert.deepEqual(await placements(),positions);assert.equal(await page.getByRole('log').innerText(),terminalBefore);
 await scene.locator('[data-spatial-uid]').first().click();const victim=await page.getByRole('combobox',{name:'Select a resource'}).inputValue();assert(before.includes(victim));
 await button('Delete pod').click();await waitIdle();await tick();await count(3);
 await page.waitForFunction(id=>![...document.querySelectorAll('[data-spatial-uid]')].some(e=>e.getAttribute('data-spatial-uid')===id),victim);
 const after=await ids();assert(before.filter(id=>id!==victim).every(id=>after.includes(id)));assert.equal(after.filter(id=>!before.includes(id)).length,1);
 const next=new Map((await placements()).map(([id,worker,slot])=>[id,[worker,slot]]));for(const [id,worker,slot] of positions)if(id!==victim)assert.deepEqual(next.get(id),[worker,slot]);
 await button('Load Service YAML').click();await button('Apply YAML →').click();await waitIdle();await tick();await scene.getByText('default · 3 ready endpoint(s)',{exact:true}).waitFor();
 // Phase 7.4: explicit educational traces only along real ready targets. No cluster mutation.
 const trace=scene.getByRole('button',{name:'Trace ready routes',exact:true});
 const dots=scene.locator('[data-spatial-route-dot]');assert.equal(await dots.count(),3);
 const routeAnimations=()=>dots.evaluateAll(els=>els.flatMap(e=>e.getAnimations()).filter(a=>a.playState==='running').length);
 const traceIds=await ids(),tracePlacements=await placements(),traceTerminal=await page.getByRole('log').innerText();
 assert.equal(await routeAnimations(),0);await trace.click();
 await page.waitForFunction(()=>[...document.querySelectorAll('[data-spatial-route-dot]')].some(e=>e.getAnimations().some(a=>a.playState==='running')));
 await page.waitForFunction(()=>[...document.querySelectorAll('[data-spatial-route-dot]')].every(e=>!e.getAnimations().some(a=>a.playState==='running')));
 assert.deepEqual(await ids(),traceIds);assert.deepEqual(await placements(),tracePlacements);assert.equal(await page.getByRole('log').innerText(),traceTerminal);
 await button('List').click();await button('Spatial').click();assert.equal(await routeAnimations(),0);
 await page.emulateMedia({reducedMotion:'reduce'});await trace.click();await page.waitForTimeout(150);assert.equal(await routeAnimations(),0);await page.emulateMedia({reducedMotion:'no-preference'});
 const activity=scene.locator('[data-spatial-activity]');await activity.locator('summary').click();assert(await activity.locator('[data-change-kind]').count()>0);assert(await activity.locator('[data-change-kind]').count()<=8);
 await scene.getByText('Workload revisions',{exact:true}).click();assert(await scene.locator('[data-spatial-revision]').count()>0);
 // Check the rendered model bounds, not just a container's scroll width.
 assert(await scene.locator('[data-spatial-deck] [data-spatial-uid] img').evaluateAll(images=>images.every(img=>{const a=img.getBoundingClientRect(),b=img.closest('[data-spatial-deck]').getBoundingClientRect();return a.left>=b.left-1&&a.right<=b.right+1&&a.top>=b.top-1&&a.bottom<=b.bottom+1})));
 // Phase 7.5: real storage and Ingress resources from the shared YAML editor.
 const infra=scene.locator('[data-spatial-infrastructure]');await infra.locator('summary').click();
 const template=page.getByLabel('Sample manifest');
 await template.selectOption('storage');await button('Apply YAML →').click();await waitIdle();await tick();
 const binding=infra.locator('[data-storage-claim][data-binding-state="Bound"]');await binding.waitFor();
 assert((await binding.innerText()).includes('training-disk'));
 await binding.getByRole('button',{name:'training-disk',exact:true}).click();assert((await page.getByRole('combobox',{name:'Select a resource'}).inputValue()).startsWith('uid:'));
 await template.selectOption('ingress');await button('Apply YAML →').click();await waitIdle();await tick();
 const route=infra.locator('[data-ingress-route][data-route-state="Configured"]');await route.waitFor();assert((await route.innerText()).includes('3 ready endpoint(s)'));
 await template.selectOption('configmap');await button('Apply YAML →').click();await waitIdle();
 await infra.locator('[data-resource-kind="ConfigMap"]').filter({hasText:'web-config'}).waitFor();
 await page.waitForFunction(()=>[...document.querySelectorAll('[data-spatial-resource] img')].every(i=>i.complete&&i.naturalWidth>0));
 assert(await infra.locator('[data-spatial-resource] img').evaluateAll(images=>images.every(img=>{const a=img.getBoundingClientRect(),b=img.closest('button').getBoundingClientRect();return img.complete&&img.naturalWidth>0&&a.left>=b.left-1&&a.right<=b.right+1&&a.top>=b.top-1&&a.bottom<=b.bottom+1})));
 await run('kubectl delete service web');await tick();await infra.locator('[data-ingress-route][data-route-state="Missing Service"]').waitFor();
 // Observe a settled scene, including selection and the terminal's automatic clock updates.
 await button('Resume auto time').click();const idle=await placements();
 await page.waitForTimeout(800);
 const quiet=await scene.evaluate(async el=>{let count=0;const observer=new MutationObserver(records=>count+=records.length);observer.observe(el,{attributes:true,childList:true,characterData:true,subtree:true});await new Promise(r=>setTimeout(r,5200));observer.disconnect();return count});
 assert.deepEqual(await placements(),idle);assert.equal(quiet,0,'Settled spatial scene changed during automatic time');
 assert(await scene.locator('button,summary').evaluateAll(els=>els.filter(e=>e.getClientRects().length&&!e.disabled).every(e=>e.getBoundingClientRect().height>=23.5)));
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 await button('Reset cluster').click();await page.locator('[data-engine="kubesim"][data-worker-ready="true"]').waitFor();await scene.waitFor();
 await scene.getByText('No active Services.',{exact:false}).waitFor();
 assert(await button('Spatial').getAttribute('aria-pressed')==='true');
 assert.deepEqual(errors,[]);
 console.log('SPATIAL_RUNTIME_PASS',engine,profile);
}finally{await browser.close()}
