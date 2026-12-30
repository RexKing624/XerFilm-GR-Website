import {digest, validVersion} from './release-promotion-shared.mjs';

export const baseReleaseNotes = {
 zh:['新增 GN Auto Flash，可设置闪光指数 GN。','支持选择手动控制光圈、快门或 ISO，保存时同步 ISO 自动／手动状态。'],
 en:['Add GN Auto Flash with adjustable flash guide number.','Choose manual aperture, shutter or ISO controls; saving synchronizes automatic/manual ISO.'],
 ja:['GN Auto Flash を追加。フラッシュのガイドナンバーを設定できます。','絞り・シャッター・ISO の手動操作項目を選択でき、保存時に ISO の自動／手動設定を切り替えます。'],
};

export const gr3xBaseReleaseNotes={
 zh:['新增 GN Auto Flash，支持可控项与保存时的 ISO 自动／手动切换。','GN 图标与数值随 DISP 顶部信息一同隐藏，保留原有 GF-2 模式。','修复回放详细信息页中 Std 与胶片图标重叠，普通照片恢复原生显示。','修复退出 XerFilm GR 后，程序线、闪光灯等原生菜单中文字与图标重叠的问题。'],
 en:['Add GN Auto Flash with selectable manual controls and automatic/manual ISO switching on save.','Hide the GN indicator with DISP top information and retain the original GF-2 mode.','Fix overlapping Standard and film icons in playback INFO; native photographs retain their original display.','Restore cached native menu row layouts after leaving XerFilm GR, fixing overlapping text and icons.'],
 ja:['GN Auto Flash を追加。手動操作項目の選択と保存時の ISO 自動／手動切り替えに対応。','GN 表示は DISP の上部情報と一緒に非表示となり、従来の GF-2 モードも保持。','再生 INFO の Std とフィルムアイコンの重なりを修正。通常の写真は純正表示に戻ります。','XerFilm GR 終了後に純正メニューの行配置を復元し、文字とアイコンの重なりを修正。'],
};
export const baseReleasePolicies={
 gr4:{baseVersion:'1.21',filename:'fwdc248b.bin',installations:['1.21','1.22'],stableBases:['1.21'],access:'open',selection:{selectionMinimumVersion:'1.20'}},
 gr3:{baseVersion:'2.21',filename:'fwdc239b.bin',installations:['2.21','2.22'],stableBases:['2.20','2.21'],access:'password',selection:{selectionAboveVersion:'2.10'}},
 gr3x:{baseVersion:'1.71',filename:'fwdc243b.bin',installations:['1.71','1.72'],stableBases:['1.70','1.71'],access:'password',selection:{selectionAboveVersion:'1.60'}},
};
export const notesForBase=model=>['gr3','gr3x'].includes(model)?gr3xBaseReleaseNotes:baseReleaseNotes;
const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const b64=(v,size)=>{try{return typeof v==='string'&&/^[A-Za-z0-9+/]+={0,2}$/.test(v)&&atob(v).length===size;}catch{return false;}};

// Explicit model/base policies keep higher-base promotion separate from the
// older-base manifests. A request can replace exactly one checked pair.
export function baseCandidate(model, pair, validation) {
 const policy=baseReleasePolicies[model];if(!policy||!pair)return null;
 const proof=validation?.[model+':'+policy.baseVersion];
 if(!proof||proof.baseVersion!==policy.baseVersion||!validVersion(proof.version)||!proof.startupAndMemoryPassed||!proof.independentBinDecodePassed||!Number.isSafeInteger(proof.offlineChecks)||proof.offlineChecks<1||!Array.isArray(proof.firmware)||proof.firmware.length!==2)throw Error('invalid-candidate');
 const firmware=['standard','enhanced'].map((variant,i)=>{
  const r=pair[variant],p=proof.firmware[i];
  if(!r||r.baseVersion!==policy.baseVersion||r.installationVersion!==policy.installations[i]||r.filename!==policy.filename||r.downloadVariant!==variant||r.version!==proof.version||r.internalVersion!==proof.revision+(i?'-H':'')||r.statisticsVersion!==r.version+'-test'||r.testRelease!==true||r.testAccess!==policy.access||r.hardwareTested!==false||!Number.isSafeInteger(r.size)||r.size<1000000||r.size>100000000||!sha(r.sha256)||p.variant!==variant||p.sha256!==r.sha256||p.size!==r.size||!sha(p.rtosSha256)||!Array.isArray(r.parts)||!r.parts.length||r.parts.length>8||r.parts.some(p=>!new RegExp('^firmware-'+model+'-[a-z0-9.-]+-test-[a-z0-9.-]+\\.part[1-8]$').test(p.file)||!Number.isSafeInteger(p.size)||p.size<1||p.size>20000000||!sha(p.sha256)))throw Error('invalid-candidate');
  if(policy.access==='open'){
   if(r.encryption||r.downloadSize||r.transportSha256)throw Error('invalid-candidate');
  }else{
   const e=r.encryption;
   if(!e||e.algorithm!=='AES-GCM'||e.kdf!=='PBKDF2'||!Number.isSafeInteger(e.iterations)||e.iterations<210000||e.iterations>1000000||!b64(e.salt,16)||!b64(e.iv,12)||!b64(e.check?.iv,12)||typeof e.check?.ciphertext!=='string'||e.check.ciphertext.length>512||!sha(r.transportSha256)||r.downloadSize!==r.size+16||p.transportSha256!==r.transportSha256||p.downloadSize!==r.downloadSize)throw Error('invalid-candidate');
  }
  if(r.parts.reduce((n,p)=>n+p.size,0)!==(r.downloadSize??r.size))throw Error('invalid-candidate');
  return r;
 });
 return {model,target:'latest-base',baseVersion:policy.baseVersion,revision:proof.revision,firmware,validation:proof};
}

export async function baseCandidateSnapshot(model,set,stable){
 const policy=baseReleasePolicies[model];
 if(!policy||set?.model!==model||set?.target!=='latest-base'||set.baseVersion!==policy.baseVersion||!Array.isArray(stable)||stable.length!==2)throw Error('invalid-candidate');
 baseCandidate(model,{standard:set.firmware[0],enhanced:set.firmware[1]},{[model+':'+policy.baseVersion]:set.validation});
 for(let i=0;i<2;i++)if(!policy.stableBases.includes(stable[i].baseVersion)||stable[i].baseVersion!==stable[0].baseVersion||stable[i].filename!==policy.filename||stable[i].sha256===set.firmware[i].sha256)throw Error('already-released');
 return digest({model,set,stable});
}

export function applyBaseReleaseCopy(copy,version,notes,model='gr4'){
 const availability={
  zh:`${version} GN Auto Flash 已正式提供于 1.11 与 1.21 的普通版和增强版；增强版仅在对应普通版无法安装时使用。`,
  en:`${version} GN Auto Flash is stable for standard and enhanced builds of both 1.11 and 1.21. Use enhanced only if the matching standard build cannot be installed.`,
  ja:`${version} GN Auto Flash は 1.11 と 1.21 の通常版・拡張版で正式提供しています。拡張版は対応する通常版を導入できない場合のみ使用してください。`,
 };
 for(const lang of ['zh','en','ja']){
  const c=copy[lang],r=c.modelReleases[model];
  if(model==='gr4')c.enhancedTestNote=availability[lang];
  r.note=version+'：'+notes[lang].join(' ');
  r.changesTitle=version+(lang==='en'?' UPDATE':lang==='ja'?' 更新内容':' 更新');
  r.changes=notes[lang];
 }
 if(model==='gr3x'){
  copy.zh.modelReleases.gr3x.compatible='RICOH GR IIIx / HDF · 原厂 1.60 及以下 / 高于 1.60（当前适配基底 1.71）';
  copy.en.modelReleases.gr3x.compatible='RICOH GR IIIx / HDF · official 1.60 or earlier / later than 1.60 (current adapted base: 1.71)';
  copy.ja.modelReleases.gr3x.compatible='RICOH GR IIIx / HDF・純正 1.60 以下 / 1.60 より新しい版（現在の対応ベース：1.71）';
  copy.zh.officialUpdateNotice=copy.zh.officialUpdateNotice.replace(/GR IIIx 支持[\s\S]*?(?=。)/,'GR IIIx 支持 1.60 及以下，或高于 1.60（当前适配基底 1.71）');
  copy.en.officialUpdateNotice=copy.en.officialUpdateNotice.replace(/GR IIIx supports[\s\S]*?(?=\. After completing)/,'GR IIIx supports 1.60 or earlier, or later than 1.60 (current adapted base: 1.71)');
  copy.ja.officialUpdateNotice=copy.ja.officialUpdateNotice.replace(/GR IIIx は[\s\S]*?(?=に対応しています。)/,'GR IIIx は 1.60 以下、または 1.60 より新しい版（現在の対応ベース：1.71）');
 }
 if(model==='gr3'){
  copy.zh.modelReleases.gr3.compatible='RICOH GR III / HDF · 原厂 2.10 及以下 / 高于 2.10（当前适配基底 2.21）';
  copy.en.modelReleases.gr3.compatible='RICOH GR III / HDF · official 2.10 or earlier / later than 2.10 (current adapted base: 2.21)';
  copy.ja.modelReleases.gr3.compatible='RICOH GR III / HDF・純正 2.10 以下 / 2.10 より新しい版（現在の対応ベース：2.21）';
  copy.zh.officialUpdateNotice=copy.zh.officialUpdateNotice.replace(/GR III 支持[\s\S]*?(?=，GR IIIx 支持)/,'GR III 支持 2.10 及以下，或高于 2.10（当前适配基底 2.21）');
  copy.en.officialUpdateNotice=copy.en.officialUpdateNotice.replace(/GR III supports[\s\S]*?(?=; GR IIIx supports)/,'GR III supports 2.10 or earlier, or later than 2.10 (current adapted base: 2.21)');
  copy.ja.officialUpdateNotice=copy.ja.officialUpdateNotice.replace(/GR III は[\s\S]*?(?=、GR IIIx は)/,'GR III は 2.10 以下、または 2.10 より新しい版（現在の対応ベース：2.21）');
 }
}
