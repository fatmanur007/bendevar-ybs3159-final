/* =====================================================================
   Kampanya kuponu görünümü (kampanya-kart.js)
   Sitedeki kupon ile CRM'deki canlı önizleme aynı çizimi kullanır; pazarlama ne görürse müşteri onu görür.
   Metin yalnız textContent ile yazılır. window.BVKampanya
   ===================================================================== */
(() => {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";
  const EV = (x, y, g, h) => `M${x} ${y}v${-h}l${g / 2} ${-g * 0.42}l${g / 2} ${g * 0.42}v${h}z`;
  /* Her sahne [sınıf, yol] çiftleridir. z: zemin tonu, c: çizgi, v: vurgu (dolu). */
  const SAHNE = {
    yildiz: [["z", EV(18, 128, 40, 34)], ["z", EV(122, 128, 48, 30)], ["d", EV(64, 128, 52, 48)], ["v", "M84 128v-18h12v18z"],
      ["c", "M30 40L62 22L96 44L136 18L172 38"], ["v", "M96 28l4.7 10.6 11.5 1.2-8.6 7.7 2.4 11.3-10-5.8-10 5.8 2.4-11.3-8.6-7.7 11.5-1.2z"],
      ["v", "M27 40a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0-6.8 0M58.6 22a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0-6.8 0M132.6 18a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0-6.8 0M168.6 38a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0-6.8 0"]],
    komsu: [["d", EV(14, 128, 72, 52)], ["d", EV(114, 128, 72, 52)], ["v", "M32 86h14v14H32zM154 86h14v14h-14z"], ["z", "M54 128v-26h16v26zM130 128v-26h16v26z"],
      ["c", "M70 60C82 34 118 34 130 60"], ["v", "M90 30h20v18H90z"], ["z", "M98 30h4v18h-4z"]],
    donus: [["z", "M56 92a44 44 0 0 1 88 0z"], ["c", "M100 26v12M52 46l8 9M148 46l-8 9M30 82l12 4M170 82l-12 4"], ["d", "M0 92h200v36H0z"],
      ["c", "M188 116C150 122 116 100 84 108C62 114 46 118 28 110"], ["v", "M12 108l20-10-2 21z"]],
    ayri: [["z", "M46 26h60l22 84H24z"], ["c", "M76 26V10M20 128h160"], ["v", "M58 38h36l-7-18H65z"],
      ["d", "M98 74a10 10 0 0 1 10-10h40a10 10 0 0 1 10 10v24h-60z"], ["d", "M88 90a8 8 0 0 1 16 0v14h48V90a8 8 0 0 1 16 0v30H88z"], ["v", "M106 98h44v8h-44z"], ["c", "M94 120v8M162 120v8"]],
    sade: [["d", "M54 44h62l34 34-34 34H54z"], ["v", "M112 78a6 6 0 1 0 12 0a6 6 0 1 0-12 0"], ["c", "M68 66h28M68 90h20"]],
  };
  function gorsel(tema) {
    const s = document.createElementNS(NS, "svg");
    s.setAttribute("viewBox", "0 0 200 140");
    s.setAttribute("aria-hidden", "true");
    s.setAttribute("class", "kpn-gorsel");
    for (const [sinif, yol] of SAHNE[tema] || SAHNE.sade) {
      const p = document.createElementNS(NS, "path");
      p.setAttribute("class", "kpn-" + sinif);
      p.setAttribute("d", yol);
      s.append(p);
    }
    return s;
  }
  const para = (k) => window.BV.para(k);
  const gun = (iso) => new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", timeZone: "Europe/Istanbul" }).format(new Date(iso));
  /** Kalan süre: müşterinin anlayacağı biçimde. */
  function kalan(iso) {
    const saat = (new Date(iso) - Date.now()) / 36e5;
    if (saat <= 0) return "Süresi doldu";
    if (saat < 24) return `Son ${Math.max(1, Math.floor(saat))} saat`;
    const g = Math.floor(saat / 24);
    return g <= 7 ? `Son ${g} gün` : gun(iso) + " gününe kadar";
  }
  /** k: { theme, name, headline, message, amountKurus, minSpendKurus, sure, code, durum, alt:[düğmeler], baslik:"h3" } */
  function kupon(k) {
    const el = window.BV.el;
    return el("article", { class: `kpn kpn--${SAHNE[k.theme] ? k.theme : "sade"}${k.pasif ? " kpn--pasif" : ""}` },
      el("div", { class: "kpn__ana" },
        gorsel(k.theme),
        k.name ? el("p", { class: "kpn__ad" }, k.name) : null,
        el(k.baslik || "h3", { class: "kpn__baslik" }, k.headline || "Kısa başlık"),
        k.message ? el("p", { class: "kpn__metin" }, k.message) : null),
      el("div", { class: "kpn__kocan" },
        el("p", { class: "kpn__tutar" }, para(k.amountKurus)),
        el("p", { class: "kpn__kosul" }, `${para(k.minSpendKurus)} ve üzeri kiralamada`),
        k.sure ? el("p", { class: "kpn__sure" }, k.sure) : null,
        k.code ? el("p", { class: "kpn__kod" }, "Kupon no: ", el("b", null, k.code)) : null,
        k.eylem || null));
  }
  window.BVKampanya = { gorsel, kupon, kalan, gun };
})();
