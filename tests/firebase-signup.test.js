// نظام لعملاء كتير: صاحب النظام يعمل أول شركة، وبعده كل عميل يفتح نفس الرابط ويعمل حسابه وشركته بنفسه من الشاشة،
// ومايشوفش غير شركته، وصاحب النظام يوقفها ويقفل التسجيل
const {chromium}=require('playwright');const P='demo-k',PORT=5406;
const CFG={apiKey:'demo-key',projectId:P,authDomain:P+'.firebaseapp.com',emulator:{firestore:'127.0.0.1:8085',auth:'http://127.0.0.1:9099'}};
let ok=0,fail=0;const eq=(n,a,b)=>{const p=JSON.stringify(a)===JSON.stringify(b);p?ok++:fail++;console.log((p?'✓ ':'✗ ')+n+(p?'':'  got='+JSON.stringify(a)+' want='+JSON.stringify(b)));};
const wait=async(fn,ms=12000)=>{const t=Date.now();while(Date.now()-t<ms){if(await fn().catch(()=>false))return true;await new Promise(r=>setTimeout(r,150));}return false;};
(async()=>{const srv=await require('./helpers/server')(5406);const b=await chromium.launch();
const dev=async()=>{const ctx=await b.newContext({viewport:{width:390,height:844}});
 // المحاكي بس: إعدادات المشروع الحقيقي بتتلغي
 await ctx.addInitScript(c=>{window.DAFTRY_CONFIG={firebase:null};localStorage.setItem('daftry_fb_config',c);},JSON.stringify(CFG));
 const p=await ctx.newPage();p.errs=[];p.on('pageerror',e=>p.errs.push(e.message));
 p.app=(fn,...a)=>p.evaluate(([f,a])=>{const x=document.body._x_dataStack[0];return new Function('x','a','return ('+f+')(x,...a)')(x,a)},[fn.toString(),a]);
 await p.goto('http://127.0.0.1:'+PORT+'/index.html');await p.waitForFunction(()=>document.body._x_dataStack&&document.body._x_dataStack[0],null,{timeout:20000});
 p.w=p.locator('div[x-show="wizard.show"]');p.start=p.getByRole('button',{name:'اعمل حساب وشركة جديدة'});
 p.fillIn=async(n,u,pw)=>{for(const [k,v] of [['name',n],['adminUser',u],['pass',pw],['pass2',pw]])await p.w.locator('input[x-model="wizard.'+k+'"]').fill(v);};
 p.go=()=>p.w.getByRole('button',{name:'إنشاء الشركة'}).click();
 p.in=()=>wait(()=>p.app(x=>x.isLoggedIn&&x.isCloud&&x.data.Settings.length>0&&!x.loading));return p;};

const A=await dev();await wait(()=>A.app(x=>x.boot==='setup'&&x.wizard.show));
eq('user name is not filled in for him',await A.w.locator('input[x-model="wizard.adminUser"]').inputValue(),'');
await A.fillIn('شركة صاحب النظام','admin','secret1');await A.go();
eq('first company, system owner, sign-up open',[await A.in(),await A.app(x=>[x.isSystemOwner,x.sysMain.signup])],[true,[true,'open']]);

const C=await dev();await wait(()=>C.app(x=>x.boot==='login'));
eq('customer does not see the owner company name',(await C.locator('.lg-brand h2').innerText()).trim(),'دفتري');
await C.start.click();
eq('wizard title',(await C.w.locator('h3').innerText()).trim(),'حساب وشركة جديدة');
await C.fillIn('خردة زيد','','zaid12');await C.go();
eq('user name is required',await wait(()=>C.app(x=>/اكتب اسم المستخدم/.test(x.toast.message))),true);
await C.fillIn('خردة زيد','admin','zaid12');await C.go();
eq('taken name is explained and nothing is lost',[await wait(()=>C.app(x=>/محجوز/.test(x.toast.message))),await C.app(x=>[x.wizard.show,x.wizard.name,x.isLoggedIn])],[true,[true,'خردة زيد',false]]);
await C.fillIn('خردة زيد','zaid','zaid12');await C.go();
eq('customer company created',[await C.in(),await C.app(x=>[x.company.name,x.isAdmin,x.isSystemOwner,x.companies.map(c=>c.name)])],[true,['خردة زيد',true,false,['خردة زيد']]]);

const D=await dev();await wait(()=>D.app(x=>x.boot==='login'));await D.start.click();await D.fillIn('معادن سامي','sami','sami12');await D.go();
eq('second customer sees only his',[await D.in(),await D.app(x=>x.companies.map(c=>c.name))],[true,['معادن سامي']]);
const ids=await A.app(()=>DaftryCloud.allCompanies().then(l=>Object.fromEntries(l.map(c=>[c.name,c.id]))));
eq('owner sees all names',Object.keys(ids).sort(),['خردة زيد','شركة صاحب النظام','معادن سامي'].sort());
const peek=(p,id)=>p.evaluate(async id=>{const o=[];for(const c of ['store','members'])o.push(await firebase.app('daftry').firestore().collection('companies/'+id+'/'+c).get({source:'server'}).then(()=>'read',e=>e.code));return o;},id);
eq('nobody reads another customer books, not even the owner',[await peek(D,ids['خردة زيد']),await peek(C,ids['شركة صاحب النظام']),await peek(A,ids['خردة زيد'])],Array(3).fill(['permission-denied','permission-denied']));

await A.app((x,id)=>DaftryCloud.updateCompany(id,{blocked:true}),ids['خردة زيد']);
eq('owner stops one customer only',[await wait(()=>C.app(x=>!x.company&&x.boot==='none')),await D.app(x=>x.isLoggedIn)],[true,true]);
await A.app(()=>DaftryCloud.setSignup(false));
const E=await dev();await wait(()=>E.app(x=>x.boot==='login'));
eq('sign-up closed: no button',await E.start.isVisible(),false);
eq('no page errors',[A.errs,C.errs,D.errs,E.errs],[[],[],[],[]]);
if(process.env.SHOT){await A.app(()=>DaftryCloud.setSignup(true));const F=await dev();await wait(()=>F.app(x=>x.boot==='login'));await F.waitForTimeout(500);await F.screenshot({path:process.env.SHOT+'/s1.png'});await F.start.click();await F.waitForTimeout(500);await F.screenshot({path:process.env.SHOT+'/s2.png'});}
await b.close();srv.close();console.log(ok+' passed, '+fail+' failed');process.exit(fail?1:0);})().catch(e=>{console.error(e);process.exit(1);});
