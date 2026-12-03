import {chromium,firefox,webkit} from './browser-tools/node_modules/playwright/index.mjs';
import {readFileSync} from 'node:fs';
const [engine,profile,staging]=process.argv.slice(2),browser=await ({chromium,firefox,webkit}[engine]).launch({headless:true});
const ctx=await browser.newContext(profile==='mobile'?{viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true}:{viewport:{width:1280,height:800}});
await ctx.addCookies([{name:'access',value:readFileSync('/tmp/kubesim-phase64-token','utf8'),url:'http://127.0.0.1:3000',httpOnly:true}]);
await ctx.addInitScript(()=>{if(!localStorage.getItem('theme'))localStorage.setItem('theme','light');localStorage.setItem('kubelearn.challenges.tour.v1','seen');localStorage.setItem('kubelearn.playground.tour.v1','seen');sessionStorage.setItem('kubelearn.guest.warning.v1','seen')});
const page=await ctx.newPage(),checks=[],errors=[];let workers=0;
page.on('worker',()=>workers++);page.on('pageerror',e=>errors.push(String(e)));
const check=(name,ok)=>{if(!ok)throw Error(name);checks.push(name);console.log('PHASE64_ASSERT '+JSON.stringify({engine,profile,name,pass:true}))};
const see=async l=>{await l.waitFor({state:'visible',timeout:30000});return true};
const panel=()=>page.getByRole('region',{name:'KubeSim exercise',exact:true});
const scans=[];
// Axe cannot resolve the translucent selected card. Sample its rendered background.
async function selectedStarContrast(){
 const stars=page.locator('.challenge-card[aria-pressed="true"] .challenge-stars');
 const color=await stars.evaluate(el=>getComputedStyle(el).color);
 const pixels=await stars.screenshot({style:'.challenge-stars { -webkit-text-fill-color: transparent !important; }'});
 return page.evaluate(async({png,color})=>{
  const img=new Image();img.src='data:image/png;base64,'+png;await img.decode();
  const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
  const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
  const x=Math.floor(img.width/2),y=Math.floor(img.height/2);
  const background=ctx.getImageData(x,y,1,1).data;
  ctx.fillStyle=color;ctx.fillRect(0,0,1,1);
  const luminance=rgb=>[0.2126,0.7152,0.0722].reduce((sum,weight,i)=>{
   const channel=rgb[i]/255;return sum+weight*(channel<=0.04045?channel/12.92:((channel+0.055)/1.055)**2.4);
  },0);
  const a=luminance(background),b=luminance(ctx.getImageData(0,0,1,1).data);
  return (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
 },{png:pixels.toString('base64'),color});
}
async function axeAudit(name){
 if(staging!=='postgres'||!process.env.KUBESIM_AXE_SCRIPT)return;
 const dark=name.endsWith('-dark');
 await page.waitForFunction(expected=>document.documentElement.classList.contains('dark')===expected,dark);
 // Audit actual settled UI, not intermediate animation frames. No CSS injection
 // or disabling accessibility rules. Wait for finite animations/transitions only.
 await page.waitForFunction(()=>document.getAnimations().filter(a=>a.playState==='running'||a.pending).every(a=>a.effect?.getComputedTiming().endTime===Infinity),null,{timeout:10000});
 if(!await page.evaluate(()=>!!window.axe))await page.addScriptTag({path:process.env.KUBESIM_AXE_SCRIPT});
 const results=await page.evaluate(async()=>{const r=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});return {passes:r.passes.length,incomplete:r.incomplete.length,incompleteRules:r.incomplete.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),violations:r.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))}});
 if(name.startsWith('challenge-verified')){
  const ratio=await selectedStarContrast();console.log('PHASE65_STAR_CONTRAST',name,ratio);
  check(name+' selected score text meets 4.5:1 contrast',ratio>=4.5);
 }
 const summary={name,...results};scans.push(summary);console.log('PHASE65_AXE '+JSON.stringify(summary));
}
const command=async(c)=>{const p=panel();await p.getByRole('textbox',{name:'Exercise kubectl command',exact:true}).fill(c);await p.getByRole('button',{name:'Run command',exact:true}).click()};
const verify=async()=>{const response=page.waitForResponse(r=>r.url().endsWith('/api/kubelearn/me/kubesim/verify')&&r.request().method()==='POST');await panel().getByRole('button',{name:'Verify exercise',exact:true}).click();const r=await response;const body=await r.json();if(r.status()!==200||!body.correct)throw Error('Server rejected '+r.status());await see(panel().getByText('Exercise verified',{exact:true}));return body};
try{
 await page.goto('http://127.0.0.1:3000/learn/pods?mode=guided',{waitUntil:'networkidle'});
 check('actual lesson resumes practical step',await see(panel().getByText('Engine ready',{exact:true})));
 const next=page.getByRole('button',{name:'Continue →',exact:true});
 check('continue locked before proof',await next.isDisabled());
 if(staging==='postgres'){
  const input=panel().getByRole('textbox',{name:'Exercise kubectl command',exact:true});
  await input.focus();check('keyboard focus reaches command input',await input.evaluate(e=>document.activeElement===e));
  await input.fill('kubectl get pods');await page.keyboard.press('Tab');const runButton=panel().getByRole('button',{name:'Run command',exact:true});check('keyboard reaches run control or next enabled control',await runButton.evaluate(e=>document.activeElement===e));await input.fill('');
  check('named YAML editor and resource table',await panel().getByRole('textbox',{name:'Exercise YAML',exact:true}).count()===1&&await panel().getByRole('table').count()===1);
  check('live status and log named',await panel().getByRole('status').count()===1&&await panel().getByRole('log',{name:'KubeSim exercise output',exact:true}).count()===1);
  const resources=panel().getByRole('region',{name:'Scrollable exercise resources',exact:true});
  await resources.focus();check('scrollable resources accept keyboard focus',await resources.evaluate(e=>document.activeElement===e));
  const output=panel().getByRole('log',{name:'KubeSim exercise output',exact:true});
  await output.focus();check('scrollable output accepts keyboard focus',await output.evaluate(e=>document.activeElement===e));
  await axeAudit('practical-ready-light');
  if(process.env.KUBESIM_AXE_SCRIPT){
   await page.getByRole('banner').getByRole('button',{name:'Dark color theme',exact:true}).click();
   await page.waitForFunction(()=>document.documentElement.classList.contains('dark'));
   await axeAudit('practical-ready-dark');
   await page.getByRole('banner').getByRole('button',{name:'Light color theme',exact:true}).click();
   await page.waitForFunction(()=>!document.documentElement.classList.contains('dark'));
  }
 }
 await command('kubectl scale deployment/web --replicas=3');await see(panel().getByText('Objective observed; verify to complete',{exact:true}));
 check('local objective cannot unlock continue',await next.isDisabled());
 await verify();check('authenticated server proof unlocks lesson',await next.isEnabled());
 await next.click();await see(panel().getByRole('heading',{name:'Delete a Pod and watch it heal',exact:true}));await see(panel().getByText('Engine ready',{exact:true}));
 const row=panel().getByRole('row').filter({hasText:/Pod \/ web-/}).first();const old=(await row.getByRole('cell').first().innerText()).replace('Pod / ','');
 await command('kubectl delete pod '+old);await see(panel().getByText('Objective observed; verify to complete',{exact:true}));await verify();check('second practical self-healing verified',await next.isEnabled());
 await next.click();await see(page.getByRole('button',{name:'Try experimental KubeSim exercise',exact:true}));check('existing concept demo retained',true);
 await page.getByRole('button',{name:'Try experimental KubeSim exercise',exact:true}).click();await see(panel().getByText('Engine ready',{exact:true}));check('optional demo Worker companion',true);
 await page.goto('http://127.0.0.1:3000/challenges',{waitUntil:'networkidle'});
 await page.locator('.challenge-card').filter({hasText:'No replicas'}).click();await page.getByRole('button',{name:'Try experimental KubeSim exercise',exact:true}).click();await see(panel().getByText('Engine ready',{exact:true}));
 await command('kubectl scale deployment/web --replicas=1');await see(panel().getByText('Objective observed; verify to complete',{exact:true}));const score=await verify();
 check('actual challenge server-calculated score',score.score?.challengeId==='replicas'&&score.score?.stars===3&&score.score?.commands===1);
 if(staging==='postgres'){const editor=page.getByRole('textbox',{name:'manifest.yaml',exact:true});check('legacy YAML editor has accessible visible label',await editor.count()===1&&await editor.isVisible());}
 await axeAudit('challenge-verified-light');
 if(staging==='postgres'&&process.env.KUBESIM_AXE_SCRIPT){
  await page.getByRole('banner').getByRole('button',{name:'Dark color theme',exact:true}).click();
  await page.waitForFunction(()=>document.documentElement.classList.contains('dark'));
  await axeAudit('challenge-verified-dark');
  await page.getByRole('banner').getByRole('button',{name:'Light color theme',exact:true}).click();
  await page.waitForFunction(()=>!document.documentElement.classList.contains('dark'));
 }
 const profileResult=await ctx.request.get('http://127.0.0.1:3000/api/kubelearn/me');const data=await profileResult.json();
 check('score readback from local authenticated API',profileResult.ok()&&data.challengeScores?.some(s=>s.challengeId==='replicas'&&s.stars===3));
 if(staging==='postgres'){await page.reload({waitUntil:'networkidle'});const persisted=await ctx.request.get('http://127.0.0.1:3000/api/kubelearn/me');check('score survives real route reload',persisted.ok()&&(await persisted.json()).challengeScores?.some(s=>s.challengeId==='replicas'&&s.stars===3));await page.locator('.challenge-card').filter({hasText:'No replicas'}).click();await page.getByRole('button',{name:'Try experimental KubeSim exercise',exact:true}).click();await see(panel().getByText('Engine ready',{exact:true}));}
 await page.getByRole('button',{name:'Return to existing exercise (reset)',exact:true}).click();check('legacy challenge retained',await see(page.getByRole('heading',{name:'kubectl console',exact:true})));
 check('actual Worker sessions',workers>=4);check('responsive width',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));check('no page errors',errors.length===0);
 if(staging==='postgres'&&process.env.KUBESIM_AXE_SCRIPT){check('four full-route WCAG axe scans completed',scans.length===4&&scans.every(s=>s.passes>0));check('no serious or critical automated accessibility violations',scans.every(s=>s.violations.every(v=>!['serious','critical'].includes(v.impact))))}
 console.log('PHASE64_BROWSER '+JSON.stringify({engine,profile,checks,workers,errors,storage:staging==='postgres'?'postgres':'mock',pass:true}));
}catch(e){console.error('PHASE64_BROWSER '+JSON.stringify({engine,profile,checks,workers,errors,pass:false,failure:String(e)}));throw e}finally{await ctx.close();await browser.close()}
