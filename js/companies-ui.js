/* تطبيق «الشركات»: كل شركة وأرقامها، بياناتها على الورق (الاسم واللوجو واللون)، مين يدخل على إيه،
 * نسخ الأصناف والعملاء من شركة لشركة، وشاشة صاحب النظام (كل شركات المشروع على Firebase) */
window.DaftryParts.push(() => ({
  coTab: 'list', coLoading: false,
  coEd: { show: false, id: '', name: '', color: 0, phone: '', address: '', tax: '', logo: '', busy: false },
  usrW: { show: false, edit: false, self: false, username: '', password: '', rows: [], busy: false },
  coDelW: { show: false, id: '', name: '', typed: '', cloud: false, busy: false },
  coCopyW: { show: false, from: '', to: {}, what: { materials: true, prices: true, parties: false, settings: false }, busy: false, done: [] },
  sysCos: null, sysQ: '', sysF: '', sysPhone: '', sysBusy: false,
  rstW: { show: false, name: '', pass: '', done: false, busy: false },

  /* اسم الشركة من قايمة الشركات = شغّلها لوحدها (زي Odoo)، والمربع اللي جنبها = اعرضها مع الباقي */
  async pickCo(c) {
    this.navOpen = '';
    const was = this.activeCos.slice();
    this.onlyThisCo();
    if (c.id !== this.company.id && !(await this.switchCompany(c.id))) { this.activeCos = was; this.saveActive(); return false; }
    return true;
  },
  async coScreen(id) {
    if (id === 'companies') this.coTab = 'list';
    if (this.isCloud && !this.sysMain) DaftryCloud.main().then(m => { this.sysMain = m; }).catch(() => {});
    await this.loadAllCos();
  },
  /* بيانات كل شركة ليك دخول عليها (الأرقام والمطابقة ولوحة المجموعة محتاجينها) */
  async loadAllCos() {
    if (this.coLoading) { while (this.coLoading) await new Promise(r => setTimeout(r, 40)); return; }
    this.coLoading = true;
    try {
      if (this.isOffline) await this.unlockLocal();
      await Promise.all(this.companies.filter(c => c.id !== this.company.id && !c.archived && this.sessionOf(c.id)).map(c => this.loadCo(c.id)));
      await this.icRelink();
    } finally { this.coLoading = false; }
  },
  /* سياق كل شركة مفتوحة وبياناتها متحمّلة. want: admin / seeAll */
  coCtxs(want) {
    void this.coTick; void this.data;
    if (!this.company) return [];
    return this.openCompanies.map(c => c.id === this.company.id || this.coData(c.id) ? this.coCtx(c.id, true) : null).filter(x => x && (want === 'admin' ? x.isAdmin : x.seeAll) && !x.limited);
  },
  /* نفس الشركات كبيانات بس للشاشة (سياق الشركة المفتوحة بيفضى أول ما تتقفل أو يخرج المستخدم) */
  get coHeads() { return this.coCtxs('admin').map(x => ({ id: x.company.id, name: x.company.name, bg: 'background:' + this.coColor(x.company) })); },
  coName(id) { const c = this.coById(id); return c ? c.name : ''; },

  /* ---------- الكروت ---------- */
  coFig(x) {
    if (!x || !x.seeAll || x.limited || !(x.data.Warehouses || []).length) return null;
    return memo('co:fig' + this.today(), x.data, () => {
      const t = this.today(), P = x.profitStats(t.slice(0, 7) + '-01', t, '');
      return { cash: x.totalCash, stock: x.stockValue(''), rec: x.totalReceivable, pay: x.totalPayable, sales: P.sellTotal, net: P.netProfit, users: (x.data.Users || []).length };
    });
  },
  get coRows() {
    void this.coTick; void this.data;
    if (!this.company) return [];
    return this.companies.map(c => {
      const cur = c.id === this.company.id, u = this.coUser(c.id), x = cur || this.coData(c.id) ? this.coCtx(c.id, true) : null, fig = this.coFig(x);
      return { c, id: c.id, cur, on: this.isActive(c), locked: !u, user: u ? u.username : '', role: u ? u.role : c.role || '', admin: !!u && u.role === 'admin', logo: x ? this.logoOf(x) : '', has: !!fig, fig: fig || {} };
    }).sort((a, b) => !!a.c.archived - !!b.c.archived || b.cur - a.cur);
  },
  coSub(r) { return [r.locked ? 'محتاجة دخول' : r.user + ' · ' + this.roleName(r.role), r.c.mode === 'cloud' ? 'أونلاين' : 'على الجهاز ده'].join(' · '); },
  /* أوامر الكارت المسموح بيها ليه بس */
  coActs(r) {
    const c = r.c, two = this.companies.filter(z => !z.archived).length > 1, adm = r.admin && !c.archived, items = [];
    const add = (ok, l, i, run, del) => { if (ok) items.push({ l, i, run, del: !!del }); };
    add(adm, 'بيانات الشركة', 'fa-pen', () => this.openCoEd(c));
    add(adm, 'المستخدمين', 'fa-users-gear', () => { this.coTab = 'users'; });
    add(adm && two && this.isAdmin && !r.cur, 'ابعت لها بضاعة', 'fa-dolly', () => this.openIc(null, 'goods', c.id));
    add(adm && two && this.isAdmin && !r.cur, 'ابعت لها فلوس', 'fa-money-bill-transfer', () => this.openIc(null, 'cash', c.id));
    add(adm && two && !r.cur, 'انسخ لها أصناف وأسعار', 'fa-copy', () => this.openCoCopy(c.id));
    add(r.admin, 'نسخة احتياطية', 'fa-download', () => this.coBackup(c));
    add(r.admin && !c.archived && two, 'أرشفة', 'fa-box-archive', () => this.coArchive(c, true));
    add(r.admin && c.archived, 'رجّعها من الأرشيف', 'fa-box-open', () => this.coArchive(c, false));
    add(c.mode === 'cloud' && !c.mine && this.companies.length > 1, 'سيب الشركة', 'fa-right-from-bracket', () => this.coLeave(c), true);
    // شركة على الجهاز ومحدش فاكر كلمة مرورها: مدير الشركة المفتوحة يقدر يحذفها
    add(c.mode === 'cloud' ? r.admin && (c.mine || this.isSystemOwner) : r.admin || (r.locked && this.isAdmin), 'حذف نهائي', 'fa-trash', () => this.openCoDel(c), true);
    return items;
  },
  coMenu(r, el) { this.popAt(el, this.coActs(r), 'co|' + r.id); },

  /* ---------- بيانات الشركة على الورق والشاشة ---------- */
  logoOf(x) { const v = String(x.setting('Shop_Logo', '') || ''); return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : ''; },
  openCoEd(c) {
    const x = this.coCtx(c.id, true);
    if (!x || !x.isAdmin) return this.notify('بيانات الشركة بيعدّلها مديرها', 'error');
    this.coEd = { show: true, id: c.id, name: x.setting('Shop_Name', '') || c.name, color: Number(c.color) || 0, phone: x.setting('Shop_Phone', ''), address: x.setting('Shop_Address', ''), tax: x.setting('Tax_No', ''), logo: this.logoOf(x), busy: false };
  },
  /* اللوجو بيتخزن مع إعدادات الشركة: صورة صغيرة بخلفية شفافة */
  async coLogoPick(ev) {
    const f = ev.target.files && ev.target.files[0]; ev.target.value = '';
    if (!f) return;
    try {
      const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('تعذر قراءة الصورة')); i.src = URL.createObjectURL(f); });
      let k = Math.min(1, 360 / img.width, 200 / img.height), out = '';
      for (let n = 0; n < 5; n++, k *= .75) {
        const cv = document.createElement('canvas'), g = cv.getContext('2d');
        cv.width = Math.max(1, Math.round(img.width * k)); cv.height = Math.max(1, Math.round(img.height * k));
        g.drawImage(img, 0, 0, cv.width, cv.height); out = cv.toDataURL('image/png');
        if (out.length < 90000) break;
      }
      URL.revokeObjectURL(img.src);
      this.coEd.logo = out;
    } catch (e) { this.notify(e.message, 'error'); }
  },
  async saveCoEd() {
    const e = this.coEd, c = this.coById(e.id), name = String(e.name).trim(), x = this.coCtx(e.id, true);
    if (e.busy || !c || !x) return;
    if (!name) return this.notify('اكتب اسم الشركة', 'error');
    const want = { Shop_Name: name, Shop_Color: Number(e.color) || 0, Shop_Phone: String(e.phone).trim(), Shop_Address: String(e.address).trim(), Tax_No: String(e.tax).trim(), Shop_Logo: e.logo };
    const keys = Object.keys(want).filter(k => String(x.setting(k, k === 'Shop_Color' ? 0 : '')) !== String(want[k]));
    e.busy = true;
    try {
      for (let i = 0; i < keys.length; i++) {
        const r = await this.coRequest(c.id, 'saveSetting', { key: keys[i], value: want[keys[i]] }, { withData: i === keys.length - 1 });
        if (!r || !r.success) throw new Error(r && r.error || 'تعذر الحفظ');
      }
      if (c.mode === 'cloud' && (c.name !== name || (Number(c.color) || 0) !== want.Shop_Color)) await DaftryCloud.updateCompany(c.id, { name, color: want.Shop_Color });
      c.name = name; c.color = want.Shop_Color; this.saveCompanies(); this.coTick++;
      e.show = false; this.notify('اتحفظت بيانات الشركة');
    } catch (err) { this.notify(err.message, 'error'); }
    e.busy = false;
  },

  /* ---------- نسخة احتياطية / أرشفة / خروج / حذف ---------- */
  async coBackup(c, quiet) {
    this.loading = true; this.loadingText = 'جاري تجهيز نسخة «' + c.name + '»...';
    let r = null;
    try {
      if (!this.sessionOf(c.id) && c.mode === 'offline') r = { success: true, backup: await DaftryLocal.engine(c.id).exportJSON() };
      else r = await this.coRequest(c.id, 'exportAll');
    } catch (e) { r = { success: false, error: e.message }; }
    this.loading = false; this.loadingText = '';
    if (!r || !r.success || !r.backup) { this.notify(r && r.error || 'تعذر تجهيز النسخة', 'error'); return false; }
    const file = 'daftry-' + this.safeName(c.name) + '-' + this.stampName() + '.json', blob = new Blob([JSON.stringify(r.backup)], { type: 'application/json' });
    if (this.isNative && this.fsPlugin) await this.nativeWrite(this.safeName(c.name) + '/' + file, blob); else this.download(blob, file);
    if (!quiet) this.notify('اتحفظت نسخة «' + c.name + '». ترجع من «استرجاع نسخة» جوه أي شركة');
    return true;
  },
  /* قبل أرشفة أو حذف الشركة المفتوحة: ننقل على شركة تانية */
  async coMoveOff(id) {
    if (!this.company || this.company.id !== id) return true;
    const n = this.openCompanies.find(z => z.id !== id && this.sessionOf(z.id));
    return n ? this.switchCompany(n.id) : false;
  },
  async coArchive(c, on) {
    if (on) {
      if (!(await this.ask('أرشفة «' + c.name + '»: بتختفي من قايمة الشركات وبياناتها بتفضل زي ما هي، وتقدر ترجعها في أي وقت.', 'أرشفة'))) return;
      if (!(await this.coMoveOff(c.id))) return this.notify('افتح شركة تانية الأول', 'error');
    }
    try {
      if (c.mode === 'cloud') { await DaftryCloud.updateCompany(c.id, { archived: on }); await this.refreshCompanies(); }
      else { c.archived = on; this.saveCompanies(); this.coTick++; }
      if (on) this.dropCo(c.id); else this.loadCo(c.id);
      this.notify(on ? 'اتأرشفت «' + c.name + '»' : 'رجعت «' + c.name + '» لقايمة الشركات');
    } catch (e) { this.notify(e.message || 'تعذر الحفظ', 'error'); }
  },
  async coLeave(c) {
    if (!(await this.ask('تسيب «' + c.name + '»؟ مش هتقدر تدخلها تاني غير لما مديرها يضيفك.', 'سيب الشركة'))) return;
    try { await this.coMoveOff(c.id); await DaftryCloud.leaveCompany(c.id); await this.refreshCompanies(); if (!this.company || this.company.id === c.id) { this.closeCompany(); this.openFirst(); } this.notify('سيبت «' + c.name + '»'); }
    catch (e) { this.notify(e.message || 'تعذر الخروج من الشركة', 'error'); }
  },
  openCoDel(c) { this.coDelW = { show: true, id: c.id, name: String(c.name || 'شركة').trim(), typed: '', cloud: c.mode === 'cloud', busy: false }; },
  async coDelete() {
    const w = this.coDelW, c = this.coById(w.id);
    if (w.busy) return;
    if (w.typed.trim() !== w.name) return this.notify('اكتب اسم الشركة زي ما هو عشان نتأكد', 'error');
    w.busy = true;
    try {
      if (c && !(await this.coBackup(c, true)) && !(await this.ask('مقدرناش ناخد نسخة احتياطية من «' + w.name + '». تحذفها من غير نسخة؟', 'احذف من غير نسخة'))) return;
      w.show = false; // النقل لشركة تانية بيسأل لو فيه شاشة مفتوحة، ودي خلصت
      const moved = await this.coMoveOff(w.id);
      if (w.cloud) {
        // حسابات الموظفين اللي شركتهم الأساسية هي المحذوفة بتتنقل لشركة تانية بنديرها عشان كلمات مرورهم تفضل بتتغيّر من عندنا
        const heir = this.companies.find(z => z.mode === 'cloud' && z.id !== w.id && z.role === 'admin');
        await DaftryCloud.deleteCompany(w.id, heir && heir.id);
      } else await DaftryLocal.wipe(w.id);
      this.dropSession(w.id);
      Object.keys(localStorage).filter(k => k.endsWith(':' + w.id)).forEach(k => localStorage.removeItem(k));
      this.companies = this.companies.filter(z => z.id !== w.id); this.saveCompanies();
      if (this.sysCos) this.sysCos = this.sysCos.filter(z => z.id !== w.id);
      if (!moved) { this.closeCompany(); this.storageRemove(CURRENT_KEY); this.boot = 'loading'; await this.initCompany(); }
      else if (w.cloud) await this.refreshCompanies();
      this.notify('اتحذفت «' + w.name + '»' + (c ? '، ونسختها الاحتياطية اتحفظت على الجهاز' : ''));
    } catch (e) { this.notify('تعذر الحذف: ' + (e.message || e), 'error'); }
    finally { w.busy = false; }
  },

  /* ---------- المستخدمين × الشركات (الشركات المسموح بيها لكل مستخدم) ---------- */
  get coPeople() {
    const cos = this.coCtxs('admin'), map = new Map(), me = String(this.user.username).toLowerCase();
    cos.forEach((x, i) => (x.data.Users || []).forEach(u => {
      const k = String(u.Username).toLowerCase(); let p = map.get(k);
      if (!p) map.set(k, p = { u: String(u.Username), me: k === me, n: 0, cells: cos.map(() => ({ no: true })) });
      p.cells[i] = { l: this.roleName(u.Role), r: u.Role, wh: u.Role === 'worker' && u.Warehouse_ID ? x.whName(u.Warehouse_ID) : '', off: u.Active === 'لا', own: x.ownerUser === String(u.Username) };
      p.n++;
    }));
    return [...map.values()].sort((a, b) => b.me - a.me || b.n - a.n || a.u.localeCompare(b.u, 'ar'));
  },
  openCoUsers() { this.go('companies'); this.coTab = 'users'; },
  openUsr(name) {
    const cos = this.coCtxs('admin'), key = String(name || '').toLowerCase();
    if (!cos.length) return this.notify('المستخدمين بيضيفهم مدير الشركة', 'error');
    this.usrW = {
      show: true, edit: !!name, self: !!name && key === String(this.user.username).toLowerCase(), username: name || '', password: '', busy: false,
      rows: cos.map(x => {
        const u = name ? (x.data.Users || []).find(z => String(z.Username).toLowerCase() === key) : null, c = this.coById(x.company.id);
        return { id: c.id, name: c.name, color: this.coColor(c), cloud: c.mode === 'cloud', whs: x.warehouses.map(w => ({ ID: w.ID, Name: w.Name })), was: u ? { role: u.Role, wh: u.Warehouse_ID || '', active: u.Active !== 'لا' } : null,
          role: u ? u.Role : !name && c.id === this.company.id ? 'worker' : '', wh: u ? u.Warehouse_ID || '' : '', active: u ? u.Active !== 'لا' : true };
      })
    };
  },
  async saveUsr() {
    const w = this.usrW, name = w.username.trim(), pass = w.password.trim();
    if (w.busy) return;
    if (!name) return this.notify('اكتب اسم المستخدم', 'error');
    if (!w.edit && !w.rows.some(r => r.role)) return this.notify('اختار دوره في شركة واحدة على الأقل', 'error');
    if (!w.edit && !pass) return this.notify('اكتب كلمة مرور للمستخدم الجديد', 'error');
    const min = w.rows.some(r => r.cloud && r.role) ? 6 : 4;
    if (pass && pass.length < min) return this.notify('كلمة المرور ' + min + ' أحرف على الأقل', 'error');
    const jobs = w.rows.map(r => {
      if (!r.was) return r.role ? { r, act: 'addUser' } : null;
      if (!r.role) return { r, act: 'deleteUser' };
      return pass || r.was.role !== r.role || r.was.wh !== (r.role === 'worker' ? r.wh : '') || r.was.active !== r.active ? { r, act: 'updateUser' } : null;
    }).filter(Boolean);
    if (!jobs.length) { w.show = false; return; }
    const gone = jobs.filter(j => j.act === 'deleteUser').map(j => '«' + j.r.name + '»');
    if (gone.length && !(await this.ask('«' + name + '» مش هيقدر يدخل على ' + gone.join(' و') + '. تكمل؟', 'أيوه، شيله'))) return;
    w.busy = true;
    // مستخدم موجود بيتضاف لشركة تانية على الجهاز: بنفس كلمة مروره الحالية (البصمة بس)
    const src = w.rows.find(r => r.was && !r.cloud), hash = src && !pass ? await DaftryLocal.engine(src.id).userHash(name) : '';
    let known = w.rows.some(r => r.cloud && r.was), sent = false;
    const bad = [];
    for (const { r, act } of jobs) {
      const d = { username: name, role: r.role, warehouse: r.role === 'worker' ? r.wh : '', active: !!r.active };
      if (act === 'addUser') { if (r.cloud && known) d.link = true; else if (pass) d.password = pass; else d.hash = hash; }
      // على Firebase كلمة المرور للحساب كله: مرة واحدة تكفي كل الشركات
      if (act === 'updateUser' && pass && !(r.cloud && sent)) { d.password = pass; if (r.cloud) sent = true; }
      let x = await this.coRequest(r.id, act, d, { withData: true });
      if (x && x.code === 'account-exists') {
        if (await this.ask('«' + name + '» له حساب على النظام في شركة تانية. تضيفه لـ«' + r.name + '» بكلمة مروره الحالية؟', 'أيوه، ضيفه')) x = await this.coRequest(r.id, act, Object.assign(d, { password: '', link: true }), { withData: true });
        else x = { success: false, error: 'اختار اسم مستخدم تاني' };
      }
      if (x && x.success) { if (r.cloud) known = true; r.was = r.role ? { role: r.role, wh: d.warehouse, active: d.active } : null; }
      else bad.push(r.name + ': ' + (x && x.error || 'تعذر الحفظ'));
    }
    w.busy = false;
    if (bad.length) return this.notify(bad.join(' — '), 'error');
    this.usrW = Object.assign({}, w, { show: false, password: '' });
    this.notify(w.edit ? 'اتحفظت صلاحيات «' + name + '»' : 'اتضاف «' + name + '»، ويقدر يدخل دلوقتي');
  },

  /* ---------- نسخ البيانات الأساسية بين الشركات ---------- */
  async openCoCopy(to) {
    this.loading = true; await this.loadAllCos(); this.loading = false;
    const cos = this.coCtxs('admin');
    if (cos.length < 2) return this.notify('لازم تكون مدير في شركتين على الأقل', 'error');
    const from = cos.find(x => x.company.id === this.company.id && x.company.id !== to) || cos.find(x => x.company.id !== to);
    this.coCopyW = { show: true, from: from.company.id, to: to ? { [to]: true } : {}, what: { materials: true, prices: true, parties: false, settings: false }, busy: false, done: [] };
  },
  /* اللي هيحصل قبل ما ندوس: كام صنف هيتضاف وكام سعر هيتغيّر في كل شركة */
  get coCopyPlan() {
    const w = this.coCopyW, x = w.show ? this.coCtxs('admin').find(z => z.company.id === w.from) : null, nm = v => String(v || '').trim();
    if (!x) return [];
    return this.coCtxs('admin').filter(z => z.company.id !== w.from).map(z => {
      const have = {}; z.materials.forEach(m => { have[nm(m.Name)] = m; });
      const have2 = new Set((z.data.Parties || []).map(p => nm(p.Name)));
      let add = 0, price = 0;
      x.materials.forEach(m => { const h = have[nm(m.Name)]; if (!h) add++; else if (x.num(h.Buy_Price) !== x.num(m.Buy_Price) || x.num(h.Sell_Price) !== x.num(m.Sell_Price)) price++; });
      const parties = (x.data.Parties || []).filter(p => !have2.has(nm(p.Name)) && !p.Company_ID).length;
      return { id: z.company.id, name: z.company.name, color: this.coColor(z.company), on: !!w.to[z.company.id], text: [w.what.materials ? (add ? add + ' صنف جديد' : 'كل الأصناف موجودة') : '', w.what.prices && price ? price + ' سعر هيتغيّر' : '', w.what.parties ? parties + ' عميل/مورد جديد' : ''].filter(Boolean).join(' · ') };
    });
  },
  async runCoCopy() {
    const w = this.coCopyW, x = this.coCtxs('admin').find(z => z.company.id === w.from), to = this.coCopyPlan.filter(p => p.on), s = w.what;
    if (w.busy || !x) return;
    if (!to.length) return this.notify('اختار الشركة اللي هتتنسخ لها', 'error');
    if (!s.materials && !s.prices && !s.parties && !s.settings) return this.notify('اختار هتنسخ إيه', 'error');
    const settings = {}; if (s.settings) (x.data.Settings || []).forEach(z => { settings[z.Key] = z.Value; });
    w.busy = true; w.done = [];
    for (const p of to) {
      const have = new Set(this.coCtx(p.id, true).materials.map(m => String(m.Name).trim()));
      const materials = s.materials ? x.data.Materials : s.prices ? (x.data.Materials || []).filter(m => have.has(String(m.Name).trim())) : [];
      const r = await this.coRequest(p.id, 'importMaster', JSON.parse(JSON.stringify({ materials, parties: s.parties ? (x.data.Parties || []).filter(z => !z.Company_ID) : [], settings, prices: s.prices })), { withData: true });
      w.done = w.done.concat([{ name: p.name, ok: !!(r && r.success), text: r && r.success ? [r.materials + ' صنف اتضاف', r.updated + ' سعر اتغيّر', r.parties ? r.parties + ' عميل/مورد' : '', r.settings ? 'والإعدادات' : ''].filter(Boolean).join(' · ') : r && r.error || 'تعذر النسخ' }]);
    }
    w.busy = false;
    this.notify(w.done.every(d => d.ok) ? 'اتنسخت البيانات' : 'فيه شركات متنسخش لها', w.done.every(d => d.ok) ? '' : 'error');
  },

  /* ---------- صاحب النظام: كل الشركات على المشروع ---------- */
  async loadSys() {
    this.coTab = 'system'; this.sysBusy = true; this.loadMail();
    try { this.sysCos = await DaftryCloud.allCompanies(); this.sysMain = await DaftryCloud.main(); this.sysPhone = this.support; }
    catch (e) { this.sysCos = this.sysCos || []; this.notify('تعذر تحميل الشركات: ' + (e.message || e), 'error'); }
    this.sysBusy = false;
  },
  openOwner() { this.go('companies'); return this.loadSys(); },
  sysState(c) { return c.blocked ? 'off' : c.archived ? 'arc' : 'on'; },
  sysOld(c) { return !c.last || Date.now() - new Date(c.last).getTime() > 30 * 864e5; },
  get sysRows() {
    const q = this.sysQ.trim().toLowerCase(), f = this.sysF;
    return (this.sysCos || []).filter(c => (!f || (f === 'idle' ? !c.blocked && this.sysOld(c) : this.sysState(c) === f)) && (!q || (c.name + ' ' + c.createdBy).toLowerCase().includes(q)))
      .sort((a, b) => String(b.last || b.createdAt).localeCompare(String(a.last || a.createdAt)));
  },
  get sysKpis() {
    const l = this.sysCos || [], n = f => l.filter(f).length;
    return [{ f: '', t: 'كل الشركات', n: l.length }, { f: 'on', t: 'شغالة', n: n(c => this.sysState(c) === 'on') }, { f: 'off', t: 'موقوفة', n: n(c => c.blocked) }, { f: 'idle', t: 'من غير حفظ من 30 يوم', n: n(c => !c.blocked && this.sysOld(c)) }];
  },
  get sysUse() { const w = (this.sysCos || []).reduce((s, c) => s + c.writes, 0); return { w, p: Math.round(w / 200) }; },
  async sysSupport() {
    try { await DaftryCloud.setSupport(this.sysPhone); this.sysMain = await DaftryCloud.main(); this.notify(this.support ? 'رقم الدعم بيظهر للعملاء دلوقتي' : 'اتشال رقم الدعم'); }
    catch (e) { this.notify(e.message || 'تعذر الحفظ', 'error'); }
  },
  openRst(name) {
    const abc = 'abcdefghjkmnpqrstuvwxyz23456789', r = crypto.getRandomValues(new Uint32Array(8));
    this.rstW = { show: true, name: name || '', pass: [...r].map(n => abc[n % abc.length]).join(''), done: false, busy: false };
  },
  async saveRst() {
    const w = this.rstW; if (w.busy) return;
    w.busy = true;
    try { w.name = await DaftryCloud.ownerReset(w.name, w.pass); w.done = true; }
    catch (e) { this.notify(e.message || 'تعذر الحفظ', 'error'); }
    finally { w.busy = false; }
  },
  get rstText() { return 'بيانات الدخول على دفتري:\nاسم المستخدم: ' + this.rstW.name + '\nكلمة المرور الجديدة: ' + this.rstW.pass + '\n' + location.origin + location.pathname; },
  async sysSignup(open) {
    try { await DaftryCloud.setSignup(open); this.sysMain = await DaftryCloud.main(); this.coTick++; this.notify(open ? 'أي حد معاه الرابط يقدر يعمل شركته' : 'الشركات الجديدة بيعملها صاحب النظام بس'); }
    catch (e) { this.notify(e.message || 'تعذر الحفظ', 'error'); }
  },
  async sysBlock(c) {
    const on = !c.blocked;
    if (on && !(await this.ask('إيقاف «' + c.name + '»: كل مستخدميها مش هيقدروا يدخلوا لحد ما تشغّلها تاني، وبياناتها بتفضل محفوظة.', 'إيقاف'))) return;
    try {
      if (on && !(await this.coMoveOff(c.id))) return this.notify('افتح شركة تانية الأول', 'error');
      await DaftryCloud.updateCompany(c.id, { blocked: on });
      this.sysCos = this.sysCos.map(z => z.id === c.id ? Object.assign({}, z, { blocked: on }) : z);
      await this.refreshCompanies(); this.notify(on ? 'اتوقفت «' + c.name + '»' : 'اشتغلت «' + c.name + '» تاني');
    } catch (e) { this.notify(e.message || 'تعذر الحفظ', 'error'); }
  }
}));
