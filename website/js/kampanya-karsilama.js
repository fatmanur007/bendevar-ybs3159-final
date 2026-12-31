/* Girişte kişiye özel kupon karşılaması (kampanya-karsilama.js)
   oturum.js yalnız sunucu "gösterilecek kupon var" derse yükler. Her kupon bir kez karşılar; pencere sayfayı kilitlemez. */
(function () {
  "use strict";
  const k = window.BVKuponKarsila;
  if (!k || !window.BV || !window.BVKampanya) return;
  const el = BV.el;
  const son = document.activeElement;
  const kapat = el("button", { class: "kpn-karsila__kapat", type: "button", "aria-label": "Kupon bildirimini kapat" }, "×");
  const kart = el("aside", { class: "kpn-karsila", "aria-label": "Sana özel kupon", role: "status" },
    el("div", { class: "kpn-kap" }, BVKampanya.kupon({ theme: k.theme, name: k.name, headline: k.headline, message: k.message, amountKurus: k.amountKurus, minSpendKurus: k.minSpendKurus,
      sure: BVKampanya.kalan(k.expiresAt), baslik: "h2", eylem: el("a", { href: "hesap.html#kampanyalar" }, "Kuponumu gör") })), kapat);
  function bitir() {
    kart.dataset.gidiyor = "";
    setTimeout(function () { kart.remove(); if (kart.contains(document.activeElement) && son) son.focus(); }, 200);
  }
  kapat.addEventListener("click", bitir);
  kart.addEventListener("keydown", function (e) { if (e.key === "Escape") bitir(); });
  document.body.append(kart);
  BV.post("/api/me/coupons/" + k.id + "/greeted").catch(function () { /* yazılamazsa bir sonraki girişte yeniden görünür */ });
})();
