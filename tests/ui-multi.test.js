// الشركات المتعددة على الجهاز: إنشاء شركة تانية بنفس المستخدم، التنقل، عرض شركتين مع بعض، وكلمة المرور في كل الشركات
const {chromium}=require('playwright');
let ok=0,fail=0;const eq=(n,a,b)=>{const p=JSON.stringify(a)===JSON.stringify(b);p?ok++:fail++;console.log((p?'✓ ':'✗ ')+n+(p?'':'  got='+JSON.stringify(a)+' want='+JSON.stringify(b)));};
(async()=>{const srv=await require('./helpers/server')(5301);const b=await chromium.launch();
const p=await b.newPage({viewport:{width:1366,height:820}});const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errs.push(m.text().slice(0,300))});
const app=(fn,...a)=>p.evaluate(([f,a])=>{const x=document.body._x_dataStack[0];return new Function('x','a','return ('+f+')(x,...a)')(x,a)},[fn.toString(),a]);
await p.goto('http://127.0.0.1:5301/index.html');await p.waitForFunction(()=>document.body._x_dataStack&&document.body._x_dataStack[0],null,{timeout:20000});await p.waitForTimeout(300);
eq('setup',await app(x=>[x.boot,x.companies.length]),['setup',0]);
await app(async x=>{x.openWizard('offline');Object.assign(x.wizard,{name:'السلام',pass:'1234',pass2:'1234'});await x.createOffline();});
eq('first',await app(x=>[x.isLoggedIn,x.user,x.company.name,x.companies.length]),[true,{username:'admin',role:'admin',warehouse:''},'السلام',1]);
await app(async x=>{const m=(await x.callApi('saveMaterial',{Name:'نحاس',Unit:'كجم',Buy_Price:300,Sell_Price:350})).id;await x.callApi('saveInvoice',{Type:'شراء',Party:'سيد',Paid:1000,lines:[{Material_ID:m,Qty:500,Unit_Price:300}]});await x.callApi('saveInvoice',{Type:'بيع',Party:'مصنع',Paid:0,lines:[{Material_ID:m,Qty:200,Unit_Price:350}]});await x.fetchData();});
await app(async x=>{await x.newCompany();x.wizard.name='النور';x.wizard.copy.parties=true;await x.createOffline();});
eq('second created with master data',await app(x=>[x.isLoggedIn,x.company.name,x.companies.length,x.companies.map(c=>c.color),x.materials.map(m=>[m.Name,m.Stock||0]),x.data.Parties.map(p=>p.Name).sort(),x.invoices.length]),[true,'النور',2,[0,1],[['نحاس',0]],['سيد','مصنع'],0]);
eq('switch back',await app(async x=>{const id=x.companies[0].id;const r=await x.switchCompany(id);return [r,x.company.name,x.invoices.length,x.activeCos]}),[true,'السلام',2,[]]);
await app(async x=>{await x.switchCompany(x.companies[1].id);const m=x.materials[0].ID;await x.callApi('saveInvoice',{Type:'شراء',Party:'سيد',Paid:0,lines:[{Material_ID:m,Qty:100,Unit_Price:310}]});await x.fetchData();});
await app(async x=>{await x.toggleCo(x.companies[0]);});
eq('two active',await app(x=>[x.viewCos.length,x.viewCos.map(c=>[c.company.name,c.invoices.length,c.partyBalance('سيد'),c.partyBalance('مصنع'),c.stockValue('')])]),[2,[['النور',1,-31000,0,31000],['السلام',2,-149000,70000,90000]]]);
eq('ctx profit',await app(x=>x.viewCos.map(c=>c.profitStats('','','').grossProfit)),[0,10000]);
eq('write on ctx stays there',await app(x=>{const c=x.viewCos[1];c.txSearch='abc';return [x.txSearch,c.txSearch]}),['','abc']);
eq('switch in multi mode keeps both',await app(async x=>{await x.switchCompany(x.companies[0].id);return [x.company.name,x.activeCos.length,x.viewCos.map(c=>c.company.name)]}),['السلام',1,['السلام','النور']]);
// تغيير كلمة المرور في الشركتين
eq('password change propagates',await app(async x=>{x.pwForm={oldPassword:'1234',newPassword:'5678'};await x.changePassword();return x.toast.message}),'تم تغيير كلمة المرور هنا وفي 1 شركة تانية');
await app(x=>x.logout());
eq('logout ends all',await app(x=>[x.isLoggedIn,x.companies.map(c=>!!x.sessionOf(c.id))]),[false,[false,false]]);
await p.fill('input[placeholder="اسم المستخدم"] >> visible=true','admin');await p.fill('input[placeholder="كلمة المرور"] >> visible=true','5678');await p.click('button:text-is("دخول")');await p.waitForTimeout(900);
eq('login opens the other too',await app(x=>[x.isLoggedIn,x.companies.map(c=>!!x.sessionOf(c.id))]),[true,[true,true]]);
await p.reload();await p.waitForFunction(()=>document.body._x_dataStack&&document.body._x_dataStack[0]&&document.body._x_dataStack[0].isLoggedIn);await p.waitForTimeout(500);
eq('after reload',await app(x=>[x.company.name,x.activeCos.length]),['السلام',0]);
// شركة بمستخدم مختلف
await app(async x=>{x.openWizard('offline');Object.assign(x.wizard,{name:'شركة تالتة',adminUser:'ahmed',pass:'9999',pass2:'9999',own:false,from:''});await x.createOffline();});
eq('third w/ own user',await app(x=>[x.user.username,x.company.name]),['ahmed','شركة تالتة']);
eq('locked for ahmed? first still has admin session',await app(x=>x.companies.map(c=>x.sessionOf(c.id)&&x.sessionOf(c.id).user.username)),['admin','admin','ahmed']);
console.log('ERRS',errs);
console.log(ok+' passed, '+fail+' failed');await b.close();srv.close();process.exit(fail?1:0);})().catch(e=>{console.error(e);process.exit(1)});
