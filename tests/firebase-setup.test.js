// مشروع Firebase لسه متظبطش: التطبيق بيقول الخطوة الناقصة بالظبط (قواعد الأمان، تسجيل الدخول) ورابط صفحتها في المشروع،
// وزرار «نسخ القواعد» بينسخ القواعد الصح، وبعد ما الخطوة تتعمل بيكمّل عادي من غير ما اللي اتكتب يضيع
const {chromium}=require('playwright'),fs=require('fs'),path=require('path');const P='demo-k',PORT=5403;
const CFG={apiKey:'demo-key',projectId:P,authDomain:P+'.firebaseapp.com',emulator:{firestore:'127.0.0.1:8085',auth:'http://127.0.0.1:9099'}};
let ok=0,fail=0;const eq=(n,a,b)=>{const p=JSON.stringify(a)===JSON.stringify(b);p?ok++:fail++;console.log((p?'✓ ':'✗ ')+n+(p?'':'  got='+JSON.stringify(a)+' want='+JSON.stringify(b)));};
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),wait=async(fn,ms=12000)=>{const t=Date.now();while(Date.now()-t<ms){if(await fn().catch(()=>false))return true;await sleep(150);}return false;};
// زي زرار Publish في صفحة القواعد
const publish=txt=>fetch('http://127.0.0.1:8085/emulator/v1/projects/'+P+':securityRules',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({rules:{files:[{name:'security.rules',content:txt}]}})}).then(r=>r.status);
const REAL=fs.readFileSync(path.join(__dirname,'..','firestore.rules'),'utf8');
// قواعد المشروع الجديد في production mode
const LOCKED="rules_version = '2';\nservice cloud.firestore {\n  match /databases/{database}/documents {\n    match /{document=**} {\n      allow read, write: if false;\n    }\n  }\n}\n";
(async()=>{const srv=await require('./helpers/server')(5403);const b=await chromium.launch();
const dev=async()=>{const ctx=await b.newContext({viewport:{width:390,height:844},permissions:['clipboard-read','clipboard-write']});
 // المحاكي بس: إعدادات المشروع الحقيقي بتتلغي
 await ctx.addInitScript(c=>{window.DAFTRY_CONFIG={firebase:null};if(!localStorage.getItem('daftry_fb_config'))localStorage.setItem('daftry_fb_config',c);},JSON.stringify(CFG));
 const p=await ctx.newPage();p.errs=[];p.on('pageerror',e=>p.errs.push(e.message));p.on('console',m=>{if(m.type()==='warning'&&/Alpine/.test(m.text()))p.errs.push(m.text().slice(0,300));});
 p.app=(fn,...a)=>p.evaluate(([f,a])=>{const x=document.body._x_dataStack[0];return new Function('x','a','return ('+f+')(x,...a)')(x,a)},[fn.toString(),a]);
 p.open=async()=>{await p.goto('http://127.0.0.1:'+PORT+'/index.html');await p.waitForFunction(()=>document.body._x_dataStack&&document.body._x_dataStack[0],null,{timeout:20000});};
 p.card=()=>p.locator('.fb-need:visible');
 p.link=()=>p.card().locator('a').getAttribute('href');
 await p.open();return p;};
const con='https://console.firebase.google.com/project/'+P+'/';

// ---------- القواعد لسه متنشرتش ----------
eq('project starts locked',await publish(LOCKED),200);
const A=await dev();
eq('says the rules step is missing',await wait(async()=>/قواعد الأمان/.test(await A.card().innerText())),true);
eq('not a connection problem',await A.getByText('تعذر الاتصال').count(),0);
eq('opens the rules page of this project',await A.link(),con+'firestore/rules');
await A.getByRole('button',{name:'نسخ القواعد'}).click();await wait(()=>A.app(x=>/اتنسخت/.test(x.toast.message)));
const copied=await A.evaluate(()=>navigator.clipboard.readText());
eq('copies the real rules',copied===REAL,true);
await A.getByRole('button',{name:'إعادة المحاولة'}).click();
eq('still missing until published',await wait(async()=>(await A.app(x=>x.boot))==='error'&&/قواعد الأمان/.test(await A.card().innerText())),true);
eq('published',await publish(copied),200);
await A.getByRole('button',{name:'إعادة المحاولة'}).click();
eq('goes on to the first company',await wait(()=>A.app(x=>x.boot==='setup'&&x.wizard.show&&x.wizard.mode==='cloud'&&!x.fbWhy)),true);

// ---------- Authentication لسه متفعّلش ----------
const w=A.locator('div[x-show="wizard.show"]'),go=w.getByRole('button',{name:'إنشاء الشركة'});
let why='CONFIGURATION_NOT_FOUND';
await A.route(/accounts:signUp/,r=>r.request().method()==='OPTIONS'?r.continue():r.fulfill({status:400,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({error:{code:400,message:why,errors:[{message:why,domain:'global',reason:'invalid'}]}})}));
await w.locator('input[x-model="wizard.name"]').fill('شركتي');await w.locator('input[x-model="wizard.adminUser"]').fill('sindbad');await w.locator('input[x-model="wizard.pass"]').fill('secret1');await w.locator('input[x-model="wizard.pass2"]').fill('secret1');
await go.click();
eq('says sign-in is not enabled (Get started not pressed)',await wait(async()=>/Email\/Password/.test(await w.locator('.fb-need').innerText())),true);
eq('opens the sign-in page of this project',await w.locator('.fb-need a').getAttribute('href'),con+'authentication/providers');
eq('no copy button for this step',await w.getByRole('button',{name:'نسخ القواعد'}).isVisible(),false);
eq('typed data stays',await A.app(x=>[x.wizard.name,x.wizard.pass,x.loading]),['شركتي','secret1',false]);
why='OPERATION_NOT_ALLOWED : The given sign-in provider is disabled for this Firebase project.';
await go.click();await A.waitForTimeout(400);
eq('same step when Email/Password is off',await wait(async()=>(await A.app(x=>x.fbWhy))==='auth'&&await w.locator('.fb-need').isVisible()),true);
await A.unroute(/accounts:signUp/);
await go.click();
eq('company created after enabling it',await wait(()=>A.app(x=>x.isLoggedIn&&x.isCloud&&x.isAdmin&&x.data.Settings.length>0&&x.company.name)),true);
eq('step card is gone',await A.locator('.fb-need').count(),0);
eq('system owner',await A.app(x=>x.isSystemOwner),true);
eq('no page errors',A.errs,[]);

// ---------- مشكلة نت عادية: مش خطوة ناقصة، والشركات اللي على الجهاز بتفتح ----------
const B=await dev();await wait(()=>B.app(x=>x.boot==='login'));
await B.app(async x=>{x.openWizard('offline');Object.assign(x.wizard,{name:'محلية',pass:'1234',pass2:'1234'});await x.createOffline();});
await wait(()=>B.app(x=>x.isLoggedIn));
await B.app(x=>{const m=DaftryCloud.main;DaftryCloud.main=()=>Promise.reject(Object.assign(new Error('x'),{code:'unavailable'}));x.logout();x.company=null;x.retryBoot();window.__m=m;});
eq('connection message',await wait(async()=>(await B.app(x=>x.boot))==='error'&&await B.getByText('تعذر الاتصال').isVisible()),true);
eq('no setup step',await B.locator('.fb-need').count(),0);
eq('company on this device can still be opened',await B.locator('.lg-co:visible').allInnerTexts().then(l=>l.map(s=>s.replace(/\s+/g,' ').trim().replace(/^\S+ /,''))),['محلية']);
eq('no page errors on the second device',B.errs,[]);
await b.close();srv.close();console.log(ok+' passed, '+fail+' failed');process.exit(fail?1:0);})().catch(e=>{console.error(e);process.exit(1);});
