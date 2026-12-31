/* =====================================================================
   BendeVar 2.0 — Ortak davranışlar (v2.js) · P02, P05
   ---------------------------------------------------------------------
   Kütüphane yok. Altı sayfada script.js'ten sonra (defer) yüklenir.
   Bu dosya çalışmazsa site yine okunur ve gezilir:
     • Header bağlantıları mobilde yatay şerit olarak görünür.
     • Arama formu gerçek bir GET formudur; Keşfet sayfasına gider.
     • Hesap panelindeki bağlantılar (giriş, favoriler) yine çalışır.

   İÇİNDEKİLER
     1. Yardımcılar (tarih, kayıtlı semt)
     2. Header: hero üstündeyken saydam, sonra dolu
     3. Mobil çekmece (<dialog>)
     4. Konum paneli (bu tarayıcıda saklanır)
     4b. Hesap paneli: oturum, giriş, çıkış (P05)
     5. Ana sayfa araması → Keşfet sayfası (P05)
     6. Eşya şeridi okları
     7. Dizin önizlemesi
     7b. Hero videosu (yalnız ana sayfa, ≥ 48em)
     8. (js/plan.js: ana sayfadaki plan sahnesi)
   ===================================================================== */
(function () {
  "use strict";

  /* ---------- 1. Yardımcılar ---------- */
  const azHareket = window.matchMedia("(prefers-reduced-motion: reduce)");
  const kaydir = () => (azHareket.matches ? "auto" : "smooth");

  // Bugün, Türkiye saatine göre (YYYY-MM-DD)
  function bugunTR() {
    const p = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit"
    }).formatToParts(new Date());
    const al = (t) => p.find((x) => x.type === t).value;
    return al("year") + "-" + al("month") + "-" + al("day");
  }
  const gecerliTarih = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v + "T00:00:00Z"));

  const KONUM_ANAHTAR = "bendevar-konum";
  function konumOku() {
    return (BVCerez.oku(KONUM_ANAHTAR) || "").trim();
  }
  function konumYaz(deger) { BVCerez.sakla(KONUM_ANAHTAR, deger); } // kalıcılık çerez tercihine bağlı (js/cerez.js)

  const gozlemVar = typeof window.IntersectionObserver === "function";

  // Bölümler arası bağlantılar (sonradan atanır; erken çağrılırsa boş çalışır)
  let seritGuncelle = function () {};
  let aramaKonumAyarla = function () {};

  /* ---------- 2. Header ---------- */
  const baslik = document.querySelector("[data-v2-baslik]");
  const isaret = document.querySelector("[data-baslik-isaret]");
  if (baslik && baslik.hasAttribute("data-uzerinde") && isaret && gozlemVar) {
    baslik.setAttribute("data-izleniyor", "");
    // Gözcü arama panelinin üst kenarında: header'ın altına girince dolu zemin
    const kenar = Math.round(baslik.getBoundingClientRect().height);
    new IntersectionObserver(function (g) {
      const e = g[0];
      baslik.toggleAttribute("data-dolu", !e.isIntersecting && e.boundingClientRect.top < kenar);
    }, { rootMargin: "-" + kenar + "px 0px 0px 0px" }).observe(isaret);
  }

  /* ---------- 3. Mobil çekmece ---------- */
  const cekmece = document.querySelector("[data-cekmece]");
  const cekmeceAc = document.querySelector("[data-cekmece-ac]");
  if (cekmece && cekmeceAc && typeof cekmece.showModal === "function") {
    const masaustu = window.matchMedia("(min-width: 64em)");
    let gecmisteVar = false;
    let odakGeriVer = true;   // bağlantıyla kapanınca odak yeni hedefte kalsın

    function ac() {
      if (cekmece.open) return;
      cekmece.showModal();
      cekmeceAc.setAttribute("aria-expanded", "true");
      // Geri tuşu çekmeceyi kapatsın, sayfadan çıkmasın
      history.pushState({ v2Cekmece: true }, "");
      gecmisteVar = true;
    }
    function kapat() {
      if (cekmece.open) cekmece.close();
    }
    cekmece.addEventListener("close", function () {
      cekmeceAc.setAttribute("aria-expanded", "false");
      if (odakGeriVer) cekmeceAc.focus({ preventScroll: true });
      odakGeriVer = true;
      if (gecmisteVar) {
        gecmisteVar = false;
        if (history.state && history.state.v2Cekmece) history.back();
      }
    });
    window.addEventListener("popstate", function () {
      if (cekmece.open) { gecmisteVar = false; cekmece.close(); }
    });

    cekmeceAc.setAttribute("aria-expanded", "false");
    cekmeceAc.addEventListener("click", ac);
    cekmece.querySelector("[data-cekmece-kapat]").addEventListener("click", function () { kapat(); });
    // Dış tıklama: ::backdrop'a tıklamak olayı <dialog>'un kendisine düşürür
    cekmece.addEventListener("click", function (olay) {
      if (olay.target === cekmece) kapat();
    });
    // Bağlantıya basınca: gezinme yeni bir geçmiş kaydı açar; geri alma yapılmaz
    cekmece.querySelectorAll("a[href]").forEach(function (a) {
      a.addEventListener("click", function () {
        gecmisteVar = false;
        odakGeriVer = false;
        kapat();
      });
    });
    // Paneller (konum, hesap): önce çekmeceyi kapat, sonra paneli aç
    cekmece.querySelectorAll("[data-cekmece-panel]").forEach(function (d) {
      d.addEventListener("click", function () {
        const panel = document.getElementById(d.dataset.cekmecePanel);
        odakGeriVer = false;
        kapat();
        if (panel && typeof panel.showPopover === "function") {
          setTimeout(function () {
            panel.showPopover();
            // Odak panelin içine; panel kapanınca menü düğmesine döner
            const ilk = panel.querySelector("input, button");
            if (ilk) ilk.focus();
            panel.addEventListener("toggle", function geri(o) {
              if (o.newState !== "closed") return;
              panel.removeEventListener("toggle", geri);
              cekmeceAc.focus({ preventScroll: true });
            });
          }, 0);
        }
      });
    });
    masaustu.addEventListener("change", function () { if (masaustu.matches) kapat(); });
  }

  /* ---------- 4. Konum paneli ---------- */
  const konumDegerleri = document.querySelectorAll("[data-konum-deger]");
  const konumPanel = document.getElementById("v2-konum-panel");
  const konumForm = document.querySelector("[data-konum-form]");
  const anaArama = document.querySelector("[data-arama]");

  // Ana sayfa formu ve Keşfet sayfası (js/arama.js) yeni semti duysun
  let konumSon = konumOku();
  function konumDuyur(deger) {
    konumSon = deger;
    aramaKonumAyarla(deger);
    document.dispatchEvent(new CustomEvent("bendevar:konum", { detail: deger }));
  }

  function konumGoster(deger) {
    konumDegerleri.forEach(function (el) { el.textContent = deger && deger.length > 40 ? deger.slice(0, 38).trim() + "…" : deger || "Konum seç"; });
  }
  konumGoster(konumOku());

  /* Tek konum kaynağı: üst çubuk, Keşfet, ana sayfa araması ve asistan aynı kaydı buradan okur, buradan değiştirir. */
  window.BVKonum = {
    oku: konumOku,
    yaz: function (deger) {
      const d = String(deger || "").trim().slice(0, 120);
      if (d === konumOku() && d === konumSon) return;
      konumYaz(d);
      konumGoster(d);
      konumDuyur(d);
    }
  };
  // Başka sekmede ya da geri tuşuyla dönülen sayfada değişmiş olabilir
  function konumTazele() {
    const d = konumOku();
    if (d === konumSon) return;
    konumGoster(d);
    konumDuyur(d);
  }
  window.addEventListener("storage", function (o) { if (o.key === KONUM_ANAHTAR) konumTazele(); });
  window.addEventListener("pageshow", function (o) { if (o.persisted) konumTazele(); });

  if (konumPanel && konumForm) {
    const girdi = konumForm.elements.konum;
    konumPanel.addEventListener("toggle", function (olay) {
      if (olay.newState === "open") { girdi.value = konumOku(); }
    });
    konumForm.addEventListener("submit", function (olay) {
      olay.preventDefault();
      if (konumPanel.hidePopover) konumPanel.hidePopover();
      window.BVKonum.yaz(girdi.value);
    });
    konumForm.querySelector("[data-konum-temizle]").addEventListener("click", function () {
      girdi.value = "";
      window.BVKonum.yaz("");
      girdi.focus();
    });
  }

  /* ---------- 4b. Hesap paneli (P05) ---------- */
  // Oturum, panel ilk açıldığında sorulur (her sayfa yüklemesinde değil).
  // API'ye ulaşılamazsa (ör. statik sunucu) panel bunu söyler; bağlantılar yine çalışır.
  const hesapPanel = document.querySelector("[data-hesap-panel]");
  if (hesapPanel) {
    const hesapBaslik = hesapPanel.querySelector("[data-hesap-baslik]");
    const hesapMetin = hesapPanel.querySelector("[data-hesap-metin]");
    const hesapDurum = hesapPanel.querySelector("[data-hesap-durum]");
    const girissizSatirlar = hesapPanel.querySelectorAll("[data-hesap-girissiz]");
    const girisliSatirlar = hesapPanel.querySelectorAll("[data-hesap-girisli]");
    const cikis = hesapPanel.querySelector("[data-hesap-cikis]");
    let csrf = null;
    let soruldu = false;


    async function oturumSor() {
      soruldu = true;
      try {
        const yanit = await fetch("/api/auth/session", { credentials: "same-origin", headers: { accept: "application/json" } });
        if (!yanit.ok) throw new Error(String(yanit.status));
        const o = await yanit.json();
        if (o.authenticated) {
          csrf = o.csrfToken;
          hesapBaslik.textContent = "Merhaba, " + o.user.displayName;
          hesapMetin.textContent = "İlanlarını, kiralamalarını ve ayarlarını hesabından yönetebilirsin.";
          girissizSatirlar.forEach(function (s) { s.hidden = true; });
          girisliSatirlar.forEach(function (s) { s.hidden = false; });
        }
      } catch (e) {
        soruldu = false; // bir dahaki açılışta yeniden sor
        hesapMetin.textContent = "Hesap hizmetine şu an ulaşılamıyor. Favorilerin bu tarayıcıda geçici olarak durur.";
      }
    }

    hesapPanel.addEventListener("toggle", function (olay) {
      if (olay.newState !== "open") return;
      if (!soruldu) oturumSor();
    });

    cikis.addEventListener("click", async function () {
      cikis.disabled = true;
      hesapDurum.textContent = "Çıkış yapılıyor…";
      try {
        if (!csrf) await oturumSor(); // belirteç yoksa ya da eskidiyse yeniden al
        const yanit = await fetch("/api/auth/logout", {
          method: "POST",
          credentials: "same-origin",
          // Boş gövde açıkça JSON gönderilir: bazı vekil sunucular (ör. tünel) gövdesiz POST'u
          // "içerik türü yok" diye 415'e düşürüyor.
          headers: { "x-csrf-token": csrf || "", "content-type": "application/json" },
          body: "{}"
        });
        if (!yanit.ok) throw new Error(String(yanit.status));
        try { localStorage.removeItem("bv-oturum"); } catch (e) { /* depolama kapalı */ }
        if (window.BVCerez) window.BVCerez.unut();
        location.reload();
      } catch (e) {
        csrf = null;
        hesapDurum.textContent = "Çıkış yapılamadı. Yeniden dene.";
        cikis.disabled = false;
      }
    });
  }

  /* ---------- 5. Ana sayfa araması (P05: sonuçlar Keşfet sayfasında) ---------- */
  // Form denetlenir, sonra urunler.html?q&konum&alis&iade adresine gidilir.
  // Arama, harita ve süzme orada (js/arama.js) yapılır.

  if (anaArama) {
    const f = anaArama.elements;
    const durum = anaArama.querySelector("[data-arama-durum]");

    const bugun = bugunTR();
    f.alis.min = bugun;
    f.iade.min = bugun;
    f.alis.addEventListener("change", function () { f.iade.min = f.alis.value || bugun; });

    function yaz(metin, tur) {
      durum.textContent = metin;
      if (tur) durum.dataset.tur = tur; else delete durum.dataset.tur;
    }
    anaArama.addEventListener("input", function (o) { o.target.removeAttribute("aria-invalid"); });

    function olcutler(kaynak) {
      const p = new URLSearchParams(kaynak);
      const o = {
        q: (p.get("q") || "").trim().slice(0, 60),
        konum: (p.get("konum") || "").trim().slice(0, 40),
        alis: p.get("alis") || "",
        iade: p.get("iade") || ""
      };
      if (!gecerliTarih(o.alis)) o.alis = "";
      if (!gecerliTarih(o.iade)) o.iade = "";
      return o;
    }

    function kesfetAdresi(o) {
      const p = new URLSearchParams();
      ["q", "konum", "alis", "iade"].forEach(function (a) { if (o[a]) p.set(a, o[a]); });
      const s = p.toString();
      return "urunler.html" + (s ? "?" + s : "");
    }

    anaArama.addEventListener("submit", function (olay) {
      olay.preventDefault();
      const o = olcutler(new FormData(anaArama));
      if (o.alis && o.alis < bugun) {
        f.alis.setAttribute("aria-invalid", "true");
        yaz("Alış tarihi bugünden önce olamaz.", "hata");
        f.alis.focus();
        return;
      }
      if (o.iade && !o.alis) {
        f.alis.setAttribute("aria-invalid", "true");
        yaz("İade tarihiyle birlikte alış tarihini de seç.", "hata");
        f.alis.focus();
        return;
      }
      if (o.alis && o.iade && o.iade <= o.alis) {
        f.iade.setAttribute("aria-invalid", "true");
        yaz("İade tarihi, alış tarihinden en az bir gün sonra olmalı.", "hata");
        f.iade.focus();
        return;
      }
      if (o.alis && !o.iade) {
        f.iade.setAttribute("aria-invalid", "true");
        yaz("Alış tarihiyle birlikte iade tarihini de seç.", "hata");
        f.iade.focus();
        return;
      }
      yaz("Keşfet sayfası açılıyor…");
      location.assign(kesfetAdresi(o));
    });

    aramaKonumAyarla = function (deger) { f.konum.value = deger; };

    // Eski adresler (index.html?q=…#ilanlar) Keşfet sayfasına taşınır; yoksa kayıtlı semt forma yazılır
    const ilk = olcutler(location.search);
    if (ilk.q || ilk.konum || ilk.alis || ilk.iade) location.replace(kesfetAdresi(ilk));
    else f.konum.value = konumOku();
  }

  /* ---------- 6. Eşya şeridi okları ---------- */
  const serit = document.querySelector("[data-ilanlar-liste]");
  const oklar = document.querySelector("[data-serit-oklar]");
  if (serit && oklar) {
    const onceki = oklar.querySelector("[data-serit-onceki]");
    const sonraki = oklar.querySelector("[data-serit-sonraki]");
    seritGuncelle = function () {
      const tasma = serit.scrollWidth - serit.clientWidth;
      oklar.hidden = tasma < 4;
      onceki.disabled = serit.scrollLeft < 4;
      sonraki.disabled = serit.scrollLeft > tasma - 4;
    };
    function adim(yon) {
      const kart = serit.querySelector("[data-ilan]:not([hidden])");
      const genislik = kart ? kart.getBoundingClientRect().width + parseFloat(getComputedStyle(serit).columnGap || 0) : 300;
      serit.scrollBy({ left: yon * genislik * Math.max(1, Math.floor(serit.clientWidth / genislik) - 1), behavior: kaydir() });
    }
    onceki.addEventListener("click", function () { adim(-1); });
    sonraki.addEventListener("click", function () { adim(1); });
    serit.addEventListener("scroll", function () { requestAnimationFrame(seritGuncelle); }, { passive: true });
    window.addEventListener("resize", seritGuncelle);
    seritGuncelle();
  }

  /* ---------- 7b. Hero videosu ----------
     Video HTML'e yazılmaz, bu betik ekler:
       • Fotoğraf her zaman LCP öğesi kalır; video fotoğraf yüklendikten sonra eklenir.
       • Telefonda (< 48em), "hareketi azalt" açıkken ve veri tasarrufunda video hiç indirilmez.
       • Oynatılamazsa (otomatik oynatma engeli, dosya hatası) fotoğraf olduğu gibi kalır.
     Fotoğraf ve video farklı sahneler: üst üste solmazlar. Video gerçekten oynayınca fotoğrafın
     üstünde bir kapı kemeri gibi aşağıdan açılır (css/v2-home.css › --v2-kapi-kapali).
     Döngü: son kare ilk kareden çok farklı, düz "loop" sert sıçrar. Bitişe 1 sn kala kapı kapanır,
     kısa bir an fotoğraf kalır, video başa sarılıp yeniden açılır.
     Duraklat/oynat gerçek bir <button> (WCAG 2.2.2: 5 sn'den uzun hareket). */
  const hero = document.querySelector("[data-hero-video]");
  const heroMedya = hero && hero.querySelector(".v2-hero__medya");
  const heroFoto = heroMedya && heroMedya.querySelector("img");
  if (hero && heroMedya && heroFoto && typeof HTMLVideoElement === "function") {
    const genis = window.matchMedia("(min-width: 48em)");
    const tasarruf = !!(navigator.connection && navigator.connection.saveData);
    const SONME_PAYI = 1;
    const FOTO_PAYI = 2200; // açılışta fotoğraf en az bu kadar kalır: kemer açılır, göz sahneye oturur, sonra video gelir
    let video = null, dugme = null, kullaniciDurdurdu = false, gorunur = true, sonuyor = false, zamanlayici = 0;

    const oynayabilir = () => genis.matches && !azHareket.matches && !tasarruf;

    function dugmeGuncelle() {
      if (!dugme || !video) return;
      const oynuyor = !video.paused;
      dugme.querySelector("[data-ikon]").textContent = oynuyor ? "❚❚" : "▶";
      dugme.querySelector("[data-yazi]").textContent = oynuyor ? "Videoyu duraklat" : "Videoyu oynat";
    }
    function videoyuGoster() {
      hero.setAttribute("data-video", "");
      clearTimeout(zamanlayici);
      zamanlayici = setTimeout(function () { if (video) video.classList.add("gorunur"); }, Math.max(60, FOTO_PAYI - performance.now()));
    }
    function fotografaDon() {
      clearTimeout(zamanlayici);
      sonuyor = false;
      if (video) video.classList.remove("gorunur");
      hero.removeAttribute("data-video");
    }
    function oynat() {
      if (!video || kullaniciDurdurdu || !gorunur || !oynayabilir()) return;
      const p = video.play();
      if (p) p.catch(dugmeGuncelle);   // engellenirse fotoğrafta kal
    }
    function vazgec() {
      fotografaDon();
      if (video) video.remove();
      if (dugme) dugme.remove();
      video = null; dugme = null;
    }
    function videoKur() {
      if (video) return;
      video = document.createElement("video");
      video.className = "v2-hero__video";
      video.muted = true; video.defaultMuted = true;
      video.loop = false;            // döngüyü biz yönetiyoruz
      video.playsInline = true;
      video.preload = "auto";
      video.width = 1920; video.height = 1080;
      video.setAttribute("aria-hidden", "true");
      video.setAttribute("tabindex", "-1");
      [["assets/video/hero.webm", "video/webm"], ["assets/video/hero.mp4", "video/mp4"]].forEach(function (k) {
        const kaynak = document.createElement("source");
        kaynak.src = k[0]; kaynak.type = k[1];
        video.append(kaynak);
      });
      video.addEventListener("playing", function () { sonuyor = false; videoyuGoster(); dugmeGuncelle(); });
      video.addEventListener("timeupdate", function () {
        if (!video || sonuyor || !video.duration) return;
        if (video.duration - video.currentTime <= SONME_PAYI) { sonuyor = true; video.classList.remove("gorunur"); }
      });
      video.addEventListener("ended", function () { setTimeout(function () { if (!video || !video.ended) return; video.currentTime = 0; oynat(); }, 1400); });
      video.addEventListener("pause", function () {
        if (!video) return;
        // Sönme anında duraklatılırsa ekran karanlık kalmasın
        if (sonuyor && (!video.ended || kullaniciDurdurdu)) { sonuyor = false; video.classList.add("gorunur"); }
        dugmeGuncelle();
      });
      video.addEventListener("error", vazgec);
      video.lastElementChild.addEventListener("error", vazgec);   // <source> hatası sonuncuya düşer
      heroMedya.append(video);
      maskeKur(video);

      dugme = document.createElement("button");
      dugme.type = "button";
      dugme.className = "v2-hero__video-dugme";
      dugme.append(el("span", { "data-ikon": "", "aria-hidden": "true" }), el("span", { "data-yazi": "" }));
      dugme.addEventListener("click", function () {
        if (!video) return;
        if (video.paused) { kullaniciDurdurdu = false; oynat(); }
        else { kullaniciDurdurdu = true; video.pause(); }
      });
      // Görsel olarak sağ üstte: klavye sırasında da başlık ve aramadan önce gelsin
      hero.insertBefore(dugme, hero.querySelector(".v2-hero__izgara"));
      dugmeGuncelle();

      // Hero ekrandan çıkınca dur, dönünce devam et (işlemci ve pil)
      if (gozlemVar) {
        new IntersectionObserver(function (g) {
          gorunur = g[0].isIntersecting;
          if (!video) return;
          if (gorunur) oynat(); else if (!video.paused) video.pause();
        }).observe(hero);
      }
      document.addEventListener("visibilitychange", function () {
        if (!video) return;
        if (document.hidden) video.pause(); else oynat();
      });
      oynat();
    }
    function el(ad, oz) { const e = document.createElement(ad); Object.keys(oz).forEach(function (k) { e.setAttribute(k, oz[k]); }); return e; }

    /* 2026-12-22 · Marka yazısı maskesi. Videodaki matkap/batarya üzerindeki yazı ve fotoğraf makinesindeki
       marka, videonun üstündeki saydam bir tuvalde bulanıklaştırılır. Kutular videonun kendi piksellerinde
       (1920×1080) ölçüldü; kamera yavaş ve düz yaklaştığı için ilk ve son kare arasında doğrusal ilerler.
       Video dosyası değişirse kutular yeniden ölçülmeli. */
    const MASKE_KUTULARI = [
      // [x1, y1, x2, y2] t=0 sn       [x1, y1, x2, y2] t=10 sn
      [[1258, 346, 1356, 394], [1180, 317, 1272, 356]],   // matkap gövdesi
      [[1232, 620, 1328, 664], [1148, 638, 1236, 674]],   // batarya etiketi
      [[1488, 620, 1560, 656], [1434, 638, 1504, 669]],   // fotoğraf makinesi markası
      [[1572, 652, 1604, 680], [1531, 672, 1564, 700]],   // fotoğraf makinesi sembolü
    ];
    function maskeKur(v) {
      const tuval = document.createElement("canvas");
      tuval.className = "v2-hero__maske";
      tuval.setAttribute("aria-hidden", "true");
      v.after(tuval);
      const g = tuval.getContext("2d");
      if (!g) return;
      let yer = [0.7, 0.5];
      function ciz() {
        if (!v.isConnected) return;
        const w = tuval.clientWidth, h = tuval.clientHeight, oran = window.devicePixelRatio || 1;
        if (tuval.width !== Math.round(w * oran) || tuval.height !== Math.round(h * oran)) { tuval.width = Math.round(w * oran); tuval.height = Math.round(h * oran); yer = getComputedStyle(v).objectPosition.split(" ").map(function (p) { return parseFloat(p) / 100; }); }
        g.setTransform(oran, 0, 0, oran, 0, 0);
        g.clearRect(0, 0, w, h);
        const W = v.videoWidth, H = v.videoHeight;
        if (W && H && v.readyState >= 2) {
          // object-fit: cover; object-position stilden okunur (css/v2-home.css, css/v2-masaustu.css)
          const o = Math.max(w / W, h / H), dx = (w - W * o) * yer[0], dy = (h - H * o) * yer[1];
          const t = Math.min(1, Math.max(0, v.currentTime / (v.duration || 10)));
          MASKE_KUTULARI.forEach(function (k) {
            const a = k[0], b = k[1];
            const x1 = a[0] + (b[0] - a[0]) * t, y1 = a[1] + (b[1] - a[1]) * t, x2 = a[2] + (b[2] - a[2]) * t, y2 = a[3] + (b[3] - a[3]) * t;
            const pay = 14; // bulanıklığın kenarı yumuşasın diye kaynağı biraz geniş al, yalnız kutuya kırp
            g.save();
            g.beginPath();
            g.roundRect ? g.roundRect(dx + x1 * o, dy + y1 * o, (x2 - x1) * o, (y2 - y1) * o, 6 * o) : g.rect(dx + x1 * o, dy + y1 * o, (x2 - x1) * o, (y2 - y1) * o);
            g.clip();
            g.filter = "blur(" + Math.max(4, 9 * o) + "px)";
            g.drawImage(v, x1 - pay, y1 - pay, x2 - x1 + 2 * pay, y2 - y1 + 2 * pay, dx + (x1 - pay) * o, dy + (y1 - pay) * o, (x2 - x1 + 2 * pay) * o, (y2 - y1 + 2 * pay) * o);
            g.filter = "none";
            g.restore();
          });
        }
        if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(ciz); else requestAnimationFrame(ciz);
      }
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(ciz); else requestAnimationFrame(ciz);
      v.addEventListener("seeked", ciz);
      window.addEventListener("resize", ciz);
    }

    function durumuUygula() {
      if (oynayabilir()) {
        if (!video) {
          if (heroFoto.complete) videoKur();
          else heroFoto.addEventListener("load", videoKur, { once: true });
        } else oynat();
      } else if (video) {
        video.pause();
        fotografaDon();
      }
    }
    /* Derinlik: fare gezerken fotoğraf ve başlık birbirine ters yönde birkaç piksel kayar. Kaydırmayı ve
       tıklamayı etkilemez; dokunmatikte, "hareketi azalt"ta ve hero ekranda değilken çalışmaz. */
    const metin = hero.querySelector(".v2-hero__metin");
    const ince = window.matchMedia("(hover: hover) and (pointer: fine)");
    let hx = 0, hy = 0, x = 0, y = 0, kare = 0;
    function derinlik() {
      x += (hx - x) * 0.08; y += (hy - y) * 0.08;
      heroMedya.style.translate = (-x * 14).toFixed(2) + "px " + (-y * 9).toFixed(2) + "px";
      if (metin) metin.style.translate = (x * 5).toFixed(2) + "px " + (y * 3).toFixed(2) + "px";
      kare = gorunur && Math.abs(hx - x) + Math.abs(hy - y) > 0.002 ? requestAnimationFrame(derinlik) : 0;
    }
    hero.addEventListener("pointermove", function (o) {
      if (o.pointerType !== "mouse" || !ince.matches || azHareket.matches || !genis.matches) return;
      const r = hero.getBoundingClientRect();
      hx = (o.clientX - r.left) / r.width - 0.5; hy = (o.clientY - r.top) / r.height - 0.5;
      if (!kare) kare = requestAnimationFrame(derinlik);
    }, { passive: true });
    hero.addEventListener("pointerleave", function () { hx = hy = 0; if (!kare && !azHareket.matches && (x || y)) kare = requestAnimationFrame(derinlik); });

    genis.addEventListener("change", durumuUygula);
    azHareket.addEventListener("change", durumuUygula);
    durumuUygula();
  }

  /* ---------- Asistan (P17) ----------
     Asistan kodu yalnız düğmeye basılınca yüklenir; sayfa açılışına yük bindirmez. JS yoksa ya da
     yükleme başarısızsa bağlantı asistan.html'i açar. */
  function dosyaYukle(oge) {
    return new Promise(function (tamam, olmadi) { oge.onload = tamam; oge.onerror = olmadi; document.head.append(oge); });
  }
  function betik(yol) { const b = document.createElement("script"); b.src = yol; return dosyaYukle(b); }
  async function asistanYukle() {
    if (!document.querySelector("link[href='css/v2-asistan.css']")) {
      const l = document.createElement("link");
      l.rel = "stylesheet"; l.href = "css/v2-asistan.css";
      await dosyaYukle(l);
    }
    if (!window.BV) await betik("js/bv-api.js");
    if (!window.BVAsistan) await betik("js/asistan.js");
  }
  document.addEventListener("click", function (olay) {
    const a = olay.target.closest && olay.target.closest("[data-asistan-ac]");
    if (!a || olay.ctrlKey || olay.metaKey || olay.shiftKey || olay.button !== 0) return;
    if (document.querySelector("[data-asistan-sayfa]")) return; // zaten asistan sayfasında
    olay.preventDefault();
    if (a.getAttribute("aria-busy") === "true") return;
    a.setAttribute("aria-busy", "true");
    asistanYukle().then(function () {
      const c = document.querySelector("[data-cekmece]");
      if (c && c.open) c.close();
      window.BVAsistan.ac(a);
    }).catch(function () { location.href = "asistan.html"; }).then(function () { a.removeAttribute("aria-busy"); });
  });
  /* Sohbet balonu: ödeme, mesajlaşma, form ve hesap sayfalarında yoktur; orada başlıktaki bağlantı kalır. */
  if (document.querySelector(".v2-arac--asistan") && !/(asistan|odeme|mesajlar|kirala|giris|kayit|sifre|yonetim)\.html$/.test(location.pathname)) {
    const balon = document.createElement("button");
    balon.type = "button"; balon.className = "v2-balon";
    balon.setAttribute("data-asistan-ac", ""); balon.setAttribute("data-asistan-balon", "");
    balon.setAttribute("aria-label", "Asistanı aç"); balon.setAttribute("aria-expanded", "false");
    balon.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 4c4.7 0 8.5 3.2 8.5 7.2s-3.8 7.2-8.5 7.2c-.9 0-1.8-.1-2.6-.3L5 20.4l.9-3.8c-1.5-1.3-2.4-3.2-2.4-5.4C3.500 7.200 7.300 4 12 4z"/><path d="M8.600 11.700c.9 1.500 2 2.200 3.400 2.200s2.500-.7 3.400-2.200"/></svg><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 9.500l6 6 6-6"/></svg>';
    document.body.append(balon);
    let acik = false;
    try { acik = sessionStorage.getItem("bendevar-asistan-acik") === "1"; } catch (e) { /* kapalı */ }
    if (acik && matchMedia("(min-width: 40em)").matches) asistanYukle().then(function () { window.BVAsistan.ac(balon, true); }).catch(function () { /* balon yine durur */ });
  }

  document.querySelectorAll(".v2-alan--tarih input").forEach(function (g) {
    const yaz = function () { g.toggleAttribute("data-bos", !g.value); };
    yaz(); g.addEventListener("input", yaz); window.addEventListener("pageshow", yaz);
  });

  /* Balon, ana sayfada arama formunun (telefon) ve plan listesinin düğmelerini örtmesin: ekrandayken çekilir */
  const balonOge = document.querySelector(".v2-balon");
  if (balonOge && gozlemVar) {
    [[".v2-cumle", "form"], [".v2-plan__panel", "plan"]].forEach(function (c) {
      const e = document.querySelector(c[0]);
      if (e) new IntersectionObserver(function (g) {
        if (g[0].isIntersecting) balonOge.dataset.cekil = c[1]; else if (balonOge.dataset.cekil === c[1]) delete balonOge.dataset.cekil;
      }, { rootMargin: "0px 0px -40px 0px" }).observe(e);
    });
  }

  /* Balon hiçbir sayfada düğme, sekme, bağlantı ya da form alanını örtmesin: altında biri varsa çekilir,
     yer açılıp kaydırma durunca döner. Büyük fotoğraf bağlantılarının köşesi örtme sayılmaz. */
  if (balonOge) {
    const HEDEF = "a[href], button, input, select, textarea, summary, label, [role=tab], [tabindex='0'], .gd-plan-toplam";
    const galeride = Boolean(document.querySelector("[data-yigin]")); // galeride "Başa dön" de aynı kurala uyar
    let bekleyen = 0;
    const donus = new Map();
    const altinda = function (oge) {
      const b = oge.getBoundingClientRect(), pay = 6, x0 = b.left - pay, y0 = b.top - pay, x1 = b.right + pay, y1 = b.bottom + pay;
      for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
        for (const o of document.elementsFromPoint(Math.min(innerWidth - 1, x0 + (x1 - x0) * i / 4), Math.min(innerHeight - 1, y0 + (y1 - y0) * j / 4))) {
          const h = o.closest(HEDEF);
          if (!h || balonOge.contains(h) || h.closest(".bve-yukari")) continue;
          const r = h.getBoundingClientRect();
          if (r.width > 160 && r.height > 120) continue;
          if (r.left < x1 && r.right > x0 && r.top < y1 && r.bottom > y0) return true;
        }
      }
      return false;
    };
    const bak = function () {
      bekleyen = 0;
      [balonOge, galeride && document.querySelector(".bve-yukari--acik")].forEach(function (oge) {
        if (!oge) return;
        if (altinda(oge)) { clearTimeout(donus.get(oge)); donus.delete(oge); oge.setAttribute("data-ortuyor", ""); }
        else if (oge.hasAttribute("data-ortuyor") && !donus.has(oge)) donus.set(oge, setTimeout(function () { donus.delete(oge); if (!altinda(oge)) oge.removeAttribute("data-ortuyor"); }, 220));
      });
    };
    const sor = function () { if (!bekleyen) bekleyen = requestAnimationFrame(bak); };
    window.addEventListener("scroll", sor, { passive: true, capture: true });
    ["resize", "load", "hashchange"].forEach(function (o) { window.addEventListener(o, sor); });
    document.addEventListener("focusin", sor);
    new MutationObserver(sor).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "open", "aria-expanded"] });
    bak();
  }

  /* ---------- Kategori kartlarında ilan sayısı ve başlangıç fiyatı (2026-12-22) ---------- */
  document.querySelectorAll("[data-kat-ozet]").forEach(function (o) {
    fetch("/api/listings?category=" + encodeURIComponent(o.getAttribute("data-kat-ozet")) + "&pageSize=50", { headers: { accept: "application/json" } })
      .then(function (y) { return y.ok ? y.json() : null; })
      .then(function (v) {
        if (!v || !v.total) return;
        const enAz = Math.min.apply(null, v.items.map(function (i) { return i.dailyPriceKurus; }));
        o.textContent = v.total + " ilan, günlüğü " + new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2, trailingZeroDisplay: "stripIfInteger" }).format(enAz / 100) + " TL'den";
      }).catch(function () { /* özet olmadan da kart çalışır */ });
  });

})();
