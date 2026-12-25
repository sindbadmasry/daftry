window.DaftryParts.push(() => ({
  async pickCo(c) { this.navOpen = ''; const was = this.activeCos.slice(); this.onlyThisCo(); if (c.id !== this.company.id && !(await this.switchCompany(c.id))) { this.activeCos = was; this.saveActive(); } },
  coScreen() {}, openIc() {}, deleteIc() {}, openIcMatch() {}, openCoCopy() {}, get icPending() { return []; }
}));
