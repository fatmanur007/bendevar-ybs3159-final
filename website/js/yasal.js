/* =====================================================================
   BendeVar 2.0 — Yasal metin penceresi (yasal.js) · ortak footer'lı bütün sayfalar
   ---------------------------------------------------------------------
   - Metinlerin tek kaynağı kvkk.html, gizlilik.html ve kosullar.html sayfalarıdır.
     <a data-yasal href="kvkk.html"> tıklanınca metin o sayfadan alınır ve aynı sayfada,
     kaydırılabilir <dialog> içinde açılır. JS yoksa ya da yeni sekmede açılırsa bağlantı
     sayfanın kendisine gider.
   - X, Escape ve dış tıklama kapatır.
   - BVKvkkOnay(form): kayıt ve iletişim formlarındaki okuma kutusunun ortak mantığı.
   - data-yasal-oku (kayıt, iletişim): "Okudum, Devam Et" düğmesi, metin sonuna kadar kaydırılınca
     açılır; basılınca "kvkk:okundu" olayı okunan metnin sürümüyle düşer. X ile kapatmak
     okundu saymaz. Bu denetim yalnız arayüzdedir; onayı ve sürümü sunucu da denetler.
   ===================================================================== */
(function () {
  "use strict";

  /* Okuma kutusu (.v2-kvkk-onay): metin sonuna kadar okununca açılır. Açık rıza değil,
     aydınlatma metninin okunduğuna ilişkin kayıttır. Zorunluluğu sunucu da denetler. */
  const UYARI = "Devam edebilmek için lütfen KVKK Aydınlatma Metni'ni okuyup onaylayın.";
  window.BVKvkkOnay = function (form) {
    const kap = form.querySelector(".v2-kvkk-onay");
    const kutu = kap.querySelector("input[type=checkbox]");
    const ipucu = kap.querySelector("[data-kvkk-kutu-ipucu]");
    const hata = kap.querySelector(".v2-kvkk-uyari");
    let surum = ""; // okunan metnin sürümü; formla birlikte sunucuya gider
    function uyar(metin) {
      hata.textContent = metin || "";
      hata.hidden = !metin;
      if (metin) kutu.setAttribute("aria-invalid", "true"); else kutu.removeAttribute("aria-invalid");
    }
    kutu.checked = false;
    kutu.disabled = true;
    document.addEventListener("kvkk:okundu", function (olay) {
      surum = olay.detail.surum;
      kutu.disabled = false;
      uyar("");
      if (!kutu.checked) ipucu.textContent = "Metni okudun. Şimdi kutuyu işaretleyebilirsin.";
      kutu.focus();
    });
    kutu.addEventListener("change", function () {
      uyar("");
      ipucu.textContent = kutu.checked ? "Teşekkürler. Metni okuduğun, formla birlikte kaydedilir." : "Devam etmek için bu kutuyu işaretlemen gerekiyor.";
    });
    kap.querySelector("[data-kvkk-secim]").addEventListener("click", function () { if (kutu.disabled) uyar(UYARI); });
    return {
      kutu: kutu,
      uyar: uyar,
      eksik: function () { return kutu.checked ? "" : UYARI; },
      surum: function () { return surum; },
      // Kapalı kutu odak alamaz: odak metni açan bağlantıya gider
      odakla: function () { (kutu.disabled ? kap.querySelector("[data-kvkk-ac]") : kutu).focus(); },
    };
  };

  /** "3. Başlık" → numara ayrı bir parça olur (yeşil, sabit genişlik); ekran okuyucu metni aynı okur. */
  function numaralariAyir(kok) {
    kok.querySelectorAll("h2, h3").forEach(function (h) {
      const ilk = h.firstChild, m = ilk && ilk.nodeType === 3 && ilk.data.match(/^\s*(\d+\.)\s*/);
      if (!m) return;
      const no = document.createElement("span");
      no.className = "v2-yasal__no";
      no.textContent = m[1] + " ";
      ilk.data = ilk.data.slice(m[0].length);
      h.prepend(no);
    });
  }

  /* Metnin kendi sayfası: soldaki dizin okunan bölümü işaretler */
  const sayfa = document.querySelector("[data-yasal-metin]");
  if (sayfa) {
    numaralariAyir(sayfa);
    const baglar = Array.from(document.querySelectorAll(".v2-rehber__dizin a[href^='#']"));
    const basliklar = baglar.map(function (a) { return document.getElementById(a.hash.slice(1)); });
    let bekliyor = false;
    const isaretle = function () {
      bekliyor = false;
      let aktif = 0;
      basliklar.forEach(function (h, i) { if (h && h.getBoundingClientRect().top < innerHeight * 0.3) aktif = i; });
      if (scrollY + innerHeight >= document.documentElement.scrollHeight - 4) aktif = baglar.length - 1;
      baglar.forEach(function (a, i) {
        if (i !== aktif) return a.removeAttribute("aria-current");
        if (a.hasAttribute("aria-current")) return;
        a.setAttribute("aria-current", "true");
        // Dar ekranda dizin yana kayan tek satırdır: okunan bölüm görünür kalsın
        const l = a.closest("ol");
        if (l.scrollWidth > l.clientWidth) l.scrollTo({ left: a.offsetLeft - l.offsetLeft - 16, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      });
    };
    addEventListener("scroll", function () { if (!bekliyor) { bekliyor = true; requestAnimationFrame(isaretle); } }, { passive: true });
    isaretle();
  }

  if (!window.HTMLDialogElement || !window.DOMParser) return;
  const metinler = new Map(); // adres → { baslik, surum, icerik }
  const okunanlar = new Set();
  let p = null; // pencerenin parçaları
  let acik = null; // { adres, oku }

  function kur() {
    const kutu = document.createElement("div");
    kutu.innerHTML =
      '<dialog class="v2-kvkk" closedby="any" aria-labelledby="yasal-pencere-baslik" data-yasal-pencere><div class="v2-kvkk__ic">' +
      '<div class="v2-kvkk__ust"><h2 id="yasal-pencere-baslik"></h2>' +
      '<button class="v2-panel__kapat" type="button" aria-label="Kapat" data-yasal-kapat><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button><i class="v2-kvkk__ilerleme" aria-hidden="true"></i></div>' +
      '<div class="v2-kvkk__orta"><nav class="v2-kvkk__dizin" aria-label="Metnin bölümleri" data-yasal-dizin hidden></nav>' +
      '<div class="v2-kvkk__govde v2-yasal" tabindex="0" role="region" aria-labelledby="yasal-pencere-baslik" data-yasal-govde></div></div>' +
      '<div class="v2-kvkk__alt" hidden><p role="status"></p><button class="v2-dugme" type="button" data-yasal-okudum disabled>Okudum, Devam Et</button></div>' +
      "</div></dialog>";
    const d = kutu.firstChild;
    document.body.append(d);
    p = {
      pencere: d, baslik: d.querySelector("h2"), govde: d.querySelector("[data-yasal-govde]"),
      alt: d.querySelector(".v2-kvkk__alt"), ipucu: d.querySelector(".v2-kvkk__alt p"), okudum: d.querySelector("[data-yasal-okudum]"),
      dizin: d.querySelector("[data-yasal-dizin]"), ilerleme: d.querySelector(".v2-kvkk__ilerleme"),
    };
    d.querySelector("[data-yasal-kapat]").addEventListener("click", function () { d.close(); });
    // Dış tıklama: closedby="any" bilmeyen tarayıcılar için (zemin tıklaması <dialog>'un kendisine düşer)
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      d.addEventListener("click", function (olay) { if (olay.target === d) d.close(); });
    }
    p.govde.addEventListener("scroll", function () { sonaGeldiMi(); yeriGoster(); }, { passive: true });
    window.addEventListener("resize", sonaGeldiMi);
    p.okudum.addEventListener("click", function () {
      const surum = metinler.get(acik.adres).surum;
      d.close();
      document.dispatchEvent(new CustomEvent("kvkk:okundu", { detail: { surum: surum } }));
    });
  }

  /** Üstteki ince çizgi ne kadarının okunduğunu, yandaki dizin hangi bölümde olunduğunu gösterir. */
  function yeriGoster() {
    const g = p.govde, boy = g.scrollHeight - g.clientHeight;
    p.ilerleme.style.transform = "scaleX(" + (boy > 4 ? Math.min(1, g.scrollTop / boy) : 1) + ")";
    if (p.dizin.hidden) return;
    const ust = g.getBoundingClientRect().top + 48;
    let aktif = 0;
    const basliklar = Array.from(g.querySelectorAll("h3"));
    basliklar.forEach(function (h, i) { if (h.getBoundingClientRect().top <= ust) aktif = i; });
    if (boy > 4 && g.scrollTop >= boy - 4) aktif = basliklar.length - 1;
    Array.from(p.dizin.children).forEach(function (b, i) {
      if (i !== aktif) return b.removeAttribute("aria-current");
      if (b.hasAttribute("aria-current")) return;
      b.setAttribute("aria-current", "true");
      const k = b.offsetTop - p.dizin.clientHeight / 2 + b.offsetHeight / 2;
      p.dizin.scrollTop = k;
    });
  }
  function dizinKur() {
    const basliklar = Array.from(p.govde.querySelectorAll("h3"));
    p.dizin.hidden = basliklar.length < 3;
    p.dizin.replaceChildren.apply(p.dizin, basliklar.map(function (h) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = h.textContent.replace(/^\d+\.\s*/, "");
      b.addEventListener("click", function () {
        const hareketsiz = matchMedia("(prefers-reduced-motion: reduce)").matches;
        p.govde.scrollTo({ top: p.govde.scrollTop + h.getBoundingClientRect().top - p.govde.getBoundingClientRect().top - 20, behavior: hareketsiz ? "auto" : "smooth" });
      });
      return b;
    }));
    yeriGoster();
  }

  function sonaGeldiMi() {
    if (!acik || !acik.oku || !p.pencere.open || !metinler.has(acik.adres)) return;
    const g = p.govde;
    if (!okunanlar.has(acik.adres) && g.scrollTop + g.clientHeight < g.scrollHeight - 4) return;
    okunanlar.add(acik.adres);
    p.okudum.disabled = false;
    p.ipucu.textContent = "Metnin sonuna geldin.";
  }

  async function getir(adres) {
    if (metinler.has(adres)) return metinler.get(adres);
    const y = await fetch(adres, { cache: "no-cache", credentials: "same-origin" });
    if (!y.ok) throw new Error("metin alınamadı");
    const belge = new DOMParser().parseFromString(await y.text(), "text/html");
    const kaynak = belge.querySelector("[data-yasal-metin]");
    if (!kaynak) throw new Error("metin yok");
    const icerik = document.createDocumentFragment();
    Array.from(kaynak.children).forEach(function (c) { icerik.append(document.importNode(c, true)); });
    icerik.querySelectorAll("[id]").forEach(function (e) { e.removeAttribute("id"); });
    // Pencerenin başlığı h2 olduğu için bölümler bir düzey iner
    icerik.querySelectorAll("h2").forEach(function (h) {
      const h3 = document.createElement("h3");
      h3.append.apply(h3, Array.from(h.childNodes));
      h.replaceWith(h3);
    });
    const m = { baslik: belge.querySelector("h1").textContent.trim(), surum: kaynak.dataset.surum, icerik: icerik };
    metinler.set(adres, m);
    return m;
  }

  async function goster(bag, oku) {
    if (!p) kur();
    const adres = bag.href;
    acik = { adres: adres, oku: oku };
    p.baslik.textContent = bag.textContent.trim();
    p.govde.textContent = "Metin yükleniyor…";
    p.alt.hidden = !oku;
    p.dizin.hidden = true;
    p.okudum.disabled = true;
    p.ipucu.textContent = "Devam etmek için metni sonuna kadar kaydır.";
    if (!p.pencere.open) p.pencere.showModal(); // kapanınca odak bağlantıya kendiliğinden döner
    p.govde.focus({ focusVisible: false }); // klavyeyle de hemen kaydırılabilsin
    try {
      const m = await getir(adres);
      if (acik.adres !== adres) return; // bu arada başka metin açıldı
      p.baslik.textContent = m.baslik;
      p.govde.replaceChildren(m.icerik.cloneNode(true));
      // Kayıtta formdan ayrılmamak için metnin içindeki bağlantılar yeni sekmede açılır
      if (oku) p.govde.querySelectorAll("a[href]").forEach(function (a) { a.target = "_blank"; a.rel = "noopener"; });
      numaralariAyir(p.govde);
      p.govde.scrollTop = 0;
      dizinKur();
      sonaGeldiMi(); // metin ekrana tümüyle sığıyorsa kaydırma olayı hiç gelmez
    } catch (e) {
      if (acik.adres !== adres) return;
      const a = document.createElement("a");
      a.href = adres; a.target = "_blank"; a.rel = "noopener"; a.textContent = "Metni ayrı sayfada aç";
      p.govde.replaceChildren("Metin şu an yüklenemedi. Pencereyi kapatıp yeniden dene. ", a);
    }
  }

  document.addEventListener("click", function (olay) {
    const bag = olay.target.closest && olay.target.closest("a[data-yasal]");
    if (!bag || olay.defaultPrevented || olay.button || olay.ctrlKey || olay.metaKey || olay.shiftKey || olay.altKey || bag.target === "_blank") return;
    if (new URL(bag.href).pathname === location.pathname) return; // zaten o metnin sayfasında
    olay.preventDefault();
    goster(bag, bag.hasAttribute("data-yasal-oku"));
  });
})();
