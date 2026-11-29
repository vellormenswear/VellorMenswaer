// Suggest only an existing category; unknown or ambiguous names remain unclassified.
const normalize=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const aliases={
 'camisetas':/\b(camisetas?|t shirts?|tees?)\b/,
 'camisas':/\b(camisas?)\b/,
 'polos':/\b(polos?)\b/,
 'calcas':/\b(calcas?)\b/,
 'bermudas-e-shorts':/\b(bermudas?|shorts?)\b/,
 'ternos-e-alfaiataria':/\b(ternos?|blazers?|alfaiataria)\b/,
 'casacos-e-jaquetas':/\b(casacos?|jaquetas?|moletons?|hoodies?)\b/,
 'vestuario-esportivo':/\b(dry fit|vestuario esportivo)\b/,
 'roupas-intimas':/\b(cuecas?|calcinhas?|sutias?|roupas intimas)\b/,
 'relogios-classicos':/\b(relogios? (classicos?|analogicos?))\b/,
 'relogios-esportivos':/\b(relogios? esportivos?)\b/,
 'relogios-digitais':/\b(relogios? digitais?)\b/,
 'smartwatches':/\b(smart ?watch(?:es)?)\b/,
 'pulseiras-para-relogios':/\b(pulseiras? (para|de) (relogios?|smart ?watch(?:es)?))\b/,
 'estojos-e-organizadores':/\b((estojos?|organizadores?) (porta |para |de )?relogios?)\b/,
 'tenis-casuais':/\b(tenis casua(?:l|is))\b/,
 'tenis-esportivos':/\b(tenis esportivos?|tenis de corrida)\b/,
 'sapatos-sociais':/\b(sapatos? socia(?:l|is))\b/,
 'mocassins':/\b(mocassi(?:m|ns)|loafers?)\b/,
 'botas':/\b(botas?|coturnos?)\b/,
 'chinelos-e-sandalias':/\b(chinelos?|sandalias?)\b/,
 'oculos-de-sol':/\b(oculos de sol)\b/,
 'pulseiras':/\b(pulseiras?)\b/,
 'correntes-e-colares':/\b(correntes?|colares?)\b/,
 'aneis':/\b(aneis|anel)\b/,
 'carteiras':/\b(carteiras?)\b/,
 'cintos':/\b(cintos?)\b/,
 'bones-e-chapeus':/\b(bones?|chapeus?)\b/,
 'gravatas':/\b(gravatas?)\b/,
 'bolsas-e-mochilas':/\b(bolsas?|mochilas?)\b/,
 'vestuario':/\b(vestuario|roupas?)\b/,
 'relogios':/\b(relogios?)\b/,
 'calcados':/\b(calcados?|tenis|sapatos?)\b/,
 'acessorios':/\b(acessorios?)\b/
};
export function suggestCategory(name,categories=[]){
 const title=normalize(name);
 if(!title)return '';
 const active=categories.filter(c=>c.active!==false&&(!c.parent_id||categories.some(p=>p.id===c.parent_id&&p.active!==false)));
 const matched=active.filter(c=>aliases[c.slug]?.test(title));
 const leaves=matched.filter(c=>c.parent_id);
 // More specific established categories take precedence over their generic counterparts.
 const specific=leaves.filter(c=>!((c.slug==='camisetas'&&leaves.some(x=>x.slug==='vestuario-esportivo'))||(c.slug==='camisas'&&leaves.some(x=>x.slug==='polos'))||(c.slug==='pulseiras'&&leaves.some(x=>x.slug==='pulseiras-para-relogios'))||(c.slug==='sapatos-sociais'&&leaves.some(x=>x.slug==='mocassins'))));
 if(specific.length===1)return specific[0].id;
 if(specific.length>1)return '';
 const roots=matched.filter(c=>!c.parent_id);
 return roots.length===1?roots[0].id:'';
}
