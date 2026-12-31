/* =====================================================================
   BendeVar 2.0 — Eşya sahibi paneli (panel.js) · P07
   ---------------------------------------------------------------------
   Bölümler #özet, #bildirimler, #ilanlar, #talepler, #takvim, #teslim, #kazanc.
   Veri: /api/owner/summary, /listings, /requests, /handovers, /earnings.
   - İlan eylemleri sunucunun döndürdüğü "actions" listesinden çizilir;
     sunucunun izin vermediği düğme gösterilmez, sunucu yine de denetler.
   - Kazançlar hak ediş kayıtlarından gelir (P09). Ödeme TEST simülasyonu: aktarılan para gerçek değildir.
   ===================================================================== */
(function () {
  "use strict";

  const BV = window.BV;
  const kok = document.querySelector("[data-calisma]");
  if (!BV || !kok) return;
  const el = BV.el;

  /* ---------- Bölüm gezintisi ---------- */
  const bolumler = Array.from(document.querySelectorAll("[data-bolum]"));
  const baglar = Array.from(document.querySelectorAll("[data-bolum-bag]"));
  const yukleyiciler = {};
  const yuklendi = {};
  function bolumAc(id, odakla) {
    if (!bolumler.some(function (b) { return b.id === id; })) id = bolumler[0].id;
    bolumler.forEach(function (b) { b.hidden = b.id !== id; });
    baglar.forEach(function (a) {
      if (a.getAttribute("data-bolum-bag") === id) {
        a.setAttribute("aria-current", "true");
        // Dar ekranda bölümler yatay şerittir: etkin bölüm görünür kalsın (sayfa dikey kaymaz)
        const serit = a.closest(".v2-bolumler");
        if (serit && serit.scrollWidth > serit.clientWidth) serit.scrollLeft = a.offsetLeft - (serit.clientWidth - a.offsetWidth) / 2;
      }
      else a.removeAttribute("aria-current");
    });
    if (id === "bildirimler" && yuklendi[id]) yukleyiciler[id](); // yeniden açılınca güncel liste
    if (yukleyiciler[id] && !yuklendi[id]) { yuklendi[id] = true; yukleyiciler[id](); }
    bildirimler.bolumAcildi(id); // İlanlarım ve Talepler sayıları açılınca kalkar
    if (odakla) document.getElementById(id).focus();
  }
  window.addEventListener("hashchange", function () { bolumAc(location.hash.slice(1), true); });

  BV.baglamBagla();

  BV.oturum().then(function (o) {
    if (!o) { document.querySelector("[data-api-yok]").hidden = false; return; }
    if (!o.authenticated) {
      const g = document.querySelector("[data-giris-gerek]");
      g.hidden = false;
      g.querySelector("[data-giris-bag]").href = "giris.html?donus=" + encodeURIComponent("panel.html" + location.hash);
      return;
    }
    kok.hidden = false;
    bolumAc(location.hash.slice(1) || "ozet", false);
    bildirimler.guncelle();
    BV.canli(bildirimler.guncelle);
  });

  function bos(baslik, metin, bag, cizim) {
    return el("div", { class: "v2-bos" }, window.BVKapi ? window.BVKapi.cizim(cizim || "anahtar") : null, el("h3", null, baslik), el("p", null, metin), bag || null);
  }
  function hataKutusu(kap, hata, tekrar) {
    kap.replaceChildren(el("div", { class: "v2-bos" },
      el("p", { class: "v2-durum v2-durum--hata" }, hata.message),
      el("button", { class: "v2-mini", type: "button", onclick: tekrar }, "Yeniden dene")));
  }
  function yuzde(bp) { return String(bp / 100).replace(".", ","); }

  /* ---------- Onay penceresi ---------- */
  const pencere = document.querySelector("[data-onay-pencere]");
  function onayla(baslik, metin, evet) {
    return new Promise(function (coz) {
      pencere.querySelector("[data-onay-baslik]").textContent = baslik;
      pencere.querySelector("[data-onay-metin]").textContent = metin;
      pencere.querySelector("[data-onay-evet]").textContent = evet;
      pencere.returnValue = "";
      pencere.addEventListener("close", function kapat() {
        pencere.removeEventListener("close", kapat);
        coz(pencere.returnValue === "evet");
      });
      pencere.showModal();
    });
  }

  /* =========================== Bildirimler ===========================
     İlanlara gelen talepler ve ilan kararları; kiralayan bildirimleri Hesabım'dadır (js/bildirimler.js). */
  const bildirimler = BVBildirim.kur({ rol: "owner", kok: kok, bos: bos, hataKutusu: hataKutusu,
    bosMetin: "İlanına talep geldiğinde ya da ilanının durumu değiştiğinde burada görürsün.",
    // Menüdeki sayılar okunmamış bildirimlerdir: toplam ilan ve bekleyen talep Özet'te yazar
    bolumler: [
      { id: "ilanlar", tur: "listing.", rozet: document.querySelector("[data-sayi='ilan']") },
      { id: "talepler", tur: "rental.requested", rozet: document.querySelector("[data-sayi='talep']") },
    ],
    yenile: function (id) { yukleyiciler[id](); } });
  yukleyiciler.bildirimler = bildirimler.yukle;

  /* =========================== Özet =========================== */
  const ozetKap = document.querySelector("[data-ozet]");
  yukleyiciler.ozet = async function ozetYukle() {
    try {
      const [s, k] = await Promise.all([BV.get("/api/owner/summary"), BV.get("/api/owner/earnings")]);
      const toplam = Object.values(s.listings).reduce(function (t, n) { return t + n; }, 0);
      if (!toplam) {
        ozetKap.replaceChildren(bos("Henüz ilanın yok",
          "İlk ilanını altı kısa adımda hazırla. Taslağın her adımda kaydedilir; hazır olduğunda yayınlarsın.",
          el("a", { class: "v2-dugme", href: "kirala.html" }, "İlk ilanını ver")));
        return;
      }
      const sayi = function (ad, n, bag) {
        return el("div", { "data-sifir": n ? null : "" }, el("dt", null, bag ? el("a", { href: bag }, ad) : ad), el("dd", null, String(n)));
      };
      const L = s.listings;
      const tahmini = k.groups.upcoming.ownerEarningKurus + k.groups.completed.ownerEarningKurus;
      ozetKap.replaceChildren(el("dl", { class: "v2-sayilar" },
        sayi("Yayında", L.published || 0, "#ilanlar"),
        sayi("Taslak", L.draft || 0, "#ilanlar"),
        sayi("Onay Bekliyor", L.pending_review || 0, "#ilanlar"),
        sayi("Bekleyen talep", s.pendingRequests, "#talepler"),
        sayi("Onaylı, kesin ya da süren kiralama", s.activeRentals, "#teslim"),
        el("div", { "data-sifir": tahmini ? null : "" }, el("dt", null, el("a", { href: "#kazanc" }, "Tahmini kazanç (kesinleşen ve tamamlanan)")),
          el("dd", null, BV.para(tahmini),
            k.groups.disputed && k.groups.disputed.count ? el("span", { class: "v2-tablo__ek" }, "Ayrıca " + BV.para(k.groups.disputed.ownerEarningKurus) + " uyuşmazlık nedeniyle beklemede") : null))));
      if (L.rejected || L.suspended) {
        ozetKap.append(el("div", { class: "v2-not v2-not--uyari" }, el("p", null,
          el("strong", null, "Dikkat isteyen ilan var. "),
          "Reddedilen ya da askıya alınan ilanının gerekçesi ", el("a", { href: "#ilanlar" }, "İlanlarım"), " bölümünde yazıyor.")));
      }
    } catch (hata) {
      hataKutusu(ozetKap, hata, ozetYukle);
    }
  };

  /* =========================== İlanlarım =========================== */
  const ilanKap = document.querySelector("[data-ilanlar]");
  const suzgecKap = document.querySelector("[data-suzgec]");
  const eylemDurum = document.querySelector("[data-eylem-durum]");
  let ilanlar = [];
  let suzgec = "hepsi";

  const EYLEM = {
    submit: { ad: "Onaya gönder", ana: true },
    resume: { ad: "Yeniden yayınla", ana: true },
    pause: { ad: "Duraklat" },
    withdraw: { ad: "İncelemeden çek", onay: ["İncelemeden çekilsin mi?", "İlan taslağa döner ve aramada görünmez. Düzenleyip yeniden yayınlayabilirsin.", "İncelemeden çek"] },
    archive: { ad: "Arşivle", onay: ["İlan arşivlensin mi?", "Arşivdeki ilan aramada ve ilan sayfasında görünmez. İstediğin zaman taslağa geri alabilirsin.", "Arşivle"] },
    restore: { ad: "Taslağa geri al" },
    delete: { ad: "Sil", tehlike: true, onay: ["Taslak silinsin mi?", "Taslak ve fotoğrafları kalıcı olarak silinir. Bu geri alınamaz.", "Kalıcı olarak sil"] },
  };
  const SIRA = ["submit", "resume", "pause", "withdraw", "restore", "archive", "delete"];

  async function eylemYap(ilan, ad, dugme) {
    const e = EYLEM[ad];
    if (e.onay && !(await onayla(e.onay[0], "“" + (ilan.title || "Adsız taslak") + "”. " + e.onay[1], e.onay[2]))) return;
    dugme.disabled = true;
    eylemDurum.classList.remove("v2-durum--hata");
    eylemDurum.textContent = "İşleniyor…";
    try {
      const ad2 = ilan.title || "Adsız taslak";
      if (ad === "delete") {
        await BV.del("/api/owner/listings/" + ilan.id);
        eylemDurum.textContent = "“" + ad2 + "” silindi.";
      } else {
        const r = await BV.post("/api/owner/listings/" + ilan.id + "/" + ad);
        if (r.moderation && r.moderation.outcome === "pending_review") {
          eylemDurum.textContent = "“" + ad2 + "” onaya gönderildi." + (r.moderation.reasons.length ? " Otomatik kontrol şunlara takıldı: " + r.moderation.reasons.join("; ") + "." : "") + " Ekip onaylayınca yayına çıkar.";
        } else {
          eylemDurum.textContent = "“" + ad2 + "” artık " + r.listing.statusLabel.toLocaleLowerCase("tr-TR") + ".";
        }
      }
      await ilanYukle();
      bildirimler.guncelle();
      yuklendi.ozet = false;
      yuklendi.takvim = false;
    } catch (hata) {
      eylemDurum.classList.add("v2-durum--hata");
      if (hata.code === "LISTING_INCOMPLETE") {
        eylemDurum.textContent = "Yayınlamadan önce eksikleri tamamla: " + Object.values(hata.fields || {}).join(" ");
      } else {
        eylemDurum.textContent = hata.message;
      }
      dugme.disabled = false;
    }
  }

  function ilanSatiri(i) {
    const eylemler = el("div", { class: "v2-ilan-satir__eylem" });
    if (i.canEdit) {
      eylemler.append(el("a", { class: "v2-mini", href: "kirala.html?ilan=" + i.id }, i.status === "draft" ? "Devam et" : "Düzenle"));
    }
    if (i.status === "published") eylemler.append(el("a", { class: "v2-mini", href: "ilan.html?id=" + i.id }, "Görüntüle"));
    SIRA.forEach(function (ad) {
      if (i.actions.indexOf(ad) === -1) return;
      // Eksik taslağı listeden yayınlamaya çalışmak yerine sihirbaza gönder
      if (ad === "submit" && i.missingCount) return;
      const e = EYLEM[ad];
      eylemler.append(el("button", {
        class: "v2-mini" + (e.ana ? " v2-mini--ana" : "") + (e.tehlike ? " v2-mini--tehlike" : ""),
        type: "button",
        "aria-label": e.ad + ": " + (i.title || "Adsız taslak"),
        onclick: function (olay) { eylemYap(i, ad, olay.currentTarget); },
      }, ad === "submit" && i.status === "rejected" ? "Yeniden gönder" : e.ad));
    });

    const meta = [];
    if (i.category) meta.push(i.category);
    if (i.dailyPriceKurus) meta.push(BV.para(i.dailyPriceKurus) + " / gün");
    if (i.areaLabel) meta.push(i.areaLabel);
    meta.push(i.imageCount + " fotoğraf");
    if (i.status === "published" && !i.inExplore) meta.push("Keşfet'te listelenmiyor");
    const ek = [];
    if (i.pendingRequests) ek.push(el("a", { href: "#talepler" }, i.pendingRequests + " bekleyen talep"));
    if (i.activeRentals) ek.push(i.activeRentals + " onaylı kiralama");

    return el("li", { class: "v2-ilan-satir" },
      el("div", { class: "v2-ilan-satir__gorsel" }, i.cover ? el("img", { src: i.cover.src, alt: "", width: 160, height: 120, loading: "lazy", decoding: "async" }) : el("span", null, "Fotoğraf yok")),
      el("div", { class: "v2-ilan-satir__govde" },
        el("div", { class: "v2-ilan-satir__ust" }, BV.rozet(i.status, i.statusLabel)),
        el("h3", null, i.title || "Adsız taslak"),
        el("p", { class: "v2-ilan-satir__meta" }, meta.join(" · ")),
        ek.length ? el("p", { class: "v2-ilan-satir__meta" }, ek[0], ek[1] ? " · " : null, ek[1] || null) : null,
        i.status === "draft" && i.missingCount
          ? el("p", { class: "v2-ilan-satir__meta" }, "Yayın için " + i.missingCount + " eksik var · Son düzenleme " + BV.gun(i.updatedAt, true))
          : el("p", { class: "v2-ilan-satir__meta" }, "Son düzenleme " + BV.gun(i.updatedAt, true)),
        i.statusReason ? el("p", { class: "v2-ilan-satir__gerekce" }, el("strong", null, i.status === "pending_review" ? "Not: " : i.needsChanges ? "İstenen düzeltme: " : "Gerekçe: "), i.statusReason) : null,
        i.needsChanges ? el("p", { class: "v2-ilan-satir__meta" }, "Düzenleyip yeniden gönderebilirsin.") : null,
        i.status === "pending_review" ? el("p", { class: "v2-ilan-satir__meta" }, "İlanın inceleniyor. Onaylanana kadar yalnız sen görürsün; karar bildirimle gelir.") : null),
      eylemler);
  }

  const SUZGEC = [
    ["hepsi", "Tümü", null],
    ["published", "Yayında", ["published"]],
    ["draft", "Taslak", ["draft"]],
    ["pending_review", "Onay Bekliyor", ["pending_review"]],
    ["changes_requested", "Düzeltme Bekliyor", ["changes_requested"]],
    ["paused", "Duraklatıldı", ["paused"]],
    ["rejected", "Reddedildi / askıda", ["rejected", "suspended"]],
    ["archived", "Arşivlendi", ["archived", "removed"]],
  ];
  const suzgecDurumu = function (i) { return i.needsChanges ? "changes_requested" : i.status; };
  function ilanCiz() {
    suzgecKap.replaceChildren.apply(suzgecKap, SUZGEC.map(function (s) {
      const n = s[2] ? ilanlar.filter(function (i) { return s[2].indexOf(suzgecDurumu(i)) !== -1; }).length : ilanlar.length;
      if (!n && s[0] !== "hepsi" && suzgec !== s[0]) return null;
      return el("li", null, el("button", {
        type: "button", "aria-pressed": String(suzgec === s[0]),
        onclick: function () { suzgec = s[0]; ilanCiz(); },
      }, s[1] + " (" + n + ")"));
    }).filter(Boolean));
    const secim = SUZGEC.find(function (s) { return s[0] === suzgec; })[2];
    const gorunen = secim ? ilanlar.filter(function (i) { return secim.indexOf(suzgecDurumu(i)) !== -1; }) : ilanlar;
    if (!ilanlar.length) {
      ilanKap.replaceChildren(bos("Henüz ilanın yok", "Evde duran bir eşyayı altı adımda ilana dönüştür.",
        el("a", { class: "v2-dugme", href: "kirala.html" }, "İlk ilanını ver")));
      return;
    }
    if (!gorunen.length) {
      ilanKap.replaceChildren(bos("Bu durumda ilan yok", "Başka bir süzgeç seç."));
      return;
    }
    ilanKap.replaceChildren(el("ul", { class: "v2-satirlar" }, ...gorunen.map(ilanSatiri)));
  }
  async function ilanYukle() {
    try {
      const r = await BV.get("/api/owner/listings");
      ilanlar = r.listings;
      ilanCiz();
    } catch (hata) {
      hataKutusu(ilanKap, hata, ilanYukle);
    }
  }
  yukleyiciler.ilanlar = ilanYukle;

  /* =========================== Talepler =========================== */
  const saatBicim = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });
  const talepKap = document.querySelector("[data-talepler]");
  function kiralamaTablosu(satirlar, baslik) {
    const govde = el("tbody");
    satirlar.forEach(function (r) {
      const yanitla = r.actions.indexOf("approve") !== -1;
      // Birincil düğme yalnız sahibi bekleyen adımda: teslim ya da (iade günü geldiyse / kiracı onayladıysa) iade.
      // İptal, kanıt, hasar gibi isteğe bağlı eylemler "Aç" ile kalır.
      const adim = r.actions.indexOf("confirmHandover") !== -1 ||
        (r.actions.indexOf("confirmReturn") !== -1 && (BV.bugun() >= r.end || Boolean(r.return && r.return.renterConfirmedAt)));
      const ek = r.status === "pending" && r.responseDueAt ? "Son yanıt " + saatBicim.format(new Date(r.responseDueAt))
        : r.status === "approved" && r.holdExpiresAt ? "Ödeme bekleniyor · " + saatBicim.format(new Date(r.holdExpiresAt)) + "'e kadar"
          : r.disputeStatus === "open" ? "Sorun bildirimi açık" : r.late ? "İade gecikti" : null;
      govde.append(el("tr", null,
        el("td", null, el("a", { href: "kiralama.html?id=" + r.id }, r.listing.title)),
        el("td", null, r.renterName),
        el("td", null, BV.gun(r.start, true) + " – " + BV.gun(r.end, true), el("span", { class: "v2-tablo__ek" }, r.days + " gün")),
        el("td", { class: "v2-sayi" }, BV.para(r.totalKurus)),
        el("td", { class: "v2-sayi" }, BV.para(r.ownerEarningKurus)),
        // Durum ve eylem aynı hücrede: dar tabloda asıl düğme kaydırmanın arkasında kalmasın
        el("td", { class: "v2-tablo__durum" }, BV.asamaRozeti(r), ek ? el("span", { class: "v2-tablo__ek" }, ek) : null,
          el("a", { class: "v2-mini" + (yanitla || adim ? " v2-mini--ana" : ""), href: "kiralama.html?id=" + r.id,
            "aria-label": (yanitla ? "Yanıtla: " : adim ? "Adımı tamamla: " : "Aç: ") + r.listing.title + ", " + r.renterName }, yanitla ? "Yanıtla" : adim ? "Adımı tamamla" : "Aç"))));
    });
    return el("div", { class: "v2-tablo-kap" }, el("table", { class: "v2-tablo" },
      el("caption", { class: "v2-gizli" }, baslik),
      el("thead", null, el("tr", null,
        el("th", { scope: "col" }, "İlan"), el("th", { scope: "col" }, "Kiracı"), el("th", { scope: "col" }, "Tarihler"),
        el("th", { scope: "col", class: "v2-sayi" }, "Kiracının ödeyeceği"),
        el("th", { scope: "col", class: "v2-sayi" }, "Tahmini payın"), el("th", { scope: "col" }, "Durum"))),
      govde));
  }
  let talepIzi = null;
  // Durum başka yerde (kiracı, BendeVar ekibi) değiştiyse açık liste kendiliğinden yenilenir
  BV.canli(async function () {
    if (talepIzi === null || location.hash !== "#talepler" || document.querySelector("dialog[open]")) return;
    if (BV.kiraOzeti((await BV.get("/api/owner/requests")).requests) !== talepIzi) await yukleyiciler.talepler();
  });
  yukleyiciler.talepler = async function talepYukle() {
    try {
      const r = await BV.get("/api/owner/requests");
      talepIzi = BV.kiraOzeti(r.requests);
      if (!r.requests.length) {
        talepKap.replaceChildren(bos("Henüz talep yok", "Yayındaki ilanlarına kiralama talebi geldiğinde burada listelenir."));
        return;
      }
      talepKap.replaceChildren(kiralamaTablosu(r.requests, "Gelen kiralama talepleri"));
    } catch (hata) {
      hataKutusu(talepKap, hata, talepYukle);
    }
  };

  /* =========================== Takvim =========================== */
  const takvimSecim = document.querySelector("[data-takvim-ilan]");
  const takvimKap = document.querySelector("[data-takvim]");
  let takvimIlanId = null;
  const yonetici = (function () {
    const tak = el("div", { class: "v2-takvim-kap" });
    const liste = el("ul", { class: "v2-satirlar" });
    const durum = el("p", { class: "v2-durum", role: "status" });
    const form = el("div", { class: "v2-blok-form" },
      el("div", { class: "v2-alan" }, el("label", { for: "pnl-bas" }, "İlk kapalı gün"), el("input", { id: "pnl-bas", type: "date", "data-blok": "start" })),
      el("div", { class: "v2-alan" }, el("label", { for: "pnl-son" }, "Son kapalı gün"), el("input", { id: "pnl-son", type: "date", "data-blok": "last" })),
      el("div", { class: "v2-alan" }, el("label", { for: "pnl-neden" }, "Neden"),
        el("select", { id: "pnl-neden", "data-blok": "reason" }, el("option", { value: "owner_block" }, "Bu tarihler arasında kiralamaya müsait değil."), el("option", { value: "maintenance" }, "Bakım / onarım"))),
      el("div", { class: "v2-alan" }, el("label", { for: "pnl-not" }, "Not (yalnız sen)"), el("input", { id: "pnl-not", type: "text", maxlength: 200, "data-blok": "note" })),
      el("button", { class: "v2-mini v2-mini--ana", type: "button", "data-blok-ekle": true }, "Günleri kapat"));
    const lejant = el("ul", { class: "v2-lejant", "aria-label": "Takvim gösterimi" },
      el("li", null, el("i", { "data-tur": "secili", "aria-hidden": "true" }), "Seçtiğin gün"),
      el("li", null, el("i", { "data-tur": "kapali", "aria-hidden": "true" }), "Kapattığın gün"),
      el("li", null, el("i", { "data-tur": "kirada", "aria-hidden": "true" }), "Onaylı kiralama"),
      el("li", null, el("i", { "data-tur": "talep", "aria-hidden": "true" }), "Bekleyen talep (takvimi kapatmaz)"));
    const kap = el("div", { class: "v2-kutu" }, lejant, tak, el("h3", null, "Günleri kapat"), form, durum, el("h3", null, "Kapalı aralıklar"), el("p", { class: "v2-alan__ipucu" }, "Belirlediğiniz tarih aralığında ürününüz kiralama taleplerine kapalı olacaktır."), liste);
    const y = BV.takvimKur({ takvim: tak, liste: liste, form: form, durum: durum, ilanId: function () { return takvimIlanId; } });
    y.kap = kap;
    return y;
  })();
  async function takvimIlanYukle() {
    if (!takvimIlanId) return;
    takvimKap.replaceChildren(el("p", { class: "v2-durum" }, "Yükleniyor…"));
    try {
      const r = await BV.get("/api/owner/listings/" + takvimIlanId);
      yonetici.ciz(r.listing);
      takvimKap.replaceChildren(yonetici.kap);
    } catch (hata) {
      hataKutusu(takvimKap, hata, takvimIlanYukle);
    }
  }
  takvimSecim.addEventListener("change", function () { takvimIlanId = Number(takvimSecim.value) || null; takvimIlanYukle(); });
  yukleyiciler.takvim = async function takvimYukle() {
    try {
      const r = await BV.get("/api/owner/listings");
      const uygun = r.listings.filter(function (i) { return ["archived", "suspended", "removed"].indexOf(i.status) === -1; });
      if (!uygun.length) {
        document.querySelector("[data-takvim-secim-kap]").hidden = true;
        takvimKap.replaceChildren(bos("Takvimi olan ilan yok", "Bir ilan oluşturduğunda müsait olmadığın günleri buradan kapatırsın.",
          el("a", { class: "v2-dugme v2-dugme--ikincil", href: "kirala.html" }, "Yeni ilan ver")));
        return;
      }
      document.querySelector("[data-takvim-secim-kap]").hidden = false;
      takvimSecim.replaceChildren.apply(takvimSecim, uygun.map(function (i) {
        return el("option", { value: i.id }, (i.title || "Adsız taslak") + " (" + i.statusLabel + ")");
      }));
      if (!uygun.some(function (i) { return i.id === takvimIlanId; })) takvimIlanId = uygun[0].id;
      takvimSecim.value = String(takvimIlanId);
      takvimIlanYukle();
    } catch (hata) {
      hataKutusu(takvimKap, hata, takvimYukle);
    }
  };

  /* =========================== Teslim ve iade =========================== */
  const teslimKap = document.querySelector("[data-teslim]");
  yukleyiciler.teslim = async function teslimYukle() {
    try {
      const r = await BV.get("/api/owner/handovers");
      if (!r.items.length) {
        teslimKap.replaceChildren(bos("Yaklaşan teslim ya da iade yok", "Kesinleşmiş bir kiralama olduğunda teslim ve iade günleri burada sıralanır."));
        return;
      }
      teslimKap.replaceChildren(el("ul", { class: "v2-satirlar" }, ...r.items.map(function (o) {
        const k = o.rental;
        const benim = o.kind === "handover" ? k.handover.ownerConfirmedAt : k.return.ownerConfirmedAt;
        const onu = o.kind === "handover" ? k.handover.renterConfirmedAt : k.return.renterConfirmedAt;
        const saat = o.kind === "handover" ? k.pickupTime : k.returnTime;
        const gerekli = k.actions.indexOf(o.kind === "handover" ? "confirmHandover" : "confirmReturn") !== -1;
        return el("li", { class: "v2-ilan-satir v2-ilan-satir--metin" },
          el("div", { class: "v2-ilan-satir__govde" },
            el("h4", null, (o.kind === "handover" ? "Teslim · " : "İade · ") + BV.gun(o.date) + (saat ? ", " + saat : "") + (o.overdue ? " · gecikti" : "")),
            el("p", { class: "v2-ilan-satir__meta" }, k.listing.title + " · " + k.renterName + " · " + k.days + " gün"),
            el("p", { class: "v2-ilan-satir__meta" }, "Senin onayın: " + (benim ? "verildi" : "bekleniyor") + " · Kiracının onayı: " + (onu ? "verildi" : "bekleniyor"))),
          el("div", { class: "v2-ilan-satir__eylem" }, BV.asamaRozeti(k),
            el("a", { class: "v2-mini" + (gerekli ? " v2-mini--ana" : ""), href: "kiralama.html?id=" + k.id, "aria-label": (gerekli ? "Onayla: " : "Aç: ") + k.listing.title }, gerekli ? (o.kind === "handover" ? "Teslimi onayla" : "İadeyi onayla") : "Aç")));
      })));
    } catch (hata) {
      hataKutusu(teslimKap, hata, teslimYukle);
    }
  };

  /* =========================== Kazançlar =========================== */
  const kazancKap = document.querySelector("[data-kazanc]");
  yukleyiciler.kazanc = async function kazancYukle() {
    try {
      const r = await BV.get("/api/owner/earnings");
      document.querySelector("[data-komisyon]").textContent = yuzde(r.commissionRateBp);
      const G = r.groups;
      const kutu = function (g, ek) {
        return el("div", null, el("dt", null, g.label + " · " + g.count + " kiralama" + (ek || "")), el("dd", null, BV.para(g.ownerEarningKurus)));
      };
      const ogeler = [
        el("dl", { class: "v2-sayilar" }, kutu(G.pending), kutu(G.upcoming), kutu(G.completed), G.disputed.count ? kutu(G.disputed) : null,
          G.released.count ? kutu(G.released) : null, kutu(G.paid)),
        el("p", { class: "v2-alan__ipucu" }, "Payın iadeden " + r.payoutHoursAfterReturn + " saat sonra, açık bir bildirim yoksa aktarılır." +
          (r.paymentsLive ? "" : " Çevrim içi ödeme henüz açılmadı; tutarlar gerçek para değildir.")),
      ];
      if (r.rentals.length) ogeler.push(kiralamaTablosu(r.rentals, "Kazancın hesaplandığı kiralamalar"));
      else ogeler.push(bos("Henüz hesaplanacak kiralama yok", "Talepler geldikçe tahmini payın burada hesaplanır."));
      kazancKap.replaceChildren.apply(kazancKap, ogeler);
    } catch (hata) {
      hataKutusu(kazancKap, hata, kazancYukle);
    }
  };
})();
