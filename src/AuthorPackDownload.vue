<script setup>
import {computed,onBeforeUnmount,ref,watch} from 'vue';
import {loadVerifiedCommunityPack,saveCommunityPack} from './community-download';
import {trackAuthorDownload} from './download-statistics';
const props=defineProps({pack:{type:Object,required:true},language:{type:String,default:'zh'},assetBase:{type:String,default:'/'}});
const labels={
 zh:{included:'自 2027 年 1 月 1 日起，新版固件将内置免费补充包内容，无需再单独下载或安装。',label:'补充包',hint:'色彩带走，README 也要看哦～',title:'先对一下版本，再把色彩带走。',warning:'适用于 GR III／GR IIIx／GR IV（含对应 HDF 机型）。请先安装官网发布、支持作者 XFC 补充包的 XerFilm GR V3.12 或更新版本固件。原厂固件不能使用此包；不兼容的固件误用可能导致异常或死机。',readme:'下载后请先阅读三语 README，将 XERFILM 文件夹放到存储卡根目录，再在相机内安装。',confirm:'已安装兼容固件，确认下载',cancel:'取消',close:'关闭',busy:'正在准备下载…',failed:'下载失败，请重试。',done:'已开始下载，记得先看 README 哦～'},
 en:{included:'From January 1, 2027, new firmware releases will include the free add-on. No separate download or installation will be needed.',label:'Add-on pack',hint:'Take the colors—and read the README!',title:'Check your version before taking these colors.',warning:'For GR III / GR IIIx / GR IV and corresponding HDF models. First install the website’s XerFilm GR V3.12 or later firmware with author XFC supplement support. Stock firmware cannot use this pack; incompatible firmware may cause errors or freezing.',readme:'Read the three-language README first. Copy XERFILM to the memory card root, then install from the camera menu.',confirm:'Compatible firmware installed — download',cancel:'Cancel',close:'Close',busy:'Preparing download…',failed:'Download failed. Please try again.',done:'Download started. The README is part of the package too!'},
 ja:{included:'2027年1月1日以降の新しいファームウェアには、無料追加パックの内容が組み込まれます。別途ダウンロード・導入する必要はありません。',label:'追加パック',hint:'色も説明書も、お忘れなく～',title:'色を持ち帰る前に、バージョンを確認。',warning:'GR III／GR IIIx／GR IV、および対応する HDF モデル用です。事前に、本サイトの作者用 XFC 追加パック対応 XerFilm GR V3.12 以降を導入してください。純正ファームウェアでは使用できません。非対応ファームウェアでは不具合やフリーズが起こる可能性があります。',readme:'最初に3言語の README をお読みください。XERFILM フォルダーをカード直下にコピーし、カメラのメニューからインストールします。',confirm:'対応ファームウェア導入済み・ダウンロード',cancel:'キャンセル',close:'閉じる',busy:'ダウンロードを準備中…',failed:'ダウンロードに失敗しました。再度お試しください。',done:'ダウンロード開始。まずは README をどうぞ～'},
};
const t=computed(()=>labels[props.language]||labels.zh),dialog=ref(null),busy=ref(false),status=ref('');
let attempt=0,lastFocus,previousOverflow='';
function open(){lastFocus=document.activeElement;status.value='';previousOverflow=document.body.style.overflow;document.body.style.overflow='hidden';dialog.value.showModal();}
function close(){attempt++;busy.value=false;dialog.value?.close();document.body.style.overflow=previousOverflow;lastFocus?.focus?.();}
async function download(){
 if(busy.value||!dialog.value?.open)return;
 const current=++attempt;busy.value=true;status.value='';
 try{
  const blob=await loadVerifiedCommunityPack(props.pack,props.assetBase);
  if(current!==attempt||!dialog.value?.open)return;
  saveCommunityPack(blob,props.pack.filename);
  trackAuthorDownload(props.pack);
  status.value='done';
 }catch{if(current===attempt)status.value='failed';}
 finally{if(current===attempt)busy.value=false;}
}
watch(()=>props.language,()=>{if(dialog.value?.open)close();});
onBeforeUnmount(()=>{if(dialog.value?.open)close();});
</script>

<template>
 <div class="author-addon">
  <button class="author-addon-link" type="button" data-testid="author-pack-open" @click="open">
   <img :src="`${assetBase}${pack.icon}`" :alt="pack.name" width="48" height="48">
   <span><strong>{{ pack.name }} <span aria-hidden="true">↓</span></strong><small>{{ t.label }}</small></span>
  </button>
  <small class="author-addon-hint">{{ t.hint }}</small>
  <p class="author-addon-notice">{{ t.included }}</p>
  <dialog ref="dialog" class="author-warning" aria-labelledby="author-warning-title" @cancel.prevent="close" @click="event=>event.target===dialog&&close()">
   <div class="author-warning-head"><span class="eyebrow">XERFILM / ADD-ON</span><button class="close-button" type="button" :aria-label="t.close" @click="close">✕</button></div>
   <h2 id="author-warning-title">{{ t.title }}</h2>
   <p class="author-pack-contents"><strong>{{ pack.name }}</strong><span>{{ pack.looks.join(' · ') }}</span></p>
   <p class="author-warning-copy"><span aria-hidden="true">!</span>{{ t.warning }}</p>
   <p class="author-readme-note">{{ t.readme }}</p>
   <div class="author-warning-actions"><button class="outlined" type="button" @click="close">{{ t.cancel }}</button><button class="primary" type="button" data-testid="author-pack-confirm" :disabled="busy" @click="download"><span>{{ busy?t.busy:t.confirm }}</span><span aria-hidden="true">↓</span></button></div>
   <p class="author-download-status" :class="{failed:status==='failed'}" role="status">{{ status?t[status]:'' }}</p>
  </dialog>
 </div>
</template>

<style scoped>
.author-pack-contents{font-size:13px;line-height:1.8;margin-bottom:20px}.author-pack-contents strong,.author-pack-contents span{display:block}.author-pack-contents span{font-size:12px;color:var(--muted);margin-top:6px}
.author-addon{display:flex;align-items:center;justify-content:center;flex:1;gap:12px 18px;flex-wrap:wrap;min-width:0}.author-addon-link{display:flex;align-items:center;gap:12px;padding:0;text-align:left}.author-addon-link img{flex:none;image-rendering:pixelated}.author-addon-link strong{display:block;font-size:12px;font-weight:500;white-space:nowrap}.author-addon-link strong>span{margin-left:8px;color:var(--accent)}.author-addon-link small{display:block;font-size:10px;color:var(--muted);margin-top:3px}.author-addon-link:hover strong{color:var(--accent)}.author-addon-notice{flex:0 0 100%;font-size:10px;color:var(--muted);line-height:1.8;text-align:center;margin:0}.author-addon-hint{font-size:10px;color:var(--muted);line-height:1.8}.author-warning{position:fixed;inset:0;margin:auto;width:min(500px,calc(100vw - 36px));max-height:calc(100dvh - 36px);padding:27px;border:1px solid var(--line);background:var(--panel);color:var(--ink);overflow:auto}.author-warning::backdrop{background:#0009;backdrop-filter:blur(4px)}.author-warning-head{display:flex;justify-content:space-between;align-items:center;gap:16px}.author-warning h2{font-size:25px;font-weight:450;line-height:1.4;margin:17px 0 24px;letter-spacing:-.03em}.author-warning-copy{font-size:13px;line-height:1.95;padding-left:22px;position:relative}.author-warning-copy>span{position:absolute;left:0;top:3px;color:var(--warm);font-size:11px;border:1px solid;width:15px;height:15px;display:grid;place-items:center;border-radius:50%;line-height:1}.author-unsupported{font-size:13px;font-weight:600;color:var(--warm);margin-top:14px}.author-readme-note{font-size:11px;color:var(--muted);line-height:1.9;margin-top:17px}.author-warning-actions{display:flex;align-items:stretch;gap:12px;margin-top:27px}.author-warning-actions>.primary{flex:1}.author-download-status{font-size:11px;min-height:20px;color:var(--accent);margin-top:13px}.author-download-status.failed{color:var(--warm)}
@media(max-width:650px){.author-addon-notice{text-align:left}.author-addon{justify-content:flex-start;flex:1 1 100%;order:3;border-top:1px solid var(--line);padding-top:18px}.author-warning{padding:22px}.author-warning h2{font-size:22px}.author-warning-actions{flex-wrap:wrap}.author-warning-actions>.primary{flex-basis:100%}}
</style>
