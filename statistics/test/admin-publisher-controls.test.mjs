import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../src/admin.html',import.meta.url),'utf8');
new Function(html.match(/<script nonce="__NONCE__">([\s\S]*?)<\/script>/)[1]);
const source=html.slice(html.indexOf('function drawPublisher(){'),html.indexOf('function selectRelease('));
class Element{
 checked=false;disabled=false;hidden=false;textContent='';nextElementSibling={textContent:''};
 replaceChildren(...v){this.children=v;}setAttribute(){}append(...v){this.children=(this.children||[]).concat(v);}
}
function render({verified=false,expired=false,accepted=false,verifying=false,active=false}={}){
 const elements=new Map(),$=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};$('release-confirm').checked=accepted;
 const candidate={requiresVerification:true,offlineChecks:6738,revision:'1.21-GN-R8',verification:verified?{passed:true,expiresAt:new Date(Date.now()+(expired?-1:3600000)).toISOString(),firmware:[{variant:'standard',sha256:'a'.repeat(64)}]}:null};
 const catalog={configured:true,models:[{id:'gr4',label:'GR IV · 1.21',stable:[{version:'V3.12',revision:'1.21-R2'}],candidate}],jobs:[]};
 new Function('$','pt','releaseCatalog','releaseModel','releaseSubmitting','releaseVerifying','releaseActive','releaseJob','document','variantName','selectRelease','retryRelease',source+';drawPublisher();')($,k=>k,catalog,'gr4',false,verifying,()=>active,null,{querySelectorAll:()=>[],createElement:()=>new Element()},v=>v,()=>{},()=>{});
 return $;
}
test('admin cannot confirm or publish before a fresh paired-file check',()=>{
 let $=render({accepted:true});assert.equal($('release-confirm').disabled,true);assert.equal($('release-publish').disabled,true);assert.equal($('release-verification').hidden,false);assert.equal($('release-confirm').nextElementSibling.textContent,'confirmBase');
 $=render({verified:true});assert.equal($('release-confirm').disabled,false);assert.equal($('release-publish').disabled,true);
 $=render({verified:true,accepted:true});assert.equal($('release-publish').disabled,false);
 for(const options of [{verified:true,expired:true,accepted:true},{verified:true,accepted:true,verifying:true},{verified:true,accepted:true,active:true}])assert.equal(render(options)('release-publish').disabled,true);
});
