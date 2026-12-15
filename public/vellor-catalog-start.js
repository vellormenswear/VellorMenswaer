(function(){
 if(window.__vellorCatalogStarted)return;
 const pending=window.__vellorInitialRequests=Object.create(null);
 for(const url of ['/api/catalog?limit=60&format=compact','/api/catalog/categories'])pending[url]=fetch(url,{cache:'no-store'}).catch(()=>null);
})();
