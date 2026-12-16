(function(){
 if(window.__vellorCatalogStarted||/^\/produto\//.test(location.pathname))return;
 try{const saved=sessionStorage.getItem('vellor-public-catalog-v3');if(saved&&saved.length<=3500000)return;}catch{}
 const pending=window.__vellorInitialRequests=Object.create(null);
 for(const url of ['/api/catalog?limit=240&format=compact&view=listing','/api/catalog/categories'])pending[url]=fetch(url,{cache:'no-store'}).catch(()=>null);
})();
