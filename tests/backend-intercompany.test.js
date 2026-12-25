// تحويل بضاعة وفلوس بين شركتين: نفس الطلب بيتنفذ في الشركتين، والأرصدة لازم تطلع متعاكسة
const {makeBackend}=require('./helpers/mock');const file=require('path').join(__dirname,'..','backend.js');
let ok=0,fail=0;const eq=(n,a,b)=>{const p=JSON.stringify(a)===JSON.stringify(b);p?ok++:fail++;console.log((p?'✓ ':'✗ ')+n+(p?'':'  got='+JSON.stringify(a)+' want='+JSON.stringify(b)));};
const mk=()=>{const B=makeBackend(file),T=B.call('login',{username:'admin',password:'admin'}).token;
 const o={B,T,c:(a,d,x)=>B.call(a,d,T,x),rows:n=>{const h=B.sheets[n].rows[0];return B.sheets[n].rows.slice(1,B.sheets[n].getLastRow()).map(r=>Object.fromEntries(h.map((k,i)=>[k,r[i]])))}};
 o.mat=n=>o.rows('Materials').find(m=>m.Name===n);o.st=(id,wh='WH-MAIN')=>{const r=o.rows('Stock').find(s=>s.Material_ID===id&&s.Warehouse_ID===wh);return r?r.Qty:0};
 // رصيد الطرف: فواتير البيع والمنصرف عليه، والشراء والمقبوض له
 o.bal=p=>Math.round((o.rows('Transactions').filter(t=>t.Party===p).reduce((s,t)=>s+(t.Type==='بيع'?1:-1)*(t.Total-t.Paid),0)+o.rows('Payments').filter(t=>t.Party===p).reduce((s,t)=>s+(t.Type==='صرف'?1:-1)*t.Amount,0)+(Number((o.rows('Parties').find(x=>x.Name===p)||{}).Opening_Balance)||0))*100)/100;
 return o;};
const A=mk(),X=mk();
const cu=A.c('saveMaterial',{Name:'نحاس',Unit:'كجم',Buy_Price:300,Sell_Price:350,Category:'معادن',Packages:[{Name:'شيكارة',Factor:25}]}).id;
const fe=A.c('saveMaterial',{Name:'حديد',Unit:'كجم',Buy_Price:15,Sell_Price:18}).id;
A.c('saveInvoice',{Type:'شراء',Party:'مورد',lines:[{Material_ID:cu,Qty:100,Unit_Price:300},{Material_ID:fe,Qty:3000,Unit_Price:15}]});
// الشركة التانية عندها الحديد بالطن
const feT=X.c('saveMaterial',{Name:'حديد',Unit:'طن',Buy_Price:14000,Sell_Price:0}).id;

// ---------- بضاعة: 40 كجم نحاس بالتكلفة، وصلت 39.5 ----------
const goods=(over)=>Object.assign({ID:'IC-250101000000-1000',Kind:'goods',Date:'2025-01-10T12:00:00.000Z',Notes:'أول نقلة'},over);
const out={Side:'out',Peer_ID:'cX',Peer_Name:'شركة الفرع',Warehouse_ID:'WH-MAIN',lines:[{Material_ID:cu,Qty:40,Rec_Qty:39.5,Total:12000}]};
const inn={Side:'in',Peer_ID:'cA',Peer_Name:'شركة الأم',Warehouse_ID:'WH-MAIN',lines:[{Name:'نحاس',Unit:'كجم',Category:'معادن',Buy_Price:300,Sell_Price:350,Packages:[{Name:'شيكارة',Factor:25}],Qty:40,Rec_Qty:39.5,Total:12000}]};
const r1=A.c('saveInterCompany',goods(out)),r2=X.c('saveInterCompany',goods(inn));
eq('both sides saved',[r1.success,r2.success,r1.amount,r2.amount],[true,true,12000,12000]);
eq('sender stock: full weight left',[A.st(cu),X.st(X.mat('نحاس').ID)],[60,39.5]);
eq('material created on receiver with details',[X.mat('نحاس').Category,X.mat('نحاس').Sell_Price,JSON.parse(X.mat('نحاس').Packages)[0].Name],['معادن',350,'شيكارة']);
eq('receiver cost carries the full value',Math.round(X.mat('نحاس').Avg_Cost*39.5*100)/100,12000);
eq('receiver keeps its own buy price',X.mat('نحاس').Buy_Price,300);
eq('balances mirror each other',[A.bal('شركة الفرع'),X.bal('شركة الأم')],[12000,-12000]);
eq('party linked to company',[A.rows('Parties').find(p=>p.Name==='شركة الفرع').Company_ID,X.rows('Parties').find(p=>p.Name==='شركة الأم').Company_ID],['cX','cA']);
eq('sale at cost has no profit',A.rows('Transactions').filter(t=>t.Party==='شركة الفرع').map(t=>[t.Total,t.Cost_Total]),[[12000,12000]]);
eq('link rows',[A.rows('InterCompany').map(r=>[r.ID,r.Dir,r.Kind,r.Amount]),X.rows('InterCompany').map(r=>[r.ID,r.Dir,r.Kind,r.Amount])],[[['IC-250101000000-1000','صادر','بضاعة',12000]],[['IC-250101000000-1000','وارد','بضاعة',12000]]]);

// ---------- إعادة الإرسال ما بتكررش ----------
eq('resend is a no-op',[A.c('saveInterCompany',goods(out)).duplicate,A.st(cu),A.rows('InterCompany').length],[true,60,1]);

// ---------- وحدات مختلفة: 1500 كجم = 1.5 طن بنفس القيمة ----------
const g2={ID:'IC-250102000000-1001',Kind:'goods',Date:'2025-01-11T12:00:00.000Z'};
const u1=A.c('saveInterCompany',Object.assign({},g2,{Side:'out',Peer_ID:'cX',Peer_Name:'شركة الفرع',lines:[{Material_ID:fe,Qty:1500,Total:25000.55}]}));
const u2=X.c('saveInterCompany',Object.assign({},g2,{Side:'in',Peer_ID:'cA',Peer_Name:'شركة الأم',lines:[{Material_ID:feT,Qty:1.5,Total:25000.55}]}));
eq('different units keep the same value',[u1.success,u2.success,u1.amount,u2.amount,X.st(feT)],[true,true,25000.55,25000.55,1.5]);
eq('balances still mirror',[A.bal('شركة الفرع'),X.bal('شركة الأم')],[37000.55,-37000.55]);

// ---------- فلوس ----------
const cash={ID:'IC-250103000000-1002',Kind:'cash',Amount:7000,Date:'2025-01-12T12:00:00.000Z'};
eq('cash back from branch',[X.c('saveInterCompany',Object.assign({},cash,{Side:'out',Peer_ID:'cA',Peer_Name:'شركة الأم',Cashbox_ID:'CB-GENERAL'})).success,A.c('saveInterCompany',Object.assign({},cash,{Side:'in',Peer_ID:'cX',Peer_Name:'شركة الفرع',Cashbox_ID:'CB-GENERAL'})).success],[true,true]);
eq('cash vouchers',[X.rows('Payments').map(p=>[p.Type,p.Party,p.Amount]),A.rows('Payments').map(p=>[p.Type,p.Party,p.Amount])],[[['صرف','شركة الأم',7000]],[['قبض','شركة الفرع',7000]]]);
eq('balances after cash',[A.bal('شركة الفرع'),X.bal('شركة الأم')],[30000.55,-30000.55]);

// ---------- الحركات المربوطة محمية ----------
const inv=A.rows('InterCompany')[0].Ref_ID,pay=A.rows('InterCompany').find(r=>r.Kind==='فلوس').Ref_ID;
const G='دي حركة بين شركتين';
eq('linked invoice/payment are protected',[A.c('deleteInvoice',{id:inv}),A.c('deleteTransaction',{id:inv+'-1'}),A.c('saveInvoice',{ID:inv,Type:'بيع',Party:'x',lines:[{Material_ID:cu,Qty:1,Unit_Price:1}]}),A.c('deletePayment',{id:pay}),A.c('savePayment',{ID:pay,Party:'x',Type:'قبض',Amount:1})].map(r=>r.success===false&&String(r.error).startsWith(G)),[true,true,true,true,true]);
eq('linked party cannot be deleted',/شركة شقيقة/.test(A.c('deleteParty',{id:A.rows('Parties').find(p=>p.Company_ID==='cX').ID}).error),true);

// ---------- تعديل ----------
const e1=A.c('saveInterCompany',goods(Object.assign({Edit:true},out,{lines:[{Material_ID:cu,Qty:50,Total:15000}]}))),e2=X.c('saveInterCompany',goods(Object.assign({Edit:true},inn,{lines:[{Name:'نحاس',Qty:50,Total:15000}]})));
eq('edit both sides',[e1.success,e2.success,A.st(cu),X.st(X.mat('نحاس').ID),A.bal('شركة الفرع'),X.bal('شركة الأم')],[true,true,50,50,33000.55,-33000.55]);
eq('edit keeps the same documents',[A.rows('InterCompany')[0].Ref_ID===inv,A.rows('InterCompany')[0].Amount,A.rows('InterCompany').length],[true,15000,3]);
eq('cannot switch company on edit',/مينفعش تغيّر الشركة/.test(A.c('saveInterCompany',goods(Object.assign({Edit:true},out,{Peer_ID:'zz'}))).error),true);
eq('failed edit leaves everything as is',[A.c('saveInterCompany',goods(Object.assign({Edit:true},out,{lines:[{Material_ID:cu,Qty:5000,Total:1}]}))).success,A.st(cu),A.bal('شركة الفرع')],[false,50,33000.55]);

// ---------- أخطاء ----------
const bad=(d)=>A.c('saveInterCompany',Object.assign({ID:'IC-250109000000-1',Kind:'goods',Side:'out',Peer_ID:'cX',Peer_Name:'شركة الفرع',lines:[{Material_ID:cu,Qty:1,Total:1}]},d)).error||'';
eq('validation',[/غير صالح/.test(bad({ID:'x'})),/اختر الشركة/.test(bad({Peer_ID:''})),/أضف صنف/.test(bad({lines:[]})),/المستلمة/.test(bad({lines:[{Material_ID:cu,Qty:1,Rec_Qty:2,Total:1}]})),/المتاح من/.test(bad({lines:[{Material_ID:cu,Qty:999,Total:1}]})),/أدخل المبلغ/.test(bad({Kind:'cash',Amount:0}))],[true,true,true,true,true,true]);
eq('bad attempts left no trace',A.rows('InterCompany').length,3);
eq('zero value transfer allowed',A.c('saveInterCompany',{ID:'IC-250109000000-2',Kind:'goods',Side:'out',Peer_ID:'cX',Peer_Name:'شركة الفرع',lines:[{Material_ID:cu,Qty:1,Total:0}]}).success,true);

// ---------- حذف ----------
eq('delete goods',[A.c('deleteInterCompany',{id:'IC-250109000000-2'}).success,A.c('deleteInterCompany',{id:'IC-250101000000-1000'}).success,X.c('deleteInterCompany',{id:'IC-250101000000-1000'}).success,A.st(cu),X.st(X.mat('نحاس').ID)],[true,true,true,100,0]);
eq('delete again is a no-op',A.c('deleteInterCompany',{id:'IC-250101000000-1000'}).duplicate,true);
eq('delete cash',[A.c('deleteInterCompany',{id:'IC-250103000000-1002'}).success,X.c('deleteInterCompany',{id:'IC-250103000000-1002'}).success,A.rows('Payments').length,X.rows('Payments').length],[true,true,0,0]);
eq('balances after delete',[A.bal('شركة الفرع'),X.bal('شركة الأم')],[25000.55,-25000.55]);
eq('receiver goods already sold → delete refused',(()=>{X.c('saveInvoice',{Type:'بيع',Party:'عميل',lines:[{Material_ID:feT,Qty:1,Unit_Price:20000}]});const r=X.c('deleteInterCompany',{id:'IC-250102000000-1001'});return[r.success,/بالسالب/.test(r.error)];})(),[false,true]);

// ---------- ربط بحساب موجود ----------
const Y=mk();const p0=Y.c('saveParty',{Name:'مصنع الوالد',Kind:'مورد',Opening_Balance:-500}).id;
eq('link existing party',Y.c('linkCompanyParty',{Peer_ID:'cA',Party_ID:p0}).success,true);
Y.c('saveInterCompany',{ID:'IC-250110000000-5',Kind:'cash',Side:'in',Peer_ID:'cA',Peer_Name:'شركة الأم',Amount:100});
eq('transfer uses the linked party',[Y.rows('Payments')[0].Party,Y.rows('Parties').length],['مصنع الوالد',1]);
eq('link locked once used',/مينفعش الربط/.test(Y.c('linkCompanyParty',{Peer_ID:'cA'}).error),true);
eq('rename keeps the link',[Y.c('saveParty',{ID:p0,Name:'الوالد للمعادن',Kind:'مورد'}).success,Y.c('saveInterCompany',{ID:'IC-250110000000-6',Kind:'cash',Side:'in',Peer_ID:'cA',Peer_Name:'شركة الأم',Amount:50}).party],[true,'الوالد للمعادن']);

// ---------- الصلاحيات والموافقات وقفل الفترة ----------
A.c('addUser',{username:'emp',password:'1234',role:'worker'});const TE=A.B.call('login',{username:'emp',password:'1234'}).token;
eq('worker blocked',A.B.call('saveInterCompany',Object.assign({},cash,{ID:'IC-1',Side:'out',Peer_ID:'cX'}),TE).error,'هذه العملية متاحة للمدير فقط');
eq('worker does not see group transfers',A.B.call('getAllData',{},TE).InterCompany,[]);
A.c('addUser',{username:'mgr',password:'1234',role:'admin'});const TM=A.B.call('login',{username:'mgr',password:'1234'}).token;
A.c('saveSetting',{key:'Owner_User',value:'admin'});A.c('saveSetting',{key:'Approval_On',value:'نعم'});
eq('approvals: only the owner transfers between companies',[/صاحب الشركة/.test(A.B.call('saveInterCompany',Object.assign({},cash,{ID:'IC-2',Side:'out',Peer_ID:'cX',Peer_Name:'شركة الفرع'}),TM).error),A.rows('Approvals').length],[true,0]);
A.c('saveSetting',{key:'Lock_Date',value:'2025-02-01'});
eq('locked period',/مقفولة/.test(A.c('saveInterCompany',Object.assign({},cash,{ID:'IC-3',Side:'out',Peer_ID:'cX',Peer_Name:'شركة الفرع'})).error),true);
eq('locked period delete',/مقفولة/.test(A.c('deleteInterCompany',{id:'IC-250102000000-1001'}).error),true);
A.c('saveSetting',{key:'Lock_Date',value:''});

// ---------- إقفال الفترة: الرصيد بيتنقل للافتتاحي والتحويلات القديمة بتتشال ----------
const code=A.c('requestCode',{purpose:'close'}).code;
eq('close period',A.c('closePeriod',{code,cutoff:'2025-06-01T00:00:00.000Z'}).success,true);
eq('balance carried over, old links gone',[A.bal('شركة الفرع'),A.rows('InterCompany').length],[25000.55,0]);

// ---------- نسخ بيانات أساسية لشركة جديدة ----------
const N=mk();const mats=A.rows('Materials').map(m=>Object.assign({},m,{Packages:m.Packages?JSON.parse(m.Packages):[]}));
const im=N.c('importMaster',{materials:mats,parties:A.rows('Parties').filter(p=>!p.Company_ID),settings:{Tax_On:'نعم',Tax_Rate:14,Owner_User:'x'}});
eq('import master',[im.materials,im.parties,im.settings,N.rows('Materials').map(m=>m.Stock)],[2,1,2,[0,0]]);
eq('import never touches security settings',N.rows('Settings').some(s=>s.Key==='Owner_User'),false);
eq('import again adds nothing',(r=>[r.materials,r.updated,r.parties])(N.c('importMaster',{materials:mats,parties:[{Name:'مورد'}]})),[0,0,0]);
eq('import prices updates same names',(r=>[r.updated,N.mat('نحاس').Sell_Price,N.rows('Prices').length])(N.c('importMaster',{prices:true,materials:[Object.assign({},mats[0],{Sell_Price:400}),mats[1]]})),[1,400,3]);
eq('import skips price when unit differs',X.c('importMaster',{prices:true,materials:[Object.assign({},mats[1],{Sell_Price:99})]}).updated,0);

// ---------- مستخدم بنفس كلمة المرور في شركة تانية (نفس الجهاز) ----------
const hash=A.rows('Users').find(u=>u.Username==='emp').Password_Hash;
eq('add user by hash',[N.c('addUser',{username:'emp',hash,role:'viewer'}).success,N.B.call('login',{username:'emp',password:'1234'}).user.role],[true,'viewer']);
eq('bad hash refused',N.c('addUser',{username:'z',hash:'abc'}).success,false);

// ---------- تغيير اسم عميل عليه ضريبة ----------
const cust=N.c('saveParty',{Name:'عميل ضريبي',Kind:'عميل'}).id;N.c('saveInvoice',{Type:'شراء',Party:'مورد',lines:[{Material_ID:N.mat('حديد').ID,Qty:10,Unit_Price:10}]});
N.c('saveInvoice',{Type:'بيع',Party:'عميل ضريبي',Tax_Rate:14,Paid:0,lines:[{Material_ID:N.mat('حديد').ID,Qty:1,Unit_Price:100}]});
N.c('saveParty',{ID:cust,Name:'اسم جديد',Kind:'عميل'});
eq('rename carries tax rows',N.rows('Taxes').map(t=>t.Party),['اسم جديد']);
// ---------- رقم الشركة اتغيّر بعد استرجاع نسختها في شركة جديدة ----------
const G1=mk(),set=(o,k)=>(o.rows('Settings').find(z=>z.Key===k)||{}).Value||'';
G1.c('saveInterCompany',{ID:'IC-250111000000-1',Kind:'cash',Side:'in',Own_ID:'g1',Peer_ID:'old',Peer_Name:'الفرع',Amount:500});
eq('company remembers its own id',[set(G1,'Company_ID'),set(G1,'Company_Was')],['g1','']);
eq('peer moved: transfers and party follow',[G1.c('relinkCompany',{Own_ID:'g1',map:{old:'new'}}).moved,G1.rows('InterCompany')[0].Peer_ID,G1.rows('Parties').filter(z=>z.Company_ID).map(z=>[z.Name,z.Company_ID]),set(G1,'Company_Was')],[1,'new',[['الفرع','new']],'']);
G1.c('relinkCompany',{Own_ID:'g2'});G1.c('relinkCompany',{Own_ID:'g3'});G1.c('relinkCompany',{Own_ID:'g3'});
eq('own id moved: old ids kept',[set(G1,'Company_ID'),set(G1,'Company_Was')],['g3','g1,g2']);
eq('new transfers use the same party',[G1.c('saveInterCompany',{ID:'IC-250111000000-2',Kind:'cash',Side:'in',Own_ID:'g3',Peer_ID:'new',Peer_Name:'الفرع',Amount:20}).party,G1.rows('Parties').filter(z=>z.Company_ID).length],['الفرع',1]);
eq('ids are never copied to another company',(()=>{const Z=mk();Z.c('importMaster',{materials:[],parties:[],settings:{Company_ID:'g3',Company_Was:'g1',Tax_On:'نعم'},prices:true});return [set(Z,'Company_ID'),set(Z,'Company_Was'),set(Z,'Tax_On')];})(),['','','نعم']);

console.log('\n'+ok+' passed, '+fail+' failed');process.exit(fail?1:0);
