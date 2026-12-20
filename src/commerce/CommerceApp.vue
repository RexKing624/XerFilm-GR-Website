<script setup>
import {computed,nextTick,onMounted,onBeforeUnmount,ref,watch} from 'vue';
import {commerceCopy} from './copy';
import {api,saveDownload,mediaURL,recommendedCurrency} from './api';
import AdminPanel from './AdminPanel.vue';
import LegalPage from './LegalPage.vue';
import './commerce.css';
const stored=k=>{try{return localStorage.getItem(k);}catch{return null;}};
const lang=ref(stored('site-language')||(/^zh/.test(navigator.language)?'zh':/^ja/.test(navigator.language)?'ja':'en'));
if(!['zh','ja','en'].includes(lang.value))lang.value='en';
const theme=ref(stored('site-theme')||'dark');
const currency=ref(stored('store-currency')||recommendedCurrency(navigator.language));
const t=computed(()=>commerceCopy[lang.value]);
const route=location.pathname.replace(/\/$/,'');
const cancelled=new URLSearchParams(location.search).has('cancelled');
const slug=route.startsWith('/store/')?decodeURIComponent(route.split('/')[2]):'';
const legalSlug=route.startsWith('/legal/')?route.split('/')[2]:'';
const error=ref(''),busy=ref(false),notice=ref(''),products=ref([]),product=ref(null),health=ref(null),terms=ref(false),compatible=ref(false);
const code=ref(''),device=ref(''),license=ref(null),transferOpen=ref(false),newDevice=ref(''),transferConfirmed=ref(false),email=ref('');
const order=ref(null),recoveryToken=ref(''),recovered=ref([]);
const transferDialog=ref(null);
watch(transferOpen,async value=>{await nextTick();if(value)transferDialog.value?.showModal();else transferDialog.value?.close();});
watch(code,()=>{license.value=null;transferOpen.value=false;});
let polling;
watch(lang,v=>{document.documentElement.lang=v;try{localStorage.setItem('site-language',v);}catch{}},{immediate:true});
watch(theme,v=>{document.documentElement.dataset.theme=v;document.documentElement.style.colorScheme=v;try{localStorage.setItem('site-theme',v);}catch{}},{immediate:true});
watch(currency,v=>{try{localStorage.setItem('store-currency',v);}catch{}});
const title=p=>p?.title?.[lang.value]||p?.title?.en||'';
const description=p=>p?.description?.[lang.value]||p?.description?.en||'';
const money=p=>p?.isFree?t.value.free:p?.prices?.[currency.value]===undefined?'—':new Intl.NumberFormat(lang.value==='zh'?'zh-CN':lang.value==='ja'?'ja-JP':'en-US',{style:'currency',currency:currency.value}).format((p?.prices?.[currency.value]||0)/(currency.value==='jpy'?1:100));
const state=computed(()=>license.value?({UNACTIVATED:t.value.unactivated,ACTIVATED:t.value.activated,FINALIZED:t.value.finalized,REVOKED:t.value.revoked}[license.value.status]):'');
async function run(fn){if(busy.value)return;busy.value=true;error.value='';notice.value='';try{await fn();}catch(e){error.value=e.message;}finally{busy.value=false;}}
async function lookup(){await run(async()=>{license.value=await api('/api/license/lookup',{code:code.value.trim().toUpperCase()});device.value=license.value.device||'';compatible.value=false;transferOpen.value=false;});}
async function activate(){await run(async()=>{license.value=await api('/api/license/activate',{code:code.value.trim().toUpperCase(),device:device.value.trim().toUpperCase()});device.value=license.value.device;});}
async function doTransfer(){await run(async()=>{license.value=await api('/api/license/transfer',{code:code.value.trim().toUpperCase(),from:license.value.device,to:newDevice.value.trim().toUpperCase(),confirmed:transferConfirmed.value});device.value=license.value.device;transferOpen.value=false;transferConfirmed.value=false;newDevice.value='';});}
async function download(p){await run(async()=>{const ticket=await api('/api/license/download',{code:code.value.trim().toUpperCase(),device:license.value.device,productId:p.id});const response=await api('/api/delivery',{ticket:ticket.ticket},{binary:true});await saveDownload(response);});}
async function purchase(){await run(async()=>{const result=await api('/api/checkout',{productId:product.value.id,currency:currency.value,locale:lang.value,requestId:crypto.randomUUID()});sessionStorage.setItem('xerfilm-order:'+result.orderId,result.accessToken);location.assign(result.url);});}
async function freeDownload(){await run(async()=>{await saveDownload(await api('/api/free/'+encodeURIComponent(product.value.slug),{},{binary:true}));});}
async function sendRecover(){await run(async()=>{await api('/api/license/recover',{email:email.value.trim(),locale:lang.value});notice.value=t.value.recoverSent;});}
async function confirmRecover(){await run(async()=>{recovered.value=(await api('/api/license/recover/confirm',{token:recoveryToken.value})).licenses;recoveryToken.value='';});}
async function copyCode(value){try{await navigator.clipboard.writeText(value);notice.value=t.value.copied;}catch{notice.value=value;}}
async function checkOrder(){const id=new URLSearchParams(location.search).get('order');let token;try{token=sessionStorage.getItem('xerfilm-order:'+id);}catch{}if(!id||!token){notice.value=t.value.noReceipt;return;}try{const result=await api('/api/order/status',{orderId:id,accessToken:token});order.value=result.order;if(result.code)code.value=result.code;if(result.order.status==='pending')polling=setTimeout(checkOrder,5000);}catch(e){error.value=e.message;}}
onMounted(async()=>{
 // Recovery tokens live only in the URL fragment and memory; remove immediately.
 if(route==='/recover'&&location.hash){recoveryToken.value=new URLSearchParams(location.hash.slice(1)).get('token')||'';history.replaceState(null,'',location.pathname);}
 try{health.value=await api('/api/health');if(route==='/store'){products.value=(await api('/api/products')).products;}else if(slug){product.value=(await api('/api/products/'+encodeURIComponent(slug))).product;}else if(route==='/success'){await checkOrder();}}catch(e){error.value=e.message;}
});
onBeforeUnmount(()=>clearTimeout(polling));
</script>
<template>
<div class="site-shell commerce-shell">
<header class="site-header"><a class="brand" href="/"><img class="commerce-logo" src="/brand/favicon.svg" alt=""><span>XerFilm GR<small class="brand-sub">COLOUR STORE</small></span></a><div class="header-tools"><nav class="primary-nav"><a href="/">{{t.firmware}}</a><a href="/store" :aria-current="route.startsWith('/store')?'page':undefined">{{t.store}}</a><a href="/redeem">{{t.redeem}}</a></nav><div class="language-switch" aria-label="Language"><button v-for="l in ['zh','en','ja']" :key="l" :aria-pressed="lang===l" @click="lang=l">{{{zh:'中',en:'EN',ja:'日'}[l]}}</button></div><button class="theme-switch" aria-label="Theme" @click="theme=theme==='dark'?'light':'dark'">☼</button></div></header>
<div v-if="health&&health.environment!=='production'" class="commerce-test" role="status"><span class="status-dot"></span>{{t.test}}</div>
<main class="commerce-main">
<div v-if="health?.environment==='staging'&&!health.deliveryConfigured" class="commerce-warning">{{t.deliveryPending}}</div>
<div v-if="error" role="alert" class="commerce-error">{{error}}</div><div v-if="notice" role="status" class="commerce-notice">{{notice}}</div>
<AdminPanel v-if="route==='/admin'" :lang="lang" :t="t"/>
<LegalPage v-else-if="legalSlug" :slug="legalSlug" :lang="lang" :t="t"/>
<template v-else-if="route==='/store'">
<section class="commerce-hero"><div><span class="eyebrow">XERFILM / COLOUR LIBRARY</span><h1>{{t.hero}}</h1><p>{{t.intro}}</p></div><label class="commerce-currency">{{t.currency}}<select v-model="currency" aria-label="Currency"><option v-for="c in ['cny','jpy','usd','eur']" :key="c" :value="c">{{c.toUpperCase()}}</option></select></label></section>
<p v-if="cancelled" class="commerce-notice">{{t.cancelled}}</p>
<div class="commerce-products"><article v-for="p in products" :key="p.id" class="commerce-card"><a :href="'/store/'+p.slug"><img v-if="p.images.length" :src="mediaURL(p.images[0])" :alt="title(p)" loading="lazy"><div v-else class="commerce-cover"><span>XF</span><small>{{p.series||'XERFILM COLOURS'}}</small></div><div class="commerce-card-body"><div class="commerce-meta"><span>{{p.series}}</span><span>{{p.bundle.length?t.bundle:p.isFree?t.free:t.paid}}</span></div><h2>{{title(p)}}</h2><p>{{description(p)}}</p><div class="commerce-meta"><span>{{p.cameras.map(x=>x.toUpperCase()).join(' / ')}}</span><span>{{p.firmware}}</span></div><div class="commerce-price"><b>{{money(p)}}</b><span>{{t.details}} ↗</span></div></div></a></article></div><p v-if="!products.length" class="commerce-empty">{{t.empty}}</p>
</template>
<template v-else-if="slug&&product"><a class="commerce-back" href="/store">← {{t.back}}</a><div class="commerce-detail"><div><img v-for="image in product.images" :key="image" class="commerce-example" :src="mediaURL(image)" :alt="title(product)"><div v-if="!product.images.length" class="commerce-cover large"><span>XF</span><small>{{product.series}}</small></div></div><article class="commerce-purchase"><span class="eyebrow">{{product.series}}</span><h1>{{title(product)}}</h1><p>{{description(product)}}</p><dl><div><dt>{{t.cameras}}</dt><dd>{{product.cameras.map(x=>x.toUpperCase()).join(' / ')}}</dd></div><div><dt>{{t.firmwareVersion}}</dt><dd>{{product.firmware}}</dd></div><div><dt>{{t.version}}</dt><dd>{{product.version||'—'}}</dd></div></dl><p v-if="product.bundle.length" class="commerce-note">{{t.included}}</p><p class="commerce-note">{{t.rules}}</p><label class="commerce-currency">{{t.currency}}<select v-model="currency"><option v-for="c in ['cny','jpy','usd','eur']" :key="c" :value="c">{{c.toUpperCase()}}</option></select><strong>{{money(product)}}</strong></label><label class="commerce-check"><input v-model="terms" type="checkbox">{{t.termsCheck}}</label><button class="primary" :disabled="busy||!terms||(!product.isFree&&(!health?.paymentsEnabled||!product.prices[currency]))" @click="product.isFree?freeDownload():purchase()">{{busy?t.busy:product.isFree?t.download:t.buy}} <span>↗</span></button><p v-if="!health?.paymentsEnabled&&!product.isFree" class="commerce-note">{{t.notReady}}</p></article></div></template>
<template v-else-if="route==='/redeem'">
<section class="commerce-heading"><span class="eyebrow">CODE / CAMERA / COLOUR</span><h1>{{t.redeem}}</h1><p>{{t.rules}}</p></section>
<div class="commerce-redeem-layout"><form class="commerce-panel" @submit.prevent="lookup"><span class="eyebrow">01 / {{t.noAccount}}</span><label>{{t.code}}<input v-model="code" class="mono" name="redemptionCode" placeholder="XERF-XXXX-XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false" required maxlength="24"></label><button class="primary" :disabled="busy||!code">{{busy?t.busy:t.lookup}} <span>→</span></button><a class="commerce-back" href="/recover">{{t.recover}} ↗</a></form>
<section v-if="license" class="commerce-panel" aria-live="polite"><div class="commerce-meta"><span>{{state}}</span><span>{{t.remaining}} {{license.transfersRemaining}}</span></div><div class="commerce-authorized"><article v-for="p in license.products" :key="p.id"><h2>{{title(p)}}</h2><small>{{p.cameras.map(x=>x.toUpperCase()).join(' / ')}} · {{p.firmware}} · {{p.version||'—'}}</small><div v-if="license.canDownload" class="commerce-buttons"><button class="outlined" :disabled="busy||!compatible" @click="download(p)">{{t.download}} ↓</button><button class="outlined" :disabled="busy||!compatible" @click="download(p)">{{t.update}} ↻</button></div></article></div>
<form v-if="license.status==='UNACTIVATED'" @submit.prevent="activate"><label>{{t.device}}<input v-model="device" class="mono" name="deviceCode" placeholder="GR4-XXXXXX-XXXXXX-XXXXXX-XXXXXX" autocomplete="off" autocapitalize="characters" spellcheck="false" required></label><small>{{t.deviceHint}}</small><label class="commerce-check"><input v-model="compatible" type="checkbox">{{t.compat}}</label><button class="primary" :disabled="busy||!device||!compatible">{{t.activate}} <span>→</span></button></form>
<template v-else><p class="commerce-note">{{t.current}}</p><code class="commerce-device">{{license.device}}</code><label class="commerce-check"><input v-model="compatible" type="checkbox">{{t.compat}}</label><button v-if="license.transfersRemaining" class="outlined" :disabled="busy" @click="transferOpen=true">{{t.transfer}} ↗</button><p v-else class="commerce-note">{{t.final}}</p></template></section></div>
<dialog v-if="transferOpen" ref="transferDialog" @cancel.prevent="transferOpen=false" class="commerce-modal" aria-labelledby="transfer-title"><form @submit.prevent="doTransfer"><h2 id="transfer-title">{{t.transferTitle}}</h2><p>{{t.transferHint}}</p><small>{{t.current}}</small><code>{{license?.device}}</code><label>{{t.newDevice}}<input v-model="newDevice" name="newDeviceCode" class="mono" placeholder="GR4-XXXXXX-XXXXXX-XXXXXX-XXXXXX" autocomplete="off" required></label><label class="commerce-check danger"><input v-model="transferConfirmed" type="checkbox">{{t.transferCheck}}</label><div class="commerce-buttons"><button type="button" class="outlined" @click="transferOpen=false;transferConfirmed=false">{{t.cancel}}</button><button class="primary" :disabled="busy||!newDevice||!transferConfirmed">{{t.transferConfirm}}</button></div></form></dialog>
</template>
<template v-else-if="route==='/recover'"><section class="commerce-heading"><span class="eyebrow">YOUR COLOURS / FIND THEM AGAIN</span><h1>{{t.recover}}</h1></section><section class="commerce-panel narrow"><template v-if="recoveryToken"><p>{{t.confirmRecover}}</p><button class="primary" :disabled="busy" @click="confirmRecover">{{t.recoverConfirm}} →</button></template><form v-else @submit.prevent="sendRecover"><label>{{t.email}}<input v-model="email" name="purchaseEmail" type="email" autocomplete="email" required></label><button class="primary" :disabled="busy||!email">{{busy?t.busy:t.sendRecover}} →</button></form><article v-for="l in recovered" :key="l.id" class="commerce-recovered"><p>{{l.products.map(title).join(' / ')}}</p><code>{{l.code}}</code><button class="outlined" @click="copyCode(l.code)">{{t.copy}}</button><a href="/redeem">{{t.redeem}} →</a></article></section></template>
<template v-else-if="route==='/success'"><section class="commerce-heading"><span class="eyebrow">THANK YOU / KEEP THE COLOUR</span><h1>{{order?.status==='paid'?t.paidMessage:order&&['failed','cancelled','refunded'].includes(order.status)?t.failed:t.waiting}}</h1></section><section class="commerce-panel narrow"><p v-if="order">{{t.order}} {{order.id}}</p><template v-if="code"><code class="commerce-redemption">{{code}}</code><button class="outlined" @click="copyCode(code)">{{t.copy}}</button><a class="primary" href="/redeem">{{t.redeem}} →</a></template><a v-else href="/recover">{{t.recover}} ↗</a></section></template>
</main><footer class="commerce-footer"><p>{{t.footer}}</p><nav><a v-for="key in ['terms','privacy','refund','agreement','legal']" :key="key" :href="'/legal/'+key">{{t[key]}}</a><a href="mailto:hello@xergnik.com">{{t.support}}</a></nav><small>© 2026 XER_GNIK · Tokyo · Japan</small></footer>
</div>
</template>
