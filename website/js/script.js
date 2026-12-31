/* =====================================================================
   BendeVar — Ortak Betik (script.js)
   ---------------------------------------------------------------------
   İLERLETİCİ GELİŞTİRME (progressive enhancement) ilkesi:
   Site JavaScript olmadan da tamamen çalışır ve okunur. Bu dosya
   yalnızca küçük iyileştirmeler ekler. Bir özellik desteklenmiyorsa
   sessizce atlanır, sayfa bozulmaz.

   Dosya <script src="js/script.js" defer> ile yüklenir:
   "defer" → HTML tamamen okunduktan sonra, sırayla çalışır.
   Bu yüzden DOMContentLoaded beklemeye gerek yoktur.

   İÇİNDEKİLER
     1. Footer'daki yılı güncelle
     2. Kaydırınca header'a gölge ekle
     3. Mobil menü — setOpen() (I03)
     4. Ana sayfa hero videosu (I04)
     5. Aktif menü bağlantısını doğrula (geliştirici kontrolü)
   ===================================================================== */

(() => {
  "use strict";

  /* -------------------------------------------------------------------
     1. FOOTER YILI
     HTML'de yıl yazılı durur (JS kapalıysa da doğru görünür);
     betik yalnızca yıl değiştiğinde günceller.
     ------------------------------------------------------------------- */
  const yearElements = document.querySelectorAll("[data-current-year]");
  const currentYear = String(new Date().getFullYear());

  yearElements.forEach((element) => {
    element.textContent = currentYear;
  });

  /* -------------------------------------------------------------------
     2. KAYDIRINCA HEADER GÖLGESİ
     "scroll" olayını her pikselde dinlemek yerine IntersectionObserver
     kullanıyoruz: sayfanın en üstüne görünmez 1px'lik bir "gözcü"
     (sentinel) koyar, o ekrandan çıkınca header'a sınıf ekleriz.
     Bu yöntem tarayıcıyı yormaz.
     ------------------------------------------------------------------- */
  const header = document.querySelector("[data-site-header]");

  if (header && "IntersectionObserver" in window) {
    const sentinel = document.createElement("div");
    sentinel.setAttribute("aria-hidden", "true"); // ekran okuyucu görmesin
    sentinel.style.cssText = "position:absolute;top:0;left:0;width:1px;height:1px;";
    document.body.prepend(sentinel);

    const observer = new IntersectionObserver(([entry]) => {
      // Gözcü görünmüyorsa sayfa aşağı kaydırılmış demektir
      header.classList.toggle("is-scrolled", !entry.isIntersecting);
    });

    observer.observe(sentinel);
  }

  /* -------------------------------------------------------------------
     3. MOBİL MENÜ (I03) — 980px ve altı
     Desen: "disclosure" (aç/kapa düğmesi + panel). role="menu"
     kullanılmaz; bağlantılar normal Tab sırasında kalır.

     TEK DURUM KAYNAĞI: setOpen(open). Menünün açık/kapalı olmasını
     değiştiren HER yol (tıklama, Escape, dışarı tıklama, odak dışarı
     çıkma, masaüstüne geçiş) bu fonksiyonu çağırır. Böylece
     aria-expanded ile panelin gerçek görünürlüğü asla ayrışmaz:
     ikisi de aynı satırlarda, aynı değerle güncellenir.
     ------------------------------------------------------------------- */
  const toggle = header && header.querySelector(".menu-toggle");
  const menu = toggle && document.getElementById(toggle.getAttribute("aria-controls"));

  if (toggle && menu) {
    // CSS'teki kırılma noktasıyla AYNI değer (style.css › 5a)
    const mobileQuery = window.matchMedia("(max-width: 61.25em)");

    /**
     * Menünün durumunu belirleyen tek fonksiyon.
     * @param {boolean} open  true → aç, false → kapat
     * Masaüstü genişliğinde menü hiçbir zaman "açık" sayılmaz.
     */
    function setOpen(open) {
      const isOpen = Boolean(open) && mobileQuery.matches;
      toggle.setAttribute("aria-expanded", String(isOpen));
      header.classList.toggle("is-menu-open", isOpen); // panel görünürlüğü
    }

    const isOpen = () => toggle.getAttribute("aria-expanded") === "true";
    const isInside = (node) => node instanceof Node && (menu.contains(node) || toggle.contains(node));

    // 1) Düğme: ilk tıklama açar, ikinci tıklama kapatır
    toggle.addEventListener("click", () => {
      setOpen(!isOpen());
    });

    // 2) Escape: menüyü kapat ve odağı düğmeye geri ver
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && isOpen()) {
        setOpen(false);
        toggle.focus();
      }
    });

    // 3) Dışarı tıklama: panel ve düğme dışında bir yere tıklanınca kapat
    document.addEventListener("click", (event) => {
      if (isOpen() && !isInside(event.target)) {
        setOpen(false);
      }
    });

    // 4) Klavyeyle Tab, son bağlantıdan sonra panelden çıkarsa kapat
    //    (açık panel, odaklanan içeriğin üstünü örtmesin)
    header.addEventListener("focusout", (event) => {
      if (isOpen() && event.relatedTarget && !isInside(event.relatedTarget)) {
        setOpen(false);
      }
    });

    // 5) Ekran masaüstü genişliğine dönerse durumu sıfırla
    mobileQuery.addEventListener("change", () => setOpen(false));

    // Başlangıç: menü kapalı
    setOpen(false);
  }

  /* -------------------------------------------------------------------
     4. ANA SAYFA HERO VİDEOSU (I04) — yalnızca index.html
     Video HTML'e yazılmaz, bu betik ekler. Neden?
       • Mobilde (≤767px) video ve posteri HİÇ indirilmesin.
       • "Hareketi azalt" açıksa video hiç oynamasın.
       • Fotoğraf her zaman LCP öğesi kalsın: video, fotoğraf yüklendikten
         SONRA eklenir; fotoğrafın sonradan gizlenmesi LCP'yi değiştirmez.
       • Video oynatılamazsa hiçbir sınıf eklenmez → fotoğraf olduğu gibi kalır.

     ÇİFT POZLAMAYI ÖNLEME (fotoğraf ve video farklı sahneler):
       İkisi HİÇBİR AN birlikte görünmez. Geçiş iki adımdır:
         1) Video gerçekten oynamaya başlayınca hero'ya "has-video" eklenir
            → fotoğraf koyu zemine doğru kaybolur (--dur-normal).
         2) Fotoğraf tamamen kaybolunca videoya "is-visible" eklenir
            → video tam opaklıkta belirir.
       Geri dönüşte (dar ekran, hata, "hareketi azalt") tersi olur.

     DÖNGÜ YUMUŞATMA (video dosyası değiştirilmeden):
       Videonun son karesi ilk karesinden çok farklı; düz "loop" sert bir
       sıçrama yapar. Bu yüzden loop kapalıdır: bitişe ~0.5 sn kala video
       koyu zemine söner, başa sarılır ve yeniden belirir ("dip to dark").
       Bu sırada fotoğraf gizli kalır → iki sahne yine üst üste gelmez.
     ------------------------------------------------------------------- */
  const hero = document.querySelector("[data-home-hero]");
  const heroMedia = hero && hero.querySelector(".home-hero__media");
  const heroImage = heroMedia && heroMedia.querySelector("img");

  if (hero && heroMedia && heroImage) {
    const desktopQuery = window.matchMedia("(min-width: 48em)"); // ≥768px
    const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    // Geçiş süresi CSS token'ından okunur (tek değer kaynağı: tokens.css)
    const fadeMs =
      parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--dur-normal")) || 250;
    const LOOP_FADE_SECONDS = 0.5; // bitişe bu kadar kala sönmeye başla

    let video = null;
    let toggleButton = null;
    let pausedByUser = false;   // kullanıcı duraklattıysa kendiliğinden oynatma
    let heroVisible = true;     // hero ekranda mı?
    let dipping = false;        // döngü geçişinde mi (video sönük)?
    let revealTimer = 0;

    const canPlay = () => desktopQuery.matches && !reduceQuery.matches;

    // Düğmenin görünen metni durumu söyler (ekran okuyucu da aynısını okur)
    function updateToggle() {
      if (!toggleButton || !video) return;
      const playing = !video.paused;
      toggleButton.querySelector("[data-icon]").textContent = playing ? "❚❚" : "▶";
      toggleButton.querySelector("[data-label]").textContent = playing
        ? "Videoyu duraklat"
        : "Videoyu oynat";
    }

    // Videoyu göster: önce fotoğraf gider, SONRA video gelir
    function showVideo() {
      if (!video) return;
      const photoAlreadyHidden = hero.classList.contains("has-video");
      hero.classList.add("has-video");
      clearTimeout(revealTimer);
      revealTimer = setTimeout(
        () => video && video.classList.add("is-visible"),
        photoAlreadyHidden ? 0 : fadeMs
      );
    }

    // Fotoğrafa dön (video gizlenir, fotoğraf geri gelir)
    function showPhoto() {
      clearTimeout(revealTimer);
      dipping = false;
      if (video) video.classList.remove("is-visible");
      hero.classList.remove("has-video");
    }

    function tryPlay() {
      if (!video || pausedByUser || !heroVisible || !canPlay()) return;
      const attempt = video.play();
      // Otomatik oynatma engellenirse sessizce fotoğrafta kal
      if (attempt) attempt.catch(() => updateToggle());
    }

    function createVideo() {
      video = document.createElement("video");
      video.className = "home-hero__video";
      // Sessiz + satır içi = tarayıcıların otomatik oynatmaya izin verdiği koşul
      video.muted = true;
      video.defaultMuted = true;
      video.loop = false;          // döngüyü biz yönetiyoruz (yumuşak geçiş)
      video.playsInline = true;
      video.preload = "auto";
      video.poster = "assets/video/hero-poster.jpg";
      video.width = 1920;
      video.height = 1080;
      video.setAttribute("aria-hidden", "true");
      video.setAttribute("tabindex", "-1");

      // Önce WebM (daha küçük), desteklenmezse MP4
      [
        ["assets/video/hero.webm", "video/webm"],
        ["assets/video/hero.mp4", "video/mp4"],
      ].forEach(([src, type]) => {
        const source = document.createElement("source");
        source.src = src;
        source.type = type;
        video.append(source);
      });

      // Video GERÇEKTEN oynamaya başlayınca (ilk kez ya da döngü sonrası)
      video.addEventListener("playing", () => {
        dipping = false;
        showVideo();
        updateToggle();
      });

      // Döngü: bitişe yaklaşınca söndür…
      video.addEventListener("timeupdate", () => {
        // I10: giveUp() video'yu null yaptıktan sonra, DOM'dan kaldırılan
        // (oynamakta olan) öğe bir "timeupdate" daha tetikler → korumasız
        // erişim konsolda TypeError veriyordu.
        if (!video) return;
        if (!dipping && video.duration && video.duration - video.currentTime <= LOOP_FADE_SECONDS) {
          dipping = true;
          video.classList.remove("is-visible");
        }
      });
      // …bitince başa sar ve yeniden oynat ("playing" yeniden gösterir)
      video.addEventListener("ended", () => {
        video.currentTime = 0;
        tryPlay();
      });

      video.addEventListener("pause", () => {
        if (!video) return; // I10: giveUp() sonrası gelen "pause" için koruma
        // Sönme sırasında duraklatılırsa ekran karanlık kalmasın.
        // (Kendiliğinden biten videoda "ended" başa sarar; kullanıcı
        //  duraklattıysa bitişte bile video görünür kalır.)
        if (dipping && (!video.ended || pausedByUser)) {
          dipping = false;
          video.classList.add("is-visible");
        }
        updateToggle();
      });

      // Yüklenemezse videoyu ve düğmeyi kaldır; fotoğraf geri gelir
      const giveUp = () => {
        showPhoto();
        if (video) video.remove();
        if (toggleButton) toggleButton.remove();
        video = null;
        toggleButton = null;
      };
      video.addEventListener("error", giveUp);
      // <source> hataları video'ya değil, son <source>'a düşer
      video.lastElementChild.addEventListener("error", giveUp);

      heroMedia.append(video);

      // Duraklat / oynat: gerçek <button> (WCAG 2.2.2 — 5 sn'den uzun hareket)
      toggleButton = document.createElement("button");
      toggleButton.type = "button";
      toggleButton.className = "home-hero__video-toggle";
      toggleButton.innerHTML =
        '<span data-icon aria-hidden="true"></span><span data-label></span>';
      toggleButton.addEventListener("click", () => {
        if (video.paused) {
          pausedByUser = false;
          tryPlay();
        } else {
          pausedByUser = true;
          video.pause();
        }
      });
      hero.append(toggleButton);
      updateToggle();
    }

    // Koşullar değişince (pencere daraldı, "hareketi azalt" açıldı) uyum sağla
    function sync() {
      if (!canPlay()) {
        // Videoyu durdur, fotoğrafa dön (mobilde yalnızca fotoğraf)
        if (video) video.pause();
        showPhoto();
        if (toggleButton) toggleButton.hidden = true;
        return;
      }
      if (!video) createVideo();
      if (toggleButton) toggleButton.hidden = false;
      tryPlay();
    }

    // Hero ekrandan çıkınca videoyu duraklat (pil ve işlemci tasarrufu)
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(([entry]) => {
        heroVisible = entry.isIntersecting;
        if (!video) return;
        if (heroVisible) tryPlay();
        else video.pause();
      }).observe(hero);
    }

    desktopQuery.addEventListener("change", sync);
    reduceQuery.addEventListener("change", sync);

    // Fotoğraf yüklendikten sonra başla → LCP fotoğrafta kalır
    if (heroImage.complete) {
      sync();
    } else {
      heroImage.addEventListener("load", sync, { once: true });
      heroImage.addEventListener("error", sync, { once: true });
    }
  }

  /* -------------------------------------------------------------------
     5. AKTİF MENÜ KONTROLÜ (yalnızca geliştirici uyarısı)
     aria-current="page" her HTML dosyasına yazılır. Kopyala-yapıştır
     sırasında unutulursa konsolda uyarı veririz; kullanıcı bir şey görmez.
     ------------------------------------------------------------------- */
  // Header'da tam olarak BİR aktif bağlantı olmalı. kirala.html'de bu,
  // menüdeki bir bağlantı değil "Eşyanı Kirala" CTA'sıdır.
  const currentFile = location.pathname.split("/").pop() || "index.html";
  const activeLinks = document.querySelectorAll('[data-site-header] [aria-current="page"]');
  const activeLink = activeLinks[0];

  // İlan sayfası (Keşfet'in alt sayfası) ve hesap sayfaları menüde bir bağlantıya
  // karşılık gelmez: orada aktif bağlantı olmaması doğrudur.
  const MENUDE_YOK = ["ilan.html", "giris.html", "kayit.html", "sifre.html", "hesap.html", "panel.html", "kiralama.html", "odeme.html", "mesajlar.html", "destek.html", "yonetim.html", "guven.html", "cerezler.html", "kvkk.html", "gizlilik.html", "kosullar.html", "profil.html"];

  if (MENUDE_YOK.includes(currentFile)) {
    if (activeLinks.length) console.warn(`[BendeVar] ${currentFile}: bu sayfada aria-current="page" olmamalı.`);
  } else if (activeLinks.length !== 1) {
    console.warn(
      `[BendeVar] ${currentFile}: header'da ${activeLinks.length} adet aria-current="page" var (1 olmalı).`
    );
  } else if (activeLink.getAttribute("href") !== currentFile) {
    console.warn(
      `[BendeVar] ${currentFile}: aria-current yanlış bağlantıda (${activeLink.getAttribute("href")}).`
    );
  }
})();
