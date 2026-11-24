import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {loadFirmware,unlockFirmware} from '../src/download.js';
import {copy} from '../src/i18n.js';
const root=new URL('../',import.meta.url),readJSON=async n=>JSON.parse(await readFile(new URL('src/'+n,root)));
const sets=await readJSON('test-base-releases.json'),pins=await readJSON('approved-test-base-releases.json');
const expected={gr3:['2.21','2.22','fwdc239b.bin','89f076a4b551814b4e03891c2f6ca6fd8bf84969ac1d931da42f30da8fd56284','8a2caf2ecd1ad3eecd252952bdd0df7ad361e6db99823bb3187d0b14113ad627'],gr3x:['1.71','1.72','fwdc243b.bin','78aae9d6780a33300540869a742455c8e3ed51f7e2f7f9aa4340cdd67ea470a8','ef5dc315883b76d0a6c3c4c651436092eba93a8141284297b9e2117011fb1ddf']};
const hash=b=>createHash('sha256').update(b).digest('hex'),password=process.env.NEW_BASE_TEST_PASSWORD,realFetch=globalThis.fetch;let calls=0;
globalThis.fetch=async(url,{signal}={})=>{calls++;signal?.throwIfAborted();return new Response(await readFile(new URL(String(url).replace(/^\.\//,'public/'),root)));};
try{
 assert.deepEqual(Object.keys(sets).sort(),['gr3','gr3x']);assert.equal(Object.keys(pins).length,4);
 for(const [model,[base,high,filename,standardHash,enhancedHash]]of Object.entries(expected)){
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
