/* =====================================================================
   BendeVar 2.0 — İlan sihirbazı (ilan-sihirbaz.js) · P07
   ---------------------------------------------------------------------
   kirala.html?ilan=ID[&adim=N] — altı adım, tek form.
   Kalıcılık:
   - Taslak sunucudadır. İlk kayıtta POST /api/owner/listings, sonra
     PATCH yalnız değişen alanlarla. Taslakta yazmayı bırakınca (1,2 sn)
     ve her adım geçişinde kaydedilir; yayındaki ilanda yalnız adım
     geçişinde ve "Değişiklikleri kaydet" ile (yarım yazı yayına çıkmasın).
   - Kaydedilemeyen değişiklikler bu tarayıcıda (localStorage) bekler ve
     yeniden yüklemede geri getirilir. Özel adres metni oraya YAZILMAZ;
     yalnız ilan alanları ve seçilen adresin kimliği.
   Denetim: istemci biçim hatalarını yakalar; sunucu her şeyi yeniden
   denetler ve son sözü söyler (alan hataları ilgili adıma götürür).
   ===================================================================== */
(function () {
  "use strict";

  const BV = window.BV;
  const sihirbaz = document.querySelector("[data-sihirbaz]");
  const form = document.querySelector("[data-sihirbaz-form]");
  if (!BV || !sihirbaz || !form) return;
  const el = BV.el;
  const $ = function (s, k) { return (k || document).querySelector(s); };
  const $$ = function (s, k) { return Array.from((k || document).querySelectorAll(s)); };

  const KONDISYON = { new: "Yeni", like_new: "Yeni gibi", good: "İyi", fair: "Orta" };
  const ADIM_SAYISI = 6;
  const ALAN_ADIMI = {
    categoryId: 1, title: 1, brand: 1, model: 1, description: 1, condition: 1, ageBand: 1, images: 2,
    dailyPriceKurus: 3, itemValueKurus: 3, depositKurus: 3, minDays: 3, maxDays: 3,
    areaSlug: 4, deliveryPickup: 4, deliveryByOwner: 4, deliveryRadiusKm: 4, pickupAddressId: 4, rules: 5,
  };
  const KABUL = ["image/jpeg", "image/png", "image/webp"];

  /* ---------- Durum ---------- */
  const sorgu = new URLSearchParams(location.search);
  let ilanId = Number(sorgu.get("ilan")) || null;
  let kisiId = 0; // oturumdan gelir
  let ilan = null;              // sunucunun son gördüğü hâli
  let adim = 1;
  let kirli = new Set();        // sunucuya henüz gitmemiş alanlar
  let kayitZinciri = Promise.resolve();
  let zamanlayici = null;
  let limitler = { imagesPerListing: 8, maxImageBytes: 10 * 1024 * 1024, minImageEdge: 320, commissionRateBp: 1000, descriptionMin: 30 };
  let kategoriler = [];
  let bolgeler = [];
  let adresler = [];

  const ust = $("[data-ust-kategori]");
  const alt = $("[data-alt-kategori]");
  const kayitDurum = $("[data-kayit-durum]");
  const hataKutu = $("[data-hata-kutu]", form);
  const yedekAnahtari = function () { return "bv-ilan-yedek:" + kisiId + ":" + (ilanId || "yeni"); }; // hesaba bağlı: aynı tarayıcıdaki başka üye görmez
  const taslakMi = function () { return !ilan || ilan.status === "draft"; };

  /* =========================== Form ↔ değerler =========================== */
  const f = form.elements;
  // "Fiyata neler dâhil?" listesi açıklamanın bir paragrafıdır; kutuda yalnız kişinin yazdığı metin durur
  const icerik = window.BVIcerik.kur($("[data-icerik]"), { degisti: function () { kirlet("description"); } });
  const ekipman = window.BVEkipman.kur($("[data-ekipman]"), {
    icerigeEkle: function (ad) { icerik.ekle(ad); kaydet({ sessiz: true }); },
    kaydet: async function (veri) { const r = await BV.put("/api/owner/listings/" + ilanId + "/equipment", veri); ilanGeldi(r.listing); },
  });
  function kategoriSlug(id) { const k = kategoriler.find(function (x) { return x.id === id; }); return k ? k.slug : null; }
  function kategoriDegisti() { icerik.kategori(kategoriSlug(Number(alt.value)), kategoriSlug(Number(ust.value))); }
  function degerler() {
    const kat = Number(alt.value) || Number(ust.value) || null;
    const kosul = $("input[name=condition]:checked", form);
    const sayi = function (g) { const v = g.value.trim(); return v === "" ? null : Number(v); };
    return {
      categoryId: kat,
      title: f.title.value,
      brand: f.brand.value,
      model: f.model.value,
      description: window.BVIcerik.birlestir(f.description.value, icerik.al()),
      condition: kosul ? kosul.value : null,
      ageBand: f.ageBand.value || null,
      dailyPriceKurus: BV.kurusOku(f.dailyPrice.value),
      itemValueKurus: BV.kurusOku(f.itemValue.value),
      depositKurus: BV.kurusOku(f.deposit.value),
      minDays: sayi(f.minDays),
      maxDays: sayi(f.maxDays),
      areaSlug: $("#ilan-bolge").value || null,
      deliveryPickup: f.deliveryPickup.checked,
      deliveryByOwner: f.deliveryByOwner.checked,
      deliveryRadiusKm: sayi(f.deliveryRadiusKm),
      pickupAddressId: Number($("#ilan-adres").value) || null,
      rules: f.rules.value,
    };
  }

  function altKategorileriDoldur(ustId, secili) {
    const cocuk = kategoriler.filter(function (k) { return k.parentId === ustId; });
    alt.replaceChildren(el("option", { value: "" }, ustId ? (cocuk.length ? "Alt kategori seç (isteğe bağlı)" : "Bu kategoride alt kategori yok") : "Önce kategori seç"));
    cocuk.forEach(function (k) { alt.append(el("option", { value: k.id }, k.name)); });
    alt.disabled = !cocuk.length;
    alt.value = secili ? String(secili) : "";
  }

  function formuDoldur(v) {
    if (v.categoryId !== undefined) {
      const k = kategoriler.find(function (x) { return x.id === v.categoryId; });
      const ustId = k ? (k.parentId || k.id) : null;
      const ustK = kategoriler.find(function (x) { return x.id === ustId; });
      if (ustK && ustK.previous && !ust.querySelector('option[value="' + ustId + '"]')) ust.append(el("option", { value: ustId }, ustK.name));
      ust.value = ustId ? String(ustId) : "";
      altKategorileriDoldur(ustId, k && k.parentId ? k.id : null);
    }
    if (v.categoryId !== undefined) kategoriDegisti();
    ["title", "brand", "model", "rules"].forEach(function (a) { if (v[a] !== undefined) f[a].value = v[a] || ""; });
    if (v.description !== undefined) {
      const p = window.BVIcerik.ayir(v.description);
      f.description.value = p.metin;
      icerik.koy(p.parcalar);
    }
    if (v.ageBand !== undefined) f.ageBand.value = v.ageBand || "";
    if (v.condition !== undefined) $$("input[name=condition]", form).forEach(function (r) { r.checked = r.value === v.condition; });
    if (v.dailyPriceKurus !== undefined) f.dailyPrice.value = Number.isNaN(v.dailyPriceKurus) ? f.dailyPrice.value : BV.kurusYaz(v.dailyPriceKurus);
    if (v.itemValueKurus !== undefined) f.itemValue.value = v.itemValueKurus == null || Number.isNaN(v.itemValueKurus) ? "" : BV.kurusYaz(v.itemValueKurus);
    if (v.depositKurus !== undefined) f.deposit.value = Number.isNaN(v.depositKurus) ? f.deposit.value : BV.kurusYaz(v.depositKurus || 0);
    ["minDays", "maxDays", "deliveryRadiusKm"].forEach(function (a) { if (v[a] !== undefined) f[a].value = v[a] == null ? "" : String(v[a]); });
    if (v.areaSlug !== undefined) $("#ilan-bolge").value = v.areaSlug || "";
    if (v.deliveryPickup !== undefined) f.deliveryPickup.checked = v.deliveryPickup;
    if (v.deliveryByOwner !== undefined) f.deliveryByOwner.checked = v.deliveryByOwner;
    if (v.pickupAddressId !== undefined) $("#ilan-adres").value = v.pickupAddressId ? String(v.pickupAddressId) : "";
    teslimGorunumu();
    sayaclar();
  }

  /** İstemci denetimi: biçim hataları (adım geçişini durdurur). Boş zorunlu alan taslakta sorun değildir. */
  function bicimHatalari(v, adimNo) {
    const h = {};
    const t = v.title.trim();
    if (t && (t.length < 3 || t.length > 80)) h.title = "Başlık 3–80 karakter olmalı.";
    if (v.brand.trim().length > 60) h.brand = "Marka en çok 60 karakter olabilir.";
    if (v.model.trim().length > 60) h.model = "Model en çok 60 karakter olabilir.";
    if (v.description.length > 4000) h.description = "Açıklama en çok 4000 karakter olabilir.";
    if (Number.isNaN(v.dailyPriceKurus)) h.dailyPriceKurus = "Ücreti rakamla yaz. Kuruş için virgül: 150,50";
    else if (v.dailyPriceKurus !== null && (v.dailyPriceKurus < 100 || v.dailyPriceKurus > 10000000)) h.dailyPriceKurus = "Günlük ücret 1 TL ile 100.000 TL arasında olmalı.";
    if (Number.isNaN(v.itemValueKurus)) h.itemValueKurus = "Değeri rakamla yaz: 12500 ya da 12.500";
    else if (v.itemValueKurus !== null && (v.itemValueKurus < 100 || v.itemValueKurus > 1000000000)) h.itemValueKurus = "Eşya değeri 1 TL ile 10.000.000 TL arasında olmalı.";
    if (Number.isNaN(v.depositKurus)) h.depositKurus = "Depozitoyu rakamla yaz ya da 0 bırak.";
    else if (v.depositKurus > 100000000) h.depositKurus = "Depozito en çok 1.000.000 TL olabilir.";
    ["minDays", "maxDays"].forEach(function (a) {
      if (v[a] === null || !Number.isInteger(v[a]) || v[a] < 1 || v[a] > 365) h[a] = "Gün sayısı 1 ile 365 arasında olmalı.";
    });
    if (!h.minDays && !h.maxDays && v.minDays > v.maxDays) h.maxDays = "En uzun süre, en kısa süreden az olamaz.";
    if (!v.deliveryPickup && !v.deliveryByOwner) h.deliveryPickup = "En az bir teslim yöntemi seç.";
    if (v.deliveryByOwner && v.deliveryRadiusKm !== null && (!Number.isInteger(v.deliveryRadiusKm) || v.deliveryRadiusKm < 1 || v.deliveryRadiusKm > 50)) {
      h.deliveryRadiusKm = "Mesafe 1 ile 50 km arasında tam sayı olmalı.";
    }
    if (v.rules.length > 1000) h.rules = "Kurallar en çok 1000 karakter olabilir.";
    if (adimNo) Object.keys(h).forEach(function (a) { if (ALAN_ADIMI[a] !== adimNo) delete h[a]; });
    return h;
  }

  /** Yayın eksikleri — sunucudaki yayinEksikleri() ile aynı kurallar (son karar sunucunun). */
  function eksikler(v) {
    const e = {};
    const n = ilan ? ilan.images.length : 0;
    if (!v.categoryId) e.categoryId = "Kategori seç.";
    if (!v.title.trim()) e.title = "Başlık yaz (3–80 karakter).";
    if (!v.condition) e.condition = "Eşyanın durumunu seç.";
    if (f.description.value.trim().length < limitler.descriptionMin) e.description = "Açıklama en az " + limitler.descriptionMin + " karakter olmalı.";
    if (!n) e.images = "Kapak fotoğrafını ekle.";
    if (!v.dailyPriceKurus) e.dailyPriceKurus = "Günlük ücret yaz.";
    if (!v.areaSlug) e.areaSlug = "Hizmet bölgeni seç.";
    if (v.deliveryPickup && !v.pickupAddressId) e.pickupAddressId = "Teslim alma için özel adresini seç ya da ekle.";
    if (v.deliveryByOwner && !v.deliveryRadiusKm) e.deliveryRadiusKm = "Kaç kilometreye kadar götürebileceğini yaz.";
    return e;
  }

  /* =========================== Kayıt =========================== */
  function kayitYaz(metin, hata) {
    kayitDurum.textContent = metin;
    kayitDurum.classList.toggle("v2-durum--hata", Boolean(hata));
  }
  function saat() { return new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit" }).format(new Date()); }

  function yedekle() {
    try {
      const v = degerler();
      const sakla = {};
      kirli.forEach(function (a) { sakla[a] = Number.isNaN(v[a]) ? null : v[a]; });
      if (!kirli.size) { localStorage.removeItem(yedekAnahtari()); return; }
      localStorage.setItem(yedekAnahtari(), JSON.stringify({ alanlar: sakla, ham: { dailyPrice: f.dailyPrice.value, itemValue: f.itemValue.value, deposit: f.deposit.value }, adim: adim, zaman: Date.now() }));
    } catch (e) { /* özel gezinme: yedek yok */ }
  }

  /** Eşya değerini saklayan alan bu sürümde açık mı? Sunucu ilanla birlikte alanı göndermiyorsa açık değildir. */
  function degerDestekli() { return Boolean(ilan && "itemValueKurus" in ilan); }
  function degerDurumu() {
    $("[data-deger-kap]").hidden = !degerDestekli();
    $("[data-deger-yok]").hidden = !ilan || degerDestekli();
  }

  function govdeHazirla() {
    if (ilan && !degerDestekli()) kirli.delete("itemValueKurus"); // saklanamayan değer gönderilmez, "kaydedildi" de denmez
    const v = degerler();
    const g = {};
    kirli.forEach(function (a) { g[a] = v[a]; });
    if (g.categoryId !== undefined) g.categoryId = v.categoryId;
    return g;
  }

  /** Kirli alanları sunucuya gönderir. Sıraya girer; aynı anda tek kayıt. */
  function kaydet(secenek) {
    const s = secenek || {};
    kayitZinciri = kayitZinciri.catch(function () {}).then(async function () {
      clearTimeout(zamanlayici);
      const v = degerler();
      const bicim = bicimHatalari(v);
      // Biçimi bozuk alan gönderilmez; diğerleri kaydedilir
      const govde = govdeHazirla();
      Object.keys(bicim).forEach(function (a) { delete govde[a]; });
      if (s.adim) govde.wizardStep = s.adim;
      if (!ilanId && !Object.keys(govde).some(function (a) { return a !== "wizardStep"; }) && !s.zorla) return;
      if (ilanId && !Object.keys(govde).length) return;
      const gonderilen = Object.keys(govde);
      kayitYaz("Kaydediliyor…");
      try {
        let r;
        if (!ilanId) {
          const eskiAnahtar = yedekAnahtari();
          r = await BV.post("/api/owner/listings", govde);
          ilanId = r.listing.id;
          try { localStorage.removeItem(eskiAnahtar); } catch (e) {}
          const u = new URL(location.href);
          u.searchParams.set("ilan", String(ilanId));
          history.replaceState(null, "", u);
        } else {
          r = await BV.patch("/api/owner/listings/" + ilanId, govde);
        }
        // Gönderim sırasında yeniden yazılan alan kirli kalır
        const simdi = degerler();
        gonderilen.forEach(function (a) { if (JSON.stringify(simdi[a]) === JSON.stringify(v[a])) kirli.delete(a); });
        ilanGeldi(r.listing);
        yedekle();
        if (r.moderation && r.moderation.outcome === "pending_review") {
          moderasyonNotu(r.moderation);
        }
        kayitYaz(Object.keys(bicim).length ? "Kısmen kaydedildi; işaretli alanları düzelt." : "Kaydedildi · " + saat(), Object.keys(bicim).length);
        sunucuHatalariniTemizle(gonderilen);
      } catch (hata) {
        yedekle();
        if (hata.fields) {
          alanHatalariGoster(hata.fields, s.odakla);
          kayitYaz("Kaydedilmedi: işaretli alanları düzelt.", true);
        } else if (hata.code === "LISTING_LOCKED" || hata.status === 404) {
          kilitle(hata.message);
        } else if (hata.status === 401) {
          kayitYaz("Oturumun kapanmış. Değişikliklerin bu tarayıcıda saklandı; giriş yapıp devam et.", true);
        } else {
          kayitYaz("Kaydedilemedi (" + hata.message + "). Değişikliklerin bu tarayıcıda saklandı; yeniden denenecek.", true);
          if (hata.code === "NETWORK") zamanlayici = setTimeout(function () { kaydet(); }, 8000);
        }
        throw hata;
      }
    });
    return kayitZinciri;
  }

  function kirlet(alan) {
    kirli.add(alan);
    yedekle();
    kayitYaz(taslakMi() ? "Kaydedilmemiş değişiklik var…" : "Kaydedilmemiş değişiklik var. Adım değiştirince ya da “Değişiklikleri kaydet” ile kaydedilir.");
    clearTimeout(zamanlayici);
    if (taslakMi()) zamanlayici = setTimeout(function () { kaydet().catch(function () {}); }, 1200);
    canliGuncelle();
  }

  window.addEventListener("beforeunload", function (olay) {
    if (kirli.size) { yedekle(); olay.preventDefault(); olay.returnValue = ""; }
  });

  /* =========================== Hatalar =========================== */
  function alanHatalariGoster(alanlar, odakla) {
    const ilk = BV.alanHatalari(form, alanlar);
    const adimlar = Object.keys(alanlar).map(function (a) { return ALAN_ADIMI[a] || 6; });
    railGuncelle();
    if (!adimlar.length) return;
    const hedef = adimlar.indexOf(adim) !== -1 ? adim : Math.min.apply(null, adimlar);
    if (odakla !== false) {
      if (hedef !== adim) adimaGit(hedef, { kaydetme: true, odak: false });
      const g = BV.alanHatalari(form, alanlar);
      const odak = g && !g.closest("[hidden]") ? g : ilk;
      if (odak) {
        const hedefGirdi = odak.matches("fieldset") ? $("input", odak) : odak;
        hedefGirdi.focus();
      }
    }
  }
  function sunucuHatalariniTemizle(alanlar) {
    alanlar.forEach(function (a) {
      const yer = $("[data-hata-icin='" + a + "']", form);
      if (yer && !yer.hidden) { yer.hidden = true; yer.textContent = ""; }
      const g = $("[data-alan-adi='" + a + "']", form);
      if (g) g.removeAttribute("aria-invalid");
    });
  }

  function kilitle(mesaj) {
    sihirbaz.hidden = true;
    const k = $("[data-ilan-kilitli]");
    k.hidden = false;
    $("[data-kilit-metin]", k).textContent = mesaj;
    kirli.clear();
    try { localStorage.removeItem(yedekAnahtari()); } catch (e) {}
  }

  /* =========================== Adımlar =========================== */
  const adimlar = $$("[data-adim]", form);
  const railDugmeleri = $$("[data-adim-bag]");
  const geri = $("[data-geri]");
  const ileri = $("[data-ileri]");
  const yayinla = $("[data-yayinla]");

  function railGuncelle() {
    const v = degerler();
    const e = eksikler(v);
    const b = bicimHatalari(v);
    railDugmeleri.forEach(function (d) {
      const no = Number(d.getAttribute("data-adim-bag"));
      const sorun = Object.keys(e).concat(Object.keys(b)).some(function (a) { return ALAN_ADIMI[a] === no; });
      const ziyaret = ilan && ilan.wizardStep >= no;
      d.toggleAttribute("data-tamam", false);
      d.removeAttribute("data-eksik");
      if (no < 6 && ziyaret && !sorun) d.setAttribute("data-tamam", "true");
      else if (no < 6 && ziyaret && sorun) d.setAttribute("data-eksik", "true");
      if (no === adim) d.setAttribute("aria-current", "step"); else d.removeAttribute("aria-current");
      const ad = $("span", d).textContent;
      d.setAttribute("aria-label", "Adım " + no + ": " + ad + (no === adim ? ", şu an buradasın" : d.hasAttribute("data-tamam") ? ", tamam" : d.hasAttribute("data-eksik") ? ", eksik var" : ""));
    });
  }

  async function adimaGit(no, secenek) {
    const s = secenek || {};
    no = Math.max(1, Math.min(ADIM_SAYISI, no));
    if (!s.kaydetme) {
      const eskiAdim = adim;
      try {
        await kaydet({ adim: Math.max(no, ilan ? ilan.wizardStep : 1), odakla: true, zorla: no > 1 });
      } catch (h) {
        if (h.fields) return; // hatalı alanın adımına gidildi
        if (h.code !== "NETWORK" && h.status !== 0) return;
        // Ağ yoksa ilerlemeye izin ver: değişiklikler yerelde bekliyor
      }
      if (adim !== eskiAdim) return;
    }
    adim = no;
    adimlar.forEach(function (a) { a.hidden = Number(a.getAttribute("data-adim")) !== adim; });
    geri.hidden = adim === 1;
    ileri.hidden = adim === ADIM_SAYISI;
    ileri.textContent = ["Fotoğraflara geç", "Ücret ve süreye geç", "Bölge ve teslime geç", "Takvim ve kurallara geç", "Önizlemeye geç"][adim - 1] || "Devam";
    yayinlaGuncelle();
    railGuncelle();
    const u = new URL(location.href);
    u.searchParams.set("adim", String(adim));
    history.replaceState(null, "", u);
    if (adim === 3) { degerDurumu(); depozitoUyar(); onerileriYenile(); }
    if (adim === 6) sonOnizleme();
    if (adim === 5 && ilanId && ilan) takvimYonetici.ciz(ilan);
    if (s.odak !== false) {
      const h = $("h2", adimlar[adim - 1]);
      h.focus({ preventScroll: true });
      sihirbaz.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
  }

  railDugmeleri.forEach(function (d) {
    d.addEventListener("click", function () { adimaGit(Number(d.getAttribute("data-adim-bag"))); });
  });
  geri.addEventListener("click", function () { adimaGit(adim - 1); });
  ileri.addEventListener("click", function () {
    const h = bicimHatalari(degerler(), adim);
    if (Object.keys(h).length) { alanHatalariGoster(h); kayitYaz("Devam etmeden önce işaretli alanları düzelt.", true); return; }
    adimaGit(adim + 1);
  });

  /* =========================== Girdiler =========================== */
  const ALAN_OLAYI = [
    ["title", "title"], ["brand", "brand"], ["model", "model"], ["description", "description"], ["rules", "rules"],
    ["dailyPrice", "dailyPriceKurus"], ["itemValue", "itemValueKurus"], ["deposit", "depositKurus"], ["minDays", "minDays"], ["maxDays", "maxDays"],
    ["deliveryRadiusKm", "deliveryRadiusKm"],
  ];
  ALAN_OLAYI.forEach(function (c) { f[c[0]].addEventListener("input", function () { kirlet(c[1]); }); });
  ust.addEventListener("change", function () { altKategorileriDoldur(Number(ust.value) || null, null); kategoriDegisti(); fotolariCiz(); kirlet("categoryId"); });
  alt.addEventListener("change", function () { kategoriDegisti(); kirlet("categoryId"); });
  $$("input[name=condition]", form).forEach(function (r) { r.addEventListener("change", function () { kirlet("condition"); }); });
  f.ageBand.addEventListener("change", function () { kirlet("ageBand"); });
  $("#ilan-bolge").addEventListener("change", function () { kirlet("areaSlug"); });
  $("#ilan-adres").addEventListener("change", function () { kirlet("pickupAddressId"); });
  f.deliveryPickup.addEventListener("change", function () { teslimGorunumu(); kirlet("deliveryPickup"); });
  f.deliveryByOwner.addEventListener("change", function () {
    teslimGorunumu();
    kirlet("deliveryByOwner");
    if (!f.deliveryByOwner.checked) { f.deliveryRadiusKm.value = ""; kirli.add("deliveryRadiusKm"); }
  });
  // Ücret alanından çıkınca biçimi düzelt (1.250,5 → 1250,50)
  ["dailyPrice", "itemValue", "deposit"].forEach(function (a) {
    f[a].addEventListener("blur", function () {
      const k = BV.kurusOku(f[a].value);
      if (k !== null && !Number.isNaN(k)) f[a].value = BV.kurusYaz(k);
    });
  });
  // Enter ile form gönderilmez; adım geçişi düğmelerle
  form.addEventListener("submit", function (olay) { olay.preventDefault(); });

  function teslimGorunumu() {
    $("[data-mesafe-kap]").hidden = !f.deliveryByOwner.checked;
    $("[data-adres-kap]").hidden = !f.deliveryPickup.checked;
  }

  function sayaclar() {
    $$("[data-sayac-icin]", form).forEach(function (s) {
      const g = f[s.getAttribute("data-sayac-icin")];
      s.textContent = [...g.value].length + " / " + g.maxLength;
    });
  }
  form.addEventListener("input", sayaclar);

  /* =========================== Canlı önizleme ve tahmin =========================== */
  function canliGuncelle() {
    tahminCiz();
    kartCiz();
    railGuncelle();
    if (adim === 6) sonOnizleme();
  }

  function tahminCiz() {
    const kap = $("[data-tahmin-kap]");
    const v = degerler();
    if (!v.dailyPriceKurus || Number.isNaN(v.dailyPriceKurus)) {
      kap.replaceChildren(el("p", { class: "v2-alan__ipucu" }, "Günlük ücreti yazınca kiracının ödeyeceği tutarı ve senin tahmini payını burada görürsün."));
      return;
    }
    const enAz = Number.isInteger(v.minDays) && v.minDays >= 1 ? v.minDays : 1;
    const enCok = Number.isInteger(v.maxDays) && v.maxDays >= enAz ? v.maxDays : 365;
    const gunler = Array.from(new Set([enAz, 3, 7])).filter(function (g) { return g >= enAz && g <= enCok; }).sort(function (a, b) { return a - b; });
    const bp = limitler.commissionRateBp;
    const govde = el("tbody");
    gunler.forEach(function (g) {
      const ara = v.dailyPriceKurus * g;
      const kom = Math.floor((ara * bp + 5000) / 10000); // sunucuyla aynı yuvarlama
      govde.append(el("tr", null, el("td", null, g + " gün"), el("td", null, BV.para(ara)), el("td", null, "−" + BV.para(kom)), el("td", null, BV.para(ara - kom))));
    });
    kap.replaceChildren(
      el("table", { class: "v2-tahmin" },
        el("caption", null, "Tahmini kazancın"),
        el("thead", null, el("tr", null, el("th", { scope: "col" }, "Süre"), el("th", { scope: "col" }, "Kiracı öder"),
          el("th", { scope: "col" }, "Komisyon %" + String(bp / 100).replace(".", ",")), el("th", { scope: "col" }, "Sana kalır"))),
        govde),
      el("p", { class: "v2-alan__ipucu" }, "Tahmindir; vergi dahil değildir." +
        (v.depositKurus ? " Depozito (" + BV.para(v.depositKurus) + ") kazanç değildir; iade edilir." : "")),
      ...window.BVOneri.aylik(v.dailyPriceKurus, bp));
  }

  /* Ücret ve depozito önerisi sunucuda hesaplanır; kutulara yalnız kişi "Kullan" derse yazılır. */
  const oneri = window.BVOneri.kur($("[data-fiyat-oneri]"), $("[data-depozito-oneri]"), {
    iste: function (govde) { return BV.post("/api/owner/listings/" + ilanId + "/suggestions", govde); },
    yaz: function (alan, kurus) {
      const kutu = alan === "depositKurus" ? f.deposit : f.dailyPrice;
      kutu.value = BV.kurusYaz(kurus);
      kirlet(alan);
      depozitoUyar();
      kutu.focus();
    },
  });
  let oneriZaman = 0;
  function onerileriYenile() {
    if (!ilanId) return;
    const d = degerler().itemValueKurus;
    oneri.yenile(d >= 100 ? { itemValueKurus: d } : {});
  }
  /** Depozito eşyanın değerini geçemez demiyoruz, ama geçtiğinde söylüyoruz. */
  function depozitoUyar() {
    const v = degerler(), p = $("[data-depozito-uyari]");
    p.hidden = !(v.depositKurus > 0 && v.itemValueKurus > 0 && v.depositKurus > v.itemValueKurus);
  }
  f.deposit.addEventListener("input", depozitoUyar);
  f.itemValue.addEventListener("input", function () {
    depozitoUyar();
    clearTimeout(oneriZaman);
    oneriZaman = setTimeout(onerileriYenile, 600);
  });

  function bolgeAdi(slug) {
    const b = bolgeler.find(function (x) { return x.slug === slug; });
    return b ? b.label : null;
  }
  function kartCiz() {
    const v = degerler();
    const kapak = ilan && ilan.images[0];
    $("[data-kart-onizleme]").replaceChildren(
      el("div", { class: "v2-onizleme-kart__gorsel" }, kapak ? el("img", { src: kapak.thumb, alt: "", width: 320, height: 240 }) : el("span", null, "Kapak fotoğrafı")),
      el("div", { class: "v2-onizleme-kart__metin" },
        el("h3", null, v.title.trim() || "İlan başlığı"),
        el("p", { class: "v2-onizleme-kart__fiyat" }, v.dailyPriceKurus && !Number.isNaN(v.dailyPriceKurus) ? BV.para(v.dailyPriceKurus) + " / gün" : "Günlük ücret"),
        el("p", null, [bolgeAdi(v.areaSlug) || "Semt", v.condition ? KONDISYON[v.condition] : null].filter(Boolean).join(" · "))));
  }

  function sonOnizleme() {
    const v = degerler();
    const kap = $("[data-son-onizleme]");
    const e = Object.assign({}, eksikler(v), bicimHatalari(v));
    const kat = kategoriler.find(function (k) { return k.id === v.categoryId; });
    const ustKat = kat && kat.parentId ? kategoriler.find(function (k) { return k.id === kat.parentId; }) : null;
    const teslim = [v.deliveryPickup ? "Kiracı gelip alır" : null, v.deliveryByOwner ? "Sahibi getirir" + (v.deliveryRadiusKm ? " (" + v.deliveryRadiusKm + " km'ye kadar)" : "") : null].filter(Boolean).join(", ");
    const satir = function (ad, deger) { return el("div", null, el("dt", null, ad), el("dd", null, deger || "—")); };
    const gorseller = ilan ? ilan.images : [];
    const ogeler = [
      el("div", { class: "v2-son-onizleme" },
        el("div", { class: "v2-son-onizleme__gorseller" }, ...(gorseller.length ? gorseller.map(function (g, i) {
          return el("img", { src: i === 0 ? g.src : g.thumb, alt: g.alt, width: g.width, height: g.height, loading: "lazy" });
        }) : [el("p", { class: "v2-alan__ipucu" }, "Fotoğraf yok.")])),
        el("div", null,
          el("h3", null, v.title.trim() || "Başlıksız ilan"),
          el("dl", null,
            satir("Kategori", kat ? (ustKat ? ustKat.name + " › " + kat.name : kat.name) : null),
            satir("Marka / model", [v.brand.trim(), v.model.trim()].filter(Boolean).join(" ") || null),
            satir("Durum", v.condition ? KONDISYON[v.condition] : null),
            satir("Günlük ücret", v.dailyPriceKurus && !Number.isNaN(v.dailyPriceKurus) ? BV.para(v.dailyPriceKurus) : null),
            degerDestekli() ? satir("Eşya değeri (yalnız sen görürsün)", v.itemValueKurus ? BV.para(v.itemValueKurus) : "Yazılmadı") : null,
            satir("Depozito", v.depositKurus ? BV.para(v.depositKurus) : "Yok"),
            satir("Süre", (v.minDays || "?") + "–" + (v.maxDays || "?") + " gün"),
            satir("Bölge", bolgeAdi(v.areaSlug)),
            satir("Teslim", teslim),
            satir("Açıklama", v.description.trim()),
            satir("Kurallar", v.rules.trim() || "Yok")))),
    ];
    const anahtarlar = Object.keys(e);
    if (anahtarlar.length) {
      ogeler.unshift(el("div", { class: "v2-form__ozet", role: "status" },
        el("p", null, el("strong", null, "Göndermeden önce " + anahtarlar.length + " eksik var:")),
        el("ul", { class: "v2-eksikler" }, ...anahtarlar.map(function (a) {
          return el("li", null, el("button", { type: "button", onclick: function () { adimaGit(ALAN_ADIMI[a] || 1).then(function () { alanHatalariGoster({ [a]: e[a] }); }); } },
            e[a] + " (" + (ALAN_ADIMI[a] || 1) + ". adım)"));
        }))));
    }
    kap.replaceChildren.apply(kap, ogeler);
    yayinlaGuncelle();
  }

  /* =========================== Yayın =========================== */
  function yayinlaGuncelle() {
    yayinla.hidden = adim !== ADIM_SAYISI;
    if (!ilan) { yayinla.textContent = "Onaya gönder"; return; }
    const a = ilan.actions;
    if (a.indexOf("submit") !== -1) yayinla.textContent = ilan.status === "rejected" ? "Yeniden onaya gönder" : "Onaya gönder";
    else if (a.indexOf("resume") !== -1) yayinla.textContent = "Kaydet ve yeniden yayınla";
    else yayinla.textContent = "Değişiklikleri kaydet";
  }

  function moderasyonNotu(m) {
    const s = $("[data-yayin-sonuc]");
    s.hidden = false;
    s.replaceChildren(
      el("h3", null, "İlanın onaya gönderildi"),
      m.reasons.length ? el("p", null, "Otomatik kontrol şunlara takıldı: " + m.reasons.join("; ") + ".") : "",
      el("p", null, "Durumu: Onay Bekliyor. BendeVar ekibi inceleyip onaylayınca ilanın kendiliğinden yayına çıkar; kararı bildirimle öğrenirsin."),
      el("p", null, el("a", { class: "v2-dugme v2-dugme--ikincil", href: "panel.html#ilanlar" }, "İlanlarıma git")));
    s.focus();
  }

  yayinla.addEventListener("click", async function () {
    const v = degerler();
    const b = bicimHatalari(v);
    if (Object.keys(b).length) { alanHatalariGoster(b); return; }
    yayinla.disabled = true;
    const sonuc = $("[data-yayin-sonuc]");
    try {
      await kaydet({ adim: 6, zorla: true, odakla: true });
      if (!ilan) return;
      const a = ilan.actions;
      const eylem = a.indexOf("submit") !== -1 ? "submit" : a.indexOf("resume") !== -1 ? "resume" : null;
      if (!eylem) {
        kayitYaz("Değişiklikler kaydedildi · " + saat());
        sonuc.hidden = false;
        sonuc.replaceChildren(el("h3", null, "Değişiklikler kaydedildi"),
          el("p", null, ilan.status === "published" ? "İlan sayfan güncellendi." : "İlanın durumu: " + ilan.statusLabel + "."),
          el("p", null, ilan.status === "published" ? el("a", { class: "v2-dugme v2-dugme--ikincil", href: "ilan.html?id=" + ilan.id }, "İlanı gör") : null,
            " ", el("a", { class: "v2-bag", href: "panel.html#ilanlar" }, "İlanlarıma dön")));
        sonuc.focus();
        return;
      }
      kayitYaz("Gönderiliyor…");
      const r = await BV.post("/api/owner/listings/" + ilanId + "/" + eylem);
      ilanGeldi(r.listing);
      try { localStorage.removeItem(yedekAnahtari()); } catch (e) {}
      if (r.moderation && r.moderation.outcome === "pending_review") {
        moderasyonNotu(r.moderation);
        kayitYaz("Onaya gönderildi.");
      } else {
        sonuc.hidden = false;
        sonuc.replaceChildren(
          window.BVKapi ? window.BVKapi.cizim("kapi") : "",
          el("h3", null, "Kapın açık, ilanın yayında"),
          el("p", null, "Kiracılar artık “" + r.listing.title + "” ilanını aramada görebilir ve talep gönderebilir. Talepleri panelinden izlersin."),
          el("p", null, el("a", { class: "v2-dugme", href: "ilan.html?id=" + r.listing.id }, "İlanı gör"), " ",
            el("a", { class: "v2-dugme v2-dugme--ikincil", href: "panel.html#ilanlar" }, "İlanlarıma git")));
        kayitYaz("Yayınlandı · " + saat());
      }
      sonuc.focus();
    } catch (hata) {
      if (hata.code === "LISTING_INCOMPLETE" && hata.fields) {
        alanHatalariGoster(hata.fields);
        kayitYaz("Gönderilmedi: eksikleri tamamla.", true);
      } else if (!hata.fields) {
        kayitYaz("Gönderilmedi: " + hata.message, true);
      }
    } finally {
      yayinla.disabled = false;
    }
  });

  /* =========================== Fotoğraflar =========================== */
  const fotoListe = $("[data-fotolar]");
  const fotoDurum = $("[data-foto-durum]");
  const fotoGirdi = $("[data-foto-girdi]");
  const yukleAlani = $("[data-yukle-alani]");

  async function taslakGerekli() {
    if (ilanId) return true;
    await kaydet({ zorla: true, adim: Math.max(adim, 1), odakla: true });
    return Boolean(ilanId);
  }

  function fotoHata(m) {
    const p = $("[data-hata-icin='images']", form);
    p.textContent = m;
    p.hidden = !m;
  }

  /** Seçilen fotoğraf sunucuya gitmeden küçük önizleme olarak görünür (dosya tarayıcıdan çıkmaz). */
  function onizle(dosya, yer) {
    if (!window.createImageBitmap) return;
    createImageBitmap(dosya, { resizeWidth: 320, imageOrientation: "from-image" }).then(function (b) {
      const t = el("canvas", { class: yer.className, width: b.width, height: b.height, "aria-hidden": "true" });
      t.getContext("2d").drawImage(b, 0, 0);
      b.close();
      if (yer.isConnected) yer.replaceWith(t);
    }).catch(function () { /* önizleme olmadan da yüklenir */ });
  }

  async function fotoYukle(dosyalar, etiket) {
    fotoHata("");
    const mevcut = ilan ? ilan.images.length : 0;
    const bos = limitler.imagesPerListing - mevcut;
    const liste = Array.from(dosyalar);
    const sorunlar = [];
    const uygun = liste.filter(function (d) {
      if (KABUL.indexOf(d.type) === -1) { sorunlar.push(d.name + ": yalnız JPEG, PNG ya da WebP."); return false; }
      if (d.size > limitler.maxImageBytes) { sorunlar.push(d.name + ": en çok " + Math.round(limitler.maxImageBytes / 1048576) + " MB."); return false; }
      return true;
    });
    if (uygun.length > bos) {
      sorunlar.push("En çok " + limitler.imagesPerListing + " fotoğraf olabilir; " + (uygun.length - bos) + " dosya eklenmedi.");
      uygun.length = Math.max(0, bos);
    }
    if (!uygun.length) { fotoHata(sorunlar.join(" ")); return; }
    try { if (!(await taslakGerekli())) return; } catch (e) { fotoHata("Önce taslak kaydedilmeli: " + e.message); return; }

    const ad = f.title.value.trim();
    for (let i = 0; i < uygun.length; i++) {
      const d = uygun[i];
      const onizleme = el("span", { class: "v2-foto__img-yer", "aria-hidden": "true" });
      const cubuk = el("progress", { class: "bve-ilerleme", max: 1, value: 0, "aria-label": d.name + " yükleniyor" });
      const yer = el("li", { class: "v2-foto v2-foto--yukleniyor" }, el("div", { class: "v2-foto__kare" }, onizleme, cubuk));
      const bosYer = fotoListe.querySelector("[data-foto-bos]");
      if (bosYer) bosYer.replaceWith(yer); else fotoListe.append(yer);
      onizle(d, onizleme);
      fotoDurum.textContent = (i + 1) + ". fotoğraf yükleniyor (" + uygun.length + " dosyadan)…";
      const fd = new FormData();
      fd.append("file", d, d.name);
      try {
        const once = new Set((ilan ? ilan.images : []).map(function (x) { return x.id; }));
        const r = await BV.yukle("/api/owner/listings/" + ilanId + "/images", fd, function (p) { cubuk.value = p; if (p === 1) cubuk.removeAttribute("value"); });
        // Adı belli bir yere eklendiyse açıklaması hazır gelir ("Akülü matkap: çalışırken")
        const yeni = r.listing.images.find(function (x) { return !once.has(x.id); });
        if (etiket && i === 0 && yeni) {
          const aciklama = (ad ? ad + ": " + etiket.toLocaleLowerCase("tr") : etiket + " fotoğrafı").slice(0, 300);
          try { await BV.patch("/api/owner/listings/" + ilanId + "/images/" + yeni.id, { alt: aciklama }); yeni.alt = aciklama; } catch (e) { /* açıklama sonra da yazılabilir */ }
        }
        ilanGeldi(r.listing);
      } catch (hata) {
        yer.remove();
        sorunlar.push(d.name + ": " + hata.message);
        if (hata.code === "IMAGE_LIMIT" || hata.code === "LISTING_LOCKED") break;
      }
    }
    fotolariCiz();
    fotoDurum.textContent = (ilan ? ilan.images.length : 0) + " fotoğraf hazır.";
    fotoHata(sorunlar.join(" "));
    fotoGirdi.value = "";
  }

  let istenenEtiket = null; // hangi boş yere basıldıysa onun adı
  fotoGirdi.addEventListener("change", function () { const e = istenenEtiket; istenenEtiket = null; if (fotoGirdi.files.length) fotoYukle(fotoGirdi.files, e); });
  fotoGirdi.addEventListener("cancel", function () { istenenEtiket = null; });
  ["dragenter", "dragover"].forEach(function (t) {
    yukleAlani.addEventListener(t, function (o) { o.preventDefault(); yukleAlani.setAttribute("data-surukle", "true"); });
  });
  ["dragleave", "drop"].forEach(function (t) {
    yukleAlani.addEventListener(t, function (o) { o.preventDefault(); yukleAlani.removeAttribute("data-surukle"); });
  });
  yukleAlani.addEventListener("drop", function (o) { if (o.dataTransfer && o.dataTransfer.files.length) fotoYukle(o.dataTransfer.files); });

  async function sirala(kimlikler, duyuru) {
    fotoDurum.textContent = "Sıra kaydediliyor…";
    try {
      await BV.put("/api/owner/listings/" + ilanId + "/images/order", { imageIds: kimlikler });
      const r = await BV.get("/api/owner/listings/" + ilanId);
      ilanGeldi(r.listing);
      fotoDurum.textContent = duyuru;
    } catch (hata) { fotoDurum.textContent = hata.message; }
  }

  /** Fotoğrafı başka bir fotoğrafın yerine koyar (sürükleyerek ya da "Kapak yap" ile). */
  function yereKoy(id, hedefId, duyuru) {
    const k = ilan.images.map(function (x) { return x.id; }), nereden = k.indexOf(id), nereye = k.indexOf(hedefId);
    if (nereden < 0 || nereye < 0 || nereden === nereye) return;
    k.splice(nereye, 0, k.splice(nereden, 1)[0]);
    sirala(k, duyuru || (nereden + 1) + ". fotoğraf " + (nereye + 1) + ". sıraya taşındı." + (nereye === 0 ? " Artık kapak fotoğrafı." : ""));
  }
  // Fareyle sürükleyerek sıralama; klavye ve dokunmatik için düğmeler aynı işi yapar
  let suruklenen = null;
  fotoListe.addEventListener("dragstart", function (o) {
    const li = o.target.closest && o.target.closest("[data-foto-id]");
    if (!li || o.target.closest("input")) return;
    suruklenen = Number(li.dataset.fotoId);
    li.classList.add("v2-foto--tasinan");
    o.dataTransfer.effectAllowed = "move";
    o.dataTransfer.setData("text/plain", String(suruklenen));
  });
  fotoListe.addEventListener("dragover", function (o) {
    if (suruklenen === null) return; // bilgisayardan sürüklenen dosyayı yükleme alanı karşılar
    const li = o.target.closest("[data-foto-id]");
    $$(".v2-foto--hedef", fotoListe).forEach(function (x) { if (x !== li) x.classList.remove("v2-foto--hedef"); });
    if (li && Number(li.dataset.fotoId) !== suruklenen) { o.preventDefault(); o.stopPropagation(); li.classList.add("v2-foto--hedef"); }
  });
  fotoListe.addEventListener("drop", function (o) {
    const li = o.target.closest("[data-foto-id]");
    if (suruklenen === null) return;
    o.preventDefault(); o.stopPropagation();
    if (li) yereKoy(suruklenen, Number(li.dataset.fotoId));
  });
  fotoListe.addEventListener("dragend", function () {
    suruklenen = null;
    $$(".v2-foto--tasinan, .v2-foto--hedef", fotoListe).forEach(function (x) { x.classList.remove("v2-foto--tasinan", "v2-foto--hedef"); });
  });

  /** Kapaktan sonra hangi fotoğrafın işe yarayacağını adıyla söyleyen boş yerler. */
  function bosYerler(g) {
    const kalan = limitler.imagesPerListing - g.length;
    if (kalan <= 0) return [];
    const oneri = window.BVIcerik.fotoOnerileri(kategoriSlug(Number(ust.value))).filter(function (o) {
      return !g.some(function (x) { return x.alt.toLocaleLowerCase("tr").indexOf(o.toLocaleLowerCase("tr")) !== -1; });
    });
    const adlar = (g.length ? [] : ["Kapak fotoğrafı"]).concat(oneri.slice(0, g.length > 3 ? 0 : 3), g.length > 3 || !oneri.length ? ["Fotoğraf ekle"] : []).slice(0, kalan);
    return adlar.map(function (ad, i) {
      const kapak = !g.length && i === 0;
      const d = el("button", { type: "button", onclick: function () { istenenEtiket = kapak || ad === "Fotoğraf ekle" ? null : ad; fotoGirdi.click(); } },
        el("span", { class: "v2-foto__arti", "aria-hidden": "true" }, "+"), el("span", null, ad), el("small", null, kapak ? "Seç ya da buraya sürükle" : "İsteğe bağlı"));
      return el("li", { class: "v2-foto v2-foto--bos" + (kapak ? " v2-foto--kapak" : ""), "data-foto-bos": "" }, d);
    });
  }

  function fotolariCiz() {
    const g = ilan ? ilan.images : [];
    const odakli = document.activeElement && document.activeElement.closest("[data-foto-id]");
    const odakId = odakli ? odakli.getAttribute("data-foto-id") : null;
    const odakEylem = document.activeElement && document.activeElement.getAttribute("data-eylem");
    fotoListe.replaceChildren.apply(fotoListe, g.map(function (r, i) {
      const altId = "foto-alt-" + r.id;
      const hata = el("p", { class: "v2-alan__hata", hidden: true });
      const girdi = el("input", { id: altId, type: "text", value: r.alt, minlength: 5, maxlength: 300, "aria-describedby": altId + "-ipucu" });
      girdi.addEventListener("change", async function () {
        const deger = girdi.value.trim();
        if (deger.length < 5) { hata.textContent = "En az 5 karakterle anlat."; hata.hidden = false; girdi.setAttribute("aria-invalid", "true"); return; }
        hata.hidden = true; girdi.removeAttribute("aria-invalid");
        try {
          await BV.patch("/api/owner/listings/" + ilanId + "/images/" + r.id, { alt: deger });
          r.alt = deger;
          fotoDurum.textContent = (i + 1) + ". fotoğrafın açıklaması kaydedildi.";
        } catch (h) { hata.textContent = h.fields ? Object.values(h.fields)[0] : h.message; hata.hidden = false; }
      });
      const tasi = function (yon) {
        const k = g.map(function (x) { return x.id; });
        const j = i + yon;
        k.splice(j, 0, k.splice(i, 1)[0]);
        sirala(k, (i + 1) + ". fotoğraf " + (j + 1) + ". sıraya taşındı." + (j === 0 ? " Artık kapak fotoğrafı." : ""));
      };
      const eylem = function (ad, kod, yol, etiket, is, ek) {
        const b = el("button", { class: "v2-foto__dugme" + (ek || ""), type: "button", "data-eylem": kod, "aria-label": etiket, onclick: is });
        b.append(window.BVE.svg(yol, { "stroke-width": "2" }));
        b.dataset.ipucu = ad;
        return b;
      };
      return el("li", { class: "v2-foto" + (i === 0 ? " v2-foto--kapak" : ""), "data-foto-id": r.id, draggable: g.length > 1 ? "true" : null },
        el("div", { class: "v2-foto__kare" },
          el("img", { src: i === 0 ? r.src : r.thumb, alt: r.alt, width: r.width || 640, height: r.height || 480 }),
          i === 0 ? el("span", { class: "v2-foto__kapak" }, "Kapak fotoğrafı")
            : el("button", { class: "v2-foto__kapak v2-foto__kapak--yap", type: "button", "data-eylem": "kapak", "aria-label": (i + 1) + ". fotoğrafı kapak yap", onclick: function () {
              yereKoy(r.id, g[0].id, (i + 1) + ". fotoğraf artık kapak fotoğrafı.");
            } }, "Kapak yap"),
          el("div", { class: "v2-foto__eylem" },
            i > 0 ? eylem("Öne al", "once", "M15 5l-7 7 7 7", (i + 1) + ". fotoğrafı öne al", function () { tasi(-1); }) : null,
            i < g.length - 1 ? eylem("Geriye al", "sonra", "M9 5l7 7-7 7", (i + 1) + ". fotoğrafı geriye al", function () { tasi(1); }) : null,
            eylem("Kaldır", "kaldir", "M6 6l12 12M18 6L6 18", (i + 1) + ". fotoğrafı kaldır", async function (o) {
              const b = o.currentTarget;
              b.disabled = true;
              try {
                await BV.del("/api/owner/listings/" + ilanId + "/images/" + r.id);
                const y = await BV.get("/api/owner/listings/" + ilanId);
                ilanGeldi(y.listing);
                fotoDurum.textContent = "Fotoğraf kaldırıldı.";
                const ilkBos = fotoListe.querySelector("[data-foto-bos] button");
                if (ilkBos) ilkBos.focus();
              } catch (h) { fotoDurum.textContent = h.message; b.disabled = false; }
            }, " v2-foto__dugme--sil"))),
        el("div", { class: "v2-foto__yazi" },
          el("label", { for: altId }, "Fotoğrafta ne görünüyor?"),
          girdi,
          el("p", { class: "v2-gizli", id: altId + "-ipucu" }, "Görmeyen kullanıcılar için. Örnek: Matkap, iki batarya ve şarj aleti masada."),
          hata));
    }).concat(bosYerler(g)));
    if (odakId) {
      const geriOdak = fotoListe.querySelector("[data-foto-id='" + odakId + "'] [data-eylem='" + odakEylem + "']") ||
        fotoListe.querySelector("[data-foto-id='" + odakId + "'] button");
      if (geriOdak) geriOdak.focus();
    }
    const doldu = g.length >= limitler.imagesPerListing;
    fotoGirdi.disabled = doldu;
    if (doldu) fotoDurum.textContent = "Fotoğraf sınırı doldu (" + limitler.imagesPerListing + ").";
  }

  /* =========================== Bölge ve adres =========================== */
  function bolgeleriDoldur() {
    const sec = $("#ilan-bolge");
    const gruplar = new Map();
    bolgeler.forEach(function (b) {
      if (!gruplar.has(b.district)) gruplar.set(b.district, []);
      gruplar.get(b.district).push(b);
    });
    sec.replaceChildren(el("option", { value: "" }, "Semt seç"));
    gruplar.forEach(function (liste, ilce) {
      sec.append(el("optgroup", { label: ilce }, ...liste.map(function (b) {
        return el("option", { value: b.slug }, b.neighborhood ? b.neighborhood : "Tüm " + ilce);
      })));
    });
  }
  function adresleriDoldur(secili) {
    const sec = $("#ilan-adres");
    sec.replaceChildren(el("option", { value: "" }, adresler.length ? "Adres seç" : "Kayıtlı adres yok; aşağıdan ekle"));
    adresler.forEach(function (a) { sec.append(el("option", { value: a.id }, a.label + " — " + [a.neighborhood, a.district].filter(Boolean).join(", "))); });
    if (secili) sec.value = String(secili);
    if (!adresler.length) $("[data-yeni-adres]").open = true;
  }
  $("[data-adres-kaydet]").addEventListener("click", async function (o) {
    const d = o.currentTarget;
    const kap = $("[data-adres-form]");
    const durum = $("[data-adres-durum]");
    const govde = {};
    $$("[data-adres]", kap).forEach(function (g) { govde[g.getAttribute("data-adres")] = g.value.trim() || null; });
    const h = {};
    if (!govde.label) h.label = "Adrese bir ad ver (ör. Ev).";
    if (!govde.line1 || govde.line1.length < 3) h.line1 = "Açık adresi yaz.";
    if (!govde.neighborhood || govde.neighborhood.length < 2) h.neighborhood = "Mahalleyi yaz.";
    if (!govde.district || govde.district.length < 2) h.district = "İlçeyi yaz.";
    if (!govde.city || govde.city.length < 2) h.city = "İli yaz.";
    if (govde.postalCode && !/^\d{5}$/.test(govde.postalCode)) h.postalCode = "Posta kodu 5 rakam olmalı.";
    const goster = function (hh) {
      $$("[data-adres-hata]", kap).forEach(function (p) {
        const a = p.getAttribute("data-adres-hata");
        p.textContent = hh[a] || "";
        p.hidden = !hh[a];
        const g = $("[data-adres='" + a + "']", kap);
        if (hh[a]) g.setAttribute("aria-invalid", "true"); else g.removeAttribute("aria-invalid");
      });
      const ilk = Object.keys(hh)[0];
      if (ilk) $("[data-adres='" + ilk + "']", kap).focus();
    };
    goster(h);
    if (Object.keys(h).length) return;
    d.disabled = true;
    durum.textContent = "Kaydediliyor…";
    try {
      const r = await BV.post("/api/me/addresses", govde);
      adresler.push(r.address);
      adresleriDoldur(r.address.id);
      kirlet("pickupAddressId");
      $$("[data-adres]", kap).forEach(function (g) { if (g.getAttribute("data-adres") !== "city") g.value = ""; });
      $("[data-yeni-adres]").open = false;
      durum.textContent = "";
      $("#ilan-adres").focus();
      kayitYaz("Adres eklendi ve seçildi.");
    } catch (hata) {
      durum.textContent = hata.fields ? "" : hata.message;
      if (hata.fields) goster(hata.fields);
    } finally { d.disabled = false; }
  });

  /* =========================== Takvim =========================== */
  const takvimYonetici = BV.takvimKur({
    takvim: $("[data-sihirbaz-takvim]"),
    liste: $("[data-bloklar]"),
    form: $("[data-blok-form]"),
    durum: $("[data-blok-durum]"),
    ilanId: function () { return ilanId; },
    once: async function () { if (!(await taslakGerekli())) throw new Error("Önce taslak kaydedilmeli."); },
    guncellendi: function (l) { ilan = l; },
  });

  /* =========================== Sunucudan gelen ilan =========================== */
  function ilanGeldi(l) {
    ilan = l;
    const baslik = $("[data-sihirbaz-baslik]");
    const durumKap = $("[data-ilan-durum-kap]");
    if (l.status !== "draft" || l.publishedAt) {
      baslik.textContent = "İlanı düzenle";
      $("[data-sihirbaz-alt]").textContent = "Değişiklikler adım değiştirdiğinde ya da son adımda “Değişiklikleri kaydet” ile kaydedilir.";
    } else {
      baslik.textContent = l.title ? "Taslak: " + l.title : "Eşyanı kiraya ver";
    }
    durumKap.hidden = false;
    durumKap.replaceChildren(BV.rozet(l.status, l.statusLabel));
    $("[data-yayinda-not]").hidden = l.status !== "published";
    fotolariCiz();
    ekipman.ciz(l);
    kartCiz();
    tahminCiz();
    railGuncelle();
    yayinlaGuncelle();
    if (adim === 5) takvimYonetici.ciz(l);
    if (adim === 6) sonOnizleme();
  }

  function sunucudanFormaDegerler(l) {
    return {
      categoryId: l.categoryId, title: l.title, brand: l.brand, model: l.model, description: l.description, condition: l.condition, ageBand: l.ageBand,
      dailyPriceKurus: l.dailyPriceKurus, itemValueKurus: l.itemValueKurus, depositKurus: l.depositKurus, minDays: l.minDays, maxDays: l.maxDays,
      areaSlug: l.areaSlug, deliveryPickup: l.deliveryPickup, deliveryByOwner: l.deliveryByOwner, deliveryRadiusKm: l.deliveryRadiusKm,
      pickupAddressId: l.pickupAddressId, rules: l.rules,
    };
  }

  /** Bu tarayıcıda bekleyen (kaydedilememiş) değişiklikleri geri getirir. */
  function yedegiUygula() {
    let y = null;
    try { y = JSON.parse(localStorage.getItem(yedekAnahtari()) || "null"); } catch (e) { y = null; }
    if (!y || !y.alanlar || !Object.keys(y.alanlar).length) return false;
    // Bir günden eski yedek kullanılmaz
    if (Date.now() - y.zaman > 86400000) { try { localStorage.removeItem(yedekAnahtari()); } catch (e) {} return false; }
    if (y.alanlar.pickupAddressId && !adresler.some(function (a) { return a.id === y.alanlar.pickupAddressId; })) delete y.alanlar.pickupAddressId;
    formuDoldur(y.alanlar);
    if (y.ham) {
      if ("dailyPriceKurus" in y.alanlar && y.ham.dailyPrice !== undefined) f.dailyPrice.value = y.ham.dailyPrice;
      if ("itemValueKurus" in y.alanlar && y.ham.itemValue !== undefined) f.itemValue.value = y.ham.itemValue;
      if ("depositKurus" in y.alanlar && y.ham.deposit !== undefined) f.deposit.value = y.ham.deposit;
    }
    Object.keys(y.alanlar).forEach(function (a) { kirli.add(a); });
    $("[data-geri-yuklendi]").hidden = false;
    return y.adim || null;
  }

  /* =========================== Başlangıç =========================== */
  BV.oturum().then(async function (o) {
    if (!o) { $("[data-api-yok]").hidden = false; return; }
    if (!o.authenticated) {
      const g = $("[data-giris-gerek]");
      g.hidden = false;
      $("[data-giris-bag]", g).href = "giris.html?donus=" + encodeURIComponent("kirala.html" + location.search);
      return;
    }
    kisiId = o.user.id;
    ["bv-ilan-yedek:yeni", "bv-ilan-yedek:" + ilanId].forEach(function (a) { try { localStorage.removeItem(a); } catch (e) { /* kapalı */ } }); // kime ait olduğu bilinmeyen eski biçim
    try {
      const [k, b, a, li, il] = await Promise.all([
        BV.get("/api/categories"),
        BV.get("/api/areas"),
        BV.get("/api/me/addresses"),
        BV.get("/api/owner/limits"),
        ilanId ? BV.get("/api/owner/listings/" + ilanId) : Promise.resolve(null),
      ]);
      kategoriler = k.categories;
      bolgeler = b.areas;
      adresler = a.addresses;
      limitler = li;
      kategoriler.filter(function (x) { return !x.parentId && !x.previous; }).forEach(function (x) { ust.append(el("option", { value: x.id }, x.name)); });
      bolgeleriDoldur();
      adresleriDoldur(null);
      if (il) {
        if (!il.listing.canEdit) {
          kilitle(il.listing.status === "archived"
            ? "Bu ilan arşivde. Düzenlemek için panelinden “Taslağa geri al” de."
            : "İlanın durumu: " + il.listing.statusLabel + ". " + (il.listing.statusReason || "Bu durumdaki ilan düzenlenemez."));
          return;
        }
        formuDoldur(sunucudanFormaDegerler(il.listing));
        ilanGeldi(il.listing);
      } else {
        formuDoldur({ minDays: 1, maxDays: 30, deliveryPickup: true, deliveryByOwner: false, depositKurus: 0 });
      }
      const yedekAdim = yedegiUygula();
      sihirbaz.hidden = false;
      kategoriDegisti();
      fotolariCiz();
      const istenen = Number(sorgu.get("adim")) || yedekAdim || (il ? Math.min(il.listing.wizardStep, 6) : 1);
      await adimaGit(istenen, { kaydetme: true, odak: false });
      canliGuncelle();
      if (kirli.size) { kayitYaz("Geri yüklenen değişiklikler kaydediliyor…"); kaydet().catch(function () {}); }
      else if (il) kayitYaz("Son kayıt: " + BV.gun(il.listing.updatedAt, true));
    } catch (hata) {
      if (hata.status === 404) { $("[data-ilan-yok]").hidden = false; return; }
      $("[data-api-yok]").hidden = false;
    }
  });
})();
