/* =====================================================================
   BendeVar 2.0 — Oturum durumu ve giriş penceresi (oturum.js) · bütün site sayfaları
   ---------------------------------------------------------------------
   1. Başlık: oturum yoksa "Giriş yap", varsa "Hesabım" ve "Mesajlar" görünür. Karar sunucunundur
      (/api/auth/session); son bilinen durum yalnız ilk çizimde titremeyi önlemek için saklanır.
   2. Giriş penceresi: giris/kayit/sifre bağlantıları sayfanın üstünde, arka plan bulanıkken açılır.
      İçerik o sayfaların [data-oturum-icerik] bölümünden alınır; tek kaynak sayfalardır. JS yoksa
      ya da yeni sekmede açılırsa bağlantı sayfanın kendisine gider.
   window.BVOturum: { sor(), ac({ ekran, donus }) }
   ===================================================================== */
(function () {
  "use strict";

  const kok = document.documentElement;
  const EKRAN = { "giris.html": "giris", "kayit.html": "kayit", "sifre.html": "sifre" };
  const buDosya = location.pathname.split("/").pop() || "index.html";
  const oturumSayfasi = Boolean(EKRAN[buDosya]);

  /* ---------- 1. Oturum durumu ---------- */
  const IPUCU = "bv-oturum";
  function ipucu(deger) {
    try {
      if (deger === undefined) return localStorage.getItem(IPUCU) === "1";
      if (deger) localStorage.setItem(IPUCU, "1"); else localStorage.removeItem(IPUCU);
    } catch (e) { /* depolama kapalı */ }
    return false;
  }
  function durumYaz(girisli) { kok.dataset.oturum = girisli ? "var" : "yok"; }
  durumYaz(ipucu());

  let soz = null;
  function sor(yenile) {
    if (!soz || yenile) {
      soz = fetch("/api/auth/session", { credentials: "same-origin", headers: { accept: "application/json" } })
        .then(function (y) { return y.ok ? y.json() : null; }).catch(function () { return null; });
    }
    return soz;
  }

  sor().then(function (o) {
    const girisli = Boolean(o && o.authenticated);
    if (o) ipucu(girisli);
    durumYaz(girisli);
    if (girisli) { hesapDugmesi(o.user); mesajKisayolu(o); kuponKarsila(o.coupon); }
    document.dispatchEvent(new CustomEvent("bendevar:oturum", { detail: o }));
  });

  /* Kişiye özel kupon karşılaması: yalnız sunucu henüz karşılanmamış bir kupon bildirirse yüklenir.
     Ödeme, kiralama ve kupon ekranında araya girmez; ekip ekranlarında hiç çıkmaz. */
  function kuponKarsila(kupon) {
    if (!kupon || oturumSayfasi || /yonetim|crm|odeme|kiralama/.test(location.pathname) || location.hash === "#kampanyalar") return;
    ["css/kampanya-kart.css", "css/v2-kampanya.css"].forEach(function (y) {
      if (document.querySelector('link[href="' + y + '"]')) return;
      const l = document.createElement("link"); l.rel = "stylesheet"; l.href = y; document.head.append(l);
    });
    window.BVKuponKarsila = kupon;
    yukle("js/bv-api.js", window.BV).then(function () { return yukle("js/kampanya-kart.js", window.BVKampanya); })
      .then(function () { return yukle("js/kampanya-karsilama.js"); }).catch(function () { /* karşılama olmadan da kupon hesapta durur */ });
  }

  function hesapDugmesi(u) {
    document.querySelectorAll("[data-hesap-dugme]").forEach(function (d) {
      const y = document.createElement("span");
      y.className = "v2-hesap-yuz";
      y.setAttribute("aria-hidden", "true");
      const harf = (u.displayName || "?").split(" ").filter(function (k) { return /^\p{L}/u.test(k); }).slice(0, 2).map(function (k) { return k[0].toLocaleUpperCase("tr"); }).join("") || "?";
      if (u.avatar) { const i = document.createElement("img"); i.src = u.avatar; i.alt = ""; i.width = i.height = 28; i.addEventListener("error", function () { y.textContent = harf; }); y.append(i); }
      else y.textContent = harf;
      d.prepend(y);
    });
  }

  /* Giriş yapmış kullanıcıda başlığa ve menüye "Mesajlar" eklenir; okunmamış sayısı rozetle görünür.
     Tıklayınca açılır kapanır sohbet penceresi gelir (js/sohbet.js); JS yüklenemezse mesajlar.html açılır. */
  function mesajKisayolu(o) {
    const hesap = document.querySelector(".v2-baslik__araclar .v2-arac--hesap");
    if (!hesap || /yonetim|crm/.test(location.pathname)) return;
    const burada = buDosya === "mesajlar.html";
    const a = document.createElement("a");
    a.className = "v2-arac v2-arac--mesaj"; a.href = "mesajlar.html"; a.dataset.sohbetAc = "";
    if (burada) a.setAttribute("aria-current", "page");
    a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3.5 6.5h17v11h-17z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M4 7l8 6 8-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg><span>Mesajlar</span>';
    hesap.before(a);
    const ml = document.querySelector(".v2-cekmece__liste");
    const bag = [a];
    if (ml) {
      const li = document.createElement("li"), m = document.createElement("a");
      m.href = "mesajlar.html"; m.textContent = "Mesajlar";
      li.append(m); ml.insertBefore(li, ml.children[2] || null); bag.push(m);
    }
    function rozet(el, n) {
      let r = el.querySelector(".v2-mesaj-rozet");
      el.setAttribute("aria-label", "Mesajlar" + (n ? ", " + n + " okunmamış" : ""));
      if (!n) { if (r) r.remove(); return; }
      if (!r) { r = document.createElement("span"); r.className = "v2-mesaj-rozet"; r.setAttribute("aria-hidden", "true"); el.append(r); }
      r.textContent = n > 99 ? "99+" : String(n);
    }
    function say() {
      fetch("/api/conversations", { credentials: "same-origin", headers: { accept: "application/json" } })
        .then(function (y) { return y.ok ? y.json() : null; })
        .then(function (v) {
          if (!v) return;
          const n = v.conversations.reduce(function (t, c) { return t + (c.unread || 0); }, 0);
          bag.forEach(function (b) { rozet(b, n); });
        }).catch(function () { /* rozet olmadan da çalışır */ });
    }
    say();
    document.addEventListener("visibilitychange", function () { if (!document.hidden) say(); });
    document.addEventListener("bendevar:okundu", say);
    if (burada) return;
    a.setAttribute("aria-expanded", "false");
    /* Sitedeki bütün "Mesajlar" ve "Mesaj yaz" bağlantıları aynı pencereyi açar. */
    document.addEventListener("click", function (olay) {
      const b = olay.target.closest && olay.target.closest('a[href*="mesajlar.html"]');
      if (!b || olay.defaultPrevented || olay.button || olay.ctrlKey || olay.metaKey || olay.shiftKey || olay.altKey || b.target === "_blank") return;
      const u = new URL(b.href, location.href);
      if (u.origin !== location.origin || u.pathname.split("/").pop() !== "mesajlar.html") return;
      olay.preventDefault();
      a.setAttribute("aria-busy", "true");
      const cekmece = b.closest("dialog[open]");
      if (cekmece) cekmece.close();
      yukle("js/bv-api.js", window.BV).then(function () { return yukle("js/sohbet.js", window.BVSohbet); })
        .then(function () { return b === a ? window.BVSohbet.degistir(a) : window.BVSohbet.ac(cekmece ? a : b, u.search); })
        .catch(function () { location.assign(b.href); })
        .finally(function () { a.removeAttribute("aria-busy"); });
    });
    a.addEventListener("pointerenter", function () { yukle("js/bv-api.js", window.BV).then(function () { return yukle("js/sohbet.js", window.BVSohbet); }).catch(function () {}); }, { once: true });
  }

  /* ---------- 2. Giriş penceresi ---------- */
  const betikler = new Map();
  function yukle(src, varMi) {
    if (varMi) return Promise.resolve();
    if (!betikler.has(src)) {
      betikler.set(src, new Promise(function (tamam, red) {
        const s = document.createElement("script");
        s.src = src; s.onload = tamam;
        s.onerror = function () { betikler.delete(src); s.remove(); red(new Error(src)); };
        document.head.append(s);
      }));
    }
    return betikler.get(src);
  }

  const parcalar = new Map(); // dosya → <section data-oturum-icerik>
  function parca(dosya) {
    if (!parcalar.has(dosya)) {
      parcalar.set(dosya, fetch(dosya, { credentials: "same-origin" }).then(function (y) {
        if (!y.ok) throw new Error(String(y.status));
        return y.text();
      }).then(function (t) {
        const s = new DOMParser().parseFromString(t, "text/html").querySelector("[data-oturum-icerik]");
        if (!s) throw new Error("içerik yok");
        const h1 = s.querySelector("h1"), h2 = document.createElement("h2");
        h2.append.apply(h2, Array.from(h1.childNodes));
        h2.id = "oturum-baslik"; h2.className = h1.className; h2.tabIndex = -1;
        h1.replaceWith(h2);
        s.removeAttribute("aria-labelledby");
        return s;
      }).catch(function (e) { parcalar.delete(dosya); throw e; }));
    }
    return parcalar.get(dosya);
  }
  /** Üzerine gelince hazırla: basınca pencere beklemeden dolar. */
  function hazirla() {
    parca("giris.html").catch(function () { /* basınca sayfa açılır */ });
    yukle("js/bv-api.js", window.BV).then(function () { return yukle("js/giris.js", window.BVGiris); }).catch(function () {});
  }

  let p = null, donus = "";
  function kur() {
    const k = document.createElement("div");
    k.innerHTML = '<dialog class="op-pencere" closedby="any" aria-labelledby="oturum-baslik" data-oturum-pencere>' +
      '<button class="v2-panel__kapat op__kapat" type="button" aria-label="Kapat" data-oturum-kapat><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>' +
      '<div class="op-pencere__ic" data-oturum-govde></div></dialog>';
    const d = k.firstChild;
    document.body.append(d);
    p = { pencere: d, govde: d.querySelector("[data-oturum-govde]") };
    d.querySelector("[data-oturum-kapat]").addEventListener("click", function () { d.close(); });
    if (!("closedBy" in HTMLDialogElement.prototype)) d.addEventListener("click", function (o) { if (o.target === d) d.close(); });
    d.addEventListener("close", function () { p.govde.replaceChildren(); }); // yazılan parola sayfada kalmasın
  }

  /** Girişten sonra: aynı sayfadaysak yenilenir, değilse o sayfaya gidilir. */
  function bitir(adres) {
    ipucu(true);
    const u = new URL(adres, location.href);
    if (u.pathname === location.pathname && u.search === location.search) {
      if (u.hash !== location.hash) history.replaceState(history.state, "", u.href);
      location.reload();
    } else location.assign(u.href);
  }

  async function goster(ekran, ek) {
    const dosya = ekran + ".html";
    const kaynak = await parca(dosya);
    await yukle("js/bv-api.js", window.BV);
    if (ekran === "giris") await yukle("js/giris.js", window.BVGiris);
    else { await yukle("js/yasal.js", window.BVKvkkOnay); await yukle("js/kayit.js", window.BVKayit); }
    if (!p) kur();
    const icerik = document.importNode(kaynak, true);
    p.govde.replaceChildren(icerik);
    if (!p.pencere.open) p.pencere.showModal();
    else if (icerik.animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      icerik.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: "cubic-bezier(0.23,1,0.32,1)" });
    }
    p.pencere.scrollTop = 0;
    const secenek = Object.assign({ pencere: true, donus: donus, bitti: bitir, gec: function (e, x) { goster(e, x).catch(function () { location.assign(e + ".html"); }); } }, ek);
    if (ekran === "giris") window.BVGiris(icerik, secenek);
    else window.BVKayit(icerik, secenek);
    // Dokunmatikte klavye kendiliğinden açılmasın; farede ilk alan hazır olsun
    const ilk = matchMedia("(pointer: fine)").matches && icerik.querySelector("input:not([disabled]):not([type=hidden])");
    (ilk || p.pencere.querySelector("#oturum-baslik")).focus({ preventScroll: true });
  }

  function ac(o) {
    const s = o || {};
    const ekran = s.ekran || "giris";
    donus = s.donus || buDosya + location.search + location.hash;
    const adres = ekran + ".html?donus=" + encodeURIComponent(donus);
    if (oturumSayfasi || !window.HTMLDialogElement || !window.DOMParser) { location.assign(adres); return; }
    goster(ekran).catch(function () { location.assign(adres); });
  }

  if (!oturumSayfasi) {
    document.addEventListener("click", function (olay) {
      const a = olay.target.closest && olay.target.closest("a[href]");
      if (!a || olay.defaultPrevented || olay.button || olay.ctrlKey || olay.metaKey || olay.shiftKey || olay.altKey || a.target === "_blank") return;
      const u = new URL(a.href, location.href);
      const ekran = u.origin === location.origin && EKRAN[u.pathname.split("/").pop()];
      if (!ekran || !window.HTMLDialogElement) return;
      olay.preventDefault();
      if (p && p.pencere.contains(a)) { goster(ekran, { ilk: u.hash.slice(1) }).catch(function () { location.assign(a.href); }); return; }
      ac({ ekran: ekran, donus: u.searchParams.get("donus") || undefined });
    });
    document.addEventListener("pointerover", function (o) {
      if (o.target.closest && o.target.closest("a[href*='giris.html'], [data-oturum-hazirla]")) hazirla();
    }, { passive: true });
  }

  window.BVOturum = { sor: sor, ac: ac };
})();
