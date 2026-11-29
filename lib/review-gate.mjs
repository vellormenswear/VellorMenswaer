// Per-listing UI coordination. Server transactions and revision checks remain authoritative.
export function createReviewGate(){
 const active=new Set(),completed=new Map();
 return {
  get activeCount(){return active.size;},
  blocked(id,revision){return active.has(id)||(completed.has(id)&&completed.get(id)===revision);},
  begin(id,revision){if(active.has(id)||(completed.has(id)&&completed.get(id)===revision))return false;active.add(id);return true;},
  markSuccess(id,revision){if(active.has(id))completed.set(id,revision);},
  finish(id){return active.delete(id)&&active.size===0;},
  reconcile(queue){const pending=new Map(queue.filter(s=>s.status==='pending').map(s=>[s.id,s.revision]));for(const [id,revision] of completed)if(pending.get(id)!==revision)completed.delete(id);}
 };
}
