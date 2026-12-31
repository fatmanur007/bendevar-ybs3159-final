/* =====================================================================
   CRM panel değiştirici (crm-alan-sec.js) — sağ üstte: Yönetici, Operasyon, Pazarlama
   Listeyi ve açık/kapalı bilgisini sunucu verir (/api/crm/session › panels). Kapalı panel kilitli görünür; adres elle
   yazılsa da sayfayı ve veriyi sunucu vermez. Geçişte yeniden giriş gerekmez, oturum aynıdır.
   ===================================================================== */
(function () {
  "use strict";
  const e = (ad, oz, ...c) => { const x = document.createElement(ad); for (const [k, v] of Object.entries(oz || {})) if (v !== null && v !== undefined) x.setAttribute(k, v); x.append(...c); return x; };
  /** paneller: [{ role, path, label, open }], simdiki: bu sayfanın rolü */
  function kur(paneller, simdiki) {
    const su = paneller.find((p) => p.role === simdiki) || paneller[0];
    const kok = e("details", { class: "alan-sec" });
    const ozet = e("summary", { class: "alan-sec__ac", "aria-label": `Açık panel: ${su.label}. Panel değiştir` }, e("i", { "aria-hidden": "true" }), e("span", null, su.label));
    const liste = e("ul", { class: "alan-sec__liste", "aria-label": "CRM panelleri" }, ...paneller.map((p) => e("li", null,
      p === su ? e("a", { href: p.path, "aria-current": "true" }, e("strong", null, p.label), e("small", null, "Açık panel"))
        : p.open ? e("a", { href: p.path }, e("strong", null, p.label), e("small", null, "Bu panele geç"))
        : e("span", { class: "alan-sec__kapali", "aria-disabled": "true" }, e("strong", null, p.label), e("small", null, "Yetkin yok")))));
    kok.append(ozet, liste);
    document.addEventListener("click", (o) => { if (kok.open && !kok.contains(o.target)) kok.open = false; });
    kok.addEventListener("keydown", (o) => { if (o.key === "Escape" && kok.open) { kok.open = false; ozet.focus(); } });
    kok.addEventListener("focusout", (o) => { if (o.relatedTarget && !kok.contains(o.relatedTarget)) kok.open = false; });
    return kok;
  }
  window.BVAlanSec = { kur };
})();
