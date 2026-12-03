import {mkdirSync,copyFileSync,readFileSync,writeFileSync} from 'node:fs';
const path='apps/web/src/app/phase62-worker';mkdirSync(path,{recursive:true});copyFileSync('integration/kubesim/browser-page.tsx.template',path+'/page.tsx');
const config='apps/web/next.config.mjs';const original=readFileSync(config,'utf8');
if(!original.includes("export default {transpilePackages:"))throw Error('Unexpected Next config');
writeFileSync(config,original.replace("export default {transpilePackages:","export default {webpack(config){config.resolve.extensionAlias={...config.resolve.extensionAlias,'.js':['.js','.ts','.tsx']};return config},transpilePackages:"));
