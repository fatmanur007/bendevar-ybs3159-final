/* =====================================================================
   BendeVar 2.0 — Ortak etkileşim katmanı (etkilesim.js) · 2026-12-23
   ---------------------------------------------------------------------
   v2.js'ten sonra, sayfa betiklerinden önce yüklenir. Kütüphane yok.
   window.BVE adıyla açılır. Bu dosya çalışmazsa sayfalar eskisi gibi
   okunur ve kullanılır: içerik burada gizlenip burada gösterilir.

   İÇİNDEKİLER
     1. Yardımcılar (hareket tercihi, metin sadeleştirme, API)
     2. Bildirimler: yığın, birleştirme, "Geri al"
     3. Sayı geçişi ve yıldız çizimi
     4. Düğme durumları (bekliyor, tamam) ve kopyalama
     5. Favoriler: iyimser, sıraya dizilmiş, sekmeler arası eşit
     6. Son aramalar ve son bakılanlar (yalnız bu tarayıcı)
     7. İpucu balonu
     8. Kaydırınca belirme, sayfa içi bağlantılar, yukarı çık
     9. Hızlı arama (Ctrl/Cmd + K) ve arama önerileri
    10. Çevrimdışı bildirimi, arka plan sekmesi
    11. Formlar: harf sayacı, kaydedilmemiş değişiklik uyarısı
   ===================================================================== */
(function () {
  "use strict";

  const kokOge = document.documentElement;
  const azMedya = window.matchMedia("(prefers-reduced-motion: reduce)");
  const azalt = function () { return azMedya.matches; };

  /* ---------- 1. Yardımcılar ---------- */
  function el(tag, sinif, metin) {
    const n = document.createElement(tag);
    if (sinif) n.className = sinif;
    if (metin !== undefined && metin !== null) n.textContent = metin;
    return n;
  }
  const SVG = "http://www.w3.org/2000/svg";
  function svg(yol, oz) {
    const s = document.createElementNS(SVG, "svg");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("aria-hidden", "true");
    s.setAttribute("focusable", "false");
    const p = document.createElementNS(SVG, "path");
    p.setAttribute("d", yol);
    Object.entries(Object.assign({ fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round" }, oz || {}))
      .forEach(function (x) { p.setAttribute(x[0], x[1]); });
    s.append(p);
    return s;
  }
  const IKON = {
    basari: "M5 12.5l4.5 4.5L19 7.5",
    bilgi: "M12 11v5.5M12 7.6v.2",
    uyari: "M12 7v6M12 16.4v.2",
    hata: "M12 7v6M12 16.4v.2",
    kapat: "M7 7l10 10M17 7L7 17",
    ara: "M10.5 17a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13zM15.5 15.5 20 20",
    saat: "M12 7.5V12l3 2M12 20a8 8 0 1 1 0-16 8 8 0 0 1 0 16z",
    izgara: "M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z",
    yukari: "M6 14.5l6-6 6 6",
    sayfa: "M7 4h7l4 4v12H7zM14 4v4h4",
    yer: "M12 21s-6.5-6.2-6.5-11.2a6.5 6.5 0 0 1 13 0C18.5 14.8 12 21 12 21zM12 7.5v4.6M9.7 9.8h4.6",
  };
  /** Türkçe harfleri ve işaretleri sadeleştirir (backend/lib/bolgeler.js › kelimeler ile aynı kural). */
  function sade(m) {
    return String(m || "").toLocaleLowerCase("tr")
      .replace(/[çğıöşüâîû]/g, function (h) { return { "ç": "c", "ğ": "g", "ı": "i", "ö": "o", "ş": "s", "ü": "u", "â": "a", "î": "i", "û": "u" }[h]; })
      .normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  }
  const TL = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 0 });
  const KURUSLU = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2, trailingZeroDisplay: "stripIfInteger" });
  const tl = function (kurus) { return KURUSLU.format(kurus / 100) + " TL"; };
  // Son aramalar ve bakılanlar çerez tercihine bağlıdır: izin yoksa sekme kapanınca unutulur (js/cerez.js)
  function depoOku(anahtar) {
    try { return JSON.parse(BVCerez.oku(anahtar) || "null"); } catch (e) { return null; }
  }
  function depoYaz(anahtar, deger) {
    BVCerez.sakla(anahtar, deger === null || (Array.isArray(deger) && !deger.length) ? "" : JSON.stringify(deger));
  }
  async function api(yol, secenek) {
    const s = Object.assign({ credentials: "same-origin" }, secenek || {});
    s.headers = Object.assign({ accept: "application/json" }, s.headers);
    let r;
    try { r = await fetch(yol, s); } catch (e) {
      if (e && e.name === "AbortError") throw e;
      const h = new Error("Sunucuya ulaşılamadı. Bağlantını kontrol edip yeniden dene."); h.durum = 0; throw h;
    }
    let json = null;
    try { json = r.status === 204 ? null : await r.json(); } catch (e) { json = null; }
    if (!r.ok) {
      const h = new Error((json && json.error && json.error.message) || "İstek başarısız oldu."); h.durum = r.status; throw h;
    }
    return json;
  }

  /* ---------- 2. Bildirimler ----------
     Aynı anahtarlı bildirim yenisini açmaz, var olanı günceller. Modal pencere açıkken
     bildirim pencerenin üstünde kalsın diye yığın üst katmana (popover) alınır. */
  let yigin = null;
  const acikBildirim = new Map();
  function yiginKur() {
    if (yigin && yigin.isConnected) return yigin;
    yigin = el("div", "bve-bildirimler");
    yigin.setAttribute("role", "region");
    yigin.setAttribute("aria-label", "Bildirimler");
    const canli = el("ol", "bve-bildirimler__liste");
    canli.setAttribute("aria-live", "polite");
    canli.setAttribute("aria-relevant", "additions text");
    yigin.append(canli);
    if ("popover" in yigin) yigin.popover = "manual";
    document.body.append(yigin);
    return yigin;
  }
  function ustteTut() {
    // Üst katmanda en son açılan en üsttedir: pencere sonradan açıldıysa yığın yeniden öne alınır
    if (!yigin.showPopover) return;
    try { if (yigin.matches(":popover-open")) yigin.hidePopover(); yigin.showPopover(); } catch (e) { /* desteklenmiyor */ }
  }
  /** bildir("Favorilerinden çıkarıldı.", { tur, eylem: { ad, fn }, sure, anahtar, kalici }) */
  function bildir(metin, secenek) {
    const o = Object.assign({ tur: "bilgi", sure: 0, anahtar: null, kalici: false, eylem: null }, secenek);
    const anahtar = o.anahtar || o.tur + "|" + metin;
    yiginKur();
    let b = acikBildirim.get(anahtar);
    const yeni = !b;
    if (yeni) {
      b = { li: el("li", "bve-bildirim"), zaman: 0 };
      acikBildirim.set(anahtar, b);
    }
    b.li.dataset.tur = o.tur;
    const ikon = el("span", "bve-bildirim__ikon");
    ikon.append(svg(IKON[o.tur] || IKON.bilgi, { "stroke-width": "2.2" }));
    const parca = [ikon, el("span", "bve-bildirim__metin", metin)];
    if (o.eylem) {
      const d = el("button", "bve-bildirim__eylem", o.eylem.ad);
      d.type = "button";
      d.addEventListener("click", function () { kapat(); o.eylem.fn(); });
      parca.push(d);
    }
    const x = el("button", "bve-bildirim__kapat");
    x.type = "button";
    x.setAttribute("aria-label", "Bildirimi kapat");
    x.append(svg(IKON.kapat, { "stroke-width": "2" }));
    x.addEventListener("click", kapat);
    parca.push(x);
    b.li.replaceChildren.apply(b.li, parca);

    function kapat() {
      clearTimeout(b.zaman);
      if (acikBildirim.get(anahtar) !== b) return;
      acikBildirim.delete(anahtar);
      b.li.classList.remove("bve-bildirim--acik");
      const sil = function () {
        b.li.remove();
        if (!acikBildirim.size && yigin.hidePopover) { try { yigin.hidePopover(); } catch (e) { /* zaten kapalı */ } }
      };
      setTimeout(sil, azalt() ? 0 : 280);
    }
    b.kapat = kapat;
    const sure = o.sure || (o.eylem ? 6500 : o.tur === "hata" ? 7000 : 4000);
    const kur = function () { clearTimeout(b.zaman); if (!o.kalici) b.zaman = setTimeout(kapat, sure); };
    // Okunurken ya da düğmesine giderken kaybolmasın
    b.li.onpointerenter = function () { clearTimeout(b.zaman); };
    b.li.onpointerleave = kur;
    b.li.onfocusin = function () { clearTimeout(b.zaman); };
    b.li.onfocusout = kur;
    kur();
    if (yeni) {
      const liste = yigin.firstElementChild;
      liste.append(b.li);
      // En çok üç bildirim; en eskisi çekilir
      if (acikBildirim.size > 3) acikBildirim.values().next().value.kapat();
      ustteTut();
      void b.li.offsetWidth;
      b.li.classList.add("bve-bildirim--acik");
    } else {
      ustteTut();
    }
    return { kapat: kapat };
  }

  /* ---------- 3. Sayı geçişi ve yıldızlar ---------- */
  const sayiIsi = new WeakMap();
  /** Bir sayıyı eskisinden yenisine kısa sürede götürür; ara değer bilgi taşımaz, sonuç hep tam değerdir. */
  function say(oge, hedef, bicim, baslangic) {
    const yaz = bicim || function (n) { return TL.format(Math.round(n)); };
    const onceki = baslangic !== undefined ? baslangic : sayiIsi.has(oge) ? sayiIsi.get(oge).simdi : hedef;
    const eski = sayiIsi.get(oge);
    if (eski) cancelAnimationFrame(eski.kare);
    const is = { simdi: hedef, kare: 0 };
    sayiIsi.set(oge, is);
    if (azalt() || onceki === hedef || document.hidden) { oge.textContent = yaz(hedef); return; }
    const t0 = performance.now(), sure = 420;
    is.simdi = onceki;
    (function adim(t) {
      const p = Math.min(1, Math.max(0, (t - t0) / sure));
      is.simdi = p === 1 ? hedef : onceki + (hedef - onceki) * (1 - Math.pow(1 - p, 3));
      oge.textContent = yaz(is.simdi);
      if (p < 1) is.kare = requestAnimationFrame(adim);
    })(t0);
  }

  const YILDIZ = "M12 2.6l2.87 5.98 6.58.86-4.82 4.54 1.22 6.52L12 17.36 6.15 20.5l1.22-6.52L2.55 9.44l6.58-.86z";
  function besYildiz(sinif) {
    const s = document.createElementNS(SVG, "svg");
    s.setAttribute("viewBox", "0 0 120 24");
    s.setAttribute("class", sinif);
    s.setAttribute("aria-hidden", "true");
    s.setAttribute("focusable", "false");
    for (let i = 0; i < 5; i++) {
      const p = document.createElementNS(SVG, "path");
      p.setAttribute("d", YILDIZ);
      p.setAttribute("transform", "translate(" + i * 24 + " 0)");
      s.append(p);
    }
    return s;
  }
  const virgul = function (n) { return String(Math.round(n * 10) / 10).replace(".", ","); };
  /** Beş yıldız; doluluk ortalamanın kendisidir (4,6 → %92). */
  function yildiz(puan, secenek) {
    const o = Object.assign({ boyut: "", etiket: "5 üzerinden " + virgul(puan) }, secenek);
    const k = el("span", "bve-yildiz" + (o.boyut ? " bve-yildiz--" + o.boyut : ""));
    k.setAttribute("role", "img");
    k.setAttribute("aria-label", o.etiket);
    const dolu = besYildiz("bve-yildiz__dolu");
    // Yıldızın çevresindeki boşluk doluluğa sayılmaz: her yıldız kendi 24 birimlik gözünün 19'unu kaplar
    const tam = Math.floor(puan), kesir = puan - tam;
    const x = puan >= 5 ? 120 : tam * 24 + (kesir ? 2.55 + kesir * 18.9 : 0);
    dolu.style.clipPath = "inset(0 " + (100 - (x / 120) * 100).toFixed(2) + "% 0 0)";
    k.append(besYildiz("bve-yildiz__bos"), dolu);
    return k;
  }
  /** 5→1 dağılım; satırlar süzgeç düğmesidir. o: { yorumlar:[{rating}], secili, sec(puan|null) } */
  function dagilim(o) {
    const kap = el("div", "bve-dagilim");
    kap.setAttribute("role", "group");
    kap.setAttribute("aria-label", "Puana göre süz");
    const n = o.yorumlar.length;
    for (let p = 5; p >= 1; p--) {
      const adet = o.yorumlar.filter(function (y) { return y.rating === p; }).length;
      const d = el("button", "bve-dagilim__satir");
      d.type = "button";
      d.disabled = !adet;
      d.setAttribute("aria-pressed", String(o.secili === p));
      d.setAttribute("aria-label", p + " yıldız: " + adet + " değerlendirme");
      const cubuk = el("span", "bve-dagilim__cubuk"), ic = el("span");
      ic.style.setProperty("--oran", n ? String(adet / n) : "0");
      cubuk.append(ic);
      d.append(el("span", "bve-dagilim__puan", String(p)), svg(YILDIZ, { fill: "currentColor", stroke: "none" }), cubuk, el("span", "bve-dagilim__adet", String(adet)));
      d.addEventListener("click", function () { o.sec(o.secili === p ? null : p); });
      kap.append(d);
    }
    gorununce(kap, function () { kap.classList.add("bve-dagilim--dolu"); });
    return kap;
  }
  function gorununce(oge, fn) {
    if (azalt() || !("IntersectionObserver" in window)) { fn(); return; }
    const g = new IntersectionObserver(function (x) { if (x.some(function (y) { return y.isIntersecting; })) { g.disconnect(); fn(); } }, { threshold: 0.2 });
    g.observe(oge);
  }

  /* Değerlendirme listesi (profil ve hesap): özet, dağılım, rol ve puan süzgeci, sıralama.
     o: { yorumlar:[{ rating, body, createdAt, role, ... }], satir(y) → li, bosMetin, kart: yıldızlı özet gösterilsin mi, yalnizDagilim: ortalama sayfada zaten yazıyor,
          roller: [["renter","Kiracılardan"],…], rolKap: hazır süzgeç düğmeleri (varsa) } */
  function yorumPaneli(kap, o) {
    const secim = { puan: null, sira: "yeni", rol: "hepsi" };
    const ozet = el("div", "bve-puan-ozet"), arac = el("div", "bve-yorum-arac"), ul = el("ul", o.sinif || "bve-yorumlar");
    const kimlik = "sira-" + Math.random().toString(36).slice(2, 8);
    const rolGrubu = el("div", "bve-yorum-arac__rol");
    const duyuru = el("p", "v2-gizli");
    duyuru.setAttribute("role", "status");
    if (o.roller && !o.rolKap) {
      rolGrubu.setAttribute("role", "group");
      rolGrubu.setAttribute("aria-label", "Kimden geldiğine göre süz");
      [["hepsi", "Hepsi"]].concat(o.roller).forEach(function (r) {
        const d = el("button", "v2-cip", r[1]);
        d.type = "button";
        d.dataset.rol = r[0];
        d.addEventListener("click", function () { rolSec(r[0]); });
        rolGrubu.append(d);
      });
      arac.append(rolGrubu);
    }
    if (o.yorumlar.length > 1) {
      const et = el("label", "", "Sırala"), sec = document.createElement("select"), k = el("div", "bve-yorum-arac__sira");
      sec.id = kimlik;
      et.htmlFor = kimlik;
      [["yeni", "En yeni"], ["yuksek", "En yüksek puan"], ["dusuk", "En düşük puan"]].forEach(function (x) { sec.add(new Option(x[1], x[0])); });
      sec.addEventListener("change", function () { secim.sira = sec.value; ciz(true); });
      k.append(et, sec);
      arac.append(k);
    }
    function rolSec(rol) { secim.rol = rol; secim.puan = null; ciz(true); }
    function ciz(degisti, odakPuan) {
      const kume = o.yorumlar.filter(function (y) { return secim.rol === "hepsi" || y.role === secim.rol; });
      rolGrubu.querySelectorAll("[data-rol]").forEach(function (d) { d.setAttribute("aria-pressed", String(d.dataset.rol === secim.rol)); });
      ozet.hidden = !o.kart || !kume.length;
      if (!ozet.hidden) {
        const ort = kume.reduce(function (t, y) { return t + y.rating; }, 0) / kume.length;
        const sayi = el("div", "bve-puan-ozet__sayi"), n = el("strong");
        say(n, Math.round(ort * 10) / 10, function (x) { return (Math.round(x * 10) / 10).toFixed(1).replace(".", ","); }, ciz.son);
        ciz.son = Math.round(ort * 10) / 10;
        sayi.append(n, yildiz(ort), el("span", "", kume.length + " değerlendirme"));
        ozet.replaceChildren(o.yalnizDagilim ? "" : sayi, dagilim({ yorumlar: kume, secili: secim.puan, sec: function (p) { secim.puan = p; ciz(true, p); } }));
        if (degisti) ozet.lastChild.classList.add("bve-dagilim--dolu");
        const d = odakPuan && ozet.querySelector('[aria-pressed="true"]');
        if (d) d.focus({ preventScroll: true });
      }
      const gorunen = kume.filter(function (y) { return !secim.puan || y.rating === secim.puan; }).sort(function (a, b) {
        return (secim.sira === "yuksek" ? b.rating - a.rating : secim.sira === "dusuk" ? a.rating - b.rating : 0) || String(b.createdAt).localeCompare(String(a.createdAt));
      });
      ul.replaceChildren.apply(ul, gorunen.length ? gorunen.map(o.satir) : [el("li", "v2-alan__ipucu", o.yorumlar.length ? "Bu seçime uyan değerlendirme yok." : o.bosMetin)]);
      if (degisti) {
        duyuru.textContent = gorunen.length + " değerlendirme gösteriliyor.";
        if (!azalt() && ul.animate) ul.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: "cubic-bezier(0.23,1,0.32,1)" });
      }
    }
    kap.replaceChildren(ozet, arac, ul, duyuru);
    arac.hidden = !arac.children.length || !o.yorumlar.length;
    ciz(false);
    return { rol: rolSec };
  }
  function dogrulanmis() {
    const d = el("span", "bve-dogrulanmis");
    d.append(svg(IKON.basari, { "stroke-width": "2.4" }), document.createTextNode("Tamamlanan kiralamadan"));
    return d;
  }

  /** Uzun metin: kırpılır, "Devamını oku" ile açılır. Taşma yoksa düğme eklenmez. */
  function uzunMetin(oge, satir) {
    oge.classList.add("bve-kirp");
    oge.style.setProperty("--satir", String(satir || 4));
    requestAnimationFrame(function () {
      if (!oge.isConnected || oge.scrollHeight <= oge.clientHeight + 2) { if (oge.clientHeight) oge.classList.remove("bve-kirp"); return; }
      const d = el("button", "bve-devam", "Devamını oku");
      d.type = "button";
      d.setAttribute("aria-expanded", "false");
      d.addEventListener("click", function () {
        const ac = d.getAttribute("aria-expanded") !== "true";
        const h0 = oge.clientHeight;
        oge.classList.toggle("bve-kirp", !ac);
        const h1 = oge.clientHeight;
        d.setAttribute("aria-expanded", String(ac));
        d.textContent = ac ? "Daha az göster" : "Devamını oku";
        if (!azalt() && oge.animate) {
          oge.animate([{ height: h0 + "px", overflow: "clip" }, { height: h1 + "px", overflow: "clip" }], { duration: 240, easing: "cubic-bezier(0.23,1,0.32,1)" });
        }
      });
      oge.after(d);
    });
  }

  /* ---------- 4. Düğme durumları ---------- */
  /** Gönderim sırasında düğme: genişliği korunur, çift gönderim engellenir. */
  function bekle(dugme, metin) {
    if (dugme.dataset.bveMetin === undefined) dugme.dataset.bveMetin = dugme.textContent;
    dugme.style.minWidth = dugme.offsetWidth + "px";
    dugme.disabled = true;
    dugme.dataset.bekliyor = "";
    if (metin) dugme.textContent = metin;
  }
  function birak(dugme, metin) {
    dugme.disabled = false;
    delete dugme.dataset.bekliyor;
    dugme.style.minWidth = "";
    const eski = metin || dugme.dataset.bveMetin;
    if (eski !== undefined) dugme.textContent = eski;
    delete dugme.dataset.bveMetin;
  }
  function tamam(dugme, metin, sonra) {
    const eski = dugme.dataset.bveMetin !== undefined ? dugme.dataset.bveMetin : dugme.textContent;
    delete dugme.dataset.bekliyor;
    delete dugme.dataset.bveMetin;
    dugme.disabled = false;
    dugme.dataset.tamam = "";
    dugme.textContent = metin;
    setTimeout(function () {
      delete dugme.dataset.tamam;
      dugme.style.minWidth = "";
      if (dugme.textContent === metin) dugme.textContent = eski;
      if (sonra) sonra();
    }, 1600);
  }
  /* Sayfa betikleri gönderirken düğmeyi kendileri kapatır. Basıldıktan hemen sonra kapanan
     düğmeye bekleme halkası eklenir; açılınca kalkar. */
  let sonBasilan = null, sonBasma = 0;
  document.addEventListener("click", function (o) {
    const d = o.target.closest && o.target.closest(".v2-dugme, .v2-mini");
    if (d) { sonBasilan = d; sonBasma = performance.now(); }
  }, true);
  document.addEventListener("submit", function (o) {
    const d = o.submitter || (o.target.querySelector && o.target.querySelector("[type=submit]"));
    if (d) { sonBasilan = d; sonBasma = performance.now(); }
  }, true);
  if ("MutationObserver" in window) {
    new MutationObserver(function (kayitlar) {
      kayitlar.forEach(function (k) {
        const d = k.target;
        if (d.tagName !== "BUTTON") return;
        if (d.disabled && d === sonBasilan && performance.now() - sonBasma < 400) d.dataset.bekliyor = "";
        else if (!d.disabled && "bekliyor" in d.dataset) delete d.dataset.bekliyor;
      });
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["disabled"] });
  }

  /** Metni panoya kopyalar; düğmenin simgesi kısa süre onay işaretine döner. */
  async function kopyala(dugme, metin, mesaj) {
    try {
      await navigator.clipboard.writeText(metin);
    } catch (e) {
      bildir("Kopyalanamadı. Elle kopyala: " + metin, { tur: "uyari", sure: 12000, anahtar: "kopya" });
      return false;
    }
    if (dugme) {
      clearTimeout(dugme._bveKopya);
      dugme.dataset.kopyalandi = "";
      let onay = dugme.querySelector(".bve-onay");
      if (!onay) { onay = svg(IKON.basari, { "stroke-width": "2.4" }); onay.classList.add("bve-onay"); const s = dugme.querySelector("svg"); if (s) s.after(onay); else dugme.prepend(onay); }
      dugme._bveKopya = setTimeout(function () { delete dugme.dataset.kopyalandi; }, 1800);
    }
    bildir(mesaj || "Kopyalandı.", { tur: "basari", anahtar: "kopya" });
    return true;
  }

  /* ---------- 5. Favoriler ----------
     İstenen durum hemen gösterilir; sunucuya giden istekler ilan başına sıraya girer ve
     yalnız son istenen durum gönderilir. Hata olursa son bilinen duruma dönülür. */
  const favori = { kayit: new Map(), csrf: null };
  let kanal = null;
  function favoriDuyur(id, ekli, disari) {
    document.dispatchEvent(new CustomEvent("bendevar:favori", { detail: { id: id, ekli: ekli } }));
    if (disari && kanal) kanal.postMessage({ tur: "favori", id: id, ekli: ekli });
  }
  function kanalAc() {
    if (kanal || !("BroadcastChannel" in window)) return;
    kanal = new BroadcastChannel("bendevar");
    kanal.onmessage = function (o) {
      const v = o.data || {};
      if (v.tur !== "favori" || !Number.isInteger(v.id)) return;
      favori.kayit.delete(v.id);
      favoriDuyur(v.id, Boolean(v.ekli), false);
    };
  }
  kanalAc();
  // Sayfa bellekte beklerken kanal kapalı kalır (geri tuşu anında çalışsın)
  window.addEventListener("pagehide", function () { if (kanal) { kanal.close(); kanal = null; } });
  window.addEventListener("pageshow", kanalAc);
  async function favoriGonder(id, k, ad) {
    if (k.calisiyor) return;
    k.calisiyor = true;
    while (k.sunucu !== k.istenen) {
      const hedef = k.istenen;
      try {
        if (!favori.csrf) { const s = await api("/api/auth/session"); if (!s.authenticated) { const h = new Error(); h.durum = 401; throw h; } favori.csrf = s.csrfToken; }
        // PUT gövdesiz gitmez: vekil sunucular (paylaşım linki) boş gövdeyi türsüz iletir, sunucu 415 ile reddederdi
        await api("/api/me/favorites/" + id, hedef
          ? { method: "PUT", headers: { "content-type": "application/json", "x-csrf-token": favori.csrf }, body: "{}" }
          : { method: "DELETE", headers: { "x-csrf-token": favori.csrf } });
        k.sunucu = hedef; k.yenilendi = false;
        if (kanal) kanal.postMessage({ tur: "favori", id: id, ekli: hedef });
      } catch (h) {
        favori.csrf = null;
        if (h.durum === 403 && !k.yenilendi) { k.yenilendi = true; continue; } // belirteç eskidiyse bir kez yenisiyle denenir
        k.yenilendi = false;
        k.istenen = k.sunucu;
        favoriDuyur(id, k.sunucu, false);
        bildir(h.durum === 401 ? "Oturumun kapanmış. Favorilerini kaydetmek için yeniden giriş yap." : "Favori güncellenemedi: " + ad + ". Yeniden dene.",
          { tur: "hata", anahtar: "favori", eylem: h.durum === 401 ? { ad: "Giriş yap", fn: function () { girise(); } } : null });
        break;
      }
    }
    k.calisiyor = false;
  }
  /* Girişsiz basılan kalp unutulmaz: aynı sekmede girişten sonra eklenir. Pencere kapatılırsa ya da 10 dakika geçerse vazgeçilir. */
  const BEKLEYEN = "bendevar-bekleyen-favori";
  function bekleyenSil() { try { sessionStorage.removeItem(BEKLEYEN); } catch (e) { /* depolama kapalı */ } }
  function bekleyenFavori() {
    let v = null;
    try { v = JSON.parse(sessionStorage.getItem(BEKLEYEN) || "null"); } catch (e) { /* depolama kapalı ya da bozuk */ }
    bekleyenSil();
    return v && Number.isInteger(v.id) && v.id > 0 && Date.now() - v.an < 600000 ? v.id : null;
  }
  document.addEventListener("close", function (o) { if (o.target.matches && o.target.matches("[data-oturum-pencere]")) bekleyenSil(); }, true);
  function girise(favoriId) {
    bekleyenSil();
    if (Number.isInteger(favoriId)) { try { sessionStorage.setItem(BEKLEYEN, JSON.stringify({ id: favoriId, an: Date.now() })); } catch (e) { /* depolama kapalı */ } }
    const buSayfa = (location.pathname.split("/").pop() || "index.html") + location.search + location.hash;
    if (window.BVOturum) window.BVOturum.ac({ donus: buSayfa });
    else location.href = "giris.html?donus=" + encodeURIComponent(buSayfa);
  }
  /** Favoriyi istenen duruma getirir. ad: ilan başlığı (bildirimde yazar). */
  function favoriYap(id, ekle, ad, secenek) {
    const o = Object.assign({ bildirim: true }, secenek);
    let k = favori.kayit.get(id);
    if (!k || (!k.calisiyor && k.sunucu === ekle)) { k = { sunucu: !ekle, istenen: !ekle, calisiyor: false }; favori.kayit.set(id, k); }
    k.istenen = ekle;
    favoriDuyur(id, ekle, false);
    favoriGonder(id, k, ad);
    if (!o.bildirim) return;
    if (ekle) bildir("Favorilerine eklendi: " + ad, { tur: "basari", anahtar: "favori" });
    else bildir("Favorilerinden çıkarıldı: " + ad, { anahtar: "favori", eylem: { ad: "Geri al", fn: function () { favoriYap(id, true, ad, { bildirim: false }); } } });
  }
  /** Kalp düğmesinin kısa yaylanması yalnız kişinin basışında çalışır (sayfa çizilirken değil). */
  function kalpAt(dugme, ekle) {
    const s = dugme.querySelector("svg");
    if (!s || azalt() || !s.animate) return;
    s.getAnimations().forEach(function (a) { a.cancel(); });
    s.animate(ekle ? [{ transform: "scale(0.8)" }, { transform: "scale(1.18)", offset: 0.45 }, { transform: "scale(1)" }]
                   : [{ transform: "scale(1)" }, { transform: "scale(0.84)", offset: 0.4 }, { transform: "scale(1)" }],
      { duration: ekle ? 320 : 200, easing: "cubic-bezier(0.23,1,0.32,1)" });
  }

  /* ---------- 6. Son aramalar ve son bakılanlar ---------- */
  const ARAMA_ANAHTAR = "bendevar-son-aramalar";
  const BAKILAN_ANAHTAR = "bendevar-son-bakilan";
  const sonAramalar = {
    oku: function () { const v = depoOku(ARAMA_ANAHTAR); return Array.isArray(v) ? v.filter(function (x) { return typeof x === "string" && x; }).slice(0, 6) : []; },
    ekle: function (q) {
      const t = String(q || "").trim();
      if (t.length < 2) return;
      depoYaz(ARAMA_ANAHTAR, [t].concat(sonAramalar.oku().filter(function (x) { return sade(x) !== sade(t); })).slice(0, 6));
    },
    temizle: function () { depoYaz(ARAMA_ANAHTAR, null); },
  };
  const sonBakilan = {
    oku: function () { const v = depoOku(BAKILAN_ANAHTAR); return Array.isArray(v) ? v.filter(function (x) { return Number.isInteger(x) && x > 0; }).slice(0, 8) : []; },
    ekle: function (id) { depoYaz(BAKILAN_ANAHTAR, [id].concat(sonBakilan.oku().filter(function (x) { return x !== id; })).slice(0, 8)); },
    temizle: function () { depoYaz(BAKILAN_ANAHTAR, null); },
  };

  /* ---------- 7. İpucu balonu ----------
     [data-ipucu] taşıyan düğmelerde; fareyle kısa beklemeyle, klavyeyle hemen. */
  let ipucu = null, ipucuZaman = 0, ipucuHedef = null;
  function ipucuGoster(h) {
    const metin = h.dataset.ipucu;
    if (!metin || !h.isConnected) return;
    if (!ipucu) { ipucu = el("div", "bve-ipucu"); ipucu.setAttribute("aria-hidden", "true"); if ("popover" in ipucu) ipucu.popover = "manual"; }
    (h.closest("dialog[open]") || document.body).append(ipucu);
    ipucu.textContent = metin;
    ipucuHedef = h;
    if (ipucu.showPopover && !ipucu.matches(":popover-open")) ipucu.showPopover();
    const r = h.getBoundingClientRect(), w = ipucu.offsetWidth, y = ipucu.offsetHeight;
    const ustte = r.top - y - 8 > 4;
    ipucu.dataset.yon = ustte ? "ust" : "alt";
    ipucu.style.left = Math.round(Math.max(6, Math.min(kokOge.clientWidth - w - 6, r.left + r.width / 2 - w / 2))) + "px";
    ipucu.style.top = Math.round(ustte ? r.top - y - 8 : r.bottom + 8) + "px";
    ipucu.classList.add("bve-ipucu--acik");
  }
  function ipucuKapat() {
    clearTimeout(ipucuZaman);
    ipucuHedef = null;
    if (!ipucu) return;
    ipucu.classList.remove("bve-ipucu--acik");
    if (ipucu.hidePopover) { try { ipucu.hidePopover(); } catch (e) { /* zaten kapalı */ } }
  }
  const ipucuOge = function (o) { return o.target.closest ? o.target.closest("[data-ipucu]") : null; };
  document.addEventListener("pointerover", function (o) {
    if (o.pointerType !== "mouse") return;
    const h = ipucuOge(o);
    if (h === ipucuHedef) return;
    ipucuKapat();
    if (h) ipucuZaman = setTimeout(ipucuGoster, 380, h);
  });
  document.addEventListener("focusin", function (o) { const h = ipucuOge(o); if (h && h.matches(":focus-visible")) ipucuGoster(h); });
  document.addEventListener("focusout", ipucuKapat);
  document.addEventListener("pointerdown", ipucuKapat, true);
  window.addEventListener("scroll", ipucuKapat, { passive: true, capture: true });

  /* ---------- 8. Kaydırma ----------
     Yalnız sayfa açıldığında ekranın ALTINDA kalan öğeler belirir; ilk ekran beklemez. */
  const BELIREN = [
    ".v2-kat__liste > li", ".v2-ilanlar__liste > li", ".v2-sss__liste > *", ".v2-akis__adimlar > li",
    ".v2-iki-taraf__metin", ".v2-misyon__ifade", ".v2-neden__liste > li", ".v2-degerler dl > div",
    ".v2-konular__liste > li", ".v2-sahne__metin", ".v2-sahne__foto figcaption",
    "main .v2-bolum > .v2-izgara > .v2-h2", ".v2-rehber__bolum",
  ].join(",");
  function belirmeKur() {
    if (azalt() || !("IntersectionObserver" in window)) return;
    const sinir = window.innerHeight * 0.96;
    const hedefler = Array.from(document.querySelectorAll(BELIREN)).filter(function (n) {
      return !n.closest("[data-plan], dialog, [popover]") && n.getBoundingClientRect().top > sinir;
    });
    if (!hedefler.length) return;
    const gozcu = new IntersectionObserver(function (girdiler) {
      let sira = 0;
      girdiler.filter(function (g) { return g.isIntersecting; })
        .sort(function (a, b) { return a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left; })
        .forEach(function (g) { ac(g.target, Math.min(sira++, 6)); });
    }, { rootMargin: "0px 0px -6% 0px", threshold: 0.05 });
    function ac(n, sira) {
      if (!n.classList.contains("bve-bekler")) return;
      gozcu.unobserve(n);
      n.style.transitionDelay = sira * 50 + "ms";
      n.classList.add("bve-belirdi");
      n.classList.remove("bve-bekler");
      setTimeout(function () { n.classList.remove("bve-belirdi"); n.style.transitionDelay = ""; }, 700 + sira * 50);
    }
    hedefler.forEach(function (n) { n.classList.add("bve-bekler"); gozcu.observe(n); });
    // Klavye ya da sayfa içi arama öğeye gelirse beklemeden açılır; yazdırırken hepsi görünür
    document.addEventListener("focusin", function (o) { const n = o.target.closest && o.target.closest(".bve-bekler"); if (n) ac(n, 0); });
    window.addEventListener("beforeprint", function () { hedefler.forEach(function (n) { ac(n, 0); }); });
  }

  // Sayfa içi bağlantılar: başlık payı bırakarak akıcı kayar, odak hedefe gider
  document.addEventListener("click", function (o) {
    if (o.defaultPrevented || o.button || o.ctrlKey || o.metaKey || o.shiftKey || o.altKey) return;
    const a = o.target.closest && o.target.closest("a[href^='#']");
    if (!a || a.matches(".skip-link, [data-bolum-bag]") || a.hash.length < 2 || document.querySelector("[data-bolum]")) return;
    const hedef = document.getElementById(decodeURIComponent(a.hash.slice(1)));
    if (!hedef || !hedef.getClientRects().length) return;
    o.preventDefault();
    if (location.hash !== a.hash) history.pushState(null, "", a.hash);
    const baslik = document.querySelector("[data-v2-baslik]");
    const pay = (baslik ? baslik.offsetHeight : 0) + 16;
    const ek = parseFloat(getComputedStyle(hedef).scrollMarginTop) || 0;
    window.scrollTo({ top: hedef.getBoundingClientRect().top + window.scrollY - Math.max(pay, ek), behavior: azalt() ? "auto" : "smooth" });
    if (!hedef.matches("a,button,input,select,textarea,[tabindex]")) hedef.tabIndex = -1;
    hedef.focus({ preventScroll: true });
  });

  /** Galeri: ekranın ortasındaki sahnenin dizin bağlantısı işaretlenir (dizin görünürken). */
  function dizinKur() {
    const baglar = Array.from(document.querySelectorAll(".v2-sahne-dizin a[href^='#']"));
    if (!baglar.length || !("IntersectionObserver" in window)) return;
    const g = new IntersectionObserver(function (x) {
      x.forEach(function (y) {
        if (!y.isIntersecting) return;
        baglar.forEach(function (a) { if (a.hash === "#" + y.target.id) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); });
      });
    }, { rootMargin: "-45% 0px -45% 0px" });
    baglar.forEach(function (a) { const h = document.getElementById(a.hash.slice(1)); if (h) g.observe(h); });
  }

  /** Uzun sayfalarda iki ekran kaydıktan sonra beliren "yukarı çık" düğmesi. */
  function yukariKur() {
    if (document.querySelector("[data-mesajlar], [data-yonetim]")) return;
    let d = null, bekliyor = false;
    function bak() {
      bekliyor = false;
      const goster = window.scrollY > window.innerHeight * 2;
      if (goster && !d) {
        d = el("button", "bve-yukari");
        d.type = "button";
        d.setAttribute("aria-label", "Sayfanın başına dön");
        d.dataset.ipucu = "Başa dön";
        d.append(svg(IKON.yukari, { "stroke-width": "2" }));
        d.addEventListener("click", function () {
          window.scrollTo({ top: 0, behavior: azalt() ? "auto" : "smooth" });
          const ilk = document.querySelector(".v2-marka");
          if (ilk) ilk.focus({ preventScroll: true });
        });
        document.body.append(d);
        void d.offsetWidth;
      }
      if (d) { d.classList.toggle("bve-yukari--acik", goster); d.tabIndex = goster ? 0 : -1; d.inert = !goster; }
    }
    window.addEventListener("scroll", function () { if (!bekliyor) { bekliyor = true; requestAnimationFrame(bak); } }, { passive: true });
  }

  /* ---------- 9. Arama önerileri ve hızlı arama ---------- */
  /** Sunucudan ürün ve kategori önerisi; yeni yazım eski isteği iptal eder. */
  function oneriKaynagi() {
    let denet = null;
    const bellek = new Map();
    return async function (q) {
      if (denet) denet.abort();
      const k = sade(q);
      if (k.length < 2) return null;
      if (bellek.has(k)) return bellek.get(k);
      denet = new AbortController();
      const r = await api("/api/search/suggest?q=" + encodeURIComponent(q), { signal: denet.signal });
      bellek.set(k, r);
      if (bellek.size > 40) bellek.delete(bellek.keys().next().value);
      return r;
    };
  }
  /** Eşleşen harfleri kalın gösterir; metin yine textContent ile yazılır. */
  function vurgula(oge, metin, q) {
    const kelime = sade(q).split(" ").filter(Boolean)[0] || "";
    const bas = kelime ? metin.split("").findIndex(function (h, i) { return (i === 0 || metin[i - 1] === " ") && sade(metin.slice(i)).startsWith(kelime); }) : -1;
    if (bas < 0) { oge.textContent = metin; return; }
    oge.append(metin.slice(0, bas), el("mark", "bve-isaret", metin.slice(bas, bas + kelime.length)), metin.slice(bas + kelime.length));
  }

  /** Bir arama kutusunu öneri listesine bağlar (ARIA combobox).
      o: { girdi, liste, bos() → satırlar, sec(satır), sonuc(q, yanıt) → satırlar } */
  function aramaKutusu(o) {
    const getir = oneriKaynagi();
    const g = o.girdi, l = o.liste;
    let satirlar = [], secili = -1, zaman = 0, no = 0;
    g.setAttribute("role", "combobox");
    g.setAttribute("aria-autocomplete", "list");
    g.setAttribute("aria-expanded", "false");
    g.setAttribute("aria-controls", l.id);
    l.setAttribute("role", "listbox");

    function kapat() {
      no++;
      clearTimeout(zaman);
      l.hidden = true;
      g.setAttribute("aria-expanded", "false");
      g.removeAttribute("aria-activedescendant");
      secili = -1;
    }
    function isaretle(i) {
      secili = i;
      l.querySelectorAll("[role=option]").forEach(function (n, j) { n.setAttribute("aria-selected", String(j === i)); });
      const n = i >= 0 ? document.getElementById(l.id + "-" + i) : null;
      if (n) { g.setAttribute("aria-activedescendant", n.id); n.scrollIntoView({ block: "nearest" }); }
      else g.removeAttribute("aria-activedescendant");
    }
    /** satır: { tur: "baslik", ad, eylem } ya da { ad, alt, sag, gorsel, ikon, q, git, calis } */
    function ciz(yeni) {
      satirlar = yeni.filter(function (s) { return s.tur !== "baslik" && s.tur !== "not"; });
      l.replaceChildren();
      let i = 0;
      yeni.forEach(function (s) {
        if (s.tur === "baslik") {
          const b = el("li", "bve-oneri__baslik");
          b.setAttribute("role", "presentation");
          b.append(el("span", "", s.ad));
          if (s.eylem) { const d = el("button", "bve-oneri__temizle", s.eylem.ad); d.type = "button"; d.tabIndex = -1; d.addEventListener("click", function () { s.eylem.fn(); ac(); g.focus(); }); b.append(d); }
          l.append(b);
          return;
        }
        if (s.tur === "not") { const n = el("li", "bve-oneri__not", s.ad); n.setAttribute("role", "presentation"); l.append(n); return; }
        const n = el("li", "bve-oneri__satir");
        n.id = l.id + "-" + i;
        n.dataset.i = String(i++);
        n.setAttribute("role", "option");
        n.setAttribute("aria-selected", "false");
        if (s.gorsel) { const r = el("img", "bve-oneri__gorsel"); r.src = s.gorsel; r.alt = ""; r.width = 48; r.height = 36; r.decoding = "async"; n.append(r); }
        else { const k = el("span", "bve-oneri__ikon"); k.append(svg(IKON[s.ikon] || IKON.ara)); n.append(k); }
        const m = el("span", "bve-oneri__metin"), ad = el("span", "bve-oneri__ad");
        vurgula(ad, s.ad, g.value);
        m.append(ad);
        if (s.alt) m.append(el("span", "bve-oneri__alt", s.alt));
        n.append(m);
        if (s.sag) n.append(el("span", "bve-oneri__sag", s.sag));
        l.append(n);
      });
      const dolu = l.children.length > 0;
      l.hidden = !dolu;
      g.setAttribute("aria-expanded", String(dolu));
      isaretle(-1);
      if (dolu && !o.sabit) yerlestir(l, g);
    }
    function ac() {
      const q = g.value.trim();
      const buNo = ++no;
      clearTimeout(zaman);
      if (sade(q).length < 2) { ciz(o.bos()); return; }
      zaman = setTimeout(async function () {
        try {
          const r = await getir(q);
          if (buNo !== no) return;   // daha yeni bir yazım var
          ciz(o.sonuc(q, r));
        } catch (h) {
          if (h.name === "AbortError" || buNo !== no) return;
          ciz([{ tur: "not", ad: "Öneriler yüklenemedi. Enter'a basarak arayabilirsin." }]);
        }
      }, 140);
    }
    g.addEventListener("input", ac);
    g.addEventListener("focus", function () { if (!o.sabit) ac(); });
    g.addEventListener("click", function () { if (l.hidden) ac(); });
    g.addEventListener("keydown", function (e) {
      const acik = !l.hidden;
      if (e.key === "ArrowDown") { e.preventDefault(); if (!acik) ac(); else if (satirlar.length) isaretle((secili + 1) % satirlar.length); }
      else if (e.key === "ArrowUp" && acik && satirlar.length) { e.preventDefault(); isaretle(secili <= 0 ? satirlar.length - 1 : secili - 1); }
      else if (e.key === "Enter" && acik && secili >= 0) { e.preventDefault(); const s = satirlar[secili]; if (!o.sabit) kapat(); o.sec(s); }
      else if (e.key === "Escape" && acik && !o.sabit) { e.preventDefault(); e.stopPropagation(); kapat(); }
    });
    if (!o.sabit) g.addEventListener("blur", function () { setTimeout(function () { if (document.activeElement !== g) kapat(); }, 0); });
    l.addEventListener("pointerdown", function (e) { e.preventDefault(); });
    l.addEventListener("click", function (e) {
      const n = e.target.closest("[data-i]");
      if (!n) return;
      const s = satirlar[Number(n.dataset.i)];
      if (!o.sabit) kapat();
      o.sec(s);
    });
    return { kapat: kapat, ac: ac };
  }
  /** Açılır liste ekranın altına sığmıyorsa yukarı açılır. */
  function yerlestir(liste, girdi) {
    delete liste.dataset.yukari;
    const r = girdi.getBoundingClientRect(), b = liste.offsetHeight + 12;
    if (window.innerHeight - r.bottom < b && r.top > b) liste.dataset.yukari = "";
  }

  function oneriSatirlari(q, r) {
    const s = [];
    if (r && r.correction) s.push({ ad: r.correction, alt: "Bunu mu demek istedin?", ikon: "ara", q: r.correction });
    if (r && r.categories.length) r.categories.forEach(function (k) { s.push({ ad: k.name, alt: "Kategori · " + k.count + " ilan", ikon: "izgara", kategori: k.slug }); });
    if (r && r.items.length) {
      s.push({ tur: "baslik", ad: "İlanlar" });
      r.items.forEach(function (x) { s.push({ ad: x.title, alt: x.areaLabel, sag: tl(x.dailyPriceKurus) + " / gün", gorsel: x.image, ilan: x.id }); });
    }
    if (!s.length) s.push({ tur: "not", ad: "“" + q + "” için öneri yok. Daha genel bir kelime dene." });
    return s;
  }
  function sonAramaSatirlari() {
    const son = sonAramalar.oku();
    if (!son.length) return [];
    return [{ tur: "baslik", ad: "Son aramaların", eylem: { ad: "Temizle", fn: sonAramalar.temizle } }]
      .concat(son.map(function (q) { return { ad: q, ikon: "saat", q: q }; }));
  }
  function kesfeteGit(s) {
    if (s.git) { location.href = s.git; return; }
    if (s.ilan) { location.href = "ilan.html?id=" + s.ilan; return; }
    if (s.kategori) { location.href = "urunler.html?kategori=" + encodeURIComponent(s.kategori); return; }
    if (s.q) { sonAramalar.ekle(s.q); location.href = "urunler.html?q=" + encodeURIComponent(s.q); }
  }

  const SAYFALAR = [
    ["Keşfet", "urunler.html"], ["Nasıl çalışır", "nasil-calisir.html"], ["Galeri", "galeri.html"], ["Mevsim seçkileri", "kampanyalar.html"], ["Hakkımızda", "hakkimizda.html"],
    ["İletişim", "iletisim.html"], ["Eşyanı kirala", "kirala.html"], ["Favorilerim", "hesap.html#favoriler"], ["Taleplerim", "hesap.html#kiralamalar"], ["Mesajlar", "mesajlar.html"],
  ];
  let hizli = null;
  function hizliAra() {
    if (hizli && hizli.open) { hizli.close(); return; }
    if (document.querySelector("dialog[open]")) return;
    if (!hizli) {
      hizli = el("dialog", "bve-hizli");
      hizli.setAttribute("aria-label", "Hızlı arama");
      const ust = el("div", "bve-hizli__ust");
      ust.append(svg(IKON.ara, { "stroke-width": "2" }));
      const g = el("input", "bve-hizli__girdi");
      g.type = "search"; g.id = "bve-hizli-q"; g.maxLength = 60; g.autocomplete = "off"; g.placeholder = "Eşya, kategori ya da sayfa ara";
      g.setAttribute("aria-label", "Eşya, kategori ya da sayfa ara");
      const esc = el("button", "bve-hizli__esc", "Esc");
      esc.type = "button";
      esc.setAttribute("aria-label", "Kapat");
      esc.addEventListener("click", function () { hizli.close(); });
      ust.append(g, esc);
      const l = el("ul", "bve-oneri bve-oneri--sabit");
      l.id = "bve-hizli-liste";
      l.setAttribute("aria-label", "Sonuçlar");
      hizli.append(ust, l);
      document.body.append(hizli);
      const sayfaSatir = function (q) {
        const k = sade(q);
        return SAYFALAR.filter(function (x) { return !k || sade(x[0]).split(" ").some(function (y) { return y.startsWith(k); }); })
          .slice(0, k ? 3 : 5).map(function (x) { return { ad: x[0], ikon: "sayfa", git: x[1] }; });
      };
      const kutu = aramaKutusu({
        girdi: g, liste: l, sabit: true,
        bos: function () { return sonAramaSatirlari().concat([{ tur: "baslik", ad: "Sayfalar" }], sayfaSatir("")); },
        sonuc: function (q, r) {
          const s = sayfaSatir(q), o = oneriSatirlari(q, r);
          return [{ ad: q, alt: "Keşfet'te ara", ikon: "ara", q: q }].concat(o.filter(function (x) { return !(s.length && x.tur === "not"); }), s.length ? [{ tur: "baslik", ad: "Sayfalar" }] : [], s);
        },
        sec: function (s) { hizli.close(); kesfeteGit(s); },
      });
      g.addEventListener("keydown", function (e) {
        // Arama alanı ilk Esc'i metni silmek için kullanır; burada tek basış pencereyi kapatır
        if (e.key === "Escape") { e.preventDefault(); hizli.close(); return; }
        if (e.key === "Enter" && !e.defaultPrevented && g.value.trim()) { e.preventDefault(); hizli.close(); kesfeteGit({ q: g.value.trim() }); }
      });
      hizli.addEventListener("click", function (e) { if (e.target === hizli) hizli.close(); });
      hizli._ac = function () { g.value = ""; kutu.ac(); };
    }
    hizli.showModal();
    hizli._ac();
  }
  document.addEventListener("keydown", function (o) {
    if ((o.ctrlKey || o.metaKey) && !o.altKey && !o.shiftKey && o.key.toLowerCase() === "k") { o.preventDefault(); hizliAra(); }
  });

  // Ana sayfa araması: aynı öneriler
  function anaAramaKur() {
    const g = document.querySelector("[data-arama] [name=q]");
    if (!g) return;
    const l = el("ul", "bve-oneri");
    l.id = "ana-oneri";
    l.hidden = true;
    l.setAttribute("aria-label", "Arama önerileri");
    g.parentElement.classList.add("bve-oneri-kap");
    g.after(l);
    g.autocomplete = "off";
    aramaKutusu({ girdi: g, liste: l, bos: sonAramaSatirlari, sonuc: oneriSatirlari,
      sec: function (s) { if (s.q) { g.value = s.q; g.focus(); } else kesfeteGit(s); } });
    g.form.addEventListener("submit", function () { sonAramalar.ekle(g.value); });
  }

  /* ---------- 10. Bağlantı ve arka plan ---------- */
  let kopuk = null;
  window.addEventListener("offline", function () {
    kopuk = bildir("İnternet bağlantın kesildi. Bağlanınca kaldığın yerden devam edersin.", { tur: "uyari", anahtar: "baglanti", kalici: true });
  });
  window.addEventListener("online", function () {
    if (!kopuk) return;
    kopuk = null;
    bildir("Yeniden bağlandın.", { tur: "basari", anahtar: "baglanti" });
    document.dispatchEvent(new CustomEvent("bendevar:cevrimici"));
  });
  document.addEventListener("visibilitychange", function () { kokOge.toggleAttribute("data-arka-plan", document.hidden); });

  // Modal pencere açılırken sayfanın görünür kaydırma çubuğu varsa yeri korunur (css › 2)
  if (window.HTMLDialogElement) {
    const asil = HTMLDialogElement.prototype.showModal;
    HTMLDialogElement.prototype.showModal = function () {
      if (!document.querySelector("dialog:modal")) kokOge.toggleAttribute("data-cubuklu", window.innerWidth > kokOge.clientWidth);
      return asil.call(this);
    };
  }

  /* ---------- Bulanıktan nete görsel ----------
     Asıl dosya inerken 20 piksellik önizleme (js/gorsel-onizleme.js) ya da yüklenmiş ilanların küçük sürümü
     görselin kendi zemininde durur; inince kısa bir netleşmeyle yerini bırakır. Bellekten gelen görselde
     ve hareket azaltılmışken netleşme yok. Alan, oran ve kırpma değişmez. */
  const ONIZLEME = window.BVOnizleme || {};
  function onizlemeKur(img) {
    if (img.dataset.bveOn !== undefined || (img.complete && img.naturalWidth)) return;
    const yol = (img.getAttribute("src") || "").split("assets/images/")[1];
    const buyuk = /^\/api\/images\/[\w-]+$/.exec(img.getAttribute("src") || "");
    const zemin = yol && ONIZLEME[yol] ? "data:image/webp;base64," + ONIZLEME[yol] : buyuk ? buyuk[0] + "?boyut=kucuk" : "";
    if (!zemin) return;
    img.dataset.bveOn = "";
    const bas = performance.now(), kaynak = img.getAttribute("src");
    img.style.background = 'url("' + zemin + '") ' + (getComputedStyle(img).objectPosition || "center") + " / cover no-repeat";
    function bitti() {
      img.removeEventListener("load", bitti);
      img.removeEventListener("error", bitti);
      img.style.background = "";
      delete img.dataset.bveOn;
      if (!img.naturalWidth || img.getAttribute("src") !== kaynak || performance.now() - bas < 60 || azalt() || !img.animate) return;
      const r = img.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) return; // ekranda değilken hareket boşa çizilmez
      img.animate([{ filter: "blur(10px)" }, { filter: "blur(0)" }], { duration: 320, easing: "cubic-bezier(0.23,1,0.32,1)" });
    }
    img.addEventListener("load", bitti);
    img.addEventListener("error", bitti);
  }
  const anaBolum = document.querySelector("main");
  if (anaBolum) {
    anaBolum.querySelectorAll("img").forEach(onizlemeKur);
    new MutationObserver(function (k) {
      k.forEach(function (x) {
        x.addedNodes.forEach(function (n) {
          if (n.nodeType !== 1) return;
          if (n.tagName === "IMG") onizlemeKur(n); else n.querySelectorAll("img").forEach(onizlemeKur);
        });
      });
    }).observe(anaBolum, { childList: true, subtree: true });
  }

  /* ---------- 11. Formlar ---------- */
  /** Harf sayacı: alan odaktayken görünür, sınıra yaklaşınca belirginleşir; düzeni kaydırmaz. */
  function sayacKur() {
    document.addEventListener("focusin", function (o) {
      const t = o.target;
      if (!t.matches || !t.matches("textarea[maxlength]") || t._bveSayac || t.closest("[data-yaz-form]") || t.dataset.sayacYok !== undefined) return;
      const s = el("span", "bve-sayac");
      s.setAttribute("aria-hidden", "true");
      t._bveSayac = s;
      t.after(s);
      if (getComputedStyle(t.parentElement).position === "static") t.parentElement.style.position = "relative";
      const yaz = function () {
        const n = t.value.length, m = t.maxLength;
        s.textContent = n + " / " + m;
        s.toggleAttribute("data-az", n > m * 0.9);
        s.style.top = t.offsetTop + t.offsetHeight - s.offsetHeight - 6 + "px";
        s.style.left = t.offsetLeft + t.offsetWidth - s.offsetWidth - 14 + "px";
      };
      t.addEventListener("input", yaz);
      t.addEventListener("focus", yaz);
      yaz();
    });
  }
  /** Kaydedilmemiş değişiklik varken sayfadan çıkış tarayıcı uyarısıyla sorulur. */
  // Nasıl çalışır: iki akışın aynı sıradaki adımları birbirine karşılık gelir (İste ↔ İsteği değerlendir)
  const akislar = Array.from(document.querySelectorAll(".v2-akis__adimlar"));
  if (akislar.length === 2 && akislar[0].children.length === akislar[1].children.length) {
    akislar.forEach(function (ol) {
      ol.addEventListener("pointerover", function (o) {
        const li = o.pointerType === "mouse" && o.target.closest("li");
        if (!li) return;
        const n = Array.prototype.indexOf.call(ol.children, li);
        akislar.forEach(function (x) { Array.from(x.children).forEach(function (y, i) { y.toggleAttribute("data-es", i === n); }); });
      });
      ol.addEventListener("pointerleave", function () { document.querySelectorAll(".v2-akis__adimlar [data-es]").forEach(function (y) { y.removeAttribute("data-es"); }); });
    });
  }

  /* Satır içi denetim: dolu alan çıkışta denetlenir, hatalıysa her tuşta düzelir. Boş alana dokunup geçmek hata göstermez.
     kurallar: { alanAdi: fn(değer) → hata metni | "" }. Hata yeri [data-hata-icin], doğruysa etikette küçük onay işareti. */
  function alanDenetimi(form, kurallar) {
    function bak(g, yalnizDuzelt) {
      const kural = g && kurallar[g.name];
      if (!kural) return;
      const v = g.type === "password" ? g.value : g.value.trim();
      const hataliydi = g.getAttribute("aria-invalid") === "true";
      const kap = g.closest(".v2-alan"), yer = form.querySelector('[data-hata-icin="' + g.name + '"]');
      const metin = v ? kural(v) : "";
      if (kap) kap.toggleAttribute("data-gecerli", Boolean(v) && !metin);
      if (!v || (yalnizDuzelt && !hataliydi)) return;
      if (yer) { yer.textContent = metin; yer.hidden = !metin; }
      if (metin) g.setAttribute("aria-invalid", "true"); else g.removeAttribute("aria-invalid");
    }
    form.addEventListener("focusout", function (o) {
      // Düğmeye basarken denetim araya girip düğmeyi yerinden oynatmasın
      if (o.relatedTarget && o.relatedTarget.closest && o.relatedTarget.closest("button, a")) return;
      bak(o.target, false);
    });
    form.addEventListener("input", function (o) { bak(o.target, true); });
    form.addEventListener("reset", function () { form.querySelectorAll("[data-gecerli]").forEach(function (k) { k.removeAttribute("data-gecerli"); }); });
  }

  function degisiklikIzle(form) {
    let kirli = false;
    form.addEventListener("input", function () { kirli = true; });
    form.addEventListener("reset", function () { kirli = false; });
    window.addEventListener("beforeunload", function (o) { if (kirli) { o.preventDefault(); o.returnValue = ""; } });
    return { temiz: function () { kirli = false; }, kirli: function () { return kirli; } };
  }
  // Hata yazılan alana kısa, küçük bir uyarı hareketi (yalnız yeni hata oluşunca)
  if ("MutationObserver" in window) {
    new MutationObserver(function (k) {
      k.forEach(function (x) {
        const t = x.target;
        if (x.oldValue === "true" || t.getAttribute("aria-invalid") !== "true" || azalt() || !t.animate) return;
        t.animate([{ transform: "translateX(0)" }, { transform: "translateX(-3px)" }, { transform: "translateX(3px)" }, { transform: "translateX(0)" }], { duration: 180, easing: "ease-in-out" });
      });
    }).observe(document.body, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ["aria-invalid"] });
  }

  belirmeKur();
  dizinKur();
  yukariKur();
  anaAramaKur();
  sayacKur();

  window.BVE = {
    azalt: azalt, sade: sade, svg: svg, IKON: IKON,
    bildir: bildir, say: say, yildiz: yildiz, dagilim: dagilim, yorumPaneli: yorumPaneli, dogrulanmis: dogrulanmis, gorununce: gorununce, uzunMetin: uzunMetin,
    bekle: bekle, birak: birak, tamam: tamam, kopyala: kopyala,
    favoriYap: favoriYap, kalpAt: kalpAt, favori: favori, girise: girise, bekleyenFavori: bekleyenFavori,
    sonAramalar: sonAramalar, sonBakilan: sonBakilan,
    aramaKutusu: aramaKutusu, oneriSatirlari: oneriSatirlari, sonAramaSatirlari: sonAramaSatirlari, yerlestir: yerlestir,
    hizliAra: hizliAra, degisiklikIzle: degisiklikIzle, alanDenetimi: alanDenetimi, virgul: virgul,
  };
})();
