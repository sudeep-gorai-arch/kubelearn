import {chromium,firefox,webkit} from './browser-tools/node_modules/playwright/index.mjs';
const [engine,profile,mode='enabled']=process.argv.slice(2);const browser=await ({chromium,firefox,webkit}[engine]).launch({headless:true});
const ctx=await browser.newContext(profile==='mobile'?{viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true}:{viewport:{width:1280,height:800}});
await ctx.addInitScript(()=>localStorage.setItem('kubelearn.playground.tour.v1','seen'));
const page=await ctx.newPage();const errors=[],sockets=[],checks=[];let workers=0;
page.on('pageerror',e=>errors.push(String(e)));page.on('worker',()=>workers++);page.on('websocket',s=>sockets.push(s.url()));
const check=(n,ok)=>{if(!ok)throw Error(n);checks.push(n);console.log('PHASE63_ASSERT '+JSON.stringify({engine,profile,mode,check:n,pass:true}))};
const visible=async(locator)=>{await locator.waitFor({state:'visible',timeout:30000});return true};
const log=page.getByRole('log');const waitText=async(t)=>{await log.getByText(t,{exact:false}).last().waitFor({timeout:30000});return true};
const run=async(command)=>{await page.getByRole('textbox',{name:'kubectl command',exact:true}).fill(command);await page.getByRole('button',{name:'Run ↵',exact:true}).click();await page.getByRole('button',{name:'Get pods',exact:true}).waitFor();await page.waitForFunction(()=>!document.querySelector('.lab-terminal-wait')&&!(document.querySelector('button[type=submit]')?.textContent==='Run ↵'&&document.querySelector('input[aria-label="kubectl command"]')?.value));};
try{
 await page.goto('http://127.0.0.1:3000/playground',{waitUntil:'networkidle',timeout:60000});
 check('engine chooser absent',await page.getByRole('button',{name:/Start (legacy|KubeSim) session/}).count()===0);
 if(mode==='disabled'){check('flag-off legacy route',await visible(page.locator('[data-engine=legacy]'))&&workers===0);await run('kubectl get pods');check('legacy terminal works',await waitText('web'));if(errors.length)throw Error(errors.join('; '));console.log('PHASE63_PLAYGROUND '+JSON.stringify({engine,profile,mode,checks,workers,errors,sockets,pass:true}));}
 else {
  check('automatic Worker startup',await visible(page.locator('[data-engine="kubesim"][data-worker-ready="true"]'))&&workers>=1);
  // Observe the actual UI across several background ticks. Background work must not
  // show the foreground command spinner or disable the controls/editor.
  check('exact Playground welcome message',await visible(log.getByText('Welcome to KubeLearn Playground!!',{exact:true})));
  const disclosure=name=>page.getByRole('button',{name,exact:true});
  for(const name of ['resource inspector','command library','YAML editor','resource relationships']){
   check(name+' collapsed by default',await disclosure('Expand '+name).getAttribute('aria-expanded')==='false');
  }
  await disclosure('Expand command library').click();
  check('command library available on demand',await visible(page.getByRole('searchbox',{name:'Find a command'})));
  await disclosure('Collapse command library').click();
  check('command library can be hidden',await page.getByRole('searchbox',{name:'Find a command'}).count()===0);
  await page.getByRole('button',{name:'List',exact:true}).click();
  await disclosure('Expand YAML editor').click();
  const quiet=await page.evaluate(async()=>{
   const button=Array.from(document.querySelectorAll('button')).find(b=>b.textContent?.trim()==='Get pods');
   const editor=document.querySelector('.lab-editor .cm-content');
   if(!button||!editor)throw Error('missing Playground controls');
   const violations=[];
   const observer=new MutationObserver(records=>{for(const r of records){
    if(r.target===button&&r.attributeName==='disabled'&&(button.disabled||r.oldValue!==null))violations.push('button toggled');
    if(r.target===editor&&r.attributeName==='contenteditable')violations.push('editor toggled');
    if(r.type==='childList'&&Array.from(r.addedNodes).some(n=>n instanceof Element&&(n.matches('.lab-terminal-wait')||n.querySelector('.lab-terminal-wait'))))violations.push('spinner');
   }});
   observer.observe(document.querySelector('.lab-workspace'),{subtree:true,childList:true,attributes:true,attributeOldValue:true,attributeFilter:['disabled','contenteditable']});
   await new Promise(resolve=>setTimeout(resolve,3200));observer.disconnect();return violations;
  });
  check('automatic clock does not flicker foreground controls',quiet.length===0);
  await page.getByRole('button',{name:'Pause auto time',exact:true}).click();
  await run('kubectl get pods');check('native terminal output',await waitText('NAME')&&await waitText('web'));
  await run('kubectl get pods -A');check('all namespace table',await waitText('NAMESPACE'));
  await run('kubectl get pods -w');check('native watch started',await visible(page.getByRole('button',{name:'Stop watch (Ctrl+C)',exact:true})));await page.getByRole('button',{name:'Stop watch (Ctrl+C)',exact:true}).click();check('watch stops',await waitText('Watch stopped.'));
  await disclosure('Collapse YAML editor').click();
  await page.getByRole('button',{name:'Load Service YAML'}).click();check('template opens YAML editor',await visible(page.getByRole('button',{name:'Check manifest'})));await page.getByRole('button',{name:'Check manifest'}).click();
  check('preview does not create service',await visible(page.getByText('Preview only — no resources changed.',{exact:false}))&&await visible(page.getByText('No Services yet.',{exact:false})));
  await page.getByRole('button',{name:'Apply YAML →'}).click();await page.getByRole('button',{name:'Advance time +4s'}).click();
  check('real EndpointSlice ready target',await visible(page.getByRole('button',{name:'web · 1 endpoints',exact:true})));
  await run('kubectl scale deployment web --replicas=3');await page.getByRole('button',{name:'Advance time +4s'}).click();
  check('controller reconciles scale',await visible(page.getByText('3 desired',{exact:true}))&&await visible(page.getByRole('button',{name:'web · 3 endpoints',exact:true})));
  await disclosure('Expand resource inspector').click();
  await page.getByRole('combobox',{name:'Resource type',exact:true}).selectOption('Pod');const selector=page.getByRole('combobox',{name:'Select a resource',exact:true});await selector.selectOption({index:1});const old=await selector.inputValue();const beforeIds=await selector.locator('option').evaluateAll(rows=>rows.map(o=>o.value).filter(Boolean));if(!old.startsWith('uid:')||beforeIds.length!==3||!beforeIds.includes(old))throw Error('Expected three canonical Pod identities');
  await page.getByRole('button',{name:'View logs'}).click();check('inspector logs',await waitText('nginx started'));
  await page.getByRole('button',{name:'Delete pod'}).click();
  await page.waitForFunction(id=>!Array.from(document.querySelectorAll('select[aria-label="Select a resource"] option')).some(o=>o.value===id),old);
  if(await selector.inputValue()!=='')throw Error('Deleted identity remains selected');
  await page.getByRole('button',{name:'Advance time +4s'}).click();
  await page.waitForFunction(()=>!document.querySelector('.lab-terminal-wait'));
  await visible(page.getByRole('button',{name:'web · 3 endpoints',exact:true}));
  const afterIds=await selector.locator('option').evaluateAll(rows=>rows.map(o=>o.value).filter(Boolean));
  console.log('PHASE63_POD_IDENTITY '+JSON.stringify({engine,profile,beforeIds,deleted:old,afterIds}));
  check('deleted Pod replaced',afterIds.length===3&&new Set(afterIds).size===3&&!afterIds.includes(old)&&beforeIds.filter(id=>id!==old).every(id=>afterIds.includes(id))&&afterIds.filter(id=>!beforeIds.includes(id)).length===1&&await selector.inputValue()==='');
  check('no legacy websocket in Worker session',sockets.length===0);
  const previousWorkers=workers;
  await page.getByRole('button',{name:'Reset cluster'}).click();
  await page.locator('[data-engine="kubesim"][data-worker-ready="true"]').waitFor();
  check('reset opens a new Worker',workers>previousWorkers);
  await page.getByRole('button',{name:'List',exact:true}).click();
  check('fresh cluster after reset',await visible(page.getByText('No Services yet.',{exact:false})));
  check('responsive width',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  if(errors.length)throw Error(errors.join('; '));console.log('PHASE63_PLAYGROUND '+JSON.stringify({engine,profile,mode,checks,workers,errors,sockets,pass:true}));
 }
}catch(error){console.error('PHASE63_PLAYGROUND '+JSON.stringify({engine,profile,mode,checks,workers,errors,sockets,pass:false,failure:String(error)}));throw error}finally{await ctx.close();await browser.close()}
