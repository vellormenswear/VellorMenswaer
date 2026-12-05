import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
if(process.env.VERCEL_ENV!=='preview'||!['vellor-qa-browser-','vellor-fix-order-state-','vellor-natal-qa-'].some(prefix=>process.env.VERCEL_GIT_COMMIT_REF?.startsWith(prefix)))process.exit(0);
if(process.env.VERCEL_GIT_COMMIT_REF?.startsWith('vellor-natal-qa-')){
 const checkout=spawnSync(process.execPath,['--experimental-loader','./scripts/qa-listing-loader.mjs','scripts/qa-christmas-checkout.mjs'],{stdio:'inherit',timeout:120000});
 if(checkout.status!==0)process.exit(1);
 process.exit(0);
}
const dir=mkdtempSync(join(tmpdir(),'vellor-browser-'));
try{
 const install=spawnSync('npm',['install','--prefix',dir,'--no-audit','--no-fund','--no-save','--package-lock=false','playwright-core@1.49.1','@sparticuz/chromium@131.0.1','@fontsource/montserrat@5.2.8','@fontsource/road-rage@5.2.7'],{stdio:'inherit',timeout:180000});
 if(install.status!==0)throw Error('Browser QA dependencies unavailable');
 const run=spawnSync(process.execPath,[process.env.VERCEL_GIT_COMMIT_REF?.startsWith('vellor-natal-qa-')?'scripts/qa-christmas-browser.mjs':'scripts/qa-browser.mjs',dir],{stdio:'inherit',timeout:480000});
 if(run.status!==0)process.exitCode=1;
}finally{rmSync(dir,{recursive:true,force:true})}
