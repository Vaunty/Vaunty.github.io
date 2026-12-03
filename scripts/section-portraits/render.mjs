// From the repository root: node scripts/section-portraits/render.mjs
// Requires headless Chrome, playwright-core, esbuild and Python/Pillow.
// --proof renders only the eight original busts to a private contact sheet.
// --angles checks both sides. --world=tv-left-on refreshes a single wardrobe.
import { createRequire } from 'node:module';
import { mkdtemp, readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, execSync } from 'node:child_process';
import { build } from 'esbuild';
import { portraits } from './poses.js';
import { FABRIC_STYLES } from '../../src/frog-outfits.js';
import { finishBustSurfaces } from '../frog/bust-finish/apply.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const require=createRequire(import.meta.url);
let playwright;
try { playwright=require('playwright-core'); }
catch {
  const globalDirectory=execSync('npm root -g',{encoding:'utf8'}).trim();
  playwright=require(path.join(globalDirectory,'@playwright/mcp/node_modules/playwright-core'));
}
const angles=process.argv.includes('--angles');
const proof=process.argv.includes('--proof')||angles;
const worldArgument=process.argv.find(arg=>arg.startsWith('--world='))?.slice(8);
const selected=worldArgument?.split(',');
if(selected?.some(world=>world!=='base' && !(world in FABRIC_STYLES)))throw Error('Unknown world '+worldArgument);
const wardrobeArgument=process.argv.find(arg=>arg.startsWith('--wardrobe='))?.slice(11);
const qa=path.join(root,'test-results/tab-portraits/artist');
const candidate=process.argv.includes('--candidate');
const target=candidate?path.join(qa,'candidate'):proof?path.join(qa,'prototype'):path.join(root,'assets/section-portraits');
const work=await mkdtemp(path.join(tmpdir(),'frog-portraits-'));
const compiled=await build({entryPoints:[path.join(root,'scripts/section-portraits/studio.js')],bundle:true,format:'esm',write:false});
const browser=await playwright.chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const allowed=new Set(['mascot.glb','mascot-rigged.glb','mascot-rigged-arm-review.glb','frog-outfits.glb','chowder-pattern.webp']);
try {
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{if(e.type()==='error'){errors.push(e.text());console.error(e.text());}});
  await page.route('**/*',async route=>{
    const {pathname}=new URL(route.request().url());
    if(pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Portrait studio</title>'});
    if(pathname==='/studio.js')return route.fulfill({contentType:'text/javascript',body:Buffer.from(compiled.outputFiles[0].contents)});
    if(pathname.startsWith('/assets/')&&allowed.has(pathname.slice(8))){
      const file=pathname==='/assets/frog-outfits.glb'&&wardrobeArgument
        ? path.resolve(wardrobeArgument) : path.join(root,pathname.slice(1));
      const bytes=await readFile(file);
      return route.fulfill({body:pathname==='/assets/mascot.glb'?finishBustSurfaces(bytes):bytes});
    }
    return route.abort();
  });
  await page.goto('http://portrait.test/');
  const distances=await page.evaluate(async()=>{
    const {studio}=await import('/studio.js');
    window.studio=await studio();return window.studio.bindError;
  });
  console.log('Shoulder socket registration:',distances);
  const worlds=selected??(angles?['base','transmutation']:proof?['base']:['base',...Object.keys(FABRIC_STYLES)]);
  for(const world of worlds)for(const angle of angles?[-55,0,55]:[0]){
    const key=angles?world+'_'+angle:world;
    await mkdir(path.join(work,key),{recursive:true});
    for(const tab of Object.keys(portraits)){
      const encoded=await page.evaluate(([w,t,s,a])=>window.studio.render(w,t,s,a),[world,tab,proof?480:960,angle]);
      await writeFile(path.join(work,key,tab+'.png'),Buffer.from(encoded,'base64'));
    }
    console.log('Rendered',world);
  }
  if(errors.length)throw Error(errors.join('\n'));
  execFileSync('python',[path.join(root,'scripts/section-portraits/pack.py'),work,target,qa,...(angles?['--angles','--proof']:proof?['--proof']:[])],{stdio:'inherit'});
} finally {
  await browser.close();
  if(path.dirname(work)===path.resolve(tmpdir()) && path.basename(work).startsWith('frog-portraits-')){
    await rm(work,{recursive:true,force:true});
  }
}
