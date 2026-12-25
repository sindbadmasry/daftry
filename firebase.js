/**
 * تشغيل الشركات على Firebase (خطة Spark المجانية) بدون أي سيرفر.
 * -------------------------------------------------------------
 * منطق النظام كله (backend.js) يعمل داخل التطبيق كما في النظام الأوفلاين،
 * و Firestore قاعدة بيانات فقط:
 *  - كل شركة لها مساحة منفصلة: companies/{cid}
 *  - صفوف الجداول مجمّعة في مستندات قليلة (store): الجداول الثابتة في مستند واحد،
 *    وجداول العمليات في مستند لكل نصف شهر (توفير القراءات وعدم تجاوز حجم المستند).
 *  - store/_meta فيه عداد يزيد مع كل حفظ. الحفظ معاملة واحدة تتأكد أن الجهاز رأى آخر نسخة،
 *    وإلا يُحدّث البيانات ويعيد تنفيذ العملية تلقائياً (لا يضيع تعديل جهاز آخر).
 *  - مستمع واحد على store يجعل كل الأجهزة تتحدّث لحظياً.
 *  - الدخول بحسابات Firebase Authentication (بريد داخلي لكل مستخدم)، والحماية بقواعد firestore.rules.
 *
 * الشركات المتعددة: حساب واحد (اسم مستخدم + كلمة مرور) ممكن يبقى عضو في أكتر من شركة بدور مختلف في كل واحدة.
 *  - names/{مفتاح}            البريد الداخلي (بيتقري قبل الدخول)
 *  - accounts/{مفتاح}         الحساب: uid ، شركته الأساسية (مديرها يقدر يغيّر كلمة مروره) ، self = صاحب شركة مستقل
 *  - accounts/{مفتاح}/companies/{cid}  فهرس شركات الحساب
 *  - logins/{uid}             الحساب بتاع جلسة الدخول دي
 *  - companies/{cid}/members/{مفتاح}   العضوية والدور — هي اللي القواعد بتعتمد عليها
 *  - config/main              صاحب النظام، ومين مسموح له يعمل شركات جديدة
 */
(function () {
  'use strict';
  const L = window.DaftryLocal;
  if (!L) return;

  const KEYS = { Stock: r => r.Material_ID + '|' + r.Warehouse_ID, Settings: r => r.Key, Requests: r => r.Ref, Users: r => r.Username };
  const keyOf = (n, r) => String((KEYS[n] ? KEYS[n](r) : r.ID) || '');
  const READ = { ping: 1, login: 1, getAllData: 1, exportAll: 1, requestCode: 1, getAudit: 1 };
  const USER_ACTIONS = { addUser: 1, updateUser: 1, deleteUser: 1, changePassword: 1 };
  /* حدود Firestore: المستند أقصاه 1 ميجا (بالبايت، والحرف العربي = 2 بايت).
     كل جدول يُقسَّم تلقائياً لعدة مستندات (جزء ~1 ، ~2 ...) قبل ما يقرب من الحد. */
  const MAX_BYTES = 1000000;   // حد أمان لمحتوى المستند
  const KEEP_BYTES = 900000;   // الصف يفضل في جزئه الحالي طالما الجزء أقل من كده
  const SOFT_BYTES = 700000;   // الصفوف الجديدة تروح لجزء أقل من كده
  /* حدود خطة Spark اليومية (تتصفّر منتصف الليل بتوقيت المحيط الهادي) */
  const SPARK = { writes: 20000, reads: 50000, storage: 1024 * 1024 * 1024 };
  const enc = new TextEncoder();
  const utf8 = str => enc.encode(str).length;
  const baseOf = id => String(id).split('~')[0];
  const quotaDay = () => { try { return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }); } catch (e) { return new Date().toISOString().slice(0, 10); } };
  const EMAIL_DOMAIN = '@users.daftry.example.com';
  const AUTH_ERRORS = { 'auth/wrong-password': 1, 'auth/invalid-credential': 1, 'auth/user-not-found': 1, 'auth/invalid-login-credentials': 1, 'auth/invalid-email': 1 };
  const NETWORK = { unavailable: 1, 'deadline-exceeded': 1, 'auth/network-request-failed': 1 };

  function config() {
    const c = (window.DAFTRY_CONFIG || {}).firebase;
    if (c && c.apiKey && c.projectId) return c;
    try { const x = JSON.parse(localStorage.getItem('daftry_fb_config') || 'null'); if (x && x.apiKey && x.projectId) return x; } catch (e) { /* */ }
    return null;
  }
  const builtIn = () => { const c = (window.DAFTRY_CONFIG || {}).firebase; return !!(c && c.apiKey && c.projectId); };

  /** إعدادات Firebase تلقائياً لو الموقع منشور على Firebase Hosting (الرابط ده بيقدّمه Hosting نفسه) */
  let autoTried = false;
  async function autoConfig() {
    if (config() || autoTried || !/^https?:$/.test(location.protocol)) return config();
    autoTried = true;
    if (!/\.(web\.app|firebaseapp\.com)$/.test(location.hostname)) return null;
    try {
      const r = await fetch('/__/firebase/init.json', { cache: 'no-cache' });
      const c = r.ok ? await r.json() : null;
      if (c && c.apiKey && c.projectId) (window.DAFTRY_CONFIG = window.DAFTRY_CONFIG || {}).firebase = c;
    } catch (e) { /* مفيش إعدادات تلقائية */ }
    return config();
  }

  /* ---------- جلسة واحدة لكل الشركات ---------- */
  const engines = {};
  let theApp = null, authReady = null, who = null;
  const hooks = { signedOut: null, companies: null };
  let acctUnsubs = [];
  function app() {
    if (theApp) return theApp;
    const cfg = config();
    if (!cfg) throw new Error('لم يتم ضبط إعدادات Firebase بعد');
    if (!window.firebase) throw new Error('مكتبة Firebase غير محمّلة');
    theApp = firebase.initializeApp(cfg, 'daftry');
    const db = theApp.firestore(), auth = theApp.auth();
    if (cfg.emulator) {
      const [h, p] = cfg.emulator.firestore.split(':');
      db.useEmulator(h, Number(p));
      auth.useEmulator(cfg.emulator.auth, { disableWarnings: true });
    } else {
      db.enablePersistence({ synchronizeTabs: true }).catch(() => {});
    }
    authReady = new Promise(r => { const un = auth.onAuthStateChanged(() => { un(); r(); }); });
    // خروج أو تغيير حساب من تبويب تاني
    authReady.then(() => auth.onAuthStateChanged(u => {
      if (who && (!u || u.uid !== who.uid)) { dropSession(); if (hooks.signedOut) hooks.signedOut(''); }
    }));
    return theApp;
  }
  const DB = () => app().firestore();
  const doc = (col, id) => DB().collection(col).doc(id);
  /** مفتاح الحساب: اسم المستخدم من غير فرق بين الحروف الكبيرة والصغيرة */
  const keyOfUser = u => clean(u).toLowerCase().replace(/\s+/g, ' ');
  const badName = u => !u || u.length > 60 || /[\/\\]/.test(u) || /^\.{1,2}$/.test(u) || /^__.*__$/.test(u);
  function dropSession() {
    who = null;
    acctUnsubs.forEach(f => { try { f(); } catch (e) { /* */ } }); acctUnsubs = [];
    Object.keys(engines).forEach(cid => engines[cid].reset());
  }
  /** الحساب اللي داخل دلوقتي: { uid, key, username } أو null */
  async function session() {
    const auth = app().auth();
    await authReady;
    const u = auth.currentUser;
    if (!u) return null;
    if (who && who.uid === u.uid) return who;
    const d = await doc('logins', u.uid).get();
    if (!d.exists) return null;
    who = { uid: u.uid, key: d.data().key, username: d.data().username };
    acctUnsubs.forEach(f => f());
    acctUnsubs = [
      // كلمة المرور اتغيّرت من المدير = مستند الجلسة القديمة اتمسح
      doc('logins', u.uid).onSnapshot(x => { if (!x.exists && !x.metadata.fromCache) kicked(u.uid); }, () => {}),
      // اتضاف لشركة أو اتشال من شركة
      doc('accounts', who.key).collection('companies').onSnapshot(listChanged, () => {})
    ];
    return who;
  }
  /* قايمة شركات الحساب محتاجة تتقري تاني (كذا تغيير ورا بعض = مرة واحدة) */
  function listChanged() { if (hooks.companies) { clearTimeout(hooks.t); hooks.t = setTimeout(() => hooks.companies(), 400); } }
  function kicked(uid) {
    if (!who || who.uid !== uid) return;
    signOut();
    if (hooks.signedOut) hooks.signedOut('كلمة مرور حسابك اتغيّرت، ادخل بالكلمة الجديدة');
  }
  /** الجلسة لسه سليمة على السيرفر؟ (بعد رفض صلاحية) */
  async function alive() {
    const u = app().auth().currentUser;
    if (!u) return false;
    // جوه معاملة عشان تتقري من السيرفر فعلاً (get العادية بترجّع نسخة المستمع المفتوح على نفس المستند)
    const d = await DB().runTransaction(tx => tx.get(doc('logins', u.uid))).catch(() => null);
    if (d && !d.exists) { kicked(u.uid); return false; }
    return true;
  }
  async function signIn(username, password) {
    username = clean(username); password = String(password || '');
    if (!username || !password) return { success: false, error: 'أدخل اسم المستخدم وكلمة المرور' };
    const wrong = { success: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة' };
    try {
      if (badName(username)) return wrong;
      let n = await doc('names', keyOfUser(username)).get();
      // دخل ببريد الاستعادة بعد ما غيّر كلمة المرور من الرسالة: نفس الكلمة بتبقى كلمة مرور حسابه
      if (!n.exists && isMail(username)) {
        const back = await recoverWith(username, password);
        if (!back) return wrong;
        username = back; n = await doc('names', keyOfUser(username)).get();
      }
      if (!n.exists) return wrong;
      const auth = app().auth();
      await authReady;
      dropSession();
      try { await auth.signInWithEmailAndPassword(n.data().email, password); }
      catch (e) { if (AUTH_ERRORS[e.code]) return wrong; throw e; }
      const me = await session();
      if (!me) { await signOut(); return wrong; }
      return { success: true, username: me.username };
    } catch (e) { return friendly(e); }
  }
  async function signOut() { dropSession(); try { await app().auth().signOut(); } catch (e) { /* */ } }

  /** صاحب النظام وإعداداته: { owner, signup, name } أو null لو لسه مفيش أي شركة على المشروع */
  async function main() {
    const s = await doc('config', 'main').get({ source: 'server' });
    return s.exists ? s.data() : null;
  }
  const isOwner = m => !!(m && who && m.owner === who.key);
  /** رقم واتساب الدعم اللي بيظهر للعملاء (نسيت كلمة المرور، شركة موقوفة) */
  async function setSupport(phone) { await doc('config', 'main').update({ support: clean(phone).slice(0, 30) }); }
  async function setSignup(open) { await doc('config', 'main').update({ signup: open ? 'open' : 'owner' }); }

  /** شركات الحساب اللي داخل: الاسم واللون والدور في كل شركة */
  async function companies() {
    const me = await session();
    if (!me) return [];
    const list = await doc('accounts', me.key).collection('companies').get();
    const out = await Promise.all(list.docs.map(async x => {
      const ref = doc('companies', x.id);
      try {
        const [co, mem] = await Promise.all([ref.get(), ref.collection('members').doc(me.key).get()]);
        if (!co.exists || !mem.exists) return null;
        const c = co.data(), m = mem.data();
        return { id: x.id, name: c.name || 'شركة', color: Number(c.color) || 0, role: normRole(m.Role), warehouse: clean(m.Warehouse_ID), active: m.Active !== 'لا', blocked: !!c.blocked, archived: !!c.archived, createdAt: c.createdAt || '', mine: c.createdBy === me.key };
      } catch (e) { if (e && e.code === 'permission-denied') return null; throw e; }
    }));
    return out.filter(Boolean).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  }
  /** كل شركات المشروع (لصاحب النظام بس) */
  async function allCompanies() {
    const s = await DB().collection('companies').get();
    const day = quotaDay();
    const list = await Promise.all(s.docs.map(async x => {
      const m = await x.ref.collection('store').doc('_meta').get().then(d => d.exists ? d.data() : {}, () => ({})), today = m.day === day;
      return Object.assign({ id: x.id }, x.data(), { last: m.at || '', ops: today ? Number(m.ops) || 0 : 0, writes: today ? Number(m.w) || 0 : 0 });
    }));
    return list.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  }
  const newEmail = () => 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10) + EMAIL_DOMAIN;
  const clean = v => String(v === undefined || v === null ? '' : v).trim();
  const normRole = r => (r === 'admin' || r === 'viewer' ? r : 'worker');

  function friendly(e) {
    const code = e && e.code;
    if ((code && NETWORK[code]) || (typeof navigator !== 'undefined' && navigator.onLine === false)) return { success: false, offline: true, error: 'لا يوجد اتصال بالإنترنت' };
    if (code === 'permission-denied') return { success: false, error: 'ليس لديك صلاحية، أو الشركة موقوفة. لو استمرت المشكلة: أعد نشر قواعد الأمان (firestore.rules).' };
    if (code === 'auth/too-many-requests') return { success: false, error: 'محاولات كثيرة. انتظر قليلاً ثم حاول مرة أخرى' };
    if (code === 'auth/weak-password') return { success: false, error: 'كلمة المرور ضعيفة (6 أحرف على الأقل)' };
    if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') return { success: false, error: 'فعّل تسجيل الدخول بالبريد وكلمة المرور (Email/Password) من Firebase Console ← Authentication' };
    return { success: false, error: String((e && e.message) || e) };
  }

  /* ---------- استعادة كلمة المرور بالبريد ----------
     البريد الحقيقي ليه حساب دخول لوحده (rec) بكلمة مرور عشوائية محدش عارفها. رسالة Firebase بتغيّرها، وبيها بس
     الحساب بياخد كلمة المرور الجديدة، وبعدها ترجع عشوائية. البريد مابيظهرش في names اللي أي حد يقدر يقراها. */
  const isMail = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean(v));
  const randomPass = () => L.uuid() + L.uuid();
  async function second(fn) {
    const sec = firebase.initializeApp(app().options, 'sec-' + Date.now() + Math.random().toString(36).slice(2)), a = sec.auth(), cfg = config();
    try {
      if (cfg && cfg.emulator) {
        const [h, p] = cfg.emulator.firestore.split(':');
        a.useEmulator(cfg.emulator.auth, { disableWarnings: true }); sec.firestore().useEmulator(h, Number(p));
      }
      await a.setPersistence(firebase.auth.Auth.Persistence.NONE);
      return await fn(a, sec.firestore());
    } finally { sec.delete().catch(() => {}); }
  }
  /** حساب بريد الاستعادة، وبعده save(uid) بتربطه. لو الربط فشل بيتمسح */
  async function withRecovery(mail, save) {
    mail = clean(mail).toLowerCase();
    if (!isMail(mail)) throw new Error('البريد الإلكتروني مش مكتوب صح');
    return second(async a => {
      let c;
      try { c = await a.createUserWithEmailAndPassword(mail, randomPass()); }
      catch (e) {
        if (e.code === 'auth/email-already-in-use') throw new Error('البريد ده متسجل لحساب تاني، اكتب بريد غيره');
        if (e.code === 'auth/invalid-email') throw new Error('البريد الإلكتروني مش مكتوب صح');
        throw e;
      }
      try { return await save(c.user.uid, mail); } catch (e) { await c.user.delete().catch(() => {}); throw e; }
    });
  }
  async function myMail() { const me = await session(), a = me && await account(me.key); return a && a.mail || ''; }
  async function setMail(mail, password) {
    const me = await session(); if (!me) throw new Error('سجّل الدخول الأول');
    const u = app().auth().currentUser;
    try { await u.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(u.email, String(password || ''))); }
    catch (e) { if (AUTH_ERRORS[e.code]) throw new Error('كلمة المرور الحالية غير صحيحة'); throw e; }
    const acc = await account(me.key);
    await withRecovery(mail, async (uid, m) => {
      const b = DB().batch();
      b.update(doc('accounts', me.key), { rec: uid, mail: m });
      b.set(doc('recover', uid), { key: me.key, username: me.username });
      if (acc && acc.rec) b.delete(doc('recover', acc.rec));
      await b.commit();
    });
  }
  /** رسالة تغيير كلمة المرور. مابتقولش البريد متسجل ولا لأ */
  async function forgot(mail) {
    mail = clean(mail).toLowerCase();
    if (!isMail(mail)) throw new Error('البريد الإلكتروني مش مكتوب صح');
    const a = app().auth(); a.languageCode = 'ar';
    try {
      await a.sendPasswordResetEmail(mail, { url: location.origin + location.pathname })
        .catch(e => { if (/continue-uri/.test(e.code || '')) return a.sendPasswordResetEmail(mail); throw e; });
    } catch (e) { if (e.code !== 'auth/user-not-found') throw e; }
  }
  /** يرجّع اسم المستخدم بعد ما كلمة المرور اتغيّرت، أو '' */
  async function recoverWith(mail, password) {
    return second(async (a, db) => {
      let c;
      try { c = await a.signInWithEmailAndPassword(clean(mail).toLowerCase(), password); }
      catch (e) { if (AUTH_ERRORS[e.code]) return ''; throw e; }
      const r = await db.collection('recover').doc(c.user.uid).get();
      if (!r.exists) return '';
      const { key, username } = r.data(), acc = (await db.collection('accounts').doc(key).get()).data();
      await resetPassword(key, acc, password, null, db);
      await c.user.updatePassword(randomPass()).catch(() => {});
      return username;
    });
  }
  /** صاحب النظام بيدّي كلمة مرور جديدة لأي حساب */
  async function ownerReset(username, password) {
    const key = keyOfUser(username), me = await session();
    if (badName(key)) throw new Error('اكتب اسم المستخدم');
    if (String(password || '').length < 6) throw new Error('كلمة المرور قصيرة (6 أحرف على الأقل)');
    if (me && key === me.key) throw new Error('لتغيير كلمة مرورك استخدم «تغيير كلمة المرور» في الإعدادات');
    const acc = await account(key);
    if (!acc) throw new Error('مفيش حساب بالاسم ده');
    await resetPassword(key, acc, String(password));
    return acc.username;
  }

  /** حساب دخول جديد بدون تغيير جلسة المستخدم الحالي (تطبيق Firebase ثانوي مؤقت) */
  async function createLogin(password) {
    const sec = firebase.initializeApp(app().options, 'sec-' + Date.now() + Math.random().toString(36).slice(2));
    try {
      const a = sec.auth();
      const cfg = config();
      if (cfg && cfg.emulator) a.useEmulator(cfg.emulator.auth, { disableWarnings: true });
      await a.setPersistence(firebase.auth.Auth.Persistence.NONE);
      const email = newEmail();
      const cred = await a.createUserWithEmailAndPassword(email, password);
      await a.signOut();
      return { uid: cred.user.uid, email };
    } finally { sec.delete().catch(() => {}); }
  }

  class CloudEngine extends L.LocalEngine {
    async init() {
      this.app = app();
      this.db = this.app.firestore();
      this.auth = this.app.auth();
      this.coRef = this.db.collection('companies').doc(this.cid);
      this.store = this.coRef.collection('store');
      this.unsubs = []; this.waiters = [];
      this.reset();
      this.props = { TOKEN_SECRET: L.uuid() + L.uuid() };
      await this.loadCode();
      this.SHEETS = this.api.SHEETS;
      this.DATED = {};
      this.api.PERIOD_SHEETS.concat(['Prices', 'AuditLog', 'Requests']).forEach(n => { this.DATED[n] = 1; });
      await authReady;
      if (this.auth.currentUser) await this.start().catch(() => {});
      return this;
    }
    /** نسيان كل بيانات الشركة من الذاكرة (خروج أو تغيير حساب) */
    reset() {
      this.stop();
      if (this.coOff) { try { this.coOff(); } catch (e) { /* */ } this.coOff = null; }
      this.buckets = {}; this.counter = -1; this.members = {}; this.me = null; this.blocked = false; this.co = {}; this.seq = 0; this.listenError = null;
    }

    /** بعد الدخول: عضوية الحساب في الشركة + الاستماع لكل تغييرات الشركة. يرجّع سبب الرفض لو مش مسموح */
    start() {
      // نداءين مع بعض = تشغيل واحد (المستمعين ما يتكررش)
      if (this.starting) return this.starting;
      const p = this.starting = this.startNow();
      const end = () => { if (this.starting === p) this.starting = null; };
      p.then(end, end);
      return p;
    }
    async startNow() {
      this.stop();
      const s = await session();
      if (!s) { this.me = null; return 'none'; }
      const memRef = this.coRef.collection('members').doc(s.key);
      let co, mem;
      try { [co, mem] = await Promise.all([this.coRef.get(), memRef.get()]); }
      catch (e) { if (e && e.code === 'permission-denied') { this.me = null; return 'none'; } throw e; }
      const m = mem.exists ? mem.data() : null;
      this.co = co.exists ? co.data() : {};
      this.blocked = !!this.co.blocked;
      if (!m || !co.exists) { this.me = null; return 'none'; }
      if (this.blocked) { this.me = null; return 'blocked'; }
      if (m.Active === 'لا') { this.me = null; return 'inactive'; }
      this.me = { username: s.username, role: normRole(m.Role), warehouse: normRole(m.Role) === 'worker' ? clean(m.Warehouse_ID) : '' };
      let gotStore, gotMembers;
      this.synced = Promise.all([new Promise(r => { gotStore = r; }), new Promise(r => { gotMembers = r; })]);
      this.unsubs.push(this.store.onSnapshot(snap => {
        snap.docChanges().forEach(ch => {
          const id = ch.doc.id;
          if (id === '_meta') { const m = ch.doc.data(), c = Number(m.counter) || 0; if (c >= this.counter) { this.meta = m; this.counter = c; } return; }
          if (ch.type === 'removed') delete this.buckets[id];
          else {
            const x = ch.doc.data(), cur = this.buckets[id];
            // لقطة متأخرة من السيرفر ما تكتبش فوق نسخة أحدث اتحفظت من الجهاز ده
            if (cur && Number(cur.v) > Number(x.v)) return;
            let rows = {}; try { rows = JSON.parse(x.d || '{}'); } catch (e) { /* */ }
            this.buckets[id] = { s: x.s, v: x.v, rows, size: utf8(x.d || '') };
          }
        });
        if (!snap.docs.some(x => x.id === '_meta') && this.counter < 0) this.counter = 0;
        gotStore();
        this.notify(snap.metadata.hasPendingWrites);
      }, e => { gotStore(); this.listenError = e; this.denied(e); }));
      this.unsubs.push(this.coRef.collection('members').onSnapshot(snap => {
        this.setMembers(snap);
        gotMembers();
        // مستخدم اتضاف أو دوره اتغيّر من جهاز تاني: بيظهر عند باقي المديرين على طول
        this.notify(snap.metadata.hasPendingWrites);
      }, e => { gotMembers(); this.listenError = e; this.denied(e); }));
      // إيقاف الحساب أو حذفه من الشركة دي: بيخرج منها هي بس
      this.unsubs.push(memRef.onSnapshot(x => {
        const v = x.exists ? x.data() : null;
        if (!v && x.metadata.fromCache) return;
        if (!v || v.Active === 'لا') { this.me = null; if (this.onAuthLost) this.onAuthLost(); }
        else if (this.me) {
          const was = this.me.role + this.me.warehouse;
          this.me.role = normRole(v.Role); this.me.warehouse = this.me.role === 'worker' ? clean(v.Warehouse_ID) : '';
          if (was !== this.me.role + this.me.warehouse && this.onChange) this.onChange();
        }
      }, e => this.denied(e)));
      this.watchCo();
      return '';
    }
    /** الشركة نفسها: صاحب النظام وقّفها أو شغّلها، أو اسمها ولونها وأرشفتها اتغيّروا من جهاز تاني.
        بيفضل شغال وهي موقوفة عشان ترجع لوحدها لما تتشغّل */
    watchCo() {
      if (this.coOff) return;
      this.coOff = this.coRef.onSnapshot(x => {
        if (!x.exists || x.metadata.hasPendingWrites) return;
        const was = this.co || {}, now = x.data();
        this.co = now;
        if (!!now.blocked !== this.blocked) {
          this.blocked = !!now.blocked;
          if (this.blocked) { this.stop(); this.me = null; if (this.onAuthLost) this.onAuthLost(); } else listChanged();
        } else if ((now.name || '') !== (was.name || '') || (Number(now.color) || 0) !== (Number(was.color) || 0) || !!now.archived !== !!was.archived) listChanged();
      }, () => { this.coOff = null; });
    }
    /** السيرفر وقّف الاستماع برفض صلاحية: يا إما الجلسة اتلغت، أو العضوية في الشركة دي اتشالت، أو الشركة اتوقفت */
    async denied(e) {
      if (!e || e.code !== 'permission-denied' || this.checking || !this.me) return;
      this.checking = true;
      try {
        if (!(await alive())) return;
        await this.start();
        if (!this.me && this.onAuthLost) this.onAuthLost();
      } catch (x) { /* مفيش نت: الطلب الجاي هيبان فيه السبب */ }
      finally { setTimeout(() => { this.checking = false; }, 5000); }
    }
    setMembers(snap) {
      this.members = {};
      snap.docs.forEach(x => { const m = x.data(); this.members[m.Username || x.id] = m; });
    }
    /** زرار التحديث: قراءة كل البيانات من السيرفر مباشرة (مش من الذاكرة)، وإعادة تشغيل الاستماع لو كان واقف */
    async pull() {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const [snap, mem] = await Promise.all([this.store.get({ source: 'server' }), this.coRef.collection('members').get({ source: 'server' })]);
      const buckets = {};
      let meta = null;
      snap.docs.forEach(doc => {
        if (doc.id === '_meta') { meta = doc.data(); return; }
        const x = doc.data(); let rows = {};
        try { rows = JSON.parse(x.d || '{}'); } catch (e) { /* */ }
        buckets[doc.id] = { s: x.s, v: x.v, rows, size: utf8(x.d || '') };
      });
      this.buckets = buckets;
      if (meta) { this.meta = meta; this.counter = Number(meta.counter) || 0; } else if (this.counter < 0) this.counter = 0;
      this.setMembers(mem);
      if (this.listenError) { this.listenError = null; await this.start(); await this.synced; }
      this.waiters.splice(0).forEach(w => w());
    }
    stop() { this.unsubs.forEach(f => { try { f(); } catch (e) { /* */ } }); this.unsubs = []; }
    notify(own) {
      this.waiters.splice(0).forEach(w => w());
      if (!own && this.onChange) { clearTimeout(this.changeT); this.changeT = setTimeout(() => this.onChange(), 300); }
    }
    waitNewer(counter, ms) {
      if (this.counter > counter) return Promise.resolve();
      return new Promise(resolve => {
        const t = setTimeout(resolve, ms || 8000);
        const check = () => { if (this.counter > counter) { clearTimeout(t); resolve(); } else this.waiters.push(check); };
        this.waiters.push(check);
      });
    }

    /* ---------- تحويل المستندات إلى جداول والعكس ---------- */
    bucketOf(n, r) {
      if (!this.DATED[n]) return n + '__all';
      const d = r.Date instanceof Date ? r.Date.toISOString() : String(r.Date || '');
      if (!/^\d{4}-\d{2}-\d{2}/.test(d)) return n + '__x';
      return n + '__' + d.slice(0, 7) + (Number(d.slice(8, 10)) <= 15 ? 'a' : 'b');
    }
    sheetsFromCache() {
      const by = {};
      const loc = this.locate().loc;
      Object.keys(this.buckets).forEach(id => {
        const b = this.buckets[id];
        const list = by[b.s] || (by[b.s] = []);
        Object.keys(b.rows).forEach(k => { if (loc[b.s + '\u0000' + k] === id) list.push(b.rows[k]); });
      });
      by.Users = Object.keys(this.members).map(u => {
        const m = this.members[u];
        return { Username: u, Password_Hash: '', Role: normRole(m.Role), Created_At: m.Created_At || '', Warehouse_ID: m.Warehouse_ID || '', Active: m.Active === 'لا' ? 'لا' : 'نعم', _o: 0 };
      });
      const out = {};
      const names = Object.keys(this.SHEETS).concat(Object.keys(by).filter(n => !this.SHEETS[n]));
      names.forEach(n => {
        const rows = (by[n] || []).slice().sort((a, b) => (Number(a._o) || 0) - (Number(b._o) || 0));
        const headers = (this.SHEETS[n] || []).slice();
        rows.forEach(r => Object.keys(r).forEach(k => { if (k !== '_o' && headers.indexOf(k) < 0) headers.push(k); }));
        out[n] = [headers].concat(rows.map(r => headers.map(h => (r[h] === undefined || r[h] === null ? '' : r[h]))));
      });
      return out;
    }
    /** كل الصفوف الحالية في الذاكرة: جدول ← مفتاح ← { صف، نص للمقارنة } */
    snapshotRows() {
      const out = {};
      Object.keys(this.sheets).forEach(n => {
        if (n === 'Users') return;
        const vals = this.sheets[n].getDataRange().getValues();
        const h = vals[0] || [], m = out[n] = {};
        vals.slice(1).forEach(row => {
          if (row.every(v => v === '' || v === null || v === undefined)) return;
          const o = {};
          h.forEach((k, j) => { if (k) o[k] = row[j] instanceof Date ? row[j].toISOString() : (row[j] === undefined || row[j] === null ? '' : row[j]); });
          const key = keyOf(n, o);
          if (key) m[key] = { row: o, json: JSON.stringify(o) };
        });
      });
      return out;
    }
    /** مكان كل صف (جدول + مفتاح ← رقم المستند). لو الصف مكرر في مستندين نأخذ الأحدث ونحذف القديم */
    locate() {
      const loc = {}, dup = [];
      Object.keys(this.buckets).forEach(id => {
        const b = this.buckets[id];
        Object.keys(b.rows).forEach(k => {
          const key = b.s + '\u0000' + k, prev = loc[key];
          if (prev === undefined) { loc[key] = id; return; }
          const pv = Number(this.buckets[prev].v) || 0, v = Number(b.v) || 0;
          if (v > pv || (v === pv && id > prev)) { dup.push([prev, b.s, k]); loc[key] = id; } else dup.push([id, b.s, k]);
        });
      });
      return { loc, dup };
    }
    /** استهلاك Firebase: حجم البيانات، أكبر مستند، وعمليات اليوم (كل الأجهزة) */
    usage() {
      let total = 0, docs = 0, biggest = { id: '', sheet: '', bytes: 0 };
      Object.keys(this.buckets).forEach(id => {
        const b = this.buckets[id], z = b.size || 0;
        total += z; docs++;
        if (z > biggest.bytes) biggest = { id, sheet: b.s, bytes: z };
      });
      const m = this.meta || {}, today = m.day === quotaDay();
      return { docs, total, biggest, ops: today ? Number(m.ops) || 0 : 0, writes: today ? Number(m.w) || 0 : 0, limits: { writes: SPARK.writes, reads: SPARK.reads, storage: SPARK.storage, doc: MAX_BYTES } };
    }
    orderMap() {
      const o = {};
      Object.keys(this.buckets).forEach(id => { const b = this.buckets[id]; Object.keys(b.rows).forEach(k => { o[b.s + '\u0000' + k] = b.rows[k]._o; }); });
      return o;
    }
    planChanges(pre) {
      const post = this.snapshotRows();
      const plan = {};
      const order = this.orderMap();
      const { loc, dup } = this.locate();
      let n = 0;
      const B = (id, s) => (plan[id] = plan[id] || { s, set: {}, del: {} });
      const size = {};
      const sizeOf = id => (size[id] !== undefined ? size[id] : (size[id] = this.buckets[id] ? this.buckets[id].size || 0 : 0));
      // أول جزء فيه مكان (الأجزاء: base ، base~1 ، base~2 ...)
      const pick = (base, add) => { for (let i = 0; ; i++) { const id = i ? base + '~' + i : base; if (sizeOf(id) + add <= SOFT_BYTES || !sizeOf(id)) return id; } };
      dup.forEach(([id, name, k]) => { B(id, name).del[k] = 1; n++; });
      Object.keys(post).forEach(name => {
        const a = pre[name] || {}, b = post[name];
        Object.keys(b).forEach(k => {
          if (a[k] && a[k].json === b[k].json) return;
          const row = b[k].row;
          const ok = order[name + '\u0000' + k];
          row._o = ok !== undefined ? ok : Date.now() * 1000 + (++this.seq % 1000);
          const base = this.bucketOf(name, row), add = utf8(JSON.stringify(row)) + 64;
          const cur = loc[name + '\u0000' + k];
          const bid = cur && baseOf(cur) === base && sizeOf(cur) + add <= KEEP_BYTES ? cur : pick(base, add);
          size[bid] = sizeOf(bid) + add;
          B(bid, name).set[k] = row;
          if (cur && cur !== bid) B(cur, name).del[k] = 1;
          n++;
        });
        Object.keys(a).forEach(k => { if (!b[k]) { B(loc[name + '\u0000' + k] || this.bucketOf(name, a[k].row), name).del[k] = 1; n++; } });
      });
      Object.keys(pre).forEach(name => {
        if (post[name]) return;
        Object.keys(pre[name]).forEach(k => { B(loc[name + '\u0000' + k] || this.bucketOf(name, pre[name][k].row), name).del[k] = 1; n++; });
      });
      return { plan, n };
    }

    async commit(plan, base, extraWrites) {
      const docs = {};
      Object.keys(plan).forEach(id => {
        const p = plan[id];
        const rows = Object.assign({}, this.buckets[id] ? this.buckets[id].rows : {});
        Object.keys(p.del).forEach(k => { delete rows[k]; });
        Object.keys(p.set).forEach(k => { rows[k] = p.set[k]; });
        const d = JSON.stringify(rows), bytes = utf8(d);
        if (bytes > MAX_BYTES) throw new Error('صف واحد في ' + p.s + ' كبير جداً للحفظ (' + Math.round(bytes / 1024) + ' ك.ب). قلّل الملاحظات أو عدد الصور.');
        docs[id] = { s: p.s, rows, d, bytes, empty: !Object.keys(rows).length };
      });
      if (Object.keys(docs).length > 450) throw new Error('العملية كبيرة جداً لمرة واحدة');
      const metaRef = this.store.doc('_meta');
      const c = await this.db.runTransaction(async tx => {
        const m = await tx.get(metaRef);
        const md = m.exists ? m.data() : {};
        const cur = Number(md.counter) || 0;
        if (cur !== base) { const e = new Error('conflict'); e.conflict = true; e.cur = cur; throw e; }
        const next = cur + 1;
        const day = quotaDay(), same = md.day === day;
        Object.keys(docs).forEach(id => {
          const ref = this.store.doc(id);
          if (docs[id].empty) tx.delete(ref);
          else tx.set(ref, { s: docs[id].s, v: next, d: docs[id].d });
        });
        tx.set(metaRef, {
          counter: next, by: this.me ? this.me.username : '', at: new Date().toISOString(),
          day, ops: (same ? Number(md.ops) || 0 : 0) + 1, w: (same ? Number(md.w) || 0 : 0) + Object.keys(docs).length + 1 + (extraWrites || 0)
        });
        return next;
      });
      Object.keys(docs).forEach(id => {
        if (docs[id].empty) delete this.buckets[id];
        else this.buckets[id] = { s: docs[id].s, v: c, rows: docs[id].rows, size: docs[id].bytes };
      });
      if (c > this.counter) this.counter = c;
      return c;
    }

    async saveFiles(files) {
      const ids = Object.keys(files);
      for (const id of ids) {
        const f = files[id];
        let s = ''; f.bytes.forEach(b => { s += String.fromCharCode(b); });
        await this.coRef.collection('files').doc(id).set({ name: f.name || '', mime: f.mime || 'image/jpeg', data: btoa(s) });
        await L.idb('files', 'readwrite', st => st.put(f, id));
      }
    }

    /* ---------- الطلبات ---------- */
    request(body) {
      const run = async () => {
        await this.ready;
        try { return await this.handle(body || {}); } catch (e) { return friendly(e); }
      };
      const p = this.chain.then(run, run);
      this.chain = p.catch(() => {});
      return p;
    }

    async handle(body) {
      const action = body.action, data = body.data || {};
      if (action === 'ping') return { success: true, message: 'تم الاتصال بنجاح', company: this.co.name || '' };
      if (action === 'login') return this.login(data);
      if (!this.auth.currentUser) return { success: false, authError: true, error: 'انتهت الجلسة، سجّل الدخول مرة أخرى' };
      let why = '';
      if (!this.me) why = await this.start();
      if (!this.me) return this.lost(why);
      if (USER_ACTIONS[action]) {
        const r = await this.userAction(action, data);
        // زي باقي العمليات: لو الشاشة طالبة البيانات بعد الحفظ ترجع معاها (جدول المستخدمين والشركات)
        if (r.success && body.withData) { const all = await this.handle({ action: 'getAllData' }); if (all.success) r.data = all; }
        return r;
      }
      await this.synced;
      if (body.fresh) await this.pull();
      if (this.listenError && this.counter < 0) return friendly(this.listenError);
      for (let attempt = 0; attempt < 5; attempt++) {
        const base = this.counter < 0 ? 0 : this.counter;
        this.setSheets(this.sheetsFromCache());
        const pre = this.snapshotRows();
        const token = this.api.makeToken(this.me.username, this.me.role);
        let res;
        try {
          res = JSON.parse(JSON.stringify(this.api.handle(JSON.parse(JSON.stringify(Object.assign({}, body, { token }))))));
        } catch (e) { return { success: false, error: String(e && e.message || e) }; }
        const files = this.pendingFiles; this.pendingFiles = {};
        if (!res.success || READ[action]) return res;
        const { plan, n } = this.planChanges(pre);
        if (!n && !Object.keys(files).length) return res;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return { success: false, offline: true, error: 'لا يوجد اتصال بالإنترنت' };
        try {
          if (Object.keys(files).length) await this.saveFiles(files);
          if (n || Object.keys(files).length) await this.commit(plan, base, Object.keys(files).length);
          if (Object.keys(plan).some(id => plan[id].s === 'Settings')) this.syncInfo();
          return res;
        } catch (e) {
          if (e && e.conflict) { await this.waitNewer(base); continue; }
          // القواعد تُقيَّم على أحدث نسخة، فالتعارض قد يظهر كرفض صلاحية: نتأكد من العدّاد
          if (e && e.code === 'permission-denied') {
            const m = await this.store.doc('_meta').get({ source: 'server' }).catch(() => null);
            const cur = m && m.exists ? Number(m.data().counter) || 0 : null;
            if (cur !== null && cur !== base) { await this.waitNewer(base); continue; }
            // العضوية أو الشركة نفسها اتوقفت: نعرف السبب من السيرفر
            if (!(await alive())) return { success: false, authError: true, error: 'انتهت الجلسة، سجّل الدخول مرة أخرى' };
            const now = await this.start();
            if (!this.me) return this.lost(now);
          }
          throw e;
        }
      }
      return { success: false, error: 'تعذر الحفظ بسبب تعديلات متزامنة من أجهزة أخرى، حاول مرة أخرى' };
    }

    lost(why) {
      return { success: false, authError: true, error: this.blocked || why === 'blocked' ? 'هذه الشركة موقوفة، تواصل مع صاحب التطبيق' : why === 'inactive' ? 'حسابك موقوف في الشركة دي' : 'حسابك مش مضاف للشركة دي' };
    }
    settingOf(key) {
      for (const id of Object.keys(this.buckets)) { const b = this.buckets[id]; if (b.s === 'Settings' && b.rows[key]) return b.rows[key].Value; }
      return '';
    }
    /** اسم الشركة ولونها في مستند الشركة نفسه (عشان قايمة الشركات تظهر من غير ما نحمّل بياناتها) */
    syncInfo() {
      if (!this.me || this.me.role !== 'admin') return;
      // اللون لسه ما اتسجلش في الإعدادات (شركة بتتعمل دلوقتي): يفضل اللي في مستند الشركة
      const sc = this.settingOf('Shop_Color'), name = clean(this.settingOf('Shop_Name')) || this.co.name || '', color = Number(sc === '' || sc === undefined ? this.co.color : sc) || 0;
      if (name === (this.co.name || '') && color === (Number(this.co.color) || 0)) return;
      this.co.name = name; this.co.color = color;
      this.coRef.update({ name, color }).catch(() => {});
    }

    async login(data) {
      const r = await signIn(data.username, data.password);
      if (!r.success) return r;
      const why = await this.start();
      if (!this.me) return { success: false, code: 'not-member', error: why === 'blocked' ? 'هذه الشركة موقوفة، تواصل مع صاحب التطبيق' : why === 'inactive' ? 'هذا الحساب موقوف، تواصل مع مدير الشركة لتفعيله' : 'حسابك مش مضاف للشركة دي' };
      return { success: true, user: Object.assign({}, this.me), token: 'firebase' };
    }
    async logout() { this.reset(); }

    /* ---------- أعضاء الشركة (حسابات Firebase) ---------- */
    async userAction(action, data) {
      if (action === 'changePassword') {
        const u = this.auth.currentUser;
        const np = String(data.newPassword || '').trim();
        if (np.length < 6) return { success: false, error: 'كلمة المرور الجديدة قصيرة (6 أحرف على الأقل)' };
        try { await u.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(u.email, String(data.oldPassword || ''))); }
        catch (e) { if (AUTH_ERRORS[e.code]) return { success: false, error: 'كلمة المرور الحالية غير صحيحة' }; throw e; }
        await u.updatePassword(np);
        return { success: true };
      }
      if (this.me.role !== 'admin') return { success: false, error: 'هذه العملية متاحة للمدير فقط' };
      const boss = clean(this.settingOf('Owner_User'));
      if (boss && boss !== this.me.username) return { success: false, error: 'العملية دي لصاحب الشركة بس' };
      const username = clean(data.username), key = keyOfUser(username);
      if (badName(username)) return { success: false, error: username ? 'اسم المستخدم غير صالح' : 'أدخل اسم المستخدم وكلمة المرور' };
      const memRef = this.coRef.collection('members').doc(key), mirror = doc('accounts', key).collection('companies').doc(this.cid);
      const role = normRole(data.role), wh = role !== 'worker' ? '' : clean(data.warehouse), active = data.active === false ? 'لا' : 'نعم';
      const password = String(data.password || '').trim(), now = new Date().toISOString();
      const mine = Object.keys(this.members).find(u => keyOfUser(u) === key);
      const m = mine ? this.members[mine] : (await memRef.get()).data();
      const put = (name, extra) => Object.assign({ Username: name, Role: role, Warehouse_ID: wh, Active: active, Created_At: m && m.Created_At || now }, extra || {});
      const keep = x => { this.members[x.Username] = x; return { success: true }; };

      if (action === 'addUser') {
        if (m) return { success: false, error: 'اسم المستخدم موجود بالفعل' };
        const taken = (await doc('names', key).get()).exists;
        if (!taken) {
          if (!password) return { success: false, error: data.link ? 'مفيش حساب بالاسم ده' : 'أدخل اسم المستخدم وكلمة المرور' };
          if (password.length < 6) return { success: false, error: 'كلمة المرور قصيرة (6 أحرف على الأقل)' };
          const login = await createLogin(password);
          const b = this.db.batch(), rec = put(username);
          b.set(doc('accounts', key), { username, uid: login.uid, home: this.cid, self: false, createdAt: now });
          b.set(doc('names', key), { email: login.email });
          b.set(doc('logins', login.uid), { username, key, at: now });
          b.set(memRef, rec); b.set(mirror, { at: now });
          await b.commit();
          return keep(rec);
        }
        const acc = await account(key);
        if (acc && acc.home === this.cid && !acc.self && password) {
          // موظف قديم في نفس الشركة بيرجع: بكلمة مرور جديدة
          if (password.length < 6) return { success: false, error: 'كلمة المرور قصيرة (6 أحرف على الأقل)' };
          const rec = put(acc.username);
          await resetPassword(key, acc, password, b => { b.set(memRef, rec); b.set(mirror, { at: now }); });
          return keep(rec);
        }
        if (!data.link) return { success: false, code: 'account-exists', error: 'الاسم «' + username + '» عليه حساب موجود على النظام. لو هو نفس الشخص ضيفه للشركة بكلمة مروره الحالية، أو اختار اسم تاني' };
        const rec = put(acc ? acc.username : username);
        const b = this.db.batch();
        b.set(memRef, rec); b.set(mirror, { at: now });
        await b.commit();
        return keep(rec);
      }

      if (!m) return { success: false, error: 'المستخدم غير موجود' };
      const isMe = key === who.key, founder = this.co.createdBy === key;
      if (action === 'deleteUser') {
        if (isMe) return { success: false, error: 'لا يمكنك حذف حسابك الحالي' };
        if (founder) return { success: false, error: 'ده الحساب اللي أنشأ الشركة، مينفعش يتحذف منها' };
        // بيتشال من الشركة دي بس؛ حسابه وعضويته في شركات تانية زي ما هي
        const b = this.db.batch();
        b.delete(memRef); b.delete(mirror);
        await b.commit();
        delete this.members[mine || username];
        return { success: true };
      }
      // updateUser
      if (isMe && role !== 'admin') return { success: false, error: 'لا يمكنك إلغاء صلاحية المدير عن حسابك الحالي' };
      if (isMe && data.active === false) return { success: false, error: 'لا يمكنك إيقاف حسابك الحالي' };
      if (founder && !isMe && (role !== 'admin' || active === 'لا')) return { success: false, error: 'ده الحساب اللي أنشأ الشركة، لازم يفضل مدير' };
      if (password && isMe) return { success: false, error: 'لتغيير كلمة مرورك استخدم «تغيير كلمة المرور»' };
      if (password && password.length < 6) return { success: false, error: 'كلمة المرور قصيرة (6 أحرف على الأقل)' };
      const rec = put(m.Username || username);
      if (password) {
        const acc = await account(key);
        if (!acc || (acc.self && !isOwner(await main().catch(() => null)))) return { success: false, error: 'كلمة مرور الحساب ده بيغيّرها صاحبه بنفسه، أو مدير شركته الأساسية' };
        await resetPassword(key, acc, password, b => b.set(memRef, rec));
      } else await memRef.set(rec);
      return keep(rec);
    }
  }

  /** بيانات حساب (متاحة لصاحبه ولمدير شركته الأساسية ولصاحب النظام) أو null */
  async function account(key) {
    try { const d = await doc('accounts', key).get(); return d.exists ? d.data() : null; }
    catch (e) { if (e && e.code === 'permission-denied') return null; throw e; }
  }
  /** كلمة مرور جديدة = حساب دخول جديد لنفس الاسم؛ الجلسات القديمة بتقف فوراً */
  async function resetPassword(key, acc, password, more, db) {
    const login = await createLogin(password), b = (db || DB()).batch(), doc = (c, id) => (db || DB()).collection(c).doc(id);
    b.update(doc('accounts', key), { uid: login.uid });
    b.set(doc('names', key), { email: login.email });
    b.set(doc('logins', login.uid), { username: acc.username, key, at: new Date().toISOString() });
    if (acc.uid) b.delete(doc('logins', acc.uid));
    if (more) more(b);
    await b.commit();
  }

  /* ---------- الشركات: إنشاء / تعديل / حذف ---------- */
  /**
   * شركة جديدة. لو مفيش حد داخل: حساب جديد (username/password) وشركته الأولى في خطوة واحدة.
   * لو فيه حساب داخل: الشركة بتتعمل باسمه وهو مديرها.
   */
  async function createCompany(name, username, password, more) {
    name = clean(name); more = more || {};
    if (!name) throw new Error('اكتب اسم الشركة');
    const color = Number(more.color) || 0, now = new Date().toISOString();
    const cid = 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    let me = await session(), cred = null;
    const b = DB().batch(), co = doc('companies', cid);
    const m = await main();
    if (!me) {
      username = clean(username); password = String(password || '');
      if (badName(username)) throw new Error('اسم المستخدم غير صالح');
      if (password.length < 6) throw new Error('كلمة المرور 6 أحرف على الأقل');
      const key = keyOfUser(username);
      if (m && m.signup !== 'open') { const x = new Error('النظام شغال بالفعل (' + (m.name || '') + ')، والشركات الجديدة بيعملها صاحب النظام'); x.code = 'signup-closed'; throw x; }
      if ((await doc('names', key).get()).exists) { const x = new Error('اسم المستخدم «' + username + '» محجوز، اختار اسم تاني'); x.code = 'name-taken'; throw x; }
      if (clean(more.mail)) {
        // حساب البريد الأول، وبعده الباقي في نفس الدفعة
        const mail = more.mail; delete more.mail;
        return withRecovery(mail, (uid, m2) => createCompany(name, username, password, Object.assign({}, more, { rec: uid, recMail: m2 })));
      }
      const email = newEmail();
      cred = await app().auth().createUserWithEmailAndPassword(email, password);
      me = { uid: cred.user.uid, key, username };
      b.set(doc('accounts', key), Object.assign({ username, uid: me.uid, home: cid, self: true, createdAt: now }, more.rec ? { rec: more.rec, mail: more.recMail } : {}));
      if (more.rec) b.set(doc('recover', more.rec), { key, username });
      b.set(doc('names', key), { email });
      b.set(doc('logins', me.uid), { username, key, at: now });
    } else {
      if (m && m.signup !== 'open' && m.owner !== me.key) { const x = new Error('إضافة شركات جديدة لصاحب النظام بس'); x.code = 'signup-closed'; throw x; }
      // اللي بيعمل شركته بنفسه حسابه بيبقى مستقل: مدير شركته القديمة ما يقدرش يغيّر كلمة مروره
      const acc = await account(me.key);
      if (acc && !acc.self) b.update(doc('accounts', me.key), { self: true });
    }
    if (!m) b.set(doc('config', 'main'), { owner: me.key, name, signup: 'open', createdAt: now });
    b.set(co, { name, color, createdBy: me.key, createdAt: now, blocked: false, archived: false });
    b.set(co.collection('store').doc('_meta'), { counter: 0, by: me.username, at: now });
    b.set(co.collection('members').doc(me.key), { Username: me.username, Role: 'admin', Warehouse_ID: '', Active: 'نعم', Created_At: now });
    b.set(doc('accounts', me.key).collection('companies').doc(cid), { at: now });
    try { await b.commit(); }
    catch (err) { if (cred) { try { await cred.user.delete(); } catch (x) { /* */ } } throw err; }
    const e = engine(cid);
    await e.ready;
    await e.start();
    const r = await e.request({ action: 'saveSetting', data: { key: 'Shop_Name', value: name } });
    if (!r.success) throw new Error(r.error);
    if (color) await e.request({ action: 'saveSetting', data: { key: 'Shop_Color', value: color } });
    return { cid, user: Object.assign({}, e.me) };
  }
  async function updateCompany(cid, d) {
    const o = {};
    ['name', 'color', 'archived', 'blocked'].forEach(k => { if (d[k] !== undefined) o[k] = d[k]; });
    await doc('companies', cid).update(o);
    if (engines[cid] && engines[cid].co) Object.assign(engines[cid].co, o);
  }
  /** حذف نهائي: كل الجداول والصور والأعضاء. heir: شركة تانية بنديرها، حسابات الموظفين بتتنقل لها عشان كلمات مرورهم تفضل بتتغير */
  async function deleteCompany(cid, heir) {
    const me = await session(); if (!me) throw new Error('سجّل الدخول الأول');
    const ref = doc('companies', cid);
    const [store, files, mem] = await Promise.all([ref.collection('store').get(), ref.collection('files').get(), ref.collection('members').get()]);
    if (engines[cid]) engines[cid].reset();
    if (heir) {
      for (const x of mem.docs) {
        const acc = await account(x.id);
        if (acc && !acc.self && acc.home === cid) await doc('accounts', x.id).update({ home: heir }).catch(() => {});
      }
    }
    const dels = files.docs.concat(store.docs.filter(x => x.id !== '_meta')).map(x => x.ref);
    // الجداول أحجامها كبيرة: دفعات صغيرة
    for (let i = 0; i < dels.length; i += 100) { const b = DB().batch(); dels.slice(i, i + 100).forEach(r => b.delete(r)); await b.commit(); }
    const b = DB().batch();
    mem.docs.forEach(x => { b.delete(doc('accounts', x.id).collection('companies').doc(cid)); b.delete(x.ref); });
    b.delete(ref.collection('store').doc('_meta')); b.delete(ref);
    await b.commit();
    delete engines[cid];
  }
  /** خروج نهائي من شركة (الحساب نفسه بيفضل) */
  async function leaveCompany(cid) {
    const me = await session(), b = DB().batch();
    b.delete(doc('companies', cid).collection('members').doc(me.key));
    b.delete(doc('accounts', me.key).collection('companies').doc(cid));
    if (engines[cid]) engines[cid].reset();
    await b.commit();
    delete engines[cid];
  }

  function engine(cid) { return engines[cid] || (engines[cid] = new CloudEngine(cid)); }

  L.photoFallback = async id => {
    for (const cid of Object.keys(engines)) {
      const e = engines[cid];
      if (!e.me) continue;
      const s = await e.coRef.collection('files').doc(id).get();
      if (s.exists) { const x = s.data(), bin = atob(x.data), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); return { name: x.name, mime: x.mime, bytes }; }
    }
    return null;
  };

  window.DaftryCloud = {
    config, builtIn, autoConfig, engine, session, signIn, signOut, main, setSignup, setSupport, myMail, setMail, forgot, ownerReset, companies, allCompanies,
    createCompany, updateCompany, deleteCompany, leaveCompany, hooks,
    get who() { return who; },
    get projectId() { const c = config(); return c ? c.projectId : ''; },
    /** استهلاك اليوم لكل الشركات المفتوحة على الجهاز (حدود Firebase المجانية للمشروع كله مش لكل شركة) */
    usage() {
      const list = Object.keys(engines).filter(c => engines[c].me).map(c => engines[c].usage());
      if (!list.length) return null;
      const u = Object.assign({}, list[0], { biggest: Object.assign({}, list[0].biggest), companies: list.length });
      list.slice(1).forEach(x => { ['docs', 'total', 'ops', 'writes'].forEach(k => { u[k] += x[k]; }); if (x.biggest.bytes > u.biggest.bytes) u.biggest = x.biggest; });
      return u;
    },
    get available() { return !!config() && !!window.firebase; },
    saveConfig(text) {
      let c = text;
      if (typeof text === 'string') {
        const m = /\{[\s\S]*\}/.exec(text);
        if (!m) throw new Error('الصق كود firebaseConfig كما هو');
        // يقبل صيغة JavaScript (مفاتيح بدون علامات تنصيص)
        c = JSON.parse(m[0].replace(/([{,]\s*)([A-Za-z_]\w*)\s*:/g, '$1"$2":').replace(/'/g, '"').replace(/,\s*}/g, '}'));
      }
      if (!c || !c.apiKey || !c.projectId) throw new Error('إعدادات غير مكتملة (apiKey و projectId مطلوبان)');
      localStorage.setItem('daftry_fb_config', JSON.stringify(c));
      return c;
    }
  };
})();
