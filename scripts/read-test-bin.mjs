import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
const hash=b=>createHash('sha256').update(b).digest('hex');

// Use only the supplied password. Verify transport, authenticated decryption
// and the pinned complete BIN before the publisher changes any public file.
export async function readTestBin(downloads,r,password){
 const chunks=[];
 for(const p of r.parts){const b=await readFile(join(downloads,p.file));if(b.length!==p.size||hash(b)!==p.sha256)throw Error('Damaged test chunk');chunks.push(b);}
 const bytes=Buffer.concat(chunks);let bin=bytes;
 if(r.encryption){
  if(bytes.length!==r.downloadSize||hash(bytes)!==r.transportSha256)throw Error('Damaged test download');
  if(typeof password!=='string'||!password)throw Error('Test download password is not configured');
  const e=r.encryption,material=await crypto.subtle.importKey('raw',Buffer.from(password),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:e.iterations,salt:Buffer.from(e.salt,'base64')},material,{name:'AES-GCM',length:256},false,['decrypt']);
  try{
   const proof=await crypto.subtle.decrypt({name:'AES-GCM',iv:Buffer.from(e.check.iv,'base64')},key,Buffer.from(e.check.ciphertext,'base64'));
   if(Buffer.from(proof).toString()!==`XerFilm GR / ${r.camera} / ${r.version}`)throw Error('Wrong test password');
   bin=Buffer.from(await crypto.subtle.decrypt({name:'AES-GCM',iv:Buffer.from(e.iv,'base64')},key,bytes));
  }catch{throw Error('Test download authentication failed');}
 }
 if(bin.length!==r.size||hash(bin)!==r.sha256)throw Error('Firmware identity mismatch');
 return bin;
}
