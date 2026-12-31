/* =====================================================================
   BendeVar 2.0 — Hesabım, kiralayan bağlamı (hesap.js) · P07 + P10
   ---------------------------------------------------------------------
   Bölümler adres çubuğundaki #bölüm ile açılır (geri/ileri çalışır).
   Veri: /api/me, /api/me/profile, /api/me/favorites + /api/listings?ids=,
   /api/me/rentals, /api/me/notifications. Ayarlar bölümü: js/hesap-ayarlar.js.
   P10: /api/conversations (mesaj özeti; tam ekran mesajlar.html),
   /api/me/reviews (bekleyen, hakkımda, yazdıklarım).
   ===================================================================== */
(function () {
  "use strict";

  const BV = window.BV;
  const kok = document.querySelector("[data-calisma]");
  if (!BV || !kok) return;
  const el = BV.el;
  const BVE = window.BVE;

  /* ---------- Bölüm gezintisi (hesap ve panel aynı düzeni kullanır) ---------- */
  const bolumler = Array.from(document.querySelectorAll("[data-bolum]"));
  const baglar = Array.from(document.querySelectorAll("[data-bolum-bag]"));
  const yukleyiciler = {};
  const yuklendi = {};

  function bolumAc(adres, odakla) {
    let [id, alt] = adres.split("/"); // #ayarlar/guvenlik: bölüm / kategori
    if (!bolumler.some(function (b) { return b.id === id; })) id = bolumler[0].id;
    bolumler.forEach(function (b) {
      const acilan = b.id === id && b.hidden;
      b.hidden = b.id !== id;
      if (acilan && odakla && !BVE.azalt() && b.animate) b.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: "cubic-bezier(0.23,1,0.32,1)" });
    });
    baglar.forEach(function (a) {
      if (a.getAttribute("data-bolum-bag") === id) {
        a.setAttribute("aria-current", "true");
        // Dar ekranda bölümler yatay şerittir: etkin bölüm görünür kalsın (sayfa dikey kaymaz)
        const serit = a.closest(".v2-bolumler");
        if (serit && serit.scrollWidth > serit.clientWidth) serit.scrollLeft = a.offsetLeft - (serit.clientWidth - a.offsetWidth) / 2;
      }
      else a.removeAttribute("aria-current");
    });
    if (id === "bildirimler" && yuklendi[id]) yukleyiciler[id](); // yeniden açılınca güncel liste
    if (yukleyiciler[id] && !yuklendi[id]) {
      yuklendi[id] = true;
      yukleyiciler[id]();
    }
    if (id === "ayarlar" && window.BVAyarlar) window.BVAyarlar.git(alt || "", odakla); // başlığa odağı kendisi verir
    else if (odakla) document.getElementById(id).focus({ preventScroll: false });
  }
  window.addEventListener("hashchange", function () { bolumAc(location.hash.slice(1), true); });

  /* ---------- Başlangıç ---------- */
  BV.oturum().then(async function (o) {
    if (!o) { document.querySelector("[data-api-yok]").hidden = false; return; }
    if (!o.authenticated) {
      const g = document.querySelector("[data-giris-gerek]");
      g.hidden = false;
      g.querySelector("[data-giris-bag]").href = "giris.html?donus=" + encodeURIComponent("hesap.html" + location.hash);
      return;
    }
    if (!location.hash) {
      try {
        const ayar = (await BV.get("/api/me/settings")).settings;
        if (ayar.defaultMode === "owner") { location.replace("panel.html"); return; }
      } catch (e) { /* tercih okunamazsa kiralayan yüzü açılır */ }
    }
    kok.hidden = false;
    document.querySelector("[data-karsilama]").textContent = "Merhaba " + o.user.displayName + ". Kiraladıkların, favorilerin ve hesap ayarların burada.";
    bolumAc(location.hash.slice(1) || "profil", false);
    bildirimler.guncelle();
    mesajSayaci();
  });

  // Sayaçlar canlı kalsın: sekmeye dönünce ve bağlantı gelince; açıkken dakikada bir
  function sayaclar() { if (!kok.hidden && document.visibilityState === "visible") { bildirimler.guncelle(); mesajSayaci(); } }
  document.addEventListener("visibilitychange", sayaclar);
  document.addEventListener("bendevar:cevrimici", sayaclar);
  setInterval(sayaclar, 60000);

  // Bağlam geçişi: tercih hesapta saklanır; "Hesabım" bir sonraki açılışta son kullanılan yüzü açar
  BV.baglamBagla();

  function bos(baslik, metin, bag, cizim) {
    return el("div", { class: "v2-bos" }, window.BVKapi ? window.BVKapi.cizim(cizim || "raf") : null, el("h3", null, baslik), el("p", null, metin), bag || null);
  }
  function hataKutusu(kap, hata, tekrar) {
    kap.replaceChildren(el("div", { class: "v2-bos" },
      el("p", { class: "v2-durum v2-durum--hata" }, hata.message),
      el("button", { class: "v2-mini", type: "button", onclick: tekrar }, "Yeniden dene")));
  }
  function formHata(form, hata) {
    const kutu = form.querySelector("[data-hata-kutu]");
    const ilk = BV.alanHatalari(form, hata.fields || {});
    if (ilk) { if (kutu) kutu.hidden = true; ilk.focus(); return; }
    if (kutu) { kutu.textContent = hata.message; kutu.hidden = false; kutu.focus(); }
  }

  /* =========================== Profil =========================== */
  const profilForm = document.querySelector("[data-profil-form]");
  yukleyiciler.profil = async function () {
    try {
      const r = await BV.get("/api/me");
      profilForm.querySelector("[data-profil-eposta]").textContent =
        "E-posta: " + r.user.email + " · Üyelik: " + BV.gun(r.user.createdAt);
      ["displayName", "bio", "city", "district", "neighborhood"].forEach(function (a) {
        profilForm.elements[a].value = r.profile[a] || "";
      });
      const ka = document.querySelector("[data-kullanici-adi]");
      if (ka) ka.value = r.user.email;
      avatarGoster(r.profile);
      kartAd.textContent = r.profile.displayName || "";
      ozetYukle();
    } catch (hata) {
      profilForm.querySelector("[data-durum]").textContent = hata.message;
    }
  };

  /* ---------- Profil kartı, fotoğraf ve sadakat puanı (2026-12-22) ---------- */
  const kart = document.querySelector("[data-profil-kart]");
  const kartAd = kart.querySelector("[data-kart-ad]");
  const avatarImg = kart.querySelector("[data-avatar]");
  const avatarBos = kart.querySelector("[data-avatar-bos]");
  const avatarSil = kart.querySelector("[data-avatar-sil]");
  const avatarDurum = kart.querySelector("[data-avatar-durum]");
  function avatarGoster(profil) {
    const ad = (profil && profil.displayName) || "";
    avatarBos.textContent = ad.split(" ").filter(function (k) { return /^\p{L}/u.test(k); }).slice(0, 2).map(function (k) { return k[0].toLocaleUpperCase("tr"); }).join("");
    if (profil && profil.avatar) { avatarImg.src = profil.avatar; avatarImg.hidden = false; avatarBos.hidden = true; avatarSil.hidden = false; }
    else { avatarImg.removeAttribute("src"); avatarImg.hidden = true; avatarBos.hidden = false; avatarSil.hidden = true; }
  }
  async function ozetYukle() {
    try {
      const o = await BV.get("/api/me/summary");
      const s = o.loyalty;
      kart.querySelector("[data-kart-seviye]").textContent = s.level;
      kart.querySelector("[data-kart-meta]").textContent =
        "Üyelik: " + BV.gun(o.memberSince) + " · " + (o.emailVerified ? "E-posta doğrulandı" : "E-posta doğrulanmadı") +
        " · " + o.reviewsReceived + " değerlendirme";
      const sad = document.querySelector("[data-sadakat]");
      // Bu sekmede son görülen puan: yalnız puan değiştiyse eskisinden yenisine sayar
      let onceki = s.points;
      try { const x = sessionStorage.getItem("bendevar-puan"); if (x !== null) onceki = Number(x); sessionStorage.setItem("bendevar-puan", String(s.points)); } catch (e) { /* özel mod */ }
      BVE.say(sad.querySelector("[data-puan]"), s.points, null, onceki);
      const cubuk = sad.querySelector("[data-puan-cubuk]");
      const hedef = s.points + s.pointsToNext;
      cubuk.max = s.nextLevel ? hedef : Math.max(1, s.points);
      BVE.gorununce(cubuk, function () { BVE.say(cubuk, s.points, function (n) { cubuk.value = n; return Math.round(n) + " puan"; }, 0); });
      sadakatAyrinti(sad, s);
      sad.querySelector("[data-puan-sonraki]").textContent = s.nextLevel
        ? s.nextLevel + " seviyesine " + s.pointsToNext + " puan kaldı."
        : "En üst seviyedesin.";
      ["completedAsRenter", "completedAsOwner", "publishedListings"].forEach(function (k) { sad.querySelector('[data-ist="' + k + '"]').textContent = String(o[k]); });
      sad.querySelector('[data-ist="averageRating"]').textContent = o.averageRating == null ? "–" : String(o.averageRating).replace(".", ",") + " / 5";
      sad.querySelector("[data-puan-kural]").textContent =
        "Tamamlanan her kiralama " + s.rules.completedRental + ", yazdığın her değerlendirme " + s.rules.review +
        " puan kazandırır. Puanlar seviyeni gösterir; ödeme ya da komisyonu değiştirmez.";
    } catch (hata) {
      kart.querySelector("[data-kart-meta]").textContent = hata.message;
    }
  }
  /** Seviyeler (rozet), sıradaki eşik ve puanın hangi kayıttan geldiği. Hepsi sunucunun hesabından. */
  function sadakatAyrinti(sad, s) {
    sad.querySelectorAll(".bve-seviyeler, .bve-puan-gecmis").forEach(function (n) { n.remove(); });
    const seviye = el("ol", { class: "bve-seviyeler", "aria-label": "Seviyeler" }, ...s.levels.map(function (v) {
      const tamam = s.points >= v.from;
      return el("li", { "data-durum": v.name === s.level ? "simdi" : tamam ? "tamam" : "sonra", "aria-current": v.name === s.level ? "step" : null },
        el("span", { class: "bve-seviyeler__rozet", "aria-hidden": "true" }, tamam ? BVE.svg(BVE.IKON.basari, { "stroke-width": "2.4" }) : null),
        el("strong", null, v.name), el("span", null, v.from ? v.from + " puandan itibaren" : "Üyelikle başlar"));
    }));
    sad.querySelector("[data-puan-sonraki]").after(seviye);
    const g = s.history;
    const kutu = el("details", { class: "bve-puan-gecmis" }, el("summary", null, "Puan geçmişin"),
      g.length ? el("ul", null, ...g.map(function (x) {
        return el("li", null, el("span", null,
          x.type === "review" ? "Değerlendirme yazdın" : x.role === "renter" ? "Kiralamayı tamamladın" : "Kiraya verdin",
          " · ", el("a", { href: "kiralama.html?id=" + x.rentalId }, x.listingTitle)),
          el("span", { class: "bve-puan-gecmis__tarih" }, BV.gun(x.at)), el("strong", null, "+" + x.points));
      })) : el("p", { class: "v2-alan__ipucu" }, "Henüz puan kazandıran bir işlemin yok. İlk kiralaman tamamlanınca burada görünür."),
      g.length === 20 ? el("p", { class: "v2-alan__ipucu" }, "Son 20 kayıt gösteriliyor.") : null);
    sad.querySelector("[data-puan-kural]").after(kutu);
  }

  /** Kare kırpma: sürükle, yakınlaştır; ok tuşlarıyla da kaydırılır. Seçilen alan 640 piksel kare olarak gönderilir. */
  function kirp(dosya) {
    return createImageBitmap(dosya, { imageOrientation: "from-image" }).then(function (resim) {
      return new Promise(function (tamam) {
        const B = 640, tuval = el("canvas", { class: "bve-kirpma__tuval", width: B, height: B, tabindex: "0", role: "img", "aria-label": "Fotoğraf önizlemesi. Ok tuşlarıyla kaydır." });
        const c = tuval.getContext("2d");
        const enAz = B / Math.min(resim.width, resim.height);
        let olcek = enAz, x = resim.width / 2, y = resim.height / 2, sonuc = null, tut = null;
        function ciz() {
          const yari = B / 2 / olcek;
          x = Math.min(resim.width - yari, Math.max(yari, x));
          y = Math.min(resim.height - yari, Math.max(yari, y));
          c.fillStyle = "#fff";
          c.fillRect(0, 0, B, B);
          c.drawImage(resim, x - yari, y - yari, yari * 2, yari * 2, 0, 0, B, B);
        }
        const yakin = el("input", { type: "range", id: "kirp-yakin", min: 1, max: 3, step: 0.01, value: 1 });
        yakin.addEventListener("input", function () { olcek = enAz * Number(yakin.value); ciz(); });
        tuval.addEventListener("pointerdown", function (o) { tut = { x: o.clientX, y: o.clientY }; tuval.setPointerCapture(o.pointerId); });
        tuval.addEventListener("pointermove", function (o) {
          if (!tut) return;
          const oran = B / tuval.clientWidth / olcek;
          x -= (o.clientX - tut.x) * oran; y -= (o.clientY - tut.y) * oran;
          tut = { x: o.clientX, y: o.clientY };
          ciz();
        });
        ["pointerup", "pointercancel"].forEach(function (t) { tuval.addEventListener(t, function () { tut = null; }); });
        tuval.addEventListener("keydown", function (o) {
          const a = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[o.key];
          if (!a) return;
          o.preventDefault(); x += a[0] * 24 / olcek; y += a[1] * 24 / olcek; ciz();
        });
        const vazgec = el("button", { class: "v2-dugme v2-dugme--ikincil", type: "button" }, "Vazgeç");
        const kullan = el("button", { class: "v2-dugme", type: "button" }, "Bu haliyle kullan");
        const d = el("dialog", { class: "v2-onay-pencere bve-kirpma", "aria-labelledby": "kirp-baslik" },
          el("div", { class: "v2-onay-pencere__ic" }, el("h2", { id: "kirp-baslik" }, "Fotoğrafını ayarla"), tuval,
            el("div", { class: "v2-alan" }, el("label", { for: "kirp-yakin" }, "Yakınlaştır"), yakin),
            el("div", { class: "v2-form__gonder" }, kullan, vazgec)));
        vazgec.addEventListener("click", function () { d.close(); });
        kullan.addEventListener("click", function () { tuval.toBlob(function (b) { sonuc = b; d.close(); }, "image/jpeg", 0.9); });
        d.addEventListener("close", function () { resim.close(); setTimeout(function () { d.remove(); }, 300); tamam(sonuc); });
        document.body.append(d);
        ciz();
        d.showModal();
        tuval.focus();
      });
    });
  }
  kart.querySelector("[data-avatar-sec]").addEventListener("change", async function (o) {
    const girdi = o.currentTarget;
    const dosya = girdi.files && girdi.files[0];
    if (!dosya) return;
    if (dosya.size > 10 * 1024 * 1024) { avatarDurum.textContent = "Fotoğraf en çok 10 MB olabilir."; girdi.value = ""; return; }
    let kirpik = dosya;
    if (window.createImageBitmap) {
      try { kirpik = await kirp(dosya); } catch (e) { avatarDurum.textContent = "Bu dosya açılamadı. JPEG, PNG ya da WebP seç."; girdi.value = ""; return; }
      if (!kirpik) { girdi.value = ""; return; } // vazgeçildi
    }
    const fd = new FormData();
    fd.append("dosya", kirpik, "profil.jpg");
    girdi.disabled = true;
    avatarDurum.textContent = "Fotoğraf yükleniyor…";
    try {
      const r = await BV.yukle("/api/me/avatar", fd, function (p) { avatarDurum.textContent = p < 1 ? "Fotoğraf yükleniyor… %" + Math.round(p * 100) : "Fotoğraf işleniyor…"; });
      avatarGoster(r.profile);
      avatarDurum.textContent = "";
      BVE.bildir("Profil fotoğrafın güncellendi.", { tur: "basari" });
    } catch (h) {
      avatarDurum.textContent = h.message;
    } finally {
      girdi.disabled = false;
      girdi.value = "";
    }
  });
  avatarSil.addEventListener("click", async function () {
    avatarSil.disabled = true;
    try {
      await BV.del("/api/me/avatar");
      avatarGoster({ displayName: kartAd.textContent, avatar: null });
      avatarDurum.textContent = "Profil fotoğrafın kaldırıldı.";
    } catch (h) {
      avatarDurum.textContent = h.message;
    } finally {
      avatarSil.disabled = false;
    }
  });
  const profilIzle = BVE.degisiklikIzle(profilForm);
  profilForm.addEventListener("submit", async function (olay) {
    olay.preventDefault();
    const durum = profilForm.querySelector("[data-durum]");
    const govde = {};
    ["displayName", "bio", "city", "district", "neighborhood"].forEach(function (a) { govde[a] = profilForm.elements[a].value; });
    if (govde.displayName.trim().length < 2) return formHata(profilForm, { fields: { displayName: "Adını yaz (en az 2 karakter)." } });
    BV.alanHatalari(profilForm, {});
    durum.textContent = "";
    const kaydet = profilForm.querySelector("[data-gonder]");
    BVE.bekle(kaydet, "Kaydediliyor…");
    try {
      await BV.patch("/api/me/profile", govde);
      profilIzle.temiz();
      kartAd.textContent = govde.displayName.trim();
      if (avatarImg.hidden) avatarGoster({ displayName: govde.displayName.trim(), avatar: null });
      BVE.tamam(kaydet, "Kaydedildi");
      durum.textContent = "Profilin kaydedildi.";
    } catch (hata) {
      BVE.birak(kaydet);
      durum.textContent = "";
      formHata(profilForm, hata);
    }
  });

  /* =========================== Favoriler =========================== */
  const favKap = document.querySelector("[data-favoriler]");
  if (favKap && window.BVKart) window.BVKart.bagla(favKap);
  /** Bütün favoriler (50'lik parçalar ve sonuç sayfalarıyla); kaldırılmış ilanlar ayrı bölümde durur. */
  async function favoriIlanlari(ids) {
    const hepsi = new Map();
    for (let i = 0; i < ids.length; i += 50) {
      const yol = "/api/listings?ids=" + ids.slice(i, i + 50).join(",");
      const ilk = await BV.get(yol);
      const gerisi = [];
      for (let s = 2; s <= ilk.pageCount; s++) gerisi.push(BV.get(yol + "&page=" + s));
      [ilk].concat(await Promise.all(gerisi)).forEach(function (r) { r.items.forEach(function (x) { hepsi.set(x.id, x); }); });
    }
    return ids.map(function (id) { return hepsi.get(id); }).filter(Boolean);
  }
  let kapaliNo = 0;
  yukleyiciler.favoriler = async function favoriYukle() {
    const no = ++kapaliNo;
    try {
      const f = await Promise.all([BV.get("/api/me/favorites"), BV.get("/api/me/favorites/kapali").catch(function () { return { items: [], alinamadi: true }; })]);
      const ilanlar = await favoriIlanlari(f[0].listingIds), kapali = f[1].items;
      if (no !== kapaliNo) return;
      if (!ilanlar.length && !kapali.length) {
        favKap.replaceChildren(bos("Henüz favorin yok", "Beğendiğin ilanların kalp düğmesine dokun; burada toplanır.",
          el("a", { class: "v2-dugme v2-dugme--ikincil", href: "urunler.html" }, "Eşyaları keşfet")));
        return;
      }
      const liste = el("ul", { class: "v2-sonuc-liste v2-favoriler" }, ...ilanlar.map(function (x, sira) {
        const li = window.BVKart.olustur(x, { sira: sira, favori: true });
        li.dataset.fav = x.id;
        return li;
      }));
      liste.addEventListener("click", function (o) { // ilan sayfası ilk karede başlığı ve fotoğrafı bilsin
        const a = o.target.closest(".v2-kart__ac"), x = a && ilanlar.find(function (y) { return String(y.id) === a.closest("[data-ilan]").dataset.ilan; });
        if (x && x.image && window.BVGecis) window.BVGecis.yaz(window.BVGecis.KART, { id: x.id, baslik: x.title, yer: x.area.label + ", " + x.area.city, kategori: x.category.name, src: x.image.src, alt: x.image.alt });
      });
      favKap.replaceChildren(
        el("p", { class: "v2-adim__giris" }, ilanlar.length ? ilanlar.length + " eşya. Fiyat ve müsaitlik günceldir." + (f[1].alinamadi ? " Yayından kalkan favorilerin şu an alınamadı." : "") : "Favorilerindeki ilanların hiçbiri şu an yayında değil."),
        liste, kapali.length ? kapaliBolum(kapali) : "");
    } catch (hata) {
      if (no === kapaliNo) hataKutusu(favKap, hata, yukleyiciler.favoriler);
    }
  };
  function kapaliBolum(kapali) {
    return el("section", { class: "v2-fav-kapali", "aria-labelledby": "fav-kapali-baslik" },
      el("h3", { id: "fav-kapali-baslik" }, "Yayında olmayanlar"),
      el("ul", { class: "v2-satirlar" }, ...kapali.map(function (x) {
        const durum = el("p", { class: "v2-durum", role: "status" });
        const li = el("li", { class: "v2-ilan-satir v2-ilan-satir--metin" },
          el("div", { class: "v2-ilan-satir__govde" }, el("h4", null, x.title),
            el("p", { class: "v2-ilan-satir__meta" }, x.paused ? "Sahibi ilanı duraklattı. Yeniden yayına alınırsa yukarıdaki listeye döner." : "Bu ilan artık yayında değil."), durum),
          el("div", { class: "v2-ilan-satir__eylem" },
            el("a", { class: "v2-mini", href: "urunler.html?q=" + encodeURIComponent(x.title), "aria-label": "Benzerlerini ara: " + x.title }, "Benzerlerini ara"),
            el("button", { class: "v2-mini", type: "button", "aria-label": x.title + " listeden çıkar", onclick: async function (o) {
              const d = o.currentTarget;
              d.disabled = true;
              try {
                await BV.del("/api/me/favorites/" + x.id);
                li.remove();
                BVE.bildir("Listeden çıkarıldı: " + x.title);
                document.getElementById("favoriler").focus();
                if (!favKap.querySelector("li")) yukleyiciler.favoriler();
                else if (!favKap.querySelector(".v2-fav-kapali li")) favKap.querySelector(".v2-fav-kapali").remove();
              } catch (h) { durum.textContent = h.message; d.disabled = false; }
            } }, "Listeden çıkar")));
        return li;
      })));
  }

  /* Çıkarılan kart solarak ayrılır, kalanlar yerine kayar; "Geri al" ya da başka sekmede ekleme listeyi yeniden kurar. */
  document.addEventListener("bendevar:favori", function (o) {
    if (!yuklendi.favoriler) return;
    const kart = favKap.querySelector('[data-fav="' + o.detail.id + '"]');
    if (o.detail.ekli) { if (!kart || kart.dataset.gidiyor) setTimeout(yukleyiciler.favoriler, 350); return; }
    if (!kart || kart.dataset.gidiyor) return;
    kart.dataset.gidiyor = "1";
    const sil = function () {
      if (!kart.isConnected) return;
      const komsu = kart.nextElementSibling || kart.previousElementSibling, odakta = kart.contains(document.activeElement);
      const kalan = Array.from(kart.parentNode.children).filter(function (x) { return x !== kart; });
      const once = kalan.map(function (x) { return x.getBoundingClientRect(); });
      kart.remove();
      if (odakta) (komsu ? komsu.querySelector("[data-favori]") : document.getElementById("favoriler")).focus({ preventScroll: true });
      if (!komsu) { yukleyiciler.favoriler(); return; }
      const p = favKap.querySelector(".v2-adim__giris");
      if (p) p.textContent = kalan.length + " eşya. Fiyat ve müsaitlik günceldir.";
      if (BVE.azalt() || !kart.animate) return;
      kalan.forEach(function (x, i) {
        const r = x.getBoundingClientRect(), dx = once[i].left - r.left, dy = once[i].top - r.top;
        if (Math.abs(dx) + Math.abs(dy) > 2) x.animate([{ transform: "translate(" + dx + "px," + dy + "px)" }, { transform: "none" }], { duration: 280, easing: "cubic-bezier(0.77,0,0.175,1)" });
      });
    };
    if (BVE.azalt() || !kart.animate) { sil(); return; }
    kart.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(0.96)" }], { duration: 180, easing: "cubic-bezier(0.23,1,0.32,1)", fill: "forwards" }).finished.then(sil, sil);
  });

  /* =========================== Talep adımları =========================== */
  const saatBicim = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });
  /** Sunucunun kendi yazdığı "Kiracı iptal etti." gibi cümleler gerekçe diye yinelenmez. */
  function gerekce(k) {
    const g = k.statusReason;
    return !g || /^Kiracı (talebi geri çekti|iptal etti)\.$/.test(g) ? "" : " · Gerekçe: " + g;
  }
  function siradakiAdim(k) {
    switch (k.status) {
      case "pending": return "Eşya sahibinin yanıtı bekleniyor · son yanıt " + saatBicim.format(new Date(k.responseDueAt));
      case "approved": return "Ödemeni bekliyor · günler " + saatBicim.format(new Date(k.holdExpiresAt)) + " saatine kadar tutuluyor";
      case "confirmed": return "Teslim günü " + BV.gun(k.start);
      case "in_progress": return "İade günü " + BV.gun(k.end);
      case "cancelled": return (k.cancelledBy === "owner" ? "Eşya sahibi iptal etti" : k.cancelledBy === "renter" ? "Kiracı iptal etti" : "İptal edildi") + gerekce(k);
      case "rejected": return "Eşya sahibi talebi reddetti" + gerekce(k);
      default: return k.statusReason || "";
    }
  }
  // Yalnız kiracıyı bekleyen adım birincil düğme olur; iptal, kanıt gibi isteğe bağlı eylemler sayılmaz.
  // İade, iade günü gelmeden (eşya sahibi erken onaylamadıysa) bekleyen adım sayılmaz.
  function eylemAdi(k) {
    const a = k.actions;
    if (a.indexOf("pay") !== -1) return "Ödemeye geç";
    if (a.indexOf("payDeposit") !== -1) return "Depozitoyu bloke et";
    if (a.indexOf("respondClaim") !== -1) return "Kesinti teklifini yanıtla";
    if (a.indexOf("confirmHandover") !== -1) return "Teslimi onayla";
    if (a.indexOf("confirmReturn") !== -1 && (BV.bugun() >= k.end || k.returnOwnerConfirmed)) return "İadeyi onayla";
    return null;
  }
  /** Ödeme adımları doğrudan ödeme ekranına; diğerleri kiralama ayrıntısına gider. */
  function eylemBagi(k, ayrinti) {
    if (k.actions.indexOf("pay") !== -1) return "odeme.html?kiralama=" + k.id;
    if (k.actions.indexOf("payDeposit") !== -1) return "odeme.html?kiralama=" + k.id + "&amac=depozito";
    return ayrinti;
  }
  /* =========================== Ödeme geçmişi =========================== */
  const odeKap = document.querySelector("[data-odemeler]");
  if (odeKap) {
    yukleyiciler.odemeler = async function odemeYukle() {
      try {
        const r = await BV.get("/api/me/rentals");
        const odenen = r.rentals.filter(function (k) { return k.paymentStatus && k.paymentStatus !== "unpaid"; });
        if (!odenen.length) {
          odeKap.replaceChildren(bos("Henüz ödeme yok", "Bir talebin onaylanıp ödemeyi tamamladığında burada görünür. Kart bilgisi BendeVar sayfalarında hiç istenmez."));
          return;
        }
        odeKap.replaceChildren(el("ul", { class: "v2-satirlar" }, ...odenen.map(function (k) {
          return el("li", { class: "v2-kutu" },
            el("p", null, el("strong", null, k.listing.title), " · " + BV.gun(k.start, true) + " – " + BV.gun(k.end, true)),
            el("p", { class: "v2-ilan-satir__meta" }, "Toplam " + BV.para(k.totalKurus) + " · " + k.paymentLabel +
              (k.depositKurus ? " · Depozito " + BV.para(k.depositKurus) + " (bloke, çekilmez)" : "")),
            el("p", { class: "v2-ilan-satir__meta" }, el("a", { href: "kiralama.html?id=" + k.id }, "Ödeme ve iade ayrıntısı")));
        })));
      } catch (hata) {
        hataKutusu(odeKap, hata, yukleyiciler.odemeler);
      }
    };
  }
  /* =========================== Kampanyalarım ve Kuponlarım ===========================
     Kuponlar, koşullar ve durumlar sunucudan gelir (/api/me/coupons). */
  const kampKap = document.querySelector("[data-kampanyalar]");
  if (kampKap) {
    yukleyiciler.kampanyalar = async function kampanyaYukle() {
      try {
        const r = await BV.get("/api/me/coupons");
        const grup = function (s) { return r.coupons.filter(function (k) { return k.status === s; }); };
        const bolum = function (baslik, icerik) { return el("section", null, el("h3", null, baslik), icerik); };
        const aktif = grup("active"), biten = grup("used"), gecen = grup("expired");
        const satirlar = function (l, metin) {
          return el("ul", { class: "v2-kuponlar__liste" }, ...l.map(function (k) {
            return el("li", { class: "v2-kuponlar__satir" }, el("p", null, el("strong", null, BV.para(k.amountKurus)), " · " + k.name), el("p", null, ...metin(k)));
          }));
        };
        kampKap.replaceChildren(el("div", { class: "v2-kuponlar" },
          bolum("Kullanabileceğin kuponlar", aktif.length ? el("ul", { class: "v2-kuponlar__liste" }, ...aktif.map(function (k) {
            return el("li", null, el("div", { class: "kpn-kap" }, BVKampanya.kupon({ theme: k.theme, name: k.name, headline: k.headline, message: k.message, amountKurus: k.amountKurus, minSpendKurus: k.minSpendKurus, code: k.code,
              sure: BVKampanya.kalan(k.expiresAt), baslik: "h4", eylem: k.usable ? el("a", { href: "urunler.html" }, "Eşyalara göz at") : k.rentalId ? el("a", { href: "odeme.html?kiralama=" + k.rentalId }, "Ödemeye dön") : null })),
              k.perk || k.note ? el("p", { class: "v2-kuponlar__ek" }, [k.note, k.perk].filter(Boolean).join(" ")) : null);
          })) : bos("Şu an kullanabileceğin kupon yok", "Sana özel bir kampanya başladığında kuponun burada görünür ve bildirim alırsın.")),
          r.suggestions.length ? bolum("Senin için seçtiklerimiz", el("ul", { class: "v2-kuponlar__oneri" }, ...r.suggestions.map(function (l) {
            return el("li", null, el("a", { href: "ilan.html?id=" + l.id }, l.image ? el("img", { src: l.image, alt: "", loading: "lazy", decoding: "async", width: 240, height: 180 }) : null, el("strong", null, l.title), el("span", null, "Günlük " + BV.para(l.dailyPriceKurus) + (l.district ? " · " + l.district : ""))));
          }))) : null,
          r.upcoming.length ? bolum("Yakında başlayacaklar", satirlar(r.upcoming, function (k) { return [BV.gun(k.start) + " günü başlar, " + BV.para(k.minSpendKurus) + " ve üzeri kiralamada"]; })) : null,
          biten.length ? bolum("Kullandıkların", satirlar(biten, function (k) { return [BVKampanya.gun(k.usedAt) + " günü kullandın", k.rentalId ? " · " : null, k.rentalId ? el("a", { href: "kiralama.html?id=" + k.rentalId }, "Kiralamayı gör") : null]; })) : null,
          gecen.length ? bolum("Süresi dolanlar", satirlar(gecen, function (k) { return [BVKampanya.gun(k.expiresAt) + " günü doldu"]; })) : null));
      } catch (hata) {
        hataKutusu(kampKap, hata, yukleyiciler.kampanyalar);
      }
    };
  }
  /* =========================== Taleplerim ===========================
     Giden: /api/me/rentals (kiracıyım). Gelen: /api/owner/requests (eşya sahibiyim).
     İki yön aynı satırı, süzgeci ve geçmişi kullanır; karar düğmeleri kiralama sayfasındadır. */
  const kirKap = document.querySelector("[data-kiralamalar]");
  const TALEP_SUZ = [["hepsi", "Tümü"], ["bekleyen", "Yanıt bekleyen"], ["suren", "Süren"], ["biten", "Biten"]];
  function talepGrubu(k) {
    if (k.status === "pending") return "bekleyen";
    return ["approved", "confirmed", "in_progress"].indexOf(k.status) !== -1 || k.disputeStatus === "open" ? "suren" : "biten";
  }
  function gelenAdim(k) {
    switch (k.status) {
      case "pending": return "Yanıtını bekliyor · son yanıt " + saatBicim.format(new Date(k.responseDueAt));
      case "approved": return "Onayladın · günler " + saatBicim.format(new Date(k.holdExpiresAt)) + " saatine kadar tutuluyor";
      case "rejected": return "Talebi reddettin" + gerekce(k);
      case "cancelled": return /^Kiracı/.test(k.statusReason || "") ? k.statusReason : "Kiralama iptal edildi" + gerekce(k);
      default: return siradakiAdim(k);
    }
  }
  /** Eşya sahibini bekleyen adım: yanıt, teslim ya da günü gelmiş iade. Diğer her şey ayrıntıda. */
  function gelenEylem(k) {
    if (k.actions.indexOf("approve") !== -1) return "Yanıtla";
    if (k.actions.indexOf("confirmHandover") !== -1) return "Teslimi onayla";
    if (k.actions.indexOf("confirmReturn") !== -1 && (BV.bugun() >= k.end || (k.return && k.return.renterConfirmedAt))) return "İadeyi onayla";
    return null;
  }

  /* Durum çizelgesi: yedi adım ve altında gerçekleşenler (/api/rentals/:id › timeline) */
  const ADIM_ADI = ["Talep", "Onay", "Ödeme", "Teslim", "Kirada", "İade", "Tamamlandı"];
  const GECMIS_KIM = { renter: "kiracı", owner: "eşya sahibi", system: "sistem", ops: "destek ekibi", admin: "yönetici" };
  const GECMIS_DURUM = { pending: "Yanıt bekleniyor", approved: "Talep onaylandı", confirmed: "Kiralama kesinleşti", in_progress: "Eşya kiracıda", completed: "Kiralama tamamlandı", cancelled: "İptal edildi", rejected: "Talep reddedildi", expired: "Süresi doldu" };
  const GECMIS_OLAY = {
    handover_owner: "Eşya sahibi teslim ettiğini onayladı", handover_renter: "Kiracı teslim aldığını onayladı",
    return_owner: "Eşya sahibi iadeyi aldığını onayladı", return_renter: "Kiracı iade ettiğini onayladı",
    late: "İade gecikti", evidence: "Fotoğraf eklendi", damage_reported: "Hasar ya da eksik bildirildi", damage_withdrawn: "Hasar bildirimi geri çekildi",
  };
  function gecmisCiz(d) {
    const z = d.timeline, son = z.filter(function (o) { return o.type === "status" && o.axis === "rental"; }).pop();
    const durdu = ["cancelled", "rejected", "expired"].indexOf(d.status) !== -1;
    const iade = d.return && (d.return.ownerConfirmedAt || d.return.renterConfirmedAt);
    const etkin = durdu ? { pending: 1, approved: 2, confirmed: 3 }[son && son.from] || 1 : { pending: 1, approved: 2, confirmed: 3, in_progress: iade ? 5 : 4, completed: 7 }[d.status];
    return [
      el("ol", { class: "v2-kira__adimlar", "aria-label": "Talebin aşamaları" }, ...ADIM_ADI.map(function (ad, i) {
        const durum = i < etkin ? "tamam" : i === etkin ? (durdu ? "durdu" : "simdi") : "sonra";
        return el("li", { "data-durum": durum, "aria-current": durum === "simdi" ? "step" : null }, el("span", { class: "v2-kira__adim-ad" }, ad),
          el("span", { class: "v2-kira__adim-durum" }, { tamam: "tamamlandı", simdi: "şu an", durdu: "burada durdu", sonra: "sırada" }[durum]));
      })),
      !z.length ? el("p", { class: "v2-alan__ipucu" }, "Bu talep için ayrıntılı hareket kaydı yok.") : el("ol", { class: "v2-talep__gecmis", "aria-label": "Gerçekleşenler, en yeniden eskiye" }, ...z.map(function (o) {
        let m;
        if (o.type !== "status") m = GECMIS_OLAY[o.kind] || "Kayıt eklendi";
        else if (o.axis === "rental") m = o.from ? GECMIS_DURUM[o.to] || "Durum güncellendi" : "Talep gönderildi";
        else m = o.axis === "payment" ? "Ödeme durumu güncellendi" : o.axis === "deposit" ? "Depozito durumu güncellendi" : o.to === "open" ? "Uyuşmazlık açıldı" : "Uyuşmazlık kapandı";
        return el("li", null, el("p", null, el("strong", null, m), GECMIS_KIM[o.by] && !/^(handover|return)_/.test(o.kind || "") ? " · " + GECMIS_KIM[o.by] : ""),
          o.note ? el("p", { class: "v2-ilan-satir__meta" }, o.note) : null,
          el("p", { class: "v2-ilan-satir__meta" }, el("time", { datetime: o.at }, saatBicim.format(new Date(o.at)))));
      }).reverse()),
    ];
  }
  function gecmisDugmesi(k, kutu) {
    const d = el("button", { class: "v2-mini", type: "button", "aria-expanded": "false", "aria-controls": kutu.id }, "Geçmiş");
    async function getir() {
      kutu.replaceChildren(el("p", { class: "v2-durum", role: "status" }, "Yükleniyor…"));
      try {
        const v = await BV.get("/api/rentals/" + k.id);
        kutu.replaceChildren(...gecmisCiz(v.rental || v));
        kutu.dataset.dolu = "1";
        if (!BVE.azalt() && kutu.animate) kutu.animate([{ opacity: 0, transform: "translateY(-4px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: "cubic-bezier(0.23,1,0.32,1)" });
      } catch (h) { hataKutusu(kutu, h, getir); }
    }
    d.addEventListener("click", function () {
      const ac = kutu.hidden;
      kutu.hidden = !ac;
      d.setAttribute("aria-expanded", String(ac));
      d.textContent = ac ? "Geçmişi kapat" : "Geçmiş";
      if (ac && !kutu.dataset.dolu) getir();
    });
    return d;
  }
  /** Açık bildirimde parça ve beklenen adım listede yoktur; ayrıntıdan bir kez okunur. Okunamazsa genel cümle kalır. */
  async function sorunOku(k, yer) {
    try {
      const v = await BV.get("/api/rentals/" + k.id), r = v.rental || v;
      const acik = r.damageReports.filter(function (d) { return d.status === "open"; });
      if (!acik.length || !yer.isConnected) return;
      const teslim = acik.some(function (d) { return d.stage === "handover"; }) && r.status === "confirmed";
      const b = BVSorun.beklenen({ asama: teslim ? "teslim" : "iade", rol: r.role, bildiren: acik.map(function (d) { return d.by; }), bitti: r.status === "completed",
        onay: { owner: r.return.ownerConfirmedAt, renter: r.return.renterConfirmedAt }, teklif: r.actions.indexOf("respondClaim") !== -1 });
      const p = [].concat(...acik.map(function (d) { return BVSorun.oku(d.description).parcalar; }));
      yer.replaceChildren(BVSorun.kutu([p.length ? ["Sorunlu parça", p.join(", ")] : null, ["Senden beklenen", b.ben], [r.counterpart.name, b.o]]));
    } catch (h) { /* genel cümle durur */ }
  }
  function talepSatiri(k, gelen) {
    const durum = el("p", { class: "v2-durum", role: "status" }), ayrinti = "kiralama.html?id=" + k.id;
    const kutu = el("div", { class: "v2-talep__kutu", id: "talep-gecmis-" + k.id, hidden: true });
    const sorun = k.disputeStatus === "open", grup = talepGrubu(k);
    let eylem = gelen ? gelenEylem(k) : eylemAdi(k);
    if (sorun && (!eylem || k.status === "confirmed")) eylem = "Sorunu gör"; // açık bildirim varken teslim onaylanamaz
    const adim = sorun ? "Sorun bildirimi açık. Ayrıntıda ne beklendiğini görebilirsin." : gelen ? gelenAdim(k) : siradakiAdim(k);
    const adimYeri = adim ? el("div", { class: "v2-ilan-satir__meta v2-talep__adim" }, adim) : null;
    if (sorun) sorunSira = sorunSira.then(function () { return sorunOku(k, adimYeri); });
    return el("li", { class: "v2-ilan-satir v2-talep", "data-grup": grup },
      el("div", { class: "v2-ilan-satir__gorsel" }, k.listing.image ? el("img", { src: k.listing.image.src, alt: "", width: 160, height: 120, loading: "lazy" }) : el("span", null, "Fotoğraf yok")),
      el("div", { class: "v2-ilan-satir__govde" },
        el("div", { class: "v2-ilan-satir__ust" }, BV.asamaRozeti(k), k.late ? BV.rozet("expired", "İade gecikti") : null,
          k.disputeStatus === "open" ? BV.rozet("pending", "Sorun bildirimi açık") : null),
        el("h3", null, el("a", { href: ayrinti }, k.listing.title)),
        el("p", { class: "v2-ilan-satir__meta" }, (gelen ? k.renterName + " · " : "") + BV.gun(k.start) + " – " + BV.gun(k.end) + " · " + k.days + " gün · Toplam " + BV.para(k.totalKurus)),
        adimYeri,
        !gelen && grup !== "biten" ? el("p", { class: "v2-ilan-satir__meta" }, "Ödeme: " + k.paymentLabel.charAt(0).toLocaleLowerCase("tr") + k.paymentLabel.slice(1)) : null,
        durum),
      el("div", { class: "v2-ilan-satir__eylem" },
        eylem ? el("a", { class: "v2-mini v2-mini--ana", href: gelen ? ayrinti : eylemBagi(k, ayrinti), "aria-label": eylem + ": " + k.listing.title }, eylem)
          : el("a", { class: "v2-mini", href: ayrinti, "aria-label": "Ayrıntı: " + k.listing.title }, "Ayrıntı"),
        gecmisDugmesi(k, kutu),
        !gelen && k.canWithdraw ? el("button", { class: "v2-mini v2-mini--tehlike", type: "button", onclick: async function (o) {
          const d = o.currentTarget;
          d.disabled = true;
          durum.textContent = "Geri çekiliyor…";
          try { await BV.post("/api/rentals/" + k.id + "/withdraw"); yukleyiciler.kiralamalar(); } catch (h) { durum.textContent = h.message; d.disabled = false; }
        } }, "Talebi geri çek") : null),
      kutu);
  }
  let sorunSira = Promise.resolve(); // ayrıntılar sırayla okunur
  const talepSec = { yon: null, giden: "hepsi", gelen: "hepsi" };
  try { Object.assign(talepSec, JSON.parse(sessionStorage.getItem("bendevar-talepler") || "{}")); } catch (e) { /* kapalı olabilir */ }
  let talepIzi = null;
  // Durum başka yerde (karşı taraf, BendeVar ekibi) değiştiyse açık liste kendiliğinden yenilenir
  BV.canli(async function () {
    if (talepIzi === null || !kirKap.offsetParent || document.querySelector("dialog[open]")) return;
    const v = await Promise.all([BV.get("/api/me/rentals"), BV.get("/api/owner/requests")]);
    if (BV.kiraOzeti(v[0].rentals) + "/" + BV.kiraOzeti(v[1].requests) !== talepIzi) await yukleyiciler.kiralamalar();
  });
  yukleyiciler.kiralamalar = async function talepYukle() {
    try {
      const v = await Promise.all([BV.get("/api/me/rentals"), BV.get("/api/owner/requests")]);
      const satirlar = { giden: v[0].rentals, gelen: v[1].requests };
      talepIzi = BV.kiraOzeti(satirlar.giden) + "/" + BV.kiraOzeti(satirlar.gelen);
      // Gelen taleplerde ilan görseli dönmez; yayındaki ilanlarınki herkese açık listeden alınır
      const ids = Array.from(new Set(satirlar.gelen.map(function (k) { return k.listing.id; }))).slice(0, 50);
      if (ids.length) {
        try { const m = await favoriIlanlari(ids); satirlar.gelen.forEach(function (k) { const x = m.find(function (y) { return y.id === k.listing.id; }); if (x) k.listing.image = x.image; }); } catch (e) { /* görselsiz de okunur */ }
      }
      if (!talepSec.yon) talepSec.yon = !satirlar.giden.length && satirlar.gelen.length ? "gelen" : "giden";
      const yonler = el("div", { class: "v2-cipler v2-talep__yon", role: "group", "aria-label": "Talebin yönü" });
      const suzler = el("div", { class: "v2-cipler kp-suzgec", role: "group", "aria-label": "Duruma göre süz" });
      const govde = el("div");
      function ciz(hareketli) {
        try { sessionStorage.setItem("bendevar-talepler", JSON.stringify(talepSec)); } catch (e) { /* önemli değil */ }
        const yon = talepSec.yon, hepsi = satirlar[yon];
        Array.from(yonler.children).forEach(function (d) { d.setAttribute("aria-pressed", String(d.dataset.yon === yon)); });
        const say = function (g) { return g === "hepsi" ? hepsi.length : hepsi.filter(function (k) { return talepGrubu(k) === g; }).length; };
        if (!say(talepSec[yon])) talepSec[yon] = "hepsi";
        Array.from(suzler.children).forEach(function (d) {
          const n = say(d.dataset.suz);
          d.textContent = d.dataset.ad + " (" + n + ")";
          d.hidden = !n;
          d.setAttribute("aria-pressed", String(d.dataset.suz === talepSec[yon]));
        });
        suzler.hidden = hepsi.length < 2;
        const secili = hepsi.filter(function (k) { return talepSec[yon] === "hepsi" || talepGrubu(k) === talepSec[yon]; });
        if (secili.length) govde.replaceChildren(el("ul", { class: "v2-satirlar" }, ...secili.map(function (k) { return talepSatiri(k, yon === "gelen"); })));
        else if (yon === "giden") govde.replaceChildren(bos("Henüz talep göndermedin", "Bir ilan sayfasında tarih seçip talep gönderdiğinde burada görünür.", el("a", { class: "v2-dugme v2-dugme--ikincil", href: "urunler.html" }, "Eşyaları keşfet"), "anahtar"));
        else govde.replaceChildren(bos("Henüz gelen talep yok", "Yayındaki ilanlarına kiralama talebi geldiğinde burada görünür.", el("a", { class: "v2-dugme v2-dugme--ikincil", href: "panel.html#ilanlar" }, "İlanlarına git"), "anahtar"));
        if (hareketli && !BVE.azalt() && govde.animate) govde.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 180, easing: "cubic-bezier(0.23,1,0.32,1)" });
      }
      [["giden", "Giden"], ["gelen", "Gelen"]].forEach(function (y) {
        const bekleyen = y[0] === "gelen" ? satirlar.gelen.filter(function (k) { return k.status === "pending"; }).length : 0;
        yonler.append(el("button", { type: "button", "data-yon": y[0], onclick: function () { if (talepSec.yon !== y[0]) { talepSec.yon = y[0]; ciz(true); } } },
          y[1] + " (" + satirlar[y[0]].length + ")", bekleyen ? el("span", { class: "v2-gizli" }, ", " + bekleyen + " yanıt bekliyor") : null));
      });
      TALEP_SUZ.forEach(function (x) { suzler.append(el("button", { type: "button", "data-suz": x[0], "data-ad": x[1], onclick: function () { talepSec[talepSec.yon] = x[0]; ciz(true); } })); });
      ciz(false);
      kirKap.replaceChildren(yonler, suzler, govde);
    } catch (hata) {
      hataKutusu(kirKap, hata, yukleyiciler.kiralamalar);
    }
  };

  /* =========================== Bildirimler ===========================
     Kiralayan bildirimleri; ilanlarına gelen talepler Eşya sahibi panelindedir (js/bildirimler.js). */
  const bildirimler = BVBildirim.kur({ rol: "renter", kok: kok, bos: bos, hataKutusu: hataKutusu,
    bosMetin: "Kiralama talebin yanıtlandığında ya da kiraladığın eşyayla ilgili bir gelişme olduğunda burada görürsün. İlanlarına gelen talepler Eşya sahibi bölümündedir." });
  yukleyiciler.bildirimler = bildirimler.yukle;

  /* =========================== Mesajlar (P10) =========================== */
  const mesajRozet = document.querySelector("[data-mesaj-okunmamis]");
  let konusmalar = null;
  async function mesajSayaci() {
    try {
      konusmalar = (await BV.get("/api/conversations")).conversations;
      const n = konusmalar.reduce(function (t, c) { return t + c.unread; }, 0);
      mesajRozet.hidden = !n;
      mesajRozet.textContent = n ? String(n) : "";
      if (yuklendi.mesajlar) mesajCiz();
    } catch (e) { /* sayaç gösterilmez */ }
  }
  const mesajKap = document.querySelector("[data-mesaj-ozet]");
  function mesajCiz() {
    if (!konusmalar.length) {
      mesajKap.replaceChildren(bos("Henüz mesajın yok", "Bir ilana kiralama talebi gönderdiğinde ya da ilanına talep geldiğinde o kiralama için yazışma açılır.",
        el("p", null, el("a", { class: "v2-mini", href: "urunler.html" }, "Eşyalara göz at"))));
      return;
    }
    mesajKap.replaceChildren(el("ul", { class: "v2-satirlar" }, ...konusmalar.slice(0, 8).map(function (c) {
      const son = c.lastMessage;
      const onizleme = !son ? "Henüz mesaj yok" : son.hidden ? "Mesaj gizlendi" : son.image && !son.preview ? "Fotoğraf" : son.preview;
      return el("li", { class: "v2-kutu" },
        el("p", null, el("a", { href: "mesajlar.html?konusma=" + c.id }, c.other.name + " · " + c.listing.title + " · " + BV.gun(c.rental.start, true) + " – " + BV.gun(c.rental.end, true)),
          c.unread ? el("strong", null, " · " + c.unread + " okunmamış") : null),
        el("p", { class: "v2-ilan-satir__meta" }, (son && son.mine ? "Sen: " : "") + onizleme + (son ? " · " + BV.gun(son.at) : "")));
    })));
  }
  yukleyiciler.mesajlar = async function () {
    if (!konusmalar) await mesajSayaci();
    if (konusmalar) mesajCiz();
    else hataKutusu(mesajKap, new Error("Mesajlar yüklenemedi."), yukleyiciler.mesajlar);
  };

  /* =========================== Değerlendirmeler (P10) =========================== */
  const yorumKap = document.querySelector("[data-yorumlar]");
  function yorumSatiri(y, yazilan) {
    const kisi = el("span", { class: "bve-yorum__foto", "aria-hidden": "true" }, y.person.charAt(0).toLocaleUpperCase("tr"));
    if (y.avatar) { const im = el("img", { src: y.avatar, alt: "", width: 44, height: 44, loading: "lazy", decoding: "async" }); im.addEventListener("error", function () { im.remove(); }); kisi.append(im); }
    const govde = y.body ? el("p", { class: "v2-mesaj__metin" }, y.body) : null;
    const li = el("li", { class: "bve-yorum" }, kisi,
      el("div", { class: "bve-yorum__ic" },
        el("p", { class: "bve-yorum__kim" }, el("strong", null, y.profileUrl ? el("a", { class: "v2-kisi-bag", href: y.profileUrl }, y.person) : y.person, yazilan ? " için yazdın" : ""),
          " ", el("span", null, y.role === "renter" ? (yazilan ? "Eşya sahibi" : "Kiracı") : (yazilan ? "Kiracı" : "Eşya sahibi"))),
        el("p", { class: "bve-yorum-puan" }, BVE.yildiz(y.rating, { boyut: "kucuk" }), el("span", null, BV.gun(y.createdAt) + (y.editedAt ? " · düzenlendi" : "")), BVE.dogrulanmis()),
        govde,
        y.hidden ? el("p", { class: "v2-durum v2-durum--hata" }, "Ekip gizledi: " + y.hidden.reason)
          : y.canEdit ? el("p", { class: "v2-alan__ipucu" }, el("a", { href: "kiralama.html?id=" + y.rentalId + "#degerlendirme-baslik" }, "Düzenle"), " (yazdıktan sonraki 48 saat)") : null),
      urunBagi(y));
    if (govde && y.body.length > 220) BVE.uzunMetin(govde, 3);
    return li;
  }
  function urunBagi(y) {
    return el("a", { class: "bve-yorum__urun", href: "kiralama.html?id=" + y.rentalId },
      y.listingImage ? el("img", { src: y.listingImage, alt: "", width: 64, height: 48, loading: "lazy", decoding: "async" }) : null, el("span", null, y.listingTitle));
  }
  function ozetKutusu(ad, o) {
    return el("div", { class: "bve-ozet-kutu" }, el("p", { class: "bve-ozet-kutu__ad" }, ad),
      o.count ? el("p", { class: "bve-ozet-kutu__puan" }, el("strong", null, BVE.virgul(o.average)), BVE.yildiz(o.average)) : null,
      el("p", { class: "v2-alan__ipucu" }, o.count ? o.count + " değerlendirme" : "Henüz değerlendirme yok"));
  }
  let yorumSekme = "alinan";
  yukleyiciler.yorumlar = async function () {
    try {
      const r = await BV.get("/api/me/reviews");
      const rolEkle = function (y) { return Object.assign({ role: y.direction === "renter_to_owner" ? "renter" : "owner" }, y); };
      const sekmeler = [["alinan", "Aldığım yorumlar", r.received.length], ["yazilan", "Yazdığım yorumlar", r.written.length], ["bekleyen", "Bekleyenler", r.pending.length]];
      const panel = el("div", { id: "yorum-panel", role: "tabpanel", tabindex: "0" });
      const serit = el("div", { class: "bve-sekmeler", role: "tablist", "aria-label": "Değerlendirmeler" }, ...sekmeler.map(function (x) {
        return el("button", { type: "button", role: "tab", id: "sekme-" + x[0], "aria-controls": "yorum-panel", "data-sekme": x[0], onclick: function () { sec(x[0], true); } }, x[1], x[2] ? el("span", { class: "bve-sekmeler__sayi" }, String(x[2])) : null);
      }), el("span", { class: "bve-sekmeler__cizgi", "aria-hidden": "true" }));
      serit.addEventListener("keydown", function (o) {
        const yon = { ArrowRight: 1, ArrowLeft: -1 }[o.key];
        if (!yon) return;
        o.preventDefault();
        const i = sekmeler.findIndex(function (x) { return x[0] === yorumSekme; });
        sec(sekmeler[(i + yon + 3) % 3][0], true);
        serit.querySelector('[aria-selected="true"]').focus();
      });
      function sec(ad, hareketli) {
        yorumSekme = ad;
        serit.querySelectorAll("[role=tab]").forEach(function (d) { const e = d.dataset.sekme === ad; d.setAttribute("aria-selected", String(e)); d.tabIndex = e ? 0 : -1; });
        panel.setAttribute("aria-labelledby", "sekme-" + ad);
        cizgiYeri();
        if (ad === "bekleyen") {
          panel.replaceChildren(r.pending.length ? el("ul", { class: "bve-yorumlar" }, ...r.pending.map(function (p) {
            return el("li", { class: "bve-yorum bve-yorum--bekleyen" }, el("div", { class: "bve-yorum__ic" },
              el("p", { class: "bve-yorum__kim" }, el("strong", null, p.person)), el("p", { class: "v2-alan__ipucu" }, "Son gün " + BV.gun(p.dueAt)),
              el("p", null, el("a", { class: "v2-mini v2-mini--ana", href: "kiralama.html?id=" + p.rentalId + "#degerlendirme-baslik" }, p.role === "owner" ? "Kiracıyı değerlendir" : "Eşya sahibini değerlendir"))), urunBagi(p));
          })) : bos("Bekleyen değerlendirmen yok", "Bir kiralaman tamamlandığında 30 gün içinde buradan değerlendirebilirsin.", el("p", null, el("a", { class: "v2-mini", href: "#kiralamalar" }, "Taleplerime git"))));
        } else {
          const y = (ad === "alinan" ? r.received : r.written).map(rolEkle);
          if (y.length) BVE.yorumPaneli(panel, { yorumlar: y, kart: ad === "alinan", satir: function (x) { return yorumSatiri(x, ad === "yazilan"); }, roller: ad === "alinan" ? [["renter", "Kiracılardan"], ["owner", "Eşya sahiplerinden"]] : [["renter", "Kiracıyken"], ["owner", "Eşya sahibiyken"]] });
          else panel.replaceChildren(ad === "alinan" ? bos("Henüz hakkında değerlendirme yok", "Değerlendirmeyi yalnız tamamlanmış bir kiralamanın öbür tarafı yazabilir.", el("p", null, el("a", { class: "v2-mini", href: "urunler.html" }, "Eşyaları keşfet")))
            : bos("Henüz değerlendirme yazmadın", "Tamamlanan kiralamaların “Bekleyenler” sekmesinde görünür."));
        }
        if (hareketli && !BVE.azalt() && panel.animate) panel.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: "cubic-bezier(0.23,1,0.32,1)" });
      }
      function cizgiYeri() {
        const d = serit.querySelector('[aria-selected="true"]'), c = serit.querySelector(".bve-sekmeler__cizgi");
        if (d && d.offsetWidth) c.style.transform = "translateX(" + d.offsetLeft + "px) scaleX(" + d.offsetWidth / 100 + ")";
      }
      yorumKap.replaceChildren(el("div", { class: "bve-ozetler" }, ozetKutusu("Eşya sahibi olarak", r.summary.asOwner), ozetKutusu("Kiracı olarak", r.summary.asRenter)), serit, panel);
      sec(yorumSekme, false);
      new ResizeObserver(cizgiYeri).observe(serit);
    } catch (hata) {
      hataKutusu(yorumKap, hata, yukleyiciler.yorumlar);
    }
  };

})();
