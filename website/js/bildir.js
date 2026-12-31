/* =====================================================================
   BendeVar 2.0 — Bildir penceresi (bildir.js) · P10
   ---------------------------------------------------------------------
   Kullanıcı, mesaj ya da değerlendirme bildirimi: POST /api/reports.
   Mesajlar, kiralama ve ilan sayfaları kullanır. Pencere kendi <dialog>'unu
   kurar; odak açılışta ilk seçeneğe, kapanınca açan düğmeye döner.
   window.BVBildir.ac({ baslik, hedef, nedenler, acan, sonra }) adıyla açılır.
   ===================================================================== */
(function () {
  "use strict";

  const BV = window.BV;
  if (!BV) return;
  const el = BV.el;

  const NEDEN = {
    spam: "İstenmeyen ya da tekrar eden mesaj",
    harassment: "Taciz, hakaret ya da tehdit",
    scam: "Dolandırıcılık şüphesi",
    off_platform_payment: "Platform dışında ödeme istedi",
    unsafe: "Güvensiz davranış ya da teslim",
    fake_review: "Gerçek olmayan değerlendirme",
    other: "Başka bir şey",
  };

  let d = null;
  function kur(yer) {
    if (d) { if (d.parentNode !== yer) yer.append(d); return d; }
    d = el("dialog", { class: "v2-onay-pencere", "aria-labelledby": "bvb-baslik" });
    const form = el("form", { method: "dialog", class: "v2-onay-pencere__ic", novalidate: true },
      el("h2", { id: "bvb-baslik", "data-b-baslik": true }),
      el("fieldset", { class: "v2-grup" }, el("legend", null, "Neden bildiriyorsun?"), el("div", { "data-b-nedenler": true })),
      el("div", { class: "v2-alan" },
        el("label", { for: "bvb-ayrinti" }, "Açıklama (isteğe bağlı)"),
        el("textarea", { id: "bvb-ayrinti", name: "details", rows: 3, maxlength: 1000, "aria-describedby": "bvb-ipucu" }),
        el("p", { class: "v2-alan__ipucu", id: "bvb-ipucu" }, "En çok 1000 karakter. “Başka bir şey” seçtiysen en az 10 karakterle anlat. Bildirdiğin kişi adını görmez.")),
      el("p", { class: "v2-durum v2-durum--hata", role: "alert", "data-b-hata": true }),
      el("div", { class: "v2-form__gonder" },
        el("button", { class: "v2-dugme", type: "submit", "data-b-tamam": true }, "Bildir"),
        el("button", { class: "v2-dugme v2-dugme--ikincil", type: "button", "data-b-vazgec": true }, "Vazgeç")));
    d.append(form);
    yer.append(d);
    form.querySelector("[data-b-vazgec]").addEventListener("click", function () { d.close(); });
    return d;
  }

  /**
   * o.baslik: pencere başlığı; o.hedef: { targetType, messageId | rentalId | reviewId }
   * o.nedenler: gösterilecek neden anahtarları; o.acan: odağın döneceği öğe; o.sonra(mesaj): başarıda; o.kap: pencerenin ekleneceği yer (sohbet penceresi)
   */
  function ac(o) {
    const p = kur(o.kap || document.body);
    const form = p.querySelector("form");
    form.reset();
    p.querySelector("[data-b-baslik]").textContent = o.baslik;
    p.querySelector("[data-b-hata]").textContent = "";
    const kap = p.querySelector("[data-b-nedenler]");
    kap.replaceChildren.apply(kap, o.nedenler.map(function (n, i) {
      return el("div", { class: "v2-secim" },
        el("input", { id: "bvb-neden-" + n, type: "radio", name: "reason", value: n, required: true, checked: i === 0 }),
        el("label", { for: "bvb-neden-" + n }, NEDEN[n]));
    }));
    const tamam = p.querySelector("[data-b-tamam]");
    tamam.disabled = false;
    form.onsubmit = async function (olay) {
      olay.preventDefault();
      const neden = form.querySelector("[name=reason]:checked");
      const ayrinti = form.elements.details.value.trim();
      const hata = p.querySelector("[data-b-hata]");
      if (neden && neden.value === "other" && ayrinti.length < 10) {
        hata.textContent = "“Başka bir şey” seçtin: ne olduğunu en az 10 karakterle anlat.";
        form.elements.details.setAttribute("aria-invalid", "true");
        form.elements.details.focus();
        return;
      }
      form.elements.details.removeAttribute("aria-invalid");
      tamam.disabled = true;
      try {
        const govde = Object.assign({ reason: neden ? neden.value : o.nedenler[0] }, o.hedef);
        if (ayrinti) govde.details = ayrinti;
        const r = await BV.post("/api/reports", govde);
        p.close();
        if (o.sonra) o.sonra(r.replay ? "Bunu zaten bildirmiştin; ekip inceliyor." : "Bildirimin ekibe ulaştı. Sonuçlanınca sana haber veririz.");
      } catch (h) {
        hata.textContent = h.message;
        tamam.disabled = false;
      }
    };
    p.onclose = function () { if (o.acan && o.acan.isConnected) o.acan.focus(); };
    p.showModal();
    const ilk = form.querySelector("[name=reason]");
    if (ilk) ilk.focus();
  }

  window.BVBildir = { ac: ac, NEDEN: NEDEN };
})();
