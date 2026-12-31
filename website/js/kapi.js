/* =====================================================================
   BendeVar 2.0 — Kapı dili (kapi.js) · 2026-12-23
   ---------------------------------------------------------------------
   window.BVKapi:
     cizim(ad)      → boş / hata ekranı çizimi (SVG düğümü)
     yol(secenek)   → "iki kapı" göstergesi: { kok, ayarla(konum, söz, not) }
   Kendiliğinden kurulanlar:
     [data-kapi-sahne]  Nasıl çalışır: dört adımda eşyanın yolu
     [data-cizim]       sayfada hazır duran çizimler (boş durumlar, kural durakları)
   Sunucudan gelen metin yalnız textContent ile yazılır.
   ===================================================================== */
(function () {
  "use strict";
  const azalt = function () { return matchMedia("(prefers-reduced-motion: reduce)").matches; };
  function el(tag, sinif, metin) {
    const e = document.createElement(tag);
    if (sinif) e.className = sinif;
    if (metin !== undefined && metin !== null) e.textContent = metin;
    return e;
  }

  /* ---------- 1. Çizimler (sabit SVG; kullanıcı verisi içermez) ---------- */
  const YER = '<path class="ince" d="M8 88h104"/>';
  const CIZIM = {
    kapi: YER + '<path class="dolu" d="M42 88V38a18 18 0 0 1 36 0v50z"/><path class="isik" d="M47 88V39a13 13 0 0 1 26 0v49z"/><path class="yesil kon" d="M47 88V39a13 13 0 0 1 13-13v56z"/><circle cx="56" cy="60" r="1.5" fill="currentColor"/>',
    kepenk: YER + '<path class="dolu" d="M30 16h60v56H30z"/><path class="yesil" d="M34 20h25v48H34zM61 20h25v48H61z"/><path stroke="#fff" stroke-opacity=".55" stroke-width="1.5" d="M39 29h15M39 36h15M39 43h15M39 50h15M39 57h15M66 29h15M66 36h15M66 43h15M66 50h15M66 57h15"/><path d="M26 72h68"/>',
    raf: YER + '<path d="M20 58h80M30 58v10M90 58v10"/><rect class="kesik" x="32" y="32" width="24" height="26" rx="3"/><path class="dolu kon" d="M78 55c-9-6-13-10-13-15 0-4 3-7 6.500-7 2.500 0 5 1.500 6.500 4 1.500-2.500 4-4 6.500-4 3.500 0 6.500 3 6.500 7 0 5-4 9-13 15z"/>',
    anahtar: YER + '<path d="M36 18h48"/><path class="ince" d="M60 18v8"/><g class="salla"><circle class="dolu" cx="60" cy="37" r="11"/><circle cx="60" cy="34" r="3"/><path d="M60 48v28M60 66h8M60 73h6"/></g>',
    posta: YER + '<path class="dolu" d="M28 88V40a14 14 0 0 1 14-14h36a14 14 0 0 1 14 14v48z"/><path d="M28 62h64M46 74h28"/><path class="yesil" d="M44 40h32v6H44z"/><path class="kon" d="M50 40V26h20v14" fill="#fff"/><path class="kon" d="M50 26l10 8 10-8"/>',
    kosul: YER + '<path d="M60 68v20"/><path class="dolu" d="M40 24h40v44H40z"/><path d="M36 24h48"/><path d="M49 36h22M49 46h15"/><circle class="yesil" cx="72" cy="57" r="8"/><path stroke="#fff" d="M68.500 57l2.500 2.500 4.500-5"/>',
    teslim: YER + '<path class="dolu" d="M22 88V44a13 13 0 0 1 26 0v44z"/><circle cx="43" cy="66" r="1.500" fill="currentColor"/><g class="kon"><path class="yesil" d="M60 62h30v26H60z"/><path stroke="#fff" stroke-opacity=".7" d="M75 62v26"/><path d="M60 62l6-8h18l6 8"/></g><path d="M66 26h26v18H66z"/><circle cx="79" cy="35" r="5"/><path d="M73 26l2.500-4h7l2.500 4"/>',
    soz: YER + '<path class="dolu" d="M22 26a6 6 0 0 1 6-6h34a6 6 0 0 1 6 6v16a6 6 0 0 1-6 6H40l-9 8v-8h-3a6 6 0 0 1-6-6z"/><path d="M32 31h26M32 39h16"/><path class="yesil kon" d="M56 60a5 5 0 0 1 5-5h32a5 5 0 0 1 5 5v13a5 5 0 0 1-5 5h-2v8l-9-8H61a5 5 0 0 1-5-5z"/><path stroke="#fff" d="M65 66.500h24"/>',
    iade: YER + '<path class="dolu" d="M34 88V44a18 18 0 0 1 36 0v44z"/><path class="isik" d="M39 88V45a13 13 0 0 1 26 0v43z"/><path class="yesil" d="M39 88V45a13 13 0 0 1 13-13v56z"/><g class="kon"><path d="M78 72h20v16H78z" fill="#fff"/><path d="M78 72l4-6h12l4 6"/></g><path d="M80 48l6 6 12-14" class="onay"/>',
    zil: YER + '<rect class="dolu" x="42" y="16" width="36" height="60" rx="6"/><path d="M50 28h12M50 38h12M50 48h12"/><circle class="yesil" cx="70" cy="28" r="2"/><circle cx="70" cy="38" r="2"/><circle cx="70" cy="48" r="2"/><path class="kesik" d="M50 60h20"/>',
  };
  function cizim(ad) {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 120 96");
    s.setAttribute("class", "kp-cizim");
    s.setAttribute("aria-hidden", "true");
    s.setAttribute("focusable", "false");
    s.innerHTML = CIZIM[ad] || CIZIM.kapi;
    return s;
  }
  document.querySelectorAll("[data-cizim]").forEach(function (k) { k.prepend(cizim(k.dataset.cizim)); });

  /* ---------- 2. İki kapı ---------- */
  /** @param o { sol:{ad,not}, sag:{ad,not}, gorsel, etiket, genis } */
  function yol(o) {
    const kok = el("div", "kp-yol" + (o.genis ? " kp-yol--genis" : ""));
    function kapi(k, sag) {
      const d = el("div", "kp-kapi" + (sag ? " kp-kapi--sag" : ""));
      const c = el("div", "kp-kapi__cerceve");
      c.setAttribute("aria-hidden", "true");
      c.append(el("div", "kp-kapi__kanat"));
      const ad = el("div", "kp-kapi__ad", k.ad);
      if (k.not) ad.append(el("small", "", k.not));
      d.append(c, ad);
      return d;
    }
    const sol = kapi(o.sol, false), sag = kapi(o.sag, true);
    const pist = el("div", "kp-yol__pist");
    const tasiyici = el("div", "kp-yol__tasiyici");
    const esya = el("div", "kp-yol__esya");
    if (o.gorsel) { const i = el("img"); i.src = o.gorsel; i.alt = ""; i.decoding = "async"; esya.append(i); } else esya.append(cizim("anahtar"));
    tasiyici.append(esya);
    const soz = el("p", "kp-yol__soz");
    if (o.canli) soz.setAttribute("aria-live", "polite");
    pist.append(tasiyici, soz);
    kok.append(sol, pist, sag);
    let zaman = 0;
    /** konum: 0 sahibinde, 0.5 el değiştiriyor, 1 kiracıda. Eşya giderken iki kapı da aralanır. */
    function ayarla(konum, metin, not, sessiz) {
      const onceki = Number(kok.dataset.konum || 0);
      kok.dataset.konum = konum;
      pist.style.setProperty("--kp-konum", konum);
      soz.textContent = metin || "";
      if (not) soz.append(el("small", "", not));
      clearTimeout(zaman);
      const yerles = function () {
        sol.toggleAttribute("data-acik", konum < 0.75);
        sag.toggleAttribute("data-acik", konum > 0.25);
      };
      if (onceki !== konum && !sessiz && !azalt()) {
        sol.setAttribute("data-acik", ""); sag.setAttribute("data-acik", "");
        zaman = setTimeout(yerles, 900);
      } else yerles();
    }
    return { kok: kok, ayarla: ayarla };
  }

  /* ---------- 3. Nasıl çalışır sahnesi ---------- */
  function sahne(kok) {
    const ADIM = [
      ["Bul", 0, "Eşya komşunda, dolabında duruyor.", "Sen semtini ve günlerini yazarsın."],
      ["İste", 0, "İsteğin komşunun kapısını çalar.", "Kime ve ne zaman vereceğine o karar verir."],
      ["Teslim al", 1, "Kapıda buluşursunuz, eşya sana geçer.", "Durumunu birlikte kontrol edersiniz."],
      ["Geri ver", 0, "Süre bitince aynı kapıya döner.", "İkiniz de onaylayınca kiralama kapanır."],
    ];
    const y = yol({ genis: true, sol: { ad: "Komşun", not: "eşya sahibi" }, sag: { ad: "Sen", not: "kiralayan" }, gorsel: "assets/images/urunler/g04-cadir.webp" });
    const dugmeler = el("div", "kp-adimlar"); dugmeler.setAttribute("role", "group"); dugmeler.setAttribute("aria-label", "Adımı göster");
    let zaman = 0;
    function goster(i) {
      y.ayarla(ADIM[i][1], ADIM[i][2], ADIM[i][3]);
      Array.from(dugmeler.children).forEach(function (d, n) { d.setAttribute("aria-pressed", String(n === i)); });
    }
    ADIM.forEach(function (a, i) { const d = el("button", "", a[0]); d.type = "button"; d.addEventListener("click", function () { clearTimeout(zaman); goster(i); }); dugmeler.append(d); });
    kok.append(y.kok, dugmeler);
    y.kok.querySelector(".kp-yol__soz").setAttribute("aria-live", "polite");
    goster(0);
    // Listedeki adımın üzerine gelince sahne o adımı gösterir
    document.querySelectorAll(".v2-akis__adimlar").forEach(function (l) {
      Array.from(l.children).forEach(function (li, i) { li.addEventListener("pointerenter", function () { clearTimeout(zaman); goster(i); }); });
    });
    // Görününce bir kez baştan sona oynar; kişi dokununca durur
    if (azalt() || !("IntersectionObserver" in window)) return;
    const o = new IntersectionObserver(function (x) {
      if (!x[0].isIntersecting) return;
      o.disconnect();
      let i = 0;
      (function ilerle() { zaman = setTimeout(function () { if (++i > 3) return; goster(i); ilerle(); }, i ? 2600 : 1600); })();
    }, { threshold: 0.6 });
    o.observe(kok);
  }

  /* ---------- 4. Kaydırınca yerine oturanlar ----------
     Yalnız açılışta ekranın altında kalan ögeler bekletilir; betik çalışmazsa her şey zaten görünür.
     Başlık maskeden yükselir, yan yana duranlar kısa aralıkla gelir. Biten ögede iz kalmaz. */
  if (!azalt() && "IntersectionObserver" in window) {
    const BEKLEYEN = ":is(.v2-bolum, .v2-cagri, .v2-hikaye, .v2-sss, .v2-plan, .kp-kural) .v2-h2, .v2-konular__liste > li, .v2-neden__liste > div, .v2-degerler__liste > li, " +
      ".v2-misyon__ifade, .v2-iki-taraf__kisi, .v2-sahne__metin, .v2-cagri__yan, .kp-kural__yol > li, .v2-sss__liste > details, .v2-hikaye__metin > p";
    const ogeler = Array.from(document.querySelectorAll(BEKLEYEN)).filter(function (e) { return e.getBoundingClientRect().top > innerHeight * 0.92; });
    const birak = function (e) { e.removeAttribute("data-gir"); e.style.removeProperty("animation-delay"); };
    const g = new IntersectionObserver(function (gelen) {
      const sira = new Map();
      gelen.forEach(function (x) {
        if (!x.isIntersecting) return;
        const e = x.target, n = sira.get(e.parentNode) || 0;
        sira.set(e.parentNode, n + 1);
        g.unobserve(e);
        e.style.animationDelay = Math.min(n, 5) * 70 + "ms";
        e.dataset.gir = "geldi";
        setTimeout(birak, 1300, e);
      });
    }, { rootMargin: "0px 0px -8% 0px" });
    ogeler.forEach(function (e) { e.dataset.gir = "bekle"; g.observe(e); });
    addEventListener("beforeprint", function () { ogeler.forEach(birak); });
  }

  window.BVKapi = { cizim: cizim, yol: yol };
  document.querySelectorAll("[data-kapi-sahne]").forEach(sahne);
})();
