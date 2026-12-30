import {readFile,writeFile,mkdir,unlink} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {uuidPattern,validNotes,validVersion,compareVersions} from './release-promotion-shared.mjs';
import {baseCandidate,baseCandidateSnapshot,applyBaseReleaseCopy,baseReleasePolicies} from './base-release-shared.mjs';
import {readTestBin} from './read-test-bin.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const json=async p=>JSON.parse(await readFile(p,'utf8'));
const save=(p,j)=>writeFile(p,JSON.stringify(j,null,2)+'\n');

export async function promoteBase(root,request,{skipGit=false,password}={}){
 const keys='baseVersion,confirmed,head,id,model,notes,revision,snapshot,target,verificationId,version';
 const policy=baseReleasePolicies[request?.model];
 if(!policy||Object.keys(request).sort().join(',')!==keys||request.target!=='latest-base'||request.baseVersion!==policy.baseVersion||request.confirmed!==true||!uuidPattern.test(request.id)||!uuidPattern.test(request.verificationId)||!validVersion(request.version)||!validNotes(request.notes)||!/^[a-f0-9]{40}$/.test(request.head)||!/^[a-f0-9]{64}$/.test(request.snapshot))throw Error('Invalid base publication request');
 const src=join(root,'src'),downloads=join(root,'public/downloads');
 let receipt;try{receipt=await json(join(root,`public/release-status/${request.id}.json`));}catch(e){if(e.code!=='ENOENT')throw e;}
 const latest=await json(join(src,'latest-base-releases.json'));
 if(receipt){
  if(receipt.id!==request.id||receipt.target!==request.target||receipt.baseVersion!==request.baseVersion||receipt.model!==request.model||receipt.revision!==request.revision||receipt.version!==request.version||receipt.verificationId!==request.verificationId||receipt.sourceCommit!==request.head||receipt.sourceSnapshot!==request.snapshot||JSON.stringify(receipt.changes)!==JSON.stringify(request.notes)||['standard','enhanced'].some((v,i)=>latest[request.model][v].publicationRequest!==request.id||latest[request.model][v].sha256!==receipt.firmware[i].sha256))throw Error('Publication receipt mismatch');
  return {changed:[],receipt,resumed:true};
 }
 if(!skipGit&&execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim()!==request.head)throw Error('Website changed; refresh the admin page before publishing');
 const tests=await json(join(src,'test-base-releases.json')),validation=await json(join(src,'firmware-validation.json'));
 const set=baseCandidate(request.model,tests[request.model],validation),stable=['standard','enhanced'].map(v=>latest[request.model][v]);
 if(!set||set.revision!==request.revision||set.firmware[0].version!==request.version||await baseCandidateSnapshot(request.model,set,stable)!==request.snapshot)throw Error('Test firmware changed; publication stopped');
 if(compareVersions(request.version,stable[0].version)<0)throw Error('Version downgrade is not allowed');
 const testPins=await json(join(src,'approved-test-base-releases.json')),bins=[];
 // All checks finish before any release file is written. These exact BINs were
 // covered by the committed startup/memory proof; publication never rebuilds them.
 for(const r of set.firmware){
  const pin=testPins[request.model+':'+r.downloadVariant];
  if(pin?.testAccess!==policy.access||pin.testRelease!==true||pin.hardwareTested!==false||JSON.stringify(pin.identity)!==JSON.stringify([r.internalVersion,r.installationVersion,r.filename,r.sha256])||(r.encryption&&pin.transportSha256!==r.transportSha256))throw Error('Independent test approval mismatch');
  bins.push(await readTestBin(downloads,r,password));
 }
 const pins=await json(join(src,'approved-latest-base-releases.json')),changed=[],released=[];
 const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 for(let i=0;i<2;i++){
  const r=structuredClone(set.firmware[i]),variant=r.downloadVariant;
  for(const key of ['testRelease','testAccess','testSummary','encryption','downloadSize','transportSha256'])delete r[key];
  Object.assign(r,{version:request.version,statisticsVersion:request.version,hardwareTested:true,releaseApproved:true,releaseDate:date,publicationRequest:request.id,...policy.selection});
  r.parts=[];const bin=bins[i];
  for(let offset=0,n=1;offset<bin.length;offset+=16777216,n++){
   const b=bin.subarray(offset,offset+16777216),file=`firmware-${request.model}-${request.version.toLowerCase()}-base${policy.baseVersion.replace('.','')}-${variant}-${r.sha256.slice(0,8)}-${request.id.slice(0,8)}.part${n}`;
   await writeFile(join(downloads,file),b,{flag:'wx'});r.parts.push({file,size:b.length,sha256:hash(b)});changed.push('public/downloads/'+file);
  }
  latest[request.model][variant]=r;released.push(r);
  pins[request.model+':'+variant]={identity:[r.internalVersion,r.installationVersion,r.filename,r.sha256],version:r.version,hardwareTested:true,testRelease:false};
  delete testPins[request.model+':'+variant];
 }
 delete tests[request.model];
 for(const [name,data]of [['latest-base-releases.json',latest],['approved-latest-base-releases.json',pins],['test-base-releases.json',tests],['approved-test-base-releases.json',testPins]]){await save(join(src,name),data);changed.push('src/'+name);}
 // Other models and the selected model's older-base pair retain their bytes.
 const used=new Set();for(const groups of [latest,tests])for(const pair of Object.values(groups))for(const r of Object.values(pair))for(const p of r.parts)used.add(p.file);
 for(const r of [...stable,...set.firmware])for(const p of r.parts)if(!used.has(p.file)){await unlink(join(downloads,p.file));changed.push('public/downloads/'+p.file);}
 const copy=(await import(pathToFileURL(join(src,'i18n.js')).href+'?basepublication='+request.id)).copy;
 applyBaseReleaseCopy(copy,request.version,request.notes,request.model);
 await writeFile(join(src,'i18n.js'),'export const copy = '+JSON.stringify(copy,null,2)+';\n');changed.push('src/i18n.js');
 receipt={id:request.id,model:request.model,target:request.target,baseVersion:request.baseVersion,revision:request.revision,version:request.version,withdrawnVersion:stable[0].version,withdrawnBaseVersion:stable[0].baseVersion,verificationId:request.verificationId,sourceCommit:request.head,sourceSnapshot:request.snapshot,publishedAt:new Date().toISOString(),firmware:released.map(r=>({variant:r.downloadVariant,revision:r.internalVersion,sha256:r.sha256})),changes:request.notes,hardwareTestAttestation:`Owner confirmed both ${request.baseVersion} variants after camera testing before requesting publication.`};
 await mkdir(join(root,'public/release-status'),{recursive:true});await save(join(root,`public/release-status/${request.id}.json`),receipt);changed.push(`public/release-status/${request.id}.json`);
 return {changed:[...new Set(changed)],receipt};
}
