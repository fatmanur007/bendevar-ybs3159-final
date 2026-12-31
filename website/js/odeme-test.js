/* =====================================================================
   TEST ödeme sağlayıcısı sayfası (odeme-test.js) · P09
   odeme-test.html?token=sim_tok_…  Oturum bilgisini sağlayıcı ucundan okur
   (GET /api/sandbox/checkout/:token), seçilen TEST sonucunu gönderir ve
   mağazanın dönüş adresine yönlendirir. Dönüş adresi tek başına "ödendi"
   anlamına gelmez: mağaza sonucu sunucudan sorgular.
   Kart alanı yoktur; sunucudan gelen metin yalnız textContent ile yazılır.
   ===================================================================== */
(function () {
  "use strict";

  const BV = window.BV;
  const kok = document.querySelector("[data-oturum]");
  if (!BV || !kok) return;
  const $ = function (s) { return document.querySelector(s); };
  const token = new URLSearchParams(location.search).get("token") || "";
  const an = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });

  function hata(metin) {
    $("[data-yukleniyor]").hidden = true;
    kok.hidden = true;
    $("[data-hata]").hidden = false;
    if (metin) $("[data-hata-metin]").textContent = metin;
  }

  async function yukle() {
    if (!/^sim_tok_[a-f0-9]{24}$/.test(token)) { hata(); return; }
    let c;
    try {
      c = (await BV.get("/api/sandbox/checkout/" + token)).checkout;
    } catch (h) {
      hata(h.status === 404 ? "Ödeme oturumu bulunamadı ya da TEST sağlayıcısı bu ortamda kapalı." : h.message);
      return;
    }
    $("[data-yukleniyor]").hidden = true;
    if (c.status !== "open") {
      hata("Bu ödeme oturumu kapandı (" + ({ succeeded: "tamamlandı", failed: "başarısız", processing: "işleniyor", expired: "süresi doldu" }[c.status] || c.status) + "). Mağazaya dönüp gerekirse yeniden başlat.");
      return;
    }
    $("[data-alan=merchant]").textContent = c.merchant;
    $("[data-alan=itemTitle]").textContent = c.itemTitle;
    $("[data-alan=charge]").textContent = BV.para(c.chargeKurus) + " (TEST)";
    $("[data-alan=preauth]").textContent = BV.para(c.preauthKurus) + " (TEST; çekilmez)";
    $("[data-alan=expiresAt]").textContent = an.format(new Date(c.expiresAt));
    $("[data-satir=charge]").hidden = !c.chargeKurus;
    $("[data-satir=preauth]").hidden = !c.preauthKurus;
    const kap = $("[data-senaryolar]");
    c.scenarios.forEach(function (s, i) {
      const g = BV.el("input", { type: "radio", name: "scenario", value: s.id, id: "senaryo-" + s.id, checked: i === 0 || null, "aria-describedby": i === 0 ? "sim-ipucu" : null });
      kap.append(BV.el("label", { for: g.id }, g, s.label));
    });
    kok.hidden = false;
  }

  $("[data-form]").addEventListener("submit", async function (olay) {
    olay.preventDefault();
    const dugme = $("[data-gonder]");
    const yazi = $("[data-form-hata]");
    const secim = olay.currentTarget.elements.scenario.value;
    dugme.disabled = true;
    yazi.textContent = "";
    try {
      const r = await BV.post("/api/sandbox/checkout/" + token + "/complete", { scenario: secim });
      const hedef = new URL(r.redirectUrl, location.href);
      if (hedef.origin !== location.origin) throw new Error("Beklenmeyen dönüş adresi.");
      location.assign(hedef.href);
    } catch (h) {
      yazi.textContent = h.message;
      dugme.disabled = false;
    }
  });

  yukle();
})();
