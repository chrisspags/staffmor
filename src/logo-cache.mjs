export const LOGO_CACHE_MS = 5 * 60 * 1000;
export function logoCacheAuthority(store,{memberId,deviceId,devices,now=Date.now()}={}){
 if(typeof deviceId!=='string'||!deviceId||!Number.isFinite(now)||!Array.isArray(devices)
  ||!devices.some(d=>d.deviceId===deviceId&&d.memberId===memberId))return null;
 try{store.requireActiveMember(memberId);}catch{return null;}
 const look=store.appearance(),asset=look.logo&&store.officeAsset(look.logo.id);
 if(!asset||asset.state!=='saved'||!Number.isSafeInteger(look.revision)||!Number.isSafeInteger(asset.size)
  ||asset.size<=0||asset.size>2*1024*1024||! /^[a-f0-9]{64}$/.test(asset.sha256))return null;
 const licensedUntil=Date.parse(store.entitlement?.license?.validUntil);
 const expires=Number.isFinite(licensedUntil)?Math.min(now+LOGO_CACHE_MS,licensedUntil):now+LOGO_CACHE_MS;
 if(expires<=now)return null;
 return {version:1,orgId:store.id,memberId,deviceId,appearanceRevision:look.revision,logoId:asset.id,
  sha256:asset.sha256,mime:asset.mime,size:asset.size,issuedAt:new Date(now).toISOString(),expiresAt:new Date(expires).toISOString()};
}
