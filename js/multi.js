/* أكتر من شركة مع بعض.
 * الشركة الأساسية (company) هي اللي بيتسجل فيها، و activeCos شركات تانية معروضة معاها.
 * كل شركة تانية ليها «سياق»: كائن ورث كل دوال التطبيق لكن ببياناتها ومستخدمها هي،
 * فأي حساب (رصيد عميل، ربح، قيمة مخزون...) بيشتغل عليها بنفس الكود من غير ما نفتحها. */
const CO_DATA = new Map(), CO_CTX = new Map();
window.DaftryParts.push(() => ({
    coSwitch: { show: false, q: '' },

    rootApp() { return document.body._x_dataStack[0]; },
    /* نفس التطبيق من غير تتبع تفاعلي (للحسابات الكبيرة في العروض) */
    rawApp() { return Alpine.raw(this.rootApp()); },
    coData(id) { return CO_DATA.get(id) || null; },
    setCoData(id, res) { CO_DATA.set(id, Object.assign(EMPTY_DATA(), Alpine.raw(res))); this.coTick++; },
    dropCo(id) { CO_DATA.delete(id); CO_CTX.delete(id); CO_CTX.delete(id + '|raw'); if (this.activeCos.includes(id)) { this.activeCos = this.activeCos.filter(x => x !== id); this.saveActive(); } this.coTick++; },

    /* طلب على أي شركة (حتى لو مش هي المفتوحة). withData بيحدّث بياناتها المعروضة */
    async coRequest(id, action, data = {}, opts = {}) {
      const c = this.coById(id), s = this.sessionOf(id);
      if (!c) return { success: false, error: 'الشركة دي مش موجودة عندك' };
      if (!s) return { success: false, locked: true, error: 'ادخل على «' + c.name + '» الأول' };
      let res;
      try { res = await this.engineOf(c).request({ action, data, token: s.token, ref: opts.ref || '', withData: !!opts.withData, fresh: !!opts.fresh }); }
      catch (e) { return { success: false, error: String(e && e.message || e) }; }
      if (res && res.authError) { if (c.mode === 'cloud') this.refreshCompanies(); else this.dropSession(id); }
      if (res && res.success && res.data) { if (this.company && this.company.id === id) this.applyData(res.data); else this.setCoData(id, res.data); }
      return res || { success: false, error: 'حدث خطأ' };
    },
    async loadCo(id, fresh) {
      const c = this.coById(id);
      if (!c || !this.sessionOf(id)) return false;
      this.hookCloud(c);
      const r = await this.coRequest(id, 'getAllData', {}, { fresh: !!fresh });
      if (r && r.success) { this.setCoData(id, r); return true; }
      return false;
    },

    /* ---------- الشركات المعروضة مع بعض ---------- */
    saveActive() { this.storageSet(ACTIVE_KEY, JSON.stringify(this.activeCos)); },
    loadActive() {
      let l = []; try { l = JSON.parse(this.storageGet(ACTIVE_KEY) || '[]'); } catch (e) { /* */ }
      this.activeCos = (Array.isArray(l) ? l : []).filter(id => this.company && id !== this.company.id && this.coById(id) && this.sessionOf(id));
    },
    async loadActiveData() {
      const list = this.activeCos.slice();
      const ok = await Promise.all(list.map(id => this.loadCo(id)));
      const bad = list.filter((id, i) => !ok[i] && !CO_DATA.has(id));
      if (bad.length) { this.activeCos = this.activeCos.filter(id => !bad.includes(id)); this.saveActive(); }
    },
    isActive(c) { return !!this.company && (c.id === this.company.id || this.activeCos.includes(c.id)); },
    /* علامة ✓ في قايمة الشركات: تظهر بياناتها مع الشركة الأساسية */
    async toggleCo(c) {
      if (this.readMode && this.readMode.on) return this.notify('اقفل وضع القراءة الأول', 'error');
      if (c.id === this.company.id) {
        // إلغاء الأساسية = اللي بعدها تبقى هي الأساسية
        if (!this.activeCos.length) return;
        const next = this.activeCos[0], rest = this.activeCos.slice(1);
        if (await this.switchCompany(next)) { this.activeCos = rest; this.saveActive(); }
        return;
      }
      if (this.activeCos.includes(c.id)) { this.activeCos = this.activeCos.filter(x => x !== c.id); this.saveActive(); return; }
      if (!this.sessionOf(c.id) && c.mode === 'offline') await this.unlockLocal();
      if (!this.sessionOf(c.id)) return this.askUnlock(c);
      this.loading = true;
      const ok = await this.loadCo(c.id);
      this.loading = false;
      if (!ok) return this.notify('تعذر فتح بيانات «' + c.name + '»', 'error');
      this.activeCos = this.activeCos.concat([c.id]); this.saveActive();
    },
    async allCos() { for (const c of this.openCompanies) if (!this.isActive(c) && (this.sessionOf(c.id) || c.mode === 'cloud')) await this.toggleCo(c); },
    onlyThisCo() { this.activeCos = []; this.saveActive(); },

    /* سياق شركة: نفس دوال التطبيق ببيانات الشركة دي. الكتابة عليه ما بتوصلش للتطبيق الأساسي */
    coCtx(id, plain) {
      void this.coTick;
      const root = plain ? this.rawApp() : this.rootApp(), key = id + (plain ? '|raw' : '');
      if (!root.company || root.company.id === id) return root;
      const data = CO_DATA.get(id), c = root.coById(id), s = root.sessionOf(id);
      if (!data || !c || !s) return null;
      let x = CO_CTX.get(key);
      if (!x || x.data !== data) {
        const o = Object.create(root);
        const own = { isCtx: true, data, company: { id: c.id, name: c.name, mode: c.mode, color: c.color }, user: s.user, token: s.token, defaultWh: '', stockWh: '', stockCat: '', queue: [], failedQueue: [], alertAudit: [], revAudit: [], readMode: { on: false } };
        Object.keys(own).forEach(k => Object.defineProperty(o, k, { value: own[k], writable: true, enumerable: true, configurable: true }));
        // الفترة نفسها، لكن فلتر المخزن خاص بالشركة الأساسية
        Object.defineProperty(o, 'filter', { get: () => ({ from: root.filter.from, to: root.filter.to, wh: '' }), configurable: true });
        CO_CTX.set(key, x = { data, o });
      }
      return x.o;
    },
    /* الشركات المعروضة دلوقتي: الأساسية الأول */
    get viewCos() { void this.coTick; return [this.rootApp()].concat(this.activeCos.map(id => this.coCtx(id)).filter(Boolean)); },
    get multiCo() { return this.activeCos.length > 0; },
    /* مجموع رقم على كل الشركات المعروضة */
    sumCos(fn) { return this.round(this.viewCos.reduce((s, c) => s + this.num(fn(c)), 0)); }
}));
