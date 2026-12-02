export const dynamic='force-static';
const origin='https://www.vellorwear.com.br';
export default function sitemap(){return ['/','/produtos','/contato','/entregas','/trocas-e-devolucoes','/privacidade','/termos-de-compra'].map(path=>({url:origin+path}));}
