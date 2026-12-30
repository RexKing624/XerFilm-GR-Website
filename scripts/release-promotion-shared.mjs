// Shared by the authenticated service and the offline publisher.
export const releaseModels = {
 gr4:{label:'GR IV / HDF',files:['release.json','enhanced-release.json'],filename:'fwdc248b.bin'},
 gr3:{label:'GR III / HDF',files:['gr3-release.json','gr3-enhanced-release.json'],filename:'fwdc239b.bin'},
 gr3x:{label:'GR IIIx / HDF',files:['gr3x-release.json','gr3x-enhanced-release.json'],filename:'fwdc243b.bin'},
};
export const defaultReleaseNotes={
  "zh": [
    "新增 GN Auto Flash，支持可控项与保存时的 ISO 自动／手动切换。",
    "GN 图标与数值随 DISP 顶部信息一同隐藏，保留原有 GF-2 模式。",
    "修复回放详细信息页中 Std 与胶片图标重叠，普通照片恢复原生显示。",
    "修复退出 XerFilm GR 后，程序线、闪光灯等原生菜单中文字与图标重叠的问题。"
  ],
  "en": [
    "Add GN Auto Flash with selectable manual controls and automatic/manual ISO switching on save.",
    "Hide the GN indicator with DISP top information and retain the original GF-2 mode.",
    "Fix overlapping Standard and film icons in playback INFO; native photographs retain their original display.",
    "Restore cached native menu row layouts after leaving XerFilm GR, fixing overlapping text and icons."
  ],
  "ja": [
    "GN Auto Flash を追加。手動操作項目の選択と保存時の ISO 自動／手動切り替えに対応。",
    "GN 表示は DISP の上部情報と一緒に非表示となり、従来の GF-2 モードも保持。",
    "再生 INFO の Std とフィルムアイコンの重なりを修正。通常の写真は純正表示に戻ります。",
    "XerFilm GR 終了後に純正メニューの行配置を復元し、文字とアイコンの重なりを修正。"
  ]
};
export const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export function validNotes(notes){return notes&&Object.keys(notes).sort().join(',')==='en,ja,zh'&&Object.values(notes).every(lines=>Array.isArray(lines)&&lines.length>=1&&lines.length<=8&&lines.every(s=>typeof s==='string'&&s.trim()===s&&s.length>=1&&s.length<=160&&!/[\x00-\x1f<>]/.test(s)));}
export function validVersion(v){return typeof v==='string'&&/^V[1-9]\d?\.\d{1,2}(?:\.\d{1,2})?$/.test(v);}
export function compareVersions(a,b){const x=a.replace(/^V/,'').split('.').map(Number),y=b.replace(/^V/,'').split('.').map(Number);for(let i=0;i<3;i++){const d=(x[i]||0)-(y[i]||0);if(d)return d;}return 0;}
export async function digest(v){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(v))))].map(n=>n.toString(16).padStart(2,'0')).join('');}
export function validateCandidate(model,set,stable){
 const p=releaseModels[model];if(!p||!set||!Array.isArray(set.firmware)||set.firmware.length!==2||!Array.isArray(stable)||stable.length!==2)throw Error('invalid-candidate');
 for(let i=0;i<2;i++){const r=set.firmware[i];if(r.filename!==p.filename||r.internalVersion!==set.revision+(i?'-H':'')||r.testRelease!==true||r.hardwareTested!==false||r.downloadVariant!==(i?'enhanced':'standard')||!/^[a-f0-9]{64}$/.test(r.sha256)||!Number.isSafeInteger(r.size)||r.size<1000000||r.size>100000000||r.encryption?.algorithm!=='AES-GCM'||r.encryption?.kdf!=='PBKDF2'||r.encryption?.iterations<210000||r.encryption.iterations>1000000||!r.parts?.length||r.parts.some(p=>!/^test-[a-zA-Z0-9._-]+$/.test(p.file)||!Number.isSafeInteger(p.size)||p.size<1||p.size>20000000||!/^[a-f0-9]{64}$/.test(p.sha256)))throw Error('invalid-candidate');
 if(stable[i].filename!==p.filename||stable[i].sha256===r.sha256)throw Error('already-released');}
}
export async function candidateSnapshot(model,set,stable){validateCandidate(model,set,stable);return digest({model,set,stable});}
