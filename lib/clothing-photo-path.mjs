// Presentation-only cache keys. Never replace the original provider references.
export const CLOTHING_PHOTO_HOST='https://cdn.youdraw.com.br/';
export const CLOTHING_PHOTO_SIZES=[800,1200];
export function clothingPhotoSource(url){
 if(typeof url!=='string'||!url.startsWith(CLOTHING_PHOTO_HOST))return null;
 const path=url.slice(CLOTHING_PHOTO_HOST.length);
 return /^(?:mockups\/[a-f0-9-]{36}\/[a-f0-9-]{36}|catalog-uploads\/mockups\/[A-Za-z0-9_-]{1,128})\.png$/.test(path)?path:null;
}
export function clothingPhotoKey(source,size){
 if(!clothingPhotoSource(CLOTHING_PHOTO_HOST+source))return null;
 if(size==='original')return 'v1/original/'+source;
 return CLOTHING_PHOTO_SIZES.includes(size)?'v1/'+size+'/'+source.replace(/\.png$/,'.webp'):null;
}
export function parseClothingPhotoRoute(parts){
 if(!Array.isArray(parts)||parts[0]!=='v1'||!['800','1200'].includes(parts[1]))return null;
 const source=parts.slice(2).join('/').replace(/\.webp$/,'.png');
 const key=clothingPhotoKey(source,Number(parts[1]));
 if(!key||parts.join('/')!==key)return null;
 return {key,original:CLOTHING_PHOTO_HOST+source};
}
