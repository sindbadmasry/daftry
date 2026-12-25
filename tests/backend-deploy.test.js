// النشر التلقائي: المفتاح الغلط بيتوقف برسالة واضحة من غير ما يتطبع منه حاجة، والموقع اللي بيتنشر كامل
const fs=require('fs'),os=require('os'),path=require('path'),{spawnSync}=require('child_process'),vm=require('vm');const R=path.join(__dirname,'..');
let ok=0,fail=0;const eq=(n,a,b)=>{const p=JSON.stringify(a)===JSON.stringify(b);p?ok++:fail++;console.log((p?'✓ ':'✗ ')+n+(p?'':'  got='+JSON.stringify(a)+' want='+JSON.stringify(b)));};
const read=f=>fs.readFileSync(path.join(R,f),'utf8'),PROJECT=JSON.parse(read('.firebaserc')).projects.default;

// ---------- المفتاح ----------
const SECRET='MIIEsecretsecret',key=id=>JSON.stringify({type:'service_account',project_id:id,private_key:'-----BEGIN PRIVATE KEY-----\n'+SECRET+'\n-----END PRIVATE KEY-----\n',client_email:'github-deploy@'+id+'.iam.gserviceaccount.com'},null,2);
const run=SA=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'dk-')),env=path.join(d,'env');fs.writeFileSync(env,'');
 const r=spawnSync(process.execPath,[path.join(R,'tools','deploy-key.js')],{env:{PATH:process.env.PATH,SA,RUNNER_TEMP:d,GITHUB_ENV:env},encoding:'utf8'}),f=path.join(d,'sa.json');
 const o={code:r.status,out:r.stdout+r.stderr,saved:fs.existsSync(f)?fs.readFileSync(f,'utf8'):'',env:fs.readFileSync(env,'utf8')};fs.rmSync(d,{recursive:true,force:true});return o;};
const good=run(key(PROJECT));
eq('right key is accepted',[good.code,good.saved===key(PROJECT),good.env],[0,true,'PROJECT='+PROJECT+'\n']);
const other=run(key('ma5azen-130f3'));
eq('key of another project never deploys',[other.code,other.saved,other.env],[1,'','']);
eq('says which project',/ma5azen-130f3/.test(other.out)&&other.out.includes(PROJECT),true);
const half=run(key(PROJECT).slice(40)),cfg=run(JSON.stringify({apiKey:'AIza',projectId:PROJECT})),js=run('const firebaseConfig = { apiKey: "AIza" };'),nul=run('null');
eq('half a file, firebaseConfig, or anything else is refused',[half,cfg,js,nul].map(r=>[r.code,r.saved,/::error/.test(r.out)]),[[1,'',true],[1,'',true],[1,'',true],[1,'',true]]);
eq('nothing of the key is printed',[good,other,half].some(r=>r.out.includes(SECRET)||/PRIVATE KEY|gserviceaccount/.test(r.out)),false);

// ---------- الإعدادات ----------
const box={window:{}};vm.runInNewContext(read('config.js'),box);
eq('the app and the deploy use the same project',box.window.DAFTRY_CONFIG.firebase.projectId,PROJECT);
const tracked=spawnSync('git',['ls-files'],{cwd:R,encoding:'utf8'}).stdout.split('\n').filter(f=>/\.json$/.test(f)).filter(f=>/"private_key"\s*:/.test(read(f)));
eq('no service account key in the repository',tracked,[]);

// ---------- الموقع ----------
spawnSync(process.execPath,[path.join(R,'tools','build-www.js')],{cwd:R});
const www=f=>fs.existsSync(path.join(R,'www',f)),list=/const PRECACHE = \[([\s\S]*?)\];/.exec(read('sw.js'))[1].match(/'\.\/[^']*'/g).map(s=>s.slice(3,-1)).filter(Boolean);
eq('every offline file is published',list.filter(f=>!www(f)),[]);
const html=read('index.html'),used=[...html.matchAll(/(?:src|href|data-include)="([^"#:]+)"/g)].map(m=>m[1].replace(/^\.\//,'').split('?')[0]).filter(f=>f&&!/^[@$]/.test(f)&&/\.\w+$/.test(f));
eq('every file of the page is published',[...new Set(used)].filter(f=>!www(f)),[]);
eq('and works offline',[...new Set(used)].filter(f=>/\.(js|css|html)$/.test(f)&&!list.includes(f)),[]);
eq('rules are there for the copy button',fs.readFileSync(path.join(R,'www','firestore.rules'),'utf8')===read('firestore.rules'),true);
eq('no tests, tools or keys on the website',['tests','tools','docs','.firebaserc','firebase.json','package.json','sa.json'].filter(www),[]);
fs.rmSync(path.join(R,'www'),{recursive:true,force:true});
console.log(ok+' passed, '+fail+' failed');process.exit(fail?1:0);
