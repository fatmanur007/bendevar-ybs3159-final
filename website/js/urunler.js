/* =====================================================================
   BendeVar — Ürünler sayfası (urunler.js) · I06
   ---------------------------------------------------------------------
   Yalnızca urunler.html'de yüklenir. Üç iş yapar:
     1. ÇİZME   — js/urun-data.js'teki diziden kategori bölümlerini ve
                  ürün kartlarını oluşturur.
     2. FİLTRE  — "Tümü / Ev ve Tamirat / …" düğmeleri (aria-pressed).
     3. PENCERE — Yerel <dialog> + showModal() ile ürün detayı.

   Neden yerel <dialog>?  showModal() tarayıcıya şunları bedavaya yaptırır:
     • Sayfanın geri kalanını "inert" yapar → Tab pencereden çıkamaz.
     • Escape tuşuyla kapanır.
     • Kapanınca odağı, pencereyi açan düğmeye geri verir.
     • Ekran okuyucuya "iletişim kutusu" olarak duyurulur.
   Bu yüzden elle odak tuzağı (focus trap) ya da role="dialog" YAZMIYORUZ.
   ===================================================================== */

(function () {
  "use strict";

  const urunler = window.BENDEVAR_URUNLER;
  const katalog = document.querySelector("[data-urun-katalog]");
  const dialog = document.querySelector("[data-urun-dialog]");
  if (!Array.isArray(urunler) || !katalog || !dialog) return;

  /* Kategoriler: sıralama ve görünen adlar. (Ürün verisi tek dizide
     kalır; bu liste yalnızca arayüzün başlık metinlerini tutar.) */
  const KATEGORILER = [
    {
      id: "ev-tamirat",
      ad: "Ev ve Tamirat",
      aciklama: "Raf takmak, ampul değiştirmek ya da küçük onarımlar için."
    },
    {
      id: "kamp-outdoor",
      ad: "Kamp ve Outdoor",
      aciklama: "Bir hafta sonu kampı ya da günübirlik yürüyüş için."
    },
    {
      id: "teknoloji",
      ad: "Teknoloji",
      aciklama: "Fotoğraf çekimi, film gecesi ya da bir sunum için."
    }
  ];

  /* Küçük yardımcı: etiket + sınıf + metinle öğe oluşturur.
     innerHTML yerine textContent kullanırız: veri metni HTML olarak
     yorumlanmaz (güvenli ve öngörülebilir). */
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  /* -------------------------------------------------------------------
     1. ÇİZME — kategori bölümleri ve kartlar
     ------------------------------------------------------------------- */
  function kartOlustur(urun) {
    // Her kart bir <article>: kendi başına anlamlı bir içerik parçası
    const kart = el("article", "urun-card");
    kart.dataset.urunId = urun.id;

    const medya = el("div", "urun-card__media");
    const img = document.createElement("img");
    img.src = urun.gorsel;
    img.alt = urun.alt;
    img.width = 1600;   // gerçek piksel boyutları → sayfa kaymaz (CLS)
    img.height = 1200;
    img.loading = "lazy";
    img.decoding = "async";
    medya.append(img);

    const govde = el("div", "urun-card__body");
    const baslik = el("h3", "urun-card__title", urun.ad);
    const aciklama = el("p", "urun-card__desc", urun.kisaAciklama);

    // Asıl tetikleyici: gerçek bir <button>. CSS'teki ::after katmanı
    // kartın tamamını kaplar; böylece kartın her yeri tıklanabilir ama
    // klavye ve ekran okuyucu için tek ve net bir düğme vardır.
    const dugme = el("button", "urun-card__button", "Detayı gör");
    dugme.type = "button";
    dugme.dataset.urunAc = urun.id;
    // Ekran okuyucu "Detayı gör, Matkap" duyar (9 aynı düğme ayırt edilir)
    const gizliAd = el("span", "visually-hidden", ", " + urun.ad);
    dugme.append(gizliAd);

    govde.append(baslik, aciklama, dugme);
    kart.append(medya, govde);
    return kart;
  }

  KATEGORILER.forEach((kategori) => {
    const liste = urunler.filter((u) => u.kategori === kategori.id);
    if (!liste.length) return;

    const bolum = el("section", "urun-kategori");
    bolum.dataset.kategori = kategori.id;
    bolum.setAttribute("aria-labelledby", "kategori-" + kategori.id);

    const ust = el("div", "urun-kategori__header");
    const h2 = el("h2", "urun-kategori__title", kategori.ad);
    h2.id = "kategori-" + kategori.id;
    const not = el("p", "urun-kategori__desc", kategori.aciklama);
    const sayi = el("p", "urun-kategori__count", liste.length + " eşya");
    ust.append(h2, not, sayi);

    const izgara = el("div", "urun-grid");
    liste.forEach((urun) => izgara.append(kartOlustur(urun)));

    bolum.append(ust, izgara);
    katalog.append(bolum);
  });

  /* -------------------------------------------------------------------
     2. FİLTRE — aria-pressed ile basılı/basılı değil durumu
     ------------------------------------------------------------------- */
  const filtreDugmeleri = document.querySelectorAll("[data-filtre]");
  const durum = document.querySelector("[data-filtre-durum]");

  function filtrele(secilen) {
    let gorunen = 0;
    katalog.querySelectorAll(".urun-kategori").forEach((bolum) => {
      const goster = secilen === "tumu" || bolum.dataset.kategori === secilen;
      bolum.hidden = !goster;
      if (goster) gorunen += bolum.querySelectorAll(".urun-card").length;
    });

    filtreDugmeleri.forEach((d) => {
      d.setAttribute("aria-pressed", String(d.dataset.filtre === secilen));
    });

    // role="status" alanı: değişikliği ekran okuyucuya kibarca duyurur
    if (durum) {
      const ad = secilen === "tumu"
        ? "Tüm kategoriler"
        : KATEGORILER.find((k) => k.id === secilen).ad;
      durum.textContent = ad + ": " + gorunen + " eşya gösteriliyor.";
    }
  }

  filtreDugmeleri.forEach((d) => {
    d.addEventListener("click", () => filtrele(d.dataset.filtre));
  });
  filtrele("tumu");

  /* -------------------------------------------------------------------
     3. PENCERE — ürün detayı
     ------------------------------------------------------------------- */
  const d = {
    img: dialog.querySelector("[data-dialog-img]"),
    kategori: dialog.querySelector("[data-dialog-kategori]"),
    baslik: dialog.querySelector("[data-dialog-baslik]"),
    aciklama: dialog.querySelector("[data-dialog-aciklama]"),
    icerik: dialog.querySelector("[data-dialog-icerik]"),
    guvenlik: dialog.querySelector("[data-dialog-guvenlik]"),
    bedel: dialog.querySelector("[data-dialog-bedel]"),
    kapat: dialog.querySelector("[data-dialog-kapat]")
  };

  let sonTetikleyici = null; // pencereyi açan düğme (odak geri dönüşü için)

  function pencereyiDoldur(urun) {
    d.img.src = urun.gorsel;
    d.img.alt = urun.alt;
    d.kategori.textContent = KATEGORILER.find((k) => k.id === urun.kategori).ad;
    d.baslik.textContent = urun.ad;
    d.aciklama.textContent = urun.uzunAciklama;
    d.icerik.replaceChildren(...urun.icerik.map((madde) => el("li", "", madde)));
    d.guvenlik.textContent = urun.guvenlikNotu;
    d.bedel.textContent = urun.gunlukBedel;
    dialog.dataset.urunId = urun.id;
  }

  function pencereyiAc(id, tetikleyici) {
    const urun = urunler.find((u) => u.id === id);
    if (!urun) return;
    pencereyiDoldur(urun);
    sonTetikleyici = tetikleyici;
    // Safari düğmeye tıklayınca odak vermez; tarayıcı odağı doğru yere
    // geri verebilsin diye açmadan önce odağı düğmeye taşırız.
    if (document.activeElement !== tetikleyici) {
      tetikleyici.focus({ preventScroll: true });
    }
    dialog.showModal();
    // İçerik uzunsa her açılışta pencere en üstten başlasın
    dialog.scrollTop = 0;
  }

  // Olay delegasyonu: tek dinleyici, dokuz düğme
  katalog.addEventListener("click", (olay) => {
    const dugme = olay.target.closest("[data-urun-ac]");
    if (dugme) pencereyiAc(dugme.dataset.urunAc, dugme);
  });

  // × düğmesi
  d.kapat.addEventListener("click", () => dialog.close());

  // Kapanınca: tarayıcı odağı açan düğmeye geri verir. Bir tarayıcı
  // bunu yapmazsa (odak <body>'de kaldıysa) biz düğmeye geri götürürüz.
  dialog.addEventListener("close", () => {
    if (sonTetikleyici && (document.activeElement === document.body || !document.activeElement)) {
      sonTetikleyici.focus();
    }
  });

  /* Dış tıklamayla (backdrop) kapanma:
     closedby="any" bunu tarayıcıya yaptırır. Desteklemeyen tarayıcılar
     (ör. Safari) için yedek: basma VE bırakma pencere kutusunun dışında
     olmalı — böylece pencere içinden başlayıp dışarıda biten bir metin
     seçimi pencereyi yanlışlıkla kapatmaz (Modern Web Guidance). */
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
