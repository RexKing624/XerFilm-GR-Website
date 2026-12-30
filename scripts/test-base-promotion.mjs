import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,mkdir,link,readdir,rm,unlink,cp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {promoteBase} from './promote-base-release.mjs';
import {baseCandidate,baseCandidateSnapshot,baseReleaseNotes,notesForBase} from './base-release-shared.mjs';
const source=resolve('.'),read=async(root,name)=>JSON.parse(await readFile(join(root,'src',name))),hash=b=>createHash('sha256').update(b).digest('hex');
async function fixture(){
 const root=await mkdtemp(join(tmpdir(),'xerfilm-base-publish-'));await cp(join(source,'src'),join(root,'src'),{recursive:true});await mkdir(join(root,'public/downloads'),{recursive:true});
 for(const entry of await readdir(join(source,'public/downloads'),{withFileTypes:true}))if(entry.isFile())await link(join(source,'public/downloads',entry.name),join(root,'public/downloads',entry.name));
 await cp(join(source,'scripts'),join(root,'scripts'),{recursive:true});await cp(join(source,'package.json'),join(root,'package.json'));
 const historical=await read(root,'historical-source.json');await mkdir(dirname(join(root,'public',historical.file)),{recursive:true});await link(join(source,'public',historical.file),join(root,'public',historical.file));
 return root;
}
async function plan(root){const tests=await read(root,'test-base-releases.json'),latest=await read(root,'latest-base-releases.json'),proof=await read(root,'firmware-validation.json'),set=baseCandidate('gr4',tests.gr4,proof);return{id:randomUUID(),model:'gr4',target:'latest-base',baseVersion:'1.21',version:'V3.13',head:'a'.repeat(40),snapshot:await baseCandidateSnapshot('gr4',set,[latest.gr4.standard,latest.gr4.enhanced]),revision:set.revision,notes:baseReleaseNotes,confirmed:true,verificationId:randomUUID()};}
const pending=(await read(source,'test-base-releases.json')).gr4;
if(pending) test('owner-confirmed promotion replaces only 1.21 V3.12 with the exact checked V3.13 pair',async()=>{
 const root=await fixture();try{
  const before=await read(root,'latest-base-releases.json'),tests=await read(root,'test-base-releases.json'),legacy=await Promise.all(['release.json','enhanced-release.json'].map(n=>read(root,n))),request=await plan(root);
  const {changed,receipt}=await promoteBase(root,request,{skipGit:true});assert.equal(receipt.baseVersion,'1.21');assert.equal(receipt.withdrawnVersion,'V3.12');assert.equal(receipt.verificationId,request.verificationId);
  const after=await read(root,'latest-base-releases.json');for(const model of ['gr3','gr3x'])assert.deepEqual(after[model],before[model]);assert.deepEqual(await Promise.all(['release.json','enhanced-release.json'].map(n=>read(root,n))),legacy);
  const remaining=await read(root,'test-base-releases.json');assert.equal(remaining.gr4,undefined);for(const model of ['gr3','gr3x'])assert.deepEqual(remaining[model],tests[model]);
  for(const variant of ['standard','enhanced']){
   const r=after.gr4[variant];assert.equal(r.version,'V3.13');assert.equal(r.baseVersion,'1.21');assert.equal(r.testRelease,undefined);assert.equal(r.testAccess,undefined);assert.equal(r.encryption,undefined);assert.equal(r.hardwareTested,true);assert.equal(r.publicationRequest,request.id);
   const bin=Buffer.concat(await Promise.all(r.parts.map(p=>readFile(join(root,'public/downloads',p.file)))));assert.equal(hash(bin),tests.gr4[variant].sha256);assert.equal(bin.length,tests.gr4[variant].size);
   for(const p of before.gr4[variant].parts)await assert.rejects(readFile(join(root,'public/downloads',p.file)),{code:'ENOENT'});
  }
  assert.ok(!changed.includes('src/release.json')&&!changed.includes('src/enhanced-release.json'));assert.equal((await promoteBase(root,request,{skipGit:true})).resumed,true);
  await assert.rejects(promoteBase(root,{...request,version:'V3.99'},{skipGit:true}),/receipt mismatch/);
  const copy=(await import('file://'+join(root,'src/i18n.js'))).copy;for(const lang of ['zh','en','ja']){assert.ok(copy[lang].enhancedTestNote.includes('V3.13'));assert.ok(!copy[lang].enhancedTestNote.includes('V3.12'));}
  const integrity=execFileSync(process.execPath,['scripts/check-release.mjs'],{cwd:root,encoding:'utf8'});assert.match(integrity,/release assets verified/);
  const downloads=execFileSync(process.execPath,['scripts/test-download.mjs'],{cwd:root,encoding:'utf8'});assert.match(downloads,/All three stable pairs/);
 }finally{await rm(root,{recursive:true,force:true});}
});
if(pending) test('consent, independent approval, startup proof, stale snapshot and corrupted test bytes block all writes',async()=>{
 const root=await fixture();try{
  const before=await read(root,'latest-base-releases.json'),request=await plan(root);
  for(const bad of [{...request,confirmed:false},{...request,verificationId:undefined},{...request,baseVersion:'1.11'},{...request,model:'gr3'},{...request,snapshot:'0'.repeat(64)},{...request,version:'V3.12'}])await assert.rejects(promoteBase(root,bad,{skipGit:true}));
  const proof=await read(root,'firmware-validation.json');proof['gr4:1.21'].startupAndMemoryPassed=false;await writeFile(join(root,'src/firmware-validation.json'),JSON.stringify(proof));await assert.rejects(promoteBase(root,request,{skipGit:true}));proof['gr4:1.21'].startupAndMemoryPassed=true;await writeFile(join(root,'src/firmware-validation.json'),JSON.stringify(proof));
  const tests=await read(root,'test-base-releases.json'),part=join(root,'public/downloads',tests.gr4.standard.parts[0].file),bad=Buffer.from(await readFile(part));bad[0]^=1;
  // Unlink the temporary hard link before corrupting, preserving source assets.
  await unlink(part);await writeFile(part,bad);await assert.rejects(promoteBase(root,request,{skipGit:true}),/Damaged test chunk/);
  assert.deepEqual(await read(root,'latest-base-releases.json'),before);
 }finally{await rm(root,{recursive:true,force:true});}
});

if(!pending)test('completed 1.21 publication has no pending pair to publish again',async()=>{const root=await fixture();try{assert.equal((await read(root,'test-base-releases.json')).gr4,undefined);assert.equal((await read(root,'latest-base-releases.json')).gr4.standard.version,'V3.13');}finally{await rm(root,{recursive:true,force:true});}});

const gr3xPending=(await read(source,'test-base-releases.json')).gr3x;
const gr3xPassword=process.env.GR3X_TEST_PASSWORD||process.env.FIRMWARE_TEST_PASSWORD_GR3X_171;
if(gr3xPending)test('owner promotion decrypts exact IIIx1.71 pair and replaces only1.70; wrong password makes no changes',{skip:!gr3xPassword},async()=>{
 const root=await fixture();try{
  const before=await read(root,'latest-base-releases.json'),tests=await read(root,'test-base-releases.json'),proof=await read(root,'firmware-validation.json'),oldPair=await Promise.all(['gr3x-release.json','gr3x-enhanced-release.json'].map(n=>read(root,n))),set=baseCandidate('gr3x',tests.gr3x,proof);
  const request={id:randomUUID(),model:'gr3x',target:'latest-base',baseVersion:'1.71',version:'V3.12',head:'a'.repeat(40),snapshot:await baseCandidateSnapshot('gr3x',set,[before.gr3x.standard,before.gr3x.enhanced]),revision:set.revision,notes:notesForBase('gr3x'),confirmed:true,verificationId:randomUUID()};
  await assert.rejects(promoteBase(root,request,{skipGit:true,password:'incorrect-fixture-password'}),/authentication failed/);assert.deepEqual(await read(root,'latest-base-releases.json'),before);
  const result=await promoteBase(root,request,{skipGit:true,password:gr3xPassword}),after=await read(root,'latest-base-releases.json');
  assert.equal(result.receipt.baseVersion,'1.71');assert.equal(result.receipt.withdrawnBaseVersion,'1.70');assert.deepEqual(after.gr4,before.gr4);assert.deepEqual(after.gr3,before.gr3);assert.deepEqual(await Promise.all(['gr3x-release.json','gr3x-enhanced-release.json'].map(n=>read(root,n))),oldPair);
  assert.equal((await read(root,'test-base-releases.json')).gr3x,undefined);assert.deepEqual((await read(root,'test-base-releases.json')).gr3,tests.gr3);
  for(const variant of ['standard','enhanced']){
   const r=after.gr3x[variant];assert.equal(r.baseVersion,'1.71');assert.equal(r.selectionAboveVersion,'1.60');assert.equal(r.encryption,undefined);assert.equal(r.testRelease,undefined);assert.equal(r.testAccess,undefined);assert.equal(r.downloadSize,undefined);assert.equal(r.hardwareTested,true);
   const bin=Buffer.concat(await Promise.all(r.parts.map(p=>readFile(join(root,'public/downloads',p.file)))));assert.equal(hash(bin),tests.gr3x[variant].sha256);
   for(const p of before.gr3x[variant].parts)await assert.rejects(readFile(join(root,'public/downloads',p.file)),{code:'ENOENT'});
  }
  assert.equal((await promoteBase(root,request,{skipGit:true,password:gr3xPassword})).resumed,true);
  const copy=(await import('file://'+join(root,'src/i18n.js'))).copy;for(const lang of ['zh','en','ja']){assert.ok(copy[lang].modelReleases.gr3x.compatible.includes('1.60'));assert.ok(copy[lang].modelReleases.gr3x.compatible.includes('1.71'));assert.ok(!copy[lang].modelReleases.gr3x.compatible.includes('1.70'));}
  assert.match(execFileSync(process.execPath,['scripts/check-release.mjs'],{cwd:root,encoding:'utf8'}),/release assets verified/);
  assert.match(execFileSync(process.execPath,['scripts/test-download.mjs'],{cwd:root,encoding:'utf8'}),/All three stable pairs/);
 }finally{await rm(root,{recursive:true,force:true});}
});

const gr3Pending=(await read(source,'test-base-releases.json')).gr3;
const gr3Password=process.env.GR3_TEST_PASSWORD||process.env.FIRMWARE_TEST_PASSWORD_GR3_221;
if(gr3Pending)test('owner promotion decrypts exact III2.21 pair and replaces only2.20; wrong password makes no changes',{skip:!gr3Password},async()=>{
 const root=await fixture();try{
  const before=await read(root,'latest-base-releases.json'),tests=await read(root,'test-base-releases.json'),proof=await read(root,'firmware-validation.json'),oldPair=await Promise.all(['gr3-release.json','gr3-enhanced-release.json'].map(n=>read(root,n))),set=baseCandidate('gr3',tests.gr3,proof);
  const request={id:randomUUID(),model:'gr3',target:'latest-base',baseVersion:'2.21',version:'V3.12',head:'a'.repeat(40),snapshot:await baseCandidateSnapshot('gr3',set,[before.gr3.standard,before.gr3.enhanced]),revision:set.revision,notes:notesForBase('gr3'),confirmed:true,verificationId:randomUUID()};
  await assert.rejects(promoteBase(root,request,{skipGit:true,password:'incorrect-fixture-password'}),/authentication failed/);assert.deepEqual(await read(root,'latest-base-releases.json'),before);
  const result=await promoteBase(root,request,{skipGit:true,password:gr3Password}),after=await read(root,'latest-base-releases.json');
  assert.equal(result.receipt.baseVersion,'2.21');assert.equal(result.receipt.withdrawnBaseVersion,'2.20');assert.deepEqual(after.gr4,before.gr4);assert.deepEqual(after.gr3x,before.gr3x);assert.deepEqual(await Promise.all(['gr3-release.json','gr3-enhanced-release.json'].map(n=>read(root,n))),oldPair);
  assert.equal((await read(root,'test-base-releases.json')).gr3,undefined);assert.deepEqual((await read(root,'test-base-releases.json')).gr3x,tests.gr3x);
  for(const variant of ['standard','enhanced']){
   const r=after.gr3[variant];assert.equal(r.baseVersion,'2.21');assert.equal(r.selectionAboveVersion,'2.10');assert.equal(r.encryption,undefined);assert.equal(r.testRelease,undefined);assert.equal(r.testAccess,undefined);assert.equal(r.downloadSize,undefined);assert.equal(r.hardwareTested,true);
   const bin=Buffer.concat(await Promise.all(r.parts.map(p=>readFile(join(root,'public/downloads',p.file)))));assert.equal(hash(bin),tests.gr3[variant].sha256);
   for(const p of before.gr3[variant].parts)await assert.rejects(readFile(join(root,'public/downloads',p.file)),{code:'ENOENT'});
  }
  assert.equal((await promoteBase(root,request,{skipGit:true,password:gr3Password})).resumed,true);
  const copy=(await import('file://'+join(root,'src/i18n.js'))).copy;for(const lang of ['zh','en','ja']){assert.ok(copy[lang].modelReleases.gr3.compatible.includes('2.10'));assert.ok(copy[lang].modelReleases.gr3.compatible.includes('2.21'));assert.ok(!copy[lang].modelReleases.gr3.compatible.includes('2.20'));assert.ok(copy[lang].officialUpdateNotice.includes('current adapted base: 2.21')||copy[lang].officialUpdateNotice.includes('当前适配基底 2.21')||copy[lang].officialUpdateNotice.includes('現在の対応ベース：2.21'));assert.ok(!/GR III (?:supports|支持|は)[^;；]*2\.20/.test(copy[lang].officialUpdateNotice));}
  assert.match(execFileSync(process.execPath,['scripts/check-release.mjs'],{cwd:root,encoding:'utf8'}),/release assets verified/);
  assert.match(execFileSync(process.execPath,['scripts/test-download.mjs'],{cwd:root,encoding:'utf8'}),/All three stable pairs/);
 }finally{await rm(root,{recursive:true,force:true});}
});
