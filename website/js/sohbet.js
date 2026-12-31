/* =====================================================================
   BendeVar 2.0 — Açılır sohbet penceresi (sohbet.js)
   ---------------------------------------------------------------------
   Başlıktaki "Mesajlar" düğmesi (js/oturum.js) bu dosyayı ilk basışta yükler.
   Pencere, mesajlar.html'deki sohbetin aynısıdır: işaretleme o sayfadan alınır,
   davranışı js/mesajlar.js (BVMesajlar) verir; ikinci bir sohbet kodu yoktur.
   - Gölge ağaç: mesaj sayfasının stilleri açık olan sayfanın görünümünü bozmaz.
   - Sayfayı kilitlemez; arkadaki sayfa kullanılmaya devam eder.
   - "—" küçültür (yoklama durur), ok simgesi tam sayfayı açar, Esc küçültür.
   - Yüklenemezse çağıran mesajlar.html'e gider.
   window.BVSohbet = { degistir(acan), ac(acan, sorgu), kucult() }
   ===================================================================== */
(function () {
  "use strict";

  const STILLER = ["style", "v2", "v2-sayfa", "v2-hesap", "v2-mesaj", "v2-sohbet", "v2-etkilesim", "v2-kapi"];
  const azalt = matchMedia("(prefers-reduced-motion: reduce)");
  let ev = null;      // gölge ağacın sahibi (sayfadaki tek öğe)
  let kap = null;     // gölge kökü
  let govde = null;   // .v2-sohbet-pencere
  let akis = null;    // BVMesajlar'ın döndürdüğü denetim
  let acan = null;    // odağın döneceği düğme
  let kurulum = null;
  let acik = false;

  function betik(src, varMi) {
    if (varMi) return Promise.resolve();
    return new Promise(function (tamam, red) {
      const s = document.createElement("script");
      s.src = src; s.onload = tamam; s.onerror = function () { s.remove(); red(new Error(src)); };
      document.head.append(s);
    });
  }
  function stil(ad) {
    return new Promise(function (tamam, red) {
      const l = document.createElement("link");
      l.rel = "stylesheet"; l.href = "css/" + ad + ".css"; l.onload = tamam; l.onerror = red;
      kap.append(l);
    });
  }

  const SIMGE = {
    kucult: '<path d="M5.5 12h13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    tam: '<path d="M9.5 5H5v14h14v-4.5M13.5 5H19v5.5M19 5l-8.5 8.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  };
  function simge(ad) { return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + SIMGE[ad] + "</svg>"; }

  async function kur(sorgu) {
    ev = document.createElement("div");
    ev.className = "v2-sohbet-ev";
    ev.hidden = true;
    kap = ev.attachShadow({ mode: "open" });
    document.body.append(ev);
    const sayfa = fetch("mesajlar.html", { credentials: "same-origin" }).then(function (y) { if (!y.ok) throw new Error(String(y.status)); return y.text(); });
    const kod = betik("js/bildir.js", window.BVBildir).then(function () { return betik("js/mesajlar.js", window.BVMesajlar); });
    const stiller = Promise.all(STILLER.map(stil));
    const kaynak = new DOMParser().parseFromString(await sayfa, "text/html");
    await Promise.all([kod, stiller]);

    govde = document.createElement("section");
    govde.className = "v2-mesaj-sayfa v2-sohbet-pencere";
    govde.setAttribute("role", "dialog");
    govde.setAttribute("aria-label", "Mesajlar");
    ["[data-yukleniyor]", "[data-api-yok]", "[data-giris-gerek]", "[data-mesajlar]", "[data-diyalog]"].forEach(function (s) {
      const o = kaynak.querySelector(s);
      if (o) govde.append(document.importNode(o, true));
    });
    const araclar = document.createElement("div");
    araclar.className = "v2-sohbet-pencere__arac";
    araclar.innerHTML =
      '<button class="v2-sohbet__simge" type="button" aria-label="Sohbeti küçült" data-kucult>' + simge("kucult") + "</button>" +
      '<a class="v2-sohbet__simge" href="mesajlar.html" aria-label="Mesajları tam sayfada aç" data-tam-sayfa>' + simge("tam") + "</a>";
    govde.append(araclar);
    // Liste başlığı pencerenin de başlığıdır; "Kiralamayı aç" dar satırdan menüye iner
    govde.querySelector("#konusmalar-baslik").textContent = "Mesajlar";
    const kira = govde.querySelector("[data-kira-bag]");
    kira.className = "v2-sohbet__menu-bag";
    govde.querySelector(".v2-sohbet__menu-ic").prepend(kira);
    kap.append(govde);

    araclar.querySelector("[data-kucult]").addEventListener("click", function () { kucult(true); });
    govde.addEventListener("keydown", function (o) {
      if (o.key !== "Escape" || o.defaultPrevented || kap.querySelector("dialog[open], details[data-menu][open]")) return;
      o.stopPropagation();
      kucult(true);
    });
    const tam = araclar.querySelector("[data-tam-sayfa]");
    await new Promise(function (tamam) {
      const yedek = setTimeout(tamam, 6000);
      akis = window.BVMesajlar(kap, {
        pencere: true,
        sorgu: sorgu,
        hazir: function () { clearTimeout(yedek); tamam(); },
        degisti: function (id) { tam.href = "mesajlar.html" + (id ? "?konusma=" + id : ""); },
      });
    });
  }

  function hareket(giris) {
    if (azalt.matches || !govde.animate) return null;
    const dar = innerWidth < 640;
    const uzak = { opacity: 0, transform: dar ? "translateY(1.5rem)" : "translateY(-0.5rem) scale(0.97)" };
    const yerinde = { opacity: 1, transform: "none" };
    return govde.animate(giris ? [uzak, yerinde] : [yerinde, uzak], { duration: giris ? 240 : 150, easing: "cubic-bezier(0.23,1,0.32,1)" });
  }
  function durumYaz() {
    if (acan) acan.setAttribute("aria-expanded", String(acik));
    document.documentElement.toggleAttribute("data-sohbet-acik", acik);
  }

  async function ac(dugme, sorgu) {
    if (dugme) acan = dugme;
    const ilk = !kurulum;
    if (ilk) kurulum = kur(sorgu).catch(function (e) { if (ev) ev.remove(); kurulum = null; throw e; });
    await kurulum;
    const kiralama = Number(new URLSearchParams(sorgu || "").get("kiralama"));
    const konusma = Number(new URLSearchParams(sorgu || "").get("konusma"));
    if (!ilk && kiralama > 0) await akis.kiralama(kiralama);
    else if (!ilk && konusma > 0) await akis.ac(konusma, false);
    if (acik) { akis.odakla(); return; }
    acik = true;
    ev.hidden = false;
    durumYaz();
    akis.goster();
    hareket(true);
    if (matchMedia("(pointer: fine)").matches) akis.odakla();
    else govde.querySelector("[data-kucult]").focus({ preventScroll: true });
  }
  function kucult(odak) {
    if (!acik) return;
    acik = false;
    akis.gizle();
    durumYaz();
    const h = hareket(false);
    const bitir = function () { if (!acik) ev.hidden = true; };
    if (h) h.onfinish = bitir; else bitir();
    if (odak && acan && acan.isConnected) acan.focus({ preventScroll: true });
  }
  function degistir(dugme) {
    if (acik) { kucult(true); return Promise.resolve(); }
    return ac(dugme);
  }

  window.BVSohbet = { degistir: degistir, ac: ac, kucult: kucult };
})();
