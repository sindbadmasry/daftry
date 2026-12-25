// الشركات المتعددة أونلاين من الشاشة نفسها: نقل شركتين من الجهاز لـ Firebase (والتحويلات بينهم بتفضل مربوطة)، تحويل جديد،
// موظف على جهاز تاني بيشوف الشركتين مع بعض لحظياً، شاشة صاحب النظام (إيقاف وتشغيل)، وحذف شركة
const {chromium}=require('playwright');const P='demo-k',PORT=5402;
const CFG={apiKey:'demo-key',projectId:P,authDomain:P+'.firebaseapp.com',emulator:{firestore:'127.0.0.1:8085',auth:'http://127.0.0.1:9099'}};
let ok=0,fail=0;const eq=(n,a,b)=>{const p=JSON.stringify(a)===JSON.stringify(b);p?ok++:fail++;console.log((p?'✓ ':'✗ ')+n+(p?'':'  got='+JSON.stringify(a)+' want='+JSON.stringify(b)));};
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),wait=async(fn,ms=9000)=>{const t=Date.now();while(Date.now()-t<ms){if(await fn().catch(()=>false))return true;await sleep(150);}return false;};
(async()=>{const srv=await require('./helpers/server')(5402);const b=await chromium.launch({env:Object.assign({},process.env,{LANG:'C.UTF-8',LC_ALL:'C.UTF-8'})});
const dev=async vp=>{const ctx=await b.newContext({viewport:vp,acceptDownloads:true});
 // المحاكي بس: إعدادات المشروع الحقيقي بتتلغي
 await ctx.addInitScript(c=>{window.DAFTRY_CONFIG={firebase:null};if(!localStorage.getItem('daftry_fb_config'))localStorage.setItem('daftry_fb_config',c);},JSON.stringify(CFG));
 const p=await ctx.newPage();p.errs=[];p.on('pageerror',e=>p.errs.push(e.message));p.on('console',m=>{if(m.type()==='error'||(m.type()==='warning'&&/Alpine/.test(m.text())))p.errs.push(m.text().slice(0,300));});
 p.app=(fn,...a)=>p.evaluate(([f,a])=>{const x=document.body._x_dataStack[0];return new Function('x','a','return ('+f+')(x,...a)')(x,a)},[fn.toString(),a]);
 await p.goto('http://127.0.0.1:'+PORT+'/index.html');await p.waitForFunction(()=>document.body._x_dataStack&&document.body._x_dataStack[0],null,{timeout:20000});return p;};
const A=await dev({width:1366,height:850}),T=async l=>(await l.innerText()).replace(/[\s\u200e]+/g,' ').trim(),yes=async p=>{await p.locator('div[x-show="confirmBox.show"] button.bg-rose-600').click();};
eq('first open',await wait(()=>A.app(x=>x.boot==='setup'&&x.wizard.mode==='cloud')),true);

// ---------- تجربة على الجهاز: شركتين وبينهم تحويل ----------
const local=await A.app(async x=>{const A=async(a,d)=>{const r=await x.callApi(a,d);if(!r.success)throw new Error(a+': '+r.error);return r;};
 x.openWizard('offline');Object.assign(x.wizard,{name:'السلام',pass:'1234',pass2:'1234'});await x.createOffline();
 const m=(await A('saveMaterial',{Name:'نحاس',Unit:'كجم',Buy_Price:300,Sell_Price:350})).id;await A('saveInvoice',{Type:'شراء',Warehouse_ID:'WH-MAIN',Party:'مورد',Paid:0,lines:[{Material_ID:m,Qty:1000,Unit_Price:300}]});await x.fetchData();
 x.openWizard('offline');Object.assign(x.wizard,{name:'النور',from:''});await x.createOffline();
 const id=x.companies.map(c=>c.id);await x.switchCompany(id[0]);await x.openIc(null,'goods',id[1]);const l=x.icF.lines[0];l.m=m;x.icPick(l);l.q=0.2;l.p=320000;await x.saveIc();if(x.icF.err)throw new Error(x.icF.err);return id;});
const bk=await A.app(async (x,id)=>{const o=[];for(const i of id)o.push((await x.coRequest(i,'exportAll')).backup);return o;},local);

// ---------- النقل لـ Firebase: شركة أونلاين لكل واحدة، ونسختها بتترجع فيها ----------
const restore=(p,b)=>p.app(async (x,b)=>{const c=(await x.callApi('requestCode',{purpose:'restore'})).code;x.restoreW.backup=b;x.restoreW.input=c;await x.runRestore();return x.toast.message;},b);
await A.app(async x=>{x.openWizard('cloud');Object.assign(x.wizard,{name:'أونلاين 1',adminUser:'admin',pass:'secret1',pass2:'secret1',own:false,from:''});await x.createCloud();});
eq('first cloud company',await wait(()=>A.app(x=>x.isLoggedIn&&x.isCloud&&x.data.Settings.length>0)),true);
eq('restored',await restore(A,bk[0]),'تم استرجاع النسخة بنجاح');
await A.app(async x=>{await x.newCompany();x.wizard.name='أونلاين 2';x.wizard.from='';await x.createCloud();});await wait(()=>A.app(x=>x.isLoggedIn&&x.data.Settings.length>0));
eq('second restored',await restore(A,bk[1]),'تم استرجاع النسخة بنجاح');
const cl=await A.app(x=>x.companies.filter(c=>c.mode==='cloud').map(c=>c.id));
eq('names came back, local ones still there',await A.app(x=>x.companies.map(c=>[c.name,c.mode])),[['السلام','cloud'],['النور','cloud'],['السلام','offline'],['النور','offline']]);
const link=(p,l)=>p.app((x,l)=>l.map((i,k)=>{const c=x.coCtx(i,true),j=l[1-k];return c.data.InterCompany.every(r=>r.Peer_ID===j&&DO.icState(r,c)==='ok')&&c.data.InterCompany.length;}),l);
eq('online pair linked to each other, local pair untouched',[await link(A,cl),await link(A,local)],[[1,1],[1,1]]);
await A.app(async x=>{const l=x.companies.filter(c=>c.mode==='offline');for(const c of l){const f=x.coBackup;x.coBackup=async()=>true;x.openCoDel(c);x.coDelW.typed=c.name;await x.coDelete();x.coBackup=f;}});
eq('local trial removed',await A.app(x=>x.companies.map(c=>c.mode)),['cloud','cloud']);

// ---------- تحويل جديد بين الشركتين أونلاين ----------
await A.app(async (x,id)=>{await x.switchCompany(id[0]);await x.openIc(null,'cash',id[1]);x.icF.from=id[1];x.icF.to=id[0];x.icPlaces('from');x.icPlaces('to');x.icF.amount=4000;await x.saveIc();},cl);
eq('books mirror each other',[await A.app((x,id)=>id.map(i=>{const c=x.coCtx(i,true);return [c.partyBalance(i===id[0]?'النور':'السلام'),c.materials[0].Stock,c.data.InterCompany.length];}),cl),await link(A,cl)],[[[60000,800,2],[-60000,200,2]],[2,2]]);

// ---------- موظف على جهاز تاني: الشركتين مع بعض ولحظي ----------
await A.app(x=>x.openCoUsers());await A.locator('.co-scr .o-pri:has-text("مستخدم جديد")').click();
const U=A.locator('.o-dlg[aria-label="المستخدم وشركاته"]');await U.locator('#uw-n').fill('mona');await U.locator('#uw-p').fill('mona12');
for(const n of ['السلام','النور'])await U.locator('select[aria-label="الدور في '+n+'"]').selectOption('viewer');await U.locator('.o-pri').click();
eq('one account for both companies',await wait(()=>A.app(x=>!x.usrW.show&&/اتضاف «mona»/.test(x.toast.message))),true);
eq('she is in the users table, one row for both',await A.app(x=>x.coPeople.map(p=>[p.u,p.cells.map(c=>c.r)])),[['admin',['admin','admin']],['mona',['viewer','viewer']]]);
const B=await dev({width:400,height:850});eq('B gets the login screen, nothing under the button',[await wait(()=>B.app(x=>x.boot==='login')),await B.locator('.lg-foot').isVisible()],[true,false]);
await B.fill('input[placeholder="اسم المستخدم"] >> visible=true','mona');await B.fill('input[placeholder="كلمة المرور"] >> visible=true','mona12');await B.click('button:text-is("دخول")');
eq('sees both',await wait(()=>B.app(x=>x.isLoggedIn&&x.companies.length===2&&x.data.Settings.length>0)),true);
await B.app(async x=>{await x.allCos();x.setPeriod('all');x.openAct('sales');});
eq('combined list on the phone',await wait(()=>B.app(x=>x.multiCo).then(async m=>m&&await B.locator('.o-view .o-card:visible').count()===1)),true);
await A.app(async (x,i)=>{const c=x.coCtx(i,true);const r=await x.coRequest(i,'saveInvoice',{Type:'بيع',Warehouse_ID:'WH-MAIN',Party:'زبون',Paid:0,lines:[{Material_ID:c.materials[0].ID,Qty:50,Unit_Price:400}]},{withData:true});if(!r.success)throw new Error(r.error);},cl[1]);
eq('new sale in the other company shows up by itself',await wait(async()=>(await B.locator('.o-view .o-card:visible').allInnerTexts()).some(t=>t.includes('زبون'))),true);
eq('group dashboard on the phone',[await B.app(x=>{x.go('group');}),await wait(async()=>/المبيعات/.test(await T(B.locator('.grp-t')))),await B.app(x=>{const G=x.rawApp().grpCalc('','');return ['sell','gross','stock'].map(k=>G.tot[k]);})],[null,true,[20000,5000,285000]]);

// ---------- صاحب النظام: إيقاف شركة وتشغيلها ----------
// موظف شغال في الشركة دي بس، والمدير فاتح جدول المستخدمين على جهاز تاني
const C=await dev({width:400,height:850}),login=async(p,u,w)=>{await wait(()=>p.app(x=>x.boot==='login'));await p.fill('input[placeholder="اسم المستخدم"] >> visible=true',u);await p.fill('input[placeholder="كلمة المرور"] >> visible=true',w);await p.click('button:text-is("دخول")');return wait(()=>p.app(x=>x.isLoggedIn&&x.data.Settings.length>0));};
await login(C,'admin','secret1');await C.app(async x=>{x.openCoUsers();await x.loadAllCos();});
eq('worker of one company only',await A.app((x,i)=>x.coRequest(i,'addUser',{username:'sami',password:'sami12',role:'worker'}).then(r=>r.success),cl[1]),true);
eq('shows up on the other admin device by itself',await wait(()=>C.app(x=>x.coPeople.some(p=>p.u==='sami'&&p.cells[0].no&&p.cells[1].r==='worker'))),true);
await C.app(x=>{x.ask=async()=>true;return x.logout();});
eq('opens its only company',[await login(C,'sami','sami12'),await C.app(x=>[x.company.name,x.companies.length,x.user.role])],[true,['النور',1,'worker']]);
eq('owner tab hidden from others',await B.app(x=>{x.go('companies');return x.isSystemOwner;}),false);
await A.app(x=>x.go('companies'));await A.locator('.co-tabs button:has-text("صاحب النظام")').click();
const row=A.locator('.co-scr tbody tr').filter({hasText:'النور'});await row.waitFor();
eq('every company of the project',(await A.locator('.co-scr tbody tr .co-tag').allInnerTexts()).map(s=>s.trim()).sort(),['السلام','النور']);
await row.locator('button:has-text("إيقاف")').click();await yes(A);
eq('blocked for its users',[await wait(async()=>(await T(row)).includes('موقوفة')),await wait(()=>B.app(x=>x.companies.length===1&&x.company.name==='السلام'&&!x.multiCo))],[true,true]);
eq('worker is told why',[await wait(async()=>(await T(C.locator('.lg-hint:visible'))).startsWith('صاحب النظام موقّف «النور» دلوقتي.')),await C.app(x=>/^صاحب النظام وقّف «النور»/.test(x.toast.message)),await A.app(x=>x.toast.message)],[true,true,'اتوقفت «النور»']);
await row.locator('button:has-text("تشغيل")').click();
eq('back again by itself',[await wait(async()=>(await T(row)).includes('شغالة')),await wait(()=>B.app(x=>x.companies.length===2)),await wait(()=>C.app(x=>x.isLoggedIn&&x.company.name==='النور'&&x.data.Materials.length===1))],[true,true,true]);

// ---------- الحذف النهائي ----------
await A.locator('.co-tabs button:has-text("الشركات")').click();await A.locator('.co-card').filter({has:A.locator('header b',{hasText:'النور'})}).locator('header .o-ico').click();
await A.locator('.o-rowpop:visible button').filter({hasText:'حذف نهائي'}).click();const D=A.locator('.o-dlg[aria-label="حذف الشركة"]');await D.locator('#cd-t').fill('النور');
const [dl]=await Promise.all([A.waitForEvent('download'),D.locator('.o-danger').click()]);
eq('backup downloaded then deleted everywhere',[/^daftry-النور-/.test(dl.suggestedFilename()),await wait(()=>A.app(x=>x.companies.length===1&&/اتحذفت «النور»/.test(x.toast.message))),await wait(()=>B.app(x=>x.companies.length===1))],[true,true,true]);
eq('deleted company closes for its worker',await wait(()=>C.app(x=>!x.company&&x.boot==='none'&&!x.blockedCos.length)),true);
eq('employee still works in the other company',await B.app(x=>x.callApi('getAllData').then(r=>[r.success,r.Materials.length])),[true,1]);
eq('no errors',[A.errs,B.errs,C.errs],[[],[],[]]);
console.log(ok+' passed, '+fail+' failed');await b.close();srv.close();process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
