/* =====================================================================
   BendeVar 2.0 — Hesap açma ve parola sıfırlama (kayit.js) · P07
   ---------------------------------------------------------------------
   kayit.html: POST /api/auth/register → POST /api/auth/verify-email
   sifre.html: POST /api/auth/password-reset/request → /confirm
   - Sunucu yanıtı adresin kayıtlı olup olmadığını söylemez.
   - Kod adımına yalnız sunucu "gönderildi" derse geçilir; gönderim hatasında
     form açık kalır ve hata gösterilir.
   - Parola yalnız istek gövdesinde gider; hiçbir yere yazılmaz.
   - "Yerel posta kutusu" yalnız geliştirme sunucusunda vardır
     (/api/dev/mailbox, yalnız 127.0.0.1'den). Üretimde uç yoktur, bölüm gizli kalır.
   - Google ile gelen ve hesabı olmayan kişi (kayit.html?google=1): e-posta Google'dan gelir, parola
     istenmez; KVKK metni okunup onaylanınca hesap açılır (/api/auth/google/complete).
   Aynı kod giriş penceresinde de çalışır (js/oturum.js): window.BVKayit(kok, { donus, bitti, gec, pencere, ilk })
   ===================================================================== */
(function () {
  "use strict";

  const BV = window.BV;
  if (!BV) return;

  /* ---------- Ortak ---------- */
  function parolaGoster(kok) {
    kok.querySelectorAll("[data-parola-goster]").forEach(function (d) {
      const girdi = document.getElementById(d.getAttribute("aria-controls"));
      d.addEventListener("click", function () {
        const acik = girdi.type === "password";
        girdi.type = acik ? "text" : "password";
        d.setAttribute("aria-pressed", String(acik));
        d.textContent = acik ? "Gizle" : "Göster";
      });
    });
  }

  function hataGoster(form, hata) {
    const kutu = form.querySelector("[data-hata-kutu]");
    const ilk = BV.alanHatalari(form, hata.fields || {});
    if (hata.fields && ilk) {
      kutu.hidden = true;
      ilk.focus();
      return;
    }
    kutu.textContent = hata.message;
    kutu.hidden = false;
    kutu.focus();
  }
  function hataTemizle(form) {
    const kutu = form.querySelector("[data-hata-kutu]");
    kutu.hidden = true;
    BV.alanHatalari(form, {});
  }

  function mesgul(form, evet, metin) {
    const d = form.querySelector("[data-gonder]");
    const durum = form.querySelector("[data-durum]");
    d.disabled = evet;
    if (durum) durum.textContent = metin || "";
  }

  /** İstemci denetimi: boş ve biçim hataları sunucuya gitmeden yakalanır. */
  function bosAlanlar(form, kurallar) {
    const f = {};
    Object.keys(kurallar).forEach(function (ad) {
      const v = (form.elements[ad].value || "").trim();
      const m = kurallar[ad](v);
      if (m) f[ad] = m;
    });
    return f;
  }
  const epostaKurali = function (v) {
    if (!v) return "E-posta adresini yaz.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return "Geçerli bir e-posta adresi yaz (ör. ad@ornek.com).";
    return "";
  };
  const parolaKurali = BV.parolaKurali;
  const adKurali = function (v) { return v.length < 2 ? "Adını ve soyadını yaz." : ""; };

  /** Yerel geliştirme posta kutusu: varsa bölümü gösterir, son kodu alana yazar. */
  function gelistirmeKutusu(form, epostaFn, konuParcasi) {
    const kutu = form.querySelector("[data-gelistirme]");
    if (!kutu || !/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) return;
    kutu.hidden = false;
    const durum = form.querySelector("[data-durum]");
    kutu.querySelector("[data-kodu-getir]").addEventListener("click", async function () {
      const e = epostaFn();
      try {
        const r = await BV.get("/api/dev/mailbox?to=" + encodeURIComponent(e));
        const ileti = (r.messages || []).find(function (m) { return m.subject.indexOf(konuParcasi) !== -1; });
        const kod = ileti && (ileti.body.match(/\n\n(\d{6})\n\n/) || [])[1];
        if (!kod) { durum.textContent = "Yerel kutuda bu adres için kod yok."; return; }
        form.elements.code.value = kod;
        form.elements.code.focus();
        durum.textContent = "Kod yerel posta kutusundan alındı.";
      } catch (err) {
        durum.textContent = "Yerel posta kutusuna ulaşılamadı.";
      }
    });
  }

  /** "Tekrar kod gönder" düğmesini sunucunun bekleme süresi kadar kapatan işlevi döner. */
  function geriSayim(dugme) {
    const ad = dugme.textContent;
    let sayac = 0;
    return function (saniye) {
      clearInterval(sayac);
      const bitis = Date.now() + saniye * 1000;
      function yaz() {
        const k = Math.ceil((bitis - Date.now()) / 1000);
        dugme.disabled = k > 0;
        dugme.textContent = k > 0 ? ad + " (" + k + " sn)" : ad;
        if (k <= 0) clearInterval(sayac);
      }
      sayac = setInterval(yaz, 1000);
      yaz();
    };
  }

  /** Kodu yeniden ister. Hata olursa düğme açılır ve neden formda görünür. */
  function yenidenBagla(form, dugme, yol, epostaFn, gonderildi) {
    dugme.addEventListener("click", async function () {
      const durum = form.querySelector("[data-durum]");
      hataTemizle(form);
      dugme.disabled = true;
      durum.textContent = "Gönderiliyor…";
      try {
        const r = await BV.post(yol, { email: epostaFn() });
        durum.textContent = r.message;
        form.elements.code.value = "";
        gonderildi(r);
      } catch (hata) {
        durum.textContent = "";
        dugme.disabled = false;
        hataGoster(form, { message: (hata.fields && hata.fields.email) || hata.message });
      }
    });
  }

  const ALTI_HANE = /^\d{6}$/;
  const kodOku = function (form) { return form.elements.code.value.replace(/\s/g, ""); };

  window.BVKayit = function (sayfa, secenek) {
  const s = secenek || {};
  const adresYaz = function (a) { if (!s.pencere) history.replaceState(null, "", a); };
  /* =========================== kayit.html =========================== */
  const kayitKok = sayfa.querySelector("[data-kayit-kok]");
  if (kayitKok) {
    parolaGoster(kayitKok);
    const kayit = kayitKok.querySelector("[data-kayit-form]");
    const dogrula = kayitKok.querySelector("[data-dogrula-form]");
    const bitti = kayitKok.querySelector("[data-kayit-bitti]");
    const yeniden = dogrula.querySelector("[data-yeniden]");
    const geriSay = geriSayim(yeniden);
    const SAKLA = "bv-dogrulanacak"; // yalnız bu sekme: sayfa yenilenince kod adımı kaybolmasın
    let eposta = "";
    let yerelKutu = false;
    kayit.querySelector("[data-gonder]").disabled = false;

    function sakla(deger) {
      try { deger ? sessionStorage.setItem(SAKLA, deger) : sessionStorage.removeItem(SAKLA); } catch (e) { /* depolama kapalı: adım yine çalışır */ }
    }

    function kodAdimi(baslik, metin) {
      kayit.hidden = true;
      dogrula.hidden = false;
      dogrula.querySelector("[data-dogrula-baslik]").textContent = baslik;
      dogrula.querySelector("[data-dogrula-metin]").textContent = metin;
      adresYaz("#dogrula");
      googleGizle();
      dogrula.querySelector("[data-dogrula-giris]").focus();
    }

    /** Sunucu gönderimi onayladı. Gerçek gönderim kapalıysa bunu söyler ve yerel kutuyu açar. */
    function gonderildi(r) {
      if (r.delivery === "dev" && !yerelKutu) {
        yerelKutu = true;
        gelistirmeKutusu(dogrula, function () { return eposta; }, "doğrula");
      }
      geriSay(r.resendAfterSeconds);
    }

    function googleGizle() { sayfa.querySelectorAll("[data-google-ayrac], [data-google-kap]").forEach(function (x) { x.hidden = true; }); }
    BV.parolaListesi(kayit.elements.password, kayit.querySelector("[data-parola-kurallar]"));
    BV.googleDugmesi(sayfa, s.donus || new URLSearchParams(location.search).get("donus") || "");

    // Google ile gelen yeni kişi
    let google = null;
    if (!s.pencere && new URLSearchParams(location.search).get("google") === "1") {
      googleGizle();
      BV.get("/api/auth/google/pending").then(function (k) {
        google = k;
        sayfa.querySelector("[data-kayit-alt-baslik]").textContent = "Google hesabın doğrulandı. Son bir adım kaldı.";
        kayit.elements.displayName.value = k.displayName;
        kayit.elements.email.value = k.email;
        kayit.elements.email.readOnly = true;
        kayit.querySelector("[data-parola-alani]").hidden = true;
        kayit.elements.password.disabled = true;
      }).catch(function (h) { hataGoster(kayit, h); });
    }

    const kvkk = window.BVKvkkOnay(kayit); // okuma kutusu: iletişim formuyla ortak (js/yasal.js)

    // Girişten "E-postamı doğrula" ile ya da sayfa yenilenerek gelindi: yeni kod gönderilmiş gibi davranma
    try { eposta = ((s.ilk === "dogrula" || (!s.pencere && location.hash === "#dogrula")) && sessionStorage.getItem(SAKLA)) || ""; } catch (e) { eposta = ""; }
    if (eposta) {
      kodAdimi("E-posta adresini doğrula", eposta + " adresine gelen 6 haneli kodu yaz. Kodun yoksa ya da süresi dolduysa “Tekrar kod gönder” düğmesini kullan.");
    }

    // Zaten girişliyse hesaba yönlendirme önerisi
    BV.oturum().then(function (o) {
      if (o && o.authenticated) {
        kayit.querySelector("[data-durum]").textContent = "Zaten " + o.user.displayName + " olarak giriş yaptın. Yeni hesap açmak için önce çıkış yap.";
      }
    });

    if (window.BVE) BVE.alanDenetimi(kayit, {
      displayName: adKurali, email: epostaKurali, password: parolaKurali,
    });
    kayit.addEventListener("submit", async function (olay) {
      olay.preventDefault();
      hataTemizle(kayit);
      const f = bosAlanlar(kayit, {
        displayName: adKurali,
        email: epostaKurali,
        password: google ? function () { return ""; } : parolaKurali,
      });
      if (kvkk.eksik()) f.privacyNoticeRead = kvkk.eksik();
      if (Object.keys(f).length) {
        hataGoster(kayit, { fields: f });
        if (Object.keys(f).length === 1 && f.privacyNoticeRead) kvkk.odakla();
        return;
      }
      if (google) {
        mesgul(kayit, true, "Hesabın açılıyor…");
        try {
          const r = await BV.post("/api/auth/google/complete", {
            displayName: kayit.elements.displayName.value.trim(), marketingEmail: kayit.elements.marketingEmail.checked,
            privacyNoticeRead: kvkk.kutu.checked, noticeVersion: kvkk.surum(),
          });
          location.assign(r.returnTo);
        } catch (hata) { hataGoster(kayit, hata); mesgul(kayit, false); }
        return;
      }
      mesgul(kayit, true, "Doğrulama kodu gönderiliyor…");
      eposta = kayit.elements.email.value.trim();
      try {
        const r = await BV.post("/api/auth/register", {
          displayName: kayit.elements.displayName.value.trim(),
          email: eposta,
          password: kayit.elements.password.value,
          marketingEmail: kayit.elements.marketingEmail.checked,
          privacyNoticeRead: kvkk.kutu.checked,
          noticeVersion: kvkk.surum(),
        });
        kayit.elements.password.value = "";
        sakla(eposta);
        dogrula.elements.code.value = "";
        hataTemizle(dogrula);
        dogrula.querySelector("[data-durum]").textContent = "";
        kodAdimi(r.delivery === "email" ? "E-postanı kontrol et" : "Doğrulama kodunu gir", eposta + ": " + r.message);
        gonderildi(r);
      } catch (hata) {
        hataGoster(kayit, hata);
      } finally {
        mesgul(kayit, false);
      }
    });

    dogrula.addEventListener("submit", async function (olay) {
      olay.preventDefault();
      hataTemizle(dogrula);
      const kod = kodOku(dogrula);
      if (!ALTI_HANE.test(kod)) return hataGoster(dogrula, { fields: { code: "E-postadaki 6 haneli kodu yaz." } });
      mesgul(dogrula, true, "Doğrulanıyor…");
      try {
        await BV.post("/api/auth/verify-email", { email: eposta, code: kod });
        sakla("");
        adresYaz(location.pathname);
        dogrula.hidden = true;
        bitti.hidden = false;
        const g = bitti.querySelector("[data-giris-bag]");
        g.href = "giris.html?donus=" + encodeURIComponent(s.donus || "hesap.html");
        bitti.focus();
      } catch (hata) {
        hataGoster(dogrula, hata.code === "TOKEN_INVALID" ? { fields: { code: hata.message } } : hata);
      } finally {
        mesgul(dogrula, false);
      }
    });

    yenidenBagla(dogrula, yeniden, "/api/auth/resend-verification", function () { return eposta; }, gonderildi);

    dogrula.querySelector("[data-bilgi-degistir]").addEventListener("click", function () {
      sakla("");
      adresYaz(location.pathname);
      dogrula.hidden = true;
      kayit.hidden = false;
      kayit.elements.email.focus();
    });
  }

  /* =========================== sifre.html =========================== */
  const sifreKok = sayfa.querySelector("[data-sifre-kok]");
  if (sifreKok) {
    parolaGoster(sifreKok);
    const istekForm = sifreKok.querySelector("[data-istek-form]");
    const onay = sifreKok.querySelector("[data-onay-form]");
    const bitti = sifreKok.querySelector("[data-sifre-bitti]");
    const yeniden = onay.querySelector("[data-yeniden]");
    const geriSay = geriSayim(yeniden);
    let eposta = "";
    let yerelKutu = false;

    function gonderildi(r) {
      if (r.delivery === "dev" && !yerelKutu) {
        yerelKutu = true;
        gelistirmeKutusu(onay, function () { return eposta; }, "sıfırlama");
      }
      geriSay(r.resendAfterSeconds);
    }

    istekForm.querySelector("[data-gonder]").disabled = false;
    BV.parolaListesi(onay.elements.password, onay.querySelector("[data-parola-kurallar]"));

    if (window.BVE) { BVE.alanDenetimi(istekForm, { email: epostaKurali }); BVE.alanDenetimi(onay, { password: parolaKurali }); }
    istekForm.addEventListener("submit", async function (olay) {
      olay.preventDefault();
      hataTemizle(istekForm);
      const f = bosAlanlar(istekForm, { email: epostaKurali });
      if (Object.keys(f).length) return hataGoster(istekForm, { fields: f });
      mesgul(istekForm, true, "Gönderiliyor…");
      eposta = istekForm.elements.email.value.trim();
      try {
        const r = await BV.post("/api/auth/password-reset/request", { email: eposta });
        istekForm.hidden = true;
        onay.hidden = false;
        hataTemizle(onay);
        onay.elements.code.value = "";
        onay.querySelector("[data-durum]").textContent = "";
        onay.querySelector("[data-onay-metin]").textContent = eposta + ": " + r.message;
        gonderildi(r);
        onay.querySelector("[data-onay-giris]").focus();
      } catch (hata) {
        hataGoster(istekForm, hata);
      } finally {
        mesgul(istekForm, false);
      }
    });

    onay.addEventListener("submit", async function (olay) {
      olay.preventDefault();
      hataTemizle(onay);
      const f = bosAlanlar(onay, {
        code: function () { return ALTI_HANE.test(kodOku(onay)) ? "" : "E-postadaki 6 haneli kodu yaz."; },
        password: parolaKurali,
      });
      if (Object.keys(f).length) return hataGoster(onay, { fields: f });
      mesgul(onay, true, "Parolan değiştiriliyor…");
      try {
        await BV.post("/api/auth/password-reset/confirm", { email: eposta, code: kodOku(onay), password: onay.elements.password.value });
        onay.elements.password.value = "";
        onay.hidden = true;
        bitti.hidden = false;
        bitti.focus();
      } catch (hata) {
        hataGoster(onay, hata.code === "TOKEN_INVALID" ? { fields: { code: hata.message } } : hata);
      } finally {
        mesgul(onay, false);
      }
    });

    yenidenBagla(onay, yeniden, "/api/auth/password-reset/request", function () { return eposta; }, gonderildi);

    onay.querySelector("[data-bilgi-degistir]").addEventListener("click", function () {
      onay.hidden = true;
      istekForm.hidden = false;
      istekForm.elements.email.focus();
    });
  }
  };

  const sayfa = document.querySelector("main [data-oturum-icerik]");
  if (sayfa) window.BVKayit(sayfa);
})();
