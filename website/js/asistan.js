/* =====================================================================
   BendeVar Asistan arayüzü (asistan.js) · P17, üçüncü sürüm: sohbet balonu
   ---------------------------------------------------------------------
   Her sayfada sağ altta duran balon (js/v2.js) küçük bir sohbet penceresi açar; asistan.html ve
   Windows uygulaması aynı sohbeti sayfa olarak gösterir.
   - Plan tek bir paket kartıdır: her ihtiyaç için bir eşya, "Değiştir" ile öteki seçenekler, tek düğme.
   - Yazıyor göstergesindeki adımlar sunucunun gerçekten yaptığı iştir (BV.akis).
   - Fiyat, uzaklık, müsaitlik ve toplamlar sunucunun JSON alanlarından yazılır; modelin metninden okunmaz.
   - Model metni dahil her şey textContent ile eklenir; HTML, bağlantı ya da komut olarak yorumlanmaz.
   - Talep yalnız kullanıcı özetteki düğmeye basınca, sitenin kendi POST /api/rentals ucuyla gider.
   - Sohbet bu sekmede tutulur (sessionStorage); işlem özeti ve onay anahtarı saklanmaz.
   ===================================================================== */
(function () {
  "use strict";
  if (window.BVAsistan || !window.BV) return;

  const el = BV.el, para = BV.para, gun = BV.gun;
  const SAKLA = "bendevar-asistan";
  const SURUM = 3;
  const ACIK = "bendevar-asistan-acik";
  const SENARYO = [
    { ad: "Kampa gidiyorum", resim: "gal02-kamp", soru: "Bu hafta sonu iki kişi kampa gidiyoruz. Bize ne lazım?" },
    { ad: "Film gecesi", resim: "gal05-film-gecesi", soru: "Cumartesi akşamı arkadaşlarla film gecesi yapacağız. Ne lazım?" },
    { ad: "Evde tamirat", resim: "gal03-tamirat", soru: "Hafta sonu duvara raf asacağım. Hangi aletler lazım?" },
    { ad: "Fotoğraf çekimi", resim: "gal04-fotograf", soru: "Hafta sonu manzara fotoğrafı çekeceğim. Ne lazım?" },
  ];
  const masaustu = /\bBendeVarAsistan\/\d/.test(navigator.userAgent);
  const depo = function (ad) { return (window.BVCerez && window.BVCerez.oku(ad)) || ""; };
  const konum = function () { return depo("bendevar-konum").trim().slice(0, 80); };
  const aralik = function (a, b) {
    const x = gun(a, true), y = gun(b, true);
    return x.split(" ")[1] === y.split(" ")[1] ? x.split(" ")[0] + "–" + y : x + " – " + y;
  };
  const buyuk = function (s) { return s.charAt(0).toLocaleUpperCase("tr") + s.slice(1); };
  const ilanAdresi = function (id, p) { return "ilan.html?id=" + id + (p && p.start ? "&alis=" + p.start + "&iade=" + p.end : ""); };
  const anahtarUret = function () { const b = crypto.getRandomValues(new Uint8Array(16)); return Array.from(b, function (x) { return x.toString(16).padStart(2, "0"); }).join(""); };
  const ondalik = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });
  const gizli = function (m) { return el("span", { class: "v2-gizli" }, m); };
  let no = 0;

  /* ---------- Simgeler ---------- */
  const YOL = {
    gonder: "M12 19V5M6 11l6-6 6 6", yeni: "M12 5v14M5 12h14", 
    ok: "M6 9.5l6 6 6-6",
  };
  function simge(ad, sinif) {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.setAttribute("class", "as-simge" + (sinif ? " " + sinif : ""));
    const p = document.createElementNS(s.namespaceURI, "path");
    p.setAttribute("d", YOL[ad]);
    s.append(p);
    return s;
  }
  function resim(r, en, boy) {
    return r ? el("img", { src: r.src, alt: "", width: en, height: boy, loading: "lazy", decoding: "async" }) : el("span", { class: "as-resimsiz", "aria-hidden": "true" });
  }

  function oku() {
    const bos = { surum: SURUM, kimlik: null, kayit: [], kosul: {}, etkin: null };
    try { const d = JSON.parse(sessionStorage.getItem(SAKLA)); return d && d.surum === SURUM && Array.isArray(d.kayit) ? d : bos; } catch (e) { return bos; }
  }
  /** Kullanıcı bir ilan sayfasındaysa asistan o ilanı bilir ("bu ilan bana uygun mu?"). */
  function bakilanIlan() {
    if (!/ilan\.html$/.test(location.pathname)) return null;
    const n = Number(new URLSearchParams(location.search).get("id"));
    return Number.isInteger(n) && n > 0 ? n : null;
  }

  /** @param kap içeriğin ekleneceği öğe  @param o { kapat: fn | null } */
  function kur(kap, o) {
    const kimlik = "asistan-" + (++no);
    let durum = oku();
    let mesgul = false;
    let ayar = null;
    let sira = 0; // paket kaydına kalıcı numara
    durum.kayit.forEach(function (k) { if (k.no) sira = Math.max(sira, k.no); });
    const yaz = function () {
      try { sessionStorage.setItem(SAKLA, JSON.stringify({ surum: SURUM, kimlik: durum.kimlik, kayit: durum.kayit.slice(-24), kosul: durum.kosul, etkin: durum.etkin })); } catch (e) { /* yer yok */ }
    };

    /* ---------- İskelet ---------- */
    const etiket = el("p", { class: "as-mod" }, "Kiralama yardımcın");
    const ust = el("header", { class: "as-ust" },
      el("img", { src: "assets/images/logo-header.webp", alt: "", width: 40, height: 40 }),
      el("div", { class: "as-ust__ad" }, el(o.kapat ? "h2" : "p", { class: "as-baslik" }, "BendeVar Asistan"), etiket),
      el("button", { class: "as-ust__dugme as-yeni", type: "button", "aria-label": "Yeni sohbet", title: "Yeni sohbet", hidden: true, onclick: yeniSohbet }, simge("yeni")),
      o.kapat ? el("button", { class: "as-ust__dugme", type: "button", "aria-label": "Asistanı kapat", onclick: o.kapat }, simge("ok")) : null);
    const akis = el("div", { class: "as-akis", role: "log", "aria-live": "polite", "aria-label": "Sohbet", tabindex: "0" });
    const girdi = el("textarea", { id: kimlik + "-mesaj", class: "as-girdi", rows: "1", maxlength: "600", placeholder: "Ne lazım?", enterkeyhint: "send" });
    const gonderD = el("button", { class: "as-gonder", type: "submit", "aria-label": "Gönder" }, simge("gonder"));
    const uyari = el("p", { class: "as-uyari", role: "alert", hidden: true });
    const not = el("p", { class: "as-not" });
    const form = el("form", { class: "as-form", novalidate: true, onsubmit: function (e) { e.preventDefault(); gonder(girdi.value); } },
      el("label", { class: "v2-gizli", for: kimlik + "-mesaj" }, "Asistana mesajın"), girdi, gonderD);
    const altlik = el("div", { class: "as-altlik" }, uyari, form, not);
    girdi.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
    });
    kap.classList.add("as");
    kap.replaceChildren(ust, akis, altlik);

    BV.get("/api/asistan/durum").then(function (v) {
      ayar = v;
      if (!v.available) { girdi.disabled = gonderD.disabled = true; hata("Asistan şu an kapalı. Keşfet sayfasından arama yapabilirsin."); }
      etiket.textContent = !v.available ? "Şu an kapalı" : v.simulated ? "Simülasyon modu" : "Kiralama yardımcın";
      notYaz();
    }).catch(function (h) { hata(h.message); });

    function notYaz() {
      // Veri aktarımı bilgisi ilk mesajdan ÖNCE tam okunur; sohbet sürerken kısa hâli kalır
      const bos = !durum.kayit.length;
      const servis = !ayar ? "" : ayar.simulated ? "Yapay zekâ bağlı değil. " : !ayar.service ? "" : bos ? "Mesajın, kişisel bilgiler ayıklanarak " + ayar.service + " hizmetine gider. " : ayar.service + " yanıtlıyor. ";
      not.textContent = servis + "Yanıtlar hatalı olabilir.";
      ust.querySelector(".as-yeni").hidden = bos;
    }
    const alta = function () { akis.scrollTop = akis.scrollHeight; };

    /* ---------- Çizim ---------- */
    function ciz() {
      akis.replaceChildren();
      const bos = !durum.kayit.length;
      if (bos) {
        const ilan = bakilanIlan();
        const ad = ilan && document.querySelector("main h1:not([data-durum-baslik])");
        akis.append(el("div", { class: "as-yanit as-giris" },
          balon(ilan ? "Merhaba! " + (ad ? ad.textContent.trim() : "Bu ilan") + " hakkında ne merak ediyorsun?" : "Merhaba! Ne yapacağını anlat, gereken eşyaları yakınından bulayım."),
          ilan ? null : el("ul", { class: "as-senaryo" }, ...SENARYO.map(function (s) {
            return el("li", null, el("button", { type: "button", onclick: function () { gonder(s.soru); } },
              el("img", { src: "assets/images/galeri/" + s.resim + ".webp", alt: "", width: 320, height: 240, decoding: "async" }), el("span", null, s.ad)));
          })),
          onerilerCiz(ilan ? ["İki kişilik bir hafta sonu için uygun mu?", "En yakın ne zaman boş?", "Benzerleriyle karşılaştır"] : ["Depozito ne zaman geri verilir?", "Kiralamalarım ne durumda?", "Matkabımı kaça kiraya verebilirim?"])));
      } else durum.kayit.forEach(function (k) { akis.append(satir(k)); });
      notYaz();
      if (!bos) requestAnimationFrame(alta);
    }
    function balon(m) { return el("div", { class: "as-balon" }, metin(m)); }
    function onerilerCiz(liste) {
      return el("ul", { class: "as-oneri", "aria-label": "Hazır yanıtlar" }, ...liste.map(function (s) { return el("li", null, el("button", { type: "button", onclick: function () { gonder(s); } }, s)); }));
    }
    function satir(k) {
      if (k.ben) return el("div", { class: "as-ben" }, gizli("Sen: "), k.metin);
      const s = el("div", { class: "as-yanit", "data-kayit": k.no || null }, gizli("Asistan: "), balon(k.metin));
      if (k.gizlendi) s.append(el("p", { class: "as-kucuk" }, "Mesajındaki kişisel bilgi asistana iletilmedi."));
      if (k.gruplar && k.gruplar.length) { if (paketMi(k)) s.append(paket(k)); else k.gruplar.forEach(function (g) { s.append(liste(g)); }); }
      if (k.karsilastirma) s.append(karsilastirma(k.karsilastirma));
      if (k.bosGunler) s.append(bosGunler(k.bosGunler));
      if (k.hesap) s.append(hesap(k.hesap));
      if (k.fiyat) s.append(fiyat(k.fiyat));
      if (k.giris) s.append(el("p", { class: "as-eylem" }, girisBagi()));
      if (k.oneri && k.oneri.length) s.append(onerilerCiz(k.oneri));
      return s;
    }
    /** "- " ile başlayan satırlar liste, gerisi paragraf. */
    function metin(t) {
      const kap2 = el("div", { class: "as-metin" });
      let liste = null;
      String(t || "").split("\n").forEach(function (x) {
        const s = x.trim();
        if (!s) { liste = null; return; }
        const m = s.match(/^(?:-|\d+\.)\s+(.*)$/);
        if (m) { if (!liste) { liste = el(s[0] === "-" ? "ul" : "ol"); kap2.append(liste); } liste.append(el("li", null, m[1])); }
        else { liste = null; kap2.append(el("p", null, s)); }
      });
      return kap2;
    }
    function girisBagi() { return el("a", { class: "v2-dugme v2-dugme--kucuk", href: "giris.html?donus=asistan.html" }, "Giriş yap ve devam et"); }
    const yer = function (i) { return [i.area, i.distanceKm === null || i.distanceKm === undefined ? null : ondalik.format(i.distanceKm) + " km"].filter(Boolean).join(", "); };
    const tarihliMi = function (i) { return i.totalKurus !== null && i.totalKurus !== undefined; };
    const tutar = function (i) { return el("span", { class: "as-tutar" }, el("strong", null, para(tarihliMi(i) ? i.totalKurus : i.dailyPriceKurus)), tarihliMi(i) ? null : " / gün"); };

    /* ---------- Paket: planın tamamı tek kartta ---------- */
    function paketMi(k) { return k.gruplar.some(function (g) { return g.planned && g.items.length; }); }
    function paketYenile() {
      durum.kayit.forEach(function (k) {
        const eski = k.no && akis.querySelector("[data-kayit='" + k.no + "'] .as-paket");
        if (eski) eski.replaceWith(paket(k));
      });
    }
    /** Kartı yeniden çizer; klavye odağı aynı düğmede kalır. */
    function paketCiz(k, odak) {
      const yeni = paket(k);
      akis.querySelector("[data-kayit='" + k.no + "'] .as-paket").replaceWith(yeni);
      const d = yeni.querySelector("[data-odak='" + odak + "']");
      if (d) d.focus({ preventScroll: true });
    }
    function paket(k) {
      const etkin = durum.etkin === k.no, p = k.plan || {};
      const secili = k.gruplar.map(function (g, n) { return g.items.find(function (i) { return i.id === k.secim[n]; }); });
      const kalem = secili.filter(Boolean);
      const tarihli = kalem.every(tarihliMi);
      const topla = function (ad) { return kalem.reduce(function (t, i) { return t + i[ad]; }, 0); };
      const kira = topla(tarihli ? "totalKurus" : "dailyPriceKurus");
      const fark = tarihli && p.budgetKurus ? p.budgetKurus - kira : null;
      const bilgi = el("p", { class: "as-uyari", role: "alert", hidden: true });
      const ana = !etkin || !kalem.length ? null : tarihli
        ? el("button", { class: "v2-dugme as-hazirla", type: "button", onclick: function () { ozetHazirla(kalem.map(function (i) { return i.id; }), p, ana, bilgi); } }, "Talep özetini hazırla")
        : el("button", { class: "v2-dugme as-hazirla", type: "button", onclick: function () { gunSor(function () { gonder("Günleri seçtim: " + aralik(durum.kosul.start, durum.kosul.end) + ". Planı buna göre yenile."); }); } }, "Gün seç");
      return el("section", { class: "as-kutu as-paket" + (etkin ? "" : " as-paket--eski"), "aria-label": p.title || "Planın" },
        el("header", null, el("h3", null, p.title || "Planın"), el("p", null, p.start ? aralik(p.start, p.end) + ", " + p.days + " gün" : "Gün seçilmedi")),
        el("ul", { class: "as-paket__liste" }, ...k.gruplar.map(function (g, n) { return kalemCiz(k, g, n, secili[n], etkin); })),
        kalem.length ? el("div", { class: "as-toplam" },
          el("p", { class: "as-toplam__ana" }, el("span", null, tarihli ? "Toplam kira" : "Günlük toplam"), el("strong", null, para(kira))),
          el("p", { class: "as-toplam__ek" }, "Ayrıca " + para(topla("depositKurus")) + " depozito bloke edilir, çekilmez."),
          fark === null ? null : el("p", { class: "as-toplam__ek" + (fark < 0 ? " as-asim" : "") }, fark < 0 ? "Bütçeni " + para(-fark) + " aşıyor." : "Bütçenden " + para(fark) + " kalıyor.")) : null,
        ana, bilgi);
    }
    function kalemCiz(k, g, n, i, etkin) {
      if (!g.items.length) {
        return el("li", { class: "as-kalem as-kalem--yok" }, el("span", { class: "as-resimsiz" }), el("div", null, el("span", { class: "as-kalem__ad" }, buyuk(g.label)),
          g.alternative ? el("span", null, "Bu günlerde dolu. ", el("a", { href: ilanAdresi(g.alternative.id, g.alternative) }, aralik(g.alternative.start, g.alternative.end) + " boş")) : el("span", null, g.start ? "Bu günlerde uygun ilan yok" : "Şu an yayında ilan yok")));
      }
      const acik = k.acik === n, ilk = g.items[0];
      const dugme = function (odak, yazi, ad, fn, oz) { return el("button", Object.assign({ class: "as-bag", type: "button", "data-odak": odak, "aria-label": ad, onclick: fn }, oz || {}), yazi); };
      if (!i) {
        return el("li", { class: "as-kalem as-kalem--yok", "data-kalem": n }, resim(ilk.image, 64, 64), el("div", null, el("span", { class: "as-kalem__ad" }, buyuk(g.label)), el("span", null, "Plana eklenmedi")),
          etkin ? dugme("e" + n, "Ekle", buyuk(g.label) + " ekle", function () { sec(k, n, ilk.id, "c" + n); }) : null);
      }
      return el("li", { class: "as-kalem", "data-kalem": n }, resim(i.image, 64, 64),
        el("div", null, el("a", { class: "as-kalem__ad", href: ilanAdresi(i.id, g) }, i.title), el("span", null, yer(i))),
        tutar(i),
        etkin ? el("p", { class: "as-kalem__alt" },
          g.items.length > 1 ? dugme("d" + n, acik ? "Kapat" : "Değiştir", i.title + (acik ? " seçeneklerini kapat" : " yerine başka seç"), function () { k.acik = acik ? null : n; paketCiz(k, "d" + n); }, { "aria-expanded": String(acik) }) : null,
          dugme("c" + n, "Çıkar", i.title + " plandan çıkar", function () { sec(k, n, null, "e" + n); })) : null,
        etkin && acik ? el("ul", { class: "as-diger" }, ...g.items.filter(function (x) { return x !== i; }).map(function (x) {
          return el("li", null, el("button", { type: "button", "data-sec": x.id, onclick: function () { sec(k, n, x.id, "d" + n); } }, resim(x.image, 48, 48), el("span", null, el("strong", null, x.title), el("span", null, yer(x))), tutar(x)));
        })) : null);
    }
    function sec(k, n, id, odak) {
      k.secim[n] = id;
      k.acik = null;
      yaz();
      ozetBirak();
      paketCiz(k, odak);
    }

    /* ---------- Tek ürün araması: kaydırılan kartlar ---------- */
    function liste(g) {
      const bilgi = el("p", { class: "as-uyari", role: "alert", hidden: true });
      if (!g.items.length) return el("p", { class: "as-kucuk" }, buyuk(g.label) + ": " + (g.start ? "bu günlerde uygun ilan yok." : "şu an yayında ilan yok."));
      return el("section", { class: "as-liste", "aria-label": buyuk(g.label) }, el("ul", { class: "as-kartlar" }, ...g.items.map(function (i) {
        const d = el("button", { class: "v2-dugme v2-dugme--kucuk", type: "button", "aria-label": i.title + " için talep hazırla", onclick: function () {
          if (tarihliMi(i)) ozetHazirla([i.id], g, d, bilgi);
          else gunSor(function (c) { ozetHazirla([i.id], c, d, bilgi); });
        } }, "Bunu seç");
        return el("li", { class: "as-kart", "data-ilan": i.id }, resim(i.image, 320, 240), el("a", { class: "as-kart__ad", href: ilanAdresi(i.id, g) }, i.title),
          el("span", { class: "as-kart__bilgi" }, yer(i)), tutar(i), d);
      })), bilgi);
    }

    /* ---------- Gün seçme: sohbetin içinde küçük form ---------- */
    function gunSor(sonra) {
      akis.querySelectorAll(".as-gun").forEach(function (x) { x.closest(".as-yanit").remove(); });
      const c = durum.kosul, bugun = BV.bugun();
      const alan = function (ad, et, oz) { return el("div", null, el("label", { for: kimlik + "-" + ad }, et), el("input", Object.assign({ id: kimlik + "-" + ad, name: ad }, oz))); };
      const bilgi = el("p", { class: "as-uyari", role: "alert", hidden: true });
      const f = el("form", { class: "as-kutu as-gun", novalidate: true, "aria-label": "Gün seç", onsubmit: function (e) {
        e.preventDefault();
        const a = f.elements.alis.value, i = f.elements.iade.value, y = f.elements.konum.value.trim().slice(0, 80);
        const sorun = !a || !i ? "Alış ve iade gününü seç." : a < BV.bugun() ? "Alış günü geçmişte olamaz." : a >= i ? "İade günü alıştan sonra olmalı." : "";
        bilgi.textContent = sorun; bilgi.hidden = !sorun;
        if (sorun) return;
        if (window.BVKonum) window.BVKonum.yaz(y); // üst çubuk ve Keşfet aynı semti görür
        durum.kosul = Object.assign({}, durum.kosul, { start: a, end: i });
        yaz();
        f.closest(".as-yanit").remove();
        sonra({ start: a, end: i });
      } },
        alan("alis", "Alış", { type: "date", value: c.start || "", min: bugun }), alan("iade", "İade", { type: "date", value: c.end || "", min: BV.gunEkle(bugun, 1) }),
        alan("konum", "Semtin (isteğe bağlı)", { type: "text", value: konum(), placeholder: "Örneğin Paşabayır", autocomplete: "address-level3" }),
        bilgi, el("button", { class: "v2-dugme", type: "submit" }, "Bu günlere bak"));
      f.elements.alis.addEventListener("change", function () { const a = f.elements.alis.value; if (a && (!f.elements.iade.value || f.elements.iade.value <= a)) f.elements.iade.value = BV.gunEkle(a, 2); });
      akis.append(el("div", { class: "as-yanit" }, balon("Hangi günler lazım?"), f));
      alta();
      f.elements.alis.focus({ preventScroll: true });
    }

    /* ---------- Karşılaştırma, boş günler, kiralamalarım, fiyat rehberi ---------- */
    function karsilastirma(c) {
      const s = [
        ["Fiyat", function (i) { return i.unavailable ? "Bu günlerde dolu" : i.totalKurus !== null ? el("span", null, el("strong", null, para(i.totalKurus)), " toplam") : el("span", null, el("strong", null, para(i.dailyPriceKurus)), " / gün"); }],
        ["Depozito", function (i) { return para(i.depositKurus); }],
        ["Yer", function (i) { return i.area + (i.distanceKm === null ? "" : ", " + ondalik.format(i.distanceKm) + " km"); }],
        ["Durum", function (i) { return i.condition ? buyuk(i.condition) : "—"; }],
        ["Süre", function (i) { return i.minDays + "–" + i.maxDays + " gün"; }],
        ["Teslim", function (i) { return buyuk(i.delivery || "—"); }],
        ["İçindekiler", function (i) { return i.contents.length ? i.contents.join(", ") : "—"; }],
        ["Değerlendirme", function (i) { return i.reviews ? ondalik.format(i.reviews.average) + " (" + i.reviews.count + ")" : "Henüz yok"; }],
      ];
      return el("div", { class: "as-kutu as-kaydir", tabindex: "0", role: "region", "aria-label": "Karşılaştırma tablosu" }, el("table", { class: "as-tablo" },
        el("thead", null, el("tr", null, el("td"), ...c.items.map(function (i) { return el("th", { scope: "col" }, resim(i.image, 160, 120), el("a", { href: ilanAdresi(i.id, c) }, i.title)); }))),
        el("tbody", null, ...s.map(function (r) { return el("tr", null, el("th", { scope: "row" }, r[0]), ...c.items.map(function (i) { return el("td", null, r[1](i)); })); }))));
    }
    function bosGunler(w) {
      const bilgi = el("p", { class: "as-uyari", role: "alert", hidden: true });
      return el("section", { class: "as-kutu as-bos", "aria-label": "Boş günler" }, el("h3", null, w.title),
        el("ul", null, ...w.windows.map(function (p) {
          const d = el("button", { type: "button", "aria-label": w.title + ", " + aralik(p.start, p.end) + " için talep özeti hazırla", onclick: function () { ozetHazirla([w.listingId], p, d, bilgi); } }, el("strong", null, aralik(p.start, p.end)), el("span", null, p.days + " gün, " + para(p.totalKurus)));
          return el("li", null, d);
        })), bilgi);
    }
    function hesap(h) {
      const s = el("section", { class: "as-kutu as-hesap", "aria-label": "Kiralamaların" });
      if (h.rentals.length) s.append(el("ul", null, ...h.rentals.map(function (r) {
        return el("li", null, el("a", { href: "kiralama.html?id=" + r.id }, resim(r.image, 64, 64), el("span", null, el("strong", null, r.title), el("span", null, aralik(r.start, r.end) + ", " + para(r.totalKurus))), BV.rozet(r.status, r.statusLabel)));
      })));
      else s.append(el("p", { class: "as-yok" }, "Henüz kiralama kaydın yok."));
      if (h.owner) s.append(el("p", { class: "as-kucuk" }, "Kiraya verdiklerin: " + h.owner.published + " yayında ilan, " + h.owner.pendingRequests + " bekleyen talep. ", el("a", { href: "panel.html" }, "Paneli aç")));
      return s;
    }
    function fiyat(f) {
      const genis = Math.max(1, f.maxKurus - f.minKurus);
      return el("section", { class: "as-kutu as-fiyat", "aria-label": "Fiyat rehberi" },
        el("p", null, el("strong", null, para(f.medianKurus)), " / gün, " + f.count + " benzer ilanın ortancası"),
        el("div", { class: "as-fiyat__cizgi", "aria-hidden": "true" }, el("span", { style: "--oran:" + Math.round((f.medianKurus - f.minKurus) / genis * 100) + "%" })),
        el("p", { class: "as-fiyat__uc" }, el("span", null, "En düşük " + para(f.minKurus)), el("span", null, "En yüksek " + para(f.maxKurus))),
        el("p", { class: "as-kucuk" }, "Ortanca depozito " + para(f.medianDepositKurus) + ". İlanlarda istenen fiyatlardır" + (f.count < 3 ? "; örnek az, yalnız fikir verir." : ".")),
        el("p", { class: "as-eylem" }, el("a", { class: "v2-dugme v2-dugme--kucuk v2-dugme--ikincil", href: "kirala.html" }, "İlan vermeye başla")));
    }

    /* ---------- İşlem özeti ve onay: bir ya da birkaç eşya, tek onay ---------- */
    async function taslakAl(id, p) { return (await BV.post("/api/asistan/taslak", { listingId: id, start: p.start, end: p.end })).draft; }
    /** Seçim değişti ya da yeni soru soruldu: eski özet artık geçerli değil, onay düğmesi ortada kalmaz. */
    function ozetBirak() {
      akis.querySelectorAll(".as-ozet:not(.as-ozet--tamam)").forEach(function (x) { x.replaceWith(el("p", { class: "as-kucuk" }, "Plan değiştiği için önceki özet kapatıldı. Talep gönderilmedi.")); });
    }
    async function ozetHazirla(idler, p, d, bilgi) {
      d.disabled = true;
      bilgi.hidden = true;
      const hazir = [], sorun = [];
      try {
        for (const id of idler) {
          try { hazir.push(await taslakAl(id, p)); } catch (h) { if (h.status === 401) throw h; sorun.push(h.message); }
        }
        if (!hazir.length) { bilgi.textContent = sorun[0]; bilgi.hidden = false; return; }
        const s = el("div", { class: "as-yanit" });
        akis.append(s);
        ozet(s, hazir, sorun);
      } catch (h) {
        const s = el("div", { class: "as-yanit" }, balon("Talep göndermek için giriş yapman gerekiyor. Planın bu sekmede kalır."), el("p", { class: "as-eylem" }, girisBagi()));
        akis.append(s);
        alta();
        s.querySelector("a").focus({ preventScroll: true });
      } finally { d.disabled = false; }
    }
    function ozet(yer, taslaklar, sorun) {
      const kalem = taslaklar.map(function (t) { return { t: t, anahtar: anahtarUret(), no: null, hata: "" }; });
      const baslik = el("h3", { tabindex: "-1", id: kimlik + "-ozet-" + (++no) });
      akis.querySelectorAll(".as-ozet:not(.as-ozet--tamam)").forEach(function (x) { x.remove(); }); // aynı anda tek açık özet
      const kutu = el("section", { class: "as-ozet", "aria-labelledby": baslik.id });
      const bilgi = el("p", { class: "as-kucuk", role: "status" });
      let calisiyor = false;
      yer.append(kutu);
      cizOzet("");
      kutu.scrollIntoView({ block: "start" });
      baslik.focus({ preventScroll: true });

      function cizOzet(m) {
        const kalan = kalem.filter(function (k) { return !k.no; });
        const bitti = !kalan.length;
        const topla = function (f) { return kalem.reduce(function (t, k) { return t + f(k.t.quote); }, 0); };
        const t0 = taslaklar[0];
        baslik.textContent = bitti ? (kalem.length > 1 ? "Taleplerin gönderildi" : "Talebin gönderildi") : "Talep özetin";
        bilgi.textContent = m;
        kutu.classList.toggle("as-ozet--tamam", bitti);
        const basarisiz = kalan.some(function (k) { return k.hata; });
        kutu.replaceChildren(baslik,
          el("p", { class: "as-ozet__gun" }, aralik(t0.start, t0.end) + ", " + t0.quote.days + " gün"),
          el("ul", { class: "as-ozet__liste" }, ...kalem.map(function (k) {
            const q = k.t.quote;
            return el("li", null,
              el("div", null, el("a", { href: k.no ? "kiralama.html?id=" + k.no : ilanAdresi(k.t.listingId, k.t) }, k.t.title),
                el("span", null, k.t.area + ". Günlük " + para(q.dailyPriceKurus) + (q.discountKurus ? ", indirim " + para(q.discountKurus) : "") + (q.serviceFeeKurus ? ", hizmet bedeli " + para(q.serviceFeeKurus) : "") + ", depozito " + para(q.depositKurus)),
                k.hata ? el("span", { class: "as-ozet__hata" }, k.hata) : null),
              k.no ? el("strong", { class: "as-no" }, gizli("Kiralama no "), "#" + k.no) : el("strong", null, para(q.totalKurus)));
          })),
          sorun && sorun.length ? el("p", { class: "as-ozet__hata" }, sorun.length + " eşya özete alınamadı: " + sorun.join(" ")) : "",
          el("dl", null, el("div", null, el("dt", null, "Toplam kira"), el("dd", null, para(topla(function (q) { return q.totalKurus; })))), el("div", null, el("dt", null, "Depozito blokesi"), el("dd", null, para(topla(function (q) { return q.depositKurus; }))))),
          el("p", { class: "as-kucuk" }, bitti ? "Eşya sahipleri yanıtlayınca bildirim alırsın. Henüz ödeme alınmadı." : "Onaylayınca eşya " + (kalem.length > 1 ? "sahiplerine ayrı ayrı kiralama talebi" : "sahibine kiralama talebi") + " gider. Ödeme alınmaz; talebi onaylanana kadar ücretsiz geri çekebilirsin."),
          bitti ? "" : el("div", { class: "as-ozet__dugmeler" },
            el("button", { class: "v2-dugme", type: "button", "data-onay": "", disabled: calisiyor, onclick: onayla }, basarisiz ? "Kalanı onayla ve gönder" : kalem.length > 1 ? kalem.length + " talebi onayla ve gönder" : "Onayla ve talebi gönder"),
            el("button", { class: "v2-dugme v2-dugme--ikincil", type: "button", disabled: calisiyor, onclick: vazgec }, "Vazgeç")),
          bilgi);
      }
      function vazgec() {
        const giden = kalem.filter(function (k) { return k.no; });
        kutu.className = "as-yanit";
        kutu.replaceChildren(el("p", null, giden.length ? giden.length + " talep gönderildi, kalanından vazgeçtin." : "Vazgeçtin, talep gönderilmedi."));
        girdi.focus();
      }
      async function onayla() {
        if (calisiyor) return;
        calisiyor = true;
        cizOzet("Gönderiliyor…");
        let girisGerek = false;
        for (const k of kalem) {
          if (k.no) continue;
          k.hata = "";
          try {
            const v = await BV.post("/api/rentals", { listingId: k.t.listingId, start: k.t.start, end: k.t.end, requestKey: k.anahtar, expectedTotalKurus: k.t.quote.totalKurus, assistantDraft: k.t.token });
            k.no = v.rental.id;
          } catch (h) {
            // Aynı istek anahtarı korunur: yanıtı kaybolan talep ikinci kez oluşmaz
            k.hata = h.message;
            if (h.status === 401) { girisGerek = true; break; }
            if (h.code === "PRICE_CHANGED" || h.code === "DRAFT_EXPIRED") {
              try { k.t = await taslakAl(k.t.listingId, k.t); k.hata = "Özet yenilendi. Güncel tutarı kontrol edip yeniden onayla."; } catch (h2) { k.hata = h2.message; }
            }
          }
        }
        calisiyor = false;
        const giden = kalem.filter(function (k) { return k.no; });
        cizOzet(girisGerek ? "" : giden.length === kalem.length ? "" : giden.length + " / " + kalem.length + " talep gönderildi.");
        if (girisGerek) bilgi.append(girisBagi());
        baslik.focus({ preventScroll: true });
        if (giden.length === kalem.length) {
          ekle({ metin: (giden.length > 1 ? "Kiralama taleplerin" : "Kiralama talebin") + " gönderildi: " + giden.map(function (k) { return "#" + k.no + " " + k.t.title; }).join(", ") + ". Günler: " + aralik(kalem[0].t.start, kalem[0].t.end) + "." }, true);
          durum.etkin = null;
            yaz();
          paketYenile();
        }
      }
    }

    /* ---------- Gönderim ---------- */
    function hata(m) { uyari.textContent = m || ""; uyari.hidden = !m; }
    /** sessiz: ekranda zaten gösterildi, yalnız sayfa yenilenince görünsün. */
    function ekle(k, sessiz) {
      if (!durum.kayit.length) akis.replaceChildren();
      durum.kayit.push(k);
      notYaz();
      if (k.gruplar && k.gruplar.length) {
        k.no = ++sira;
        k.secim = k.gruplar.map(function (g) { return g.selectedId; });
        if (paketMi(k)) { durum.etkin = k.no; paketYenile(); }
      }
      yaz();
      if (sessiz) return null;
      akis.querySelectorAll(".as-yanit > .as-oneri").forEach(function (x) { x.remove(); }); // eski öneriler yeni soruda geçersiz
      const s = satir(k);
      akis.append(s);
      return s;
    }
    async function gonder(ham) {
      const m = String(ham || "").trim();
      if (mesgul) return;
      hata("");
      if (!m) { hata("Ne yapacağını ya da ne aradığını yaz."); girdi.focus(); return; }
      if (ayar && !ayar.available) return;
      mesgul = true;
      gonderD.disabled = true;
      kap.classList.add("as--mesgul");
      ozetBirak();
      ekle({ ben: true, metin: m });
      girdi.value = "";
      const is = el("span", null, "Düşünüyorum");
      const bekle = el("div", { class: "as-bekle", role: "status" }, el("span", { class: "as-nokta", "aria-hidden": "true" }, el("i"), el("i"), el("i")), is);
      akis.append(bekle);
      alta();
      try {
        const g = { message: m };
        if (durum.kimlik) g.conversation = durum.kimlik;
        const k = konum(), c = durum.kosul, ilan = bakilanIlan();
        if (k) g.area = k;
        if (ilan) g.listing = ilan;
        const kosul = {};
        if (c.start) { kosul.start = c.start; kosul.end = c.end; }
        if (c.budgetTl) kosul.budgetTl = c.budgetTl;
        if (Object.keys(kosul).length) g.context = kosul;
        const v = await BV.akis("/api/asistan/mesaj", g, function (a) { is.textContent = a.text; });
        durum.kimlik = v.conversation;
        durum.kosul = v.context || durum.kosul;
        bekle.remove();
        const s = ekle({ metin: v.text, gizlendi: v.redacted, gruplar: v.groups, plan: v.plan, karsilastirma: v.compare, bosGunler: v.windows, hesap: v.account, fiyat: v.priceGuide, oneri: v.suggestions, giris: v.needLogin });
        if (v.drafts && v.drafts.length) ozet(s, v.drafts);
        // Uzun yanıt sorunun kendisinden başlayarak okunur
        else if (s.offsetHeight > akis.clientHeight * 0.8) s.previousElementSibling.scrollIntoView({ block: "start" });
        else alta();
      } catch (h) {
        bekle.remove();
        durum.kayit.pop(); // gitmeyen mesaj geçmişte kalmaz, yazı alanına geri döner
        yaz();
        const son = akis.lastElementChild;
        if (son && son.classList.contains("as-ben")) son.remove();
        if (!durum.kayit.length) ciz();
        girdi.value = m;
        hata((h.fields && Object.values(h.fields)[0]) || h.message);
        girdi.focus();
      } finally {
        mesgul = false;
        gonderD.disabled = false;
        kap.classList.remove("as--mesgul");
      }
    }
    function yeniSohbet() {
      if (mesgul) return;
      durum = { surum: SURUM, kimlik: null, kayit: [], kosul: {}, etkin: null };
      try { sessionStorage.removeItem(SAKLA); } catch (e) { /* kapalı */ }
      hata("");
      ciz();
      girdi.focus();
    }
    ciz();
    return { odakla: function () { girdi.focus({ preventScroll: true }); }, alta: function () { if (durum.kayit.length) alta(); } };
  }

  /* ---------- Sohbet penceresi ----------
     Geniş ekranda sayfayı kilitlemez: kullanıcı ilanlara bakarken sohbet açık kalır ve sayfa değişince
     yeniden açılır. Telefonda tam ekran ve modaldır. */
  const dar = window.matchMedia("(max-width: 39.9375em)");
  let pencere = null;
  let acan = null;
  const acikYaz = function (v) { try { if (v) sessionStorage.setItem(ACIK, "1"); else sessionStorage.removeItem(ACIK); } catch (e) { /* kapalı */ } };
  const dugmeler = function (v) { document.querySelectorAll("[data-asistan-balon]").forEach(function (b) { b.setAttribute("aria-expanded", String(v)); b.setAttribute("aria-label", v ? "Asistanı kapat" : "Asistanı aç"); }); };
  /** a: pencereyi açan öğe; kapanınca odak ona döner. sessiz: sayfa açılışında kendiliğinden açılır, odağı almaz. */
  function ac(a, sessiz) {
    if (pencere && pencere.d.open) { if (a && a.hasAttribute("data-asistan-balon")) pencere.d.close(); else pencere.b.odakla(); return; }
    if (sessiz && dar.matches) return;
    acan = a && a.offsetParent !== null ? a : document.querySelector("[data-asistan-balon]") || document.querySelector(".v2-arac--asistan");
    if (!pencere) {
      const ic = el("div");
      const d = el("dialog", { class: "as-pencere", "aria-label": "BendeVar Asistan" }, ic);
      document.body.append(d);
      pencere = { d: d, b: kur(ic, { kapat: function () { d.close(); } }) };
      d.addEventListener("keydown", function (e) { if (e.key === "Escape" && !e.defaultPrevented) { e.preventDefault(); d.close(); } });
      d.addEventListener("close", function () { acikYaz(false); dugmeler(false); if (acan) acan.focus({ preventScroll: true }); });
      // Ekran boyu kip değiştirince pencere kapanır; yeniden açılınca doğru kiptedir
      dar.addEventListener("change", function () { if (d.open) d.close(); });
    }
    const odak = document.activeElement;
    if (dar.matches) pencere.d.showModal(); else pencere.d.show();
    acikYaz(true);
    dugmeler(true);
    pencere.b.alta();
    if (!sessiz) pencere.b.odakla();
    else if (odak && odak !== document.body) odak.focus({ preventScroll: true }); else if (document.activeElement) document.activeElement.blur();
  }

  window.BVAsistan = { ac: ac, kur: kur };
  if (masaustu) document.documentElement.classList.add("as-masaustu");
  const sayfa = document.querySelector("[data-asistan-sayfa]");
  if (sayfa) kur(sayfa, { kapat: null });
  // Çıkışta sohbet bu sekmeden silinir
  document.addEventListener("click", function (e) { if (e.target.closest && e.target.closest("[data-hesap-cikis]")) { try { sessionStorage.removeItem(SAKLA); sessionStorage.removeItem(ACIK); } catch (h) { /* kapalı */ } } }, true);
})();
