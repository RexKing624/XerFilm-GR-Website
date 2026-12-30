import {digest, validVersion} from './release-promotion-shared.mjs';

export const baseReleaseNotes = {
 zh:['新增 GN Auto Flash，可设置闪光指数 GN。','支持选择手动控制光圈、快门或 ISO，保存时同步 ISO 自动／手动状态。'],
 en:['Add GN Auto Flash with adjustable flash guide number.','Choose manual aperture, shutter or ISO controls; saving synchronizes automatic/manual ISO.'],
 ja:['GN Auto Flash を追加。フラッシュのガイドナンバーを設定できます。','絞り・シャッター・ISO の手動操作項目を選択でき、保存時に ISO の自動／手動設定を切り替えます。'],
};

// This owner-confirmation route targets only the GR IV 1.21 pair. It must never
// overwrite the separate 1.11 manifests or promote another model incidentally.
export function baseCandidate(model, pair, validation) {
 if(model!=='gr4'||!pair)return null;
 const proof=validation?.['gr4:1.21'];
 if(!proof||proof.baseVersion!=='1.21'||!validVersion(proof.version)||!proof.startupAndMemoryPassed||!proof.independentBinDecodePassed||!Number.isSafeInteger(proof.offlineChecks)||proof.offlineChecks<1||!Array.isArray(proof.firmware)||proof.firmware.length!==2)throw Error('invalid-candidate');
 const firmware=['standard','enhanced'].map((variant,i)=>{
  const r=pair[variant],p=proof.firmware[i];
  if(!r||r.baseVersion!=='1.21'||r.installationVersion!==(i?'1.22':'1.21')||r.filename!=='fwdc248b.bin'||r.downloadVariant!==variant||r.version!==proof.version||r.internalVersion!==proof.revision+(i?'-H':'')||r.statisticsVersion!==r.version+'-test'||r.testRelease!==true||r.testAccess!=='open'||r.hardwareTested!==false||r.encryption||r.downloadSize||r.transportSha256||!Number.isSafeInteger(r.size)||r.size<1000000||r.size>100000000||!/^[a-f0-9]{64}$/.test(r.sha256)||p.variant!==variant||p.sha256!==r.sha256||p.size!==r.size||!/^[a-f0-9]{64}$/.test(p.rtosSha256)||!Array.isArray(r.parts)||!r.parts.length||r.parts.length>8||r.parts.some(p=>!/^firmware-gr4-[a-z0-9.-]+-test-[a-z0-9.-]+\.part[1-8]$/.test(p.file)||!Number.isSafeInteger(p.size)||p.size<1||p.size>20000000||!/^[a-f0-9]{64}$/.test(p.sha256))||r.parts.reduce((n,p)=>n+p.size,0)!==r.size)throw Error('invalid-candidate');
  return r;
 });
 return {target:'latest-base',baseVersion:'1.21',revision:proof.revision,firmware,validation:proof};
}

export async function baseCandidateSnapshot(model,set,stable){
 if(model!=='gr4'||set?.target!=='latest-base'||!Array.isArray(stable)||stable.length!==2)throw Error('invalid-candidate');
 baseCandidate(model,{standard:set.firmware[0],enhanced:set.firmware[1]},{'gr4:1.21':set.validation});
 for(let i=0;i<2;i++)if(stable[i].baseVersion!=='1.21'||stable[i].filename!=='fwdc248b.bin'||stable[i].sha256===set.firmware[i].sha256)throw Error('already-released');
 return digest({model,set,stable});
}

export function applyBaseReleaseCopy(copy,version,notes){
 const availability={
  zh:`${version} GN Auto Flash 已正式提供于 1.11 与 1.21 的普通版和增强版；增强版仅在对应普通版无法安装时使用。`,
  en:`${version} GN Auto Flash is stable for standard and enhanced builds of both 1.11 and 1.21. Use enhanced only if the matching standard build cannot be installed.`,
  ja:`${version} GN Auto Flash は 1.11 と 1.21 の通常版・拡張版で正式提供しています。拡張版は対応する通常版を導入できない場合のみ使用してください。`,
 };
 for(const lang of ['zh','en','ja']){
  const c=copy[lang],r=c.modelReleases.gr4;
  c.enhancedTestNote=availability[lang];
  r.note=version+'：'+notes[lang].join(' ');
  r.changesTitle=version+(lang==='en'?' UPDATE':lang==='ja'?' 更新内容':' 更新');
  r.changes=notes[lang];
 }
}
