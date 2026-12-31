/* =====================================================================
   BendeVar 2.0 — Keşfet ↔ ilan geçişi (gecis.js) · 2026-12-23
   ---------------------------------------------------------------------
   index, urunler, ilan ve hesap sayfalarında, <head> içinde "defer" OLMADAN
   yüklenir: sayfalar arası geçişin yeni sayfa anı (pagereveal) ilk
   çizimden önce yakalanmalıdır. Destek yoksa normal gezinme olur.
   - Kartın görünen bilgisi (başlık, semt, küçük görsel) bu sekmede
     sessionStorage'da taşınır; ilan sayfası ilk karede boş açılmaz.
   - Kişisel bilgi taşınmaz; kayıt sekmeyle birlikte silinir.
   ===================================================================== */
(function () {
  "use strict";
  const KART = "bendevar-gecis";        // son açılan kart
  const KESFET = "bendevar-kesfet";     // Keşfet'teki son liste, adres ve kaydırma
  const oku = function (k) { try { return JSON.parse(sessionStorage.getItem(k) || "null"); } catch (e) { return null; } };
  const yaz = function (k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* özel mod ya da dolu */ } };
  const ilanNo = function (adres) {
    try { const u = new URL(adres, location.href); return /\/ilan\.html$/.test(u.pathname) ? Number(u.searchParams.get("id")) || 0 : 0; } catch (e) { return 0; }
  };
  const kesfetMi = function (adres) { try { return /\/urunler\.html$/.test(new URL(adres, location.href).pathname); } catch (e) { return false; } };
  const anaMi = function (adres) { try { return /\/(index\.html)?$/.test(new URL(adres, location.href).pathname); } catch (e) { return false; } };
  const hesapMi = function (adres) { try { return /\/hesap\.html$/.test(new URL(adres, location.href).pathname); } catch (e) { return false; } };
  const listeMi = function (adres) { return kesfetMi(adres) || hesapMi(adres) || anaMi(adres); }; // kartları ilan sayfasına açılan sayfalar
  const gorunur = function (n) { const r = n.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight; };

  function adla(oge, gecis) {
    if (!oge) return;
    oge.style.viewTransitionName = "urun-gorsel";
    gecis.finished.catch(function () {}).then(function () { oge.style.viewTransitionName = ""; });
  }
  function kartGorseli(id) {
    const p = document.querySelector('[data-plan-ilan="' + id + '"]'); // ana sayfadaki plan listesi
    if (p) return gorunur(p) ? p : null;
    const pencere = document.querySelector("[data-onizleme][open] [data-o-img]");
    if (pencere) return pencere;
    const g = document.querySelector('.v2-kart[data-ilan="' + id + '"] .v2-kart__gorsel img');
    return g && gorunur(g) ? g : null;
  }

  /** İlan sayfası: bilgisi bilinen kart varsa başlık ve görsel ilk karede yerini alır. */
  function onDoldur() {
    const id = ilanNo(location.href), k = oku(KART);
    const makale = document.querySelector("[data-ilan-icerik]");
    if (!makale || !makale.hidden || !k || k.id !== id || !k.src) return false;
    const y = function (s, m) { const n = makale.querySelector(s); if (n) n.textContent = m; };
    y("[data-baslik]", k.baslik);
    y("[data-yer]", k.yer + " · yaklaşık konum");
    y("[data-kategori]", k.kategori);
    const img = makale.querySelector("[data-galeri-img]");
    img.src = k.src;
    img.alt = k.alt || "";
    makale.classList.add("v2-ilan__makale--on");
    makale.hidden = false;
    const iskelet = document.querySelector("[data-ilan-yukleniyor]");
    if (iskelet) iskelet.hidden = true;
    return true;
  }

  // "Referrer-Policy: no-referrer" yüzünden yeni sayfa nereden gelindiğini göremez; adres burada bırakılır
  const NEREDEN = "bendevar-nereden", KAPI = "bendevar-kapi";
  let tiklanan = null;
  document.addEventListener("click", function (o) { tiklanan = o.target.closest ? o.target.closest(".v2-kat__bag") : null; }, true);
  window.addEventListener("pageswap", function (o) {
    yaz(NEREDEN, { url: location.pathname + location.search, t: Date.now() });
    if (!o.viewTransition || !o.activation || !o.activation.entry) return;
    const hedef = o.activation.entry.url, id = ilanNo(hedef);
    if (anaMi(location.href) && kesfetMi(hedef)) { // seçilen kategorinin fotoğrafı Keşfet'in ilk kapısına taşınır
      const g = tiklanan && tiklanan.querySelector(".v2-kat__gorsel");
      if (g && gorunur(g)) { yaz(KAPI, { src: g.currentSrc || g.src, t: Date.now() }); adla(g, o.viewTransition); }
    } else if (id && listeMi(location.href)) adla(kartGorseli(id), o.viewTransition);
    else if ((kesfetMi(hedef) || anaMi(hedef)) && ilanNo(location.href)) {
      const g = document.querySelector("[data-galeri-img]");
      if (g && gorunur(g)) adla(g, o.viewTransition);
    }
  });
  window.addEventListener("pagereveal", function (o) {
    const ilandaMi = ilanNo(location.href);
    if (ilandaMi) onDoldur();
    if (!o.viewTransition) return;
    const n = oku(NEREDEN), nereden = n && Date.now() - n.t < 5000 ? n.url : "";
    const kapi = oku(KAPI);
    if (kesfetMi(location.href) && anaMi(nereden) && kapi && Date.now() - kapi.t < 5000) {
      const k = document.querySelector("[data-kapilar] .v2-kapi img");
      if (k && k.getClientRects().length) { k.src = kapi.src; adla(k, o.viewTransition); }
    } else if (ilandaMi && listeMi(nereden)) {
      const g = document.querySelector("[data-ilan-icerik]:not([hidden]) [data-galeri-img]");
      if (g) adla(g, o.viewTransition);
    } else if (kesfetMi(location.href) || anaMi(location.href)) {
      const id = ilanNo(nereden), g = id ? kartGorseli(id) : null;
      if (g) adla(g, o.viewTransition);
    }
  });

  window.BVGecis = { KART: KART, KESFET: KESFET, oku: oku, yaz: yaz, onDoldur: onDoldur, kesfetMi: kesfetMi };
})();
