/* =====================================================================
   BendeVar 2.0 — Ortak API ve biçim yardımcıları (bv-api.js) · P07
   ---------------------------------------------------------------------
   Hesap, eşya sahibi paneli, ilan sihirbazı ve kayıt sayfaları kullanır.
   window.BV adıyla açılır; başka global yoktur.
   - İstekler aynı kökene gider, çerez HttpOnly'dir. Durum değiştiren her
     istekte oturumdan alınan CSRF belirteci X-CSRF-Token başlığıyla gider.
   - Kullanıcıdan ya da sunucudan gelen metin DOM'a yalnız textContent ile
     yazılır (el() yardımcısı); innerHTML'e veri konmaz.
   ===================================================================== */
(function () {
  "use strict";

  let csrf = null;
  let oturumSozu = null;

  class ApiHatasi extends Error {
    constructor(durum, kod, mesaj, alanlar) {
      super(mesaj);
      this.status = durum;
      this.code = kod;
      this.fields = alanlar || null;
    }
  }

  /** Oturumu bir kez sorar; { authenticated, user } döner. Ağ hatasında null. */
  function oturum(yenile) {
    if (!oturumSozu || yenile) {
      oturumSozu = fetch("/api/auth/session", { credentials: "same-origin", headers: { accept: "application/json" } })
        .then(function (y) { if (!y.ok) throw new Error(String(y.status)); return y.json(); })
        .then(function (o) { csrf = o.csrfToken || null; return o; })
        .catch(function () { oturumSozu = null; return null; });
    }
    return oturumSozu;
  }

  async function istek(yontem, yol, govde, secenek) {
    const s = secenek || {};
    const h = { accept: "application/json" };
    let body;
    if (govde instanceof FormData) body = govde;
    else if (govde !== undefined) { h["content-type"] = "application/json"; body = JSON.stringify(govde); }
    else if (yontem === "POST" || yontem === "PUT" || yontem === "PATCH") { h["content-type"] = "application/json"; body = "{}"; } // gövdesiz istek vekil sunucularda 415 almasın
    if (yontem !== "GET" && yontem !== "HEAD") {
      if (!csrf) await oturum(true);
      if (csrf) h["x-csrf-token"] = csrf;
    }
    let y;
    try {
      y = await fetch(yol, { method: yontem, credentials: "same-origin", headers: h, body: body, signal: s.signal });
    } catch (e) {
      if (e && e.name === "AbortError") throw e;
      throw new ApiHatasi(0, "NETWORK", "Sunucuya ulaşılamadı. Bağlantını kontrol edip yeniden dene.");
    }
    if (y.status === 204) return null;
    let veri = null;
    try { veri = await y.json(); } catch (e) { veri = null; }
    if (!y.ok) {
      const h2 = (veri && veri.error) || {};
      throw new ApiHatasi(y.status, h2.code || "HTTP_" + y.status, h2.message || "Beklenmeyen bir hata oldu. Yeniden dene.", h2.fields);
    }
    if (veri && veri.csrfToken) csrf = veri.csrfToken;
    return veri;
  }

  /** Dosya gönderimi: ilerleme(0–1) tarayıcının gerçekten gönderdiği bayttan gelir. Hatalar istek() ile aynıdır. */
  async function yukle(yol, fd, ilerleme) {
    if (!csrf) await oturum(true);
    return new Promise(function (tamam, red) {
      const x = new XMLHttpRequest();
      x.open("POST", yol);
      x.responseType = "json";
      x.setRequestHeader("accept", "application/json");
      if (csrf) x.setRequestHeader("x-csrf-token", csrf);
      x.upload.onprogress = function (o) { if (ilerleme && o.lengthComputable) ilerleme(o.loaded / o.total); };
      x.onerror = x.ontimeout = function () { red(new ApiHatasi(0, "NETWORK", "Sunucuya ulaşılamadı. Bağlantını kontrol edip yeniden dene.")); };
      x.onload = function () {
        const v = x.response;
        if (x.status >= 200 && x.status < 300) { if (v && v.csrfToken) csrf = v.csrfToken; tamam(v); return; }
        const h = (v && v.error) || {};
        red(new ApiHatasi(x.status, h.code || "HTTP_" + x.status, h.message || "Beklenmeyen bir hata oldu. Yeniden dene.", h.fields));
      };
      x.send(fd);
    });
  }

  /** Satır satır gelen yanıt (asistan): adımlar adimFn'e, son sonuç dönüş değerine. Hatalar istek() ile aynı türdendir. */
  async function akis(yol, govde, adimFn) {
    if (!csrf) await oturum(true);
    const h = { accept: "application/x-ndjson", "content-type": "application/json" };
    if (csrf) h["x-csrf-token"] = csrf;
    const koptu = function () { return new ApiHatasi(0, "NETWORK", "Sunucuya ulaşılamadı. Bağlantını kontrol edip yeniden dene."); };
    const hataYap = function (durum, e) { const x = e || {}; return new ApiHatasi(durum, x.code || "HTTP_" + durum, x.message || "Beklenmeyen bir hata oldu. Yeniden dene.", x.fields); };
    let y;
    try { y = await fetch(yol, { method: "POST", credentials: "same-origin", headers: h, body: JSON.stringify(govde) }); } catch (e) { throw koptu(); }
    if (!y.ok) { let v = null; try { v = await y.json(); } catch (e) { /* gövde JSON değil */ } throw hataYap(y.status, v && v.error); }
    const okur = y.body.getReader(), coz = new TextDecoder();
    let kalan = "", sonuc = null;
    for (;;) {
      let p;
      try { p = await okur.read(); } catch (e) { throw koptu(); }
      kalan += p.done ? coz.decode() : coz.decode(p.value, { stream: true });
      const satirlar = kalan.split("\n");
      kalan = satirlar.pop();
      satirlar.forEach(function (s) {
        if (!s) return;
        const o = JSON.parse(s);
        if (o.step) adimFn(o.step);
        else if (o.error) throw hataYap(o.error.status, o.error);
        else if (o.result) sonuc = o.result;
      });
      if (p.done) break;
    }
    if (!sonuc) throw koptu();
    return sonuc;
  }

  /* ---------- Biçimler ---------- */
  const paraBicim = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2, trailingZeroDisplay: "stripIfInteger" });
  function para(kurus) {
    if (kurus === null || kurus === undefined) return "—";
    return paraBicim.format(kurus / 100) + " TL";
  }
  /** "150", "150,5", "1.250,75" → kuruş; geçersizse NaN. */
  function kurusOku(metin) {
    const t = String(metin || "").trim().replace(/\s|TL/gi, "");
    if (!t) return null;
    if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(t)) return NaN;
    const [tam, kesir] = t.replace(/\./g, "").split(",");
    return Number(tam) * 100 + (kesir ? Number(kesir.padEnd(2, "0")) : 0);
  }
  function kurusYaz(kurus) {
    if (kurus === null || kurus === undefined) return "";
    const tam = Math.floor(kurus / 100);
    const k = kurus % 100;
    return String(tam) + (k ? "," + String(k).padStart(2, "0") : "");
  }
  const tarihBicim = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const kisaTarih = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" });
  const istanbulGunu = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" });
  function gun(s, kisa) {
    if (!s) return "—";
    // Saatli kayıtlar Türkiye gününe çevrilir: gece 00.00–03.00 arası bir önceki gün görünmesin
    const d = new Date((s.length === 10 ? s : istanbulGunu.format(new Date(s))) + "T00:00:00Z");
    return (kisa ? kisaTarih : tarihBicim).format(d);
  }
  function bugun() {
    return istanbulGunu.format(new Date());
  }
  function gunEkle(s, n) {
    return new Date(Date.parse(s + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
  }

  /* ---------- DOM ---------- */
  /** el("a", { href: "…", class: "x" }, "metin", altEleman…) — metin her zaman textContent. */
  function el(ad, oz) {
    const e = document.createElement(ad);
    if (oz) {
      Object.keys(oz).forEach(function (k) {
        const v = oz[k];
        if (v === null || v === undefined || v === false) return;
        if (k === "class") e.className = v;
        else if (k === "text") e.textContent = v;
        else if (k.slice(0, 2) === "on" && typeof v === "function") e.addEventListener(k.slice(2), v);
        else if (v === true) e.setAttribute(k, "");
        else e.setAttribute(k, String(v));
      });
    }
    for (let i = 2; i < arguments.length; i++) {
      const c = arguments[i];
      if (c === null || c === undefined || c === false) continue;
      e.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return e;
  }

  /** Durum rozeti: renk yalnız destek, durum adı her zaman metin olarak yazar. */
  function rozet(durum, ad) {
    return el("span", { class: "v2-rozet v2-rozet--" + String(durum).replace(/_/g, "-") }, ad);
  }

  /** Kiralamanın aşaması: CRM ile aynı yedi ad. Reddedilen ve süresi dolan talepte nedeni de yazar. */
  function asamaRozeti(k) {
    const p = document.createDocumentFragment();
    p.append(rozet(k.status, k.stageLabel || k.statusLabel));
    if (k.status === "rejected" || k.status === "expired") p.append(" ", rozet(k.status, k.statusLabel));
    return p;
  }

  /** Açık sayfayı güncel tutar: sekme görünürken aralıkla, sekmeye dönünce hemen. İşler üst üste binmez; hata sessizdir. */
  function canli(is, saniye) {
    let calisiyor = false;
    async function dene() {
      if (calisiyor || document.visibilityState !== "visible") return;
      calisiyor = true;
      try { await is(); } catch (e) { /* bir sonraki turda yeniden denenir */ }
      calisiyor = false;
    }
    setInterval(dene, (saniye || 15) * 1000);
    document.addEventListener("visibilitychange", dene);
    window.addEventListener("online", dene);
  }
  /** Kiralama listesinin durum özeti; değişmediyse ekran yeniden çizilmez. */
  const kiraOzeti = function (liste) {
    return liste.map(function (k) { return [k.id, k.status, k.stage, k.paymentStatus, k.disputeStatus].join(":"); }).join("|");
  };

  /** Giriş gerekiyorsa giriş penceresini açar; girişten sonra bu sayfaya dönülür. */
  function giriseGit() {
    const buSayfa = (location.pathname.split("/").pop() || "index.html") + location.search + location.hash;
    if (window.BVOturum) window.BVOturum.ac({ donus: buSayfa });
    else location.href = "giris.html?donus=" + encodeURIComponent(buSayfa);
  }

  /** Sunucunun alan hatalarını forma yazar: [name=alan] ve #id-hata öğeleri. */
  function alanHatalari(form, alanlar, eslem) {
    const ilk = [];
    form.querySelectorAll("[aria-invalid='true']").forEach(function (g) { g.removeAttribute("aria-invalid"); });
    form.querySelectorAll("[data-hata-icin]").forEach(function (p) { p.hidden = true; p.textContent = ""; });
    Object.keys(alanlar || {}).forEach(function (a) {
      const ad = (eslem && eslem[a]) || a;
      const girdi = form.querySelector("[data-alan-adi='" + ad + "']") || form.elements[ad];
      const yer = form.querySelector("[data-hata-icin='" + ad + "']");
      if (yer) { yer.textContent = alanlar[a]; yer.hidden = false; }
      if (girdi && girdi.setAttribute) {
        girdi.setAttribute("aria-invalid", "true");
        ilk.push(girdi);
      }
    });
    return ilk[0] || null;
  }


  /* ---------- Ay takvimi (panel ve sihirbaz) ----------
     aralıklar: [{ start, end, tur }] yarı açık [start, end); tur: kapali | kirada | talep.
     Her gün hücresi erişilebilir adıyla durumunu söyler (renk tek başına bilgi taşımaz).
     dugme verilirse günler seçilebilir düğmedir: dugme(gün, tür) düğmenin özelliklerini döndürür. */
  const AY_ADI = new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric", timeZone: "UTC" });
  const TUR_ADI = { kapali: "kapalı", kirada: "onaylı kiralama", talep: "bekleyen talep" };
  function takvim(baslangic, ayAdedi, araliklar, dugme) {
    const bugunS = bugun();
    const kap = document.createDocumentFragment();
    const [y0, m0] = baslangic.split("-").map(Number);
    for (let a = 0; a < ayAdedi; a++) {
      const ilk = new Date(Date.UTC(y0, m0 - 1 + a, 1));
      const ay = ilk.getUTCMonth();
      const tablo = el("table");
      tablo.append(el("caption", null, AY_ADI.format(ilk)));
      const ust = el("tr");
      ["Pt", "Sa", "Ça", "Pe", "Cu", "Ct", "Pz"].forEach(function (g, i) {
        ust.append(el("th", { scope: "col", abbr: ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"][i] }, g));
      });
      tablo.append(el("thead", null, ust));
      const govde = el("tbody");
      let satir = el("tr");
      const bosluk = (ilk.getUTCDay() + 6) % 7;
      for (let i = 0; i < bosluk; i++) satir.append(el("td"));
      for (let d = new Date(ilk); d.getUTCMonth() === ay; d = new Date(d.getTime() + 86400000)) {
        const s = d.toISOString().slice(0, 10);
        const ar = araliklar.find(function (x) { return x.start <= s && s < x.end; });
        const tur = s < bugunS ? "gecmis" : ar ? ar.tur : "";
        const ad = d.getUTCDate() + " " + AY_ADI.format(d).split(" ")[0] + (ar && tur !== "gecmis" ? ", " + TUR_ADI[ar.tur] : "");
        satir.append(el("td", { "data-tur": tur || null }, dugme
          ? el("button", Object.assign({ type: "button", "data-gun": s, "data-ad": ad, "aria-label": ad }, dugme(s, tur)), String(d.getUTCDate()))
          : el("span", { "aria-label": ad }, String(d.getUTCDate()))));
        if (satir.children.length === 7) { govde.append(satir); satir = el("tr"); }
      }
      if (satir.children.length) govde.append(satir);
      tablo.append(govde);
      kap.append(el("figure", { class: "v2-ay" }, tablo));
    }
    return kap;
  }

  /* ---------- Kapalı günler yöneticisi (panel › Takvim ve sihirbaz › 5. adım) ----------
     o: { takvim, liste, form, durum, ilanId(), ciz(ilan) sonrası guncellendi(ilan) }
     Form öğeleri: [data-blok=start|last|reason|note] ve [data-blok-ekle]. "last" kapsayıcıdır;
     sunucuya yarı açık aralık gider (end = last + 1 gün).
     Günler takvimden de seçilir: ilk basış ilk günü, ikinci basış son günü yazar. Seçimin tek kaynağı
     tarih alanlarıdır; takvim onları gösterir ve değiştirir. */
  function ayBasi(s) { return s.slice(0, 8) + "01"; }
  function takvimKur(o) {
    const g = function (ad) { return o.form.querySelector("[data-blok='" + ad + "']"); };
    const bugunS = bugun();
    [g("start"), g("last")].forEach(function (i) { i.min = bugunS; i.max = gunEkle(bugunS, 365); });
    g("start").addEventListener("change", function () {
      if (g("start").value && (!g("last").value || g("last").value < g("start").value)) g("last").value = g("start").value;
    });

    /* Takvimden seçim */
    const AY_SAYISI = 3, sonGun = gunEkle(bugunS, 365);
    const ayEkle = function (ay, n) { const t = new Date(ay + "T00:00:00Z"); t.setUTCMonth(t.getUTCMonth() + n); return t.toISOString().slice(0, 10); };
    let araliklar = [], ilkAy = ayBasi(bugunS), odak = bugunS, ilanNo = null;
    const ipucu = el("p", { class: "v2-takvim-secim__ipucu", role: "status" });
    const geri = el("button", { class: "v2-mini", type: "button", "aria-label": "Önceki aylar" }, "Önceki");
    const ileri = el("button", { class: "v2-mini", type: "button", "aria-label": "Sonraki aylar" }, "Sonraki");
    const ust = el("div", { class: "v2-takvim-secim" }, ipucu, el("div", { class: "v2-takvim-secim__yon" }, geri, ileri));
    const dolu = function (s) { return araliklar.some(function (a) { return a.tur !== "talep" && a.start <= s && s < a.end; }); };
    const secilmez = function (s) { return s < bugunS || s > sonGun || dolu(s); };
    const doluAralik = function (bas, son) { for (let s = bas; s <= son; s = gunEkle(s, 1)) if (dolu(s)) return true; return false; };
    const aralikAdi = function (bas, son) { return bas === son ? gun(bas) : gun(bas) + " – " + gun(son); };
    function ipucuYaz(uyari) {
      const bas = g("start").value, son = g("last").value;
      ipucu.classList.toggle("v2-durum--hata", Boolean(uyari));
      ipucu.textContent = uyari || (!bas ? "Kapatmak istediğin ilk günü takvimden seç."
        : !son ? gun(bas) + " seçildi. Şimdi son günü seç; tek gün kapatacaksan “Günleri kapat”a bas."
        : aralikAdi(bas, son) + " seçildi. Aşağıdaki “Günleri kapat”a bas.");
    }
    /** Seçimi var olan düğmelere işler; takvim yeniden çizilmez, odak yerinde kalır. uzeri: üstünde durulan gün. */
    function isaretle(uzeri) {
      const bas = g("start").value, son = g("last").value;
      const on = bas && !son && uzeri && uzeri > bas && !secilmez(uzeri) && !doluAralik(bas, uzeri) ? uzeri : "";
      const bitis = son || on || bas;
      o.takvim.querySelectorAll("[data-gun]").forEach(function (b) {
        const s = b.dataset.gun, ic = Boolean(bas) && bas <= s && s <= bitis;
        b.tabIndex = s === odak ? 0 : -1;
        if (!ic) b.removeAttribute("data-secim"); else b.setAttribute("data-secim", s === bas || s === son ? "uc" : "ara");
        const secili = ic && !on;
        b.setAttribute("aria-pressed", String(secili));
        b.setAttribute("aria-label", b.dataset.ad + (s === bas && secili ? ", ilk kapalı gün" : s === son && secili ? ", son kapalı gün" : ""));
      });
    }
    function takvimCiz(odakla) {
      const enSonAy = ayEkle(ayBasi(sonGun), 1 - AY_SAYISI);
      if (ilkAy > enSonAy) ilkAy = enSonAy;
      if (ilkAy < ayBasi(bugunS)) ilkAy = ayBasi(bugunS);
      if (odak < ilkAy || odak >= ayEkle(ilkAy, AY_SAYISI)) odak = ilkAy < bugunS ? bugunS : ilkAy;
      geri.disabled = ilkAy <= ayBasi(bugunS);
      ileri.disabled = ilkAy >= enSonAy;
      const aylar = takvim(ilkAy, AY_SAYISI, araliklar, function (s) { return secilmez(s) ? { "aria-disabled": "true" } : null; });
      if (ust.parentNode !== o.takvim) o.takvim.replaceChildren(ust);
      o.takvim.querySelectorAll(".v2-ay").forEach(function (x) { x.remove(); });
      o.takvim.append(aylar);
      isaretle();
      if (odakla) o.takvim.querySelector("[data-gun='" + odak + "']").focus();
    }
    function gunSec(s) {
      odak = s;
      const bas = g("start").value, son = g("last").value;
      if (secilmez(s)) {
        isaretle();
        const a = araliklar.find(function (x) { return x.tur !== "talep" && x.start <= s && s < x.end; });
        ipucuYaz(s < bugunS ? "Geçmiş bir gün kapatılamaz." : s > sonGun ? "En çok bir yıl sonrasına kadar kapatabilirsin."
          : a.tur === "kirada" ? gun(s) + " günü onaylı bir kiralama var; kapatılamaz." : gun(s) + " zaten kapalı. Açmak için aşağıdaki listeden “Aç”a bas.");
        return;
      }
      if (!bas || son || s < bas) { g("start").value = s; g("last").value = ""; }
      else if (doluAralik(bas, s)) { isaretle(); ipucuYaz("Bu aralıkta zaten kapalı ya da kiralanmış günler var. Daha erken bir son gün seç."); return; }
      else g("last").value = s;
      [g("start"), g("last")].forEach(function (i) { i.removeAttribute("aria-invalid"); });
      isaretle();
      ipucuYaz();
    }
    o.takvim.addEventListener("click", function (olay) { const b = olay.target.closest("[data-gun]"); if (b) gunSec(b.dataset.gun); });
    o.takvim.addEventListener("pointerover", function (olay) { const b = olay.target.closest("[data-gun]"); if (g("start").value && !g("last").value) isaretle(b && b.dataset.gun); });
    o.takvim.addEventListener("pointerleave", function () { if (g("start").value && !g("last").value) isaretle(); });
    o.takvim.addEventListener("keydown", function (olay) {
      const b = olay.target.closest("[data-gun]");
      if (!b) return;
      const s = b.dataset.gun, adim = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[olay.key];
      const hafta = (new Date(s + "T00:00:00Z").getUTCDay() + 6) % 7;
      let yeni = adim ? gunEkle(s, adim) : olay.key === "Home" ? gunEkle(s, -hafta) : olay.key === "End" ? gunEkle(s, 6 - hafta) : "";
      if (!yeni) return;
      olay.preventDefault();
      yeni = yeni < bugunS ? bugunS : yeni > sonGun ? sonGun : yeni;
      odak = yeni;
      if (yeni < ilkAy) { ilkAy = ayEkle(ilkAy, -1); takvimCiz(true); }
      else if (yeni >= ayEkle(ilkAy, AY_SAYISI)) { ilkAy = ayEkle(ilkAy, 1); takvimCiz(true); }
      else { isaretle(yeni); o.takvim.querySelector("[data-gun='" + yeni + "']").focus(); }
    });
    geri.addEventListener("click", function () { ilkAy = ayEkle(ilkAy, -AY_SAYISI); takvimCiz(); });
    ileri.addEventListener("click", function () { ilkAy = ayEkle(ilkAy, AY_SAYISI); takvimCiz(); });
    [g("start"), g("last")].forEach(function (i) {
      i.addEventListener("change", function () {
        const bas = g("start").value;
        if (bas >= bugunS && bas <= sonGun && (bas < ilkAy || bas >= ayEkle(ilkAy, AY_SAYISI))) { ilkAy = ayBasi(bas); odak = bas; takvimCiz(); } else isaretle();
        ipucuYaz();
      });
    });
    takvimCiz();
    ipucuYaz();

    const NEDEN = { owner_block: "Bu tarihler arasında kiralamaya müsait değil.", maintenance: "Bakım / onarım" };

    function ciz(ilan) {
      const c = ilan.calendar;
      if (ilanNo !== null && ilan.id !== ilanNo) { g("start").value = ""; g("last").value = ""; } // başka ilanın seçimi taşınmaz
      ilanNo = ilan.id;
      araliklar = c.blocks.map(function (b) { return { start: b.start, end: b.end, tur: "kapali" }; })
        .concat(c.rentals.map(function (r) { return { start: r.start, end: r.end, tur: r.status === "pending" ? "talep" : "kirada" }; }));
      takvimCiz();
      ipucuYaz();
      if (!c.blocks.length) {
        o.liste.replaceChildren(el("li", null, el("p", { class: "v2-alan__ipucu" }, "Kapalı gün yok. Bütün günler talebe açık.")));
        return;
      }
      o.liste.replaceChildren.apply(o.liste, c.blocks.map(function (b) {
        const son = gunEkle(b.end, -1);
        const aralik = b.start === son ? gun(b.start) : gun(b.start) + " – " + gun(son);
        return el("li", { class: "v2-ilan-satir v2-ilan-satir--metin" },
          el("div", { class: "v2-ilan-satir__govde" },
            el("h4", null, aralik),
            el("p", { class: "v2-ilan-satir__meta" }, (NEDEN[b.reason] || "Kapalı") + (b.note ? " · " + b.note : ""))),
          el("div", { class: "v2-ilan-satir__eylem" }, el("button", {
            class: "v2-mini", type: "button", "aria-label": aralik + " aralığını aç",
            onclick: async function (olay) {
              const d = olay.currentTarget;
              d.disabled = true;
              o.durum.textContent = "Açılıyor…";
              try {
                await istek("DELETE", "/api/owner/listings/" + o.ilanId() + "/blocks/" + b.id);
                const r = await istek("GET", "/api/owner/listings/" + o.ilanId());
                ciz(r.listing);
                o.durum.textContent = aralik + " yeniden talebe açıldı.";
                if (o.guncellendi) o.guncellendi(r.listing);
              } catch (h) { o.durum.textContent = h.message; d.disabled = false; }
            },
          }, "Aç")));
      }));
    }

    o.form.querySelector("[data-blok-ekle]").addEventListener("click", async function (olay) {
      const d = olay.currentTarget;
      const bas = g("start").value;
      const son = g("last").value || bas;
      const f = {};
      if (!bas) f.start = "İlk kapalı günü seç.";
      else if (bas < bugunS) f.start = "Geçmiş bir gün kapatılamaz.";
      if (bas && son < bas) f.last = "Son gün, ilk günden önce olamaz.";
      [g("start"), g("last")].forEach(function (i) { i.removeAttribute("aria-invalid"); });
      if (Object.keys(f).length) {
        o.durum.textContent = f.start || f.last;
        o.durum.classList.add("v2-durum--hata");
        (f.start ? g("start") : g("last")).setAttribute("aria-invalid", "true");
        (f.start ? g("start") : g("last")).focus();
        return;
      }
      o.durum.classList.remove("v2-durum--hata");
      d.disabled = true;
      o.durum.textContent = "Kapatılıyor…";
      try {
        if (o.once) await o.once();
        const r = await istek("POST", "/api/owner/listings/" + o.ilanId() + "/blocks", {
          start: bas, end: gunEkle(son, 1), reason: g("reason").value, note: g("note").value || null,
        });
        g("start").value = ""; g("last").value = ""; g("note").value = "";
        ciz(r.listing);
        o.durum.textContent = (bas === son ? gun(bas) : gun(bas) + " – " + gun(son)) + " kapatıldı.";
        if (o.guncellendi) o.guncellendi(r.listing);
      } catch (h) {
        o.durum.classList.add("v2-durum--hata");
        o.durum.textContent = h.fields ? Object.values(h.fields)[0] : h.message;
      } finally { d.disabled = false; }
    });
    return { ciz: ciz };
  }

  /** Bağlam geçişi (Kiralayan / Eşya sahibi): tercih kaydedilir, sonra sayfa değişir. */
  function baglamBagla() {
    document.querySelectorAll("[data-baglam]").forEach(function (a) {
      a.addEventListener("click", function (olay) {
        if (olay.metaKey || olay.ctrlKey || olay.shiftKey || olay.button !== 0) return;
        olay.preventDefault();
        const git = function () { location.href = a.href; };
        const zaman = setTimeout(git, 1500);
        istek("PATCH", "/api/me/settings", { defaultMode: a.getAttribute("data-baglam") })
          .catch(function () {}).then(function () { clearTimeout(zaman); git(); });
      });
    });
  }

  /* ---------- Parola kuralı (sunucuyla aynı: backend/lib/password.js) ---------- */
  const PAROLA = [
    ["uzunluk", function (v) { return [...v].length >= 12; }, "Parola en az 12 karakter olmalı."],
    ["rakam", function (v) { return /[0-9]/.test(v); }, "Parolada en az 1 rakam olmalı."],
    ["buyuk", function (v) { return /\p{Lu}/u.test(v); }, "Parolada en az 1 büyük harf olmalı."],
  ];
  function parolaKurali(v) {
    if (!v) return "Parolanı yaz.";
    const k = PAROLA.find(function (x) { return !x[1](v); });
    return k ? k[2] : "";
  }
  /** Yazdıkça karşılanan kuralın yanına onay işareti konur. */
  function parolaListesi(girdi, liste) {
    if (!girdi || !liste) return;
    function bak() {
      PAROLA.forEach(function (x) {
        const li = liste.querySelector("[data-kural='" + x[0] + "']");
        if (li) li.toggleAttribute("data-tamam", x[1](girdi.value));
      });
    }
    girdi.addEventListener("input", bak);
    bak();
  }

  /** Google düğmesi: sunucuda ayarlıysa Google'a gider, değilse nedenini söyler. */
  let secenekler = null;
  function googleDugmesi(kok, donus) {
    const d = kok.querySelector("[data-google]"), not = kok.querySelector("[data-google-not]");
    if (!d) return;
    if (!secenekler) secenekler = istek("GET", "/api/auth/options").catch(function () { secenekler = null; return { google: false }; });
    let acik = null;
    secenekler.then(function (o) { acik = o.google; if (!acik) d.setAttribute("aria-disabled", "true"); });
    d.href = "/api/auth/google?donus=" + encodeURIComponent(donus || "");
    d.addEventListener("click", function (o) {
      if (acik) return;
      o.preventDefault();
      not.hidden = false;
      not.textContent = "Google ile giriş henüz açılmadı. Şimdilik e-postanla devam edebilirsin.";
    });
  }

  window.BV = {
    parolaKurali: parolaKurali,
    parolaListesi: parolaListesi,
    googleDugmesi: googleDugmesi,
    yukle: yukle,
    ApiHatasi: ApiHatasi,
    oturum: oturum,
    get: function (y, s) { return istek("GET", y, undefined, s); },
    akis: akis,
    post: function (y, g) { return istek("POST", y, g === undefined ? {} : g); },
    patch: function (y, g) { return istek("PATCH", y, g); },
    put: function (y, g) { return istek("PUT", y, g); },
    del: function (y) { return istek("DELETE", y); },
    para: para,
    kurusOku: kurusOku,
    kurusYaz: kurusYaz,
    gun: gun,
    bugun: bugun,
    gunEkle: gunEkle,
    el: el,
    rozet: rozet,
    asamaRozeti: asamaRozeti,
    canli: canli,
    kiraOzeti: kiraOzeti,
    giriseGit: giriseGit,
    alanHatalari: alanHatalari,
    takvim: takvim,
    takvimKur: takvimKur,
    baglamBagla: baglamBagla,
  };
})();
