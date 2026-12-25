// تطبيق «الشركات»: بيانات الشركة واللوجو، المستخدم وشركاته، نسخ الأصناف والأسعار، لوحة المجموعة من غير تكرار، الأرشفة والحذف بنسخة احتياطية
const {chromium}=require('playwright');const fs=require('fs');
// أسماء الملفات العربي بتتقري صح من المتصفح بس لو لغة النظام UTF-8
const env=Object.assign({},process.env,{LANG:'C.UTF-8',LC_ALL:'C.UTF-8'});
let ok=0,fail=0;const eq=(n,a,b)=>{const p=JSON.stringify(a)===JSON.stringify(b);p?ok++:fail++;console.log((p?'✓ ':'✗ ')+n+(p?'':'  got='+JSON.stringify(a)+' want='+JSON.stringify(b)));};
(async()=>{const srv=await require('./helpers/server')(5303);const b=await chromium.launch({env});
const p=await b.newPage({viewport:{width:1366,height:900},acceptDownloads:true});const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errs.push(m.text().slice(0,300))});
const app=(fn,...a)=>p.evaluate(([f,a])=>{const x=document.body._x_dataStack[0];return new Function('x','a','return ('+f+')(x,...a)')(x,a)},[fn.toString(),a]);
const W=t=>p.waitForTimeout(t||200),V=require('./helpers/view')(p),txt=async l=>(await l.innerText()).replace(/\s+/g,' ').trim();
const card=n=>p.locator('.co-card').filter({has:p.locator('header b',{hasText:n})}),pop=p.locator('.o-rowpop:visible button');
const menu=async(n,l)=>{if(!l&&!await card(n).locator('header .o-ico').isVisible())return [];await card(n).locator('header .o-ico').click();await pop.first().waitFor();if(!l){const t=(await pop.allTextContents()).map(s=>s.trim());await p.keyboard.press('Escape');return t;}await pop.filter({hasText:l}).click();await W(300);};
const Q=p.locator('div[x-show="confirmBox.show"]'),yes=async()=>{await Q.locator('button.bg-rose-600').click();await W(500);};
await p.goto('http://127.0.0.1:5303/index.html');await p.waitForFunction(()=>document.body._x_dataStack&&document.body._x_dataStack[0],null,{timeout:20000});await W(300);

// ---------- تلات شركات: السلام والنور بمستخدم واحد، والأمل بمستخدم تاني ----------
await app(async x=>{x.openWizard('offline');Object.assign(x.wizard,{name:'السلام',pass:'1234',pass2:'1234'});await x.createOffline();});
await app(async x=>{const A=async(a,d)=>{const r=await x.callApi(a,d);if(!r.success)throw new Error(a+': '+r.error);return r;};
 const cu=(await A('saveMaterial',{Name:'نحاس',Unit:'كجم',Category:'معادن',Buy_Price:290,Sell_Price:350})).id;await A('saveMaterial',{Name:'ألومنيوم',Unit:'كجم',Buy_Price:80,Sell_Price:95});
 await A('saveCashbox',{ID:x.generalCb,Name:'الخزنة العامة',Opening_Balance:50000});
 await A('saveInvoice',{Type:'شراء',Warehouse_ID:'WH-MAIN',Party:'مورد',Paid:0,lines:[{Material_ID:cu,Qty:1000,Unit_Price:300}]});
 await A('saveInvoice',{Type:'بيع',Warehouse_ID:'WH-MAIN',Party:'عميل',Paid:0,lines:[{Material_ID:cu,Qty:100,Unit_Price:350}]});
 await A('saveExpense',{Category:'نقل',Amount:1000,Cashbox_ID:x.generalCb});await x.fetchData();});
await app(async x=>{await x.newCompany();Object.assign(x.wizard,{name:'النور',from:''});await x.createOffline();});
await app(async x=>{const A=async(a,d)=>{const r=await x.callApi(a,d);if(!r.success)throw new Error(a+': '+r.error);return r;};
 await A('saveCashbox',{ID:x.generalCb,Name:'الخزنة العامة',Opening_Balance:20000});await A('saveWarehouse',{Name:'مخزن الفرع'});await x.fetchData();});
await app(async x=>{x.openWizard('offline');Object.assign(x.wizard,{name:'الأمل',adminUser:'ahmed',pass:'9999',pass2:'9999',own:false,from:''});await x.createOffline();});
const id=await app(x=>x.companies.map(c=>c.id));
await app(async (x,i)=>{await x.switchCompany(i);x.dropSession(x.companies[2].id);},id[0]);await W(300);
// تحويل 200 كجم من السلام للنور بـ320 (تكلفتها 300)، والنور باعت منها 50 ودفعت 10,000
await app(async (x,to)=>{await x.openIc(null,'goods',to);const l=x.icF.lines[0];l.m=x.materials.find(m=>m.Name==='نحاس').ID;x.icPick(l);l.q=0.2;l.p=320000;await x.saveIc();if(x.icF.err)throw new Error(x.icF.err);},id[1]);
await app(async (x,i)=>{const m=x.coCtx(i,true).materials.find(m=>m.Name==='نحاس').ID;const r=await x.coRequest(i,'saveInvoice',{Type:'بيع',Warehouse_ID:'WH-MAIN',Party:'زبون',Paid:0,lines:[{Material_ID:m,Qty:50,Unit_Price:400}]},{withData:true});if(!r.success)throw new Error(r.error);},id[1]);
await app(async (x,id)=>{await x.openIc(null,'cash',id[0]);x.icF.from=id[1];x.icF.to=id[0];x.icPlaces('from');x.icPlaces('to');x.icF.amount=10000;await x.saveIc();if(x.icF.err)throw new Error(x.icF.err);},id);

// ---------- الكروت ----------
await app(x=>x.go('companies'));await W(500);
eq('cards: open ones first, current on top',await p.locator('.co-card header b').allTextContents(),['السلام','النور','الأمل']);
eq('card figures',await txt(card('النور').locator('dl')),'مبيعات الشهر 20,000 صافي ربح الشهر 4,000 النقدية 10,000 البضاعة 48,000 لينا 20,000 علينا 54,000');
eq('locked company says so',[await txt(card('الأمل').locator('.co-badges')),await card('الأمل').locator('dl').count()],['مقفولة',0]);
eq('commands',await menu('النور'),['بيانات الشركة','المستخدمين','ابعت لها بضاعة','ابعت لها فلوس','انسخ لها أصناف وأسعار','نسخة احتياطية','أرشفة','حذف نهائي']);
eq('locked company commands',await menu('الأمل'),['حذف نهائي']);

// ---------- لوحة المجموعة: تعاملات الشركات مع بعض بتتشال ----------
await p.locator('.o-bar button:has-text("لوحة المجموعة")').click();await W(400);
const row=async l=>(await p.locator('.grp-t tbody tr').filter({has:p.locator('th',{hasText:l})}).first().locator('td').allInnerTexts()).map(s=>s.replace(/[\s\u200e]+/g,' ').trim());
eq('columns',(await p.locator('.grp-t thead th').allInnerTexts()).map(s=>s.trim()),['','السلام','النور','بين الشركات','المجموعة']);
eq('sales',await row('المبيعات'),['99,000','20,000','-64,000','55,000']);
eq('purchases',await row('المشتريات'),['300,000','64,000','-64,000','300,000']);
eq('gross profit without unrealised',await row('مجمل الربح'),['9,000','4,000','-3,000','10,000']);
eq('expenses (zero shown as a dash)',await row('المصروفات'),['1,000','—','—','1,000']);
eq('net',await row('صافي الربح'),['8,000','4,000','-3,000','9,000']);
eq('cash',await row('النقدية'),['59,000','10,000','—','69,000']);
eq('stock at group cost (850 × 300)',await row('البضاعة بالتكلفة'),['210,000','48,000','-3,000','255,000']);
eq('receivables',await row('لينا عند الناس'),['89,000','20,000','-54,000','55,000']);
eq('payables',await row('علينا للناس'),['300,000','54,000','-54,000','300,000']);
eq('equity = capital + group profit',await row('حقوق الملكية'),['58,000','24,000','-3,000','79,000']);
eq('locked company mentioned, no gap warning',[await txt(p.locator('.grp-scr > .grp-warn')),await p.locator('.grp-box .grp-warn').count()],['مش داخلة في الأرقام لأنها مقفولة: الأمل',0]);
const readX=async click=>{const [d]=await Promise.all([p.waitForEvent('download'),click()]);const b64=fs.readFileSync(await d.path()).toString('base64');return p.evaluate(b=>{const wb=XLSX.read(b,{type:'base64'}),o={};wb.SheetNames.forEach(n=>o[n]=XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,defval:''}));return o;},b64);};
let xl=(await readX(()=>p.locator('.grp-ic button[title="تصدير Excel"]').click()))['لوحة المجموعة'];
eq('group excel',[xl[3],xl.find(r=>r[0]==='صافي الربح')],[['البند','السلام','النور','بين الشركات','المجموعة'],['صافي الربح',8000,4000,-3000,9000]]);
eq('chart follows the measure',[await txt(p.locator('.grp-c1 .o-gh b')),await (async()=>{await p.locator('select[aria-label="مقياس الرسم"]').selectOption('net');await W();return txt(p.locator('.grp-c1 .o-gh b'));})()],['المبيعات','صافي الربح']);
// رقم المجموعة بيفتح القايمة لكل الشركات متقسمة، ورقم الشركة بيفتحها هي
await p.locator('.grp-t tbody tr').filter({hasText:'المبيعات'}).first().locator('td').nth(3).locator('button').click();await W(500);
eq('group total opens all companies grouped',await app(x=>[x.vw&&x.nav[0].act,x.multiCo,x.nav[0].grp]),['sales',true,['__co']]);
eq('groups with each company total',(await p.locator('.o-view tr.o-g:visible').allInnerTexts()).map(t=>t.replace(/\s+/g,' ').trim()),['السلام (2) 0.3 طن 99,000 0 99,000','النور (1) 0.05 طن 20,000 0 20,000']);
await app(x=>{x.nav[0].grp=[];x.vwTickN++;});await W(300);
eq('rows of both with the company shown',[await V.count(),(await V.texts()).filter(t=>t.includes('السلام')).length>0,(await V.texts()).some(t=>t.includes('زبون')&&t.includes('النور'))],[3,true,true]);
await app(x=>x.go('group'));await W(400);
await p.locator('.grp-t tbody tr').filter({hasText:'المبيعات'}).first().locator('td').nth(1).locator('button').click();await W(600);
eq('company figure switches to it',[await app(x=>[x.company.name,x.multiCo]),await V.count()],[['النور',false],1]);
await app((x,i)=>x.switchCompany(i),id[0]);await W(300);

// ---------- بيانات الشركة: الاسم واللوجو واللون بيظهروا على الشاشة والمطبوع ----------
await app(x=>x.go('companies'));await W(300);await menu('السلام','بيانات الشركة');
const E=p.locator('.o-dlg[aria-label="بيانات الشركة"]');
await E.locator('#ce-name').fill('السلام للخردة');await E.locator('#ce-ph').fill('01000000000');await E.locator('#ce-ad').fill('المنطقة الصناعية');await E.locator('.co-colors button').nth(5).click();
const png=Buffer.from(await p.evaluate(()=>{const c=document.createElement('canvas');c.width=900;c.height=300;const g=c.getContext('2d');g.fillStyle='#0a7';g.fillRect(0,0,900,300);return c.toDataURL('image/png').split(',')[1];}),'base64');
await E.locator('input[type=file]').setInputFiles({name:'logo.png',mimeType:'image/png',buffer:png});await E.locator('.ce-logo img').waitFor();
await E.locator('.o-pri').click();await W(900);
eq('saved',await app(x=>[x.coEd.show,x.toast.message,x.company.name,x.companies[0].name,x.companies[0].color,x.setting('Shop_Phone','')]),[false,'اتحفظت بيانات الشركة','السلام للخردة','السلام للخردة',5,'01000000000']);
eq('logo on the card, scaled down',[await card('السلام').locator('img.co-logo').count(),await p.evaluate(()=>new Promise(r=>{const i=new Image();i.onload=()=>r([i.width,i.height]);i.src=document.querySelector('.co-logo').src;}))],[1,[360,120]]);
eq('name in the navbar',await txt(p.locator('.o-cosw .o-nb .nm')),'السلام للخردة');
eq('printed header',await app(x=>{const h=x.printHeader();return ['السلام للخردة','المنطقة الصناعية','01000000000','data:image/png;base64,'].filter(s=>!h.includes(s));}),[]);
eq('sibling keeps the link after renaming',await app((x,i)=>{const c=x.coCtx(i,true);return [c.data.Parties.find(q=>q.Company_ID).Name,DO.icState(c.data.InterCompany[0],c)];},id[1]),['السلام','ok']);

// ---------- مستخدم جديد: مراقب في السلام وموظف على مخزن واحد في النور ----------
await p.locator('.co-tabs button:has-text("المستخدمين")').click();await W();
await p.locator('.co-scr .o-pri:has-text("مستخدم جديد")').click();await W();
const U=p.locator('.o-dlg[aria-label="المستخدم وشركاته"]'),role=n=>U.locator('select[aria-label="الدور في '+n+'"]');
eq('defaults to a worker in the current company',[await role('السلام للخردة').inputValue(),await role('النور').inputValue()],['worker','']);
await U.locator('#uw-n').fill('mona');await role('السلام للخردة').selectOption('viewer');await role('النور').selectOption('worker');await W();
await U.locator('select[aria-label="المخزن في النور"]').selectOption({label:'مخزن الفرع'});
await U.locator('.o-pri').click();await W();
eq('password required',await app(x=>[x.usrW.show,x.toast.message]),[true,'اكتب كلمة مرور للمستخدم الجديد']);
await U.locator('#uw-p').fill('4321');await U.locator('.o-pri').click();await W(700);
const um=async n=>(await p.locator('.co-um tbody tr').filter({hasText:n}).locator('td').allInnerTexts()).map(s=>s.replace(/\s+/g,' ').trim());
eq('matrix',[await um('mona'),(await um('admin')).slice(1)],[['M mona','مراقب','موظف مخزن الفرع'],['مدير','مدير']]);
// كريم موجود في السلام بس، وبيتضاف للنور بنفس كلمة مروره
await app(async x=>{await x.run('addUser',{username:'karim',password:'7777',role:'worker'});});await W(300);
await p.locator('.co-um tbody tr').filter({hasText:'karim'}).click();await W();await role('النور').selectOption('worker');await U.locator('.o-pri').click();await W(700);
eq('existing user added to another company',[(await um('karim')).slice(1),await p.evaluate(async i=>{const r=await DaftryLocal.engine(i).request({action:'login',data:{username:'karim',password:'7777'}});return [r.success,r.user&&r.user.role];},id[1])],[['موظف','موظف'],[true,'worker']]);

// ---------- دخول منى: كل شركة بدورها ----------
const login=async(u,w)=>{await app(x=>x.logout());await W(300);await p.fill('input[placeholder="اسم المستخدم"] >> visible=true',u);await p.fill('input[placeholder="كلمة المرور"] >> visible=true',w);await p.click('button:text-is("دخول")');await W(900);};
await login('mona','4321');
eq('mona in the first company',await app((x,id)=>[x.company.name,x.user.role,x.coUser(id[1]).role,!!x.coUser(id[2])],id),['السلام للخردة','viewer','worker',false]);
await app(x=>x.go('companies'));await W(500);
eq('viewer: no user tab, no transfers, no edit',[await p.locator('.co-tabs button:visible').allInnerTexts().then(a=>a.map(s=>s.trim())),await p.locator('.o-bar button:visible').allInnerTexts().then(a=>a.map(s=>s.trim().replace(/\s+\d+$/,''))),await menu('السلام')],[['الشركات'],['لوحة المجموعة','المطابقة'],[]]);
eq('worker company hides its figures',[await card('النور').locator('dl').count(),await txt(card('النور').locator('.co-nofig'))],[0,'دورك فيها موظف: افتحها وسجّل شغلك']);
await p.locator('.o-bar button:has-text("لوحة المجموعة")').click();await W(400);
eq('group dashboard only sums what she may see',(await p.locator('.grp-t thead th').allInnerTexts()).map(s=>s.trim()),['','السلام للخردة']);
await p.click('.o-cosw > button');await W();await p.locator('.o-coi .nm').filter({hasText:'النور'}).click();await W(700);
eq('switching gives the worker view',await app(x=>[x.company.name,x.user.role,x.user.warehouse===x.data.Warehouses.find(w=>w.Name==='مخزن الفرع').ID,x.seeAll,x.limited]),['النور','worker',true,false,true]);
await p.click('.o-user > button');await W();
eq('user menu shows role and warehouse',await txt(p.locator('.o-who small')),'موظف — مخزن الفرع');await p.keyboard.press('Escape');

// ---------- شيل منى من شركة ----------
await login('admin','1234');
if(await app(x=>x.company.name)!=='السلام للخردة')await app((x,i)=>x.switchCompany(i),id[0]);
await app(x=>x.openCoUsers());await W(400);
await p.locator('.co-um tbody tr').filter({hasText:'mona'}).click();await W();await role('النور').selectOption('');await U.locator('.o-pri').click();await W();
eq('asks before removing',await txt(Q.locator('p').first()),'«mona» مش هيقدر يدخل على «النور». تكمل؟');await yes();
eq('removed there only',[(await um('mona')).slice(1),await p.evaluate(async id=>{const L=i=>DaftryLocal.engine(i).request({action:'login',data:{username:'mona',password:'4321'}}).then(r=>r.success);return [await L(id[0]),await L(id[1])];},id)],[['مراقب','—'],[true,false]]);
await p.locator('.co-um tbody tr').filter({hasText:'admin'}).click();await W();
eq('cannot change your own role',[await role('السلام للخردة').isDisabled(),await U.locator('.o-pri').isVisible()],[true,false]);await U.locator('footer button:has-text("إغلاق")').click();

// ---------- نسخ الأصناف والأسعار ----------
await app(async x=>{const m=x.materials.find(m=>m.Name==='نحاس');await x.callApi('saveMaterial',Object.assign({},m,{Sell_Price:360}));await x.fetchData();});
await p.locator('.co-tabs button:has-text("الشركات")').click();await W();await menu('النور','انسخ لها أصناف وأسعار');
const C=p.locator('.o-dlg[aria-label="نسخ بيانات بين الشركات"]');
eq('plan before copying',await txt(C.locator('.cc-t')),'النور 1 صنف جديد · 1 سعر هيتغيّر');
await C.locator('.o-pri').click();await W(700);
eq('copied',[await txt(C.locator('.cc-d')),await app((x,i)=>x.coCtx(i,true).materials.map(m=>[m.Name,m.Sell_Price,m.Stock||0]).sort((a,b)=>a[2]-b[2]),id[1])],['النور: 1 صنف اتضاف · 1 سعر اتغيّر',[['ألومنيوم',95,0],['نحاس',360,150]]]);
eq('nothing left to copy',await txt(C.locator('.cc-t')),'النور كل الأصناف موجودة');await C.locator('footer button:has-text("إغلاق")').click();

// ---------- الأرشفة: بتختفي من القوايم والمجموعة وبياناتها محفوظة ----------
await app(async (x,i)=>{await x.toggleCo(x.coById(i));},id[1]);await W(400);
await menu('النور','أرشفة');eq('archive asks',(await txt(Q.locator('p').first())).startsWith('أرشفة «النور»'),true);await yes();await W(400);
eq('archived',[await txt(card('النور').locator('.co-badges')),await app(x=>[x.openCompanies.map(c=>c.name),x.multiCo,x.coCtxs('all').length])],['في الأرشيف',[['السلام للخردة','الأمل'],false,1]]);
await menu('النور','رجّعها من الأرشيف');await W(500);
eq('back with its data',[await app(x=>x.openCompanies.map(c=>c.name)),(await txt(card('النور').locator('dl'))).includes('البضاعة 48,000')],[['السلام للخردة','النور','الأمل'],true]);

// ---------- الحذف: من جوه الشركة المفتوحة، بنسخة احتياطية ----------
await app((x,i)=>x.switchCompany(i),id[1]);await app(x=>x.go('companies'));await W(400);await menu('النور','حذف نهائي');
const D=p.locator('.o-dlg[aria-label="حذف الشركة"]');
eq('needs the name typed',await D.locator('.o-danger').isDisabled(),true);
await D.locator('#cd-t').fill('النور');const [dl]=await Promise.all([p.waitForEvent('download'),D.locator('.o-danger').click()]);await W(900);
const bk=JSON.parse(fs.readFileSync(await dl.path(),'utf8'));
eq('backup saved first',[/^daftry-النور-.*\.json$/.test(dl.suggestedFilename()),bk.sheets.Transactions.rows.length,bk.sheets.InterCompany.rows.length,bk.sheets.Users.rows.length],[true,2,2,2]);
eq('deleted and moved to another company',await app((x,i)=>[x.company.name,x.companies.map(c=>c.name),Object.keys(localStorage).filter(k=>k.includes(i)).length,x.toast.message],id[1]),['السلام للخردة',['السلام للخردة','الأمل'],0,'اتحذفت «النور»، ونسختها الاحتياطية اتحفظت على الجهاز']);
eq('database wiped',await p.evaluate(async i=>{const r=await DaftryLocal.engine(i).request({action:'login',data:{username:'karim',password:'7777'}});return r.success;},id[1]),false);
// التحويلات القديمة بتفضل في دفاتر الشركة الباقية ومش بتتحسب «ناقصة»
eq('sibling books intact',await app(x=>[x.data.InterCompany.length,x.icPending.length,x.partyBalance('النور')]),[2,0,54000]);

// ---------- النسخة اترجعت في شركة جديدة: رقمها اتغيّر، والتحويلات القديمة بتتربط تاني لوحدها ----------
await app(async x=>{await x.newCompany();Object.assign(x.wizard,{name:'شركة جديدة',from:''});await x.createOffline();});
await app(x=>{x.go('settings');x.openRestore();});await W(300);
const R=p.locator('div[x-show="restoreW.show"]');
await R.locator('input[type=file]').setInputFiles({name:'n.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bk))});await W(300);
await app(x=>x.requestCode('restore'));await app(async x=>{x.restoreW.input=x.restoreW.code;await x.runRestore();});await W(500);
const N=await app(x=>x.company.id);
eq('restored under its old name with a new id',[await app(x=>[x.company.name,x.data.InterCompany.length]),N===id[1]],[['النور',2],false]);
eq('sibling points to the new id',await app((x,a)=>{const c=x.coCtx(a[0],true);return [c.data.InterCompany.every(r=>r.Peer_ID===a[1]),c.data.Parties.find(q=>q.Company_ID).Company_ID===a[1],x.data.InterCompany.every(r=>r.Peer_ID===a[0]),c.data.InterCompany.map(r=>DO.icState(r,c)),x.icPending.length];},[id[0],N]),[true,true,true,['ok','ok'],0]);
const tot=()=>app(x=>{const G=x.rawApp().grpCalc('','');return ['sell','stock','rec','pay','eq'].map(k=>G.tot[k]);});
eq('group totals are right again',await tot(),[55000,255000,55000,300000,79000]);
// الشركتين مع بعض اتنقلوا (زي النقل لـ Firebase) والأصليين لسه موجودين: كل واحدة بتتربط بشقيقتها اللي اتنقلت معاها
const M=await app(async (x,a)=>{const out=[];for(const i of a){const bk=(await x.coRequest(i,'exportAll')).backup;await x.newCompany();Object.assign(x.wizard,{name:'نسخة '+i,from:''});await x.createOffline();const c=(await x.callApi('requestCode',{purpose:'restore'})).code;const r=await x.callApi('restoreAll',{code:c,backup:bk});if(!r.success)throw new Error(r.error);await x.fetchData();out.push(x.company.id);}await x.loadAllCos();return out;},[id[0],N]);
eq('moved pair is linked together, originals untouched',await app((x,a)=>a.map(([i,j])=>{const c=x.coCtx(i,true);return c.data.InterCompany.every(r=>r.Peer_ID===j&&DO.icState(r,c)==='ok')&&c.data.Parties.find(q=>q.Company_ID).Company_ID===j;}),[[M[0],M[1]],[M[1],M[0]],[id[0],N],[N,id[0]]]),[true,true,true,true]);
eq('nothing left to relink',await app(async x=>{let n=0;const f=x.coRequest;x.coRequest=function(i,a,...z){if(a==='relinkCompany')n++;return f.call(x,i,a,...z);};await x.loadAllCos();x.coRequest=f;return n;}),0);
await app(async (x,a)=>{await x.switchCompany(a[0]);for(const i of a[1]){const f=x.coBackup;x.coBackup=async()=>true;x.openCoDel(x.coById(i));x.coDelW.typed=x.coDelW.name;await x.coDelete();x.coBackup=f;}},[id[0],[...M,N]]);

// شركة محدش فاكر كلمة مرورها
await app(x=>x.go('companies'));await W(300);await menu('الأمل','حذف نهائي');await D.locator('#cd-t').fill('الأمل');await Promise.all([p.waitForEvent('download'),D.locator('.o-danger').click()]);await W(700);
eq('locked company can be removed too',await app(x=>x.companies.map(c=>c.name)),['السلام للخردة']);
eq('one company left: group tools hidden',await p.locator('.o-bar button:has-text("لوحة المجموعة")').isVisible(),false);
eq('no errors',errs,[]);
console.log(ok+' ok, '+fail+' failed');await b.close();srv.close();process.exit(fail?1:0);})().catch(e=>{console.error(e);process.exit(1)});
