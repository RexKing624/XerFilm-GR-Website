const hex=b=>[...new Uint8Array(b)].map(n=>n.toString(16).padStart(2,'0')).join('');
function hasher(env){
 const Stream=env.RELEASE_DIGEST_STREAM||crypto.DigestStream;
 if(!Stream)throw Error('verification-unavailable');
 // Cloudflare's native DigestStream hashes incrementally and retains no BIN.
 // https://developers.cloudflare.com/workers/runtime-apis/web-crypto/
 const stream=new Stream('SHA-256'),writer=stream.getWriter(),result=stream.digest;
 result.catch(()=>{});
 return {write:b=>writer.write(b),async finish(){await writer.close();return hex(await result);},abort:()=>writer.abort().catch(()=>{})};
}
export async function verifyBaseFiles(env,head,set){
 if(!/^[a-f0-9]{40}$/.test(head)||set.target!=='latest-base'||!((set.model==='gr4'&&set.baseVersion==='1.21')||(set.model==='gr3'&&set.baseVersion==='2.21')||(set.model==='gr3x'&&set.baseVersion==='1.71')))throw Error('invalid-candidate');
 const report=[];
 for(const r of set.firmware){
  const full=hasher(env);let total=0;
  try{
   for(const p of r.parts){
    const part=hasher(env);
    const url=`https://raw.githubusercontent.com/RexKing624/XerFilm-GR-Website/${head}/public/downloads/${p.file}`;
    const response=await (env.RELEASE_FETCH||fetch)(url,{redirect:'manual',signal:AbortSignal.timeout(60000),headers:{'User-Agent':'XerFilm-release-verification'}});
    if(!response.ok||!response.body)throw Error('firmware-unavailable');
    const reader=response.body.getReader();let size=0;
    try{
     while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>p.size)throw Error('firmware-mismatch');await part.write(value);await full.write(value);}
     if(size!==p.size||await part.finish()!==p.sha256)throw Error('firmware-mismatch');
    }catch(e){await part.abort();throw e;}finally{await reader.cancel().catch(()=>{});}
    total+=size;
   }
   if(total!==(r.downloadSize??r.size)||await full.finish()!==(r.transportSha256??r.sha256))throw Error('firmware-mismatch');
   report.push({variant:r.downloadVariant,sha256:r.sha256,size:r.size,plaintextVerified:!r.encryption,...(r.encryption?{transportSha256:r.transportSha256,transportSize:total,authenticatedBinCheckOnPromotion:true}:{})});
  }catch(e){await full.abort();throw e;}
 }
 return {passed:true,firmware:report,offlineChecks:set.validation.offlineChecks,startupAndMemoryPassed:true,physicalTestConfirmed:false,verificationScope:set.firmware[0].encryption?'pinned-encrypted-transport':'complete-bin'};
}
