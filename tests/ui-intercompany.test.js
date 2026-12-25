// التحويلات بين الشركات من الشاشة: بضاعة بنقل ووحدات مختلفة، فلوس، تعديل، رجوع لو شركة رفضت، المطابقة وتكملة الناقص، والحذف من الاتنين
const {chromium}=require('playwright');
let ok=0,fail=0;const eq=(n,a,b)=>{const p=JSON.stringify(a)===JSON.stringify(b);p?ok++:fail++;console.log((p?'✓ ':'✗ ')+n+(p?'':'  got='+JSON.stringify(a)+' want='+JSON.stringify(b)));};
(async()=>{const srv=await require('./helpers/server')(5302);const b=await chromium.launch();
const p=await b.newPage({viewport:{width:1366,height:900}});const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errs.push(m.text().slice(0,300))});
const app=(fn,...a)=>p.evaluate(([f,a])=>{const x=document.body._x_dataStack[0];return new Function('x','a','return ('+f+')(x,...a)')(x,a)},[fn.toString(),a]);
const W=t=>p.waitForTimeout(t||200),V=require('./helpers/view')(p);
const apps=async()=>{if(!await app(x=>x.launcher))await p.click('.o-apps-b');await W();};
await p.goto('http://127.0.0.1:5302/index.html');await p.waitForFunction(()=>document.body._x_dataStack&&document.body._x_dataStack[0],null,{timeout:20000});await W(300);

// ---------- شركتين بأرقام نضيفة ----------
await app(async x=>{x.openWizard('offline');Object.assign(x.wizard,{name:'السلام',pass:'1234',pass2:'1234'});await x.createOffline();});
await app(async x=>{const A=async(a,d)=>{const r=await x.callApi(a,d);if(!r.success)throw new Error(a+': '+r.error);return r;};
 const cu=(await A('saveMaterial',{Name:'نحاس',Unit:'كجم',Category:'معادن',Buy_Price:290,Sell_Price:350})).id,fe=(await A('saveMaterial',{Name:'حديد',Unit:'كجم',Buy_Price:15,Sell_Price:18})).id;
 await A('saveCashbox',{ID:x.generalCb,Name:'الخزنة العامة',Opening_Balance:50000});
 await A('saveInvoice',{Type:'شراء',Warehouse_ID:'WH-MAIN',Party:'مورد',Paid:0,Date:x.dateKey(new Date(Date.now()-864e5)),lines:[{Material_ID:cu,Qty:1000,Unit_Price:300},{Material_ID:fe,Qty:10000,Unit_Price:15}]});
 await x.fetchData();});
await app(async x=>{await x.newCompany();Object.assign(x.wizard,{name:'النور',from:''});await x.createOffline();});
await app(async x=>{const A=async(a,d)=>{const r=await x.callApi(a,d);if(!r.success)throw new Error(a+': '+r.error);return r;};
 await A('saveMaterial',{Name:'حديد',Unit:'طن',Buy_Price:14000,Sell_Price:18000});await A('saveCashbox',{ID:x.generalCb,Name:'الخزنة العامة',Opening_Balance:20000});await x.fetchData();});
const id=await app(x=>x.companies.map(c=>c.id));
// حالة الشركتين مرة واحدة: رصيد كل واحدة عند التانية، المخزون وقيمته، والخزنة
const S=()=>app((x,id)=>id.map(i=>{const c=x.coCtx(i,true)||x,o=x.coName(id.find(z=>z!==i)),q=n=>{const m=c.materials.find(m=>m.Name===n);return m?c.stockIn(m.ID,'WH-MAIN'):null;};return {bal:c.round(c.partyBalance(o)),cu:q('نحاس'),fe:q('حديد'),val:c.round(c.stockValue('')),cash:c.round(c.cashboxBalance(c.generalCb)),n:(c.data.InterCompany||[]).length};}),id);
await app((x,i)=>x.switchCompany(i),id[0]);await W(400);
eq('start',await S(),[{bal:0,cu:1000,fe:10000,val:450000,cash:50000,n:0},{bal:0,cu:null,fe:0,val:0,cash:20000,n:0}]);

// ---------- بضاعة: صنف جديد + صنف بوحدة مختلفة + نقل على المستلم ----------
await apps();await p.click('.o-app[data-app="companies"]');await W();
await V.top('التحويلات','بضاعة لشركة تانية');await W(300);
const D=p.locator('.ic-dlg'),F=n=>D.locator('[aria-label="'+n+'"]');
eq('from / to preselected',await app((x,id)=>[x.icF.from===id[0],x.icF.to===id[1],x.icF.date===x.today()],id),[true,true,true]);
await F('الصنف').selectOption({index:await F('الصنف').locator('option').allTextContents().then(a=>a.findIndex(t=>t.startsWith('نحاس')))});await W();
eq('price suggested at cost per ton',await F('السعر').inputValue(),'300000');
eq('new item note',await D.locator('.ic-to select option').first().textContent(),'هيتضاف صنف جديد');
await F('الكمية المبعوتة').fill('0.2');
await D.locator('button:has-text("+ صنف تاني")').click();await W();
await F('الصنف').nth(1).selectOption({index:await F('الصنف').nth(1).locator('option').allTextContents().then(a=>a.findIndex(t=>t.startsWith('حديد')))});await W();
await F('الكمية المبعوتة').nth(1).fill('5');await W();
eq('second item matched by name',await D.locator('.ic-to').nth(1).locator('option').first().textContent(),'نفس الصنف');
await D.locator('button:has-text("النقل والعربية")').click();await D.locator('#ic-truck').fill('أ ب ج 123');await D.locator('.ic-tr input[type=checkbox]').check();
await D.locator('#ic-tby').selectOption('to');await D.locator('#ic-tam').fill('500');await W();
eq('total',(await D.locator('.ic-tot').innerText()).trim(),'135,000 ج');
await D.locator('footer .o-pri').click();await W(900);
eq('saved in both, dialog closed',await app(x=>[x.icF.show,x.toast.message]),[false,'اتسجل التحويل في «السلام» و«النور»']);
// النقل بيتحمّل على تكلفة البضاعة عند المستلم بالظبط: 135,000 + 500
eq('both books',await S(),[{bal:135000,cu:800,fe:5000,val:315000,cash:50000,n:1},{bal:-135000,cu:200,fe:5,val:135500,cash:19500,n:1}]);
eq('transport is in cost, not an expense',await app((x,i)=>{const c=x.coCtx(i,true);return [c.data.Expenses.map(e=>[e.Amount,e.In_Cost]),c.profitStats('','','').expenses];},id[1]),[[[500,'نعم']],0]);
eq('selling at cost makes no profit',await app(x=>x.profitStats('','','').grossProfit),0);
eq('new item keeps its details',await app((x,i)=>{const m=x.coCtx(i,true).materials.find(m=>m.Name==='نحاس');return [m.Unit,m.Category,m.Sell_Price];},id[1]),['كجم','معادن',350]);
eq('matched',await app(x=>[x.icPending.length,x.data.InterCompany.map(r=>DO.icState(r,x))]),[0,['ok']]);

// ---------- فلوس: النور تدفع للسلام ----------
await V.top('التحويلات','فلوس لشركة تانية');await W(300);
await F('الشركة اللي بتبعت').focus();await F('الشركة اللي بتبعت').selectOption(id[1]);await W();
eq('changing «from» flips «to»',await app((x,id)=>[x.icF.from===id[1],x.icF.to===id[0]],id),[true,true]);
await D.locator('footer .o-pri').click();await W();
eq('amount required',(await D.locator('.ic-err').innerText()).trim(),'اكتب المبلغ');
await D.locator('#ic-amt').fill('10000');await D.locator('footer .o-pri').click();await W(800);
let s=await S();eq('cash moved',[s[0].bal,s[1].bal,s[0].cash,s[1].cash],[125000,-125000,60000,9500]);

// ---------- تعديل من سطر الفاتورة نفسها ----------
await app(x=>x.openAct('sales'));await W();
await V.act('النور','تعديل');await W(400);
eq('editing the linked invoice opens the transfer',await app(x=>[x.icF.show,x.icF.kind,x.icF.lines.length,x.icF.lines.map(l=>[x.num(l.q),x.num(l.p)]),x.icF.tr.on,x.icF.tr.by,x.num(x.icF.tr.amount),x.icF.truck,x.invModal.show]),[true,'goods',2,[[0.2,300000],[5,15000]],true,'to',500,'أ ب ج 123',false]);
await F('الكمية المبعوتة').first().fill('0.3');await D.locator('footer .o-pri').click();await W(900);
eq('edit reaches both books',await S(),[{bal:155000,cu:700,fe:5000,val:285000,cash:60000,n:2},{bal:-155000,cu:300,fe:5,val:165500,cash:9500,n:2}]);

// ---------- المستلم باع جزء: تعديل لأقل من المباع بيترفض والأولى بترجع زي ما كانت ----------
await app(async (x,i)=>{const m=x.coCtx(i,true).materials.find(m=>m.Name==='نحاس').ID;const r=await x.coRequest(i,'saveInvoice',{Type:'بيع',Warehouse_ID:'WH-MAIN',Party:'عميل النور',Paid:0,lines:[{Material_ID:m,Qty:250,Unit_Price:350}]},{withData:true});if(!r.success)throw new Error(r.error);},id[1]);
const before=await S();
await app(x=>x.openIc(x.data.InterCompany.find(r=>r.Kind==='بضاعة')));await W(300);
await F('الكمية المبعوتة').first().fill('0.1');await D.locator('footer .o-pri').click();await W(900);
eq('receiver refusal shown',(await D.locator('.ic-err').innerText()).trim().replace(/:.*—/,': … —'),'النور: … — فمفيش حاجة اتسجلت');
eq('sender rolled back',await S(),before);
await D.locator('footer button:has-text("إلغاء")').click();
// تحويل جديد يترفض عند المستلم (فترة مقفولة) ما يسيبش أثر عند اللي بعت
await app(async (x,i)=>{await x.coRequest(i,'saveSetting',{key:'Lock_Date',value:x.today()},{withData:true});},id[1]);
await app(x=>x.openIc(null,'cash'));await W(300);await D.locator('#ic-amt').fill('300');await D.locator('footer .o-pri').click();await W(900);
eq('new transfer refused by the receiver leaves nothing',[await app(x=>x.icF.show),await S()],[true,before]);
await D.locator('footer button:has-text("إلغاء")').click();
await app(async (x,i)=>{await x.coRequest(i,'saveSetting',{key:'Lock_Date',value:''},{withData:true});},id[1]);

// ---------- ناقص في شركة: بيظهر على تطبيق الشركات وبيتكمّل من المطابقة ----------
await app(async (x,i)=>{const r=x.data.InterCompany.find(r=>r.Kind==='فلوس');await x.coRequest(i,'deleteInterCompany',{id:r.ID},{withData:true});},id[1]);await W(300);
eq('one side missing',await app(x=>x.icPending.map(z=>[z.s,z.r.Kind])),[['miss','فلوس']]);
await apps();
eq('badge on the companies app',(await p.locator('.o-app[data-app="companies"]').innerText()).replace(/\s+/g,' ').trim(),'1 الشركات');
await p.click('.o-app[data-app="companies"]');await W();await p.click('.co-match');await W(400);
const pair=p.locator('.im-p');
eq('pair shows the difference',(await pair.locator('header .o-badge').innerText()).trim(),'فرق 10,000 ج');
eq('row says where it is missing',(await pair.locator('tbody tr').first().innerText()).includes('ناقص عند النور'),true);
await pair.locator('button:has-text("سجّله هناك")').click();await W();
eq('asks first',(await p.locator('div[x-show="confirmBox.show"] p').innerText()).trim(),'يتسجل عند «النور» خروج 10,000 ج من الخزنة العامة؟');
await p.locator('div[x-show="confirmBox.show"] button:has-text("سجّله")').click();await W(900);
eq('completed and matched',[(await pair.locator('header .o-badge').innerText()).trim(),await app(x=>x.icPending.length)],['متطابق',0]);
s=await S();eq('books back in step',[s[0].bal,s[1].bal,s[1].cash],[155000,-155000,9500]);

// ---------- حركة على حساب الشركة الشقيقة من غير تحويل: المطابقة تقول هي فين ----------
await app(async x=>{await x.callApi('savePayment',{Type:'قبض',Party:'النور',Amount:700});await x.fetchData();});await W(400);
eq('difference explained',[(await pair.locator('header .o-badge').innerText()).trim(),(await pair.locator('table').last().innerText()).replace(/\s+/g,' ').includes('700 ليها')],['فرق 700 ج',true]);
await app(async x=>{await x.run('deletePayment',{id:x.data.Payments.find(q=>q.Amount===700).ID});});await W(300);
eq('fixed',(await pair.locator('header .o-badge').innerText()).trim(),'متطابق');
await p.locator('.o-dlg footer button:text-is("تم"):visible').click();

// ---------- إذن التحويل ----------
await p.evaluate(()=>{window.__doc='';window.open=()=>({document:{write(h){window.__doc+=h},close(){}}});});
await app(x=>x.openAct('intercompany'));await W();
await V.act('حديد','طباعة إذن التحويل');await W();
eq('printed slip',await p.evaluate(()=>['إذن تحويل بضاعة','السلام','النور','نحاس','0.3 طن','أ ب ج 123','165,000'].filter(s=>!window.__doc.includes(s))),[]);

// ---------- الحذف: ممنوع بعد البيع، وبعدها من الشركتين مع بعض ----------
const yes=async()=>{await p.locator('div[x-show="confirmBox.show"] button.bg-rose-600').click();await W(900);};
await V.act('حديد','حذف');await yes();
eq('sold goods: delete refused, nothing changed',[await app(x=>/^النور: /.test(x.toast.message)),(await S()).map(z=>z.n)],[true,[2,2]]);
await app(async (x,i)=>{const c=x.coCtx(i,true);await x.coRequest(i,'deleteInvoice',{id:c.invoices.find(v=>v.Party==='عميل النور').ID},{withData:true});},id[1]);
await app(x=>x.openAct('sales'));await W();
await V.act('النور','حذف');await W();
eq('deleting the linked invoice deletes the transfer',(await p.locator('div[x-show="confirmBox.show"] p').innerText()).includes('هيتحذف من «السلام» و«النور»'),true);
await yes();
// مصروف النقل بيتحذف مع فاتورته: الـ500 بترجع الخزنة
eq('goods back, only cash left',await S(),[{bal:-10000,cu:1000,fe:10000,val:450000,cash:60000,n:1},{bal:10000,cu:0,fe:0,val:0,cash:10000,n:1}]);
await app(x=>x.openAct('payments'));await W();await V.act('النور','حذف');await W();await yes();
eq('cash back',(await S()).map(z=>[z.bal,z.cash,z.n]),[[0,50000,0],[0,20000,0]]);

// ---------- الصلاحيات ----------
await app(x=>{x.user.role='viewer';});await app(x=>x.openIc(null,'goods'));
eq('viewer cannot transfer',await app(x=>[x.icF.show,x.toast.message]),[false,'التحويل محتاج شركتين تكون مدير فيهم']);
eq('no errors',errs,[]);
console.log(ok+' ok, '+fail+' failed');await b.close();srv.close();process.exit(fail?1:0);})().catch(e=>{console.error(e);process.exit(1)});
