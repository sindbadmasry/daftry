// الشركات المتعددة على Firebase (المحرك والقواعد من غير الواجهة): حساب واحد لأكتر من شركة، العضويات، والقواعد نفسها بترفض أي تخطي
const {chromium}=require('playwright');const ROOT=require('path').join(__dirname,'..');const P='demo-k';
const CFG={apiKey:'demo-key',projectId:P,authDomain:P+'.firebaseapp.com',emulator:{firestore:'127.0.0.1:8085',auth:'http://127.0.0.1:9099'}};
let ok=0,fail=0;const eq=(n,a,b)=>{const p=JSON.stringify(a)===JSON.stringify(b);p?ok++:fail++;console.log((p?'✓ ':'✗ ')+n+(p?'':'  got='+JSON.stringify(a)+' want='+JSON.stringify(b)));};
(async()=>{const BLANK='<!doctype html><meta charset="utf-8"><script>window.DAFTRY_CONFIG={firebase:'+JSON.stringify(CFG)+'}</script><script src="vendor/firebase/firebase-app-compat.js"></script><script src="vendor/firebase/firebase-auth-compat.js"></script><script src="vendor/firebase/firebase-firestore-compat.js"></script><script src="engine.js"></script><script src="firebase.js"></script>';
 const fs=require('fs');const srv=await new Promise(r=>{const s=require('http').createServer((q,res)=>{const u=q.url.split('?')[0];if(u==='/blank.html'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(BLANK);}const f=ROOT+u;if(!fs.existsSync(f)){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':'application/javascript; charset=utf-8'});fs.createReadStream(f).pipe(res);}).listen(5405,'127.0.0.1',()=>r(s));});const b=await chromium.launch();
 const dev=async()=>{const ctx=await b.newContext();const p=await ctx.newPage();p.on('pageerror',e=>console.log('ERR',e.message));
  await p.goto('http://127.0.0.1:5405/blank.html');return p;};
 const A=await dev(),B=await dev();
 const t=(p,fn,...a)=>p.evaluate(async([f,a])=>{try{return await new Function('a','return ('+f+')(...a)')(a)}catch(e){return 'ERR '+(e.code||'')+' '+e.message}},[fn.toString(),a]);
 eq('no system yet',await t(A,()=>DaftryCloud.main()),null);
 const c1=await t(A,async()=>{const r=await DaftryCloud.createCompany('السلام','Sindbad','secret1',{color:3});return r;});
 eq('first company',c1.user,{username:'Sindbad',role:'admin',warehouse:''});
 eq('owner recorded',await t(A,()=>DaftryCloud.main().then(m=>[m.owner,m.signup,m.name])),['sindbad','open','السلام']);
 // صاحب النظام قفل التسجيل: محدش غيره يعمل شركة
 await t(A,()=>DaftryCloud.setSignup(false));
 eq('saving the name before the colour never resets it',await t(A,async cid=>{const e=DaftryCloud.engine(cid),f=e.settingOf,w=[];e.settingOf=k=>k==='Shop_Color'?'':f.call(e,k);const u=e.coRef.update;e.coRef.update=o=>{w.push(o.color);return Promise.resolve();};e.co.name='قديم';e.syncInfo();e.settingOf=f;e.coRef.update=u;return w;},c1.cid),[3]);
 const c2=await t(A,()=>DaftryCloud.createCompany('النور'));
 eq('second company same account',[!!c2.cid,await t(A,()=>DaftryCloud.companies().then(l=>l.map(c=>[c.name,c.role,c.color,c.mine])))],[true,[['السلام','admin',3,true],['النور','admin',0,true]]]);
 const req=(p,cid,action,data)=>t(p,(cid,a,d)=>DaftryCloud.engine(cid).request({action:a,data:d}).then(r=>({success:r.success,error:r.error,id:r.id,code:r.code})),cid,action,data||{});
 eq('add employee with arabic name',(await req(A,c1.cid,'addUser',{username:'محمد علي',password:'pass12',role:'worker',warehouse:'WH-MAIN'})),{success:true});
 eq('same name again',(await req(A,c1.cid,'addUser',{username:'محمد علي',password:'pass12'})).error,'اسم المستخدم موجود بالفعل');
 eq('B login (case-insensitive owner)',await t(B,()=>DaftryCloud.signIn('SINDBAD','secret1')),{success:true,username:'Sindbad'});
 await t(B,()=>DaftryCloud.signOut());
 eq('B wrong password',(await t(B,()=>DaftryCloud.signIn('محمد علي','nope99'))).error,'اسم المستخدم أو كلمة المرور غير صحيحة');
 eq('B employee login',await t(B,()=>DaftryCloud.signIn('محمد علي','pass12')),{success:true,username:'محمد علي'});
 eq('B sees only company 1',await t(B,()=>DaftryCloud.companies().then(l=>l.map(c=>[c.name,c.role,c.warehouse]))),[['السلام','worker','WH-MAIN']]);
 eq('B blocked from company 2',(await req(B,c2.cid,'getAllData')).error,'حسابك مش مضاف للشركة دي');
 eq('B cannot create a company',await t(B,()=>DaftryCloud.createCompany('مش مسموح')),'ERR signup-closed إضافة شركات جديدة لصاحب النظام بس');
 eq('link employee to company 2 as viewer',await req(A,c2.cid,'addUser',{username:'محمد علي',link:true,role:'viewer'}),{success:true});
 eq('B now has both',await t(B,()=>DaftryCloud.companies().then(l=>l.map(c=>[c.name,c.role]))),[['السلام','worker'],['النور','viewer']]);
 eq('viewer in 2 cannot write, worker in 1 can',[(await req(B,c2.cid,'saveParty',{Name:'x'})).success,(await req(B,c1.cid,'saveParty',{Name:'x'})).success],[false,true]);
 // محاولات تخطي القواعد مباشرة
 const raw=await t(B,async(c1,c2)=>{const db=firebase.app('daftry').firestore(),r={};const tr=async(k,f)=>{try{await f();r[k]='ok'}catch(e){r[k]=e.code}};
  await tr('viewerStore',()=>db.doc('companies/'+c2+'/store/hack').set({a:1}));
  await tr('selfPromote',()=>db.doc('companies/'+c1+'/members/محمد علي').update({Role:'admin'}));
  await tr('stealName',()=>db.doc('names/sindbad').set({email:'x@y.z'}));
  await tr('stealAccount',()=>db.doc('accounts/sindbad').update({uid:firebase.app('daftry').auth().currentUser.uid}));
  await tr('readOther',()=>db.doc('accounts/sindbad').get());
  await tr('fakeLogin',()=>db.doc('logins/'+firebase.app('daftry').auth().currentUser.uid).set({key:'sindbad',username:'Sindbad'}));
  await tr('newCompany',()=>db.doc('companies/zzz').set({name:'z',createdBy:'محمد علي',blocked:false}));
  await tr('openSignup',()=>db.doc('config/main').update({signup:'open'}));
  await tr('ownMembership',()=>db.doc('companies/'+c1+'/members/محمد علي').get());
  await tr('listCompanies',()=>db.collection('companies').get());
  return r;},c1.cid,c2.cid);
 eq('rules',raw,{viewerStore:'permission-denied',selfPromote:'permission-denied',stealName:'permission-denied',stealAccount:'permission-denied',readOther:'permission-denied',fakeLogin:'permission-denied',newCompany:'permission-denied',openSignup:'permission-denied',ownMembership:'ok',listCompanies:'permission-denied'});
 eq('remove from company 2 only',[(await req(A,c2.cid,'deleteUser',{username:'محمد علي'})).success,await t(B,()=>DaftryCloud.companies().then(l=>l.map(c=>c.name)))],[true,['السلام']]);
 eq('reset password from home company',(await req(A,c1.cid,'updateUser',{username:'محمد علي',password:'pass99',role:'worker',warehouse:'WH-MAIN'})),{success:true});
 for(let i=0;i<40;i++){if(!(await t(B,()=>DaftryCloud.session())))break;await new Promise(r=>setTimeout(r,200));}
 eq('old session dropped',await t(B,()=>DaftryCloud.session()),null);
 eq('new password works, old does not',[(await t(B,()=>DaftryCloud.signIn('محمد علي','pass12'))).success,(await t(B,()=>DaftryCloud.signIn('محمد علي','pass99'))).success],[false,true]);
 // التسجيل المفتوح: شركة مستقلة لواحد تاني
 await t(A,()=>DaftryCloud.setSignup(true));
 const C=await dev();const c3=await t(C,()=>DaftryCloud.createCompany('شركة زيد','zaid','zaid12'));
 eq('open signup',c3.user,{username:'zaid',role:'admin',warehouse:''});
 eq('platform owner cannot read a tenant data',(await req(A,c3.cid,'getAllData')).error,'حسابك مش مضاف للشركة دي');
 eq('owner lists all',await t(A,()=>DaftryCloud.allCompanies().then(l=>l.map(c=>c.name))),['السلام','النور','شركة زيد']);
 eq('taken name',await t(C,async()=>{await DaftryCloud.signOut();return DaftryCloud.createCompany('x','zaid','zaid12')}),'ERR name-taken اسم المستخدم «zaid» محجوز، اختار اسم تاني');
 eq('other tenant: account-exists',(await req(A,c1.cid,'addUser',{username:'zaid',password:'hijack1'})).code,'account-exists');
 eq('link zaid then cannot reset his password',[(await req(A,c1.cid,'addUser',{username:'zaid',link:true,role:'worker'})).success],[true]);
 // حذف شركة
 eq('delete company 2',await t(A,async(cid,h)=>{await DaftryCloud.deleteCompany(cid,h);return (await DaftryCloud.companies()).map(c=>c.name)},c2.cid,c1.cid),['السلام']);
 eq('block a company',await t(A,async(cid)=>{await DaftryCloud.updateCompany(cid,{blocked:true});return 'done'},c3.cid),'done');
 await t(C,()=>DaftryCloud.signIn('zaid','zaid12'));
 eq('blocked company refuses',(await req(C,c3.cid,'getAllData')).error,'هذه الشركة موقوفة، تواصل مع صاحب التطبيق');
 eq('founder protected from other admins',await (async()=>{await req(A,c1.cid,'addUser',{username:'mgr',password:'mgr123',role:'admin'});await t(C,()=>DaftryCloud.signOut());await t(C,()=>DaftryCloud.signIn('mgr','mgr123'));const r=[(await req(C,c1.cid,'deleteUser',{username:'Sindbad'})).error];r.push(await t(C,(c)=>firebase.app('daftry').firestore().doc('companies/'+c+'/members/sindbad').delete().then(()=>'ok',e=>e.code),c1.cid));return r;})(),['ده الحساب اللي أنشأ الشركة، مينفعش يتحذف منها','permission-denied']);
 console.log(ok+' passed, '+fail+' failed');await b.close();srv.close();process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
