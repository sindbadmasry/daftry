/* محرك العروض بأسلوب Odoo: قايمة، كانبان، رسم، جدول محوري، تقويم.
 * كل موديل (js/odoo-models.js) بيعرّف حقوله مرة واحدة، والمحرك بيعمل البحث والفلاتر والتجميع والترتيب والصفحات والتصدير،
 * وبيعرض سجلات كل الشركات المختارة مع بعض (كل سجل بيتحسب بسياق شركته).
 * العرض بيترسم كنص HTML مرة واحدة لكل تغيير (أسرع بكتير مع آلاف الحركات)، والضغطات بتتسمع من مكان واحد. */
const DO = window.DO = { models: {}, actions: {}, fns: [], last: null, mem: {}, chart: null };
DO.esc = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
DO.fn = f => { DO.fns.push(f); return ' data-fn="' + (DO.fns.length - 1) + '"'; };
DO.ic = (i, cls) => '<i class="' + (/^fa-(brands|regular)/.test(i) ? i : 'fa-solid ' + i) + (cls ? ' ' + cls : '') + '"></i>';
DO.badge = (t, cls) => t === '' || t === null || t === undefined ? '' : '<span class="o-badge ' + (cls ? 'ob-' + cls : '') + '">' + DO.esc(t) + '</span>';
DO.PAGE = 80;
DO.TYPES = { list: ['قايمة', 'fa-list-ul'], kanban: ['كروت', 'fa-table-cells-large'], graph: ['رسم بياني', 'fa-chart-column'], pivot: ['جدول محوري', 'fa-table-cells'], calendar: ['تقويم', 'fa-calendar-days'] };
DO.GRAN = { day: 'يوم', week: 'أسبوع', month: 'شهر', quarter: 'ربع سنة', year: 'سنة' };
DO.MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

/* مفتاح وعنوان التجميع لحقل (التاريخ بيتجمع باليوم/الأسبوع/الشهر...) — بيرجع مصفوفة عشان الحقول متعددة القيم */
DO.groupKeys = function (app, M, g, row) {
  if (g === '__co') return [{ k: row.co, l: row.c.company.name }];
  const [f, gran] = g.split(':'), F = M.fields[f];
  if (!F) return [{ k: '', l: '—' }];
  const v = F.v(row.r, row.c);
  if (gran || F.t === 'date' || F.t === 'datetime') {
    const d = app.dateKey(v);
    if (!d) return [{ k: '', l: 'من غير تاريخ' }];
    const y = d.slice(0, 4), m = +d.slice(5, 7);
    if (gran === 'year') return [{ k: y, l: y }];
    if (gran === 'quarter') { const q = Math.ceil(m / 3); return [{ k: y + '-Q' + q, l: 'الربع ' + q + ' ' + y }]; }
    if (gran === 'week') { const w = app.weekStart(d); return [{ k: w, l: 'أسبوع ' + (+w.slice(8)) + ' ' + DO.MONTHS[+w.slice(5, 7) - 1] }]; }
    if (gran === 'day') return [{ k: d, l: (+d.slice(8)) + ' ' + DO.MONTHS[m - 1] + (y === app.today().slice(0, 4) ? '' : ' ' + y) }];
    return [{ k: d.slice(0, 7), l: DO.MONTHS[m - 1] + ' ' + y }];
  }
  if (F.t === 'many') { const a = [...new Set((v || []).map(x => String(x || '').trim()).filter(Boolean))]; return a.length ? a.map(x => ({ k: x, l: x })) : [{ k: '', l: 'بدون' }]; }
  if (F.map) { const m = F.map[v]; return [{ k: String(v), l: m ? m[0] : String(v || 'بدون'), s: Object.keys(F.map).indexOf(String(v)) }]; }
  if (F.t === 'bool') return [{ k: v ? '1' : '', l: v ? 'نعم' : 'لا' }];
  const s = String(v === undefined || v === null ? '' : v).trim();
  return [{ k: s, l: s || 'بدون' }];
};
DO.tree = function (app, M, rows, grp, depth) {
  if (depth >= grp.length) return null;
  const g = grp[depth], map = new Map();
  rows.forEach(x => DO.groupKeys(app, M, g, x).forEach(b => {
    let n = map.get(b.k);
    if (!n) map.set(b.k, n = { k: b.k, l: b.l, s: b.s, rows: [] });
    n.rows.push(x);
  }));
  const isDate = /:/.test(g) || ['date', 'datetime'].includes((M.fields[g] || {}).t);
  const list = [...map.values()].sort((a, b) => a.s !== undefined && b.s !== undefined ? a.s - b.s : isDate ? (a.k < b.k ? 1 : -1) : (a.k === '') - (b.k === '') || String(a.l).localeCompare(String(b.l), 'ar'));
  list.forEach(n => { n.sub = DO.tree(app, M, n.rows, grp, depth + 1); });
  return list;
};
DO.sum = (F, rows) => rows.reduce((s, x) => { const v = F.v(x.r, x.c); return s + (Number(v && typeof v === 'object' ? v.v : v) || 0); }, 0);

window.DaftryParts.push(() => ({
  /* ---------- الحالة: المسار (breadcrumb)، والعرض المفتوح هو آخر عنصر ---------- */
  nav: [], scr: 'home', vwQ: '', vwMenu: '', vwHtml: '', vwInfo: { n: 0, from: 0, to: 0, pages: 1, sel: 0, idx: -1, base: 0, stack: false }, vwTickN: 0, chartTable: false,
  rowPop: { show: false, x: 0, y: 0, up: false, items: [] },

  get vw() { return this.nav.length ? this.nav[this.nav.length - 1] : null; },
  get vwOn() { return this.scr === 'view' && !!this.vw && !this.launcher; },
  get vwA() { const v = this.vw; return v ? DO.actions[v.act] || null : null; },
  get vwM() { const a = this.vwA; return a ? DO.models[a.model] : null; },
  get vwRec() { const v = this.vw; return !!(v && v.rec); },
  get vwT() { const v = this.vw; return v ? v.type : ''; },
  /* فلتر المخزن: على السجل نفسه (M.wh)، أو على الكميات زي شاشة الأصناف (M.whKey) */
  get vwWhOn() { const M = this.vwM; return !!(M && (M.wh || M.whKey)) && this.warehouses.length > 1; },
  get vwWh() { const M = this.vwM; return !M ? '' : M.whKey ? this[M.whKey] : M.wh ? this.filter.wh : ''; },
  vwWhSet(id) { const M = this.vwM, on = String(this.vwWh) === String(id) ? '' : id; if (M.whKey) this[M.whKey] = on; else this.filter.wh = on; this.vw.page = 0; },
  vwTick() { this.vwTickN++; },
  get vwTypes() { const A = this.vwA; return A ? this.vwTypesOf(A) : []; },
  icCls(i) { return /^fa-(brands|regular)/.test(i || '') ? i : 'fa-solid ' + (i || ''); },
  /* أول الصفحة: على الكمبيوتر العرض بيتحرك لوحده تحت شريط التحكم */
  vwTop() { try { const b = document.querySelector('.o-vbox'); if (b) b.scrollTop = 0; window.scrollTo({ top: 0 }); } catch (e) { /* */ } },

  /* الشركات المعروضة من غير تتبع تفاعلي (للحساب السريع) */
  vwCos() {
    const raw = this.rawApp(), out = [raw];
    (raw.activeCos || []).forEach(id => { const c = this.coCtx(id, true); if (c && c !== raw) out.push(c); });
    return out;
  },

  /* ---------- فتح شاشة ---------- */
  vwEntry(act, o) {
    const A = DO.actions[act], mem = DO.mem[act] || {};
    const phone = !this.deskW && window.innerWidth < 768, types = this.vwTypesOf(A);
    let type = mem.type || A.type || types[0];
    if (phone && type === 'list' && types.includes('kanban')) type = 'kanban';
    if (!types.includes(type)) type = types[0];
    const flt = {}; (A.def || []).forEach(k => { flt[k] = true; });
    const fav = this.favDefault(act);
    const e = Object.assign({ act, type, rec: '', tab: 0, texts: [], fv: [], cf: [], flt, grp: (A.grp || []).slice(), sort: null, page: 0, open: {}, sel: {}, ms: '', ct: '', pr: null, pc: null, pm: null, cal: '' }, fav || {}, o || {});
    if (!types.includes(e.type)) e.type = type;
    return e;
  },
  vwTypesOf(A) { const M = DO.models[A.model]; return A.views || M.views || ['list', 'kanban', 'pivot', 'graph'].concat(M.date || M.calDate ? ['calendar'] : []); },
  /* حاجات ملهاش معنى في الشاشة دي (نوع الفاتورة في شاشة المبيعات مثلاً) */
  vwHid(A, k) { return !!(A && A.hide && A.hide.includes(k)); },
  openAct(act, o) { if (!DO.actions[act]) return; this.nav = [this.vwEntry(act, o)]; this.vwShow(); },
  pushAct(act, o) { if (!DO.actions[act]) return; this.nav = this.nav.concat([this.vwEntry(act, o)]); this.vwShow(); },
  vwShow() {
    const A = this.vwA; if (!A) return;
    this.closeForms();
    this.scr = 'view'; this.launcher = false; this.currentTab = A.tab || 'view'; this.curAppId = A.app;
    if (['parties', 'cash', 'exp'].includes(this.currentTab)) this.accTab = this.currentTab;
    this.sideOpen = false; this.newMenu = false; this.plusOpen = false; this.vwQ = ''; this.vwMenu = ''; this.navOpen = ''; this.rowPop.show = false;
    this.vwTop();
  },
  /* مسار الصفحة: كل شاشة، والسجل المفتوح منها */
  get vwCrumbs() {
    void this.vwTickN;
    const out = [];
    this.nav.forEach((n, i) => {
      const A = DO.actions[n.act]; if (!A) return;
      out.push({ l: n.title || A.name, go: () => { this.nav = this.nav.slice(0, i + 1).map((x, j) => j === i ? Object.assign({}, x, { rec: '' }) : x); this.vwShow(); } });
      if (n.rec) { const x = this.vwFind(n.act, n.rec); out.push({ l: x ? DO.models[A.model].title(x.r, x.c) : 'سجل محذوف', go: () => { this.nav = this.nav.slice(0, i + 1); this.vwShow(); } }); }
    });
    return out;
  },
  vwFind(act, key) {
    const A = DO.actions[act], M = DO.models[A.model], cos = this.vwCos();
    const i = String(key).indexOf('|'), co = key.slice(0, i), id = key.slice(i + 1), c = cos.find(x => x.company && x.company.id === co);
    if (!c) return null;
    const r = M.rows(c).find(z => String(M.key(z)) === id);
    return r ? { c, r, co, k: key } : null;
  },
  vwOpen(k) { const v = this.vw; if (!v) return; if (this.vwA.open) { const x = this.vwFind(v.act, k); if (x) return this.vwA.open(x.r, this, x.co); } v.rec = k; v.tab = 0; this.rowPop.show = false; this.vwMenu = ''; this.vwTop(); },
  vwClose() { const v = this.vw; if (v && v.rec) v.rec = ''; else if (this.nav.length > 1) { this.nav = this.nav.slice(0, -1); this.vwShow(); } },
  /* فتح سجل معين من أي مكان (البحث العام، أزرار ذكية...) */
  openRec(act, id, coId) { const co = coId || this.company.id; this.openAct(act, { rec: co + '|' + id }); },
  pushRec(act, id, coId) { this.pushAct(act, { rec: (coId || this.company.id) + '|' + id }); },

  /* تنفيذ أمر على سجل: لو من شركة تانية بننقل عليها الأول وبعدين ننفذ على نفس السجل */
  async coRun(row, fn, M) {
    if (row.co === this.company.id) { const same = M && M.key ? M.rows(this).find(z => String(M.key(z)) === String(M.key(row.r))) : null; return fn(same || row.r, this); }
    const model = M || this.vwM, key = String(model.key(row.r));
    if (!(await this.switchCompany(row.co))) return;
    const r = model.rows(this).find(z => String(model.key(z)) === key);
    if (!r) return this.notify('السجل مش موجود دلوقتي', 'error');
    return fn(r, this);
  },

  /* ---------- البيانات بعد البحث والفلترة ---------- */
  vwData(v) {
    const raw = this.rawApp(), A = DO.actions[v.act], M = DO.models[A.model], cos = this.vwCos();
    let rows = [];
    cos.forEach(c => { if (M.show && !M.show(c)) return; const co = c.company.id; M.rows(c).forEach(r => { if (!A.dom || A.dom(r, c)) rows.push({ c, r, co, k: co + '|' + M.key(r) }); }); });
    const base = rows.length, f = raw.filter;
    if (M.date && !A.noPeriod && v.type !== 'calendar' && !v.all && (f.from || f.to)) rows = rows.filter(x => { const d = raw.dateKey(M.date(x.r)); return !!d && (!f.from || d >= f.from) && (!f.to || d <= f.to); });
    if (M.wh && f.wh) rows = rows.filter(x => x.c === raw && [].concat(M.wh(x.r, x.c)).map(String).includes(String(f.wh)));
    if (M.whKey && raw[M.whKey]) rows = rows.filter(x => x.c === raw);
    (M.filters || []).forEach(g => { const on = g.filter(z => v.flt[z.id]); if (on.length) rows = rows.filter(x => on.some(z => z.f(x.r, x.c))); });
    if (v.flt.__mine) rows = rows.filter(x => String(x.r.User || '') === String(x.c.user.username));
    (v.cf || []).forEach(z => { const F = M.fields[z.f]; if (F) rows = rows.filter(x => this.cfTest(F, z, x)); });
    const by = {}; v.fv.forEach(z => { (by[z.f] = by[z.f] || []).push(String(z.v)); });
    Object.keys(by).forEach(g => { rows = rows.filter(x => DO.groupKeys(raw, M, g, x).some(b => by[g].includes(String(b.k)))); });
    const qs = v.texts.concat([raw.vwQ]).map(q => String(q || '').trim().toLowerCase()).filter(Boolean);
    if (qs.length) rows = rows.filter(x => { const s = M.search(x.r, x.c).map(z => String(z === undefined || z === null ? '' : z).toLowerCase()).join('\n'); return qs.every(q => s.includes(q)); });
    // الترتيب
    const so = v.sort || A.sort || M.sort;
    if (so) {
      const F = so.k === '__co' ? { t: 'text', v: (r, c) => c.company.name } : M.fields[so.k];
      if (F) {
        const val = x => { const z = F.v(x.r, x.c); if (F.t === 'date' || F.t === 'datetime') return new Date(z).getTime() || 0; if (z && typeof z === 'object' && !Array.isArray(z)) return Number(z.v) || 0; return ['money', 'num', 'qty', 'pct', 'price'].includes(F.t) ? Number(z) || 0 : Array.isArray(z) ? z.join() : String(z === undefined || z === null ? '' : z); };
        rows = rows.map((x, i) => ({ x, i, s: val(x) })).sort((a, b) => (typeof a.s === 'number' ? a.s - b.s : a.s.localeCompare(b.s, 'ar')) * so.d || a.i - b.i).map(z => z.x);
      }
    }
    return { A, M, cos, rows, base, multi: cos.length > 1, so };
  },

  /* ---------- الأعمدة ---------- */
  vwFieldOk(F, cos) { return !F.show || cos.some(c => F.show(c)); },
  vwAllCols(v) { const A = DO.actions[v.act], M = DO.models[A.model], cos = this.vwCos(); return Object.keys(M.fields).filter(k => !M.fields[k].nolist && !this.vwHid(A, k) && this.vwFieldOk(M.fields[k], cos)); },
  vwColsOn(v) {
    const A = DO.actions[v.act], M = DO.models[A.model], all = this.vwAllCols(v);
    let saved = null; try { saved = JSON.parse(this.storageGet('daftry_cols:' + v.act) || 'null'); } catch (e) { /* */ }
    // مع كذا شركة فيه عمود «الشركة» زيادة، فعمود «المستخدم» بيستخبى (وتقدر تظهره من زرار الأعمدة) عشان الجدول ييجي على قد الشاشة
    const list = saved || A.list || M.list, many = !saved && this.vwCos().length > 1;
    return (saved ? all.filter(k => list.includes(k)) : list.filter(k => all.includes(k) && !(many && k === 'User')));
  },
  vwColToggle(k) {
    const v = this.vw, on = this.vwColsOn(v), all = this.vwAllCols(v);
    const next = on.includes(k) ? on.filter(x => x !== k) : all.filter(x => on.includes(x) || x === k);
    if (!next.length) return;
    this.storageSet('daftry_cols:' + v.act, JSON.stringify(next)); this.vwTick();
  },
  get vwColMenu() { void this.vwTickN; const v = this.vw; if (!v || this.vwMenu !== 'cols') return []; const on = this.vwColsOn(v), M = this.vwM; return this.vwAllCols(v).map(k => ({ k, l: M.fields[k].l, on: on.includes(k) })); },
  vwColReset() { this.storageRemove('daftry_cols:' + this.vw.act); this.vwTick(); },

  /* محتوى الخلية: h نص HTML، و t نص عادي (للتصدير والطباعة) */
  vwText(F, x) {
    const v = F.v(x.r, x.c);
    if (F.s) return F.s(v, x.r, x.c);
    switch (F.t) {
      case 'money': return Number(v) || F.zero ? x.c.fmt(v) : '';
      case 'num': return v === '' || v === null || v === undefined ? '' : x.c.fmt(v);
      case 'pct': return v === '' || v === null || v === undefined ? '' : x.c.fmt(v) + '%';
      case 'qty': { const o = v || {}; return o.v === '' || o.v === undefined ? '' : x.c.qfmt(x.c.numT(o.v, o.u)) + ' ' + x.c.unitT(o.u); }
      case 'price': { const o = v || {}; return Number(o.v) ? x.c.fmt(x.c.kgU(o.u) ? x.c.rnd(x.c.num(o.v) * 1000, 2) : o.v) : ''; }
      case 'date': return x.c.fmtDate(v);
      case 'datetime': return x.c.fmtDate(v, true);
      case 'many': return (v || []).filter(Boolean).join('، ');
      case 'bool': return v ? 'نعم' : '';
      default: return F.map ? (F.map[v] || [v])[0] : v === undefined || v === null ? '' : String(v);
    }
  },
  vwCell(F, x) {
    if (F.h) return F.h(x.r, x.c);
    const t = this.vwText(F, x), e = DO.esc(t);
    if (F.map) { const m = F.map[F.v(x.r, x.c)]; return m ? DO.badge(m[0], m[1]) : e; }
    if (F.t === 'user' && t) return '<span class="o-usr"><i style="--cc:' + DO.hue(t) + '">' + DO.esc(t.slice(0, 1)) + '</i>' + e + '</span>';
    if (F.t === 'bool') return t ? DO.ic('fa-circle-check', 'o-yes') : '';
    if ((F.t === 'money' || F.t === 'num' || F.t === 'price') && !t) return '<span class="o-nil">—</span>';
    if (F.t === 'many') return '<span class="o-clip" title="' + e + '">' + e + '</span>';
    return e;
  },

  /* ---------- الرسم ---------- */
  vwRender() {
    // الحاجات اللي أي تغيير فيها يعيد الرسم
    // اللي كان عليه المؤشر ومكان التمرير بالعرض بيرجعوا زي ما هم بعد الرسم
    const box = document.querySelector('.o-view'), wrap = box && box.querySelector('.o-list-wrap, .o-kcols, .o-pivot-wrap'), left = wrap ? wrap.scrollLeft : 0, act = document.activeElement;
    let at = ''; if (box && act && act !== box && box.contains(act)) { const k = act.closest('[data-k]'), a = ['data-chk', 'data-chkall', 'data-act', 'data-keb', 'data-sort', 'data-g', 'data-pv', 'data-bar'].find(z => act.hasAttribute(z)); at = (k ? '[data-k="' + CSS.escape(k.dataset.k) + '"]' : '') + (a ? (k && act !== k ? ' ' : '') + '[' + a + '="' + CSS.escape(act.getAttribute(a)) + '"]' : ''); }
    void this.data; void this.coTick; void this.activeCos.length; void this.vwTickN; void this.filter.from; void this.filter.to; void this.filter.wh; void this.stockWh; void this.vwQ; void this.deskW; void this.chartTable;
    if (!this.isLoggedIn || !this.company || !this.vwOn) return;
    void JSON.stringify(this.nav);
    const v = Alpine.raw(this.rawApp().nav[this.nav.length - 1]), A = DO.actions[v.act];
    if (!A) return;
    DO.fns = [];
    const D = DO.last = this.vwData(v);
    DO.last.v = v;
    let html = '';
    if (v.rec) html = this.vwFormHtml(v, D);
    else if (v.type === 'kanban') html = this.vwKanban(v, D);
    else if (v.type === 'graph') html = this.vwGraph(v, D);
    else if (v.type === 'pivot') html = this.vwPivot(v, D);
    else if (v.type === 'calendar') html = this.vwCalendar(v, D);
    else html = this.vwList(v, D);
    if (!v.rec && A.kpis && v.type !== 'calendar') html = this.vwKpis(A) + html;
    const n = D.rows.length, pages = Math.max(1, Math.ceil(n / DO.PAGE));
    let idx = -1; if (v.rec) idx = D.rows.findIndex(x => x.k === v.rec);
    this.vwInfo = { n, pages, from: n ? v.page * DO.PAGE + 1 : 0, to: Math.min(n, (v.page + 1) * DO.PAGE), sel: Object.keys(v.sel).filter(k => v.sel[k]).length, idx, base: D.base, stack: !!(DO.chart && DO.chart.stack) };
    // علامة السالب على شمال الرقم حتى لو السطر من اليمين للشمال
    this.vwHtml = html.replace(/>(\s*)-(?=\d)/g, '>$1\u200e-');
    if (left || at) this.$nextTick(() => {
      const w = left && document.querySelector('.o-view .o-list-wrap, .o-view .o-kcols, .o-view .o-pivot-wrap'), f = at && document.querySelector('.o-view ' + at);
      if (w) w.scrollLeft = left;
      if (f && document.activeElement === document.body) f.focus({ preventScroll: true });
    });
  },
  vwKpis(A) {
    const list = (A.kpis(this) || []).filter(Boolean); if (!list.length) return '';
    return '<div class="o-kpis">' + list.map(k => '<button type="button" class="o-kpi" ' + (k.run ? DO.fn(k.run) : 'disabled') + '><b class="' + (k.c || '') + '">' + DO.esc(k.v) + '</b><small>' + DO.esc(k.l) + '</small></button>').join('') + '</div>';
  },
  vwEmpty(D, extra) {
    const v = this.vw, hid = D.base > 0;
    return '<div class="o-empty">' + DO.ic(hid ? 'fa-filter-circle-xmark' : (D.A.icon || 'fa-folder-open')) + '<b>' + DO.esc(hid ? 'مفيش نتايج بالفلاتر دي' : (D.A.empty || 'مفيش ' + D.A.name + ' لسه')) + '</b>'
      + '<p>' + DO.esc(hid ? 'فيه ' + D.base + ' سجل برة الفلتر الحالي' : (D.A.hint || '')) + '</p>'
      + (hid ? '<button class="o-btn" ' + DO.fn(() => this.vwClearAll()) + '>امسح كل الفلاتر</button>' : this.vwCanNew ? '<button class="o-btn o-pri" ' + DO.fn(ev => this.vwNew(ev)) + '>جديد</button>' : '') + (extra || '') + '</div>' + (v ? '' : '');
  },

  vwList(v, D) {
    const { M, A, rows, multi } = D, e = DO.esc, cols = this.vwColsOn(v);
    if (!rows.length) return this.vwEmpty(D);
    const fs = cols.map(k => ({ k, F: M.fields[k] }));
    if (multi) fs.splice(1, 0, { k: '__co', F: { l: 'الشركة', v: (r, c) => c.company.name, h: (r, c) => '<span class="co-tag"><i style="background:' + this.coColor(c.company) + '"></i>' + e(c.company.name) + '</span>' } });
    const isN = F => ['money', 'num', 'qty', 'pct', 'price'].includes(F.t), quick = (M.acts || []).filter(a => a.q), any = (M.acts || []).length > 0;
    const so = D.so || {};
    const th = fs.map(({ k, F }) => '<th class="s' + (isN(F) ? ' n' : '') + (so.k === k ? ' on' : '') + '" data-sort="' + k + '">' + e(F.l) + '<i class="fa-solid ' + (so.k !== k ? 'fa-sort' : so.d > 0 ? 'fa-sort-up' : 'fa-sort-down') + '"></i></th>').join('');
    const tr = x => {
      const deco = M.deco ? M.deco(x.r, x.c) : '';
      return '<tr class="r' + (deco ? ' d-' + deco : '') + (v.sel[x.k] ? ' sel' : '') + '" data-k="' + e(x.k) + '" tabindex="0"><td class="o-chk"><input type="checkbox" data-chk ' + (v.sel[x.k] ? 'checked' : '') + ' aria-label="اختيار"></td>'
        + fs.map(({ F }) => '<td class="' + (isN(F) ? 'n ' : '') + (F.cls ? (typeof F.cls === 'function' ? F.cls(x.r, x.c) : F.cls) : '') + '">' + this.vwCell(F, x) + '</td>').join('')
        + '<td class="o-ra">' + (any ? quick.filter(a => !a.show || a.show(x.r, x.c)).map(a => '<button type="button" class="ib" data-act="' + a.id + '" title="' + e(a.l) + '">' + DO.ic(a.i, a.ic || '') + '</button>').join('') + (this.vwHasActs(x, M) ? '<button type="button" class="ib ib-k" data-keb title="اختيارات تانية">' + DO.ic('fa-ellipsis-vertical') + '</button>' : '') : '') + '</td></tr>';
    };
    const firstN = Math.max(1, fs.findIndex(({ F }) => F.sum)), hasSum = fs.some(({ F }) => F.sum);
    const sums = rs => fs.slice(firstN).map(({ F }) => '<td class="' + (isN(F) ? 'n' : '') + '">' + (F.sum ? e(this.vwSum(F, rs)) : '') + '</td>').join('');
    let body = '';
    if (v.grp.length) {
      const T = DO.tree(this.rawApp(), M, rows, v.grp, 0);
      const so2 = v.sort && fs.find(z => z.k === v.sort.k && z.F.sum);
      const walk = (list, path, depth) => {
        if (so2) list.sort((a, b) => (DO.sum(so2.F, a.rows) - DO.sum(so2.F, b.rows)) * v.sort.d);
        list.forEach(n => {
          const p = path + '/' + n.k, open = !!v.open[p];
          body += '<tr class="o-g" data-g="' + e(p) + '" tabindex="0"><td colspan="' + (hasSum ? firstN + 1 : fs.length + 1) + '" style="padding-right:' + (12 + depth * 22) + 'px">' + DO.ic(open ? 'fa-caret-down' : 'fa-caret-left') + '<b>' + e(n.l) + '</b> <span>(' + n.rows.length + ')</span></td>' + (hasSum ? sums(n.rows) : '') + '<td></td></tr>';
          if (!open) return;
          if (n.sub) walk(n.sub, p, depth + 1);
          else { const lim = v.open['+' + p] || DO.PAGE; n.rows.slice(0, lim).forEach(x => { body += tr(x); }); if (n.rows.length > lim) body += '<tr class="o-more" data-gmore="' + e(p) + '"><td colspan="' + (fs.length + 2) + '">اعرض كمان (' + (n.rows.length - lim) + ')</td></tr>'; }
        });
      };
      walk(T, '', 0);
    } else body = rows.slice(v.page * DO.PAGE, (v.page + 1) * DO.PAGE).map(tr).join('');
    const selRows = rows.filter(x => v.sel[x.k]), base = selRows.length ? selRows : rows;
    const all = rows.length && rows.slice(v.page * DO.PAGE, (v.page + 1) * DO.PAGE).every(x => v.sel[x.k]);
    return '<div class="dtable-wrap o-list-wrap"><table class="dtable o-list"><thead><tr><th class="o-chk"><input type="checkbox" data-chkall ' + (all ? 'checked' : '') + ' aria-label="اختيار الكل"></th>' + th
      + '<th class="o-ra"><button type="button" data-cols title="الأعمدة">' + DO.ic('fa-sliders') + '</button></th></tr></thead><tbody>' + body + '</tbody>'
      + (hasSum ? '<tfoot><tr class="dt-foot"><td colspan="' + (firstN + 1) + '">' + e((selRows.length ? selRows.length + ' محدد من ' : '') + rows.length + ' ' + (rows.length === 1 ? 'سجل' : 'سجل')) + '</td>' + sums(base) + '<td></td></tr></tfoot>' : '<tfoot><tr class="dt-foot"><td colspan="' + (fs.length + 2) + '">' + rows.length + ' سجل</td></tr></tfoot>')
      + '</table></div>';
  },
  /* مجموع عمود: الكميات بتتجمع لكل وحدة لوحدها */
  vwSum(F, rows) {
    if (F.t !== 'qty') { const s = DO.sum(F, rows); return this.fmt(this.round(s)); }
    const u = {};
    rows.forEach(x => { const o = F.v(x.r, x.c) || {}; if (Number(o.v)) { const un = this.unitT(o.u) || ''; u[un] = (u[un] || 0) + this.numT(o.v, o.u); } });
    const ks = Object.keys(u);
    return ks.length ? ks.slice(0, 2).map(k => this.qfmt(u[k]) + ' ' + k).join(' + ') + (ks.length > 2 ? ' …' : '') : '';
  },

  vwCard(M, x, v, multi) {
    const e = DO.esc, k = M.card(x.r, x.c, this), deco = M.deco ? M.deco(x.r, x.c) : '';
    const quick = (M.acts || []).filter(a => a.q && (!a.show || a.show(x.r, x.c))).slice(0, 4);
    return '<div class="o-card' + (deco ? ' d-' + deco : '') + (v.sel[x.k] ? ' sel' : '') + '" data-k="' + e(x.k) + '" tabindex="0"' + (k.bar ? ' style="border-inline-start:3px solid ' + k.bar + '"' : '') + '>'
      + '<div class="o-card-h">' + (k.av ? '<span class="o-av" style="--cc:' + (k.avc || DO.hue(k.t)) + '">' + (k.avi ? DO.ic(k.avi) : e(k.av)) + '</span>' : '')
      + '<div class="min-w-0 flex-1"><b class="o-card-t">' + e(k.t) + '</b>' + (k.s ? '<small>' + e(k.s) + '</small>' : '') + '</div>'
      + (this.vwHasActs(x, M) ? '<button type="button" class="ib ib-k rm-btn" data-keb title="اختيارات تانية">' + DO.ic('fa-ellipsis-vertical') + '</button>' : '') + '</div>'
      + (k.lines && k.lines.length ? '<div class="o-card-l">' + k.lines.filter(Boolean).map(l => Array.isArray(l) ? '<p><span>' + e(l[0]) + '</span><b class="' + (l[2] || '') + '">' + e(l[1]) + '</b></p>' : '<p>' + e(l) + '</p>').join('') + '</div>' : '')
      + (k.html || '')
      + '<div class="o-card-f">' + (multi ? '<span class="co-tag"><i style="background:' + this.coColor(x.c.company) + '"></i>' + e(x.c.company.name) + '</span>' : '') + (k.b || []).filter(b => b && b[0]).map(b => DO.badge(b[0], b[1])).join('') + '<span class="flex-1"></span>' + (k.v !== undefined && k.v !== '' ? (k.vl ? '<small class="o-card-vl">' + e(k.vl) + '</small>' : '') + '<b class="o-card-v ' + (k.vc || '') + '">' + e(k.v) + '</b>' : '') + '</div>'
      + (quick.length ? '<div class="o-card-a">' + quick.map(a => '<button type="button" data-act="' + a.id + '">' + DO.ic(a.i, a.ic || '') + ' ' + e(a.s || a.l) + '</button>').join('') + '</div>' : '')
      + '</div>';
  },
  vwKanban(v, D) {
    const { M, rows, multi } = D, e = DO.esc;
    if (!rows.length) return this.vwEmpty(D);
    if (v.grp.length) {
      const T = DO.tree(this.rawApp(), M, rows, v.grp.slice(0, 1), 0), mk = this.vwMeasure(v, D), F = mk !== '__n' ? M.fields[mk] : null;
      return '<div class="o-kcols">' + T.map(n => {
        const p = '/' + n.k, lim = v.open['+' + p] || 30, fold = v.open['-' + p];
        return '<section class="o-kcol' + (fold ? ' fold' : '') + '"><header data-kfold="' + e(p) + '"><b>' + e(n.l) + '</b><span>' + n.rows.length + '</span>' + (F ? '<em>' + e(this.vwSum(F, n.rows)) + '</em>' : '') + '</header>'
          + (fold ? '' : n.rows.slice(0, lim).map(x => this.vwCard(M, x, v, multi)).join('') + (n.rows.length > lim ? '<button class="o-kmore" data-gmore="' + e(p) + '">اعرض كمان (' + (n.rows.length - lim) + ')</button>' : '')) + '</section>';
      }).join('') + '</div>';
    }
    return '<div class="o-kan">' + rows.slice(v.page * DO.PAGE, (v.page + 1) * DO.PAGE).map(x => this.vwCard(M, x, v, multi)).join('') + '</div>';
  },

  /* ---------- الجدول المحوري ---------- */
  vwMeasures(M, cos) { return Object.keys(M.fields).filter(k => M.fields[k].sum && this.vwFieldOk(M.fields[k], cos || this.vwCos())); },
  vwMeasure(v, D) { const l = this.vwMeasures(D.M, D.cos); return v.ms === '__n' || (v.ms && l.includes(v.ms)) ? v.ms : (D.A.ms && l.includes(D.A.ms) ? D.A.ms : l.find(k => D.M.fields[k].t === 'money') || l[0] || '__n'); },
  vwMName(M, k) { return k === '__n' ? 'العدد' : M.fields[k].l; },
  /* كمية خانة في الجدول المحوري: رقم لو كلها بالطن، ولو فيه وحدات تانية (قطعة، متر) كل وحدة لوحدها */
  vwQty(F, rows) { return this.vwSum(F, rows).replace(/^(-?[\d,.]+) طن$/, '$1'); },
  /* قيمة المقياس: الكميات بالطن */
  vwAgg(M, k, rows) {
    if (k === '__n') return rows.length;
    const F = M.fields[k];
    if (F.t !== 'qty') return this.round(DO.sum(F, rows));
    return this.rnd(rows.reduce((s, x) => { const o = F.v(x.r, x.c) || {}; return s + this.numT(o.v, o.u); }, 0), 3);
  },
  vwGName(M, g) { if (g === '__co') return 'الشركة'; const [f, gr] = g.split(':'); return (M.fields[f] || {}).l + (gr ? ' (' + DO.GRAN[gr] + ')' : ''); },
  vwGroupables(D) {
    const M = D.M, out = [];
    if (D.multi) out.push('__co');
    Object.keys(M.fields).forEach(k => { const F = M.fields[k]; if (!F.g || this.vwHid(D.A, k) || !this.vwFieldOk(F, D.cos)) return; if (F.t === 'date' || F.t === 'datetime') ['day', 'week', 'month', 'quarter', 'year'].forEach(g => out.push(k + ':' + g)); else out.push(k); });
    return out;
  },
  vwPivotCfg(v, D) {
    const P = D.A.pivot || D.M.pivot || {}, ok = this.vwGroupables(D);
    const rows = (v.pr || (v.grp.length ? v.grp : P.r || [ok[0]])).filter(Boolean), cols = (v.pc || P.c || []).filter(Boolean);
    let ms = (v.pm || P.m || [this.vwMeasure(v, D)]).filter(k => k === '__n' || this.vwMeasures(D.M, D.cos).includes(k));
    if (!ms.length) ms = ['__n'];
    return { rows, cols, ms };
  },
  vwPivot(v, D) {
    const { M, rows } = D, e = DO.esc, raw = this.rawApp();
    if (!rows.length) return this.vwEmpty(D);
    const C = this.vwPivotCfg(v, D), T = DO.tree(raw, M, rows, C.rows, 0) || [], CT = C.cols.length ? DO.tree(raw, M, rows, C.cols.slice(0, 1), 0) : [];
    const cg = C.cols[0]; if (cg && /:/.test(cg)) CT.reverse();
    const cut = CT.slice(0, 24), inCol = (rs, k) => rs.filter(x => DO.groupKeys(raw, M, cg, x).some(b => String(b.k) === String(k)));
    const cell = (rs, bold) => C.ms.map(m => { const a = rs.length ? this.vwAgg(M, m, rs) : 0; return '<td class="n' + (bold ? ' tot' : '') + (a < 0 ? ' neg' : '') + '">' + (rs.length && a ? e((M.fields[m] || {}).t === 'qty' ? this.vwQty(M.fields[m], rs) : this.fmt(a)) : '') + '</td>'; }).join('');
    const line = (rs, bold) => cut.map(c => cell(inCol(rs, c.k), bold)).join('') + cell(rs, true);
    let body = '<tr class="o-pt"><th data-pv="root">' + DO.ic(v.open['p-'] ? 'fa-square-plus' : 'fa-square-minus') + 'الإجمالي</th>' + line(rows, true) + '</tr>';
    const walk = (list, path, depth) => list.forEach(n => {
      const p = path + '/' + n.k, open = n.sub && v.open['p' + p];
      body += '<tr><th style="padding-right:' + (12 + (depth + 1) * 18) + 'px" ' + (n.sub ? 'data-pv="' + e(p) + '"' : '') + '>' + (n.sub ? DO.ic(open ? 'fa-square-minus' : 'fa-square-plus') : '<i class="o-dot"></i>') + '<span ' + DO.fn(() => this.vwDrill(C.rows.slice(0, depth + 1), (path + '/' + n.k).split('/').slice(1), D, n)) + ' class="o-lnk">' + e(n.l) + '</span></th>' + line(n.rows) + '</tr>';
      if (open) walk(n.sub, p, depth + 1);
    });
    if (!v.open['p-']) walk(T, '', 0);
    const span = C.ms.length;
    return '<div class="o-pivot-wrap"><table class="o-pivot"><thead>' + (cut.length ? '<tr><th rowspan="' + (span > 1 ? 2 : 1) + '">' + e(C.rows.map(g => this.vwGName(M, g)).join(' › ')) + '</th>' + cut.map(c => '<th colspan="' + span + '">' + e(c.l) + '</th>').join('') + '<th colspan="' + span + '">الإجمالي</th></tr>' : '')
      + (span > 1 || !cut.length ? '<tr>' + (cut.length ? '' : '<th>' + e(C.rows.map(g => this.vwGName(M, g)).join(' › ')) + '</th>') + cut.concat([0]).map(() => C.ms.map(m => '<th class="n">' + e(this.vwMName(M, m)) + '</th>').join('')).join('') + '</tr>' : '')
      + '</thead><tbody>' + body + '</tbody></table>' + (CT.length > cut.length ? '<p class="o-note">معروض أول ' + cut.length + ' عمود من ' + CT.length + '</p>' : '') + '</div>';
  },
  /* من الرسم أو الجدول المحوري لقايمة السجلات نفسها */
  vwDrill(gs, keys, D, node) {
    const v = this.vw, fv = v.fv.slice();
    gs.forEach((g, i) => { const k = keys[i]; if (k === undefined) return; const lab = i === gs.length - 1 && node ? node.l : (DO.tree(this.rawApp(), D.M, D.rows, [g], 0).find(z => String(z.k) === String(k)) || {}).l || k; if (!fv.some(z => z.f === g && z.v === k)) fv.push({ f: g, v: k, l: lab }); });
    v.fv = fv; v.grp = []; v.type = this.vwTypesOf(this.vwA).includes('list') ? 'list' : 'kanban'; v.page = 0;
  },
  vwPivotFlip() { const v = this.vw, C = this.vwPivotCfg(Alpine.raw(v), DO.last); if (!C.cols.length) return; v.pr = C.cols.slice(); v.pc = C.rows.slice(0, 1); v.open = {}; },
  vwPivotRow(g) { const v = this.vw, C = this.vwPivotCfg(Alpine.raw(v), DO.last), on = C.rows.includes(g); const next = on ? C.rows.filter(x => x !== g) : C.rows.concat([g]).slice(-3); if (next.length) v.pr = next; if (C.cols.includes(g)) v.pc = []; },
  vwPivotCol(g) { const v = this.vw, C = this.vwPivotCfg(Alpine.raw(v), DO.last); v.pc = C.cols[0] === g ? [] : [g]; if (C.rows.includes(g) && C.rows.length > 1) v.pr = C.rows.filter(x => x !== g); },
  vwPivotMs(m) { const v = this.vw, C = this.vwPivotCfg(Alpine.raw(v), DO.last), on = C.ms.includes(m), next = on ? C.ms.filter(x => x !== m) : C.ms.concat([m]); if (next.length) v.pm = next; },

  /* كل المستويات مفتوحة أو مقفولة */
  vwPivotOpen() {
    const v = this.vw, D = DO.last, C = this.vwPivotCfg(Alpine.raw(v), D), o = {};
    if (!Object.keys(v.open).some(k => k[0] === 'p' && k !== 'p-' && v.open[k])) { const walk = (l, p) => l.forEach(n => { if (n.sub) { o['p' + p + '/' + n.k] = true; walk(n.sub, p + '/' + n.k); } }); walk(DO.tree(this.rawApp(), D.M, D.rows, C.rows, 0) || [], ''); }
    v.open = o;
  },
  /* شريط أدوات الرسم والجدول المحوري */
  get vwTools() {
    void this.vwTickN; void this.coTick; void this.activeCos.length;
    const v = this.vw; if (!v || v.rec || !['graph', 'pivot'].includes(v.type) || !this.vwOn) return { none: true, graph: false, ms: [], gs: [], g: [], on: [], rows: [], cols: [] };
    const D = { A: this.vwA, M: this.vwM, cos: this.vwCos(), multi: this.multiCo };
    const o = { graph: v.type === 'graph', g: [], rows: [], cols: [], ms: this.vwMeasures(D.M, D.cos).concat(['__n']).map(k => ({ k, l: this.vwMName(D.M, k) })), gs: this.vwGroupables(D).map(g => ({ g, l: this.vwGName(D.M, g) })) };
    if (!o.graph) { const C = this.vwPivotCfg(v, D); return Object.assign(o, { on: C.ms, rows: C.rows, cols: C.cols }); }
    const C = this.vwGraphCfg(v, D);
    return Object.assign(o, { on: C.ms, g: C.gs, ct: C.ct, time: C.time, st: v.st || (this.vwInfo.stack ? 'stack' : 'group') });
  },
  vwGraphBy(i, g) {
    const v = this.vw, gs = (this.vwTools.g || []).slice(0, 2);
    if (!i) { gs[0] = g; if (gs[1] === g) gs.length = 1; } else if (!g) gs.length = 1; else if (g !== gs[0]) gs[1] = g;
    v.grp = gs;
  },

  /* ---------- التقويم (الأسبوع بيبدأ السبت) ---------- */
  vwCalMonth(v) { return v.cal || this.today().slice(0, 7); },
  vwCalMove(n) { const v = this.vw; if (!n) { v.cal = ''; return; } const [y, m] = this.vwCalMonth(v).split('-').map(Number), d = new Date(y, m - 1 + n, 1); v.cal = d.getFullYear() + '-' + this.pad(d.getMonth() + 1); },
  vwCalendar(v, D) {
    const { M, rows, multi } = D, e = DO.esc, mon = this.vwCalMonth(v), [y, m] = mon.split('-').map(Number), raw = this.rawApp();
    const by = {}; rows.forEach(x => { const k = raw.dateKey((M.calDate || M.date)(x.r)); if (k.slice(0, 7) === mon) (by[k] = by[k] || []).push(x); });
    const first = new Date(y, m - 1, 1), pad = (first.getDay() + 1) % 7, days = new Date(y, m, 0).getDate(), mk = this.vwMeasure(v, D);
    let cells = ''; for (let i = 0; i < pad; i++) cells += '<div class="o-cd off"></div>';
    for (let d = 1; d <= days; d++) {
      const k = mon + '-' + this.pad(d), list = by[k] || [], today = k === raw.today();
      cells += '<div class="o-cd' + (today ? ' today' : '') + (list.length ? ' has' : '') + '"><header ' + (list.length ? DO.fn(() => this.vwDay(k)) : '') + '><b>' + d + '</b>' + (list.length && mk !== '__n' ? '<em>' + e(this.vwSum(M.fields[mk], list)) + '</em>' : '') + '</header>'
        + list.slice(0, 3).map(x => { const c = M.cal ? M.cal(x.r, x.c) : { t: M.title(x.r, x.c) }; return '<button type="button" data-k="' + e(x.k) + '" data-open class="o-ev ev-' + (c.c || 'p') + '"' + (multi ? ' style="border-inline-start-color:' + this.coColor(x.c.company) + '"' : '') + '><span>' + e(c.t) + '</span>' + (c.v ? '<b>' + e(c.v) + '</b>' : '') + '</button>'; }).join('')
        + (list.length > 3 ? '<button type="button" class="o-evm" ' + DO.fn(() => this.vwDay(k)) + '>+' + (list.length - 3) + ' كمان</button>' : '') + (list.length ? '<i class="o-cn">' + list.length + '</i>' : '') + '</div>';
    }
    return '<div class="o-cal"><div class="o-cal-h"><button type="button" class="o-btn" ' + DO.fn(() => this.vwCalMove(-1)) + ' title="الشهر اللي فات">' + DO.ic('fa-chevron-right') + '</button><button type="button" class="o-btn" ' + DO.fn(() => this.vwCalMove(0)) + '>النهارده</button><button type="button" class="o-btn" ' + DO.fn(() => this.vwCalMove(1)) + ' title="الشهر اللي بعده">' + DO.ic('fa-chevron-left') + '</button><b>' + DO.MONTHS[m - 1] + ' ' + y + '</b><span>' + Object.values(by).reduce((s, a) => s + a.length, 0) + ' سجل</span></div>'
      + '<div class="o-cal-g"><p>السبت</p><p>الأحد</p><p>الاتنين</p><p>التلات</p><p>الأربع</p><p>الخميس</p><p>الجمعة</p>' + cells + '</div></div>';
  },
  /* يوم من التقويم ← قايمته */
  vwDay(k) { const v = this.vw; this.filter.from = k; this.filter.to = k; v.type = this.vwTypesOf(this.vwA).find(t => t === 'list' || t === 'kanban') || 'list'; v.page = 0; },

  /* ---------- الضغطات ---------- */
  vwClick(ev) {
    const t = ev.target, at = s => t.closest(s), v = this.vw; if (!v) return;
    const fnEl = at('[data-fn]');
    if (fnEl) { const f = DO.fns[+fnEl.dataset.fn]; if (f) f(ev); return; }
    const row = at('[data-k]'), X = row ? DO.last.rows.find(x => x.k === row.dataset.k) : null;
    if (at('[data-chk]')) { v.sel = Object.assign({}, v.sel, { [row.dataset.k]: at('[data-chk]').checked }); return; }
    if (at('.o-chk') && row) { v.sel = Object.assign({}, v.sel, { [row.dataset.k]: !v.sel[row.dataset.k] }); return; }
    if (at('[data-chkall]')) { const on = at('[data-chkall]').checked, s = {}; if (on) (v.grp.length ? DO.last.rows : DO.last.rows.slice(v.page * DO.PAGE, (v.page + 1) * DO.PAGE)).forEach(x => { s[x.k] = true; }); v.sel = s; return; }
    if (at('[data-cols]')) { ev.stopPropagation(); this.vwMenu = this.vwMenu === 'cols' ? '' : 'cols'; return; }
    const act = at('[data-act]'); if (act && X) { ev.stopPropagation(); return this.vwAct(X, act.dataset.act); }
    const keb = at('[data-keb]'); if (keb && X) { ev.stopPropagation(); return this.vwKebab(X, keb); }
    const s = at('[data-sort]'); if (s) return this.vwSort(s.dataset.sort);
    const more = at('[data-gmore]'); if (more) { const p = '+' + more.dataset.gmore; v.open = Object.assign({}, v.open, { [p]: (v.open[p] || (v.type === 'kanban' ? 30 : DO.PAGE)) + DO.PAGE }); return; }
    const kf = at('[data-kfold]'); if (kf) { const p = '-' + kf.dataset.kfold; v.open = Object.assign({}, v.open, { [p]: !v.open[p] }); return; }
    const g = at('[data-g]'); if (g) { const p = g.dataset.g; v.open = Object.assign({}, v.open, { [p]: !v.open[p] }); return; }
    const pv = at('[data-pv]'); if (pv) { const p = pv.dataset.pv === 'root' ? 'p-' : 'p' + pv.dataset.pv; v.open = Object.assign({}, v.open, { [p]: !v.open[p] }); return; }
    const bar = at('[data-bar]'); if (bar) return this.vwBarClick(+bar.dataset.bar);
    if (at('a')) return;
    if (X && !window.getSelection().toString()) this.vwOpen(X.k);
  },
  vwKey(ev) { if (ev.key !== 'Enter' && ev.key !== ' ') return; const t = ev.target; if (/^(TR|DIV|G|RECT)$/i.test(t.tagName) && t.hasAttribute('tabindex')) { ev.preventDefault(); this.vwClick({ target: t, stopPropagation() {} }); } },
  vwSort(k) { const v = this.vw, s = v.sort || DO.last.so || {}; v.sort = s.k === k ? { k, d: -s.d } : { k, d: (['money', 'num', 'qty', 'pct', 'price', 'date', 'datetime'].includes((DO.last.M.fields[k] || {}).t) ? -1 : 1) }; v.page = 0; },
  vwHasActs(X, M) { return (M.acts || []).some(a => !a.show || a.show(X.r, X.c)); },
  vwActsOf(X, M) { M = M || this.vwM; return (M.acts || []).filter(a => !a.show || a.show(X.r, X.c)); },
  vwAct(X, id, M) { M = M || this.vwM; const a = M.acts.find(z => z.id === id); this.rowPop.show = false; if (a) return this.coRun(X, a.run, M); },
  vwKebab(X, el) { this.popAt(el, this.vwActsOf(X).map(a => ({ l: a.l, i: a.i, ic: a.ic || '', del: !!a.del, run: () => this.vwAct(X, a.id) })), X.k); },
  /* قايمة أوامر جنب الزرار اللي اتداس عليه */
  popAt(el, items, k) {
    if (!items.length) return;
    const r = el.getBoundingClientRect(), h = items.length * 36 + 12, up = r.bottom + h > window.innerHeight && r.top > h;
    this.rowPop = { show: true, k: k || '', sy: window.scrollY, x: Math.max(8, Math.min(r.left, window.innerWidth - 232)), y: up ? r.top - h : Math.min(r.bottom + 2, Math.max(8, window.innerHeight - h)), items };
  },
  /* القايمة بتقفل لما الصفحة تتحرك من مكانها، مش مع آخر حركة خلصت قبل الضغطة */
  popScroll() { if (this.rowPop.show && Math.abs(window.scrollY - this.rowPop.sy) > 6) this.rowPop.show = false; },
  rowPopRun(it) { this.rowPop.show = false; it.run(); },
  vwPage(d) { const v = this.vw; if (v.rec) { const i = this.vwInfo.idx + d, L = DO.last.rows; if (L.length) { const x = L[(i + L.length) % L.length]; if (x.k !== v.rec) { HIST.swap = true; v.rec = x.k; v.tab = 0; } } return; } v.page = (v.page + d + this.vwInfo.pages) % this.vwInfo.pages; this.vwTop(); },
  vwType(t) { const v = this.vw; v.type = t; v.rec = ''; v.page = 0; this.vwMenu = ''; this.rowPop.show = false; DO.mem[v.act] = Object.assign({}, DO.mem[v.act], { type: t }); },

  /* ---------- جديد وقايمة الأدوات ---------- */
  get vwCanNew() { const A = this.vwA; return !!A && !!A.create && !(this.vw && this.vw.rec) && this.canWrite && (!A.canNew || A.canNew(this)); },
  get vwNewItems() { const A = this.vwA; return A && Array.isArray(A.create) ? A.create.filter(i => !i.show || i.show(this)).map(i => ({ l: i.l, i: i.i, run: () => i.run(this) })) : []; },
  vwNew(ev) { const A = this.vwA; if (!A || !A.create) return; if (Array.isArray(A.create)) { const l = this.vwNewItems; if (l.length === 1) return l[0].run(); if (ev && ev.stopPropagation) ev.stopPropagation(); this.vwMenu = this.vwMenu === 'new' ? '' : 'new'; return; } A.create(this, this.vw); },
  get vwBtns() { const A = this.vwA; return A && !this.vw.rec ? (A.btns || []).filter(b => !b.show || b.show(this)).map(b => ({ l: b.l, i: b.i, go: () => b.run(this) })) : []; },
  get vwGear() {
    const A = this.vwA, v = this.vw; if (!A || !v) return [];
    if (v.rec) { const x = DO.last && this.vwFind(v.act, v.rec); return x ? this.vwActsOf(x).map(a => ({ l: a.l, i: a.i, del: a.del, run: () => this.vwAct(x, a.id) })) : []; }
    const out = (A.gear || []).filter(b => !b.show || b.show(this)).map(b => ({ l: b.l, i: b.i, run: () => b.run(this) }));
    out.push({ l: 'Excel', i: 'fa-file-excel', run: () => this.vwExport() }, { l: 'طباعة القايمة', i: 'fa-print', run: () => this.vwPrint() }, { l: 'PDF', i: 'fa-file-pdf', run: () => this.asPdf(() => this.vwPrint()) });
    if (this.vwM.wa) out.push({ l: 'إرسال القايمة واتساب', i: 'fa-brands fa-whatsapp', run: () => this.vwWa() });
    return out;
  },
  get vwSelActs() {
    const A = this.vwA, M = this.vwM; if (!A) return [];
    const out = [{ l: 'تصدير المحدد Excel', i: 'fa-file-excel', run: () => this.vwExport(true) }, { l: 'طباعة المحدد', i: 'fa-print', run: () => this.vwPrint(true) }];
    if (M.wa) out.push({ l: 'واتساب', i: 'fa-brands fa-whatsapp', run: () => this.vwWa(true) });
    if (M.del && this.isAdmin) out.push({ l: 'حذف المحدد', i: 'fa-trash', del: true, run: () => this.vwBulkDel() });
    return out;
  },
  vwSelAll() { const s = {}; DO.last.rows.forEach(x => { s[x.k] = true; }); this.vw.sel = s; },
  vwSelRows() { const v = this.vw; return DO.last.rows.filter(x => v.sel[x.k]); },
  async vwBulkDel() {
    const M = this.vwM, all = this.vwSelRows(), mine = all.filter(x => x.co === this.company.id && (!M.canDel || M.canDel(x.r, x.c)));
    if (!mine.length) return this.notify(all.length ? 'السجلات المحددة ماينفعش تتحذف من هنا' : 'حدد سجلات الأول', 'error');
    const skip = all.length - mine.length;
    if (!(await this.ask('حذف ' + mine.length + ' سجل؟' + (skip ? ' (' + skip + ' مش هيتحذفوا: من شركة تانية أو مرتبطين بحركة)' : '') + ' المخزون والأرصدة هتتعدل تلقائي.', 'حذف'))) return;
    let ok = 0, err = '', wait = 0;
    this.loading = true;
    for (const x of mine) { const r = await this.callApi(M.del, { [M.delKey || 'id']: M.key(x.r) }); if (r && r.pending) { wait++; continue; } if (r && r.success) ok++; else { err = r && r.error || 'حدث خطأ'; break; } }
    this.loading = false;
    if (this.vw) this.vw.sel = {};
    await this.fetchData();
    this.notify(err ? 'اتحذف ' + ok + ' من ' + mine.length + ': ' + err : wait ? wait + ' حذف اتبعت لموافقة صاحب الشركة' : 'اتحذف ' + ok + ' سجل', err ? 'error' : 'ok');
  },

  /* ---------- التصدير والطباعة ---------- */
  vwTable(selOnly) {
    const v = Alpine.raw(this.rawApp().nav[this.nav.length - 1]), D = DO.last, M = D.M, cols = this.vwColsOn(v).map(k => ({ k, F: M.fields[k] }));
    let rows = selOnly ? D.rows.filter(x => v.sel[x.k]) : D.rows;
    if (D.multi) cols.splice(1, 0, { k: '__co', F: { l: 'الشركة', v: (r, c) => c.company.name } });
    return { D, M, cols, rows };
  },
  vwRangeText() { const f = this.filter, A = this.vwA, M = this.vwM; return M.date && !A.noPeriod ? (f.from ? ' من ' + this.fmtDate(f.from) : '') + (f.to ? ' إلى ' + this.fmtDate(f.to) : '') : ''; },
  /* Excel للي ظاهر في القايمة بالظبط (نفس الفلاتر والبحث): الأعمدة الظاهرة + أعمدة M.xl، وشيتات تفاصيل من M.xls */
  vwExport(selOnly) {
    const v = this.vw, A = this.vwA;
    if (!selOnly && v.type === 'pivot') return this.vwPivotExport();
    const { M, cols, rows } = this.vwTable(selOnly);
    if (!rows.length) return this.notify('لا توجد بيانات للتصدير', 'error');
    (M.xl || []).forEach(k => { const F = M.fields[k]; if (F && !cols.some(c => c.k === k) && !(A.hide || []).includes(k) && (!F.show || F.show(this))) cols.push({ k, F }); });
    const cell = ({ F }, x) => { const z = F.v(x.r, x.c); if (F.t === 'money' || F.t === 'num' || F.t === 'pct') return z === '' || z === undefined ? '' : this.xn(z); if (F.t === 'qty') return this.xq((z || {}).v, (z || {}).u); if (F.t === 'price') return this.xp((z || {}).v, (z || {}).u); return String(this.vwText(F, x)); };
    const head = [], pick = [];
    cols.forEach(c => { head.push(c.F.l); pick.push(x => cell(c, x)); if (c.F.t === 'qty') { head.push('الوحدة'); pick.push(x => this.unitT((c.F.v(x.r, x.c) || {}).u)); } });
    return this.exportExcel(v.act, [{ name: A.name, head, rows: rows.map(x => pick.map(f => f(x))) }].concat(M.xls ? M.xls(this, rows).filter(Boolean) : []), A.name + this.vwRangeText());
  },
  /* نفس القايمة كرسالة واتساب: سطر لكل سجل تحت يومه، والإجمالي في الآخر */
  vwWa(selOnly) {
    const { D, M, rows } = this.vwTable(selOnly), d = v => this.fmtDate(v), MAX = 60, tot = {}, L = ['*' + (D.multi ? this.viewCos.map(c => c.shopName).join(' + ') : this.shopName) + ' — ' + this.vwA.name + '*'];
    if (!rows.length) return this.notify('لا توجد حركات لإرسالها', 'error');
    const range = this.vwRangeText().trim(); if (range) L.push(range);
    if (this.vwWhOn && this.vwWh) L.push('المخزن: ' + this.whName(this.vwWh));
    const items = rows.map(x => { const w = M.wa(x.r, x.c); if (w.k && w.v) tot[w.k] = (tot[w.k] || 0) + this.num(w.v); return { d: M.date ? M.date(x.r) : '', t: w.t + (D.multi ? ' (' + x.c.company.name + ')' : '') }; }).sort((a, b) => new Date(b.d) - new Date(a.d));
    let day = ''; L.push('');
    items.slice(0, MAX).forEach(it => { const k = d(it.d); if (k !== day) { day = k; L.push('📅 ' + k); } L.push(it.t); });
    if (items.length > MAX) L.push('… و ' + (items.length - MAX) + ' حركة أخرى');
    const sums = Object.keys(tot).map(k => k + ': ' + this.fmt(tot[k]) + ' ج');
    if (sums.length) L.push('', '*الإجمالي* (' + items.length + ' حركة)', ...sums);
    this.waOpen('', L.join('\n'));
  },
  vwPivotExport() {
    const v = Alpine.raw(this.rawApp().nav[this.nav.length - 1]), D = DO.last, C = this.vwPivotCfg(v, D), M = D.M, raw = this.rawApp();
    const T = DO.tree(raw, M, D.rows, C.rows, 0) || [], CT = C.cols.length ? DO.tree(raw, M, D.rows, C.cols.slice(0, 1), 0) : [], out = [];
    const agg = (m, rs) => { const F = M.fields[m], t = F && F.t === 'qty' ? this.vwQty(F, rs) : ''; return / \+ /.test(t) ? t : this.vwAgg(M, m, rs); }; // وحدات مختلفة = نص «طن + قطعة»
    const line = (names, rs) => names.concat(CT.flatMap(c => C.ms.map(m => agg(m, rs.filter(x => DO.groupKeys(raw, M, C.cols[0], x).some(b => String(b.k) === String(c.k)))))), C.ms.map(m => agg(m, rs)));
    const walk = (list, names) => list.forEach(n => { const nm = names.concat([n.l]); if (n.sub) walk(n.sub, nm); else out.push(line(nm.concat(Array(C.rows.length - nm.length).fill('')), n.rows)); });
    walk(T, []); out.push(line(['الإجمالي'].concat(Array(C.rows.length - 1).fill('')), D.rows));
    const head = C.rows.map(g => this.vwGName(M, g)).concat(CT.flatMap(c => C.ms.map(m => c.l + (C.ms.length > 1 ? ' — ' + this.vwMName(M, m) : ''))), C.ms.map(m => 'الإجمالي' + (C.ms.length > 1 ? ' — ' + this.vwMName(M, m) : '')));
    return this.exportExcel('pivot', [{ name: D.A.name, head, rows: out }], D.A.name + this.vwRangeText());
  },
  vwPrint(selOnly) {
    const A = this.vwA, { cols, rows } = this.vwTable(selOnly), e = DO.esc;
    if (!rows.length) return this.notify('مفيش حاجة تتطبع', 'error');
    if (!selOnly && A.print) return A.print(this);
    const has = cols.some(c => c.F.sum), firstN = Math.max(1, cols.findIndex(c => c.F.sum)), MAX = 1000;
    this.printHtml(A.name, this.docHtml({
      title: A.name, info: [['الفترة', this.vwM.date && !A.noPeriod ? this.docRange(this.filter.from, this.filter.to) : ''], ['عدد السجلات', rows.length], ['الشركات', this.multiCo && this.viewCos.map(c => c.company.name).join('، ')]],
      tables: [{ head: cols.map(c => c.F.l), cls: cols.map(c => c.F.sum ? 'n' : ''), rows: rows.slice(0, MAX).map(x => cols.map(c => this.vwText(c.F, x))).concat(has ? [{ k: 't', c: [{ t: 'الإجمالي', s: firstN }].concat(cols.slice(firstN).map(c => c.F.sum ? this.vwSum(c.F, rows) : '')) }] : []) }],
      notes: [rows.length > MAX && 'مطبوع أول ' + MAX + ' سجل من ' + rows.length + '. للكل استخدم تصدير Excel.']
    }));
  },

  /* ---------- البحث والفلاتر ---------- */
  vwEnter() { const v = this.vw, q = this.vwQ.trim(); if (q && v && !v.texts.includes(q)) { v.texts = v.texts.concat([q]); v.page = 0; } this.vwQ = ''; this.vwMenu = ''; },
  vwBackspace(ev) { if (this.vwQ || !this.vw) return; const f = this.vwFacets; if (f.length) { ev.preventDefault(); f[f.length - 1].x(); } },
  periodPresets: [['today', 'النهارده'], ['yesterday', 'امبارح'], ['week', 'الأسبوع ده'], ['month', 'الشهر ده'], ['last', 'الشهر اللي فات'], ['quarter', 'الربع ده'], ['year', 'السنة دي'], ['all', 'كل الفترات']],
  periodOf(id) {
    const t = this.today(), d = new Date(t + 'T12:00:00'), y = d.getFullYear(), m = d.getMonth(), k = x => this.dateKey(x);
    if (id === 'today') return [t, t];
    if (id === 'yesterday') { const p = k(new Date(y, m, d.getDate() - 1, 12)); return [p, p]; }
    if (id === 'week') return [this.weekStart(t), t];
    if (id === 'month') return [t.slice(0, 7) + '-01', t];
    if (id === 'last') return [k(new Date(y, m - 1, 1, 12)), k(new Date(y, m, 0, 12))];
    if (id === 'quarter') return [k(new Date(y, Math.floor(m / 3) * 3, 1, 12)), t];
    if (id === 'year') return [y + '-01-01', t];
    return ['', ''];
  },
  setPeriod(id) { const [a, b] = this.periodOf(id); this.filter.from = a; this.filter.to = b; if (this.vw) this.vw.page = 0; },
  get periodNow() { const f = this.filter, p = this.periodPresets.find(([id]) => { const [a, b] = this.periodOf(id); return a === f.from && b === f.to; }); return p ? p[0] : 'custom'; },
  get periodText() {
    const f = this.filter, p = this.periodPresets.find(x => x[0] === this.periodNow);
    if (p) return p[1];
    const s = k => k ? (+k.slice(8)) + '/' + (+k.slice(5, 7)) + (k.slice(0, 4) === this.today().slice(0, 4) ? '' : '/' + k.slice(0, 4)) : '';
    return f.from === f.to ? s(f.from) : (f.from ? 'من ' + s(f.from) : '') + (f.to ? ' لحد ' + s(f.to) : '');
  },
  get vwHasPeriod() { const A = this.vwA, M = this.vwM; return !!(M && M.date && !A.noPeriod && this.vw.type !== 'calendar' && !this.vw.all); },
  get vwFacets() {
    const v = this.vw, M = this.vwM, A = this.vwA; if (!v || !M) return [];
    const out = [], up = o => { Object.assign(v, o); v.page = 0; };
    if (this.vwHasPeriod && (this.filter.from || this.filter.to)) out.push({ i: 'fa-calendar', l: this.periodText, x: () => this.setPeriod('all') });
    if (this.vwWh) out.push({ i: 'fa-warehouse', l: this.whName(this.vwWh), x: () => { this.vwWhSet(this.vwWh); } });
    (M.filters || []).forEach(g => { const on = g.filter(z => v.flt[z.id]); if (on.length) out.push({ i: 'fa-filter', l: on.map(z => z.l).join(' أو '), x: () => { const f = Object.assign({}, v.flt); on.forEach(z => { delete f[z.id]; }); up({ flt: f }); } }); });
    if (v.flt.__mine) out.push({ i: 'fa-user', l: 'اللي سجلته أنا', x: () => { const f = Object.assign({}, v.flt); delete f.__mine; up({ flt: f }); } });
    const by = {}; v.fv.forEach(z => { (by[z.f] = by[z.f] || []).push(z); });
    Object.keys(by).forEach(f => out.push({ i: 'fa-filter', l: this.vwGName(M, f).replace(/ \(.*\)$/, '') + ': ' + by[f].map(z => z.l || z.v).join(' أو '), x: () => up({ fv: v.fv.filter(z => z.f !== f) }) }));
    (v.cf || []).forEach((z, i) => { const F = M.fields[z.f]; if (F) out.push({ i: 'fa-filter', l: F.l + ' ' + (this.cfOpsOf(F).find(o => o[0] === z.op) || ['', ''])[1] + (['set', 'empty'].includes(z.op) ? '' : ' ' + (this.cfKind(F) === 'd' ? this.fmtDate(z.v) : z.v)), x: () => up({ cf: v.cf.filter((q, j) => j !== i) }) }); });
    v.texts.forEach(q => out.push({ i: 'fa-magnifying-glass', l: q, x: () => up({ texts: v.texts.filter(z => z !== q) }) }));
    if (v.grp.length && v.type !== 'calendar' && !v.rec) out.push({ i: 'fa-layer-group', g: true, l: v.grp.map(g => this.vwGName(M, g)).join(' › '), x: () => up({ grp: [] }) });
    return out;
  },
  vwClearAll() { const v = this.vw; Object.assign(v, { texts: [], fv: [], cf: [], flt: {}, grp: [], page: 0 }); this.vwQ = ''; this.filter.wh = ''; this.stockWh = ''; this.setPeriod('all'); this.vwMenu = ''; },
  vwFlt(id) { const v = this.vw, f = Object.assign({}, v.flt); if (f[id]) delete f[id]; else f[id] = true; v.flt = f; v.page = 0; },
  vwGrp(g) { const v = this.vw; v.grp = v.grp.includes(g) ? v.grp.filter(x => x !== g) : v.grp.concat([g]).slice(0, 3); v.page = 0; v.open = {}; },
  get vwFilterGroups() { const M = this.vwM; if (!M) return []; const cos = this.vwCos(); return (M.filters || []).map(g => g.filter(z => !this.vwHid(this.vwA, z.id) && (!z.show || cos.some(c => z.show(c))))).filter(g => g.length); },
  get vwHasUser() { const M = this.vwM; return !!(M && M.fields.User); },
  /* حقول التجميع: التاريخ بيتفتح لدرجاته */
  get vwGroupMenu() {
    void this.coTick; void this.activeCos.length;
    const M = this.vwM; if (!M) return []; const cos = this.vwCos(), out = [];
    if (cos.length > 1) out.push({ g: '__co', l: 'الشركة' });
    Object.keys(M.fields).forEach(k => { const F = M.fields[k]; if (F.g && !this.vwHid(this.vwA, k) && this.vwFieldOk(F, cos)) out.push({ g: k, l: F.l, date: F.t === 'date' || F.t === 'datetime' }); });
    return out;
  },
  vwGOpen: '',

  /* ---------- فلتر مخصص على أي حقل (الكميات بالطن زي ما هي معروضة) ---------- */
  cf: { f: '', op: '', v: '' },
  cfKind(F) { return ['money', 'num', 'qty', 'pct', 'price'].includes(F.t) ? 'n' : ['date', 'datetime'].includes(F.t) ? 'd' : 't'; },
  cfOpsOf(F) { return { n: [['>=', 'من'], ['<=', 'لحد'], ['=', 'يساوي']], d: [['>=', 'من يوم'], ['<=', 'لحد يوم'], ['=', 'يوم']], t: [['has', 'فيه'], ['not', 'مش فيه'], ['=', 'يساوي'], ['set', 'متسجل'], ['empty', 'فاضي']] }[this.cfKind(F)]; },
  get cfFields() { const v = this.vw; if (!v || this.vwMenu !== 'search') return []; const M = this.vwM; return this.vwAllCols(v).map(k => ({ k, l: M.fields[k].l })); },
  get cfOps() { const M = this.vwM, F = M && M.fields[this.cf.f]; return F ? this.cfOpsOf(F) : []; },
  get cfType() { const M = this.vwM, F = M && M.fields[this.cf.f]; return F ? { n: 'number', d: 'date', t: 'text' }[this.cfKind(F)] : 'text'; },
  cfField() { this.cf.op = (this.cfOps[0] || [''])[0]; this.cf.v = ''; },
  cfAdd() {
    const v = this.vw, c = this.cf; if (!v || !this.vwM.fields[c.f]) return;
    if (!['set', 'empty'].includes(c.op) && String(c.v).trim() === '') return this.notify('اكتب القيمة', 'error');
    v.cf = (v.cf || []).concat([{ f: c.f, op: c.op, v: String(c.v).trim() }]); v.page = 0;
    this.cf = { f: '', op: '', v: '' }; this.vwGOpen = '';
  },
  cfTest(F, z, x) {
    const k = this.cfKind(F);
    if (k === 'n') {
      let a = F.v(x.r, x.c); if (a && typeof a === 'object') a = F.t === 'qty' ? this.numT(a.v, a.u) : this.kgU(a.u) ? this.num(a.v) * 1000 : a.v;
      a = Number(a) || 0; const b = Number(z.v) || 0;
      return z.op === '>=' ? a >= b - 1e-9 : z.op === '<=' ? a <= b + 1e-9 : Math.abs(a - b) < 0.005;
    }
    if (k === 'd') { const a = this.dateKey(F.v(x.r, x.c)); return !!a && (z.op === '>=' ? a >= z.v : z.op === '<=' ? a <= z.v : a === z.v); }
    const a = String(this.vwText(F, x) || '').trim().toLowerCase(), b = String(z.v).toLowerCase();
    return z.op === 'has' ? a.includes(b) : z.op === 'not' ? !a.includes(b) : z.op === '=' ? a === b : z.op === 'set' ? !!a : !a;
  },

  /* ---------- المفضلة: بحث محفوظ لكل شاشة ---------- */
  favForm: { name: '', def: false },
  favs(act) { void this.vwTickN; try { return JSON.parse(this.storageGet('daftry_fav:' + act) || '[]'); } catch (e) { return []; } },
  favDefault(act) { const f = this.favs(act).find(x => x.def); return f ? JSON.parse(JSON.stringify(f.s)) : null; },
  favSave() {
    const v = this.vw, n = this.favForm.name.trim(); if (!n) return this.notify('اكتب اسم للبحث', 'error');
    const s = JSON.parse(JSON.stringify({ type: v.type, texts: v.texts, fv: v.fv, cf: v.cf, flt: v.flt, grp: v.grp, sort: v.sort, ms: v.ms, ct: v.ct, pr: v.pr, pc: v.pc, pm: v.pm }));
    const l = this.favs(v.act).filter(x => x.n !== n).map(x => this.favForm.def ? Object.assign(x, { def: false }) : x).concat([{ n, def: this.favForm.def, s }]);
    this.storageSet('daftry_fav:' + v.act, JSON.stringify(l)); this.favForm = { name: '', def: false }; this.vwTick(); this.notify('اتحفظ في المفضلة');
  },
  favUse(f) { Object.assign(this.vw, JSON.parse(JSON.stringify(f.s)), { page: 0, open: {}, sel: {} }); this.vwMenu = ''; },
  favDel(f) { const a = this.vw.act; this.storageSet('daftry_fav:' + a, JSON.stringify(this.favs(a).filter(x => x.n !== f.n))); this.vwTick(); }
}));
/* لون ثابت لكل اسم (صورة رمزية) */
DO.hue = s => { const L = ['#714b67', '#017e84', '#b45309', '#1d63c4', '#be123c', '#15803d', '#6d28d9', '#0e7490', '#a16207', '#be185d', '#475569', '#4338ca']; let h = 0; for (const c of String(s || '')) h = (h * 31 + c.codePointAt(0)) >>> 0; return L[h % L.length]; };
