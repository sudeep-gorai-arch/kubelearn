import {chromium,firefox,webkit} from './browser-tools/node_modules/playwright/index.mjs';
const engine=process.argv[2],profile=process.argv[3];const browser=await ({chromium,firefox,webkit}[engine]).launch({headless:true});
const context=await browser.newContext(profile==='mobile'?{viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true}:{viewport:{width:1280,height:800}});
const page=await context.newPage(),errors=[];let workers=0;page.on('worker',()=>workers++);page.on('pageerror',e=>errors.push(String(e)));
try{
 await page.goto('http://127.0.0.1:3000/phase62-worker',{waitUntil:'networkidle',timeout:60000});await page.getByRole('button',{name:'Run worker checks'}).click();
 await page.waitForFunction(()=>document.querySelector('[data-testid=result]')?.textContent?.startsWith('{'),{},{timeout:90000});
 const report=JSON.parse(await page.getByTestId('result').innerText());
 console.log('PHASE62_BROWSER '+JSON.stringify({engine,profile,workers,errors,...report}));
 if(!report.pass||report.checks.length!==8||workers<3||errors.length)throw Error('Browser gate failed');
}finally{await context.close();await browser.close()}
