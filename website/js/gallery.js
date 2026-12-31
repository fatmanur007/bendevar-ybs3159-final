/* =====================================================================
   BendeVar — Galeri büyük görünümü (gallery.js) · I07 · galeri.html
   ---------------------------------------------------------------------
   Ne yapar?
     1. Galerideki her görsel düğmesine (data-galeri-ac) tıklanınca yerel
        <dialog> içinde büyük görüntüyü açar.
     2. Sol / sağ ok düğmeleri ve klavyedeki ← → tuşları görseller
        arasında geçiş yapar (sondan başa, baştan sona döner).
     3. "3 / 7" sayacını görsel listesinin UZUNLUĞUNDAN hesaplar; sayı
        elle yazılmaz.
     4. Kapanınca odağı pencereyi açan düğmeye geri verir.

   Bilinçli olarak YAPMADIKLARIMIZ:
     - Otomatik dönen slayt yok: görsel yalnızca kullanıcı isteyince değişir.
     - Dış kütüphane yok: <dialog> + showModal() yeterli (odak tuzağı,
       Escape ile kapanma ve arka planın etkisizleşmesi tarayıcıdan gelir).
     - Görsel dosyalarına dokunmayız: büyük görünüm, ızgaradaki AYNI
       dosyayı kullanır (1600×1200); ek indirme olmaz.
   ===================================================================== */

(function () {
  "use strict";

  const dialog = document.querySelector("[data-lightbox]");
  const tetikleyiciler = Array.from(document.querySelectorAll("[data-galeri-ac]"));
  if (!dialog || tetikleyiciler.length === 0) return;

  // Pencere içindeki parçalar
  const d = {
    img: dialog.querySelector("[data-lightbox-img]"),
    aciklama: dialog.querySelector("[data-lightbox-aciklama]"),
    sayac: dialog.querySelector("[data-lightbox-sayac]"),
    kapat: dialog.querySelector("[data-lightbox-kapat]"),
    onceki: dialog.querySelector("[data-lightbox-onceki]"),
    sonraki: dialog.querySelector("[data-lightbox-sonraki]"),
  };

  /* Görsel listesi HTML'den okunur: kaynak, alt metin ve altyazı.
     Böylece içerik tek yerde (galeri.html) durur; burada kopyası olmaz. */
  const sahne = dialog.querySelector("[data-lightbox-sahne]");
  const esyaListesi = dialog.querySelector("[data-lightbox-esya]");
  const gorseller = tetikleyiciler.map((dugme) => {
    const img = dugme.querySelector("img");
    return {
      src: img.currentSrc || img.getAttribute("src"),
      alt: img.alt,
      aciklama: dugme.dataset.aciklama || img.alt,
      // Fotoğrafın yanındaki ilan bağlantıları; ücretler sonradan gelebildiği için açılırken okunur
      esyalar: () => Array.from(dugme.parentElement.querySelectorAll("a.gd-esya")),
    };
  });
  const toplam = gorseller.length;

  let aktif = 0;            // şu an gösterilen görselin sırası (0'dan başlar)
  let sonTetikleyici = null; // pencereyi açan düğme (odak buraya döner)

  // "Hareketi azalt" açıksa görsel değişiminde solma efekti yapmayız
  const hareketAzalt = window.matchMedia("(prefers-reduced-motion: reduce)");

  /* --- Görseli göster ---
     Sıra numarası listenin dışına taşarsa başa / sona sararız:
     (n % toplam + toplam) % toplam → -1 olursa son görsele gider. */
  function goster(sira, solarak) {
    aktif = ((sira % toplam) + toplam) % toplam;
    const g = gorseller[aktif];

    // Yumuşak geçiş: eski görselin kopyası yerinde kalır, yenisi hazır olunca onun üstünde belirir
    sahne.querySelectorAll(".gd-eski").forEach((x) => x.remove());
    d.img.getAnimations().forEach((a) => a.cancel());
    const gecis = solarak && !hareketAzalt.matches && d.img.animate;
    let eski = null;
    if (gecis) {
      eski = d.img.cloneNode();
      eski.removeAttribute("data-lightbox-img");
      eski.alt = "";
      eski.classList.add("gd-eski");
      eski.style.setProperty("--x", kayma + "px");
      sahne.append(eski);
      d.img.style.opacity = "0";
    }
    kaydir(0);
    d.img.src = g.src;
    d.img.alt = g.alt;
    d.aciklama.textContent = g.aciklama;
    d.sayac.textContent = `${aktif + 1} / ${toplam}`;
    esyaListesi.replaceChildren(...g.esyalar().map((a) => {
      const li = document.createElement("li"), y = document.createElement("a");
      y.href = a.getAttribute("href");
      y.textContent = a.querySelector("b").textContent;
      li.append(y);
      return li;
    }));
    esyaListesi.hidden = !esyaListesi.children.length;
    if (gecis) {
      const yon = solarak > 0 ? 24 : -24;
      const gir = () => {
        if (!eski.isConnected) return; // hızlı geçişte yalnız son görsel
        const ayar = { duration: 280, easing: "cubic-bezier(0.23, 1, 0.32, 1)", fill: "both" };
        d.img.style.opacity = "";
        d.img.animate([{ opacity: 0, transform: `translateX(${yon}px)` }, { opacity: 1, transform: "none" }], { ...ayar, fill: "none" });
        eski.animate([{ opacity: 1 }, { opacity: 0 }], ayar).finished.then(() => eski.remove(), () => {});
      };
      d.img.decode().then(gir, gir);
    } else d.img.style.opacity = "";
    // Komşu görseller önceden hazırlanır; geçişte boş kare görünmez
    [aktif + 1, aktif - 1].forEach((n) => { new Image().src = gorseller[(n + toplam) % toplam].src; });
  }

  /* --- Dokunmatik kaydırma: görsel parmağı izler; yeterince çekilince ya da hızlı savrulunca geçer --- */
  let kayma = 0;
  let dokunus = null;
  function kaydir(x) {
    kayma = x;
    d.img.style.setProperty("--x", x + "px");
  }
  d.img.addEventListener("pointerdown", (o) => {
    if (o.pointerType !== "touch" || !o.isPrimary) return;
    dokunus = { id: o.pointerId, x: o.clientX, y: o.clientY, an: performance.now(), yatay: false };
  });
  d.img.addEventListener("pointermove", (o) => {
    if (!dokunus || o.pointerId !== dokunus.id) return;
    const dx = o.clientX - dokunus.x;
    if (!dokunus.yatay && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(o.clientY - dokunus.y)) {
      dokunus.yatay = true;
      d.img.setPointerCapture(o.pointerId);
    }
    if (dokunus.yatay && !hareketAzalt.matches) kaydir(dx);
  });
  const birak = (o) => {
    if (!dokunus || o.pointerId !== dokunus.id) return;
    const { x, an, yatay } = dokunus;
    dokunus = null;
    const dx = o.clientX - x;
    const hiz = Math.abs(dx) / Math.max(1, performance.now() - an);
    if (o.type === "pointerup" && yatay && (Math.abs(dx) > 64 || (hiz > 0.3 && Math.abs(dx) > 24))) goster(aktif + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
    else kaydir(0);
  };
  d.img.addEventListener("pointerup", birak);
  d.img.addEventListener("pointercancel", birak);

  // --- Aç ---
  function ac(dugme) {
    sonTetikleyici = dugme;
    goster(tetikleyiciler.indexOf(dugme), 0);
    // Safari düğmeye tıklayınca odak vermez; tarayıcının odağı geri
    // verebilmesi için açmadan önce odağı düğmeye taşırız.
    if (document.activeElement !== dugme) {
      dugme.focus({ preventScroll: true });
    }
    dialog.showModal();
  }

  tetikleyiciler.forEach((dugme) => {
    dugme.addEventListener("click", () => ac(dugme));
  });

  // --- Düğmeler ---
  d.onceki.addEventListener("click", () => goster(aktif - 1, -1));
  d.sonraki.addEventListener("click", () => goster(aktif + 1, 1));
  d.kapat.addEventListener("click", () => dialog.close());

  /* --- Klavye ---
     ← ve → görsel değiştirir. Escape'i tarayıcı zaten yönetir
     (showModal ile açılan pencere Escape'le kapanır), o yüzden burada yok.
     Ctrl / Alt / Cmd ile basılan kısayollara karışmayız. */
  dialog.addEventListener("keydown", (olay) => {
    if (olay.altKey || olay.ctrlKey || olay.metaKey) return;
    if (olay.key === "ArrowLeft") {
      olay.preventDefault();
      goster(aktif - 1, -1);
    } else if (olay.key === "ArrowRight") {
      olay.preventDefault();
      goster(aktif + 1, 1);
    }
  });

  /* --- Kapanınca odak ---
     Tarayıcı odağı açan düğmeye kendisi geri verir. Vermezse (odak
     <body>'de kaldıysa) biz götürürüz. */
  dialog.addEventListener("close", () => {
    dokunus = null;
    kaydir(0);
    if (sonTetikleyici && (document.activeElement === document.body || !document.activeElement)) {
      sonTetikleyici.focus();
    }
  });

  /* --- Dışına tıklayınca kapanma ---
     closedby="any" bunu tarayıcıya yaptırır. Desteklemeyen tarayıcılar
     (ör. Safari) için yedek: basma VE bırakma pencere kutusunun dışında
     olmalı; içeride başlayıp dışarıda biten bir sürükleme kapatmaz. */
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    const disarida = (olay) => {
      const r = dialog.getBoundingClientRect();
      return olay.clientX < r.left || olay.clientX > r.right ||
             olay.clientY < r.top || olay.clientY > r.bottom;
    };
    let disaridaBasildi = false;
    dialog.addEventListener("pointerdown", (olay) => { disaridaBasildi = disarida(olay); });
    dialog.addEventListener("pointerup", (olay) => {
      if (disaridaBasildi && disarida(olay)) dialog.close();
    });
  }
})();

/* Sahnelerdeki eşya kartları: ad, fotoğraf, ücret ve adres aynı ilandan gelir (/api/galeri/esyalar, yalnız Keşfet'te yayında olanlar).
   Uyan ilan yoksa bu açıkça yazar ve bağlantı Keşfet aramasında kalır. */
(function () {
  "use strict";
  const kartlar = Array.from(document.querySelectorAll("a.gd-esya[data-esya]"));
  if (!kartlar.length) return;
  const tl = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2, trailingZeroDisplay: "stripIfInteger" });
  fetch("/api/galeri/esyalar", { headers: { accept: "application/json" } }).then(function (y) { return y.ok ? y.json() : null; }).then(function (v) {
    if (!v) return; // sunucuya ulaşılamadı: bağlantılar Keşfet aramasına gider
    kartlar.forEach(function (k) {
      const i = v.items[k.dataset.esya], li = k.closest("li");
      if (!i) { k.querySelector("small").textContent = "Şu an uygun ilan yok"; return; }
      const foto = document.createElement("img");
      foto.src = i.image.src; foto.alt = ""; foto.width = 56; foto.height = 42; foto.loading = "lazy"; foto.decoding = "async";
      k.dataset.ilan = i.id;
      k.href = "ilan.html?id=" + i.id;
      k.prepend(foto);
      k.querySelector("b").textContent = i.title;
      k.querySelector("small").textContent = tl.format(i.dailyPriceKurus / 100) + " TL / gün";
      if (window.BVKart) li.append(window.BVKart.favoriDugmesi({ id: i.id, title: i.title }, false));
    });
    // "… planla" aşağıdaki konsept planını açar (js/galeri-plan.js); burada yalnız sahnedeki eşyaların günlük toplamı yazılır
    document.querySelectorAll("a.gd-plan").forEach(function (a) {
      const u = Array.from(a.closest(".gd-kunye").querySelectorAll("a[data-ilan]")).map(function (k) { return v.items[k.dataset.esya].dailyPriceKurus; });
      if (u.length < 2) return;
      const s = document.createElement("span");
      s.className = "gd-plan-toplam";
      s.textContent = u.length + " eşya, " + tl.format(u.reduce(function (t, x) { return t + x; }, 0) / 100) + " TL / gün";
      a.after(s);
    });
    const g = document.querySelector("main");
    if (window.BVKart && g.querySelector("[data-favori]")) window.BVKart.bagla(g);
  }).catch(function () { /* ağ hatası: bağlantılar yine çalışır */ });
})();

/* Baskı yığını: yapışmayı CSS yapar (position: sticky). Burada kaydırma konumundan yalnız baskıların hareketi ve hangi yazının
   göründüğü hesaplanır. Geniş ekranda baskı aşağıdan eğik gelir; dar ekranda yandan gelir, yazının üstünden geçmez.
   Hareketi azalt açıksa ya da fotoğraf ile yazı ekrana birlikte sığmıyorsa (data-duz) sayfa düz sıra kalır. */
(function () {
  "use strict";
  const yigin = document.querySelector("[data-yigin]"), ic = document.querySelector("[data-yigin-ic]");
  if (!yigin || !ic) return;
  const kok = document.documentElement;
  const hareketli = window.matchMedia("(prefers-reduced-motion: no-preference)");
  const genis = window.matchMedia("(min-width: 56em)"), masaustu = window.matchMedia("(min-width: 64em)");
  const baskilar = Array.from(ic.querySelectorAll("li > .gd-foto"));
  const yazilar = Array.from(ic.querySelectorAll(".gd-yazi")); // 0: açılış, 1…6: sahneler
  const serit = ic.querySelector("[data-serit]"), seritBag = Array.from(ic.querySelectorAll("[data-serit] a")); // masaüstü sahne şeridi
  const GELIS = [0, 7, -6, 6, -7, 5], DURUS = [-2.4, 1.8, -1.6, 2.2, -2, 0];
  const EN_DAR = 0.7; // baskı sütunun bundan dar kalacaksa düz sıra daha iyi
  const sinir = (x) => Math.min(1, Math.max(0, x));
  let bekliyor = false, ust = 0, alan = 0, canli = false, kuruldu = false, aktif = 0, satirlar = []; // satirlar: sahne satırlarının üst kenarı

  function olc() {
    ust = document.querySelector(".v2-baslik").offsetHeight;
    // clientHeight: telefonda adres çubuğu açılıp kapanınca değişmez (svh ile aynı)
    alan = kok.clientHeight - ust - (parseFloat(getComputedStyle(kok).getPropertyValue("--cerez-boy")) || 0);
    const b = getComputedStyle(ic), sutun = ic.clientWidth - parseFloat(b.paddingLeft) - parseFloat(b.paddingRight), rem = parseFloat(getComputedStyle(kok).fontSize);
    const yaziBoy = Math.ceil(Math.max(...yazilar.map((y) => { const d = y.firstElementChild; return d.lastElementChild.getBoundingClientRect().bottom - d.firstElementChild.getBoundingClientRect().top; })));
    const en = Math.min(sutun, (alan - yaziBoy - 3.75 * rem) * 4 / 3); // 3,75rem: üst boşluk, ara ve alt pay
    const yeni = hareketli.matches && (genis.matches ? yaziBoy + (masaustu.matches ? 7 : 2) * rem <= alan : en >= sutun * EN_DAR);
    const icinde = kuruldu && yeni !== canli && ic.getBoundingClientRect().top < 0 && ic.getBoundingClientRect().bottom > ust, sahne = icinde ? (canli ? aktif : duzSahne()) : -1;
    yigin.toggleAttribute("data-duz", !yeni);
    if (yeni && !genis.matches) yigin.style.setProperty("--baski-en", Math.floor(en) + "px"); else yigin.style.removeProperty("--baski-en");
    yigin.style.setProperty("--yazi-boy", yaziBoy + "px");
    yigin.style.setProperty("--baski-boy", baskilar[0].offsetHeight + "px");
    canli = yeni;
    let y = 0;
    satirlar = canli ? getComputedStyle(ic).gridTemplateRows.split(" ").map((s) => { const t = y; y += parseFloat(s); return t; }) : [];
    if (!canli) { baskilar.forEach((f) => { f.style.transform = ""; }); yazilar.forEach((z) => z.removeAttribute("data-aktif")); }
    if (sahne >= 0) sahneyeGit(sahne); // düzen değişti (çerez şeridi, ekran dönmesi): kişi aynı sahnede kalsın
    ciz();
  }
  /** Düz sırada ekranın ortasına en yakın sahne */
  function duzSahne() {
    let s = 0;
    baskilar.forEach((f, i) => { if (f.getBoundingClientRect().top < window.innerHeight / 2) s = i + 1; });
    return s;
  }
  function sahneyeGit(i) {
    const hedef = canli ? ic.getBoundingClientRect().top + satirlar[i] - ust : (i ? baskilar[i - 1] : ic).getBoundingClientRect().top - ust - 16;
    window.scrollTo({ top: Math.ceil(window.scrollY + hedef), behavior: "instant" });
  }
  function ciz() {
    bekliyor = false;
    if (!canli) return;
    const dar = !genis.matches, bas = ic.getBoundingClientRect().top - ust;
    // Satır üst kenarı görünür alana girince 0, menünün altına varınca 1
    const gelen = yazilar.map((y, i) => sinir(1 - (bas + satirlar[i]) / alan));
    baskilar.forEach((b, i) => {
      const g = i ? gelen[i + 1] : 1, sonra = i < baskilar.length - 1 ? gelen[i + 2] : 0;
      const e = dar && i ? sinir((g - 0.3) / 0.6) : g, ortu = sinir(((dar ? (sonra - 0.3) / 0.6 : sonra) - 0.3) / 0.7); // sıradaki ucunu gösterirken üstteki düz durur
      const kalan = Math.pow(1 - e, 1.4), don = GELIS[i] * kalan * (dar ? 0.6 : 1) + DURUS[i] * ortu;
      const x = dar ? (kalan * (kok.clientWidth + 32)).toFixed(1) + "px" : (Math.sign(GELIS[i]) * kalan * 5).toFixed(2) + "%";
      b.style.transform = `translateX(${x}) rotate(${don.toFixed(3)}deg)`;
    });
    // Yazı: gelen baskı yerin yarısını geçince sıradaki sahneninki gelir. Açılıştan ilk sahneye baskı gelmez, kısa bir kaydırma yeter.
    aktif = 0;
    gelen.forEach((g, i) => { if (i && g >= (i === 1 ? 0.75 : dar ? 0.62 : 0.55)) aktif = i; });
    yazilar.forEach((y, i) => { y.toggleAttribute("data-aktif", i === aktif); });
    seritBag.forEach((a, i) => { if (i === aktif - 1) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); });
  }
  const iste = () => { if (!bekliyor) { bekliyor = true; requestAnimationFrame(ciz); } };
  window.addEventListener("scroll", iste, { passive: true });
  window.addEventListener("pageshow", olc);
  window.addEventListener("resize", olc);
  [hareketli, genis].forEach((m) => m.addEventListener("change", olc));
  const boyut = new ResizeObserver(olc);
  [baskilar[0], ...yazilar.flatMap((y) => [y.firstElementChild, ...y.querySelectorAll("ul")])].forEach((e) => boyut.observe(e));
  new MutationObserver(olc).observe(kok, { attributes: true, attributeFilter: ["style"] }); // --cerez-boy (js/cerez.js)

  /* Klavye: odak, görünmeyen bir sahnenin yazısına, bağlantısına ya da fotoğrafına gelirse o sahne aynı karede açılır.
     Açılıştaki altı bağlantı da buna dahildir (geriye doğru Tab). */
  ic.addEventListener("focusin", (o) => {
    if (!canli || (serit && serit.contains(o.target))) return; // şerit her sahnede görünür
    const li = o.target.closest("li:has(> .gd-yazi)"), foto = o.target.closest(".gd-foto");
    const sahne = li ? yazilar.indexOf(li.querySelector(".gd-yazi")) : 0;
    yigin.setAttribute("data-klavye", ""); // tarayıcının kendi kaydırması da geçişsiz sayılır
    ciz();
    if (sahne !== aktif && !(foto && sahne === 1 && aktif === 0)) { sahneyeGit(sahne); ciz(); }
    void ic.offsetHeight; // geçişsiz hâl çizilsin, sonra geçişler geri açılsın
    requestAnimationFrame(() => requestAnimationFrame(() => yigin.removeAttribute("data-klavye")));
  });
  olc();
  /* Geri dönüşte ayrılınan yer: tarayıcı konumu yığın/düz sıra kararından önce getirebildiği için burada yeniden kurulur.
     Kişi o arada kaydırır ya da tuşa basarsa dokunulmaz. "Aynı sahnede kal" kuralı da ancak bundan sonra başlar. */
  const YER = "bendevar-galeri-yer", gezinme = performance.getEntriesByType("navigation")[0];
  let don = null, dokundu = false;
  try { don = JSON.parse(sessionStorage.getItem(YER) || "null"); } catch (e) { /* özel mod */ }
  if (!gezinme || gezinme.type !== "back_forward" || !don || don.en !== kok.clientWidth) don = null;
  ["wheel", "touchstart", "keydown", "pointerdown"].forEach((o) => window.addEventListener(o, () => { dokundu = true; }, { passive: true }));
  const yerineKoy = () => { if (don && !dokundu && Math.abs(window.scrollY - don.y) > 1) window.scrollTo({ top: don.y, behavior: "instant" }); };
  yerineKoy();
  window.addEventListener("pageshow", () => {
    yerineKoy();
    requestAnimationFrame(() => requestAnimationFrame(yerineKoy));
    setTimeout(() => { yerineKoy(); don = null; kuruldu = true; }, 500);
  });
  window.addEventListener("pagehide", () => { // sayfa bellekte kalırsa (hızlı geri dönüş) aynı değerler kullanılır
    don = { y: Math.round(window.scrollY), en: kok.clientWidth };
    kuruldu = dokundu = false;
    try { sessionStorage.setItem(YER, JSON.stringify(don)); } catch (e) { /* özel mod */ }
  });
})();
