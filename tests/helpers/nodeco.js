// شركة أوفلاين في المتصفح لكن المحرك يعمل في Node (B) — للاختبارات التي تفحص الجداول مباشرة
module.exports=async function(target,B){
 await target.exposeFunction('__nodeApi',body=>B.raw(body));await target.exposeFunction('__nodeExport',()=>JSON.parse(JSON.stringify(B.ctx.exportAll_().backup)));
 await target.addInitScript(()=>{
  if(!localStorage.getItem('daftry_companies')){localStorage.setItem('daftry_companies',JSON.stringify([{id:'NODE',name:'شركة اختبار',mode:'offline'}]));localStorage.setItem('daftry_current','NODE');}
  let kl;Object.defineProperty(window,'DaftryLocal',{configurable:true,get(){return kl},set(v){const orig=v.engine.bind(v);v.engine=cid=>cid==='NODE'?{ready:Promise.resolve(),request:b=>window.__nodeApi(b),exportJSON:()=>window.__nodeExport()}:orig(cid);kl=v;}});
 });
};
