const configured=(import.meta.env.VITE_COMMERCE_API_URL||'').replace(/\/$/,'');
export const apiBase=configured;
export async function api(path,body,options={}) {
 const headers={'Accept-Language':document.documentElement.lang||'en',...options.headers};
 const init={credentials:'include',...options,headers};
 if(body instanceof FormData)init.body=body;else if(body!==undefined){init.body=JSON.stringify(body);headers['Content-Type']='application/json';}
 if(!init.method)init.method=body===undefined?'GET':'POST';
 if(path.startsWith('/api/admin/')&&init.method!=='GET')headers['X-XerFilm-Admin']='1';
 const response=await fetch(configured+path,init);
 if(!response.ok){let message='Service unavailable';try{const data=await response.json();message=data.error?.messages?.[document.documentElement.lang]||data.error?.message||message;}catch{}const error=new Error(message);error.status=response.status;throw error;}
 if(options.binary)return response;
 return response.json();
}
export async function saveDownload(response,fallback='XerFilm.zip') {const blob=await response.blob();const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=/filename="([^"]+)"/.exec(response.headers.get('Content-Disposition')||'')?.[1]||fallback;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
export function mediaURL(path){return path?.startsWith('/api/')?apiBase+path:path;}
export function recommendedCurrency(language){if(/^zh(?:-|$)/i.test(language))return 'cny';if(/^ja(?:-|$)/i.test(language))return 'jpy';if(/-(DE|FR|IT|ES|NL|IE|AT|BE|FI|PT|GR)$/i.test(language))return 'eur';return 'usd';}
