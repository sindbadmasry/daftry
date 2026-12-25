/* بين الشركات: تحويل بضاعة أو فلوس من شركة لشركة.
 * العملية بتتكتب مرة واحدة وبتتسجل في الاتنين بنفس الرقم: عند اللي بعت بيع (أو صرف) وعند اللي استلم شراء (أو قبض).
 * لو التسجيل نجح في واحدة وفشل في التانية بنرجّع الأولى زي ما كانت، ولو ده كمان ما نفعش (النت قطع) بتظهر في المطابقة ونكمّلها منها. */
const IC_PRICE_KEY = 'daftry_ic_price';
const ICF0 = () => ({
  show: false, busy: false, err: '', id: '', nid: '', orig: null, odate: '', kind: 'goods', from: '', to: '', date: '', notes: '',
  fwh: '', twh: '', fcb: '', tcb: '', amount: '', lines: [], truck: '', driver: '', veh: '', more: false,
  tr: { on: false, by: 'from', amount: '', credit: false, party: '', cb: '' }
});
/* تحويل الكمية لو وحدة الصنف مختلفة بين الشركتين (0 = وحدتين مينفعش يتحولوا لبعض) */
const icFx = (a, b) => {
  const k = u => /كجم|كيلو|kg/i.test(String(u || '')) ? 'kg' : /طن|ton/i.test(String(u || '')) ? 'ton' : String(u || '').trim(), x = k(a), y = k(b);
  return x === y ? 1 : x === 'ton' && y === 'kg' ? 1000 : x === 'kg' && y === 'ton' ? .001 : 0;
};
let IC_LINE = 0;

DO.icMap = c => memo('ic:map', c.data, () => new Map((c.data.InterCompany || []).map(r => [String(r.ID), r])));
DO.invMap = c => memo('ic:inv', c.data, () => new Map(c.invoices.map(i => [String(i.ID), i])));
/* حالة التحويل: ok متطابق، miss ناقص عند التانية، diff القيمة أو التاريخ مختلف، lock اتقفلت فترته هناك، none الشركة التانية مش مفتوحة */
DO.icState = (r, c) => {
  const root = c.rawApp(), id = String(r.Peer_ID);
  if (!root.coById(id) || (root.company.id !== id && !root.coData(id))) return 'none';
  const p = root.coCtx(id, true);
  if (!p || !p.seeAll || p.limited || !(p.data.Warehouses || []).length) return 'none';
  const o = DO.icMap(p).get(String(r.ID));
  if (o && String(o.Peer_ID) !== String(c.company.id)) return 'none';
  if (!o) return (p.data.Periods || []).some(x => p.dateKey(x.Cutoff) >= p.dateKey(r.Date)) ? 'lock' : 'miss';
  return o.Dir !== r.Dir && o.Kind === r.Kind && Math.abs(c.num(o.Amount) - c.num(r.Amount)) < .01 && p.dateKey(o.Date) === c.dateKey(r.Date) ? 'ok' : 'diff';
};
DO.icParty = (x, id) => (x.data.Parties || []).find(p => String(p.Company_ID || '') === String(id)) || null;

window.DaftryParts.push(() => ({
  icF: ICF0(), icMw: { show: false, all: false, open: '' },

  /* التحويلات اللي محتاجة تتراجع في الشركات المفتوحة */
  get icPending() {
    void this.coTick; void this.data;
    if (!this.company || !this.seeAll || this.companies.length < 2) return [];
    const out = [], seen = new Set();
    this.coCtxs('all').forEach(c => (c.data.InterCompany || []).forEach(r => {
      const s = seen.has(r.ID) ? '' : DO.icState(r, c);
      if (s === 'miss' || s === 'diff') { seen.add(r.ID); out.push({ r, s, co: c.company.id }); }
    }));
    return out;
  },

  /* ---------- فورم التحويل ---------- */
  icX(k) { void this.coTick; void this.data; const id = this.icF[k]; return id ? this.coCtx(id, true) : null; },
  get icCos() { return this.icF.show ? this.coCtxs('admin').map(x => ({ id: x.company.id, name: x.company.name })) : []; },
  icWhs(k) { const x = this.icX(k); return x ? x.warehouses.map(w => ({ ID: w.ID, Name: w.Name })) : []; },
  icCbs(k) { const x = this.icX(k); return x ? x.cashboxes.map(c => ({ ID: c.ID, Name: c.Name, bal: x.cashboxBalance(c.ID) })) : []; },
  /* أصناف الشركة اللي بتبعت: اللي ليها رصيد في المخزن الأول */
  get icMats() {
    const x = this.icX('from'), wh = this.icF.fwh; if (!x) return [];
    return x.sortedMaterials.map(m => ({ ID: m.ID, q: x.stockIn(m.ID, wh), l: m.Name + ' — ' + x.qtyT(x.stockIn(m.ID, wh), m.Unit) })).sort((a, b) => (b.q > 0) - (a.q > 0));
  },
  icLine(o) { return Object.assign({ k: ++IC_LINE, m: '', q: '', r: '', p: '', t: '', v0: null, s0: '', q0: 0 }, o || {}); },
  icMat(l) { const x = this.icX('from'); return x && l.m ? x.materialById(l.m) : null; },
  icK(l) { const m = this.icMat(l); return m && this.kgU(m.Unit) ? 1000 : 1; },
  icU(l) { const m = this.icMat(l); return m ? this.unitT(m.Unit) : ''; },
  icHave(l) { const x = this.icX('from'); return x && l.m ? x.stockIn(l.m, this.icF.fwh) + this.num(l.q0) : 0; },
  icRec(l) { return l.r === '' || l.r === null ? this.num(l.q) : this.num(l.r); },
  icSig(l) { return [l.m, l.q, l.r, l.p].join('|'); },
  /* القيمة = السعر × المستلم. سطر متعدّلش بيفضل بقيمته الأصلية من غير فرق كسور */
  icVal(l) { return l.v0 !== null && this.icSig(l) === l.s0 ? l.v0 : this.round(this.num(l.p) * this.icRec(l)); },
  get icTotal() { return this.round(this.icF.lines.reduce((s, l) => s + this.icVal(l), 0)); },
  icPrice(l, mode) { const x = this.icX('from'), m = this.icMat(l); if (!m) return 0; return this.rnd((mode === 'sell' ? this.num(m.Sell_Price) : x.matAvg(m.ID) || this.num(m.Buy_Price)) * this.icK(l), 2); },
  icPick(l) { l.t = ''; l.v0 = null; l.q0 = 0; l.p = this.icPrice(l, this.storageGet(IC_PRICE_KEY) || 'cost') || ''; },
  icUse(l, mode) { l.p = this.icPrice(l, mode) || ''; this.storageSet(IC_PRICE_KEY, mode); },
  /* الصنف المقابل عند المستلم: اللي اختاره، أو نفس الاسم، أو صنف جديد */
  icTarget(l, b) { b = b || this.icX('to'); const m = this.icMat(l); if (!b || !m) return null; return l.t ? b.materialById(l.t) || null : b.materials.find(z => String(z.Name).trim() === String(m.Name).trim()) || null; },
  icToMats() { const x = this.icX('to'); return x ? x.sortedMaterials.map(m => ({ ID: m.ID, Name: m.Name })) : []; },
  icAdd() { this.icF.lines.push(this.icLine()); },
  icDrop(i) { this.icF.lines.splice(i, 1); if (!this.icF.lines.length) this.icAdd(); },
  /* تغيير شركة: المخازن والخزن بتاعتها، والأصناف بتتطابق بالاسم */
  icCo(k, was) {
    const f = this.icF, o = k === 'from' ? 'to' : 'from';
    if (f[k] === f[o]) { f[o] = was && was !== f[k] ? was : (this.icCos.find(c => c.id !== f[k]) || {}).id || ''; this.icPlaces(o); }
    this.icPlaces(k);
    if (f.kind !== 'goods') return;
    const x = this.icX('from');
    f.lines.forEach(l => { const m = l.n && x.materials.find(z => String(z.Name).trim() === l.n); if (!m || m.ID !== l.m) { l.m = m ? m.ID : ''; this.icPick(l); } l.t = ''; });
  },
  icPlaces(k) { const x = this.icX(k), f = this.icF; if (!x) return; const p = k[0]; f[p + 'wh'] = x.workWh; f[p + 'cb'] = x.generalCb; if (f.tr.by === k) f.tr.cb = x.generalCb; if (k === 'from') f.veh = ''; },
  icSwap() { const f = this.icF, names = f.lines.map(l => (this.icMat(l) || {}).Name || ''), a = f.from; f.from = f.to; f.to = a; f.lines.forEach((l, i) => { l.n = String(names[i]).trim(); }); this.icPlaces('to'); this.icCo('from'); },
  icKeepNames() { this.icF.lines.forEach(l => { l.n = String((this.icMat(l) || {}).Name || '').trim(); }); },

  async openIc(rec, kind, to, co) {
    this.loading = true; await this.loadAllCos(); this.loading = false;
    const cos = this.coCtxs('admin'), has = id => cos.some(x => x.company.id === id);
    if (rec && !has(String(rec.Peer_ID))) return this.notify('لازم تكون مدير في «' + rec.Peer_Name + '» كمان عشان تعدّل التحويل', 'error');
    if (cos.length < 2) return this.notify('التحويل محتاج شركتين تكون مدير فيهم', 'error');
    const f = ICF0(), main = has(this.company.id) ? this.company.id : cos[0].company.id;
    this.icF = f;
    if (!rec) {
      Object.assign(this.icF, { show: true, kind: kind || 'goods', from: main, to: to && to !== main ? to : cos.find(x => x.company.id !== main).company.id, date: this.today() });
      this.icPlaces('from'); this.icPlaces('to'); this.icF.lines = [this.icLine()];
      return;
    }
    const here = co || this.company.id, peer = String(rec.Peer_ID), out = rec.Dir === 'صادر', A = out ? here : peer, B = out ? peer : here, a = this.coCtx(A, true), b = this.coCtx(B, true);
    const ra = DO.icMap(a).get(String(rec.ID)), rb = DO.icMap(b).get(String(rec.ID));
    Object.assign(this.icF, { id: rec.ID, kind: rec.Kind === 'بضاعة' ? 'goods' : 'cash', from: A, to: B, date: this.dateKey(rec.Date), odate: rec.Date, notes: rec.Notes || '' });
    this.icPlaces('from'); this.icPlaces('to');
    const g = this.icF;
    if (g.kind === 'goods') {
      const ia = ra && DO.invMap(a).get(String(ra.Ref_ID)), ib = rb && DO.invMap(b).get(String(rb.Ref_ID)), any = ia || ib || {};
      Object.assign(g, { truck: any.Truck_No || '', driver: any.Driver || '', veh: ia && ia.lines[0].Vehicle_ID || '' });
      if (ia) g.fwh = this.txWhOf(a, ia); if (ib) g.twh = this.txWhOf(b, ib);
      g.lines = DO.icItems(ra || rec).map((it, i) => {
        const m = ia && ia.lines[i] ? a.materialById(ia.lines[i].Material_ID) : a.materials.find(z => String(z.Name).trim() === String(it.n).trim()), k = this.kgU(it.u) ? 1000 : 1;
        const l = this.icLine({ m: m ? m.ID : '', q: this.rnd(it.q / k, 4), r: Math.abs(it.r - it.q) < .001 ? '' : this.rnd(it.r / k, 4), p: it.r ? this.rnd(it.v / (it.r / k), 2) : '', t: ib && ib.lines[i] ? String(ib.lines[i].Material_ID) : '', v0: this.num(it.v), q0: ia ? this.num(it.q) : 0 });
        const same = m && l.t && b.materialById(l.t) && String(b.materialById(l.t).Name).trim() === String(m.Name).trim(); if (same) l.t = '';
        l.s0 = this.icSig(l); return l;
      });
      const ea = ra && (a.data.Expenses || []).find(e => String(e.Ref_ID) === String(ra.Ref_ID)), eb = rb && (b.data.Expenses || []).find(e => String(e.Ref_ID) === String(rb.Ref_ID)), e = ea || eb;
      if (e) g.tr = { on: true, by: ea ? 'from' : 'to', amount: e.Amount, credit: e.Credit === 'نعم', party: e.Party || '', cb: e.Cashbox_ID || (ea ? a : b).generalCb };
      g.more = !!(g.truck || g.driver || g.veh || e);
    } else {
      const pay = (x, r) => r && (x.data.Payments || []).find(p => String(p.ID) === String(r.Ref_ID)), pa = pay(a, ra), pb = pay(b, rb);
      g.amount = rec.Amount; if (pa) g.fcb = pa.Cashbox_ID; if (pb) g.tcb = pb.Cashbox_ID;
      g.lines = [this.icLine()];
    }
    g.orig = ra ? JSON.parse(JSON.stringify(this.icBuild(g, rec.ID, true))) : null;
    g.show = true;
  },
  /* فاتورة أو سند مربوط بتحويل بين شركتين: تعديله وحذفه من التحويل نفسه، عشان الشركتين يفضلوا متطابقين */
  icLinked(type, r) {
    const id = type === 'exp' || type === 'tax' ? r.Ref_ID : type === 'inv' || type === 'pay' ? r.ID : '';
    return id && (this.data.InterCompany || []).find(z => String(z.Ref_ID) === String(id)) || null;
  },
  txWhOf(x, i) { return i.Warehouse_ID || x.mainWh; },

  icCheck() {
    const f = this.icF, a = this.icX('from'), b = this.icX('to');
    if (!a || !b || f.from === f.to) return 'اختار شركتين مختلفتين';
    if (!f.date) return 'اختار التاريخ';
    if (f.kind === 'cash') return this.num(f.amount) > 0 ? '' : 'اكتب المبلغ';
    const L = f.lines.filter(l => l.m || l.q !== '');
    if (!L.length) return 'أضف صنف واحد على الأقل';
    const need = {};
    for (const l of L) {
      const m = this.icMat(l), t = this.icTarget(l, b);
      if (!m) return 'اختار الصنف';
      if (this.num(l.q) <= 0) return 'اكتب كمية «' + m.Name + '»';
      if (this.icRec(l) <= 0 || this.icRec(l) > this.num(l.q) + 1e-6) return 'الكمية المستلمة من «' + m.Name + '» لازم تكون أكبر من صفر ومش أكبر من المبعوتة';
      if (this.num(l.p) < 0) return 'سعر «' + m.Name + '» غير صالح';
      if (t && !icFx(m.Unit, t.Unit)) return '«' + m.Name + '» بالـ' + m.Unit + ' هنا، وعند «' + b.company.name + '» بالـ' + t.Unit + '. اختار صنف تاني بنفس الوحدة';
      need[l.m] = (need[l.m] || 0) + this.num(l.q) * this.icK(l);
    }
    for (const id of Object.keys(need)) { const rows = L.filter(l => l.m === id), have = a.stockIn(id, f.fwh) + rows.reduce((s, l) => s + this.num(l.q0), 0); if (need[id] > have + .001) return 'المتاح من «' + a.materialById(id).Name + '» في ' + a.whName(f.fwh) + ' ' + a.qtyT(have, a.materialById(id).Unit) + ' بس'; }
    if (f.tr.on && this.num(f.tr.amount) <= 0) return 'اكتب مبلغ النقل أو شيل علامته';
    if (f.tr.on && f.tr.credit && !String(f.tr.party).trim()) return 'اكتب اسم الناقل عشان النقل يتسجل على حسابه';
    return '';
  },
  /* نفس العملية من ناحية كل شركة */
  icBuild(f, id, edit) {
    const a = this.coCtx(f.from, true), b = this.coCtx(f.to, true);
    const day = f.odate && this.dateKey(f.odate) === f.date ? f.odate : f.date === this.today() ? new Date().toISOString() : f.date;
    const base = Object.assign({ ID: id, Kind: f.kind, Date: day, Notes: String(f.notes).trim() }, edit ? { Edit: true } : {});
    const out = Object.assign({}, base, { Side: 'out', Own_ID: f.from, Peer_ID: f.to, Peer_Name: b.company.name }), inn = Object.assign({}, base, { Side: 'in', Own_ID: f.to, Peer_ID: f.from, Peer_Name: a.company.name });
    if (f.kind === 'cash') { Object.assign(out, { Amount: this.round(f.amount), Cashbox_ID: f.fcb }); Object.assign(inn, { Amount: this.round(f.amount), Cashbox_ID: f.tcb }); return { out, inn }; }
    out.lines = []; inn.lines = [];
    f.lines.filter(l => l.m).forEach(l => {
      const m = a.materialById(l.m), t = this.icTarget(l, b), k = this.icK(l), fx = t ? icFx(m.Unit, t.Unit) || 1 : 1, q = this.rnd(this.num(l.q) * k, 4), r = this.rnd(this.icRec(l) * k, 4), v = this.icVal(l);
      out.lines.push({ Material_ID: m.ID, Qty: q, Rec_Qty: r, Total: v });
      inn.lines.push(Object.assign(t ? { Material_ID: t.ID } : { Name: m.Name, Unit: m.Unit, Category: m.Category, Buy_Price: m.Buy_Price, Sell_Price: m.Sell_Price, Extract_Price: m.Extract_Price, For_Sorting: m.For_Sorting, Packages: m.Packages, Notes: m.Notes }, { Qty: this.rnd(q * fx, 4), Rec_Qty: this.rnd(r * fx, 4), Total: v }));
    });
    const T = f.tr, tr = T.on && this.num(T.amount) > 0 ? { Mode: 'fixed', Amount: this.round(T.amount), Credit: !!T.credit, Party: String(T.party || '').trim(), Cashbox_ID: T.credit ? '' : T.cb, In_Cost: T.by === 'to' } : null, car = { Truck_No: String(f.truck).trim(), Driver: String(f.driver).trim() };
    Object.assign(out, car, { Warehouse_ID: f.fwh, Vehicle_ID: f.veh, Transport: T.by === 'from' ? tr : null });
    Object.assign(inn, car, { Warehouse_ID: f.twh, Transport: T.by === 'to' ? tr : null });
    return { out, inn };
  },
  icId() { const d = new Date(), p = n => String(n).padStart(2, '0'); return 'IC-' + String(d.getFullYear()).slice(2) + p(d.getMonth() + 1) + p(d.getDate()) + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + '-' + String(Math.floor(Math.random() * 900000) + 100000); },
  icOffline(ids) { return navigator.onLine === false && ids.some(id => (this.coById(id) || {}).mode === 'cloud'); },
  async saveIc() {
    const f = this.icF; if (f.busy) return;
    f.err = this.icCheck();
    if (!f.err && this.icOffline([f.from, f.to])) f.err = 'التحويل بين الشركات محتاج نت عشان يتسجل في الاتنين مع بعض';
    if (f.err) return this.notify(f.err, 'error');
    const edit = !!f.id, id = f.id || f.nid || (f.nid = this.icId()), P = this.icBuild(f, id, edit), A = this.coName(f.from), B = this.coName(f.to);
    f.busy = true;
    const send = (co, data) => this.coRequest(co, 'saveInterCompany', data, { withData: true });
    const r1 = await send(f.from, P.out);
    let msg = r1.success ? '' : A + ': ' + (r1.error || 'تعذر الحفظ');
    if (!msg) {
      const r2 = await send(f.to, P.inn);
      if (!r2.success) {
        msg = B + ': ' + (r2.error || 'تعذر الحفظ');
        const back = edit && f.orig ? await send(f.from, f.orig.out) : await this.coRequest(f.from, 'deleteInterCompany', { id }, { withData: true });
        msg += back.success ? ' — فمفيش حاجة اتسجلت' : ' — واتسجل عند «' + A + '» بس. كمّله أو احذفه من «المطابقة»';
      }
    }
    f.busy = false; f.err = msg;
    if (msg) return this.notify(msg, 'error');
    this.icF.show = false;
    this.notify(edit ? 'اتعدّل التحويل في الشركتين' : 'اتسجل التحويل في «' + A + '» و«' + B + '»');
  },
  async deleteIc(r, co) {
    const here = co || this.company.id, peer = String(r.Peer_ID), id = String(r.ID);
    if (this.coById(peer)) { this.loading = true; await this.loadAllCos(); this.loading = false; }
    const px = this.coById(peer) && (peer === this.company.id || this.coData(peer)) ? this.coCtx(peer, true) : null, both = !!px && DO.icMap(px).has(id), H = this.coName(here);
    if (px && both && !px.isAdmin) return this.notify('لازم تكون مدير في «' + r.Peer_Name + '» كمان عشان تحذف التحويل', 'error');
    if (this.icOffline(both ? [here, peer] : [here])) return this.notify('حذف التحويل محتاج نت عشان يتحذف من الشركتين مع بعض', 'error');
    const q = both ? 'التحويل هيتحذف من «' + H + '» و«' + r.Peer_Name + '»، والمخزون والحسابات بيرجعوا زي ما كانوا.' : px ? 'التحويل مش موجود عند «' + r.Peer_Name + '». يتحذف من «' + H + '»؟' : '«' + r.Peer_Name + '» مش مفتوحة عندك، فالتحويل هيتحذف من «' + H + '» بس. تكمل؟';
    if (!(await this.ask(q, 'حذف'))) return;
    // المستلم الأول: لو البضاعة اتباعت الحذف بيترفض قبل ما أي حاجة تتغيّر
    const inn = r.Dir === 'وارد' ? here : peer, list = !both ? [here] : inn === here ? [here, peer] : [peer, here];
    this.loading = true;
    for (let i = 0; i < list.length; i++) {
      const x = await this.coRequest(list[i], 'deleteInterCompany', { id }, { withData: true });
      if (!x.success) { this.loading = false; return this.notify(this.coName(list[i]) + ': ' + (x.error || 'تعذر الحذف') + (i ? ' — اتحذف من التانية، كمّله من «المطابقة»' : ''), 'error'); }
    }
    this.loading = false;
    this.notify(both ? 'اتحذف التحويل من الشركتين' : 'اتحذف التحويل');
  },

  /* ---------- إذن التحويل (ورقة مع العربية) ---------- */
  printIc(r) {
    const e = s => this.escape(s), out = r.Dir === 'صادر', L = DO.icItems(r), inv = DO.invMap(this).get(String(r.Ref_ID)), me = this.company.name;
    const body = this.printHeader() + '<h3>' + (r.Kind === 'بضاعة' ? 'إذن تحويل بضاعة' : 'سند تحويل نقدية') + ' بين شركتين</h3><table><tr><td>رقم التحويل</td><td>' + e(r.ID) + '</td><td>التاريخ</td><td>' + e(this.fmtDate(r.Date)) + '</td></tr><tr><td>من</td><td><b>' + e(out ? me : r.Peer_Name) + '</b></td><td>إلى</td><td><b>' + e(out ? r.Peer_Name : me) + '</b></td></tr>'
      + (inv && (inv.Truck_No || inv.Driver) ? '<tr><td>العربية</td><td>' + e(inv.Truck_No || '-') + '</td><td>السواق</td><td>' + e(inv.Driver || '-') + '</td></tr>' : '') + '</table>'
      + (L.length ? '<table><tr><th>م</th><th>الصنف</th><th>المبعوت</th><th>المستلم</th><th>القيمة</th></tr>' + L.map((i, n) => '<tr><td>' + (n + 1) + '</td><td>' + e(i.n) + '</td><td>' + e(this.qtyT(i.q, i.u)) + '</td><td>' + e(this.qtyT(i.r, i.u)) + '</td><td>' + this.fmt(i.v) + '</td></tr>').join('') + '</table>' : '')
      + '<p class="total" style="text-align:center">الإجمالي: ' + this.fmt(r.Amount) + ' ج</p>' + (r.Notes ? '<p class="muted">' + e(r.Notes) + '</p>' : '') + '<div class="sign"><span>المُسلِّم: ................</span><span>السواق: ................</span><span>المُستلِم: ................</span></div>';
    this.printHtml('إذن تحويل ' + r.ID, body);
  },

  /* شركة اترجعت من نسخة احتياطية جوه شركة جديدة: رقمها اتغيّر، والتحويلات القديمة لسه بتشاور على الرقم القديم.
   * كل شركة شايلة أرقامها القديمة في إعداداتها، فبنربط الشقايق ببعض تاني من غير ما المستخدم يعمل حاجة */
  async icRelink() {
    if (this.readMode && this.readMode.on) return;
    const Z = this.coCtxs('admin').map(x => {
      const own = String(x.setting('Company_ID', '') || ''), was = String(x.setting('Company_Was', '') || '').split(',').concat(own).filter(i => i && i !== x.company.id);
      const peers = [...new Set((x.data.InterCompany || []).map(r => String(r.Peer_ID)).concat((x.data.Parties || []).map(p => String(p.Company_ID || '')).filter(Boolean)))];
      return { id: x.company.id, mode: x.company.mode, own, was, peers };
    });
    for (const z of Z) {
      const map = {}, me = z.was.concat(z.id), knows = q => q.peers.some(i => me.includes(i));
      z.peers.forEach(p => {
        const live = !!this.coById(p), P = Z.find(q => q.id === p);
        if (P && P.peers.includes(z.id)) return; // الاتنين شايفين بعض: الربط سليم
        // الشقيقة القديمة لسه موجودة (نسخة منها اتنقلت بس): بنتربط باللي اتنقلت لو هي كمان شايلة رقمنا
        let c = Z.filter(q => q !== z && q.was.includes(p)); const sure = c.filter(knows);
        if (live || sure.length) c = sure;
        const to = c.find(q => q.mode === z.mode) || c[c.length - 1];
        if (to && to.id !== p) map[p] = to.id;
      });
      if (Object.keys(map).length || (z.peers.length ? z.own !== z.id : z.own && z.own !== z.id)) await this.coRequest(z.id, 'relinkCompany', { Own_ID: z.id, map }, { withData: true });
    }
  },

  /* ---------- المطابقة: حساب كل شركة عند التانية لازم يطلع متعاكس ---------- */
  async openIcMatch() {
    this.loading = true; await this.loadAllCos(); this.loading = false;
    if (this.coCtxs('all').length < 2) return this.notify('المطابقة محتاجة شركتين مفتوحين على الأقل', 'error');
    this.icMw = { show: true, all: false, open: '' };
  },
  get icPairs() {
    if (!this.icMw.show) return [];
    const X = this.coCtxs('all'), out = [];
    X.forEach((a, i) => X.slice(i + 1).forEach(b => {
      const A = a.company.id, B = b.company.id, pa = DO.icParty(a, B), pb = DO.icParty(b, A);
      const rows = (x, id) => (x.data.InterCompany || []).filter(r => String(r.Peer_ID) === id), ra = rows(a, B), rb = rows(b, A);
      const ba = pa ? this.round(a.partyBalance(pa.Name)) : 0, bb = pb ? this.round(b.partyBalance(pb.Name)) : 0, seen = new Set(), list = [];
      [[a, ra, b], [b, rb, a]].forEach(([x, l, y]) => l.forEach(r => {
        if (seen.has(r.ID)) return; seen.add(r.ID);
        const st = DO.icState(r, x), o = DO.icMap(y).get(String(r.ID)), sent = r.Dir === 'صادر';
        list.push({ id: r.ID, r, co: x.company.id, st, date: r.Date, from: sent ? x.company.name : y.company.name, to: sent ? y.company.name : x.company.name, kind: r.Kind, items: DO.icItems(r).map(z => z.n).join('، '), va: this.num(r.Amount), vb: o ? this.num(o.Amount) : null, miss: st === 'miss' ? y.company.name : '', can: a.isAdmin && b.isAdmin, d2: o && this.dateKey(o.Date) !== this.dateKey(r.Date) ? this.fmtDate(o.Date) : '' });
      }));
      list.sort((p, q) => new Date(q.date) - new Date(p.date));
      // حركات على حساب الشركة التانية اتسجلت من غير تحويل: غالباً هي سبب الفرق
      const extra = (x, p, l) => { if (!p) return []; const ref = new Set(l.map(r => String(r.Ref_ID))); return x.partyRows(p.Name).filter(r => !(r.ref && ref.has(String(r.ref.rec.ID)))).map(r => ({ at: x.company.name, date: r.date ? this.fmtDate(r.date) : 'رصيد سابق', desc: r.desc, v: this.round(this.num(r.a) - this.num(r.b)) })).filter(r => Math.abs(r.v) > .004); };
      const diff = this.round(ba + bb), bad = list.filter(r => r.st === 'miss' || r.st === 'diff').length;
      out.push({
        key: A + '|' + B, a: a.company.name, b: b.company.name, A, B, ca: this.coColor(a.company), cb: this.coColor(b.company), ba, bb, diff, ok: Math.abs(diff) < .01 && !bad, bad, list, none: !list.length && !pa && !pb,
        ex: Math.abs(diff) < .01 ? [] : extra(a, pa, ra).concat(extra(b, pb, rb)), who: Math.abs(ba) < .01 && Math.abs(bb) < .01 ? '' : ba > 0 ? b.company.name + ' عليها لـ' + a.company.name : a.company.name + ' عليها لـ' + b.company.name,
        links: [[a, b, pa, ra], [b, a, pb, rb]].map(([x, y, p, l]) => ({ at: x.company.id, peer: y.company.id, l: 'حساب «' + y.company.name + '» عند «' + x.company.name + '»', id: p ? p.ID : '', name: p ? p.Name : '', fixed: l.length > 0 || !x.isAdmin, opts: l.length ? [] : (x.data.Parties || []).filter(z => !z.Company_ID || String(z.Company_ID) === y.company.id).map(z => ({ ID: z.ID, Name: z.Name })) }))
      });
    }));
    return out.sort((p, q) => p.none - q.none || p.ok - q.ok);
  },
  icRowsOf(p) { return this.icMw.all ? p.list : p.list.filter(r => r.st === 'miss' || r.st === 'diff'); },
  async icLink(l, id) {
    const r = await this.coRequest(l.at, 'linkCompanyParty', { Peer_ID: l.peer, Party_ID: id }, { withData: true });
    this.notify(r.success ? (id ? 'اتربط الحساب' : 'اتفك الربط') : r.error || 'تعذر الربط', r.success ? '' : 'error');
  },
  /* تحويل متسجل في شركة وناقص في التانية: نسجّل الناقص بنفس البيانات */
  async icComplete(p) {
    const r = p.r, have = this.coCtx(p.co, true), peer = String(r.Peer_ID), miss = this.coCtx(peer, true), goods = r.Kind === 'بضاعة', side = r.Dir === 'صادر' ? 'in' : 'out';
    const d = { ID: r.ID, Side: side, Kind: goods ? 'goods' : 'cash', Own_ID: peer, Peer_ID: p.co, Peer_Name: have.company.name, Date: r.Date, Notes: r.Notes || '' };
    if (goods) {
      const inv = DO.invMap(have).get(String(r.Ref_ID)); d.Warehouse_ID = miss.mainWh; if (inv) { d.Truck_No = inv.Truck_No; d.Driver = inv.Driver; }
      d.lines = DO.icItems(r).map((it, i) => {
        const m = inv && inv.lines[i] ? have.materialById(inv.lines[i].Material_ID) : null, t = miss.materials.find(z => String(z.Name).trim() === String(it.n).trim()), fx = t ? icFx(it.u, t.Unit) || 1 : 1;
        return Object.assign(t ? { Material_ID: t.ID } : { Name: it.n, Unit: it.u, Category: m && m.Category, Buy_Price: m && m.Buy_Price, Sell_Price: m && m.Sell_Price, Packages: m && m.Packages }, { Qty: this.rnd(it.q * fx, 4), Rec_Qty: this.rnd(it.r * fx, 4), Total: it.v });
      });
    } else { d.Amount = r.Amount; d.Cashbox_ID = miss.generalCb; }
    if (!(await this.ask('يتسجل عند «' + miss.company.name + '» ' + (side === 'in' ? 'استلام ' : 'خروج ') + (goods ? 'البضاعة ' + (side === 'in' ? 'في ' : 'من ') + miss.whName(miss.mainWh) : this.fmt(r.Amount) + ' ج ' + (side === 'in' ? 'في ' : 'من ') + miss.cbName(miss.generalCb)) + '؟', 'سجّله'))) return;
    this.loading = true;
    const x = await this.coRequest(peer, 'saveInterCompany', d, { withData: true });
    this.loading = false;
    this.notify(x.success ? 'اتسجل الناقص، والتحويل بقى متطابق' : miss.company.name + ': ' + (x.error || 'تعذر الحفظ'), x.success ? '' : 'error');
  }
}));
