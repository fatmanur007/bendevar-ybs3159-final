/* =====================================================================
   BendeVar 2.0 — Giriş (giris.js) · giris.html ve giriş penceresi (js/oturum.js)
   ---------------------------------------------------------------------
   POST /api/auth/login (JSON). Başarılıysa sunucu oturum çerezini (HttpOnly) yazar;
   kişi ?donus= ile gelen ya da pencerenin açıldığı sayfaya döner.
   - Dönüş adresi yalnız aynı kökenli, .html ile biten göreli bir sayfa olabilir; değilse
     Keşfet'e gidilir (açık yönlendirme yok).
   - Hata iletileri sunucudan gelir ve hesabın var olup olmadığını söylemez.
   - Parola hiçbir yere yazılmaz, günlüğe düşmez; yalnız istek gövdesinde gider.
   - Google ile giriş: sunucuda ayar yoksa düğme bunu söyler (/api/auth/options).
   window.BVGiris(kok, { donus, bitti, gec, pencere })
   ===================================================================== */
(function () {
  "use strict";

  const GOOGLE = {
    yok: "Google ile giriş henüz açılmadı. Şimdilik e-postanla devam edebilirsin.",
    sure: "Google ile girişin süresi doldu. Yeniden dene.",
    iptal: "Google ile giriş tamamlanmadı. Yeniden deneyebilir ya da e-postanla giriş yapabilirsin.",
    hata: "Google ile giriş şu an tamamlanamadı. Biraz sonra yeniden dene ya da e-postanla giriş yap.",
    adres: "Bu Google hesabı bir Gmail adresi değil. E-postan ve parolanla giriş yap.",
    baska: "Bu e-postanın hesabı başka bir Google hesabına bağlı. O hesapla ya da parolanla giriş yap.",
    kaldirildi: "Bu hesapta Google ile giriş kapatılmış. E-postan ve parolanla giriş yap; Ayarlar'dan yeniden bağlayabilirsin.",
    kapali: "Bu hesapla giriş yapılamıyor. Destek ekibine yazabilirsin.",
  };

  window.BVGiris = function (kok, secenek) {
  const s = secenek || {};
  const form = kok.querySelector("[data-giris-form]");
  if (!form) return;

  const f = form.elements;
  const gonder = form.querySelector("[data-giris-gonder]");
  const durumEl = form.querySelector("[data-giris-durum]");
  const hataKutu = form.querySelector("[data-giris-hata]");
  const zatenKutu = form.querySelector("[data-giris-zaten]");
  const goster = form.querySelector("[data-parola-goster]");

  /* ---------- Dönüş adresi ---------- */
  function donusAdresi() {
    const ham = s.donus || new URLSearchParams(location.search).get("donus") || "";
    // CRM (P16) kök klasörde değildir: yalnız pano ile ayrıntılı yönetim ve kendi #/ ekran adresi kabul edilir
    if (/^\/crm\/(?:yonetim|yonetici|pazarlama|operasyon)?(?:#\/[a-z0-9\/-]{0,80})?$/.test(ham)) return ham;
    if (!ham || ham.length > 300 || /^[a-z][a-z0-9+.-]*:|^[\\/]{2}/i.test(ham)) return "urunler.html";
    try {
      const u = new URL(ham, location.href);
      const dosya = u.pathname.split("/").pop();
      if (u.origin !== location.origin || !/^[a-z0-9-]+\.html$/.test(dosya) || /^(giris|kayit|sifre)\.html$/.test(dosya)) return "urunler.html";
      return dosya + u.search + (/^#[A-Za-z0-9_/-]{1,40}$/.test(u.hash) ? u.hash : "");
    } catch (e) {
      return "urunler.html";
    }
  }
  const donus = donusAdresi();
  /** Ekip üyesini sunucu CRM'ye yönlendirir (home); bir CRM ekranından geldiyse o ekrana döner. */
  const hedef = function (sonuc) {
    const v = sonuc || {};
    if (/^\/crm\/[a-z]*$/.test(v.home || "") && !/^(?:\/crm\/|yonetim\.html)/.test(donus)) return v.home;
    return v.returnTo || donus;
  };
  form.querySelector("[data-giris-devam]").href = donus;

  /* ---------- Yardımcılar ---------- */
  const HATA_IKON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7.5v5.5M12 16.2v.3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

  function alanHatasi(girdi, metin) {
    const el = document.getElementById(girdi.id + "-hata");
    if (metin) {
      el.innerHTML = HATA_IKON;
      el.append(document.createTextNode(metin));
      el.hidden = false;
      girdi.setAttribute("aria-invalid", "true");
      girdi.setAttribute("aria-describedby", el.id);
    } else {
      el.hidden = true;
      el.textContent = "";
      girdi.removeAttribute("aria-invalid");
      girdi.removeAttribute("aria-describedby");
    }
  }

  function genelHata(metin) {
    if (!metin) { hataKutu.hidden = true; hataKutu.textContent = ""; return; }
    const p = document.createElement("p");
    p.textContent = metin;
    hataKutu.replaceChildren(p);
    hataKutu.hidden = false;
    hataKutu.focus();
  }

  /** Doğrulanmamış hesap: kod ekranına götüren bağlantı. Adres yalnız bu sekmede (sessionStorage) tutulur. */
  function dogrulamayaYonlendir(metin) {
    genelHata(metin);
    try { sessionStorage.setItem("bv-dogrulanacak", f.email.value.trim()); } catch (e) { return; }
    const p = document.createElement("p");
    const a = document.createElement("a");
    a.className = "v2-bag";
    a.href = "kayit.html#dogrula";
    if (s.gec) a.addEventListener("click", function (o) { o.preventDefault(); s.gec("kayit", { ilk: "dogrula" }); });
    a.textContent = "E-postamı doğrula";
    p.append(a);
    hataKutu.append(p);
  }

  function denetle() {
    const eposta = f.email.value.trim();
    const sorunlar = [];
    if (!eposta) sorunlar.push([f.email, "E-posta adresini yaz."]);
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(eposta)) sorunlar.push([f.email, "E-posta adresini ad@ornek.com biçiminde yaz."]);
    else alanHatasi(f.email, "");
    if (!f.password.value) sorunlar.push([f.password, "Parolanı yaz."]);
    else alanHatasi(f.password, "");
    sorunlar.forEach(function (s) { alanHatasi(s[0], s[1]); });
    return sorunlar;
  }

  /* ---------- Parolayı göster ---------- */
  goster.addEventListener("click", function () {
    const acik = f.password.type === "password";
    f.password.type = acik ? "text" : "password";
    goster.setAttribute("aria-pressed", String(acik));
    goster.textContent = acik ? "Gizle" : "Göster";
    f.password.focus();
  });

  // Biçimi bozuk adres alandan çıkınca söylenir; boş alan ve düğmeye basış sessizdir
  f.email.addEventListener("blur", function (o) {
    if (o.relatedTarget && o.relatedTarget.closest("button, a")) return;
    const v = f.email.value.trim();
    if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) alanHatasi(f.email, "E-posta adresini ad@ornek.com biçiminde yaz.");
  });
  form.addEventListener("input", function (o) {
    if (o.target.getAttribute("aria-invalid") === "true") alanHatasi(o.target, "");
  });

  /* ---------- Gönder ---------- */
  let gonderiliyor = false;
  form.addEventListener("submit", async function (olay) {
    olay.preventDefault();
    if (gonderiliyor) return;
    genelHata("");
    const sorunlar = denetle();
    if (sorunlar.length) { sorunlar[0][0].focus(); return; }

    gonderiliyor = true;
    gonder.disabled = true;
    durumEl.textContent = "Giriş yapılıyor…";
    try {
      const yanit = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ email: f.email.value.trim(), password: f.password.value })
      });
      if (yanit.ok) {
        const sonuc = await yanit.json().catch(function () { return null; });
        if (sonuc && sonuc.twoFactorRequired) { f.password.value = ""; durumEl.textContent = ""; gonder.disabled = false; gonderiliyor = false; ikinciAdim(); return; }
        durumEl.textContent = "Giriş yapıldı. Yönlendiriliyorsun…";
        f.password.value = "";
        (s.bitti || function (a) { location.assign(a); })(hedef(sonuc));
        return;
      }
      let govde = null;
      try { govde = await yanit.json(); } catch (e) { govde = null; }
      const hata = (govde && govde.error) || {};
      if (hata.code === "EMAIL_NOT_VERIFIED") dogrulamayaYonlendir(hata.message);
      else if (yanit.status === 429) genelHata("Çok fazla deneme yapıldı. Birkaç dakika bekleyip yeniden dene.");
      else if (yanit.status === 401 || yanit.status === 403) genelHata(hata.message || "E-posta veya parola hatalı.");
      else if (yanit.status === 400) genelHata("E-posta ve parolayı kontrol edip yeniden dene.");
      else genelHata("Beklenmeyen bir hata oldu. Biraz sonra yeniden dene.");
      if (yanit.status === 401) { f.password.value = ""; }
    } catch (e) {
      genelHata("Sunucuya ulaşılamadı. Bağlantını kontrol edip yeniden dene.");
    }
    durumEl.textContent = "";
    gonder.disabled = false;
    gonderiliyor = false;
  });

  /* ---------- İki adımlı doğrulama (A02): yalnız hesabında açıksa görünür ---------- */
  function ikinciAdim() {
    const yeni = document.createElement("form");
    yeni.className = form.className; yeni.noValidate = true;
    yeni.innerHTML = '<div class="v2-form__ozet" tabindex="-1" role="alert" hidden></div><div class="v2-alan"><label for="grs-kod">Doğrulama kodu</label><input id="grs-kod" name="code" type="text" autocomplete="one-time-code" spellcheck="false" maxlength="40" aria-describedby="grs-kod-ipucu"><p class="v2-alan__ipucu" id="grs-kod-ipucu">Doğrulama uygulamandaki 6 haneli kodu yaz. Telefonun yanında değilse kurtarma kodlarından birini kullan.</p></div><div class="v2-form__gonder"><button class="v2-dugme" type="submit">Doğrula ve gir</button><p role="status"></p></div>';
    const hata = yeni.firstChild, kod = yeni.elements.code, dugme = yeni.querySelector("button"), durum = yeni.querySelector("[role=status]");
    const soyle = function (m) { hata.textContent = m; hata.hidden = !m; if (m) hata.focus(); };
    yeni.addEventListener("submit", async function (o) {
      o.preventDefault();
      if (dugme.disabled) return;
      if (!kod.value.trim()) { soyle("Kodu yaz."); kod.focus(); return; }
      soyle(""); dugme.disabled = true; durum.textContent = "Doğrulanıyor…";
      try {
        const y = await fetch("/api/auth/login/two-factor", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ code: kod.value }) });
        const g = await y.json().catch(function () { return null; });
        if (y.ok) { durum.textContent = "Giriş yapıldı. Yönlendiriliyorsun…"; (s.bitti || function (a) { location.assign(a); })(hedef(g)); return; }
        const h = (g && g.error) || {};
        if (y.status === 410) { yeni.remove(); gizle(false); genelHata(h.message); return; }
        soyle((h.fields && h.fields.code) || h.message || "Beklenmeyen bir hata oldu. Biraz sonra yeniden dene.");
      } catch (e) { soyle("Sunucuya ulaşılamadı. Bağlantını kontrol edip yeniden dene."); }
      durum.textContent = ""; dugme.disabled = false; kod.select();
    });
    const gizle = function (v) { [form, kok.querySelector(".op__ya-da"), kok.querySelector(".op__google"), kok.querySelector(".op__son")].forEach(function (x) { if (x) x.hidden = v; }); };
    gizle(true); form.after(yeni); kod.focus();
  }

  /* ---------- Zaten girişli mi? ---------- */
  (async function () {
    gonder.disabled = false; // JS çalışıyor: form kullanılabilir
    try {
      const yanit = await fetch("/api/auth/session", { credentials: "same-origin", headers: { accept: "application/json" } });
      if (!yanit.ok) throw new Error(String(yanit.status));
      const o = await yanit.json();
      if (o.authenticated) {
        form.querySelector("[data-giris-zaten-baslik]").textContent = o.user.displayName + " olarak giriş yaptın";
        zatenKutu.hidden = false;
        if (o.home && !/^(?:\/crm\/|yonetim\.html)/.test(donus)) form.querySelector("[data-giris-devam]").href = o.home;
      }
    } catch (e) {
      durumEl.textContent = "Hesap hizmetine şu an ulaşılamıyor; giriş yapılamayabilir.";
    }
  })();
  const neden = !s.pencere && new URLSearchParams(location.search).get("google");
  if (!s.pencere && new URLSearchParams(location.search).get("adim") === "iki") ikinciAdim();
  if (neden && Object.hasOwn(GOOGLE, neden)) genelHata(GOOGLE[neden]);
  if (window.BV) BV.googleDugmesi(kok, donus);
  };

  const sayfa = document.querySelector("main [data-oturum-icerik]");
  if (sayfa) window.BVGiris(sayfa);
})();
