/* =====================================================================
   BendeVar 2.0 — İlan kartı ve canlı favori sayısı (kart.js) · 2026-12-23
   ---------------------------------------------------------------------
   window.BVKart:
     olustur(ilan, secenek) → <li class="v2-kart">; Keşfet, benzer ilanlar ve
                              ana sayfa aynı kartı kullanır
     favoriDugmesi(ilan, secili), favoriDurumu(dugme, secili, ad), musaitlik(ilan)
     sayi(id, n)            → o ilanın bütün sayaçlarını günceller
   Favori sayısı gerçek kayıtlardan gelir (/api/favorites/counts). Sayfa açık ve
   görünürken 12 saniyede bir yalnız ekrandaki ilanlar sorulur.
   ===================================================================== */
(function () {
  "use strict";
  const azalt = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const TL = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2, trailingZeroDisplay: "stripIfInteger" }); // 150 ya da 150,50
  const GUN = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", timeZone: "UTC" });
  const tl = (kurus) => TL.format(kurus / 100) + " TL";
  function el(tag, sinif, metin) {
    const e = document.createElement(tag);
    if (sinif) e.className = sinif;
    if (metin !== undefined && metin !== null) e.textContent = metin;
    return e;
  }
  const SVG = {
    kalp: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" stroke-width="1.8" stroke-linejoin="round"/>',
    goz: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.8" fill="none" stroke="currentColor" stroke-width="1.8"/>',
    yer: '<path d="M12 21s-6.5-6.2-6.5-11.200a6.5 6.5 0 0 1 13 0C18.5 14.8 12 21 12 21z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="9.8" r="2.3" fill="currentColor"/>',
  };
  function svg(ad) {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.setAttribute("focusable", "false");
    s.innerHTML = SVG[ad];
    return s;
  }

  /* ---------- Favori ---------- */
  const sayilar = new Map(); // ilan → sunucunun söylediği son sayı
  function favoriDurumu(d, secili, ad) {
    d.setAttribute("aria-pressed", String(secili));
    if (ad) d.dataset.ad = ad;
    d.dataset.ipucu = secili ? "Favorilerden çıkar" : "Favorilere ekle";
    adYaz(d);
  }
  // Ad sabit kalır, durum aria-pressed ile duyurulur; sayı adın sonunda okunur
  function adYaz(d) {
    const n = sayilar.get(Number(d.dataset.favori || d.dataset.favoriSayac)) || 0;
    d.setAttribute("aria-label", "Favori: " + (d.dataset.ad || "ilan") + (n ? ", " + n + " kişi favorilerine ekledi" : ""));
  }
  function favoriDugmesi(ilan, secili) {
    const d = el("button", "v2-favori");
    d.type = "button";
    d.dataset.favori = String(ilan.id);
    const s = el("span", "v2-favori__sayi");
    s.setAttribute("aria-hidden", "true");
    d.append(svg("kalp"), s);
    if (Number.isInteger(ilan.favoriteCount)) sayilar.set(ilan.id, ilan.favoriteCount);
    s.textContent = sayilar.get(ilan.id) ? String(sayilar.get(ilan.id)) : "";
    favoriDurumu(d, Boolean(secili), ilan.title);
    return d;
  }
  function sayi(id, n) {
    const once = sayilar.get(id);
    sayilar.set(id, n);
    document.querySelectorAll('[data-favori="' + id + '"], [data-favori-sayac="' + id + '"]').forEach((d) => {
      const s = d.querySelector(".v2-favori__sayi");
      if (!s) return;
      const yeni = n ? String(n) : "";
      if (s.textContent !== yeni) {
        s.textContent = yeni;
        if (yeni && once !== undefined && !azalt() && s.animate) s.animate([{ transform: "translateY(" + (n > once ? 60 : -60) + "%)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 220, easing: "cubic-bezier(0.23,1,0.32,1)" });
      }
      adYaz(d);
    });
  }
  const izlenen = () => [...new Set(Array.from(document.querySelectorAll("[data-favori], [data-favori-sayac]"), (d) => Number(d.dataset.favori || d.dataset.favoriSayac)))].filter((n) => n > 0).slice(0, 50);
  let istekte = false;
  async function tazele() {
    const ids = izlenen();
    if (!ids.length || document.hidden || istekte || !navigator.onLine) return;
    istekte = true;
    try {
      const y = await fetch("/api/favorites/counts?ids=" + ids.join(","), { headers: { accept: "application/json" } });
      if (y.ok) Object.entries((await y.json()).counts).forEach(([id, n]) => { if (sayilar.get(Number(id)) !== n) sayi(Number(id), n); });
    } catch (e) { /* sayı bir sonraki turda tazelenir */ }
    istekte = false;
  }
  setInterval(tazele, 12000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) tazele(); });
  // Kişinin kendi basışı hemen yansır; sunucunun kesin sayısı ardından gelir
  const benim = new Map();
  document.addEventListener("bendevar:favori", (o) => {
    const { id, ekli } = o.detail;
    if (benim.get(id) !== ekli && sayilar.has(id)) sayi(id, Math.max(0, sayilar.get(id) + (ekli ? 1 : -1)));
    benim.set(id, ekli);
    clearTimeout(sayi.zaman);
    sayi.zaman = setTimeout(tazele, 900);
  });

  /* ---------- Müsaitlik (gerçek takvimden) ---------- */
  function musaitlik(ilan) {
    if (ilan.availability === "available") return { ad: "Seçtiğin günlerde müsait", bos: true };
    if (!ilan.freeFrom) return null;
    const bugun = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    if (ilan.freeFrom <= bugun) return { ad: "Bugün müsait", bos: true };
    return { ad: "Şu an kirada, " + GUN.format(new Date(ilan.freeFrom + "T00:00:00Z")) + " günü boşalıyor", bos: false };
  }

  /* ---------- Eşya sahibi ----------
     Sadakat puanı kişinin hesabından gelir ve bütün ilanlarında aynıdır; yıldızlı değerlendirme puanı değildir. */
  const sadakatYaz = (s) => (!s ? "" : s.points ? new Intl.NumberFormat("tr-TR").format(s.points) + " sadakat puanı" : s.level + ", 0 sadakat puanı");
  /** Kişinin fotoğrafı; yoksa adının baş harfi. Fotoğraf açılmazsa harfe döner. */
  function kisiFoto(sinif, ad, src) {
    const s = el("span", sinif), harf = (ad || "?").charAt(0).toLocaleUpperCase("tr");
    s.setAttribute("aria-hidden", "true");
    if (!src) { s.textContent = harf; return s; }
    const img = document.createElement("img");
    img.src = src; img.alt = ""; img.width = 88; img.height = 88; img.loading = "lazy"; img.decoding = "async";
    img.addEventListener("error", () => { s.textContent = harf; });
    s.append(img);
    return s;
  }

  /* ---------- Kart ---------- */
  /** secenek: { href, sira, favori:bool|null, hizli:bool, kiyas:bool, mesafe:metin } */
  function olustur(ilan, secenek) {
    const o = Object.assign({ sira: 9, hizli: false, favori: null }, secenek);
    const li = el("li", "v2-kart");
    li.dataset.ilan = String(ilan.id);

    const medya = el("div", "v2-kart__gorsel");
    if (ilan.image) {
      const img = document.createElement("img");
      img.src = ilan.image.src; img.alt = ilan.image.alt;
      img.width = ilan.image.width || 1600; img.height = ilan.image.height || 1200;
      img.decoding = "async";
      if (o.sira < 2) img.fetchPriority = "high"; else if (o.sira > 5) img.loading = "lazy";
      medya.append(img);
    }
    if (o.favori !== null) medya.append(favoriDugmesi(ilan, o.favori));
    if (o.hizli) {
      const h = el("button", "v2-kart__hizli");
      h.type = "button";
      h.dataset.onizle = String(ilan.id);
      h.setAttribute("aria-haspopup", "dialog");
      h.setAttribute("aria-label", "Hızlı bak: " + ilan.title);
      h.append(svg("goz"), el("span", "", "Hızlı bak"));
      medya.append(h);
    }
    if (ilan.images && ilan.images.length > 1) fotoGez(li, medya, ilan);

    const metin = el("div", "v2-kart__metin");
    const ust = el("p", "v2-kart__kategori");
    ust.append(el("span", "v2-kart__marka", ilan.brand || (ilan.category && ilan.category.name) || ""));
    if (ilan.rating && ilan.rating.count) {
      const ort = String(ilan.rating.average).replace(".", ",");
      const p = el("span", "v2-kart__puan", "★ " + ort + " (" + ilan.rating.count + ")");
      p.setAttribute("aria-label", "5 üzerinden " + ort + ", " + ilan.rating.count + " değerlendirme");
      ust.append(p);
    }
    const baslik = el("h3", "v2-kart__baslik");
    const ac = el("a", "v2-kart__ac", ilan.title);
    ac.href = o.href || "ilan.html?id=" + ilan.id;
    baslik.append(ac);
    const yer = el("p", "v2-kart__yer");
    yer.append(svg("yer"), el("span", "", (ilan.areaLabel || ilan.area.label) + (o.mesafe ? ", " + o.mesafe : "")));
    metin.append(ust, baslik, yer);
    const m = musaitlik(ilan);
    if (m) metin.append(el("p", "v2-kart__musait" + (m.bos ? "" : " v2-kart__musait--dolu"), m.ad));
    const alt = el("div", "v2-kart__alt");
    const fiyat = el("p", "v2-kart__fiyat");
    fiyat.append(el("strong", "", tl(ilan.dailyPriceKurus)), document.createTextNode(" / gün"));
    alt.append(fiyat);
    if (ilan.ownerFirstName) {
      const kisi = el("div", "v2-kart__kisi"), bag = el("a", "v2-kart__sahip", ilan.ownerFirstName), puan = sadakatYaz(ilan.ownerLoyalty);
      bag.href = "profil.html?ilan=" + ilan.id;
      bag.setAttribute("aria-label", ilan.ownerFirstName + ", eşya sahibinin profili");
      kisi.append(bag);
      if (puan) kisi.append(el("span", "v2-kart__sadakat", puan));
      alt.append(kisi);
    }
    metin.append(alt);
    if (o.kiyas) {
      const k = el("button", "v2-kart__kiyas");
      k.type = "button";
      k.dataset.kiyasla = String(ilan.id);
      k.setAttribute("aria-pressed", "false");
      k.setAttribute("aria-label", "Karşılaştır: " + ilan.title);
      k.append(el("i"), el("span", "", "Karşılaştır"));
      metin.append(k);
    }
    li.append(medya, metin);
    return li;
  }

  /** Fareyle fotoğrafın üzerinde gezince ilanın öbür fotoğrafları görünür; ilk gezinmede yüklenir. */
  function fotoGez(li, medya, ilan) {
    const nokta = el("span", "v2-kart__noktalar");
    nokta.setAttribute("aria-hidden", "true");
    ilan.images.forEach((_, i) => { const n = el("i"); if (!i) n.dataset.secili = ""; nokta.append(n); });
    medya.append(nokta);
    if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let katman = null, simdi = 0;
    const sec = (i) => {
      if (i === simdi) return;
      simdi = i;
      Array.from(nokta.children).forEach((n, j) => n.toggleAttribute("data-secili", j === i));
      if (!katman) {
        katman = ilan.images.map((src, j) => {
          if (!j) return null;
          const g = document.createElement("img");
          g.src = src; g.alt = ""; g.decoding = "async"; g.className = "v2-kart__ek";
          nokta.before(g);
          return g;
        });
      }
      katman.forEach((g, j) => { if (g) g.toggleAttribute("data-secili", j === i); });
    };
    li.addEventListener("pointermove", (o) => {
      const r = medya.getBoundingClientRect();
      if (o.clientY > r.bottom) return;
      sec(Math.min(ilan.images.length - 1, Math.max(0, Math.floor((o.clientX - r.left) / r.width * ilan.images.length))));
    });
    li.addEventListener("pointerleave", () => sec(0));
  }

  /* ---------- Keşfet dışındaki yüzeyler ----------
     bagla(kap): kap içindeki kalpleri çalıştırır; durum hesaptaki kayıttan gelir, girişsizde giriş penceresi açılır. */
  let favorilerim = null, girisli = false, sozum = null;
  function favorilerimiAl() {
    if (!sozum) sozum = fetch("/api/auth/session", { credentials: "same-origin", headers: { accept: "application/json" } }).then((y) => y.json())
      .then((o) => { girisli = Boolean(o.authenticated); return girisli ? fetch("/api/me/favorites", { credentials: "same-origin", headers: { accept: "application/json" } }).then((y) => y.json()) : { listingIds: [] }; }).then((v) => { favorilerim = new Set(v.listingIds); }).catch(() => { sozum = null; favorilerim = favorilerim || new Set(); });
    return sozum;
  }
  function bagla(kap) {
    kap.addEventListener("click", (o) => {
      const d = o.target.closest("[data-favori]");
      if (!d) return;
      o.preventDefault();
      const id = Number(d.dataset.favori), ekle = d.getAttribute("aria-pressed") !== "true";
      favorilerimiAl().then(() => {
        if (!girisli) { window.BVE.girise(id); return; }
        window.BVE.kalpAt(d, ekle);
        window.BVE.favoriYap(id, ekle, d.dataset.ad || "ilan");
      });
    });
    favorilerimiAl().then(() => {
      kap.querySelectorAll("[data-favori]").forEach((d) => favoriDurumu(d, favorilerim.has(Number(d.dataset.favori))));
      const bekleyen = girisli && window.BVE.bekleyenFavori ? window.BVE.bekleyenFavori() : null; // giriş penceresinden dönen kişinin seçtiği
      const d = bekleyen && kap.querySelector('[data-favori="' + bekleyen + '"]');
      if (d && !favorilerim.has(bekleyen)) window.BVE.favoriYap(bekleyen, true, d.dataset.ad || "ilan");
    });
  }
  document.addEventListener("bendevar:favori", (o) => {
    if (!favorilerim) return; // yalnız bagla() kullanan sayfalar
    if (o.detail.ekli) favorilerim.add(o.detail.id); else favorilerim.delete(o.detail.id);
    document.querySelectorAll('[data-favori="' + o.detail.id + '"]').forEach((d) => favoriDurumu(d, o.detail.ekli));
  });

  window.BVKart = { sadakatYaz: sadakatYaz, kisiFoto: kisiFoto, bagla: bagla, olustur: olustur, favoriDugmesi: favoriDugmesi, favoriDurumu: favoriDurumu, musaitlik: musaitlik, sayi: sayi, svg: svg, tazele: tazele };
})();
