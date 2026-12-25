window.DaftryParts.push(() => ({
    /* ---------- الشركات ---------- */
    ck(k) { return k + ':' + (this.company ? this.company.id : ''); },
    get isOffline() { return !!(this.company && this.company.mode === 'offline'); },
    get isCloud() { return !!(this.company && this.company.mode === 'cloud'); },
    get cloudReady() { return !!(window.DaftryCloud && DaftryCloud.available); },
    cloudEngine(id) { return DaftryCloud.engine(id || this.company.id); },
    engineOf(c) { return c.mode === 'cloud' ? DaftryCloud.engine(c.id) : DaftryLocal.engine(c.id); },
    coById(id) { return this.companies.find(c => c.id === id) || null; },
    /* أول حرف مميز من اسم الشركة (من غير «شركة» و«ال») */
    coIni(c) { return String(c && c.name || '').trim().replace(/^(شركة|مؤسسة|مصنع|محل|محلات|مكتب|مجموعة)\s+/, '').replace(/^ال(?=\S{2})/, '').slice(0, 1) || '؟'; },
    coColor(c) { return CO_COLORS[(Number(c && c.color) || 0) % CO_COLORS.length]; },
    saveCompanies() { this.storageSet(COMPANIES_KEY, JSON.stringify(this.companies)); },
    /* الشركات اللي تتفتح (المؤرشفة بتظهر في شاشة الشركات بس) */
    get openCompanies() { return this.companies.filter(c => !c.archived || (this.company && this.company.id === c.id)); },
    get localCompanies() { return this.companies.filter(c => c.mode === 'offline'); },
    /* جلسة كل شركة على الجهاز: { user, token } */
    sessionOf(id) { try { const s = JSON.parse(this.storageGet(SESSION_KEY + ':' + id) || 'null'); return s && s.user && s.token ? s : null; } catch (e) { return null; } },
    saveSession(id, user, token) { this.storageSet(SESSION_KEY + ':' + id, JSON.stringify({ user, token })); this.coTick++; },
    dropSession(id) { this.storageRemove(SESSION_KEY + ':' + id); this.storageRemove(CACHE_KEY + ':' + id); this.dropCo(id); },
    coLocked(c) { void this.coTick; return !this.sessionOf(c.id); },
    coUser(id) { void this.coTick; const s = this.sessionOf(id); return s ? s.user : null; },

    /* تحديث تلقائي لما جهاز آخر يعدّل البيانات */
    hookCloud(c) {
      if (c.mode !== 'cloud' || !this.cloudReady) return;
      let e; try { e = DaftryCloud.engine(c.id); } catch (x) { return; }
      e.onChange = async () => {
        if (!this.isLoggedIn || !this.company) return;
        if (this.company.id !== c.id) { if (this.activeCos.includes(c.id) || this.coData(c.id)) this.loadCo(c.id); return; }
        if (e.me && (e.me.role !== this.user.role || (e.me.warehouse || '') !== (this.user.warehouse || ''))) { this.user = Object.assign({}, e.me); this.saveSession(c.id, this.user, 'firebase'); }
        if (this.loading) return;
        const r = await this.callApi('getAllData');
        if (!r || !r.success || (this.readMode && this.readMode.on) || !this.company || this.company.id !== c.id) return;
        const before = this.pendingApprovals.map(x => x.ID);
        this.applyData(r);
        const fresh = this.pendingApprovals.filter(x => !before.includes(x.ID));
        if (this.isOwner && fresh.length) this.notify('طلب موافقة جديد من ' + fresh[0].User + ': ' + fresh[0].Summary, 'error');
        if (this.seeAll) this.loadAlertAudit();
      };
      e.onAuthLost = () => this.cloudLost(c.id, !e.blocked ? 'تم إيقاف حسابك أو حذفه من «' + c.name + '»' : this.isSystemOwner ? '' : 'صاحب النظام وقّف «' + c.name + '». بياناتها محفوظة وهترجع لما يشغّلها.');
    },

    /* فتح شركة: بياناتها من نسخة الجهاز فوراً، وبعدها من القاعدة. opts.keep = يفضل في نفس الشاشة */
    selectCompany(c, opts) {
      opts = opts || {};
      Object.keys(FORMS0).forEach(k => { this[k] = JSON.parse(FORMS0[k]); });
      this.company = c; this.boot = '';
      this.storageSet(CURRENT_KEY, c.id);
      this.hookCloud(c);
      this.isLoggedIn = false; this.token = ''; this.user = { username: '', role: '' };
      this.data = EMPTY_DATA(); this.localPhotos = {}; this.offlineSnaps = []; this.backupReminder = ''; this.alertAudit = []; this.revAudit = [];
      try { this.gdrive = Object.assign({ email: '', folderId: '', last: '', token: '', exp: 0 }, JSON.parse(this.storageGet('daftry_gdrive:' + c.id) || '{}')); } catch (e) { this.gdrive = { email: '', folderId: '', last: '', token: '', exp: 0 }; }
      this.openRow = ''; this.filter.wh = ''; this.stockWh = ''; this.stockCat = '';
      this.defaultWh = this.storageGet(this.ck('daftry_default_wh')) || '';
      this.revCardLoad();
      this.loadWorkCtx();
      try { this.queue = JSON.parse(this.storageGet(this.ck(QUEUE_KEY)) || '[]'); this.failedQueue = JSON.parse(this.storageGet(this.ck(FAILED_KEY)) || '[]'); } catch (e) { this.queue = []; this.failedQueue = []; }
      this.loadActive();
      const s = this.sessionOf(c.id);
      if (!s) return Promise.resolve(false);
      this.user = s.user; this.token = s.token; this.isLoggedIn = true;
      const ready = this.coData(c.id);
      if (ready) this.applyData(ready, false);
      else { try { const cache = JSON.parse(this.storageGet(this.ck(CACHE_KEY)) || 'null'); if (cache && cache.user === s.user.username) this.applyData(cache.data, false); } catch (e) {} }
      if (opts.keep && this.scr) this.navKeep(); else this.landing();
      return this.fetchData().then(() => {
        if (!this.company || this.company.id !== c.id || !this.isLoggedIn) return false;
        this.flushQueue(); this.afterLogin(!!opts.quiet); this.loadActiveData();
        return true;
      });
    },

    /* ---------- بداية التشغيل ----------
       boot: 'loading' جاري الاتصال، 'setup' أول مرة، 'login' دخول بحساب الأونلاين، 'pick' اختيار شركة على الجهاز،
             'none' الحساب مش مضاف لأي شركة، 'error' تعذر الاتصال، '' جاهز (أو شاشة دخول شركة على الجهاز) */
    async initCompany() {
      if (window.DaftryCloud && DaftryCloud.autoConfig && !DaftryCloud.config()) { try { await DaftryCloud.autoConfig(); } catch (e) { /* */ } }
      const last = this.storageGet(CURRENT_KEY);
      if (!this.cloudReady) {
        // من غير إعدادات Firebase: شركات على الجهاز ده بس
        this.companies = this.localCompanies;
        const c = this.openCompanies.find(x => x.id === last) || (this.openCompanies.length === 1 ? this.openCompanies[0] : null);
        if (c) this.selectCompany(c); else this.boot = this.companies.length ? 'pick' : 'setup';
        return;
      }
      DaftryCloud.hooks.signedOut = msg => this.cloudSignedOut(msg);
      // اتضاف لشركة، أو شركته الموقوفة اشتغلت تاني وهو على شاشة «مفيش شركات»: تتفتح لوحدها
      DaftryCloud.hooks.companies = async () => { if (await this.refreshCompanies() && !this.company && this.boot === 'none') this.openFirst(); };
      const c = this.companies.find(x => x.id === last);
      if (c && this.sessionOf(c.id)) this.selectCompany(c); else this.boot = 'loading';
      try {
        if (await DaftryCloud.session()) {
          await this.refreshCompanies();
          if (!this.company) this.openFirst();
          return;
        }
        if (this.company && this.isCloud) { this.clearCloud(); this.boot = 'loading'; }
        this.sysMain = await DaftryCloud.main();
        if (this.company) return;
        if (this.sysMain) this.boot = 'login';
        else if (this.localCompanies.length) this.boot = 'pick';
        else { this.boot = 'setup'; this.openWizard('cloud'); }
      } catch (e) { this.fbWhy = this.fbNeed(e); if (!this.company) this.boot = 'error'; }
    },
    retryBoot() { this.boot = 'loading'; this.fbWhy = ''; this.initCompany(); },
    /* إعداد ناقص في مشروع Firebase (مش مشكلة نت): أنهي خطوة، ورابط صفحتها في المشروع نفسه */
    fbNeed(e) { const c = String(e && e.code || '').replace('firestore/', ''); return c === 'permission-denied' ? 'rules' : c === 'auth/operation-not-allowed' || c === 'auth/configuration-not-found' ? 'auth' : c === 'not-found' ? 'db' : ''; },
    get fbHelp() {
      const id = this.fbWhy && window.DaftryCloud ? DaftryCloud.projectId : '', url = 'https://console.firebase.google.com/project/' + id + '/';
      return {
        rules: { t: 'فاضل خطوة: قواعد الأمان', s: 'قاعدة البيانات شغالة، بس قواعد الأمان بتاعة «دفتري» لسه متنشرتش على المشروع. انسخها، وافتح صفحة القواعد، وامسح اللي مكتوب، والصقها مكانه، واضغط Publish.', b: 'افتح صفحة القواعد', url: url + 'firestore/rules' },
        auth: { t: 'فاضل خطوة: تسجيل الدخول', s: 'افتح صفحة Authentication واضغط Get started، وبعدها اختار Email/Password وفعّله واضغط Save. وارجع هنا كمّل.', b: 'افتح صفحة Authentication', url: url + 'authentication/providers' },
        db: { t: 'فاضل خطوة: قاعدة البيانات', s: 'افتح صفحة Firestore واضغط Create database، واختار production mode. وبعدها انشر قواعد الأمان.', b: 'افتح صفحة Firestore', url: url + 'firestore' }
      }[this.fbWhy] || {};
    },
    async copyRules() {
      try { const r = await fetch('firestore.rules', { cache: 'no-cache' }); if (!r.ok) throw 0; await this.copyText(await r.text(), 'اتنسخت القواعد. الصقها في صفحة Rules واضغط Publish'); }
      catch (e) { this.notify('تعذر النسخ. القواعد في ملف firestore.rules على GitHub', 'error'); }
    },

    /* شركات الحساب من Firebase: الأسماء والأدوار، ولو اتشال من شركة بتختفي */
    async refreshCompanies() {
      let list, me;
      try { me = await DaftryCloud.session(); if (!me) return false; list = await DaftryCloud.companies(); } catch (e) { return false; }
      const mine = list.filter(c => c.active && !c.blocked);
      this.blockedCos = list.filter(c => c.active && c.blocked).map(c => c.name);
      mine.forEach(c => this.storageSet(SESSION_KEY + ':' + c.id, JSON.stringify({ user: { username: me.username, role: c.role, warehouse: c.role === 'worker' ? c.warehouse : '' }, token: 'firebase' })));
      this.companies.filter(c => c.mode === 'cloud' && !mine.some(x => x.id === c.id)).forEach(c => this.dropSession(c.id));
      this.companies = mine.map(c => ({ id: c.id, name: c.name, mode: 'cloud', color: c.color, role: c.role, archived: c.archived, mine: c.mine, createdAt: c.createdAt })).concat(this.localCompanies);
      this.saveCompanies();
      const cur = this.company && this.coById(this.company.id);
      if (cur) this.company = cur;
      this.coTick++;
      return true;
    },
    /* يفتح آخر شركة اشتغل عليها، أو أول شركة في حسابه */
    openFirst() {
      const list = this.openCompanies.filter(c => c.mode === 'cloud'), c = list.find(x => x.id === this.storageGet(CURRENT_KEY)) || list[0];
      if (c) { this.selectCompany(c); return true; }
      this.company = null; this.isLoggedIn = false; this.boot = 'none';
      this.loadSupport();
      return false;
    },
    clearCloud() {
      this.companies.filter(c => c.mode === 'cloud').forEach(c => this.dropSession(c.id));
      const was = this.isCloud;
      this.companies = this.localCompanies; this.saveCompanies();
      if (was) this.closeCompany();
    },
    closeCompany() {
      this.company = null; this.isLoggedIn = false; this.token = ''; this.user = { username: '', role: '' }; this.data = EMPTY_DATA(); this.activeCos = [];
      this.closeForms(); this.navReset();
    },
    /* خروج من تبويب تاني، أو كلمة المرور اتغيّرت من المدير */
    async cloudSignedOut(msg) {
      const was = this.isCloud || this.boot === 'none';
      this.clearCloud();
      if (!was) return;
      if (msg) this.notify(msg, 'error');
      this.boot = 'login';
      if (!this.sysMain) this.sysMain = await DaftryCloud.main().catch(() => null);
    },
    /* العضوية في شركة واحدة وقفت: باقي الشركات زي ما هي */
    async cloudLost(id, msg) {
      if (msg) this.notify(msg, 'error');
      this.dropSession(id);
      const me = await DaftryCloud.session().catch(() => null);
      if (!me) return this.cloudSignedOut();
      await this.refreshCompanies();
      if (!this.company || this.company.id !== id) return;
      if (this.sessionOf(id)) return this.selectCompany(this.company);
      this.closeCompany();
      this.openFirst();
    },

    /* ---------- التنقل بين الشركات ---------- */
    async switchCompany(id, opts) {
      const c = typeof id === 'string' ? this.coById(id) : id;
      if (!c) return false;
      if (this.company && this.company.id === c.id && this.isLoggedIn) return true;
      if (this.readMode && this.readMode.on) { this.notify('اقفل وضع القراءة الأول', 'error'); return false; }
      if (this.openForms.length && !(await this.ask('فيه شاشة مفتوحة، واللي مكتوب فيها ومتحفظش هيضيع. تنقل على «' + c.name + '»؟', 'أيوه، انقل'))) return false;
      this.closeForms();
      try { await REV_CHAIN; } catch (e) { /* */ }
      if (!this.sessionOf(c.id) && c.mode === 'offline') await this.unlockLocal();
      if (!this.sessionOf(c.id)) { this.askUnlock(c); return false; }
      const prev = this.company, multi = this.activeCos.slice();
      if (prev && this.isLoggedIn) this.setCoData(prev.id, this.data);
      // زي Odoo: لو أكتر من شركة معروضة بيفضلوا معروضين والجديدة هي الأساسية
      const others = multi.length ? multi.concat(prev ? [prev.id] : []).filter(x => x !== c.id) : [];
      this.storageSet(ACTIVE_KEY, JSON.stringify(others));
      await this.selectCompany(c, { keep: true, quiet: true });
      return this.isLoggedIn;
    },
    /* شركة على الجهاز بكلمة مرور مختلفة */
    askUnlock(c) { this.unlockW = { show: true, id: c.id, username: this.user.username || '', password: '' }; },
    async unlockNow() {
      const w = this.unlockW, c = this.coById(w.id);
      if (!c || !w.username || !w.password) return this.notify('أدخل اسم المستخدم وكلمة المرور', 'error');
      const r = await this.engineOf(c).request({ action: 'login', data: { username: w.username, password: w.password } });
      if (!r || !r.success) return this.notify(r && r.error || 'خطأ في تسجيل الدخول', 'error');
      this.saveSession(c.id, r.user, r.token);
      this.unlockW = { show: false, id: '', username: '', password: '' };
      await this.switchCompany(c);
    },
    /* نفس المستخدم بنفس كلمة المرور في شركات تانية على الجهاز: يفتحها من غير ما يكتبها تاني */
    async unlockLocal() {
      if (!this.isOffline || !this.isLoggedIn) return;
      const id = this.company.id, me = this.user.username, e = DaftryLocal.engine(id);
      if (!e.userHash) return;
      const hash = await e.userHash(me);
      for (const c of this.localCompanies) {
        if (c.id === id || this.sessionOf(c.id)) continue;
        try { const s = await DaftryLocal.engine(c.id).openAs(me, hash); if (s) this.saveSession(c.id, s.user, s.token); } catch (x) { /* */ }
      }
    },
    /* شاشات الإدخال المفتوحة (نوافذ التطبيق كلها { show }) */
    get openForms() {
      const app = Alpine.raw(this.rootApp());
      return Object.keys(app).filter(k => {
        if (['toast', 'confirmBox', 'unlockW', 'wizard', 'coSwitch', 'chartTip', 'rowPop'].includes(k)) return false;
        const d = Object.getOwnPropertyDescriptor(app, k);
        return !!(d && d.value && typeof d.value === 'object' && d.value.show === true);
      });
    },
    closeForms() { this.openForms.forEach(k => { this[k].show = false; }); this.queueModal = false; this.plusOpen = false; this.permEd = null; this.capReport = false; this.distReport = false; this.partnersReport = false; this.periodView = null; },
    /* سؤال بنعم/لا كـ Promise */
    ask(message, ok) {
      return new Promise(r => {
        this.confirmBox = { show: true, message, ok: ok || '', fn: () => r(true), no: () => r(false) };
      });
    },

    /* ---------- نسيت كلمة المرور ---------- */
    openForgot() { const u = this.loginForm.username.trim(); this.fgW = { show: true, mail: u.includes('@') ? u : '', sent: false, busy: false }; this.loadSupport(); },
    /* رقم الدعم ممكن يكون اتغيّر بعد ما الشاشة اتفتحت */
    loadSupport() { if (this.cloudReady) DaftryCloud.main().then(m => { this.sysMain = m; }, () => {}); },
    async sendForgot() {
      const w = this.fgW; if (w.busy) return;
      w.busy = true;
      try { await DaftryCloud.forgot(w.mail); w.sent = true; this.loginForm.username = w.mail.trim(); this.loginForm.password = ''; }
      catch (e) { this.notify(e.code === 'auth/too-many-requests' ? 'محاولات كثيرة. انتظر قليلاً ثم حاول مرة أخرى' : e.code === 'auth/network-request-failed' ? 'لا يوجد اتصال بالإنترنت' : e.message || 'تعذر الإرسال', 'error'); }
      finally { w.busy = false; }
    },
    get support() { return (this.sysMain && this.sysMain.support) || ''; },
    askSupport(text) { this.waOpen(this.support, text); },
    /* بريد الاستعادة بتاع الحساب اللي داخل */
    async loadMail() { this.mailW = { show: this.mailW.show, cur: null, mail: '', pass: '', busy: false }; this.mailW.cur = await DaftryCloud.myMail().catch(() => ''); },
    async saveMail() {
      const w = this.mailW; if (w.busy) return;
      if (!w.mail.trim() || !w.pass) return this.notify('اكتب البريد وكلمة المرور الحالية', 'error');
      w.busy = true;
      try { await DaftryCloud.setMail(w.mail, w.pass); this.mailW = { show: false, cur: w.mail.trim().toLowerCase(), mail: '', pass: '', busy: false }; this.notify('اتسجّل بريد الاستعادة'); }
      catch (e) { w.busy = false; this.notify(e.message || 'تعذر الحفظ', 'error'); }
    },

    /* ---------- إنشاء شركة ---------- */
    openWizard(mode) {
      const own = this.isLoggedIn && !!this.company && this.company.mode === (mode === 'cloud' ? 'cloud' : 'offline');
      const color = [...CO_COLORS.keys()].find(i => !this.companies.some(c => (Number(c.color) || 0) === i));
      this.wizard = { show: true, mode, name: '', adminUser: mode === 'cloud' ? '' : 'admin', mail: '', pass: '', pass2: '', status: '', ok: false, cfg: '', color: this.companies.length ? color || 0 : 0, own, from: own && this.isAdmin ? this.company.id : '', copy: { materials: own && this.isAdmin, parties: false, settings: own && this.isAdmin } };
    },
    /* مين يقدر يضيف شركة على السيرفر: صاحب النظام، أو أي حد لو التسجيل مفتوح */
    get canAddCloud() { const m = this.sysMain; void this.coTick; return this.cloudReady && (!m || m.signup === 'open' || !!(DaftryCloud.who && DaftryCloud.who.key === m.owner)); },
    get canAddCompany() { return this.isOffline || !this.cloudReady || this.canAddCloud; },
    get isSystemOwner() { void this.coTick; const m = this.sysMain; return !!(this.cloudReady && m && DaftryCloud.who && DaftryCloud.who.key === m.owner); },
    async newCompany() {
      if (this.isCloud && !this.sysMain) this.sysMain = await DaftryCloud.main().catch(() => null);
      if (!this.canAddCompany) return this.notify('إضافة شركات جديدة لصاحب النظام بس', 'error');
      this.openWizard(this.isCloud || (!this.company && this.cloudReady) ? 'cloud' : 'offline');
    },
    saveCloudConfig(text) {
      try { DaftryCloud.saveConfig(text); this.notify('تم حفظ إعدادات Firebase'); return true; }
      catch (e) { this.notify(e.message, 'error'); return false; }
    },
    async createCloud() {
      const w = this.wizard;
      if (!this.cloudReady && !(w.cfg && this.saveCloudConfig(w.cfg))) return;
      if (!w.name.trim()) return this.notify('اكتب اسم الشركة', 'error');
      const mine = await DaftryCloud.session().catch(() => null);
      if (!mine) {
        if (!w.adminUser.trim()) return this.notify('اكتب اسم المستخدم اللي هتدخل بيه', 'error');
        if (w.pass.length < 6) return this.notify('كلمة المرور 6 أحرف على الأقل', 'error');
        if (w.pass !== w.pass2) return this.notify('كلمتا المرور غير متطابقتين', 'error');
        if (w.mail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(w.mail.trim())) return this.notify('البريد الإلكتروني مش مكتوب صح', 'error');
      }
      if (navigator.onLine === false) return this.notify('إنشاء الشركة يحتاج إنترنت', 'error');
      const master = this.masterData(w);
      this.fbWhy = '';
      this.loading = true; this.loadingText = 'جاري إنشاء الشركة...';
      let r;
      try { r = await DaftryCloud.createCompany(w.name, w.adminUser, w.pass, { color: w.color, mail: mine ? '' : w.mail }); }
      catch (e) {
        this.loading = false; this.loadingText = '';
        const code = e && e.code;
        this.fbWhy = this.fbNeed(e);
        if (this.fbWhy) return this.notify(this.fbHelp.t, 'error');   // الخطوة ورابطها بيظهروا في نفس الشاشة
        if (code === 'signup-closed' && !mine) { this.wizard.show = false; this.sysMain = await DaftryCloud.main().catch(() => null); this.boot = 'login'; return this.notify(e.message + '. سجّل الدخول بحسابك', 'error'); }
        return this.notify('تعذر إنشاء الشركة: ' + (e.message || e), 'error');
      }
      this.wizard.show = false;
      this.saveSession(r.cid, r.user, 'firebase');
      await this.refreshCompanies();
      this.sysMain = await DaftryCloud.main().catch(() => this.sysMain);
      if (master) await this.coRequest(r.cid, 'importMaster', master);
      this.loading = false; this.loadingText = '';
      const c = this.coById(r.cid) || { id: r.cid, name: w.name.trim(), mode: 'cloud', color: w.color, role: 'admin' };
      if (!this.coById(c.id)) { this.companies = this.companies.concat([c]); this.saveCompanies(); }
      this.closeForms();
      await this.selectCompany(this.coById(c.id));
    },
    /* الأصناف والعملاء والإعدادات اللي هتتنسخ من شركة مفتوحة للشركة الجديدة (من غير أرصدة ولا حركات) */
    masterData(w) {
      const x = w.from && w.from === (this.company && this.company.id) ? this : null;
      if (!x || !(w.copy.materials || w.copy.parties || w.copy.settings)) return null;
      const settings = {};
      if (w.copy.settings) (x.data.Settings || []).forEach(s => { settings[s.Key] = s.Value; });
      return JSON.parse(JSON.stringify({ materials: w.copy.materials ? x.data.Materials : [], parties: w.copy.parties ? x.data.Parties : [], settings, prices: true }));
    },
    async createOffline() {
      const w = this.wizard;
      const name = w.name.trim();
      // شركة تانية على نفس الجهاز: بنفس المستخدم الحالي وكلمة مروره
      const own = w.own && !w.pass, u = own ? this.user.username : (w.adminUser || 'admin').trim();
      if (!name) return this.notify('اكتب اسم الشركة', 'error');
      if (!own && w.pass.length < 4) return this.notify('كلمة المرور 4 أحرف على الأقل', 'error');
      if (!own && w.pass !== w.pass2) return this.notify('كلمتا المرور غير متطابقتين', 'error');
      const id = 'c-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const master = this.masterData(w);
      this.loading = true; this.loadingText = 'جاري إنشاء قاعدة البيانات على الجهاز...';
      let session;
      try {
        const e = DaftryLocal.engine(id);
        const ok = r => { if (!r || !r.success) throw new Error(r && r.error || 'خطأ'); return r; };
        const hash = own ? await DaftryLocal.engine(this.company.id).userHash(u) : DaftryLocal.sha256Hex('scrap::' + w.pass.trim());
        const T = ok(await e.request({ action: 'login', data: { username: 'admin', password: 'admin' } })).token;
        const req = (action, data, token) => e.request({ action, data, token: token || T }).then(ok);
        await req('saveSetting', { key: 'Shop_Name', value: name });
        if (w.color) await req('saveSetting', { key: 'Shop_Color', value: w.color });
        if (u === 'admin') await req('updateUser', { username: 'admin', role: 'admin', hash });
        else await req('addUser', { username: u, hash, role: 'admin' });
        session = await e.openAs(u, hash);
        if (!session) throw new Error('تعذر تجهيز المستخدم');
        if (u !== 'admin') await req('deleteUser', { username: 'admin' }, session.token);
        if (master) await req('importMaster', master, session.token);
      } catch (err) {
        this.loading = false; this.loadingText = '';
        if (window.DaftryLocal) await DaftryLocal.wipe(id);
        return this.notify('تعذر إنشاء الشركة: ' + err.message, 'error');
      }
      this.loading = false; this.loadingText = '';
      this.companies = this.companies.concat([{ id, name, mode: 'offline', color: w.color, createdAt: new Date().toISOString() }]); this.saveCompanies();
      this.saveSession(id, session.user, session.token);
      this.closeForms(); this.wizard.show = false;
      await this.selectCompany(this.coById(id));
    },
    /* رابط التطبيق للموظفين: يفتحوه ويسجّلوا دخول باسم المستخدم وكلمة المرور */
    get joinLink() { return APP_URL; },
    loadScript(src) {
      return new Promise((resolve, reject) => {
        if (document.querySelector('script[data-src="' + src + '"]')) return resolve();
        const sc = document.createElement('script'); sc.src = src; sc.dataset.src = src;
        sc.onload = resolve; sc.onerror = () => reject(new Error('تعذر تحميل ' + src));
        document.head.appendChild(sc);
      });
    },
    async showInvite() {
      try { await this.loadScript('vendor/qrcode.min.js'); } catch (e) { return this.notify(e.message, 'error'); }
      const qr = qrcode(0, 'M'); qr.addData(this.joinLink); qr.make();
      this.qrW = { show: true, svg: qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true }), link: this.joinLink };
    },
    async copyText(text, msg) {
      try { await navigator.clipboard.writeText(text); }
      catch (e) { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch (x) {} t.remove(); }
      this.notify(msg || 'تم النسخ');
    },
    /* ---------- تحديثات التطبيق ---------- */
    async checkUpdate() {
      if (location.protocol !== 'http:' && location.protocol !== 'https:' && !this.isNative) return;
      try {
        const r = await fetch((this.isNative ? APP_URL : '') + 'version.json?t=' + Date.now(), { cache: 'no-store' });
        const v = await r.json();
        const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
        if (v && v.version && newer(v.version, APP_VERSION)) this.updateInfo = v;
      } catch (e) {}
    },
    openUpdate() {
      if (!this.isNative) return this.reloadApp();
      window.open(this.updateInfo && this.updateInfo.apk || 'https://github.com/sindbadmasry/daftry/releases/latest/download/daftry.apk', '_system');
    },
    /** تحديث نسخة الويب: مسح الكاش وتحديث الـ Service Worker ثم إعادة التحميل */
    async reloadApp() {
      try { const keys = await caches.keys(); await Promise.all(keys.filter(k => k.startsWith('daftry-')).map(k => caches.delete(k))); } catch (e) {}
      try { const regs = await navigator.serviceWorker.getRegistrations(); await Promise.all(regs.map(r => r.update().catch(() => {}))); } catch (e) {}
      location.reload();
    },

    /* ---------- ملفات الجهاز (داخل تطبيق الأندرويد) ---------- */
    get fsPlugin() { return window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.Filesystem; },
    blobToBase64(blob) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); }); },
    async nativeWrite(path, blob) {
      const FS = this.fsPlugin, data = await this.blobToBase64(blob);
      const full = 'Daftry/' + path;
      try { await FS.writeFile({ path: full, data, directory: 'DOCUMENTS', recursive: true }); return { directory: 'DOCUMENTS', path: full, label: 'Documents/' + full }; }
      catch (e) { await FS.writeFile({ path: full, data, directory: 'DATA', recursive: true }); return { directory: 'DATA', path: full, label: 'ملفات التطبيق/' + full, internal: true }; }
    },
    async nativeShare(files, title) {
      try {
        const uris = [];
        for (const f of files) uris.push((await this.fsPlugin.getUri({ path: f.path, directory: f.directory })).uri);
        await Capacitor.Plugins.Share.share({ title: title || 'دفتري', files: uris });
      } catch (e) { /* أغلق المستخدم نافذة المشاركة */ }
    },
    safeName(s) { return String(s || 'company').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'company'; },

    /* ---------- النظام الأوفلاين: نسخ تلقائي وصور ---------- */
    async afterLogin(quiet) {
      this.updateReminder();
      this.autoGoogleUpload();
      this.securityAfterLogin(quiet);
      if (this.isCloud && !this.sysMain) DaftryCloud.main().then(m => { this.sysMain = m; this.coTick++; }, () => {});
      if (!this.isOffline) return;
      this.unlockLocal();
      await this.autoLocalBackup();
      this.refreshSnaps();
    },
    async autoLocalBackup() {
      const cid = this.company.id, name = this.company.name, today = this.today();
      if (this.storageGet('daftry_lastauto:' + cid) === today) { this.updateReminder(); return; }
      try {
        const json = JSON.stringify(await DaftryLocal.engine(cid).exportJSON());
        await DaftryLocal.saveSnapshot(cid, json, 14);
        if (this.isNative) {
          const w = await this.nativeWrite(this.safeName(name) + '/auto/daftry-backup-' + today + '.json', new Blob([json], { type: 'application/json' }));
          try {
            const dir = 'Daftry/' + this.safeName(name) + '/auto';
            const list = (await this.fsPlugin.readdir({ path: dir, directory: 'DOCUMENTS' })).files.map(f => f.name || f).filter(n => /\.json$/.test(n)).sort();
            for (const n of list.slice(0, Math.max(list.length - 14, 0))) await this.fsPlugin.deleteFile({ path: dir + '/' + n, directory: 'DOCUMENTS' });
          } catch (e) {}
        }
        this.storageSet('daftry_lastauto:' + cid, today);
        if (!this.driveSyncOn) this.storageSet('daftry_lastext:' + cid, today);
      } catch (e) { /* لا نوقف العمل بسبب النسخ التلقائي */ }
      this.updateReminder();
    },
    /* ---------- Google Drive الخاص بصاحب الشركة (تسجيل دخول بحسابه هو) ---------- */
    get driveSyncOn() { return !!(window.DAFTRY_CONFIG && DAFTRY_CONFIG.enableDriveSync); },
    get driveReady() { return this.driveSyncOn && !!(window.DAFTRY_CONFIG && DAFTRY_CONFIG.googleClientId) && (!this.isNative || !!(window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.SocialLogin)); },
    saveGdrive() { this.storageSet('daftry_gdrive:' + this.company.id, JSON.stringify(this.gdrive)); },
    reminderAction() { if (this.driveReady && !this.gdrive.email) this.connectGoogle(); else if (this.driveReady) this.uploadToGoogle(true); else this.backupNow(); },
    /** يرجع توكن صالح، ولو انتهى يطلب من المستخدم تسجيل الدخول (يحتاج ضغطة من المستخدم) */
    async googleToken() {
      const g = this.gdrive;
      if (g.token && g.exp > Date.now() + 60000) return g.token;
      const clientId = DAFTRY_CONFIG.googleClientId;
      const scopes = ['https://www.googleapis.com/auth/drive.file', 'https://www.googleapis.com/auth/userinfo.email'];
      let token, expiresIn = 3600;
      if (this.isNative) {
        const SL = Capacitor.Plugins.SocialLogin;
        if (!this._slReady) { await SL.initialize({ google: { webClientId: clientId } }); this._slReady = true; }
        const r = await SL.login({ provider: 'google', options: { scopes } });
        token = r && r.result && r.result.accessToken && r.result.accessToken.token;
        if (!token) throw new Error('لم يتم منح صلاحية Drive');
      } else {
        await this.loadScript('https://accounts.google.com/gsi/client');
        token = await new Promise((resolve, reject) => {
          const tc = google.accounts.oauth2.initTokenClient({
            client_id: clientId, scope: scopes.join(' '),
            callback: r => { if (r && r.access_token) { expiresIn = Number(r.expires_in) || 3600; resolve(r.access_token); } else reject(new Error(r && r.error_description || 'تم إلغاء تسجيل الدخول')); },
            error_callback: e => reject(new Error(e && e.type === 'popup_closed' ? 'تم إغلاق نافذة تسجيل الدخول' : 'تعذر فتح نافذة تسجيل الدخول'))
          });
          tc.requestAccessToken(g.email ? { prompt: '', login_hint: g.email } : { prompt: 'consent' });
        });
      }
      g.token = token; g.exp = Date.now() + expiresIn * 1000;
      this.saveGdrive();
      return token;
    },
    async gapi(url, opts = {}) {
      const token = await this.googleToken();
      const r = await fetch(url, Object.assign({}, opts, { headers: Object.assign({ Authorization: 'Bearer ' + token }, opts.headers || {}) }));
      if (r.status === 401) { this.gdrive.token = ''; this.gdrive.exp = 0; this.saveGdrive(); throw new Error('انتهت صلاحية الدخول، اضغط مرة أخرى'); }
      if (!r.ok) throw new Error('خطأ من Google Drive (' + r.status + ')');
      return r.status === 204 ? null : r.json();
    },
    async connectGoogle() {
      if (!this.driveReady) return;
      try {
        this.gdrive.token = ''; this.gdrive.exp = 0;
        await this.googleToken();
        const info = await this.gapi('https://www.googleapis.com/oauth2/v3/userinfo');
        this.gdrive.email = info.email || 'حساب Google';
        this.saveGdrive();
        this.notify('تم ربط ' + this.gdrive.email);
        await this.uploadToGoogle(true);
      } catch (e) { this.loading = false; this.notify(e.message || 'تعذر تسجيل الدخول', 'error'); }
    },
    async disconnectGoogle() {
      const token = this.gdrive.token;
      try {
        if (this.isNative) await Capacitor.Plugins.SocialLogin.logout({ provider: 'google' });
        else if (token && window.google && google.accounts) google.accounts.oauth2.revoke(token, () => {});
      } catch (e) {}
      this.gdrive = { email: '', folderId: '', last: '', token: '', exp: 0 };
      this.saveGdrive();
      this.notify('تم فصل حساب Google من هذا الجهاز');
    },
    async googleFolder() {
      const g = this.gdrive, api = 'https://www.googleapis.com/drive/v3/files';
      if (g.folderId) {
        try { const f = await this.gapi(api + '/' + g.folderId + '?fields=id,trashed'); if (f && !f.trashed) return g.folderId; } catch (e) { if (/انتهت/.test(e.message)) throw e; }
      }
      const name = 'نسخ دفتري - ' + (this.setting('Shop_Name', '') || this.company.name);
      const q = encodeURIComponent("mimeType='application/vnd.google-apps.folder' and trashed=false and name='" + name.replace(/'/g, "\\'") + "'");
      const found = await this.gapi(api + '?q=' + q + '&fields=files(id)&spaces=drive');
      g.folderId = found.files && found.files[0] ? found.files[0].id : (await this.gapi(api + '?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder' }) })).id;
      this.saveGdrive();
      return g.folderId;
    },
    async googleUploadFile(folderId, name, blob) {
      const boundary = 'daftry' + Date.now().toString(36);
      const meta = JSON.stringify({ name, parents: [folderId] });
      const body = new Blob(['--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + meta + '\r\n--' + boundary + '\r\nContent-Type: ' + (blob.type || 'application/octet-stream') + '\r\n\r\n', blob, '\r\n--' + boundary + '--']);
      return this.gapi('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body });
    },
    /** رفع نسخة (Excel + ملف استرجاع) على Drive صاحب الشركة، والاحتفاظ بآخر 30 نسخة */
    async uploadToGoogle(manual) {
      if (!this.driveReady || !this.gdrive.email) return false;
      if (manual) { this.loading = true; this.loadingText = 'جاري الرفع على Google Drive...'; }
      try {
        const res = await this.callApi('exportAll');
        if (!res || !res.success) throw new Error(res && res.error || 'تعذر تجهيز النسخة');
        await this.ensureXLSX();
        const json = JSON.stringify(res.backup), xlsx = this.buildXlsx(res.backup);
        const folderId = await this.googleFolder();
        const stamp = 'daftry-backup-' + this.stampName();
        await this.googleUploadFile(folderId, stamp + '.json', new Blob([json], { type: 'application/json' }));
        await this.googleUploadFile(folderId, stamp + '.xlsx', xlsx);
        try {
          const list = await this.gapi('https://www.googleapis.com/drive/v3/files?q=' + encodeURIComponent("'" + folderId + "' in parents and trashed=false") + '&fields=files(id,name)&pageSize=500');
          const stamps = [...new Set((list.files || []).map(f => f.name.replace(/\.(json|xlsx)$/, '')))].sort().reverse();
          const drop = stamps.slice(30);
          for (const f of (list.files || []).filter(f => drop.includes(f.name.replace(/\.(json|xlsx)$/, '')))) await this.gapi('https://www.googleapis.com/drive/v3/files/' + f.id, { method: 'DELETE' });
        } catch (e) {}
        this.gdrive.last = new Date().toISOString();
        this.saveGdrive();
        this.storageSet('daftry_lastext:' + this.company.id, this.today());
        this.updateReminder();
        if (manual) this.notify('تم رفع النسخة على Google Drive (' + this.gdrive.email + ')');
        return true;
      } catch (e) {
        if (manual) this.notify(e.message || 'فشل الرفع', 'error');
        return false;
      } finally {
        if (manual) { this.loading = false; this.loadingText = ''; }
      }
    },
    /* رفع تلقائي مرة يومياً لو تسجيل الدخول ما زال صالحاً (بدون أي نافذة) */
    autoGoogleUpload() {
      const g = this.gdrive;
      if (!this.isAdmin || !this.driveReady || !g.email || (g.last && this.dateKey(g.last) === this.today())) return;
      if (g.token && g.exp > Date.now() + 60000) this.uploadToGoogle(false);
    },
    /* تذكير يومي لمدير الشركة بأخذ نسخة على Google Drive الخاص به (في النظامين) */
    updateReminder() {
      if (!this.company || !this.isAdmin) { this.backupReminder = ''; return; }
      const last = this.storageGet('daftry_lastext:' + this.company.id);
      if (last === this.today()) { this.backupReminder = ''; return; }
      const days = last ? Math.floor((new Date(this.today()) - new Date(last)) / 864e5) : null;
      const where = this.driveSyncOn ? 'على Google Drive الخاص بك' : 'احتياطية';
      this.backupReminder = (days === null ? 'لم تأخذ أي نسخة ' + where + ' بعد' : 'آخر نسخة ' + where + ' منذ ' + days + (days === 1 ? ' يوم' : ' أيام')) + ' — خذ نسخة اليوم';
    },
    async refreshSnaps() { if (!this.isOffline) return; const id = this.company.id, l = await DaftryLocal.listSnapshots(id); if (this.company && this.company.id === id) this.offlineSnaps = l; },
    async downloadSnapshot(key) {
      const json = await DaftryLocal.getSnapshot(key);
      const name = 'daftry-backup-' + key.split(':').slice(1).join(':').slice(0, 16).replace(/[T:]/g, '_') + '.json';
      await this.saveFile(name, new Blob([json], { type: 'application/json' }), true);
    },
    async restoreSnapshot(key) {
      const b = JSON.parse(await DaftryLocal.getSnapshot(key));
      this.restoreW = { show: true, backup: b, counts: Object.keys(b.sheets).filter(n => b.sheets[n].rows.length).map(n => [SHEET_LABELS[n] || n, b.sheets[n].rows.length]), error: '', code: '', input: '' };
    },
    /** حفظ ملف: تنزيل في المتصفح، أو حفظ في ملفات الموبايل + مشاركة داخل التطبيق */
    async saveFile(name, blob, share) {
      if (this.isNative && this.fsPlugin) {
        const w = await this.nativeWrite(this.safeName(this.company ? this.company.name : '') + '/' + name, blob);
        if (share) await this.nativeShare([w], name);
        return w;
      }
      this.download(blob, name);
      return { label: 'التنزيلات/' + name };
    },

    storageGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    storageSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    storageRemove(k) { try { localStorage.removeItem(k); } catch (e) {} },
}));
