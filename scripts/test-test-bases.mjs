import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {loadFirmware,unlockFirmware} from '../src/download.js';
import {copy} from '../src/i18n.js';
const root=new URL('../',import.meta.url),readJSON=async n=>JSON.parse(await readFile(new URL('src/'+n,root)));
const sets=await readJSON('test-base-releases.json'),pins=await readJSON('approved-test-base-releases.json');
const expected={gr3:['2.21','2.22','fwdc239b.bin','c84a763211d340de9231dc24bd2edc8d2a77f3a21e8f15b69db5df5d062c9ba4','fce000e3ea80e03f92308fd0e6bdab1879fbd3ce5410c8622f083416cae77feb'],gr3x:['1.71','1.72','fwdc243b.bin','884c8199f61fdc700869be456f2880e0a1531ffd82853221c25785286fbc644b','4063b23a3d98ed1b3f88274807c8713cc95718dca3ebb01842ccb4bc9a8d7c06']};
const hash=b=>createHash('sha256').update(b).digest('hex'),realFetch=globalThis.fetch;let calls=0;
globalThis.fetch=async(url,{signal}={})=>{calls++;signal?.throwIfAborted();return new Response(await readFile(new URL(String(url).replace(/^\.\//,'public/'),root)));};
try{
 assert.ok(Object.keys(sets).every(model=>['gr3','gr3x','gr4'].includes(model)));assert.equal(Object.keys(pins).length,Object.keys(sets).length*2);
 if(sets.gr4){
  const validation=await readJSON('firmware-validation.json');assert.equal(validation['gr4:1.21'].startupAndMemoryPassed,true);
  for(const [variant,expectedHash] of [['standard','4f1636cdc726a52543ba0b7d01fe58dddb6254280f34c8f35165f3da48a870ba'],['enhanced','5eea15c4ae05513557ecbe31d4d978ba21487e4c287f38d0f6d84e7e65579dad']]){
   const r=sets.gr4[variant],p=pins['gr4:'+variant];assert.equal(r.sha256,expectedHash);assert.equal(r.version,'V3.13');assert.equal(r.baseVersion,'1.21');assert.equal(r.testRelease,true);assert.equal(r.testAccess,'open');assert.equal(r.hardwareTested,false);assert.equal(r.encryption,undefined);assert.equal(r.statisticsVersion,'V3.13-test');assert.equal(p.testAccess,'open');assert.equal(p.identity[3],expectedHash);assert.ok(r.parts.every(part=>part.file.includes('-test-')));
   const bytes=new Uint8Array(await(await loadFirmware(r)).arrayBuffer());assert.equal(hash(bytes),expectedHash);assert.equal(bytes.length,r.size);
   const corrupt=structuredClone(r);corrupt.parts[0].sha256='0'.repeat(64);await assert.rejects(loadFirmware(corrupt),/Part checksum mismatch/);
   const stop=new AbortController();stop.abort();await assert.rejects(loadFirmware(r,{signal:stop.signal}),{name:'AbortError'});
  }
  console.log('GR IV 1.21 R8 open test pair: no password, exact BINs, corruption and abort passed');
 }
 for(const [model,[base,high,filename,standardHash,enhancedHash]]of Object.entries(expected)){
  if(!sets[model]){assert.ok(['gr3','gr3x'].includes(model));const stable=(await readJSON('latest-base-releases.json'))[model];assert.equal(stable.standard.sha256,standardHash);assert.equal(stable.enhanced.sha256,enhancedHash);continue;}
  const password=model==='gr3x'?(process.env.GR3X_TEST_PASSWORD||process.env.FIRMWARE_TEST_PASSWORD_GR3X_171):(process.env.GR3_TEST_PASSWORD||process.env.FIRMWARE_TEST_PASSWORD_GR3_221);
  for(const variant of ['standard','enhanced']){
   const r=sets[model][variant],p=pins[`${model}:${variant}`];assert.equal(r.baseVersion,base);assert.equal(r.installationVersion,variant==='standard'?base:high);assert.equal(r.filename,filename);assert.equal(r.downloadVariant,variant);assert.equal(r.sha256,variant==='standard'?standardHash:enhancedHash);assert.equal(r.hardwareTested,false);assert.equal(r.testRelease,true);assert.equal(r.releaseApproved,true);assert.equal(r.statisticsVersion,'V3.12-test');assert.equal(r.downloadSize,r.size+16);assert.equal(p.testRelease,true);assert.deepEqual(p.identity,[r.internalVersion,r.installationVersion,r.filename,r.sha256]);
   await assert.rejects(loadFirmware(r),/Password required/);
   for(const wrong of ['incorrect-test-password','1111','4455'])await assert.rejects(unlockFirmware(r,wrong));
   const bytes=Buffer.concat(await Promise.all(r.parts.map(part=>readFile(new URL('public/downloads/'+part.file,root)))));assert.equal(hash(bytes),r.transportSha256);assert.notEqual(hash(bytes),r.sha256);assert.equal(p.transportSha256,r.transportSha256);assert.ok(r.parts.every(p=>p.file.includes('-test-')));
   if(password){
    const decryptionKey=await unlockFirmware(r,password),b=new Uint8Array(await(await loadFirmware(r,{decryptionKey})).arrayBuffer());assert.equal(hash(b),r.sha256);assert.equal(b.length,r.size);
    const bad=structuredClone(r);bad.parts[0].sha256='0'.repeat(64);await assert.rejects(loadFirmware(bad,{decryptionKey}),/Part checksum mismatch/);
    const aborted=new AbortController();aborted.abort();await assert.rejects(loadFirmware(r,{decryptionKey,signal:aborted.signal}),{name:'AbortError'});
   }
   console.log(model,base,variant,'test gate, ciphertext integrity'+(password?', correct password and exact BIN, corruption and cancellation':'')+' passed');
  }
  for(const lang of ['zh','en','ja']){assert.ok(copy[lang].modelReleases[model].compatible.includes(base));assert.ok(copy[lang].officialUpdateNotice.includes(base));}
 }
 console.log('New-base test pairs verified; fetches:',calls);
}finally{globalThis.fetch=realFetch;}
