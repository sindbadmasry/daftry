// نسيت كلمة المرور (بريد الاستعادة، المدير للعامل، صاحب النظام للعميل) ولوحة المالك من الشاشة
const {chromium}=require('playwright');const P='demo-k',PORT=5407,AU='http://127.0.0.1:9099';
const CFG={apiKey:'demo-key',projectId:P,authDomain:P+'.firebaseapp.com',emulator:{firestore:'127.0.0.1:8085',auth:AU}};
let ok=0,fail=0;const eq=(n,a,b)=>{const p=JSON.stringify(a)===JSON.stringify(b);p?ok++:fail++;console.log((p?'✓ ':'✗ ')+n+(p?'':'  got='+JSON.stringify(a)+' want='+JSON.stringify(b)));};
const wait=async(fn,ms=12000)=>{const t=Date.now();while(Date.now()-t<ms){if(await fn().catch(()=>false))return true;await new Promise(r=>setTimeout(r,150));}return false;};
const mails=()=>fetch(AU+'/emulator/v1/projects/'+P+'/oobCodes').then(r=>r.json()).then(r=>r.oobCodes||[]);
(async()=>{const srv=await require('./helpers/server')(5407);const b=await chromium.launch();
const dev=async(vp)=>{const ctx=await b.newContext({viewport:vp||{width:390,height:844},deviceScaleFactor:process.env.SHOT?2:1});
 // المحاكي بس: إعدادات المشروع الحقيقي بتتلغي
 await ctx.addInitScript(c=>{window.DAFTRY_CONFIG={firebase:null};localStorage.setItem('daftry_fb_config',c);window.open=u=>{window.__open=u;};},JSON.stringify(CFG));
 const p=await ctx.newPage();p.errs=[];p.on('pageerror',e=>p.errs.push(e.message));p.on('console',m=>{if(m.type()==='warning'&&/Alpine/.test(m.text()))p.errs.push(m.text().slice(0,300));});
 p.app=(fn,...a)=>p.evaluate(([f,a])=>{const x=document.body._x_dataStack[0];return new Function('x','a','return ('+f+')(x,...a)')(x,a)},[fn.toString(),a]);
 await p.goto('http://127.0.0.1:'+PORT+'/index.html');await p.waitForFunction(()=>document.body._x_dataStack&&document.body._x_dataStack[0]&&document.body._x_dataStack[0].boot!=='loading',null,{timeout:20000});
 p.shot=async n=>{if(process.env.SHOT){await p.waitForTimeout(500);await p.screenshot({path:process.env.SHOT+'/'+n+'.png'});}};
 p.ok=()=>wait(()=>p.app(x=>x.isLoggedIn&&x.isCloud&&x.data.Settings.length>0&&!x.loading));
 p.sign=async(u,w)=>{await p.app(x=>{x.toast.message='';});await p.fill('input[placeholder="اسم المستخدم"] >> visible=true',u);await p.fill('input[placeholder="كلمة المرور"] >> visible=true',w);await p.click('button:text-is("دخول")');await wait(()=>p.app(x=>!x.loading&&(x.isLoggedIn||x.boot==='none'||!!x.toast.message)));return p.app(x=>x.isLoggedIn);};
 p.make=async(n,u,w,m)=>{await p.app(async(x,n,u,w,m)=>{x.openWizard('cloud');Object.assign(x.wizard,{name:n,adminUser:u,pass:w,pass2:w,mail:m||'',own:false,from:''});await x.createCloud();},n,u,w,m);return p.ok();};
 return p;};
const A=await dev({width:1280,height:850});eq('owner company',await A.make('شركة المالك','boss','secret1'),true);
const C=await dev();await wait(()=>C.app(x=>x.boot==='login'));
eq('bad mail refused before anything is created',await C.app(async x=>{x.openWizard('cloud');Object.assign(x.wizard,{name:'ز',adminUser:'zaid',pass:'zaid12',pass2:'zaid12',mail:'zaid@'});await x.createCloud();return [x.isLoggedIn,/البريد/.test(x.toast.message)];}),[false,true]);
eq('customer signs up with a mail',await C.make('خردة زيد','zaid','zaid12','Zaid@Gmail.com'),true);
eq('mail is saved for him',await C.app(()=>DaftryCloud.myMail()),'zaid@gmail.com');
const D=await dev();eq('mail cannot be used twice, and no half account is left',[await D.make('تانية','sami','sami12','zaid@gmail.com').then(()=>D.app(x=>x.isLoggedIn)),await D.make('معادن سامي','sami','sami12')],[false,true]);
eq('the public name record does not show the mail',await D.evaluate(()=>firebase.app('daftry').firestore().doc('names/zaid').get().then(d=>[Object.keys(d.data()),/gmail/.test(JSON.stringify(d.data()))])),[['email'],false]);
eq('others cannot read or change his recovery',await D.evaluate(async()=>{const db=firebase.app('daftry').firestore(),u=firebase.app('daftry').auth().currentUser.uid,t=f=>f().then(()=>'ok',e=>e.code);return [await t(()=>db.doc('accounts/zaid').get()),await t(()=>db.doc('accounts/zaid').update({rec:u})),await t(()=>db.doc('recover/'+u).set({key:'zaid'})),await t(()=>db.doc('accounts/sami').update({home:'x',rec:u}))];}),Array(4).fill('permission-denied'));

// ---------- العميل نسي كلمة المرور ----------
const Z=await dev();await wait(()=>Z.app(x=>x.boot==='login'));await Z.shot('r1');
await Z.click('button:text-is("نسيت كلمة المرور؟")');await Z.fill('.o-dlg input[type=email] >> visible=true','zaid@gmail.com');await Z.shot('r2');await Z.click('button:text-is("ابعتلي رسالة")');
eq('told what to do next',await wait(()=>Z.app(x=>x.fgW.sent)),true);
const m1=(await mails()).filter(m=>m.requestType==='PASSWORD_RESET'&&m.email==='zaid@gmail.com');eq('mail was sent',m1.length,1);
eq('unknown mail gives the same answer',await Z.app(()=>DaftryCloud.forgot('nobody@gmail.com').then(()=>'ok',e=>e.message)),'ok');
await fetch(m1[0].oobLink+'&newPassword=fresh99');
await Z.click('button:text-is("تمام")');
eq('enters with the mail and the new password',[await Z.sign('zaid@gmail.com','fresh99'),await Z.app(x=>[x.user.username,x.company.name])],[true,['zaid','خردة زيد']]);
eq('old device is signed out',await wait(()=>C.app(x=>!x.isLoggedIn&&x.boot==='login')),true);
eq('old password stops, user name works with the new one',[await C.sign('zaid','zaid12'),await C.sign('zaid','fresh99')],[false,true]);
const Y=await dev();await wait(()=>Y.app(x=>x.boot==='login'));
eq('the mail password works once only',await Y.sign('zaid@gmail.com','fresh99'),false);

// ---------- يسجّل البريد بعدين من الإعدادات ----------
eq('wrong current password refused',await D.app(()=>DaftryCloud.setMail('sami@gmail.com','nope12').then(()=>'ok',e=>e.message)),'كلمة المرور الحالية غير صحيحة');
await D.app(x=>{x.go('settings');});await D.locator('.st-row:has-text("بريد استعادة")').click();
await D.fill('input[x-model="mailW.mail"]','sami@gmail.com');await D.fill('input[x-model="mailW.pass"]','sami12');await D.click('button:text-is("تسجيل البريد")');
eq('saved from settings',await wait(()=>D.app(x=>x.mailW.cur==='sami@gmail.com')),true);
await D.app(()=>DaftryCloud.setMail('sami2@gmail.com','sami12'));eq('changed',await D.app(()=>DaftryCloud.myMail()),'sami2@gmail.com');
await D.app(()=>DaftryCloud.forgot('sami@gmail.com'));const m0=(await mails()).filter(m=>m.email==='sami@gmail.com').pop();await fetch(m0.oobLink+'&newPassword=stolen1');
eq('replaced mail no longer opens the account',await Y.sign('sami@gmail.com','stolen1'),false);

// ---------- العامل: مدير شركته ----------
eq('worker added',await D.app(x=>x.callApi('addUser',{username:'mona',password:'mona12',role:'worker'}).then(r=>r.success)),true);
eq('manager gives the worker a new password',await D.app(x=>x.callApi('updateUser',{username:'mona',password:'mona77',role:'worker'}).then(r=>r.success)),true);
eq('worker enters with it',[await Y.sign('mona','mona12'),await Y.sign('mona','mona77')],[false,true]);

// ---------- لوحة المالك ----------
eq('dashboard app only for the owner',[await A.app(x=>DO.apps.find(a=>a.id==='owner').show(x)),await D.app(x=>DO.apps.find(a=>a.id==='owner').show(x))],[true,false]);
await A.app(x=>DO.apps.find(a=>a.id==='owner').run(x));await wait(()=>A.app(x=>(x.sysCos||[]).length===3));
eq('all companies with activity',await A.app(x=>[x.sysKpis.map(k=>k.n),x.sysCos.every(c=>!!c.last&&c.ops>0)]),[[3,3,0,0],true]);
eq('owner reminded to save a mail',await A.locator('.sys .grp-warn').isVisible(),true);
await A.fill('.sys-ph','01001234567');await A.locator('.co-sys button:text-is("حفظ")').click();await wait(()=>A.app(x=>x.support==='01001234567'));
await A.shot('r3');
await A.fill('.sys-q input','sami');eq('search by owner',await A.locator('.sys-n b').allInnerTexts(),['معادن سامي']);
await A.locator('.sys-b button:has-text("كلمة المرور")').click();await A.fill('input[x-model="rstW.pass"]','given88');await A.locator('button:text-is("غيّر كلمة المرور")').click();
eq('owner reset a customer password',await wait(()=>A.app(x=>x.rstW.done)),true);await A.shot('r4');await A.locator('.o-dlg:visible button:text-is("تمام")').click();
eq('customer out, enters with the given one',[await wait(()=>D.app(x=>!x.isLoggedIn)),await D.sign('sami','given88')],[true,true]);
eq('customer cannot reset others',await D.app(()=>DaftryCloud.ownerReset('zaid','hijack1').then(()=>'ok',e=>e.message)),'مفيش حساب بالاسم ده');
await A.locator('.sys-b button:has-text("إيقاف")').click();await A.locator('div[x-show="confirmBox.show"] button.bg-rose-600').click();
eq('stopped from the dashboard',[await wait(()=>D.app(x=>x.boot==='none')),await A.app(x=>x.sysKpis[2].n)],[true,1]);
await wait(()=>D.app(x=>!!x.support));await D.getByRole('button',{name:'كلّم الدعم'}).first().click();
eq('stopped customer reaches support',await D.evaluate(()=>/wa\.me\/201001234567/.test(window.__open)),true);
await A.locator('.sys-b button:has-text("تشغيل")').click();eq('started again by itself',await D.ok(),true);
const M=await dev();await M.sign('boss','secret1');await M.ok();await M.app(x=>x.openOwner());await wait(()=>M.app(x=>(x.sysCos||[]).length===3));await M.shot('r5');
eq('no sideways scroll on the phone',await M.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
eq('no page errors',[A,C,D,Z,Y,M].map(p=>p.errs),Array(6).fill([]));
await b.close();srv.close();console.log(ok+' passed, '+fail+' failed');process.exit(fail?1:0);})().catch(e=>{console.error(e);process.exit(1);});
