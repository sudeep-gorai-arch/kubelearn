import {mkdirSync,copyFileSync,readFileSync} from 'node:fs';
const path='apps/web/src/app/phase62-worker';mkdirSync(path,{recursive:true});copyFileSync('integration/kubesim/browser-page.tsx.template',path+'/page.tsx');
if(!readFileSync('apps/web/next.config.mjs','utf8').includes('extensionAlias'))throw Error('Expected reviewed webpack extensionAlias');
