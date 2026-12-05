// Focused browser checks against the existing local production frontend.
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
 const group=page.getByRole('group',{name:'Cluster view',exact:true});
 await group.waitFor(); assert.equal(await group.count(),1);
 const spatial=group.getByRole('button',{name:'Spatial',exact:true}),list=group.getByRole('button',{name:'List',exact:true});
 assert.equal(await spatial.getAttribute('aria-pressed'),'true');
 await list.focus();await page.keyboard.press('Enter');assert.equal(await list.getAttribute('aria-pressed'),'true');assert.equal(await spatial.getAttribute('aria-pressed'),'false');
 await spatial.focus();await page.keyboard.press('Enter');assert.equal(await spatial.getAttribute('aria-pressed'),'true');assert.equal(await list.getAttribute('aria-pressed'),'false');
 await page.getByRole('button',{name:'Expand YAML editor',exact:true}).click();
 const textbox=page.getByRole('textbox',{name:'manifest.yaml',exact:true});await textbox.waitFor();assert.equal(await textbox.count(),1);
 assert(await textbox.evaluate(e=>e.matches('.cm-content')&&e.isContentEditable&&e.closest('.lab-label')?.textContent?.startsWith('manifest.yaml')&&!e.closest('label')));
 assert.equal(await page.locator('.lab-editor-body [aria-label="YAML manifest"]').count(),0);
 assert.equal(await page.locator('.lab-editor-body :is(.cm-theme-light,.cm-theme-dark)[aria-label]').count(),0);
 await textbox.focus();assert(await textbox.evaluate(e=>document.activeElement===e));
 assert.equal(await page.getByRole('log',{name:'Terminal output',exact:true}).count(),1);
 assert.deepEqual(errors,[]);console.log('PHASE76_SEMANTICS_PASS',engine,profile);
} finally {await browser.close()}
