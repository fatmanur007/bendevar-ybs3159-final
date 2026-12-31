/* =====================================================================
   CRM bildirim zili (crm-bildirim.js) — iki CRM ekranının ortak parçası (window.BVBildirim)
   Liste ve okunmamış sayısı /api/crm/notifications ucundan gelir; tarayıcı sayı tutmaz ya da artırmaz.
   ===================================================================== */
(() => {
  "use strict";
  const { el, get, post } = window.BV;
  const simge = (yol) => {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "simge"); s.setAttribute("aria-hidden", "true");
    p.setAttribute("d", yol); s.append(p);
    return s;
  };
  const tarih = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", timeZone: "Europe/Istanbul" });
  const nezaman = (iso) => {
    const dk = Math.floor((Date.now() - Date.parse(iso)) / 60000);
    return dk < 1 ? "Şimdi" : dk < 60 ? `${dk} dk önce` : dk < 1440 ? `${Math.floor(dk / 60)} sa önce` : dk < 10080 ? `${Math.floor(dk / 1440)} gün önce` : tarih.format(new Date(iso));
  };

  /** ac(hedef): olayın kaydını açar. alt: listenin altındaki isteğe bağlı düğme { ad, tik }. */
  function kur({ kap, sinif, ac, alt }) {
    const rozet = el("b", { class: "zil__sayi", hidden: true, "aria-hidden": "true" });
    const dugme = el("button", { class: sinif + " zil", type: "button", "aria-label": "Bildirimler", title: "Bildirimler", "aria-expanded": "false" }, simge("M18 9a6 6 0 0 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9M10 20a2.2 2.2 0 0 0 4 0"), rozet);
    const haber = el("span", { class: "zil__haber", role: "status" });
    const liste = el("ul", { class: "zil__liste" });
    const hepsi = el("button", { type: "button", class: "zil__hepsi", onclick: () => oku(son.items.filter((x) => !x.read).map((x) => x.key)) }, "Tümünü okundu say");
    const kutu = el("div", { class: "zil__kutu", popover: "auto", role: "dialog", "aria-label": "Bildirimler" }, el("div", { class: "zil__ust" }, el("h2", null, "Bildirimler"), hepsi), liste,
      alt ? el("button", { type: "button", class: "zil__alt", onclick: () => { kutu.hidePopover(); alt.tik(); } }, alt.ad) : null);
    let son = { unread: 0, items: [] }, ilk = true, no = 0;

    function ciz(y) {
      if (!ilk && y.unread > son.unread) haber.textContent = `${y.unread} okunmamış bildirim var.`;
      ilk = false;
      son = y;
      rozet.hidden = !y.unread;
      rozet.textContent = y.unread > 99 ? "99+" : String(y.unread);
      dugme.setAttribute("aria-label", y.unread ? `Bildirimler, ${y.unread} okunmamış` : "Bildirimler");
      hepsi.hidden = !y.unread;
      const odak = kutu.contains(document.activeElement) ? document.activeElement.dataset.anahtar : null;
      liste.replaceChildren(...(y.items.length ? y.items.map((o) => el("li", null, el("button", { type: "button", class: "zil__olay" + (o.read ? "" : " zil__olay--yeni"), "data-anahtar": o.key, onclick: () => { kutu.hidePopover(); if (!o.read) oku([o.key]); ac(o.target); } },
        el("strong", null, o.title, o.read ? null : el("span", { class: "zil__gizli" }, " (okunmadı)")), el("span", null, o.detail), el("small", null, nezaman(o.at))))) : [el("li", { class: "zil__bos" }, "Biriminle ilgili yeni bir şey yok.")]));
      if (odak) [...liste.querySelectorAll("button")].find((b) => b.dataset.anahtar === odak)?.focus();
    }
    async function istek(yap) { const n = ++no; try { const y = await yap(); if (n === no) ciz(y); } catch { /* bağlantı yazısı zaten gösterilir; sonraki değişiklikte yeniden denenir */ } }
    const yenile = () => istek(() => get("/api/crm/notifications"));
    const oku = (keys) => { if (keys.length) istek(() => post("/api/crm/notifications/read", { keys })); };

    dugme.popoverTargetElement = kutu;
    kutu.addEventListener("beforetoggle", (e) => {
      if (e.newState !== "open") return;
      const r = dugme.getBoundingClientRect();
      kutu.style.top = r.bottom + 8 + "px";
      const en = document.documentElement.clientWidth;
      kutu.style.right = Math.max(8, Math.min(en - r.right, en - Math.min(400, en - 16) - 8)) + "px";
      ciz(son); // "3 dk önce" yazıları güncellensin
    });
    kutu.addEventListener("toggle", (e) => dugme.setAttribute("aria-expanded", String(e.newState === "open")));
    kap.append(dugme, haber);
    document.body.append(kutu); // başlıktaki düğme kuralları listeye uygulanmasın
    yenile();
    return { yenile };
  }
  window.BVBildirim = { kur };
})();
