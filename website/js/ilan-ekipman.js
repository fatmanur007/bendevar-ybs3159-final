/* =====================================================================
   İlan verme › parça ve fotoğraf eşleştirme (js/ilan-ekipman.js) · 2026-12-25
   Durumlar sunucudan gelir; burada hiçbir parça "doğrulandı" sayılmaz.
   ===================================================================== */
(function () {
  "use strict";
  const el = window.BV.el;

  /** o: { icerigeEkle(ad), kaydet(govde) → Promise } */
  function kur(kap, o) {
    const duyuru = el("p", { class: "v2-gizli", role: "status" });
    const govde = el("div", { class: "v2-ekip" });
    kap.replaceChildren(govde, duyuru);

    async function yaz(kaynak, veri, mesaj) {
      const satirNo = kaynak.closest("li").dataset.satir;
      kaynak.disabled = true;
      try {
        await o.kaydet(veri);
        duyuru.textContent = mesaj;
        const li = govde.querySelector("[data-satir='" + satirNo + "']"); // liste yeniden çizildi: klavye odağı aynı satırda kalsın
        const h = li && (li.querySelector("select, button") || li);
        if (h) h.focus();
      }
      catch (h) { kaynak.disabled = false; duyuru.classList.remove("v2-gizli"); duyuru.textContent = h.message; }
    }

    function ciz(ilan) {
      const d = ilan && ilan.equipment;
      kap.closest("section").hidden = !d;
      if (!d) return;
      const odak = document.activeElement && govde.contains(document.activeElement) ? document.activeElement.id : null;
      const foto = ilan.images;
      const satir = function (x, i) {
        const kimlik = "ekip-" + i;
        const g = foto.find(function (f) { return f.id === x.imageId; });
        const sag = x.awaitsAnswer
          ? el("div", { class: "v2-ekip__sor" },
            el("button", { class: "v2-mini", type: "button", id: kimlik, "aria-label": x.label + " var, listeye ekle", onclick: function () { o.icerigeEkle(x.label); } }, "Listeye ekle"),
            el("button", { class: "v2-mini", type: "button", "aria-label": x.label + " pakette yok", onclick: function (e) { yaz(e.currentTarget, { key: x.key, included: false }, x.label + " pakette yok olarak işaretlendi."); } }, "Pakette yok"))
          : x.status === "not_included" ? null
          : (function () {
            const s = el("select", { id: kimlik, disabled: !foto.length }, el("option", { value: "" }, foto.length ? "Fotoğraf seç" : "Önce fotoğraf ekle"));
            foto.forEach(function (f, n) { s.append(el("option", { value: f.id }, (n + 1) + ". fotoğraf")); });
            s.value = x.imageId ? String(x.imageId) : "";
            s.addEventListener("change", function () { yaz(s, { key: x.key, imageId: Number(s.value) || null }, x.label + " için fotoğraf kaydedildi."); });
            return el("div", { class: "v2-ekip__sec" }, g ? el("img", { src: g.thumb, alt: "", width: 48, height: 48 }) : null, el("label", { class: "v2-gizli", for: kimlik }, x.label + " hangi fotoğrafta görünüyor?"), s);
          })();
        return el("li", { class: "v2-ekip__satir", "data-satir": x.key, tabindex: x.status === "not_included" ? "-1" : null },
          el("div", null, el("strong", null, x.label), el("span", { class: "v2-ekip__durum", "data-durum": x.awaitsAnswer ? "soru" : x.status }, x.awaitsAnswer ? "Bu tür eşyada gerekir, listende yok" : x.statusLabel),
            x.note ? el("p", { class: "v2-ekip__not" }, "Ekibin notu: " + x.note) : null), sag);
      };
      govde.replaceChildren(el("ul", { class: "v2-ekip__liste" }, ...d.items.map(satir)),
        ilan.photoWarnings.length ? el("div", { class: "v2-ekip__uyari" }, el("h4", null, "Fotoğraflarda gözden geçir"),
          el("ul", null, ...ilan.photoWarnings.map(function (u) { return el("li", null, u.text); })), el("p", null, "Bunlar yalnız öneri, yayınlamana engel değil.")) : "");
      const geri = odak && document.getElementById(odak);
      if (geri) geri.focus();
    }
    return { ciz: ciz };
  }
  window.BVEkipman = { kur: kur };
})();
