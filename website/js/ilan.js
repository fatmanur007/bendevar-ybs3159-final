/* =====================================================================
   BendeVar 2.0 — İlan sayfası (js/ilan.js) · P06
   ---------------------------------------------------------------------
   ilan.html?id=N  (isteğe bağlı &alis=YYYY-MM-DD&iade=YYYY-MM-DD)
     1. YARDIMCILAR
     2. YÜKLEME      — /api/auth/session + /api/listings/:id; bulunamadı,
                       yayında değil ve bağlantı hatası durumları
     3. ÇİZİM        — başlık, bölümler, sahip, değerlendirmeler, benzerler
     4. GALERİ       — küçük resimler + büyütme penceresi (<dialog>)
     5. HARİTA       — Leaflet + OSM; yalnız yaklaşık daire, iğne yok
     6. TAKVİM       — tarih alanları ve ay takvimi aynı seçimi yapar
     7. FİYAT        — dökümü sunucu hesaplar (/quote); istemci hesaplamaz
     8. TALEP        — onay penceresi, POST /api/rentals, geri çekme
     9. EYLEMLER     — favori, paylaş, bildir
    10. ALT ÇUBUK    — telefonda panele götüren çubuk
   Fiyat, müsaitlik ve "kendi ilanı" kuralları sunucuda denetlenir; burada
   yalnız gösterilir. Ödeme yok; talep kesin rezervasyon değildir.
   ===================================================================== */
(function () {
  "use strict";

  const sayfa = document.querySelector("[data-ilan-sayfa]");
  if (!sayfa) return;

  /* -------------------------------------------------------------------
     1. YARDIMCILAR
     ------------------------------------------------------------------- */
  const $ = (s, kok) => (kok || document).querySelector(s);
  function el(tag, sinif, metin) {
    const n = document.createElement(tag);
    if (sinif) n.className = sinif;
    if (metin !== undefined && metin !== null) n.textContent = metin;
    return n;
  }
  const BVE = window.BVE;
  const GECIS = window.BVGecis;
  const azalt = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const TL = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2, trailingZeroDisplay: "stripIfInteger" }); // 150 ya da 150,50
  const KM = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });
  const tl = (kurus) => TL.format(kurus / 100) + " TL";
  const mesafe = (km) => (km < 1 ? "1 km'den yakın" : KM.format(km) + " km");
  const gunTarih = (s) => new Date(s + "T00:00:00Z");
  const fmt = (secenek) => new Intl.DateTimeFormat("tr-TR", Object.assign({ timeZone: "UTC" }, secenek));
  const GUN_AY = fmt({ day: "numeric", month: "long" });
  const GUN_AY_YIL = fmt({ day: "numeric", month: "long", year: "numeric" });
  const UZUN = fmt({ day: "numeric", month: "long", year: "numeric", weekday: "long" });
  const AY_YIL = fmt({ month: "long", year: "numeric" });
  const kisaTarih = (s) => GUN_AY.format(gunTarih(s));
  function aralikYaz(bas, bit) {
    return kisaTarih(bas) + " – " + GUN_AY_YIL.format(gunTarih(bit));
  }
  function bugunTR() {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  }
  const gecerliTarih = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && gunTarih(s).toISOString().slice(0, 10) === s;
  const gunEkle = (s, n) => new Date(gunTarih(s).getTime() + n * 86400000).toISOString().slice(0, 10);
  const gunFarki = (a, b) => Math.round((gunTarih(b) - gunTarih(a)) / 86400000);

  const KONDISYON = { new: "Yeni", like_new: "Yeni gibi", good: "İyi", fair: "Orta" };
  // BendeVar'daki kondisyon tanımları (ilan sahibi seçer; P07'de ilan formunda da aynı metin)
  const KONDISYON_TANIM = {
    new: "Yeni: hiç kullanılmamış ya da yalnız denenmiş.",
    like_new: "Yeni gibi: az kullanılmış, belirgin bir iz yok.",
    good: "İyi: kullanım izleri olabilir, sorunsuz çalışıyor.",
    fair: "Orta: belirgin kullanım izleri var, işini görüyor.",
  };

  async function api(yol, secenek) {
    const s = Object.assign({ credentials: "same-origin", headers: {} }, secenek || {});
    s.headers = Object.assign({ accept: "application/json" }, s.headers);
    let r;
    try {
      r = await fetch(yol, s);
    } catch (e) {
      const hata = new Error("Sunucuya ulaşılamadı. Bağlantını kontrol edip yeniden dene.");
      hata.durum = 0;
      throw hata;
    }
    let json = null;
    try { json = r.status === 204 ? null : await r.json(); } catch (e) { json = null; }
    if (!r.ok) {
      const hata = new Error((json && json.error && json.error.message) || "İstek başarısız oldu.");
      hata.durum = r.status;
      hata.kod = json && json.error && json.error.code;
      hata.alanlar = json && json.error && json.error.fields;
      hata.yanit = json;
      throw hata;
    }
    return json;
  }

  /* -------------------------------------------------------------------
     2. YÜKLEME
     ------------------------------------------------------------------- */
  const yukleniyor = $("[data-ilan-yukleniyor]");
  const durumKutu = $("[data-ilan-durum]");
  const icerik = $("[data-ilan-icerik]");
  const parametre = new URLSearchParams(location.search);
  const ilanId = /^[1-9][0-9]{0,8}$/.test(parametre.get("id") || "") ? Number(parametre.get("id")) : null;
  const bugun = bugunTR();

  let veri = null;      // /api/listings/:id yanıtı
  let oturum = { girisli: false, csrf: null };
  let favoriler = new Set();
  const FAVORI_ANAHTAR = "bendevar-favoriler";

  function durumGoster(baslik, metin, yeniden) {
    icerik.classList.remove("v2-ilan__makale--on");
    yukleniyor.hidden = true;
    icerik.hidden = true;
    durumKutu.hidden = false;
    $("[data-durum-baslik]").textContent = baslik;
    $("[data-durum-metin]").textContent = metin;
    $("[data-durum-yeniden]").hidden = !yeniden;
    $("[data-yol-baslik]").textContent = baslik;
    $("[data-yol-kategori]").parentElement.hidden = true;
    document.title = baslik + " | BendeVar";
    $("[data-durum-baslik]").focus();
  }
  $("[data-durum-yeniden]").addEventListener("click", () => {
    durumKutu.hidden = true;
    yukleniyor.hidden = false;
    yukle();
  });

  async function oturumuYukle() {
    try {
      const s = await api("/api/auth/session");
      if (!s.authenticated) return;
      oturum = { girisli: true, csrf: s.csrfToken, ad: s.user.displayName, eposta: s.user.email };
      BVE.favori.csrf = s.csrfToken;
      const yerel = yerelFavoriler();
      if (yerel.length) {
        const r = await api("/api/me/favorites/merge", {
          method: "POST",
          headers: { "content-type": "application/json", "x-csrf-token": oturum.csrf },
          body: JSON.stringify({ listingIds: yerel }),
        });
        yerelYaz([]);
        favoriler = new Set(r.listingIds);
      } else {
        favoriler = new Set((await api("/api/me/favorites")).listingIds);
      }
    } catch (e) {
      /* oturum servisine ulaşılamazsa girişsiz devam */
    }
    if (!oturum.girisli) favoriler = new Set(yerelFavoriler());
  }

  async function yukle() {
    if (!ilanId) {
      durumGoster("Bu ilan bulunamadı", "Adres eksik ya da hatalı. İlanları Keşfet sayfasından açabilirsin.", false);
      return;
    }
    try {
      const [, v] = await Promise.all([oturumuYukle(), api("/api/listings/" + ilanId)]);
      veri = v;
    } catch (e) {
      if (e.durum === 404 || e.durum === 400) durumGoster("Bu ilan bulunamadı", "Bağlantı hatalı olabilir ya da ilan kaldırılmış olabilir.", false);
      else if (e.durum === 410) durumGoster("Bu ilan şu an yayında değil", "Eşya sahibi ilanı duraklatmış ya da kaldırmış. Benzer eşyaları Keşfet'te bulabilirsin.", false);
      else durumGoster("İlan yüklenemedi", e.durum === 0 ? e.message : "Beklenmeyen bir hata oldu. Biraz sonra yeniden dene.", true);
      return;
    }
    ciz();
    const bekleyen = oturum.girisli ? BVE.bekleyenFavori() : null;
    if (bekleyen && !favoriler.has(bekleyen)) BVE.favoriYap(bekleyen, true, bekleyen === ilanId ? veri.listing.title : "ilan");
  }

  /* -------------------------------------------------------------------
     3. ÇİZİM
     ------------------------------------------------------------------- */
  function teslimYaz(t) {
    if (t.pickup && t.byOwner) return "Elden ya da sahibi getirir";
    return t.byOwner ? "Sahibi getirir" : "Elden teslim";
  }
  function sureYaz(l) {
    return l.minDays === l.maxDays ? l.minDays + " gün" : "En az " + l.minDays + ", en çok " + l.maxDays + " gün";
  }

  function ciz() {
    const l = veri.listing;
    document.title = l.title + " | BendeVar";

    // Sayfa yolu: Keşfet'ten gelindiyse aynı aramaya ve aynı kaydırma konumuna dön.
    // (Site "Referrer-Policy: no-referrer" gönderir; bu yüzden adres sekme belleğinden okunur.)
    const kesfet = GECIS.oku(GECIS.KESFET);
    if (kesfet && kesfet.ilan === l.id && GECIS.kesfetMi(kesfet.url)) {
      const geri = $("[data-geri-kesfet]");
      geri.href = "urunler.html" + new URL(kesfet.url, location.href).search;
      geri.onclick = (o) => {
        if (o.ctrlKey || o.metaKey || o.shiftKey || o.button) return;
        const n = window.navigation && navigation.currentEntry ? navigation.entries()[navigation.currentEntry.index - 1] : null;
        if (n && GECIS.kesfetMi(n.url)) { o.preventDefault(); history.back(); }
        else GECIS.yaz(GECIS.KESFET, Object.assign(kesfet, { geri: true }));
      };
    }
    BVE.sonBakilan.ekle(l.id);
    const kat = $("[data-yol-kategori]");
    kat.textContent = l.category.name;
    kat.href = "urunler.html?kategori=" + encodeURIComponent(l.category.slug);
    $("[data-yol-baslik]").textContent = l.title;

    // P12: "›" satır başına düşmesin (bölünmez boşlukla bağlı)
    $("[data-kategori]").textContent = l.subcategory || ""; // kategori hemen üstteki sayfa yolunda yazıyor
    $("[data-baslik]").textContent = l.title;
    $("[data-yer]").textContent = l.area.label + ", " + l.area.city + " · yaklaşık konum";

    $("[data-hakkinda]").replaceChildren(...l.about.map((p) => el("p", "", p)));
    hakkindaKirp();
    $("[data-o-gunluk]").textContent = tl(l.dailyPriceKurus);
    $("[data-bos-gunluk]").textContent = tl(l.dailyPriceKurus);
    $("[data-o-depozito]").textContent = l.depositKurus ? tl(l.depositKurus) + ", iade edilir" : "Yok";
    $("[data-o-kondisyon]").textContent = KONDISYON[l.condition];
    $("[data-o-sure]").textContent = sureYaz(l);
    $("[data-o-teslim]").textContent = teslimYaz(l.delivery);
    const markaModel = [l.brand, l.model].filter(Boolean).join(" ");
    $("[data-marka-ust]").hidden = !markaModel;
    $("[data-marka-ust]").textContent = markaModel;
    $("[data-o-marka-kap]").hidden = !markaModel;
    $("[data-o-marka]").textContent = markaModel;

    $("[data-icerik-bolum]").hidden = !l.contents.length;
    $("[data-icerik-liste]").replaceChildren(...l.contents.map((x) => {
      const m = /^(.*?)\s*\((\d+) adet\)$/.exec(x), li = el("li");
      const ad = el("span", "", m ? m[1] : x), d = l.equipment && l.equipment.items.find((y) => y.label === x);
      if (d) ad.append(el("span", "v2-dahil__durum", d.status === "verified" ? "Fotoğrafı BendeVar ekibince görüldü" : d.statusLabel));
      li.append(BVE.svg(BVE.IKON.basari, { "stroke-width": "2.4" }), ad, el("small", "", (m ? m[2] : "1") + " adet"));
      return li;
    }));
    $("[data-pakette-yok]").hidden = !(l.equipment && l.equipment.notIncluded.length);
    $("[data-pakette-yok]").textContent = l.equipment ? "Eşya sahibi pakette olmadığını belirtti: " + l.equipment.notIncluded.join(", ") + "." : "";
    $("[data-kondisyon-metin]").textContent = KONDISYON_TANIM[l.condition] + " Kondisyonu eşya sahibi belirtir; teslimde birlikte kontrol edin.";
    $("[data-guvenli-bolum]").hidden = !l.safety;
    $("[data-guvenli]").textContent = l.safety || "";

    const kurallar = [
      "Kiralama süresi: " + sureYaz(l).toLocaleLowerCase("tr") + ". Ücret, alış gününden iade gününe kadarki gün sayısına göre hesaplanır; iade günü ücrete girmez.",
      l.depositKurus
        ? "Depozito " + tl(l.depositKurus) + ". Kira bedeline dahil değildir; eşya hasarsız iade edilince geri verilir."
        : "Bu ilanda depozito yok.",
      "Eşyayı aldığın gibi, temiz ve eksiksiz iade et. Bir sorun olursa eşya sahibine hemen haber ver.",
      "Tarihler Türkiye saatine göre takvim günüdür.",
    ];
    $("[data-kurallar]").replaceChildren(...kurallar.map((x) => el("li", "", x)));
    // Sahibin kendi yazdığı kurallar (P07): ayrı paragraf, satır sonları korunur
    $("[data-sahip-kurallar-kap]").hidden = !l.rules;
    $("[data-sahip-kurallar]").textContent = l.rules || "";

    const teslimler = [];
    if (l.delivery.pickup) teslimler.push(["Elden teslim", "Eşyayı " + l.area.label + " çevresinde sahibinden alırsın. Buluşma yeri talep onaylanınca netleşir."]);
    if (l.delivery.byOwner) {
      teslimler.push(["Sahibi getirir", "Eşya sahibi eşyayı " + (l.delivery.radiusKm ? l.area.label + " çevresinde " + l.delivery.radiusKm + " km'ye kadar " : "") +
        "sana getirebilir. Ayrıntıyı onaydan sonra birlikte kararlaştırırsınız."]);
    }
    $("[data-teslimler]").replaceChildren(...teslimler.map(([b, m]) => {
      const li = el("li");
      li.append(el("strong", "", b), el("span", "", m));
      return li;
    }));

    $("[data-konum-metin]").textContent = l.area.label + ", " + l.area.city + ". Haritadaki daire yaklaşık bölgeyi gösterir.";

    sahibiCiz();
    yorumlariCiz();
    benzerleriCiz();
    galeriCiz();
    panelCiz();
    eylemleriCiz();

    yukleniyor.hidden = true;
    const ondendi = icerik.classList.contains("v2-ilan__makale--on");
    icerik.classList.remove("v2-ilan__makale--on");
    icerik.hidden = false;
    if (ondendi && !azalt()) {
      [".v2-ilan__eylemler", ".v2-ilan__icerik", ".v2-rez", ".v2-galeri__kucukler"].forEach((sec, i) => {
        const n = $(sec, icerik);
        if (n && n.animate) n.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 260, delay: i * 35, easing: "cubic-bezier(0.23,1,0.32,1)", fill: "backwards" });
      });
    }
    haritaKur();
    altCubukKur();
  }

  /** Çok uzun açıklama (yaklaşık on iki satırı aşan) kapalı gelir; kısa açıklamada düğme çıkmaz. */
  function hakkindaKirp() {
    const kap = $("[data-hakkinda]");
    const eski = kap.nextElementSibling;
    if (eski && eski.classList.contains("bve-devam")) eski.remove();
    if (veri.listing.about.join(" ").length < 900) return;
    kap.classList.add("bve-uzun");
    const d = el("button", "bve-devam", "Açıklamanın tamamını oku");
    d.type = "button";
    d.setAttribute("aria-expanded", "false");
    d.addEventListener("click", () => {
      const ac = d.getAttribute("aria-expanded") !== "true";
      const h0 = kap.clientHeight;
      kap.classList.toggle("bve-uzun", !ac);
      const h1 = kap.clientHeight;
      d.setAttribute("aria-expanded", String(ac));
      d.textContent = ac ? "Daha az göster" : "Açıklamanın tamamını oku";
      if (!azalt() && kap.animate) kap.animate([{ height: h0 + "px", overflow: "clip" }, { height: h1 + "px", overflow: "clip" }], { duration: 260, easing: "cubic-bezier(0.23,1,0.32,1)" });
    });
    kap.after(d);
  }

  function sahibiCiz() {
    const o = veri.owner;
    const kutu = $("[data-sahip]");
    if (!o) { kutu.hidden = true; return; }
    const ad = o.displayName.replace(/\s*\(demo\)\s*$/, "");
    const profil = o.profileUrl || "profil.html?ilan=" + ilanId;
    const adBag = el("a", "v2-kisi-bag", ad), fotoBag = el("a", "v2-sahip__bag", ad.charAt(0).toLocaleUpperCase("tr"));
    adBag.href = fotoBag.href = profil;
    fotoBag.tabIndex = -1; // aynı yere giden ad bağlantısı klavyede yeter
    $("[data-sahip-harf]").replaceChildren(fotoBag);
    $("[data-sahip-ad]").replaceChildren(adBag);
    const uye = AY_YIL.format(gunTarih(o.memberSince + "-01"));
    const bilgi = [];
    if (o.areaLabel) bilgi.push(o.areaLabel);
    bilgi.push(uye + " tarihinden beri üye");
    bilgi.push("Yayında " + o.publishedListings + " ilanı var");
    if (o.loyalty) bilgi.push(window.BVKart.sadakatYaz(o.loyalty));
    bilgi.push(o.reviewCount ? o.reviewCount + " değerlendirme" : "Henüz değerlendirme almadı");
    $("[data-sahip-bilgi]").replaceChildren(...bilgi.map((x) => el("li", "", x)));
    $("[data-sahip-profil]").href = profil;
    $("[data-sahip-profil]").setAttribute("aria-label", ad + " adlı eşya sahibinin profilini incele");
    if (o.avatar) {
      const img = document.createElement("img");
      img.src = o.avatar; img.alt = ""; img.width = 56; img.height = 56; img.className = "v2-sahip__foto";
      img.addEventListener("error", () => { fotoBag.textContent = ad.charAt(0).toLocaleUpperCase("tr"); });
      fotoBag.replaceChildren(img);
    }
  }

  function yorumlariCiz() {
    const r = veri.reviews;
    const kutu = $("[data-yorumlar]");
    if (!r.count) {
      const bos = el("div", "v2-yorum-bos");
      bos.append(el("p", "v2-yorum-bos__baslik", "Henüz değerlendirme yok"),
        el("p", "", "Değerlendirmeleri yalnız bu eşyayı gerçekten kiralayıp iade etmiş kişiler yazabilir."));
      kutu.replaceChildren(bos);
      return;
    }
    const liste = el("ul", "v2-yorumlar");
    const ozet = el("div", "bve-puan-ozet"), sayi = el("div", "bve-puan-ozet__sayi");
    const secim = { puan: null, sira: "yeni" };
    sayi.append(el("strong", "", KM.format(r.average)), BVE.yildiz(r.average), el("span", "v2-yorum-ozet", r.count + " değerlendirme"));
    const arac = el("div", "bve-yorum-arac");
    function yenile(odak) {
      ozet.replaceChildren(sayi, BVE.dagilim({ yorumlar: r.items, secili: secim.puan, sec: (p) => { secim.puan = p; yenile(p); } }));
      const gorunen = r.items.map((y, i) => ({ y, li: satirlar[i] })).filter((x) => !secim.puan || x.y.rating === secim.puan)
        .sort((a, b) => (secim.sira === "yuksek" ? b.y.rating - a.y.rating : secim.sira === "dusuk" ? a.y.rating - b.y.rating : 0) || b.y.createdAt.localeCompare(a.y.createdAt));
      liste.replaceChildren(...gorunen.map((x) => x.li));
      if (odak !== undefined && !azalt() && liste.animate) liste.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 180, easing: "ease-out" });
      if (odak) { const d = ozet.querySelector('[aria-pressed="true"]'); if (d) d.focus({ preventScroll: true }); }
    }
    const satirlar = [];
    r.items.forEach((y) => {
      const li = el("li", "v2-yorum");
      const ust = el("p", "v2-yorum__ust");
      const pr = y.profile || {}, kisi = el(pr.url ? "a" : "span", "v2-yorum__kisi");
      if (pr.url) { kisi.href = pr.url; kisi.setAttribute("aria-label", y.author + ", profilini aç"); }
      kisi.append(window.BVKart.kisiFoto("v2-yorum__foto", y.author, pr.avatar), el("strong", "", y.author));
      ust.append(kisi, BVE.yildiz(y.rating, { boyut: "kucuk" }), document.createTextNode(GUN_AY_YIL.format(gunTarih(y.createdAt))));
      if (y.edited) ust.append(document.createTextNode(" · düzenlendi"));
      const dogru = el("span", "bve-dogrulanmis");
      dogru.append(BVE.svg(BVE.IKON.basari, { "stroke-width": "2.4" }), document.createTextNode("Tamamlanan kiralamadan"));
      ust.append(dogru);
      li.append(ust);
      if (y.body) { const m = el("p", "", y.body); li.append(m); if (y.body.length > 260) BVE.uzunMetin(m, 4); }
      // P10: değerlendirme bildirimi (giriş gerekir; kendi ilanının sahibi de bildirebilir)
      if (y.id && window.BVBildir) {
        const durum = el("p", "v2-durum");
        durum.setAttribute("role", "status");
        const dugme = el("button", "v2-yorum__bildir", "Bildir");
        dugme.type = "button";
        dugme.setAttribute("aria-label", y.author + " adlı kişinin değerlendirmesini bildir");
        dugme.addEventListener("click", () => {
          if (!oturum.girisli) { BVOturum.ac({ donus: "ilan.html" + location.search + "#yorumlar" }); return; }
          window.BVBildir.ac({
            baslik: "Değerlendirmeyi bildir",
            hedef: { targetType: "review", reviewId: y.id },
            nedenler: ["fake_review", "harassment", "spam", "other"],
            acan: dugme,
            sonra: (m) => { durum.textContent = m; },
          });
        });
        li.append(dugme, durum);
      }
      satirlar.push(li);
    });
    if (r.items.length > 1) {
      const et = el("label", "", "Sırala"), sec = document.createElement("select");
      sec.id = "yorum-sira";
      et.htmlFor = sec.id;
      [["yeni", "En yeni"], ["yuksek", "En yüksek puan"], ["dusuk", "En düşük puan"]].forEach(([v, m]) => sec.add(new Option(m, v)));
      sec.addEventListener("change", () => { secim.sira = sec.value; yenile(null); });
      arac.append(et, sec);
    }
    yenile();
    kutu.replaceChildren(ozet, arac, liste);
  }

  function benzerleriCiz() {
    const b = veri.similar;
    $("[data-benzer-bolum]").hidden = !b.length;
    $("[data-benzer-liste]").replaceChildren(...b.map((x) => window.BVKart.olustur(x, {
      favori: favoriler.has(x.id), mesafe: x.distanceKm !== null ? "bu ilana " + mesafe(x.distanceKm) : "",
    })));
  }
  $("[data-benzer-liste]").addEventListener("click", (o) => {
    const d = o.target.closest("[data-favori]");
    if (!d) return;
    const id = Number(d.dataset.favori), ekle = !favoriler.has(id);
    if (!oturum.girisli) { BVE.girise(); return; }
    BVE.kalpAt(d, ekle);
    BVE.favoriYap(id, ekle, d.dataset.ad);
  });

  /* -------------------------------------------------------------------
     4. GALERİ
     ------------------------------------------------------------------- */
  const galeriImg = $("[data-galeri-img]");
  const galeriNot = $("[data-galeri-not]");
  const kucukler = $("[data-galeri-kucukler]");
  let gorselSira = 0;
  const konseptMi = (g) => /^Kullanım fikri, konsept görsel/.test(g.alt);
  function gorselNotu(g) {
    if (konseptMi(g)) return "Kullanım fikri";
    const m = /yakın plan: (.+?)\.?$/.exec(g.alt || "");
    return m ? "Yakın plan: " + m[1] : "";
  }

  function galeriCiz() {
    const g = veri.listing.images;
    $("[data-galeri]").hidden = !g.length;
    if (!g.length) return;
    kucukler.hidden = g.length < 2;
    kucukler.replaceChildren(...g.map((x, i) => {
      const li = el("li");
      const d = el("button", "v2-galeri__kucuk");
      d.type = "button";
      d.dataset.sira = String(i);
      d.setAttribute("aria-label", "Fotoğraf " + (i + 1) + " / " + g.length + (konseptMi(x) ? " (kullanım fikri)" : ""));
      const img = document.createElement("img");
      img.src = x.src;
      img.alt = "";
      img.width = 160;
      img.height = 120;
      img.loading = "lazy";
      img.decoding = "async";
      d.append(img);
      li.append(d);
      return li;
    }));
    gorselGoster(0);
  }
  /** Yeni görsel hazır olunca değişir (boş kare görünmez), kısa bir solma ya da kayma ile. */
  function gorselDegistir(img, src, yon) {
    if (img.getAttribute("src") === src) return;
    const ilk = !img.getAttribute("src");
    img.dataset.istenen = src;
    const tak = () => {
      if (img.dataset.istenen !== src) return; // bu arada başka görsel istendi
      img.src = src;
      if (!ilk && !azalt() && img.animate) {
        img.animate([{ opacity: 0.25, transform: yon ? "translateX(" + yon * 28 + "px)" : "none" }, { opacity: 1, transform: "none" }], { duration: 240, easing: "cubic-bezier(0.23,1,0.32,1)" });
      }
    };
    if (ilk) { tak(); return; }
    const on = new Image();
    on.src = src;
    on.decode().then(tak, tak);
  }
  function gorselGoster(i) {
    const g = veri.listing.images;
    gorselSira = (i + g.length) % g.length;
    const x = g[gorselSira];
    gorselDegistir(galeriImg, x.src, 0);
    galeriImg.alt = x.alt;
    galeriNot.textContent = gorselNotu(x);
    kucukler.querySelectorAll("button").forEach((d, j) => {
      if (j === gorselSira) d.setAttribute("aria-current", "true"); else d.removeAttribute("aria-current");
    });
    $("[data-galeri-buyut-metin]").textContent = "Büyüt";
    $("[data-galeri-ana]").setAttribute("aria-label", "Fotoğrafı büyüt: " + (gorselSira + 1) + " / " + g.length);
  }
  kucukler.addEventListener("click", (o) => {
    const d = o.target.closest("[data-sira]");
    if (d) gorselGoster(Number(d.dataset.sira));
  });

  const isik = $("[data-isik]");
  const isikImg = $("[data-isik-img]");
  const isikSahne = $("[data-isik-sahne]");
  const isikYakin = $("[data-isik-yakin]");
  let isikTetik = null;
  function isikCiz(yon) {
    const g = veri.listing.images;
    const x = g[gorselSira];
    if (isik.open) gorselDegistir(isikImg, x.src, yon || 0); else { isikImg.dataset.istenen = x.src; isikImg.src = x.src; }
    isikImg.alt = x.alt;
    $("[data-isik-baslik]").textContent = veri.listing.title;
    $("[data-isik-sayac]").textContent = (gorselSira + 1) + " / " + g.length;
    $("[data-isik-not]").textContent = gorselNotu(x);
    $("[data-isik-onceki]").hidden = g.length < 2;
    $("[data-isik-sonraki]").hidden = g.length < 2;
    yakinlastir(false);
  }
  function yakinlastir(acik) {
    // Küçük dosya da gerçekten büyür: sığan halinin en az 1,8 katı
    const sigan = acik ? isikImg.clientWidth : 0;
    isikSahne.classList.toggle("v2-isik__sahne--yakin", acik);
    isikImg.style.width = acik && sigan ? Math.max(isikImg.naturalWidth, Math.round(sigan * 1.8)) + "px" : "";
    if (acik) { isikSahne.scrollLeft = (isikSahne.scrollWidth - isikSahne.clientWidth) / 2; isikSahne.scrollTop = (isikSahne.scrollHeight - isikSahne.clientHeight) / 2; }
    isikYakin.setAttribute("aria-pressed", String(acik));
    isikYakin.textContent = acik ? "Sığdır" : "Yakınlaştır";
    if (acik) {
      // Yakınlaştırınca görselin ortasından başla
      requestAnimationFrame(() => {
        isikSahne.scrollLeft = (isikSahne.scrollWidth - isikSahne.clientWidth) / 2;
        isikSahne.scrollTop = (isikSahne.scrollHeight - isikSahne.clientHeight) / 2;
      });
    }
  }
  $("[data-galeri-ana]").addEventListener("click", (o) => {
    isikTetik = o.currentTarget;
    isikCiz();
    isik.showModal();
  });
  isikYakin.addEventListener("click", () => yakinlastir(isikYakin.getAttribute("aria-pressed") !== "true"));
  /* Yakınken sürükleyerek gezilir, sığdırılmışken yana sürükleyince fotoğraf değişir; kısa basış yakınlaştırır. */
  let surukle = null;
  isikImg.draggable = false;
  isikSahne.addEventListener("pointerdown", (o) => {
    if (o.button) return;
    surukle = { x: o.clientX, y: o.clientY, sl: isikSahne.scrollLeft, st: isikSahne.scrollTop, oynadi: false, yakin: isikYakin.getAttribute("aria-pressed") === "true", img: o.target === isikImg };
    if (o.pointerType === "mouse" || !surukle.yakin) isikSahne.setPointerCapture(o.pointerId);
  });
  isikSahne.addEventListener("pointermove", (o) => {
    if (!surukle) return;
    const dx = o.clientX - surukle.x, dy = o.clientY - surukle.y;
    if (Math.abs(dx) + Math.abs(dy) > 6) surukle.oynadi = true;
    if (!surukle.oynadi) return;
    if (surukle.yakin) { if (o.pointerType === "mouse") { isikSahne.scrollLeft = surukle.sl - dx; isikSahne.scrollTop = surukle.st - dy; } }
    else if (veri.listing.images.length > 1) isikImg.style.transform = "translateX(" + dx + "px)";
  });
  function birak(o) {
    if (!surukle) return;
    const s0 = surukle, dx = o.clientX - s0.x;
    surukle = null;
    if (!s0.oynadi) { if (o.type === "pointerup" && s0.img) yakinlastir(!s0.yakin); return; }
    if (s0.yakin) return;
    isikImg.style.transform = "";
    if (veri.listing.images.length > 1 && Math.abs(dx) > 70 && o.type === "pointerup") { const yon = dx < 0 ? 1 : -1; gorselGoster(gorselSira + yon); isikCiz(yon); }
    else if (!azalt() && isikImg.animate) isikImg.animate([{ transform: "translateX(" + dx + "px)" }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(0.23,1,0.32,1)" });
  }
  isikSahne.addEventListener("pointerup", birak);
  isikSahne.addEventListener("pointercancel", birak);
  $("[data-isik-kapat]").addEventListener("click", () => isik.close());
  $("[data-isik-onceki]").addEventListener("click", () => { gorselGoster(gorselSira - 1); isikCiz(-1); });
  $("[data-isik-sonraki]").addEventListener("click", () => { gorselGoster(gorselSira + 1); isikCiz(1); });
  isik.addEventListener("keydown", (o) => {
    if (veri.listing.images.length < 2) return;
    if (o.key === "ArrowLeft" && isikYakin.getAttribute("aria-pressed") !== "true") { o.preventDefault(); gorselGoster(gorselSira - 1); isikCiz(-1); }
    if (o.key === "ArrowRight" && isikYakin.getAttribute("aria-pressed") !== "true") { o.preventDefault(); gorselGoster(gorselSira + 1); isikCiz(1); }
  });
  isik.addEventListener("close", () => { if (isikTetik) isikTetik.focus(); });
  isik.addEventListener("click", (o) => { if (o.target === isik) isik.close(); });

  /* -------------------------------------------------------------------
     5. HARİTA
     ------------------------------------------------------------------- */
  function haritaKur() {
    const kutu = $("[data-harita]");
    const hata = $("[data-harita-hata]");
    const a = veri.listing.approx;
    const yedek = (m) => { hata.textContent = m; hata.hidden = false; kutu.hidden = true; };
    if (!a) { yedek("Bu ilan için harita konumu yok. Semt adı yukarıda yazıyor."); return; }
    if (!window.L || typeof window.L.map !== "function") { yedek("Harita şu an yüklenemedi. Semt adı yukarıda yazıyor."); return; }
    try {
      const L = window.L;
      const harita = L.map(kutu, { zoomControl: true, scrollWheelZoom: false, keyboard: true, attributionControl: true, minZoom: 11, maxZoom: 15 })
        .setView([a.lat, a.lng], 14);
      harita.attributionControl.setPrefix('<a href="https://leafletjs.com" rel="noopener">Leaflet</a>').setPosition("bottomleft"); // sağ altta asistan balonu var
      let karoHatasi = 0;
      const karolar = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 15,
        minZoom: 11,
        referrerPolicy: "strict-origin-when-cross-origin", // OSM kuralı: geçerli Referer; yalnız site kökü gider
        crossOrigin: false,
        attribution: '© <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap katkıda bulunanlar</a>',
      });
      karolar.on("tileerror", () => {
        karoHatasi++;
        if (karoHatasi === 4) { hata.textContent = "Harita görüntüsü yüklenemiyor (OpenStreetMap'e ulaşılamadı). Semt adı yukarıda yazıyor."; hata.hidden = false; }
      });
      karolar.addTo(harita);
      L.circle([a.lat, a.lng], { radius: 700, className: "v2-yaricap v2-yaricap--ilan", interactive: false }).addTo(harita);
      harita.once("focus click", () => harita.scrollWheelZoom.enable());
      if ("ResizeObserver" in window) new ResizeObserver(() => harita.invalidateSize()).observe(kutu);
    } catch (e) {
      yedek("Harita şu an yüklenemedi. Semt adı yukarıda yazıyor.");
    }
  }

  /* -------------------------------------------------------------------
     6. TAKVİM
     ------------------------------------------------------------------- */
  const form = $("[data-rez-form]");
  const alisGirdi = $("[data-rez-alis]");
  const iadeGirdi = $("[data-rez-iade]");
  const rezHata = $("[data-rez-hata]");
  const rezDurum = $("[data-rez-durum]");
  // Özet (tarih + toplam) döküm zaten görünürken yalnızca ekran okuyucuya okunur
  function durumYaz(metin, ozet) { rezDurum.textContent = metin; rezDurum.classList.toggle("v2-gizli", !!ozet); }
  const takvimGovde = $("[data-takvim-govde]");
  const takvimAy = $("[data-takvim-ay]");
  let kapali = new Set();          // kiralanamayan günler (gece olarak)
  let secim = { alis: "", iade: "" };
  let gosterilenAy = "";           // YYYY-MM-01
  let odakGun = "";
  let sonGun = "";                 // takvimin son günü (sunucudan)

  function kapaliKur() {
    kapali = new Set();
    veri.calendar.unavailable.forEach((a) => {
      for (let d = a.start; d < a.end; d = gunEkle(d, 1)) kapali.add(d);
    });
    sonGun = veri.calendar.to;
  }
  const aralikBos = (bas, bit) => {
    for (let d = bas; d < bit; d = gunEkle(d, 1)) if (kapali.has(d)) return false;
    return true;
  };
  const ayBasi = (d) => d.slice(0, 8) + "01";
  const ayEkle = (ay, n) => {
    const t = gunTarih(ay);
    t.setUTCMonth(t.getUTCMonth() + n);
    return t.toISOString().slice(0, 10);
  };

  function gunDurumu(d) {
    if (d < bugun || d > sonGun) return "disari";
    const bekleyenIade = secim.alis && !secim.iade && d > secim.alis;
    if (bekleyenIade) {
      // İade beklenirken en az/en çok gün sınırının dışı seçilemez
      const g = gunFarki(secim.alis, d);
      if (g < veri.listing.minDays || g > veri.listing.maxDays) return "disari";
      return aralikBos(secim.alis, d) ? "secilebilir" : "kapali";
    }
    return kapali.has(d) ? "kapali" : "secilebilir";
  }

  // Alış seçiliyken fare ya da odak bir güne gelince aradaki günler önizlenir (seçim değişmez)
  function aralikOnizle(d) {
    const acik = secim.alis && !secim.iade && d && d > secim.alis && gunDurumu(d) === "secilebilir";
    takvimGovde.querySelectorAll("[data-gun]").forEach((b) => {
      const g = b.dataset.gun;
      b.classList.toggle("bve-gun--on", Boolean(acik && g > secim.alis && g < d));
      b.classList.toggle("bve-gun--on-son", Boolean(acik && g === d));
    });
    if (secim.alis && !secim.iade) {
      const n = acik ? gunFarki(secim.alis, d) : 0;
      $("[data-rez-ipucu]").textContent = n ? aralikYaz(secim.alis, d) + " · " + n + " gün" : kisaTarih(secim.alis) + " alış. İade gününü seç.";
    }
  }
  takvimGovde.addEventListener("pointerover", (o) => { const b = o.target.closest("[data-gun]"); aralikOnizle(b ? b.dataset.gun : ""); });
  takvimGovde.addEventListener("pointerleave", () => aralikOnizle(""));
  takvimGovde.addEventListener("focusin", (o) => { const b = o.target.closest("[data-gun]"); if (b && b.matches(":focus-visible")) aralikOnizle(b.dataset.gun); });

  let cizilenAy = "";
  function ayKaydir() {
    const onceki = cizilenAy;
    cizilenAy = gosterilenAy;
    if (!onceki || onceki === gosterilenAy || azalt() || !takvimGovde.animate) return;
    const yon = gosterilenAy > onceki ? 1 : -1;
    takvimGovde.getAnimations().forEach((a) => a.cancel());
    takvimGovde.animate([{ opacity: 0, transform: "translateX(" + yon * 18 + "px)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: "cubic-bezier(0.23,1,0.32,1)" });
  }

  function takvimCiz(odakla) {
    takvimAy.textContent = AY_YIL.format(gunTarih(gosterilenAy));
    $("[data-takvim-onceki]").disabled = gosterilenAy <= ayBasi(bugun);
    $("[data-takvim-sonraki]").disabled = gosterilenAy >= ayBasi(sonGun);
    const ilk = gunTarih(gosterilenAy);
    const bosluk = (ilk.getUTCDay() + 6) % 7; // pazartesi başlar
    const ayUzunluk = new Date(Date.UTC(ilk.getUTCFullYear(), ilk.getUTCMonth() + 1, 0)).getUTCDate();
    if (!odakGun || ayBasi(odakGun) !== gosterilenAy) {
      odakGun = secim.alis && ayBasi(secim.alis) === gosterilenAy ? secim.alis
        : ayBasi(bugun) === gosterilenAy ? bugun : gosterilenAy;
    }
    const satirlar = [];
    let tr = el("tr");
    for (let i = 0; i < bosluk; i++) tr.append(el("td"));
    for (let g = 1; g <= ayUzunluk; g++) {
      const d = gosterilenAy.slice(0, 8) + String(g).padStart(2, "0");
      const td = el("td");
      const durum = gunDurumu(d);
      const b = el("button", "v2-gun", String(g));
      b.type = "button";
      b.dataset.gun = d;
      b.tabIndex = d === odakGun ? 0 : -1;
      const secili = d === secim.alis || d === secim.iade;
      const arada = secim.alis && secim.iade && d > secim.alis && d < secim.iade;
      if (d === secim.alis) b.classList.add("v2-gun--bas");
      if (d === secim.iade) b.classList.add("v2-gun--bit");
      if (arada) b.classList.add("v2-gun--ara");
      if (durum !== "secilebilir") { b.classList.add(durum === "kapali" ? "v2-gun--kapali" : "v2-gun--disari"); b.setAttribute("aria-disabled", "true"); }
      if (d === bugun) b.classList.add("v2-gun--bugun");
      td.setAttribute("aria-selected", String(secili || Boolean(arada)));
      let etiket = UZUN.format(gunTarih(d));
      if (d === secim.alis) etiket += ", alış günü";
      else if (d === secim.iade) etiket += ", iade günü";
      else if (arada) etiket += ", seçili";
      if (durum === "kapali") etiket += ", müsait değil";
      else if (durum === "disari") etiket += ", seçilemez";
      b.setAttribute("aria-label", etiket);
      td.append(b);
      tr.append(td);
      if ((bosluk + g) % 7 === 0) { satirlar.push(tr); tr = el("tr"); }
    }
    if (tr.children.length) { while (tr.children.length < 7) tr.append(el("td")); satirlar.push(tr); }
    takvimGovde.replaceChildren(...satirlar);
    ayKaydir();
    if (odakla) {
      const b = takvimGovde.querySelector('[data-gun="' + odakGun + '"]');
      if (b) b.focus();
    }
  }

  function odakTasi(yeni) {
    if (yeni < bugun) yeni = bugun;
    if (yeni > sonGun) yeni = sonGun;
    odakGun = yeni;
    if (ayBasi(yeni) !== gosterilenAy) gosterilenAy = ayBasi(yeni);
    takvimCiz(true);
  }
  takvimGovde.addEventListener("keydown", (o) => {
    const b = o.target.closest("[data-gun]");
    if (!b) return;
    const d = b.dataset.gun;
    const hareket = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[o.key];
    if (hareket) { o.preventDefault(); odakTasi(gunEkle(d, hareket)); return; }
    const hafta = (gunTarih(d).getUTCDay() + 6) % 7;
    if (o.key === "Home") { o.preventDefault(); odakTasi(gunEkle(d, -hafta)); }
    else if (o.key === "End") { o.preventDefault(); odakTasi(gunEkle(d, 6 - hafta)); }
    else if (o.key === "PageUp") { o.preventDefault(); odakTasi(ayEkle(d, -1)); }
    else if (o.key === "PageDown") { o.preventDefault(); odakTasi(ayEkle(d, 1)); }
  });
  takvimGovde.addEventListener("click", (o) => {
    const b = o.target.closest("[data-gun]");
    if (!b) return;
    gunSec(b.dataset.gun);
  });
  $("[data-takvim-onceki]").addEventListener("click", () => { gosterilenAy = ayEkle(gosterilenAy, -1); odakGun = ""; takvimCiz(false); });
  $("[data-takvim-sonraki]").addEventListener("click", () => { gosterilenAy = ayEkle(gosterilenAy, 1); odakGun = ""; takvimCiz(false); });

  function gunSec(d) {
    const durum = gunDurumu(d);
    odakGun = d;
    if (durum === "disari") {
      const l = veri.listing;
      const sinirda = d >= bugun && d <= sonGun && secim.alis && !secim.iade && d > secim.alis;
      hataYaz(sinirda ? "İade günü, alıştan " + l.minDays + "–" + l.maxDays + " gün sonrası olabilir." : "Bu gün seçilemez: geçmiş ya da bir yıldan uzak.");
      takvimCiz(true);
      return;
    }
    if (!secim.alis || secim.iade || d <= secim.alis) {
      if (kapali.has(d)) { hataYaz(kisaTarih(d) + " günü müsait değil. Başka bir alış günü seç."); takvimCiz(true); return; }
      secimYap(d, "", { odak: true });
      durumYaz("Alış günü: " + kisaTarih(d) + ". Şimdi iade gününü seç.", true); // görünen metin ipucunda, bu yalnız ekran okuyucuya
      return;
    }
    if (!aralikBos(secim.alis, d)) {
      hataYaz("Seçtiğin aralıkta müsait olmayan günler var. Daha erken bir iade günü seç.");
      takvimCiz(true);
      return;
    }
    secimYap(secim.alis, d, { odak: true });
  }

  function hataYaz(m) {
    rezHata.textContent = m;
    alisGirdi.setAttribute("aria-invalid", m ? "true" : "false");
    iadeGirdi.setAttribute("aria-invalid", m ? "true" : "false");
  }

  /** Seçimi uygular: alanlar, takvim, adres çubuğu (replaceState), fiyat dökümü. */
  function secimYap(alis, iade, secenek) {
    secim = { alis: alis, iade: iade };
    alisGirdi.value = alis;
    iadeGirdi.value = iade;
    iadeGirdi.min = alis ? gunEkle(alis, 1) : gunEkle(bugun, 1);
    hataYaz("");
    durumYaz("");
    if (alis && ayBasi(alis) !== gosterilenAy && !(secenek && secenek.odak)) gosterilenAy = ayBasi(alis);
    takvimCiz(Boolean(secenek && secenek.odak));
    const p = new URLSearchParams(location.search);
    if (alis && iade) { p.set("alis", alis); p.set("iade", iade); } else { p.delete("alis"); p.delete("iade"); }
    history.replaceState(history.state, "", "ilan.html?" + p.toString());
    ipucuYaz();
    girisBagGuncelle();
    if (alis && !iade) aralikOnizle("");
    fiyatIste();
  }

  function ipucuYaz() {
    const l = veri.listing;
    const ip = $("[data-rez-ipucu]");
    if (secim.alis && secim.iade) {
      const g = gunFarki(secim.alis, secim.iade);
      ip.textContent = aralikYaz(secim.alis, secim.iade) + " · " + g + " gün";
    } else {
      ip.textContent = (l.minDays === l.maxDays ? l.minDays + " gün" : l.minDays + "–" + l.maxDays + " gün") + " kiralanabilir.";
    }
  }

  /** Alanlarda geçersiz seçim: hata yazılır, eski döküm ve paylaşım adresindeki tarihler düşer. */
  function gecersizSecim(mesaj, yeni) {
    secim = yeni || { alis: "", iade: "" };
    teklifNo++;
    teklif = null;
    dokum.hidden = true;
    durumYaz("");
    takvimCiz(false);
    const p = new URLSearchParams(location.search);
    p.delete("alis"); p.delete("iade");
    history.replaceState(history.state, "", "ilan.html?" + p.toString());
    ipucuYaz();
    girisBagGuncelle();
    altCubukYaz();
    hataYaz(mesaj);
  }

  function girdiDegisti() {
    const a = alisGirdi.value;
    const i = iadeGirdi.value;
    if (a && (!gecerliTarih(a) || a < bugun)) { gecersizSecim("Alış tarihi bugünden önce olamaz."); return; }
    if (a && kapali.has(a)) { gecersizSecim(kisaTarih(a) + " günü müsait değil. Başka bir alış günü seç."); return; }
    if (a && i) {
      if (!gecerliTarih(i) || i <= a) { gecersizSecim("İade, alıştan en az bir gün sonra olmalı.", { alis: a, iade: "" }); return; }
      const g = gunFarki(a, i);
      const l = veri.listing;
      if (g < l.minDays) { gecersizSecim("Bu eşya en az " + l.minDays + " gün kiralanabilir.", { alis: a, iade: "" }); return; }
      if (g > l.maxDays) { gecersizSecim("Bu eşya en çok " + l.maxDays + " gün kiralanabilir.", { alis: a, iade: "" }); return; }
      if (!aralikBos(a, i)) { gecersizSecim("Seçtiğin aralıkta müsait olmayan günler var. Takvimde kapalı günleri görebilirsin.", { alis: a, iade: "" }); return; }
    }
    if (a && ayBasi(a) !== gosterilenAy) gosterilenAy = ayBasi(a);
    secimYap(a, a ? i : "");
  }
  alisGirdi.addEventListener("change", girdiDegisti);
  iadeGirdi.addEventListener("change", girdiDegisti);

  /* -------------------------------------------------------------------
     7. FİYAT
     ------------------------------------------------------------------- */
  const dokum = $("[data-dokum]");
  let teklif = null;        // { start, end, quote } — son geçerli sunucu dökümü
  let teklifNo = 0;
  let sonToplam = 0;

  function dokumSatirlari(q) {
    const satir = (dt, dd, sinif) => {
      const d = el("div", sinif || "");
      d.append(el("dt", "", dt), el("dd", "", dd));
      return d;
    };
    const s = [satir(tl(q.dailyPriceKurus) + " × " + q.days + " gün", tl(q.subtotalKurus))];
    if (q.discountKurus) s.push(satir("İndirim", "−" + tl(q.discountKurus)));
    s.push(satir("Hizmet bedeli", q.serviceFeeKurus ? tl(q.serviceFeeKurus) : "Alınmıyor"));
    s.push(satir("Kira toplamı", tl(q.totalKurus), "v2-dokum__toplam"));
    return s;
  }
  const depozitoMetni = (q) => (q.depositKurus
    ? "Ayrıca " + tl(q.depositKurus) + " depozito: toplama dahil değil, eşya hasarsız iade edilince geri verilir."
    : "Bu ilanda depozito yok.");

  async function fiyatIste() {
    const no = ++teklifNo;
    teklif = null;
    altCubukYaz();
    if (!secim.alis || !secim.iade) { dokum.hidden = true; return; }
    if (dokum.hidden) durumYaz("Fiyat hesaplanıyor…", true); else dokum.classList.add("bve-tazeleniyor");
    try {
      const r = await api("/api/listings/" + ilanId + "/quote?start=" + secim.alis + "&end=" + secim.iade);
      if (no !== teklifNo) return;
      teklif = r;
      $("[data-dokum-liste]").replaceChildren(...dokumSatirlari(r.quote));
      const ilkDokum = dokum.hidden;
      dokum.classList.remove("bve-tazeleniyor");
      if (!ilkDokum) BVE.say($("[data-dokum-liste] .v2-dokum__toplam dd"), r.quote.totalKurus, tl, sonToplam);
      sonToplam = r.quote.totalKurus;
      $("[data-dokum-depozito]").textContent = depozitoMetni(r.quote);
      dokum.hidden = false;
      if (ilkDokum && !azalt() && dokum.animate) dokum.animate([{ opacity: 0, transform: "translateY(-6px)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: "cubic-bezier(0.23,1,0.32,1)" });
      durumYaz(aralikYaz(r.start, r.end) + ", " + r.quote.days + " gün: kira toplamı " + tl(r.quote.totalKurus) + ".", true);
    } catch (e) {
      if (no !== teklifNo) return;
      dokum.hidden = true;
      durumYaz("");
      if (e.alanlar) hataYaz(e.alanlar.end || e.alanlar.start || e.message);
      else if (e.kod === "DATES_UNAVAILABLE") { hataYaz(e.message); takvimiTazele(); }
      else if (e.durum === 410) durumGoster("Bu ilan şu an yayında değil", "Eşya sahibi ilanı az önce duraklattı. Benzer eşyaları Keşfet'te bulabilirsin.", false);
      else hataYaz(e.durum === 0 ? e.message : "Fiyat hesaplanamadı. Biraz sonra yeniden dene.");
    }
    altCubukYaz();
  }

  /** Takvimi sunucudan yeniden okur (araya başka kiralama girdiyse). */
  async function takvimiTazele() {
    try {
      veri = Object.assign(veri, await api("/api/listings/" + ilanId));
      kapaliKur();
      takvimCiz(false);
      talepleriCiz();
    } catch (e) { /* sessiz: mevcut takvim kalır */ }
  }

  /* -------------------------------------------------------------------
     8. TALEP
     ------------------------------------------------------------------- */
  const gonderDugme = $("[data-rez-gonder]");
  const girisBag = $("[data-rez-giris]");
  const onay = $("[data-onay]");
  const onayHata = $("[data-onay-hata]");
  const onayGonder = $("[data-onay-gonder]");
  let istekAnahtari = null;

  function yeniAnahtar() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    const b = new Uint8Array(18);
    crypto.getRandomValues(b);
    return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  }

  function panelCiz() {
    const l = veri.listing;
    $("[data-rez-gunluk]").textContent = tl(l.dailyPriceKurus);
    $("[data-rez-depozito]").textContent = l.depositKurus ? "+ " + tl(l.depositKurus) + " iade edilebilir depozito" : "Depozito yok";
    const sahip = Boolean(veri.viewer && veri.viewer.isOwner);
    $("[data-rez-sahip]").hidden = !sahip;
    form.hidden = sahip;
    alisGirdi.min = bugun;
    alisGirdi.max = veri.calendar.to;
    iadeGirdi.min = gunEkle(bugun, 1);
    iadeGirdi.max = veri.calendar.to;
    kapaliKur();
    gosterilenAy = ayBasi(bugun);
    girisDurumu();
    talepleriCiz();

    // Adresle gelen tarihler (paylaşılan bağlantı, girişten dönüş)
    const a = parametre.get("alis") || "";
    const i = parametre.get("iade") || "";
    if (!sahip && gecerliTarih(a) && gecerliTarih(i) && a >= bugun && i > a && aralikBos(a, i)) {
      gosterilenAy = ayBasi(a);
      secimYap(a, i);
    } else {
      if (a || i) {
        const p = new URLSearchParams(location.search);
        p.delete("alis"); p.delete("iade");
        history.replaceState(history.state, "", "ilan.html?" + p.toString());
        if (!sahip && (a || i)) hataYaz("Bağlantıdaki tarihler artık seçilemiyor. Yeni tarih seç.");
      }
      takvimCiz(false);
      ipucuYaz();
    }
  }

  function girisDurumu() {
    gonderDugme.hidden = !oturum.girisli;
    girisBag.hidden = oturum.girisli;
    girisBagGuncelle();
  }
  function girisBagGuncelle() {
    const p = new URLSearchParams({ id: String(ilanId) });
    if (secim.alis && secim.iade) { p.set("alis", secim.alis); p.set("iade", secim.iade); }
    girisBag.href = "giris.html?donus=" + encodeURIComponent("ilan.html?" + p.toString());
  }

  form.addEventListener("submit", async (o) => {
    o.preventDefault();
    if (gonderDugme.disabled) return;
    if (!secim.alis || !secim.iade) {
      hataYaz(secim.alis ? "İade gününü seç." : "Önce alış ve iade tarihini seç.");
      (secim.alis ? iadeGirdi : alisGirdi).focus();
      return;
    }
    if (!teklif) {
      if (!rezHata.textContent) hataYaz("Fiyat henüz hesaplanmadı. Biraz bekleyip yeniden dene.");
      return;
    }
    // Göndermeden hemen önce günler ve fiyat sunucuda yeniden denetlenir
    BVE.bekle(gonderDugme, "Günler denetleniyor…");
    await fiyatIste();
    BVE.birak(gonderDugme);
    if (teklif) onayAc(); else { await takvimiTazele(); alisGirdi.focus(); }
  });

  function onayAc() {
    const q = teklif.quote;
    $("[data-onay-ilan]").textContent = veri.listing.title;
    $("[data-onay-tarih]").textContent = aralikYaz(teklif.start, teklif.end) + " · " + q.days + " gün";
    $("[data-onay-dokum]").replaceChildren(...dokumSatirlari(q));
    $("[data-onay-depozito]").textContent = depozitoMetni(q);
    // Kiralayan bilgisi hesaptan gelir; hesapta yalnız ad varsa soyad burada tamamlanır
    if (!onayAd.value) onayAd.value = (oturum.ad || "").replace(/\s*\(demo\)\s*$/, "");
    adHatasi("");
    const sahip = veri.owner ? veri.owner.displayName.replace(/\s*\(demo\)\s*$/, "") : "BendeVar üyesi";
    $("[data-onay-kisiler]").replaceChildren(...[["E\u2011postan", oturum.eposta || "—"], ["Eşya sahibi", sahip]].map(([ad, deger]) => { const d = el("div"); d.append(el("dt", "", ad), el("dd", "", deger)); return d; }));
    onayHata.hidden = true;
    onayGonder.disabled = false;
    onayGonder.textContent = "Talebi gönder";
    istekAnahtari = yeniAnahtar();
    onay.showModal();
  }
  const onayAd = $("[data-onay-ad]");
  function adHatasi(m) {
    const p = $("[data-onay-ad-hata]");
    p.textContent = m;
    p.hidden = !m;
    if (m) onayAd.setAttribute("aria-invalid", "true"); else onayAd.removeAttribute("aria-invalid");
  }
  onayAd.addEventListener("input", () => adHatasi(""));
  $("[data-onay-form]").addEventListener("submit", (o) => { o.preventDefault(); onayGonder.click(); }); // Enter formu kapatmaz, gönderir
  $("[data-onay-kapat]").addEventListener("click", () => onay.close());
  $("[data-onay-vazgec]").addEventListener("click", () => onay.close());
  let onayOdakAtla = false; // başarılı gönderimden sonra odak yeni talebe gider, düğmeye dönmez
  onay.addEventListener("close", () => {
    if (onayOdakAtla) { onayOdakAtla = false; return; }
    if (!gonderDugme.hidden) gonderDugme.focus(); else if (!girisBag.hidden) girisBag.focus();
  });

  function onayHatasi(m) {
    onayHata.textContent = m;
    onayHata.hidden = false;
    onayHata.focus();
  }

  onayGonder.addEventListener("click", async () => {
    if (onayGonder.disabled) return;
    const adSoyad = onayAd.value.trim().replace(/\s+/g, " ");
    if (!/\S{2,} \S{2,}/.test(adSoyad)) { adHatasi("Adını ve soyadını yaz."); onayAd.focus(); return; }
    onayGonder.disabled = true;
    onayGonder.textContent = "Gönderiliyor…";
    onayHata.hidden = true;
    try {
      const r = await api("/api/rentals", {
        method: "POST",
        headers: { "content-type": "application/json", "x-csrf-token": oturum.csrf },
        body: JSON.stringify({
          listingId: ilanId,
          start: teklif.start,
          end: teklif.end,
          requestKey: istekAnahtari,
          expectedTotalKurus: teklif.quote.totalKurus,
          renterName: adSoyad,
        }),
      });
      veri.viewer = veri.viewer || { isOwner: false, favorite: false, reported: false, requests: [] };
      const k = r.rental;
      if (!veri.viewer.requests.some((x) => x.id === k.id)) {
        veri.viewer.requests.push({ id: k.id, start: k.start, end: k.end, days: k.days, status: k.status, stage: k.stage, stageLabel: k.stageLabel, totalKurus: k.totalKurus });
      }
      onayOdakAtla = true;
      BVE.bildir("Talebin alındı. Talep no. " + k.id + ".", { tur: "basari", eylem: { ad: "Ayrıntı", fn: () => { location.href = "kiralama.html?id=" + k.id; } } });
      onay.close();
      secimYap("", "");
      talepleriCiz({ yeni: k.id });
    } catch (e) {
      onayGonder.disabled = false;
      onayGonder.textContent = "Talebi gönder";
      if (e.kod === "PRICE_CHANGED" && e.yanit && e.yanit.quote) {
        teklif = { start: teklif.start, end: teklif.end, quote: e.yanit.quote };
        $("[data-onay-dokum]").replaceChildren(...dokumSatirlari(e.yanit.quote));
        $("[data-onay-depozito]").textContent = depozitoMetni(e.yanit.quote);
        $("[data-dokum-liste]").replaceChildren(...dokumSatirlari(e.yanit.quote));
        istekAnahtari = yeniAnahtar();
        onayHatasi("Fiyat güncellendi: yeni kira toplamı " + tl(e.yanit.quote.totalKurus) + ". Kontrol edip yeniden gönder.");
      } else if (e.kod === "DATES_UNAVAILABLE") {
        onayHatasi(e.message);
        takvimiTazele();
      } else if (e.durum === 401) {
        oturum = { girisli: false, csrf: null };
        girisDurumu();
        onayHatasi("Oturumun kapanmış. Talep göndermek için yeniden giriş yap; seçtiğin tarihler korunur.");
      } else if (e.durum === 410) {
        onayHatasi("Bu ilan az önce kiralamaya kapandı. Talep gönderilemedi.");
      } else if (e.durum === 429) {
        onayHatasi("Çok fazla deneme yapıldı. Biraz bekleyip yeniden dene.");
      } else if (e.alanlar && e.alanlar.renterName) {
        adHatasi(e.alanlar.renterName);
        onayAd.focus();
      } else {
        onayHatasi(e.message);
      }
    }
  });

  // Bu sayfadaki taleplerin durumu: eşya sahibi ya da BendeVar ekibi değiştirince kendiliğinden güncellenir
  window.BV.canli(async () => {
    const acik = (veri && veri.viewer && veri.viewer.requests) || [];
    if (!oturum.girisli || !acik.length || onay.open) return;
    const guncel = (await api("/api/me/rentals")).rentals;
    let degisti = false;
    for (const t of acik) {
      const g = guncel.find((x) => x.id === t.id);
      if (g && (g.stage !== t.stage || g.status !== t.status)) { t.status = g.status; t.stage = g.stage; t.stageLabel = g.stageLabel; degisti = true; }
    }
    if (degisti) talepleriCiz();
  });

  function talepleriCiz(secenek) {
    const kutu = $("[data-taleplerim]");
    const talepler = (veri.viewer && veri.viewer.requests) || [];
    kutu.hidden = !talepler.length;
    $("[data-taleplerim-liste]").replaceChildren(...talepler.map((t) => {
      const li = el("li", "v2-talep");
      const ust = el("p", "v2-talep__ust");
      ust.append(el("strong", "", aralikYaz(t.start, t.end)), el("span", "v2-talep__durum v2-talep__durum--" + t.status, t.stageLabel));
      li.append(ust, el("p", "v2-talep__alt", "Talep no. " + t.id + " · " + t.days + " gün · kira " + tl(t.totalKurus)));
      if (secenek && secenek.yeni === t.id) {
        li.classList.add("v2-talep--yeni");
        if (window.BVKapi) li.prepend(window.BVKapi.cizim("zil"));
        li.append(el("p", "v2-talep__not", "Kapıyı çaldın. Talebin alındı ve eşya sahibine iletildi. Ödeme alınmadı. Eşya sahibi onaylarsa ödeme adımına geçersin."));
      }
      const bag = el("a", "v2-talep__bag", "Ayrıntı ve sıradaki adım");
      bag.href = "kiralama.html?id=" + t.id;
      li.append(bag);
      if (t.status === "pending") {
        const d = el("button", "v2-dugme v2-dugme--kucuk v2-dugme--ikincil", "Talebi geri çek");
        d.type = "button";
        d.dataset.geriCek = String(t.id);
        li.append(d);
      }
      return li;
    }));
    if (secenek && secenek.yeni) {
      durumYaz("Kiralama talebin alındı. Talep no. " + secenek.yeni + ".");
      const b = $("[data-taleplerim-baslik]");
      b.focus();
      b.scrollIntoView({ block: "center", behavior: azalt() ? "auto" : "smooth" });
    }
  }

  $("[data-taleplerim-liste]").addEventListener("click", async (o) => {
    const d = o.target.closest("[data-geri-cek]");
    if (!d) return;
    const id = Number(d.dataset.geriCek);
    d.disabled = true;
    d.textContent = "Geri çekiliyor…";
    try {
      const r = await api("/api/rentals/" + id + "/withdraw", {
        method: "POST",
        headers: { "content-type": "application/json", "x-csrf-token": oturum.csrf },
        body: "{}",
      });
      const t = veri.viewer.requests.find((x) => x.id === id);
      if (t) { t.status = r.rental.status; t.stage = r.rental.stage; t.stageLabel = r.rental.stageLabel; }
      talepleriCiz();
      durumYaz("Talep no. " + id + " geri çekildi.");
      $("[data-taleplerim-baslik]").focus();
    } catch (e) {
      d.disabled = false;
      d.textContent = "Talebi geri çek";
      durumYaz(e.durum === 401 ? "Oturumun kapanmış. Yeniden giriş yapıp dene." : e.message);
    }
  });

  /* -------------------------------------------------------------------
     9. EYLEMLER — favori, paylaş, bildir
     ------------------------------------------------------------------- */
  const eylemDurum = $("[data-eylem-durum]");
  const favDugme = $("[data-ilan-favori]");
  const bildirDugme = $("[data-bildir-ac]");

  function yerelFavoriler() {
    try {
      const d = JSON.parse(localStorage.getItem(FAVORI_ANAHTAR) || "[]");
      return Array.isArray(d) ? d.filter((x) => Number.isInteger(x) && x > 0).slice(0, 50) : [];
    } catch (e) { return []; }
  }
  function yerelYaz(ids) {
    try { localStorage.setItem(FAVORI_ANAHTAR, JSON.stringify(ids.slice(0, 50))); } catch (e) { /* depolama kapalı */ }
  }
  function favoriDurumu() {
    const secili = favoriler.has(ilanId);
    window.BVKart.favoriDurumu(favDugme, secili, veri.listing.title);
    $("[data-favori-metin]", favDugme).textContent = secili ? "Favorilerde" : "Favori";
  }

  function eylemleriCiz() {
    favDugme.dataset.favoriSayac = String(ilanId);
    window.BVKart.sayi(ilanId, veri.listing.favoriteCount || 0);
    favoriDurumu();
    bildirDugme.hidden = Boolean(veri.viewer && veri.viewer.isOwner);
  }

  favDugme.addEventListener("click", () => {
    const ekle = !favoriler.has(ilanId);
    // 2026-12-22: favori yalnız üyelere. Girişsiz tıklayan giriş sayfasına gider, girişten sonra bu sayfaya döner.
    if (ekle && !oturum.girisli) {
      BVE.girise(ilanId);
      return;
    }
    BVE.kalpAt(favDugme, ekle);
    if (oturum.girisli) { BVE.favoriYap(ilanId, ekle, veri.listing.title); return; }
    favoriler.delete(ilanId);
    yerelYaz(Array.from(favoriler));
    favoriDurumu();
    BVE.bildir("Favorilerinden çıkarıldı.", { anahtar: "favori" });
  });
  document.addEventListener("bendevar:favori", (o) => {
    if (o.detail.ekli) favoriler.add(o.detail.id); else favoriler.delete(o.detail.id);
    document.querySelectorAll('[data-favori="' + o.detail.id + '"]').forEach((d) => window.BVKart.favoriDurumu(d, o.detail.ekli));
    if (veri && o.detail.id === ilanId) favoriDurumu();
  });

  $("[data-paylas]").addEventListener("click", async (o) => {
    const dugme = o.currentTarget;
    const adres = new URL("ilan.html?id=" + ilanId, location.href).href;
    eylemDurum.textContent = "";
    if (navigator.share) {
      try {
        await navigator.share({ title: veri.listing.title + " | BendeVar", url: adres });
        eylemDurum.textContent = "";
        return;
      } catch (e) {
        if (e && e.name === "AbortError") return; // kullanıcı vazgeçti
      }
    }
    BVE.kopyala(dugme, adres, "İlan bağlantısı kopyalandı.");
  });

  // Bildir penceresi
  const bildir = $("[data-bildir]");
  const bildirForm = $("[data-bildir-form]");
  const bildirGovde = $("[data-bildir-govde]");
  const bildirGiris = $("[data-bildir-giris]");
  const bildirTamam = $("[data-bildir-tamam]");
  const bildirAlt = $("[data-bildir-alt]");
  const bildirHata = $("[data-bildir-hata]");
  const nedenHata = $("[data-bildir-neden-hata]");
  const ayrintiHata = $("[data-bildir-ayrinti-hata]");
  const ayrinti = $("#bildir-ayrinti");

  function bildirKip(kip) {
    bildirGovde.hidden = kip !== "form";
    bildirGiris.hidden = kip !== "giris";
    bildirTamam.hidden = kip !== "tamam";
    bildirAlt.hidden = kip !== "form";
  }
  bildirDugme.addEventListener("click", () => {
    bildirHata.hidden = true;
    nedenHata.hidden = true;
    ayrintiHata.hidden = true;
    ayrinti.removeAttribute("aria-invalid");
    if (!oturum.girisli) {
      bildirKip("giris");
      $("[data-bildir-giris-bag]").href = "giris.html?donus=" + encodeURIComponent("ilan.html?id=" + ilanId);
    } else if (veri.viewer && veri.viewer.reported) {
      bildirKip("tamam");
      bildirTamam.querySelector("p").innerHTML = "<strong>Bu ilanı zaten bildirdin.</strong> Bildirimin incelenmeyi bekliyor.";
    } else {
      bildirForm.reset();
      bildirKip("form");
    }
    bildir.showModal();
  });
  $("[data-bildir-kapat]").addEventListener("click", () => bildir.close());
  $("[data-bildir-vazgec]").addEventListener("click", () => bildir.close());
  bildir.addEventListener("close", () => bildirDugme.focus());

  bildirForm.addEventListener("submit", async (o) => {
    o.preventDefault();
    const neden = (bildirForm.elements.neden && bildirForm.elements.neden.value) || "";
    const metin = ayrinti.value.trim();
    nedenHata.hidden = true;
    ayrintiHata.hidden = true;
    ayrinti.removeAttribute("aria-invalid");
    bildirHata.hidden = true;
    if (!neden) {
      nedenHata.textContent = "Bir neden seç.";
      nedenHata.hidden = false;
      bildirForm.querySelector('input[name="neden"]').focus();
      return;
    }
    if (neden === "other" && !metin) {
      ayrintiHata.textContent = "\"Başka bir sorun\" seçtiysen kısaca açıkla.";
      ayrintiHata.hidden = false;
      ayrinti.setAttribute("aria-invalid", "true");
      ayrinti.focus();
      return;
    }
    const gonder = $("[data-bildir-gonder]");
    gonder.disabled = true;
    try {
      await api("/api/listings/" + ilanId + "/reports", {
        method: "POST",
        headers: { "content-type": "application/json", "x-csrf-token": oturum.csrf },
        body: JSON.stringify({ reason: neden, details: metin || null }),
      });
      if (veri.viewer) veri.viewer.reported = true;
      bildirTamam.querySelector("p").innerHTML = "<strong>Bildirimin alındı.</strong> İnceleme için kaydedildi. Teşekkürler.";
      bildirKip("tamam");
      bildirTamam.focus();
      eylemDurum.textContent = "İlan bildirildi.";
    } catch (e) {
      bildirHata.textContent = e.kod === "ALREADY_REPORTED" ? e.message : e.durum === 401 ? "Oturumun kapanmış. Yeniden giriş yapıp dene." : e.message;
      bildirHata.hidden = false;
      bildirHata.focus();
    } finally {
      gonder.disabled = false;
    }
  });

  /* -------------------------------------------------------------------
     10. ALT ÇUBUK (telefon)
     ------------------------------------------------------------------- */
  const cubuk = $("[data-alt-cubuk]");
  const darEkran = window.matchMedia("(max-width: 63.9375em)");
  let panelGorunur = false;
  let panelAltta = true;  // P12: panel henüz aşağıdayken çubuk görünmez (galeriyi örtmesin)

  function altCubukYaz() {
    if (!veri) return;
    const sahip = Boolean(veri.viewer && veri.viewer.isOwner);
    if (teklif) {
      $("[data-cubuk-fiyat]").textContent = tl(teklif.quote.totalKurus);
      $("[data-cubuk-ek]").textContent = teklif.quote.days + " gün toplamı";
    } else {
      $("[data-cubuk-fiyat]").textContent = tl(veri.listing.dailyPriceKurus);
      $("[data-cubuk-ek]").textContent = "/ gün";
    }
    $("[data-cubuk-dugme]").textContent = sahip ? "Senin ilanın" : teklif ? "Talebi gözden geçir" : "Tarih seç";
    const rezKonum = $("[data-rez]").getBoundingClientRect();
    panelAltta = rezKonum.top > 0;  // P12: çubuk yalnız panel geçildikten sonra; konum her çizimde ölçülür
    cubuk.hidden = !darEkran.matches || panelGorunur || panelAltta || icerik.hidden;
    document.body.classList.toggle("v2-alt-cubuklu", !cubuk.hidden);
  }
  function altCubukKur() {
    altCubukYaz();
    if ("IntersectionObserver" in window) {
      new IntersectionObserver((girdiler) => {
        panelGorunur = girdiler[0].isIntersecting;
        altCubukYaz();
      }, { threshold: 0.15 }).observe($("[data-rez]"));
    }
    darEkran.addEventListener("change", altCubukYaz);
    let cubukBekliyor = false;
    window.addEventListener("scroll", () => {
      if (cubukBekliyor || !darEkran.matches) return;
      cubukBekliyor = true;
      requestAnimationFrame(() => { cubukBekliyor = false; altCubukYaz(); });
    }, { passive: true });
    // P12: masaüstünde kutu ekrana sığmıyorsa yapışkanlık kalkar (içinde gizli kaydırma yok)
    const rez = $("[data-rez]");
    const rezKutu = rez.querySelector(".v2-rez__kutu");
    const sigdir = () => rez.classList.toggle("v2-rez--uzun", rezKutu.offsetHeight > window.innerHeight - 120);
    if ("ResizeObserver" in window) new ResizeObserver(sigdir).observe(rezKutu);
    window.addEventListener("resize", sigdir, { passive: true });
    sigdir();
  }
  $("[data-cubuk-dugme]").addEventListener("click", (o) => {
    o.preventDefault();
    const hedef = $("[data-rez]");
    hedef.scrollIntoView({ block: "start", behavior: azalt() ? "auto" : "smooth" });
    const odak = veri.viewer && veri.viewer.isOwner ? null : teklif ? gonderDugme.hidden ? girisBag : gonderDugme : alisGirdi;
    if (odak) odak.focus({ preventScroll: true });
  });

  GECIS.onDoldur(); // karttan gelindiyse (geçiş desteklenmese de) sayfa boş açılmaz
  yukle();
})();
