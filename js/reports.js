window.DaftryParts.push(() => ({
    /* ---------- الرسوم البيانية (SVG) ---------- */
    /* ---------- التقارير ---------- */
    get dailySeries() {
      const inv = this.invoices.filter(i => this.inRange(i.Date) && this.inWh(this.txWh(i)));
      const keys = inv.map(i => this.dateKey(i.Date)).filter(Boolean).sort();
      const from = this.filter.from || keys[0], to = this.filter.to || keys[keys.length - 1];
      const empty = { labels: [], monthly: false, series: [{ name: 'المبيعات', values: [] }, { name: 'المشتريات', values: [] }] };
      if (!from || !to || from > to) return empty;
      const d0 = new Date(from + 'T12:00:00'), d1 = new Date(to + 'T12:00:00');
      const monthly = (d1 - d0) / 864e5 > 62;
      const labels = [], idx = {};
      if (monthly) {
        const c = new Date(d0.getFullYear(), d0.getMonth(), 1);
        while (c <= d1) { const k = c.getFullYear() + '-' + this.pad(c.getMonth() + 1); idx[k] = labels.length; labels.push(k); c.setMonth(c.getMonth() + 1); }
      } else {
        const c = new Date(d0);
        while (c <= d1) { const k = this.dateKey(c); idx[k] = labels.length; labels.push(k); c.setDate(c.getDate() + 1); }
      }
      const sales = labels.map(() => 0), buys = labels.map(() => 0);
      inv.forEach(i => { const k = monthly ? this.dateKey(i.Date).slice(0, 7) : this.dateKey(i.Date); const j = idx[k]; if (j === undefined) return; if (i.Type === 'بيع') sales[j] += i.Total; else buys[j] += i.Total; });
      return { labels, monthly, series: [{ name: 'المبيعات', values: sales.map(v => this.round(v)) }, { name: 'المشتريات', values: buys.map(v => this.round(v)) }] };
    },
    get profitByMaterial() {
      const map = {};
      this.transactions.filter(t => t.Type === 'بيع' && this.inRange(t.Date) && this.inWh(this.txWh(t))).forEach(t => {
        const r = map[t.Material_Name] || (map[t.Material_Name] = { name: t.Material_Name, unit: this.unitOf(t.Material_ID), profit: 0, qty: 0 });
        r.profit += this.num(t.Total) - this.num(t.Cost_Total); r.qty += this.num(t.Qty);
      });
      const list = Object.values(map).sort((a, b) => b.profit - a.profit);
      const top = Math.max(1, ...list.map(r => Math.abs(r.profit)));
      return list.map(r => ({ ...r, profit: this.round(r.profit), pct: Math.max(2, Math.abs(r.profit) / top * 100) }));
    },
    get whReport() {
      const rows = {};
      const row = id => rows[id] || (rows[id] = { name: id ? this.whName(id) : 'عام (غير مرتبط بمخزن)', sales: 0, gross: 0, expenses: 0, salaries: 0, waste: 0 });
      this.warehouses.forEach(w => row(w.ID));
      this.transactions.filter(t => t.Type === 'بيع' && this.inRange(t.Date)).forEach(t => { const r = row(this.txWh(t)); r.sales += this.num(t.Total); r.gross += this.num(t.Total) - this.num(t.Cost_Total); });
      (this.data.Expenses || []).filter(e => this.inRange(e.Date)).forEach(e => { row(e.Warehouse_ID || '').expenses += this.plExp(e); });
      (this.data.WorkerTx || []).filter(t => this.inRange(t.Date)).forEach(t => { row(t.Warehouse_ID || '').salaries += this.salaryCost(t); });
      (this.data.StockMoves || []).filter(m => this.inRange(m.Date)).forEach(m => { row(m.Type === 'نقل' ? m.To_Warehouse : m.From_Warehouse).waste += this.num(m.Cost_Value); });
      return Object.entries(rows).filter(([id, r]) => id || r.expenses || r.salaries).map(([, r]) => ({ ...r, net: this.round(r.gross - r.expenses - r.salaries - r.waste) }));
    },
    /* أعمار الديون: المدفوعات تُخصم من أقدم الفواتير أولاً */
    get aging() {
      const now = new Date();
      return this.allParties.filter(p => p.balance > 0.001).map(p => {
        const debits = [];
        let credit = 0;
        this.partyRows(p.Name).forEach(r => { if (r.a) debits.push({ date: r.opening ? '2000-01-01' : r.date, amt: r.a }); if (r.b) credit += r.b; });
        debits.sort((a, b) => new Date(a.date) - new Date(b.date));
        const b = [0, 0, 0, 0];
        debits.forEach(d => {
          const used = Math.min(credit, d.amt); credit -= used;
          const left = d.amt - used;
          if (left > 0.001) { const days = (now - new Date(d.date)) / 864e5; b[days <= 30 ? 0 : days <= 60 ? 1 : days <= 90 ? 2 : 3] += left; }
        });
        return { name: p.Name, b: b.map(v => this.round(v)), total: this.round(b.reduce((s, v) => s + v, 0)) };
      }).filter(r => r.total > 0.001).sort((a, b) => b.b[3] - a.b[3] || b.total - a.total);
    },
    printAging() {
      const e = s => this.escape(s);
      const rows = this.aging.map(r => `<tr><td>${e(r.name)}</td>${r.b.map(v => `<td>${v ? this.fmt(v) : '—'}</td>`).join('')}<td><b>${this.fmt(r.total)}</b></td></tr>`).join('');
      this.printHtml('أعمار الديون', `${this.printHeader()}<h3>أعمار الديون المستحقة لنا</h3><p class="muted">حتى ${this.today()}</p><table><tr><th>العميل</th><th>حتى 30 يوم</th><th>31-60</th><th>61-90</th><th>أكثر من 90</th><th>الإجمالي</th></tr>${rows}</table>`);
    },

    /* ---------- سجل التعديلات ---------- */
    async openAudit() {
      this.auditW = { show: true, rows: [], filter: '' };
      this.loading = true;
      const res = await this.callApi('getAudit', { limit: 500 });
      this.loading = false;
      if (res && res.success) this.auditW.rows = res.rows; else this.notify(res && res.error || 'تعذر تحميل السجل', 'error');
    },
    exportAudit() {
      const f = this.auditW.filter, rows = this.auditW.rows.filter(r => !f || r.Action === f).map(r => [this.fmtDate(r.Date, true), r.User, r.Action, SHEET_AR[r.Sheet] || r.Sheet, this.auditLines(r).join(' / ')]);
      return rows.length ? this.exportExcel('audit', [{ name: 'سجل التعديلات', head: ['التاريخ', 'المستخدم', 'العملية', 'السجل', 'التفاصيل'], rows }], 'سجل التعديلات والحذف') : this.notify('لا توجد سجلات للتصدير', 'error');
    },
    auditLines(r) {
      const parse = v => { try { return v ? JSON.parse(v) : null; } catch (e) { return null; } };
      const o = parse(r.Old), n = parse(r.New);
      const desc = x => {
        if (!x) return '';
        if (Array.isArray(x)) { const f = x[0] || {}; return 'فاتورة ' + (f.Type || '') + ' - ' + (f.Party || '') + ': ' + x.map(l => l.Material_Name + ' ' + this.qtyT(l.Qty, this.unitOf(l.Material_ID))).join('، ') + ' = ' + this.fmt(x.reduce((s, l) => s + this.num(l.Total), 0)) + ' (مدفوع ' + this.fmt(x.reduce((s, l) => s + this.num(l.Paid), 0)) + ')'; }
        return ['Type', 'Party', 'Holder', 'Material_Name', 'Category', 'Description', 'Name', 'Username', 'Amount', 'Total', 'Qty_Sent', 'Waste_Qty'].filter(k => x[k] !== undefined).map(k => x[k]).join(' - ');
      };
      if (r.Action === 'حذف') return ['المحذوف: ' + desc(o), 'رقم السجل: ' + r.Record_ID];
      if (r.Action === 'تعديل') {
        if (Array.isArray(o) || Array.isArray(n)) return ['قبل: ' + desc(o), 'بعد: ' + desc(n)];
        const skip = ['Edited_By', 'Edited_At', 'User', 'ID'];
        const keys = [...new Set([...Object.keys(o || {}), ...Object.keys(n || {})])].filter(k => !skip.includes(k) && String((o || {})[k] ?? '') !== String((n || {})[k] ?? ''));
        const val = (k, v) => k === 'Date' && v ? this.fmtDate(v, true) : this.aprVal(k, v);
        return keys.length ? keys.slice(0, 8).map(k => (FIELD_AR[k] || k) + ': ' + val(k, (o || {})[k]) + ' ← ' + val(k, (n || {})[k])) : ['بدون تغيير في القيم'];
      }
      return [desc(n) || JSON.stringify(n || {})];
    },
}));
