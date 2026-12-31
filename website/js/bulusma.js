/* =====================================================================
   BendeVar 2.0 — Buluşma: teslim ve iade kodu, kontrol listesi, çift onay (bulusma.js)
   ---------------------------------------------------------------------
   kiralama.html içinde "Sıradaki adım" kutusunda çalışır; js/kiralama.js kurar.
   1) Kod: teslimde eşya sahibi gösterir, kiracı yazar; iadede tersi. Sunucu eşleştirir.
   2) Kontrol: iki taraf aynı sabit listeye kendi ekranında bakar.
   3) Onay: her taraf ayrı onaylar. Kod tek başına hiçbir şeyi tamamlamaz.
   Durum birkaç saniyede bir sorulur; karşı tarafın adımı sayfa yenilenmeden görünür.
   Sunucudan gelen metin DOM'a yalnız textContent ile yazılır (BV.el).
   ===================================================================== */
window.BVBulusma = (function () {
  "use strict";
  const BV = window.BV, el = BV.el;
  const anBicim = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });
  const an = function (iso) { return anBicim.format(new Date(iso)); };
  const p = function (m, s, no) { return el("p", s ? { class: s, id: no || null } : null, m); };
  const AD = { teslim: "Teslim", iade: "İade" };

  /** İki onaydan sonra kalan tarihli özet. Kiralama kaydından çizilir, kod ve eşleşme burada durmaz. */
  function ozet(k, asama) {
    const o = asama === "teslim" ? k.handover : k.return;
    if (!o || !o.actualAt) return null;
    const sahip = k.role === "owner" ? "Sen" : k.counterpart.name, kiraci = k.role === "owner" ? k.counterpart.name : "Sen";
    const sorun = k.damageReports.filter(function (d) { return d.status !== "withdrawn" && (asama === "teslim" ? d.stage === "handover" : d.stage !== "handover"); });
    const satir = function (a, b) { return el("div", null, el("dt", null, a), el("dd", null, b)); };
    const sira = asama === "teslim" ? [["Teslim eden", sahip, o.ownerConfirmedAt], ["Teslim alan", kiraci, o.renterConfirmedAt]] : [["Geri veren", kiraci, o.renterConfirmedAt], ["Geri alan", sahip, o.ownerConfirmedAt]];
    return el("section", { class: "bls-ozet", "aria-label": AD[asama] + " özeti" },
      el("h3", null, AD[asama] + " tamamlandı"),
      p(an(o.actualAt), "bls-ozet__an"),
      el("dl", null,
        satir("Eşya", k.listing ? k.listing.title : "Eşya"),
        ...sira.map(function (x) { return satir(x[0], x[1] + ", " + an(x[2])); }),
        k.listing && k.listing.contents.length ? satir("Birlikte gelenler", k.listing.contents.join(", ")) : null,
        satir("Sorun bildirimi", sorun.length ? el("div", null, ...sorun.map(function (d) { return BVSorun.parcalar(d.description); })) : "Yok")));
  }

  /**
   * o: { kok, id, yenile(), diyalogAc(ayar), baslik(metin), sorunaGit(), etkin(bool) }
   * kiralama(k) her yeni kiralama verisinde çağrılır.
   */
  function kur(o) {
    const kok = o.kok;
    const govde = el("div", { class: "bls__govde" });
    const ag = el("p", { class: "bls__ag", hidden: true });
    ag.setAttribute("role", "status");
    const uyari = el("p", { class: "v2-durum v2-durum--hata bls__uyari", role: "alert" });
    const canli = el("p", { class: "v2-gizli", role: "status", "aria-live": "polite" });
    kok.classList.add("bls");
    kok.replaceChildren(ag, govde, uyari, canli);

    let k = null, d = null, gorunum = "", surum = null, saat = 0, zaman = 0, bitis = 0, mesgul = false, sira = 0, bitti = false, acilis = null, yenidenBasladi = false;
    let secim = {};

    const yol = function (y) { return "/api/rentals/" + o.id + "/bulusma" + (y ? "/" + y : ""); };
    const karsi = function () { return k.counterpart.name; };
    const benSahip = function () { return k.role === "owner"; };
    /** Kişinin kendi ağzından fiil: teslim ettim / aldım, iade ettim / geri aldım */
    const fiil = function () { return d.stage === "teslim" ? (benSahip() ? "Teslim ettim" : "Teslim aldım") : (benSahip() ? "Geri aldım" : "İade ettim"); };

    /* ---------- Sunucu ---------- */
    function isle(m) {
      if (acilis && m.boot !== acilis && d && (d.matched || d.codeActive) && !m.matched && !m.codeActive) yenidenBasladi = true;
      if (m.matched || m.codeActive) yenidenBasladi = false;
      acilis = m.boot;
      const once = d;
      d = m;
      if (once && once.stage !== m.stage) secim = {};
      if (once && !once.matched && m.matched) canli.textContent = karsi() + " ile eşleştiniz. Şimdi listeyi kontrol et.";
      if (once && once.stage === m.stage && !once.theirApprovalAt && m.theirApprovalAt) canli.textContent = karsi() + " onayladı.";
      if (m.code) bitis = performance.now() + m.code.secondsLeft * 1000;
      const degisti = surum !== null && surum !== m.version;
      surum = m.version;
      if (degisti) { o.yenile(); }
      ciz();
    }
    async function sorgula() {
      clearTimeout(zaman);
      if (bitti || !k) return;
      const benim = ++sira;
      try {
        const m = (await BV.get(yol())).meeting;
        if (benim !== sira || mesgul) return;
        ag.hidden = true;
        isle(m);
      } catch (h) {
        if (benim !== sira) return;
        if ([401, 403, 404].includes(h.status)) { bitti = true; o.yenile(); return; }
        ag.hidden = false;
        ag.textContent = "Bağlantı koptu, yeniden bağlanıyoruz. Seçimlerin bu ekranda duruyor.";
      } finally { planla(); }
    }
    function planla() {
      clearTimeout(zaman);
      if (bitti || document.hidden || (d && !d.stage)) return;
      zaman = setTimeout(sorgula, !d || d.codeActive || d.matched || d.myApprovalAt || !ag.hidden ? 2000 : 4000);
    }
    document.addEventListener("visibilitychange", function () { if (!document.hidden) sorgula(); });
    window.addEventListener("online", sorgula);

    /** Tek istek: sürerken ikinci tıklama yok sayılır. */
    async function gonder(y, ek, dugme) {
      if (mesgul) return false;
      mesgul = true;
      sira += 1; // yoldaki eski sorgu yanıtı bunun üstüne yazmasın
      uyari.textContent = "";
      if (dugme) { dugme.setAttribute("aria-disabled", "true"); dugme.classList.add("bls--bekler"); }
      try {
        const m = (await BV.post(yol(y), Object.assign({ stage: d.stage }, ek))).meeting;
        ag.hidden = true;
        isle(m);
        return true;
      } catch (h) {
        if (h.code === "STAGE_CHANGED") o.yenile();
        throw h;
      } finally {
        mesgul = false;
        if (dugme) { dugme.removeAttribute("aria-disabled"); dugme.classList.remove("bls--bekler"); }
        planla();
      }
    }
    const dene = function (y, ek, dugme, sonra) {
      return gonder(y, ek, dugme).then(function (t) { if (t && sonra) sonra(); return t; }, function (h) { uyari.textContent = h.message; return h; });
    };
    const dugme = function (ad, tik, ikincil) {
      const b = el("button", { class: "v2-dugme" + (ikincil ? " v2-dugme--ikincil" : ""), type: "button" }, ad);
      b.addEventListener("click", function () { tik(b); });
      return b;
    };
    const eylemler = function () { return el("div", { class: "v2-kira__eylemler" }, ...arguments); };

    /* ---------- Vazgeçme ---------- */
    function vazgec() {
      o.diyalogAc({
        baslik: "Bu buluşmayı kapat", tamam: "Buluşmayı kapat",
        govde: [p("Yanlış kiralamadaysan ya da buluşma ertelendiyse kapat. Kod geçersiz olur; yeniden başlamak için yeni kod gerekir."),
          d.myApprovalAt || d.theirApprovalAt ? p("Daha önce kaydedilen onay silinmez.") : p("Henüz hiçbir onay kaydedilmedi.")],
        gonder: function () { secim = {}; return gonder("vazgec", {}); },
      });
    }
    const vazgecDugmesi = function (ad) { const b = el("button", { class: "bls__vazgec", type: "button" }, ad || "Yanlış kiralama, vazgeç"); b.addEventListener("click", vazgec); return b; };

    /* ---------- Görünümler ---------- */
    function adimlar(n) {
      return el("ol", { class: "bls__adimlar", "aria-label": AD[d.stage] + " adımları" }, ...["Kod", "Kontrol", "Onay"].map(function (a, i) {
        return el("li", { "data-durum": i < n ? "tamam" : i === n ? "simdi" : "sonra", "aria-current": i === n ? "step" : null }, a, i < n ? el("span", { class: "v2-gizli" }, " tamam") : null);
      }));
    }
    function kapanisNotu() {
      if (yenidenBasladi) return "Bağlantı yenilendi. Güvenli eşleşme için yeni kod gerekiyor.";
      const n = { sure: "Kodun süresi doldu.", kilit: "Kod çok kez yanlış girildi ve kapatıldı.", "eslesme-sure": "Eşleşmenin üzerinden bir saat geçti." }[d.closed];
      return n ? n + (d.shows ? " Yeni kod oluştur." : " " + karsi() + " yeni kod oluştursun.") : null;
    }
    const onayNotu = function () { return d.myApprovalAt ? p("Senin onayın kayıtlı (" + an(d.myApprovalAt) + "). " + karsi() + " onaylayabilsin diye yeniden eşleşmeniz gerekiyor.") : d.theirApprovalAt ? p(karsi() + " onayladı. Sıra sende.") : null; };

    function kodGoster() {
      const teslim = d.stage === "teslim";
      const not = kapanisNotu();
      const ust = [adimlar(0)];
      if (!d.code) {
        return ust.concat([
          not ? el("p", { class: "v2-not v2-not--uyari" }, not) : null, onayNotu(),
          p(karsi() + " ile yan yana gelince kodu oluştur. Ekranındaki altı rakamı " + (teslim ? "kiracı" : "eşya sahibi") + " kendi telefonuna yazar."),
          p("Kod yalnız doğru kişiyle, doğru kiralamada olduğunuzu gösterir. " + (teslim ? "Teslim" : "İade") + ", listeyi kontrol edip ikiniz de onaylayınca tamamlanır.", "v2-alan__ipucu"),
          eylemler(dugme(not || onayNotu() ? "Yeni kod oluştur" : teslim ? "Teslim kodunu göster" : "İade kodunu göster", function (b) { dene("kod", {}, b, function () { const x = govde.querySelector(".bls-kod"); if (x) x.focus(); }); })),
        ]);
      }
      const r = d.code.value;
      return ust.concat([
        p(teslim ? "Bu kodu " + karsi() + " kendi ekranına yazsın." : "Yeni iade kodun bu. " + karsi() + " kendi ekranına yazsın."),
        el("div", { class: "bls-kod", tabindex: "-1", role: "group", "aria-label": AD[d.stage] + " kodu: " + r.split("").join(" ") },
          el("span", { "aria-hidden": "true" }, r.slice(0, 3)), el("span", { "aria-hidden": "true" }, r.slice(3))),
        el("div", { class: "bls-sayac", "data-sayac": "" }, el("span", { class: "bls-sayac__yol", "aria-hidden": "true" }, el("i")), el("span", { "data-sayac-yazi": "" })),
        d.code.wrongAttempts ? p("Kod " + d.code.wrongAttempts + " kez yanlış yazıldı. Rakamları birlikte okuyun.", "v2-alan__ipucu") : null,
        eylemler(dugme("Kodu yenile", function (b) { dene("kod", { renew: true }, b, function () { canli.textContent = "Yeni kod hazır. Eski kod artık geçmez."; }); }, true), vazgecDugmesi()),
      ]);
    }

    function kodGir() {
      const teslim = d.stage === "teslim";
      const kimlik = "bls-girdi";
      const girdi = el("input", { id: kimlik, name: "code", type: "text", inputmode: "numeric", autocomplete: "off", maxlength: "7", enterkeyhint: "done", "aria-describedby": "bls-girdi-ipucu", placeholder: "000 000" });
      const form = el("form", { class: "bls-gir", novalidate: true },
        el("label", { for: kimlik }, (teslim ? "Teslim" : "İade") + " kodu"), girdi,
        p(d.codeActive ? karsi() + " kodu gösteriyor. Altı rakamı yaz." : karsi() + " kendi ekranında kodu oluşturunca burada haber veririz.", "v2-alan__ipucu"),
        el("button", { class: "v2-dugme", type: "submit" }, "Kodu doğrula"));
      form.querySelector(".v2-alan__ipucu").id = "bls-girdi-ipucu";
      girdi.addEventListener("input", function () {
        const s = girdi.value.replace(/\D/g, "").slice(0, 6), sonda = girdi.selectionStart === girdi.value.length;
        const yeni = s.length > 3 ? s.slice(0, 3) + " " + s.slice(3) : s;
        if (yeni !== girdi.value && (sonda || s.length === 6)) girdi.value = yeni;
        girdi.removeAttribute("aria-invalid");
        uyari.textContent = "";
      });
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        const s = girdi.value.replace(/\D/g, "");
        if (s.length !== 6) { uyari.textContent = "Kod altı rakamdan oluşur."; girdi.setAttribute("aria-invalid", "true"); girdi.focus(); return; }
        dene("esles", { code: s }, form.querySelector("button")).then(function (h) {
          if (h === true) { o.odakla(); return; }
          const g = govde.querySelector("#" + kimlik); // hata sonrası ekran yenilenmiş olabilir
          if (g) { g.setAttribute("aria-invalid", "true"); g.focus(); g.select(); }
        });
      });
      const not = kapanisNotu();
      return [adimlar(0), not ? el("p", { class: "v2-not v2-not--uyari" }, not) : null, onayNotu(),
        p(karsi() + " ile yan yanayken ekranındaki " + (teslim ? "teslim" : "yeni iade") + " kodunu yaz."), form];
    }

    function satir(m) {
      const grup = "bls-" + m.id;
      const sec = function (deger, ad) {
        const i = el("input", { type: "radio", id: grup + "-" + deger, name: grup, value: deger });
        i.checked = secim[m.id] === deger;
        i.addEventListener("change", function () { secim[m.id] = deger; uyari.textContent = ""; altCiz(); });
        return [i, el("label", { for: grup + "-" + deger }, ad)];
      };
      return el("fieldset", { class: "bls-madde", "data-madde": m.id }, el("legend", null, m.label), el("div", { class: "bls-madde__sec" }, ...sec("tamam", "Tamam"), ...sec("sorun", "Sorun var")));
    }
    let alt = null;
    function kontrol() {
      const grup = function (ad, g) {
        const ic = d.checklist.filter(function (m) { return m.group === g; });
        return ic.length ? el("div", { class: "bls-liste" }, el("h3", null, ad), ...ic.map(satir)) : null;
      };
      alt = el("div", { class: "bls__alt" });
      const s = [adimlar(1), p("Eşyaya birlikte bakın. Bu liste ikinizde de aynı; herkes kendi ekranında işaretler."),
        d.theirApprovalAt ? p(karsi() + " kendi onayını verdi (" + an(d.theirApprovalAt) + ").") : null,
        grup("Parçalar", "parca"), grup("Durum", "durum"), alt];
      altCiz();
      return s;
    }
    function altCiz() {
      if (!alt) return;
      const sorunlu = d.checklist.filter(function (m) { return secim[m.id] === "sorun"; });
      const sahipIade = d.stage === "iade" && benSahip();
      if (sorunlu.length) {
        const adlar = function () { return d.checklist.filter(function (m) { return secim[m.id] === "sorun"; }).map(function (m) { return m.label; }); };
        const liste = function () { return adlar().map(function (a) { return el("li", null, a); }); };
        if (alt.querySelector("textarea")) { alt.querySelector(".v2-sorun__parcalar").replaceChildren(...liste()); return; } // yazılan açıklama durur
        const t = el("textarea", { id: "bls-sorun", rows: 3, maxlength: 500, "aria-describedby": "bls-sorun-ipucu" });
        t.addEventListener("input", function () { t.removeAttribute("aria-invalid"); uyari.textContent = ""; });
        alt.replaceChildren(el("div", { class: "bls-sorun" },
          el("h3", null, "Sorunlu parçalar"), el("ul", { class: "v2-sorun__parcalar", "aria-live": "polite" }, ...liste()),
          el("label", { for: "bls-sorun" }, "Eksik mi, hasarlı mı? Kısaca yaz."), t,
          p(sahipIade ? "Eşyayı geri aldığın kaydedilir, sorun açık kalır ve " + karsi() + " bunu görür. Fotoğrafı aşağıdaki bölümden ekle."
            : d.stage === "teslim" ? "Bildirim açıkken teslim onaylanamaz. Sorun yerinde çözülürse bildirimi geri çekip devam edersiniz." : "Bildirim açık kalır ve " + karsi() + " bunu görür. Sonra iadeyi ayrıca onaylarsın.", "v2-alan__ipucu", "bls-sorun-ipucu"),
          eylemler(dugme(sahipIade ? "Sorunla geri aldım" : "Sorunu bildir", function (b) {
            if (t.value.trim().length < 5) { uyari.textContent = "Neyin eksik ya da hasarlı olduğunu birkaç kelimeyle yaz."; t.setAttribute("aria-invalid", "true"); t.focus(); return; }
            const m = BVSorun.yaz(adlar(), t.value);
            if (!sahipIade) { dene("sorun", { description: m }, b, function () { secim = {}; o.odakla(); }); return; }
            o.diyalogAc({ baslik: "Sorunla geri aldığını onayla", tamam: "Onayla ve bildir", govde: [BVSorun.parcalar(m), p("Eşyayı geri aldığın ve bu sorun kayda geçer. Bu onay geri alınamaz.")], gonder: function () { return gonder("sorun", { description: m }); } });
          }), vazgecDugmesi())));
        return;
      }
      const kalan = d.checklist.filter(function (m) { return !secim[m.id]; });
      alt.replaceChildren(
        kalan.length ? p(kalan.length + " madde kaldı.", "v2-alan__ipucu") : p("Hepsi tamam. Son adım senin onayın.", "v2-alan__ipucu"),
        eylemler(dugme(fiil() + ", onaylıyorum", function (b) {
          if (kalan.length) {
            uyari.textContent = "Önce kalan " + kalan.length + " maddeyi işaretle.";
            const f = Array.from(govde.querySelectorAll("[data-madde]")).find(function (x) { return x.dataset.madde === kalan[0].id; });
            if (f) f.querySelector("input").focus();
            return;
          }
          onayla(b, false);
        }), vazgecDugmesi()));
    }
    function onayla(b, sorunla) {
      const l = d.checklist.map(function (m) { return m.id; });
      o.diyalogAc({
        baslik: d.stage === "teslim" ? "Teslimi onayla" : "İadeyi onayla", tamam: fiil(),
        govde: [p((k.listing ? "“" + k.listing.title + "”" : "Eşya") + " için " + karsi() + " ile yaptığın " + (d.stage === "teslim" ? "teslimi" : "iadeyi") + " onaylıyorsun."),
          p(sorunla ? "Sorun bildirimi açık kalır." : "Listedeki her şeyi kontrol ettin ve sorun görmedin."), p("Bu onay geri alınamaz.")],
        gonder: function () { return gonder("onay", sorunla ? { checked: [], withIssue: true } : { checked: l }); },
      });
    }

    /** Kimden ne bekleniyor, sonra ne olacak: iki ekranda aynı bilgi, herkesin kendi ağzından */
    function sirasi() {
      const ben = k.role, diger = benSahip() ? "renter" : "owner", onay = {};
      onay[ben] = d.myApprovalAt; onay[diger] = d.theirApprovalAt;
      const b = BVSorun.beklenen({ asama: d.stage, rol: ben, bildiren: d.openReports.map(function (x) { return x.mine ? ben : diger; }), onay: onay, bitti: false });
      return BVSorun.kutu([["Senden beklenen", b.ben], [karsi(), b.o], ["Sonraki adım", b.sonra]]);
    }
    async function geriCek(b) {
      if (mesgul) return;
      b.disabled = true;
      try {
        for (const x of d.openReports.filter(function (r) { return r.mine; })) await BV.post("/api/rentals/" + o.id + "/damage/" + x.id + "/withdraw", {});
        canli.textContent = "Bildirimin geri çekildi. Kontrol listesi yeniden açıldı.";
        o.yenile();
        await sorgula();
        o.odakla();
      } catch (h) { uyari.textContent = h.message; b.disabled = false; }
    }
    function sorunVar() {
      const teslim = d.stage === "teslim", benim = d.openReports.some(function (x) { return x.mine; });
      const s = [adimlar(teslim ? 1 : 2),
        ...d.openReports.map(function (x) { return el("div", { class: "v2-not v2-not--uyari" }, el("p", null, el("strong", null, x.mine ? "Sorun bildirdin" : karsi() + " sorun bildirdi")), BVSorun.parcalar(x.description)); }), sirasi()];
      const destek = el("a", { class: "bls__vazgec", href: "destek.html?kiralama=" + o.id }, "Destek talebi aç");
      if (teslim) s.push(eylemler(benim ? dugme("Sorun çözüldü, bildirimi geri çek", geriCek) : dugme("Bildirimin ayrıntısı", o.sorunaGit, true), destek, vazgecDugmesi("Buluşmayı kapat")));
      else s.push(
        eylemler(dugme(fiil() + ", sorun kaydı açık", function (b) { onayla(b, true); }), dugme("Bildirimin ayrıntısı", o.sorunaGit, true)));
      return s;
    }
    function bekle() {
      return [adimlar(2), el("div", { class: "bls-bekle" }, el("span", { class: "bls-bekle__nokta", "aria-hidden": "true" }),
        el("div", null, p("Onayın kaydedildi: " + an(d.myApprovalAt) + "."), p(karsi() + " kendi ekranından onaylayınca bu sayfa kendiliğinden güncellenir."))),
        d.openReports.length ? sirasi() : null];
    }

    function ciz() {
      if (!d || !k) return;
      o.etkin(Boolean(d.stage) && (d.codeActive || d.matched || Boolean(d.theirApprovalAt || d.myApprovalAt)));
      if (!d.stage) { bitti = true; govde.replaceChildren(); return; }
      let ad, yap, bas;
      if (d.openReports.length && (d.stage === "teslim" || (d.matched && !d.myApprovalAt))) { ad = "sorun"; yap = sorunVar; bas = d.stage === "teslim" ? "Teslim beklemede" : "İadeyi sorun kaydıyla onayla"; }
      else if (d.matched && d.myApprovalAt) { ad = "bekle"; yap = bekle; bas = karsi() + " bekleniyor"; }
      else if (d.matched) { ad = "kontrol"; yap = kontrol; bas = d.stage === "teslim" ? "Teslimi birlikte kontrol edin" : "İadeyi birlikte kontrol edin"; }
      else if (d.shows) { ad = "goster"; yap = kodGoster; bas = d.stage === "teslim" ? "Teslim kodu" : "İade kodu"; }
      else { ad = "gir"; yap = kodGir; bas = d.stage === "teslim" ? "Teslim kodunu yaz" : "İade kodunu yaz"; }
      // Yalnız görünen bir şey değişince yeniden çizilir; yazılan kod, seçimler ve odak kaybolmaz
      const yeni = [ad, d.stage, d.code && d.code.value, d.code && d.code.wrongAttempts, d.closed, yenidenBasladi, d.myApprovalAt, d.theirApprovalAt, d.openReports.length, ad === "gir" && d.codeActive, k.counterpart.name].join("|");
      if (yeni !== gorunum) {
        const yazili = govde.querySelector("#bls-girdi"), deger = yazili && yazili.value, odakta = govde.contains(document.activeElement), kimlik = document.activeElement && document.activeElement.id;
        gorunum = yeni;
        alt = null;
        o.baslik(bas);
        govde.dataset.gorunum = ad;
        govde.replaceChildren(...yap().filter(Boolean));
        const g = govde.querySelector("#bls-girdi");
        if (g && deger) g.value = deger;
        if (odakta) { const ayni = kimlik && document.getElementById(kimlik); if (ayni) ayni.focus(); else o.odakla(); }
      }
      sayacCiz();
    }
    function sayacCiz() {
      clearTimeout(saat);
      const s = govde.querySelector("[data-sayac]");
      if (!s || !d.code) return;
      const kalan = Math.max(0, Math.ceil((bitis - performance.now()) / 1000));
      s.querySelector("[data-sayac-yazi]").textContent = kalan ? Math.floor(kalan / 60) + ":" + String(kalan % 60).padStart(2, "0") + " kaldı" : "Süre doldu";
      s.style.setProperty("--kalan", kalan / d.code.secondsTotal);
      s.toggleAttribute("data-az", kalan <= 60);
      if (kalan === 60) canli.textContent = "Kodun bitmesine bir dakika kaldı.";
      if (kalan) saat = setTimeout(sayacCiz, 500); else sorgula();
    }

    return {
      kok: kok,
      kiralama: function (yeni) { const ilk = !k; k = yeni; if (ilk) sorgula(); else { gorunum = ""; bitti = false; ciz(); planla(); } },
    };
  }
  return { kur: kur, ozet: ozet };
})();
