import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createHash,createCipheriv,pbkdf2Sync,randomUUID} from 'node:crypto';
import {handleReleases} from '../src/releases.js';
const root=new URL('../../',import.meta.url),read=n=>JSON.parse(readFileSync(new URL('src/'+n,root))),hash=b=>createHash('sha256').update(b).digest('hex');
class DigestStream extends WritableStream{
 constructor(){let resolve,reject;const digest=new Promise((a,b)=>{resolve=a;reject=b;}),h=createHash('sha256');super({write:b=>h.update(b),close:()=>resolve(h.digest()),abort:()=>reject(Error('aborted'))});this.digest=digest;}
}
function setup(){
 const db=new DatabaseSync(':memory:');for(const f of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8'));
 const state={head:'a'.repeat(40),dispatches:[],parts:0,corrupt:false,receipt:null,run:{id:789,status:'queued'}},buffers={},pair={};
 for(const [i,variant]of ['standard','enhanced'].entries()){
  const bin=Buffer.alloc(1200000+i*120000,19+i),salt=Buffer.alloc(16,3+i),iv=Buffer.alloc(12,5+i),checkIV=Buffer.alloc(12,7+i),key=pbkdf2Sync('fixture-only-password',salt,210000,32,'sha256');
  const encrypt=(bytes,nonce)=>{const c=createCipheriv('aes-256-gcm',key,nonce);return Buffer.concat([c.update(bytes),c.final(),c.getAuthTag()]);};
  const bytes=encrypt(bin,iv),parts=[];
  for(let n=0;n<3;n++){const chunk=bytes.subarray(Math.floor(n*bytes.length/3),Math.floor((n+1)*bytes.length/3)),file=`firmware-gr3x-v3.12-base171-test-${variant}-fixture.part${n+1}`;buffers[file]=chunk;parts.push({file,size:chunk.length,sha256:hash(chunk)});}
  pair[variant]={version:'V3.12',internalVersion:'1.71-GN-R8-INFO-R1'+(i?'-H':''),statisticsVersion:'V3.12-test',downloadVariant:variant,baseVersion:'1.71',installationVersion:i?'1.72':'1.71',filename:'fwdc243b.bin',camera:'GR IIIx / HDF',size:bin.length,sha256:hash(bin),hardwareTested:false,releaseApproved:true,testRelease:true,testAccess:'password',downloadSize:bytes.length,transportSha256:hash(bytes),parts,encryption:{algorithm:'AES-GCM',kdf:'PBKDF2',iterations:210000,salt:salt.toString('base64'),iv:iv.toString('base64'),check:{iv:checkIV.toString('base64'),ciphertext:encrypt(Buffer.from('XerFilm GR / GR IIIx / HDF / V3.12'),checkIV).toString('base64')}}};
 }
 const files=Object.fromEntries(['test-releases.json','release.json','enhanced-release.json','gr3-release.json','gr3-enhanced-release.json','gr3x-release.json','gr3x-enhanced-release.json','test-base-releases.json','latest-base-releases.json','firmware-validation.json'].map(n=>[n,read(n)]));
 // This fixture exercises the pre-publication1.70 ->1.71 transition even after
 // production has advanced to1.71. Keep its stable state independent of HEAD.
 for(const [i,v]of ['standard','enhanced'].entries())Object.assign(files['latest-base-releases.json'].gr3x[v],{version:'V3.12',statisticsVersion:'V3.12',baseVersion:'1.70',installationVersion:i?'1.71':'1.70',internalVersion:'1.70-fixture'+(i?'-H':''),sha256:(i?'e':'d').repeat(64)});
 files['test-releases.json']={};files['test-base-releases.json']={gr3x:pair};files['firmware-validation.json']={'gr3x:1.71':{baseVersion:'1.71',version:'V3.12',revision:'1.71-GN-R8-INFO-R1',offlineChecks:115122,startupAndMemoryPassed:true,independentBinDecodePassed:true,firmware:['standard','enhanced'].map(variant=>({variant,size:pair[variant].size,sha256:pair[variant].sha256,rtosSha256:'c'.repeat(64),transportSha256:pair[variant].transportSha256,downloadSize:pair[variant].downloadSize}))}};
 const env={ADMIN_TOKEN:'fixture-private-admin-token-long-enough',RELEASE_GITHUB_TOKEN:'fixture-github-token',RELEASE_DIGEST_STREAM:DigestStream,DB:{prepare(sql){let args=[];return{bind(...v){args=v;return this;},async all(){return{results:db.prepare(sql).all(...args)};},async run(){return db.prepare(sql).run(...args);}}}},RELEASE_FETCH:async(url,options={})=>{
  const u=new URL(url);assert.equal(options.redirect,'manual');
  if(u.hostname==='raw.githubusercontent.com'){assert.ok(u.pathname.includes('/'+state.head+'/public/downloads/'));let b=buffers[u.pathname.split('/').at(-1)];assert.ok(b);state.parts++;if(state.corrupt){b=Buffer.from(b);b[0]^=1;}return new Response(b);}
  if(u.hostname==='filmgr.xergnik.com')return state.receipt?Response.json(state.receipt):new Response('pending',{status:404});
  assert.equal(u.hostname,'api.github.com');
  if(u.pathname.endsWith('/commits/main'))return Response.json({sha:state.head});
  if(u.pathname.includes('/contents/src/'))return Response.json(structuredClone(files[u.pathname.split('/').at(-1)]));
  if(u.pathname.endsWith('/dispatches')){state.dispatches.push(JSON.parse(options.body));return Response.json({workflow_run_id:789});}
  if(u.pathname.endsWith('/actions/runs/789'))return Response.json(state.run);
  throw Error('Unexpected endpoint '+url);
 }};
 const call=(suffix='',body)=>handleReleases(new Request('https://backend.example/api/releases'+suffix,{method:body?'POST':'GET',headers:{Origin:'https://filmgr.xergnik.com',Authorization:'Bearer '+env.ADMIN_TOKEN,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})}),env);
 const plan=async()=>{const c=await(await call()).json(),m=c.models.find(m=>m.id==='gr3x');return{id:randomUUID(),model:'gr3x',version:m.candidate.version,head:c.head,snapshot:m.candidate.snapshot,notes:m.candidate.notes,confirmed:true};};
 const verify=async p=>{const r=await call('/verify',{model:p.model,head:p.head,snapshot:p.snapshot});assert.equal(r.status,200,JSON.stringify(await r.clone().json()));return r.json();};
 return{state,files,db,call,plan,verify};
}
test('IIIx admin selects 1.71 testing and retains current1.70 stable until checked owner consent',async()=>{
 const s=setup(),body=await(await s.call()).json(),m=body.models.find(m=>m.id==='gr3x');assert.equal(m.stable[0].baseVersion,'1.70');assert.equal(m.candidate.baseVersion,'1.71');assert.equal(m.candidate.requiresVerification,true);assert.equal(m.candidate.offlineChecks,115122);assert.equal(m.candidate.verification,null);assert.ok(m.candidate.notes.zh.some(s=>s.includes('GF-2')));
 const p=await s.plan();assert.equal((await s.call('/publish',p)).status,409);assert.equal((await s.call('/publish',{...p,confirmed:false})).status,400);assert.equal(s.state.dispatches.length,0);assert.ok(!JSON.stringify(body).includes('ciphertext'));
});
test('encrypted IIIx pair is streamed against pinned transport and dispatches exactly its1.71 promotion',async()=>{
 const s=setup(),p=await s.plan(),v=await s.verify(p);assert.equal(v.passed,true);assert.equal(v.verificationScope,'pinned-encrypted-transport');assert.equal(v.physicalTestConfirmed,false);assert.equal(s.state.parts,6);assert.ok(v.firmware.every(r=>r.plaintextVerified===false&&r.authenticatedBinCheckOnPromotion===true));
 const request={...p,verificationId:v.id};assert.equal((await s.call('/publish',request)).status,202);assert.equal((await s.call('/publish',request)).status,202);assert.equal(s.state.dispatches.length,1);
 const sent=JSON.parse(s.state.dispatches[0].inputs.request);assert.equal(sent.model,'gr3x');assert.equal(sent.baseVersion,'1.71');assert.equal(sent.target,'latest-base');assert.equal(sent.verificationId,v.id);assert.equal(s.db.prepare('SELECT COUNT(*) n FROM downloads').get().n,0);
 s.state.run={id:789,status:'completed',conclusion:'success'};s.state.receipt={id:p.id,model:'gr3x',revision:sent.revision,version:p.version,verificationId:v.id,target:'latest-base',baseVersion:'1.70'};
 assert.equal((await(await s.call('/jobs/'+p.id)).json()).status,'in_progress');s.state.receipt.baseVersion='1.71';assert.equal((await(await s.call('/jobs/'+p.id)).json()).status,'success');
});
test('damaged encrypted IIIx files and expired checks cannot authorize a replacement',async()=>{
 const s=setup(),p=await s.plan();s.state.corrupt=true;assert.equal((await s.call('/verify',{model:p.model,head:p.head,snapshot:p.snapshot})).status,422);assert.equal(s.db.prepare('SELECT COUNT(*) n FROM release_verifications').get().n,0);
 s.state.corrupt=false;const v=await s.verify(p);s.db.prepare('UPDATE release_verifications SET expires_at=?').run('2000-01-01T00:00:00Z');assert.equal((await s.call('/publish',{...p,verificationId:v.id})).status,409);assert.equal(s.state.dispatches.length,0);
});
