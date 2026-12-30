import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
import {handleReleases} from '../src/releases.js';

const root=new URL('../../',import.meta.url),origin='https://filmgr.xergnik.com';
const read=n=>JSON.parse(readFileSync(new URL('src/'+n,root)));
class DigestStream extends WritableStream{
 constructor(){let resolve,reject;const digest=new Promise((a,b)=>{resolve=a;reject=b;}),hash=createHash('sha256');super({write:b=>hash.update(b),close:()=>resolve(hash.digest()),abort:()=>reject(Error('aborted'))});this.digest=digest;}
}
function setup(){
 const db=new DatabaseSync(':memory:');for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8'));
 const state={head:'a'.repeat(40),dispatches:[],parts:0,corrupt:false,run:{id:456,status:'queued'},receipt:null};
 const buffers={},pair={};
 for(const [index,variant]of ['standard','enhanced'].entries()){const bin=Buffer.alloc(1200000+index*120000,17+index),parts=[];for(let n=0;n<3;n++){const chunk=bin.subarray(n*bin.length/3,(n+1)*bin.length/3),file=`firmware-gr4-v3.13-base121-test-${variant}-fixture.part${n+1}`;buffers[file]=chunk;parts.push({file,size:chunk.length,sha256:createHash('sha256').update(chunk).digest('hex')});}pair[variant]={version:'V3.13',internalVersion:'1.21-GN-R8'+(index?'-H':''),statisticsVersion:'V3.13-test',downloadVariant:variant,baseVersion:'1.21',installationVersion:index?'1.22':'1.21',filename:'fwdc248b.bin',size:bin.length,sha256:createHash('sha256').update(bin).digest('hex'),hardwareTested:false,releaseApproved:true,testRelease:true,testAccess:'open',parts};}
 const names=['test-releases.json','release.json','enhanced-release.json','gr3-release.json','gr3-enhanced-release.json','gr3x-release.json','gr3x-enhanced-release.json','test-base-releases.json','latest-base-releases.json','firmware-validation.json'];
 const files=Object.fromEntries(names.map(n=>[n,read(n)]));files['test-releases.json']={};files['test-base-releases.json']={gr4:pair};
 files['latest-base-releases.json'].gr4={standard:{...pair.standard,version:'V3.12',internalVersion:'1.21-R2',sha256:'a'.repeat(64)},enhanced:{...pair.enhanced,version:'V3.12',internalVersion:'1.21-R2-H',sha256:'b'.repeat(64)}};
 files['firmware-validation.json']={'gr4:1.21':{baseVersion:'1.21',version:'V3.13',revision:'1.21-GN-R8',startupAndMemoryPassed:true,independentBinDecodePassed:true,offlineChecks:6738,firmware:['standard','enhanced'].map(variant=>({variant,size:pair[variant].size,sha256:pair[variant].sha256,rtosSha256:'c'.repeat(64)}))}};
 const env={ADMIN_TOKEN:'private-admin-test-token-at-least-32',RELEASE_GITHUB_TOKEN:'private-deploy-test-token',RELEASE_DIGEST_STREAM:DigestStream,
  DB:{prepare(sql){let args=[];return{bind(...v){args=v;return this;},async all(){return{results:db.prepare(sql).all(...args)};},async run(){return db.prepare(sql).run(...args);}}}},
  RELEASE_FETCH:async(url,options={})=>{
   const u=new URL(url);assert.equal(options.redirect,'manual');
   if(u.hostname==='raw.githubusercontent.com'){
    assert.ok(u.pathname.startsWith('/RexKing624/XerFilm-GR-Website/'+state.head+'/public/downloads/'));assert.equal(options.headers.Authorization,undefined);
    let bytes=buffers[u.pathname.split('/').at(-1)];assert.ok(bytes);state.parts++;
    if(state.corrupt){bytes=Buffer.from(bytes);bytes[0]^=1;}
    return new Response(bytes);
   }
   if(u.hostname==='filmgr.xergnik.com')return state.receipt?Response.json(state.receipt):new Response('pending',{status:404});
   assert.equal(u.hostname,'api.github.com');
   if(u.pathname.endsWith('/commits/main'))return Response.json({sha:state.head});
   if(u.pathname.includes('/contents/src/'))return Response.json(structuredClone(files[u.pathname.split('/').at(-1)]));
   if(u.pathname.endsWith('/dispatches')){state.dispatches.push(JSON.parse(options.body));return Response.json({workflow_run_id:456});}
   if(u.pathname.endsWith('/actions/runs/456'))return Response.json(state.run);
   throw Error('Unexpected URL '+url);
  }};
 const call=(path='',body,headers={})=>handleReleases(new Request('https://admin.example/api/releases'+path,{method:body?'POST':'GET',headers:{Origin:origin,Authorization:'Bearer '+env.ADMIN_TOKEN,...(body?{'Content-Type':'application/json'}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})}),env);
 const plan=async()=>{const c=await(await call()).json(),m=c.models.find(m=>m.id==='gr4');return{id:randomUUID(),model:'gr4',version:m.candidate.version,head:c.head,snapshot:m.candidate.snapshot,notes:m.candidate.notes,confirmed:true};};
 const verify=async p=>{const r=await call('/verify',{model:p.model,head:p.head,snapshot:p.snapshot});assert.equal(r.status,200,JSON.stringify(await r.clone().json()));return r.json();};
 return {db,state,files,env,call,plan,verify};
}

test('1.21 catalog separates V3.12 stable from open V3.13 testing and requires file verification',async()=>{
 const s=setup(),r=await(await s.call()).json(),m=r.models.find(m=>m.id==='gr4');
 assert.equal(m.stable[0].version,'V3.12');assert.equal(m.stable[0].baseVersion,'1.21');assert.equal(m.candidate.version,'V3.13');assert.equal(m.candidate.target,'latest-base');assert.equal(m.candidate.requiresVerification,true);assert.equal(m.candidate.verification,null);assert.equal(m.candidate.offlineChecks,6738);
 assert.ok(!JSON.stringify(r).includes('private-deploy-test-token'));assert.ok(!JSON.stringify(r).includes('private-admin-test-token'));
 const p=await s.plan();assert.equal((await s.call('/publish',p)).status,409);assert.equal((await s.call('/publish',{...p,confirmed:false})).status,400);assert.equal(s.state.dispatches.length,0);
});
test('both fixture BINs are streamed and checked before owner consent can dispatch only the 1.21 pair',async()=>{
 const s=setup(),p=await s.plan(),checked=await s.verify(p);assert.equal(checked.passed,true);assert.equal(checked.physicalTestConfirmed,false);assert.equal(checked.firmware.length,2);assert.equal(s.state.parts,6);
 assert.deepEqual(checked.firmware.map(r=>r.sha256),['standard','enhanced'].map(v=>s.files['test-base-releases.json'].gr4[v].sha256));
 assert.equal((await s.verify(p)).id,checked.id);assert.equal(s.state.parts,6);assert.equal(s.state.dispatches.length,0);assert.equal(s.db.prepare('SELECT COUNT(*) n FROM downloads').get().n,0);
 const request={...p,verificationId:checked.id};assert.equal((await s.call('/publish',request)).status,202);assert.equal(s.state.dispatches.length,1);
 const sent=JSON.parse(s.state.dispatches[0].inputs.request);assert.equal(sent.target,'latest-base');assert.equal(sent.baseVersion,'1.21');assert.equal(sent.revision,'1.21-GN-R8');assert.equal(sent.verificationId,checked.id);assert.equal(sent.confirmed,true);
 assert.equal((await s.call('/publish',request)).status,202);assert.equal(s.state.dispatches.length,1);
 assert.equal((await s.call('/publish',{...request,verificationId:randomUUID()})).status,409);
 s.state.run={id:456,status:'completed',conclusion:'success'};s.state.receipt={id:p.id,model:'gr4',version:'V3.13',revision:'1.21-GN-R8'};
 assert.equal((await(await s.call('/jobs/'+p.id)).json()).status,'in_progress');
 Object.assign(s.state.receipt,{target:'latest-base',baseVersion:'1.21',verificationId:checked.id});assert.equal((await(await s.call('/jobs/'+p.id)).json()).status,'success');
});
test('damaged bytes cannot create a successful check or publish',async()=>{
 const s=setup(),p=await s.plan();s.state.corrupt=true;const response=await s.call('/verify',{model:p.model,head:p.head,snapshot:p.snapshot});assert.equal(response.status,422);assert.equal((await response.json()).error,'firmware-mismatch');assert.equal(s.db.prepare('SELECT COUNT(*) n FROM release_verifications').get().n,0);assert.equal((await s.call('/publish',{...p,verificationId:randomUUID()})).status,409);assert.equal(s.state.dispatches.length,0);
});
test('expired, missing and stale verification never authorize publication',async()=>{
 const s=setup(),p=await s.plan(),checked=await s.verify(p);s.db.prepare('UPDATE release_verifications SET expires_at=?').run('2000-01-01T00:00:00Z');assert.equal((await s.call('/publish',{...p,verificationId:checked.id})).status,409);s.state.head='b'.repeat(40);assert.equal((await s.call('/publish',{...p,verificationId:checked.id})).status,409);assert.equal(s.state.dispatches.length,0);
});
test('verification and approval stay authenticated and restricted to the official origin',async()=>{
 const s=setup(),p=await s.plan(),body={model:p.model,head:p.head,snapshot:p.snapshot};
 assert.equal((await s.call('/verify',body,{Authorization:''})).status,401);assert.equal((await s.call('/verify',body,{Origin:'https://invalid.example'})).status,403);assert.equal((await s.call('/verify',{...body,model:'gr3'})).status,409);assert.equal((await s.call('/verify',{...body,model:'other-model'})).status,400);assert.equal((await s.call('/verify',{...body,extra:'injected'})).status,400);assert.equal(s.state.parts,0);
});
