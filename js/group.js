/* لوحة المجموعة: أرقام كل الشركات جنب بعض، وعمود «بين الشركات» بيشيل تعاملاتهم مع بعض عشان إجمالي المجموعة ما يتكررش:
 *  - بيع شركة لشركة شقيقة مش مبيعات للمجموعة، ولا شراها مشتريات
 *  - اللي على شركة لشركة شقيقة مش دين على حد بره
 *  - ربح بضاعة متحولة ولسه في مخزن المستلم لسه ما اتحققش (تقديري: بنعتبر آخر بضاعة اتحولت هي اللي لسه موجودة) */
window.DaftryParts.push(() => ({
  grpHtml: '', grpMs: 'sell', grpW: 0,
  grpMeasures: [['sell', 'المبيعات'], ['gross', 'مجمل الربح'], ['net', 'صافي الربح'], ['buy', 'المشتريات'], ['exp', 'المصروفات']],

  grpUnreal(cos, from, to) {
    const by = {}, lots = {}, out = { all: 0, per: 0 };
    cos.forEach(x => { by[x.company.id] = x; });
    cos.forEach(a => (a.data.InterCompany || []).forEach(r => {
      const b = by[String(r.Peer_ID)], o = b && b !== a && r.Kind === 'بضاعة' && r.Dir === 'صادر' ? DO.icMap(b).get(String(r.ID)) : null;
      const ia = o && DO.invMap(a).get(String(r.Ref_ID)), ib = o && DO.invMap(b).get(String(o.Ref_ID));
      if (ia && ib) ia.lines.forEach((l, i) => { const t = ib.lines[i]; if (t) { const k = b.company.id + '|' + t.Material_ID; (lots[k] = lots[k] || []).push({ d: b.dateKey(o.Date), q: a.num(t.Qty), m: a.num(l.Total) - a.num(l.Cost_Total) }); } });
    }));
    Object.keys(lots).forEach(k => {
      const [id, mid] = k.split('|'), m = by[id].materialById(mid); let left = Math.max(by[id].num(m && m.Stock), 0);
      lots[k].sort((p, q) => p.d < q.d ? 1 : -1).forEach(l => { const u = Math.min(left, l.q), v = l.q ? l.m * u / l.q : 0; left -= u; out.all += v; if ((!from || l.d >= from) && (!to || l.d <= to)) out.per += v; });
    });
    out.all = this.round(out.all); out.per = this.round(out.per);
    return out;
  },
  /* كل صف: قيمة كل شركة + اللي بيتشال + إجمالي المجموعة */
  grpCalc(from, to) {
    const cos = this.coCtxs('all'), ids = new Set(cos.map(x => x.company.id)), r2 = v => this.round(v), inP = d => { const k = this.dateKey(d); return !!k && (!from || k >= from) && (!to || k <= to); };
    const un = this.grpUnreal(cos, from, to), sib = { out: 0, in: 0, rec: 0, pay: 0 };
    const C = cos.map(x => {
      const P = x.profitStats(from, to, ''), E = x.equityNow, rec = r2(x.totalReceivable), pay = r2(x.totalPayable);
      (x.data.InterCompany || []).forEach(r => { if (r.Kind === 'بضاعة' && ids.has(String(r.Peer_ID)) && inP(r.Date)) sib[r.Dir === 'صادر' ? 'out' : 'in'] += x.num(r.Amount); });
      (x.data.Parties || []).forEach(p => { if (!p.Company_ID || !ids.has(String(p.Company_ID))) return; const b = x.partyBalance(p.Name); if (b > 0) sib.rec += b; else sib.pay -= b; });
      return { x, id: x.company.id, name: x.company.name, color: this.coColor(x.company), v: {
        sell: r2(P.sellTotal), buy: r2(P.buyTotal), gross: r2(P.grossProfit), exp: r2(P.expenses), sal: r2(P.salaries), oth: r2(P.netProfit - P.grossProfit + P.expenses + P.salaries), net: r2(P.netProfit),
        cash: E.cash, stock: E.stock, rec, pay, etc: r2(E.total - E.cash - E.stock - rec + pay), eq: E.total } };
    });
    const off = { sell: -r2(sib.out), buy: -r2(sib.in), gross: -un.per, net: -un.per, stock: -un.all, rec: -r2(sib.rec), pay: -r2(sib.pay), eq: r2(-un.all - sib.rec + sib.pay) }, tot = {};
    Object.keys(C.length ? C[0].v : {}).forEach(k => { tot[k] = r2(C.reduce((s, c) => s + c.v[k], 0) + (off[k] || 0)); });
    return { C, off, tot, un, gap: r2(sib.rec - sib.pay) };
  },
  grpRowsDef: [
    { h: 'حركة الفترة' }, { k: 'sell', l: 'المبيعات', go: 'sales' }, { k: 'buy', l: 'المشتريات', go: 'purchases' }, { k: 'gross', l: 'مجمل الربح', go: 'salesan' }, { k: 'exp', l: 'المصروفات', go: 'expenses' }, { k: 'sal', l: 'الرواتب', go: 'workertx' }, { k: 'oth', l: 'فرز وهالك وفروق', opt: 1 }, { k: 'net', l: 'صافي الربح', b: 1 },
    { h: 'المركز دلوقتي' }, { k: 'cash', l: 'النقدية', go: 'cashboxes' }, { k: 'stock', l: 'البضاعة بالتكلفة', go: 'materials' }, { k: 'rec', l: 'لينا عند الناس', go: 'parties', o: { flt: { debt: true } } }, { k: 'pay', l: 'علينا للناس', go: 'parties', o: { flt: { credit: true } } }, { k: 'etc', l: 'أصول وعهد وعمال وقروض', opt: 1 }, { k: 'eq', l: 'حقوق الملكية', b: 1 }
  ],
  /* الفترة اللي قبلها بنفس الطول (الشهر بيتقارن بنفس أيامه من الشهر اللي فات) */
  grpPrev() {
    const { from, to } = this.filter; if (!from || !to) return null;
    const D = s => new Date(s + 'T12:00:00'), k = d => this.dateKey(d), a = D(from), b = D(to);
    if (from.slice(8) === '01' && from.slice(0, 7) === to.slice(0, 7)) { const last = new Date(a.getFullYear(), a.getMonth(), 0, 12).getDate(), full = new Date(b.getFullYear(), b.getMonth() + 1, 0, 12).getDate() === b.getDate(); return [k(new Date(a.getFullYear(), a.getMonth() - 1, 1, 12)), k(new Date(a.getFullYear(), a.getMonth() - 1, full ? last : Math.min(last, b.getDate()), 12))]; }
    const n = Math.round((b - a) / 864e5) + 1; return [k(new Date(a.getFullYear(), a.getMonth(), a.getDate() - n, 12)), k(new Date(a.getFullYear(), a.getMonth(), a.getDate() - 1, 12))];
  },
  /* آخر 12 شهر لكل شركة */
  grpMonths() {
    const t = this.today(), y = +t.slice(0, 4), m = +t.slice(5, 7), out = [];
    for (let i = 11; i >= 0; i--) { const d = new Date(y, m - 1 - i, 1, 12), k = this.dateKey(d).slice(0, 7); out.push({ k, from: k + '-01', to: this.dateKey(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12)), l: DO.MONTHS[d.getMonth()] + ' ' + d.getFullYear(), s: DO.MONTHS[d.getMonth()] }); }
    return out;
  },
  grpRender() {
    void this.data; void this.coTick; void this.filter.from; void this.filter.to; void this.grpMs; void this.deskW; void this.vwTickN; void this.coLoading;
    void this.grpW;
    if (this.scr !== 'group' || this.launcher || !this.company || !this.isLoggedIn) return;
    const raw = this.rawApp(), e = DO.esc, f = raw.filter, G = raw.grpCalc(f.from, f.to), fmt = v => raw.fmt(v), C = G.C, multi = C.length > 1;
    DO.fns = [];
    if (!C.length) { this.grpHtml = '<p class="o-none">مفيش شركات تقدر تشوف أرقامها</p>'; return; }
    const prev = raw.grpPrev(), G0 = prev ? raw.grpCalc(prev[0], prev[1]) : null;
    const cell = (v, cls, fn) => '<td class="n' + (cls || '') + (v < 0 ? ' neg' : '') + '">' + (!v ? '<span class="o-nil">—</span>' : fn ? '<button type="button"' + DO.fn(fn) + '>' + e(fmt(v)) + '</button>' : e(fmt(v))) + '</td>';
    // الأرقام الكبيرة
    const kpi = (k, l, cmp) => { const v = G.tot[k], p = cmp && G0 ? G0.tot[k] : 0, g = p ? Math.round((v - p) / Math.abs(p) * 100) : null, d = g !== null && Math.abs(g) < 1000 ? g : null; return '<div class="o-kpi"><b>' + e(fmt(v)) + '</b><small>' + l + '</small>' + (cmp && G0 && d !== null ? '<em class="' + (d >= 0 ? 'o-green' : 'o-red') + '"><i class="fa-solid ' + (d >= 0 ? 'fa-arrow-trend-up' : 'fa-arrow-trend-down') + '"></i> <bdi dir="ltr">' + (d > 0 ? '+' : '') + d + '%</bdi> <span>عن الفترة اللي قبلها</span></em>' : '') + '</div>'; };
    let html = '<div class="o-kpis grp-kpis">' + kpi('sell', 'مبيعات المجموعة', 1) + kpi('net', 'صافي الربح', 1) + kpi('cash', 'النقدية') + kpi('stock', 'البضاعة') + kpi('rec', 'لينا') + kpi('pay', 'علينا') + '</div>';
    if (Math.abs(G.gap) > .01) html += '<p class="grp-warn"><i class="fa-solid fa-triangle-exclamation"></i> حسابات الشركات عند بعض فيها فرق ' + e(fmt(Math.abs(G.gap))) + ' ج <button type="button" class="o-lnk"' + DO.fn(() => this.openIcMatch()) + '>افتح المطابقة</button></p>';
    // الجدول
    const rows = this.grpRowsDef.filter(r => !r.opt || C.some(c => c.v[r.k]));
    html += '<div class="grp-wrap"><table class="grp-t"><thead><tr><th></th>' + C.map(c => '<th class="n"><button type="button"' + DO.fn(() => this.grpGo(c.id)) + ' title="افتح ' + e(c.name) + '"><i style="background:' + c.color + '"></i>' + e(c.name) + '</button></th>').join('') + (multi ? '<th class="n mut" title="تعاملات الشركات مع بعض بتتشال من الإجمالي">بين الشركات</th><th class="n tot">المجموعة</th>' : '') + '</tr></thead><tbody>'
      + rows.map(r => r.h ? '<tr class="h"><th colspan="' + (C.length + (multi ? 3 : 1)) + '">' + r.h + '</th></tr>' : '<tr' + (r.b ? ' class="b"' : '') + '><th>' + r.l + '</th>' + C.map(c => cell(c.v[r.k], '', r.go ? () => this.grpGo(c.id, r.go, r.o) : null)).join('') + (multi ? cell(G.off[r.k] || 0, ' mut') + cell(G.tot[r.k], ' tot', r.go ? () => this.grpGo('all', r.go, r.o) : null) : '') + '</tr>').join('') + '</tbody></table></div>';
    // الرسوم: مقارنة الشركات + آخر 12 شهر، بنفس المقياس ونفس لون كل شركة
    const mk = this.grpMs, ml = this.grpMeasures.find(z => z[0] === mk)[1], many = C.length > 8, ser = C.slice(0, many ? 7 : 8).map(c => ({ k: c.id, l: c.name, c: DO.slot('grp', c.id), xs: [c.x] })), marks = [];
    if (many) ser.push({ k: '__rest', l: 'باقي الشركات (' + (C.length - 7) + ')', c: DO.REST, xs: C.slice(7).map(c => c.x) });
    const ms = this.grpMonths(), val = (x, m) => memo('grp:' + m.k, x.data, () => { const P = x.profitStats(m.from, m.to, ''); return { sell: P.sellTotal, gross: P.grossProfit, net: P.netProfit, buy: P.buyTotal, exp: P.expenses }; })[mk];
    const V = (b, s) => raw.round(b.by[s.k] || 0), bk = ms.map(m => { const by = {}; ser.forEach(s => { by[s.k] = s.xs.reduce((t, x) => t + val(x, m), 0); }); return Object.assign({}, m, { by, v: raw.round(ser.reduce((s, z) => s + by[z.k], 0)) }); });
    const first = bk.findIndex(b => b.v || ser.some(s => b.by[s.k])), use = bk.slice(Math.min(first < 0 ? 11 : first, 6));
    const mark = b => { marks.push({ l: b.l, rows: ser.map(s => ({ l: s.l, v: fmt(V(b, s)) + ' ج', c: s.c })), total: multi ? fmt(b.v) + ' ج' : '', go: () => { this.filter.from = b.from; this.filter.to = b.to > this.today() ? this.today() : b.to; } }); return marks.length - 1; };
    // عرض الكارت: الرسمتين جنب بعض على الشاشة الكبيرة (3 لـ 2)، وتحت بعض على الصغيرة
    const bw = (this.grpW || Math.min(1366, window.innerWidth)) - 24, w = Math.max(280, Math.floor((multi && window.innerWidth >= 1200 ? (bw - 12) * .6 : bw) - 36));
    const hb = C.map(c => ({ k: c.id, l: c.name, v: c.v[mk], by: {} })).sort((p, q) => q.v - p.v), mark2 = b => { marks.push({ l: b.l, rows: [{ l: ml, v: fmt(b.v) + ' ج', c: '' }], total: '', go: () => this.grpGo(b.k) }); return marks.length - 1; };
    html += '<div class="grp-chs"><section class="o-graph grp-c1 viz"><header class="o-gh"><div><b>' + e(ml) + '</b><span>آخر ' + use.length + (use.length > 10 ? ' شهر' : ' شهور') + '</span></div></header>'
      + (multi ? '<ul class="o-leg">' + ser.map(s => '<li><i style="background:' + s.c + '"></i>' + e(s.l) + '</li>').join('') + '</ul>' : '') + this.vwColumns.call(raw, use, V, ser, mark, 'bar', { w, st: ser.length > 4 ? 'stack' : 'grp' }, ' ج') + '</section>'
      + (multi ? '<section class="o-graph grp-c2 viz"><header class="o-gh"><div><b>مقارنة الشركات</b><span>' + e(ml) + ' · ' + e(raw.periodText || 'كل الفترات') + '</span></div></header>' + this.vwHBars.call(raw, hb, b => b.v, [{ k: 'a', l: ml, c: DO.SERIES[0] }], mark2, fmt, ' ج', {}) + '<p class="o-note">المقارنة بأرقام كل شركة قبل ما تتشال تعاملاتهم مع بعض</p></section>' : '') + '</div>';
    if (multi && (G.un.all || G.off.sell || G.off.rec)) html += '<p class="o-note">عمود «بين الشركات»: بيع شركة لشركة وحسابهم عند بعض بيتشالوا من إجمالي المجموعة' + (G.un.all ? '، ومعاهم ' + e(fmt(G.un.all)) + ' ج ربح في بضاعة اتحولت بينهم ولسه في المخزن (تقديري)' : '') + '.</p>';
    DO.chart = { marks, gs: [] };
    this.grpHtml = html.replace(/>(\s*)-(?=\d)/g, '>$1\u200e-');
  },
  grpClick(ev) {
    const t = ev.target.closest('[data-fn]'), b = ev.target.closest('[data-bar]'); this.chartTip.show = false;
    if (t) { const f = DO.fns[+t.dataset.fn]; if (f) f(ev); } else if (b && DO.chart) { const m = DO.chart.marks[+b.dataset.bar]; if (m && m.go) m.go(); }
  },
  /* رقم في الجدول بيفتح تفاصيله: شركة لوحدها، أو كل الشركات متقسمين */
  async grpGo(id, act, o) {
    if (id === 'all') await this.allCos(); else if (!(await this.pickCo(this.coById(id)))) return;
    if (!act) return this.openLauncher();
    this.openAct(act, Object.assign({}, JSON.parse(JSON.stringify(o || {})), id === 'all' ? { grp: ['__co'] } : {}));
  },
  grpTable() {
    const f = this.filter, G = this.grpCalc(f.from, f.to), multi = G.C.length > 1;
    return { head: ['البند'].concat(G.C.map(c => c.name), multi ? ['بين الشركات', 'المجموعة'] : []), rows: this.grpRowsDef.filter(r => !r.h && (!r.opt || G.C.some(c => c.v[r.k]))).map(r => [r.l].concat(G.C.map(c => this.xn(c.v[r.k])), multi ? [this.xn(G.off[r.k] || 0), this.xn(G.tot[r.k])] : [])) };
  },
  grpExport() { const T = this.grpTable(); return this.exportExcel('group', [{ name: 'لوحة المجموعة', head: T.head, rows: T.rows }], 'لوحة المجموعة — ' + (this.periodText || 'كل الفترات')); },
  grpPrint() { const T = this.grpTable(), e = s => this.escape(s); this.printHtml('لوحة المجموعة', '<div class="pd-head"><h2>لوحة المجموعة</h2><p>' + e(this.periodText || 'كل الفترات') + '</p></div><table><tr>' + T.head.map(h => '<th>' + e(h) + '</th>').join('') + '</tr>' + T.rows.map(r => '<tr>' + r.map((v, i) => '<td>' + (i ? this.fmt(v) : '<b>' + e(v) + '</b>') + '</td>').join('') + '</tr>').join('') + '</table>'); }
}));
