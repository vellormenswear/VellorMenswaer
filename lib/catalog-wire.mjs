// Lossless column dictionary; only the storefront opts in. No change to the default API or prices.
export const CATALOG_FORMAT='vellor-catalog-columns-v1';
export function packCatalog(products,next_cursor=null){
 const fields=products.length?Object.keys(products[0]):[];
 const columns=fields.map(field=>{
  const values=[],indexes=[],dictionary=new Map();
  for(const row of products){
   const value=row[field]??null,key=JSON.stringify(value);
   if(!dictionary.has(key)){dictionary.set(key,values.length);values.push(value);}
   indexes.push(dictionary.get(key));
  }
  return {values,indexes};
 });
 return {format:CATALOG_FORMAT,fields,columns,count:products.length,next_cursor,has_more:!!next_cursor};
}
