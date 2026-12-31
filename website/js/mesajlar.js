/* =====================================================================
   BendeVar 2.0 — Mesajlar (mesajlar.js) · P10
   ---------------------------------------------------------------------
   mesajlar.html[?konusma=N | ?kiralama=N]
   Veri: GET /api/conversations, POST /api/rentals/:id/conversation,
   GET /api/conversations/:id[?before=|?after=], POST …/messages,
   POST …/images?anahtar=, POST …/read, POST/DELETE …/block, POST /api/reports.
   - Mesaj metni yalnız textContent ile yazılır (el()); HTML yorumlanmaz.
   - Her gönderimde istemci anahtarı üretilir: çift tıklama ya da ağ
     yeniden denemesi ikinci mesaj yaratmaz. Hata alınırsa metin kutuda kalır.
   - Sayfa görünürken 10 sn'de bir yeni mesaj sorulur; görünmezken durur.
   - Aynı kod iki yerde çalışır: mesajlar.html'de tam sayfa, diğer sayfalarda başlıktaki
     Mesajlar düğmesiyle açılan küçük pencerede (js/sohbet.js → BVMesajlar(kap, { pencere: true })).
   ===================================================================== */
(function () {
  "use strict";

  const BV = window.BV;
  if (!BV) return;

  window.BVMesajlar = function (kap, secenek) {
  const pencere = Boolean(secenek && secenek.pencere);
  const kok = kap.querySelector("[data-mesajlar]");
  const el = BV.el;
  const BVE = window.BVE;
  const $ = function (s) { return kap.querySelector(s); };
  const parametre = new URLSearchParams(pencere ? secenek.sorgu || "" : location.search);

  const saat = new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });
  const gunAdi = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Istanbul" });
  const kisa = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "Europe/Istanbul" });
  const gunAnahtari = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" });
  const ROL = { renter: "Kiracı", owner: "Eşya sahibi" };
  const YOKLAMA_MS = 10000;

  let konusmaId = null;
  let konusma = null;
  let enEski = null;
  let enYeni = 0;
  let zamanlayici = null;
  let gonderiliyor = false;
  const durum = $("[data-akis-durum]");
  const liste = $("[data-mesaj-liste]");
  const kaydir = $("[data-kaydir]");
  const form = $("[data-yaz-form]");
  const metin = $("[data-mesaj-metin]");
  const menu = $("[data-menu]");
  const menuDugmesi = menu.querySelector("summary");
  document.addEventListener("click", function (o) {
    const h = o.composedPath ? o.composedPath()[0] : o.target; // küçük pencere gölge ağaçta durur
    if (menu.open && (!menu.contains(h) || h.closest(".v2-sohbet__menu-ic :is(button, a)"))) menu.open = false;
  });
  /* Küçük pencere sayfanın adresini ve başlığını değiştirmez. */
  function adres(h) { if (!pencere) history.pushState(null, "", h); }
  function baslik(m) { if (!pencere) document.title = m; }
  menu.addEventListener("keydown", function (o) { if (o.key === "Escape" && menu.open) { menu.open = false; menuDugmesi.focus(); } });

  function anahtar() {
    const b = new Uint8Array(18);
    crypto.getRandomValues(b);
    return btoa(String.fromCharCode.apply(null, b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function goster(secici) {
    $("[data-yukleniyor]").hidden = true;
    const e = $(secici);
    if (e) e.hidden = false;
  }
  function durumYaz(m, hata) {
    durum.classList.toggle("v2-durum--hata", Boolean(hata));
    durum.textContent = m || "";
  }

  /** Profil fotoğrafı; yoksa ya da yüklenemezse adın baş harfi. Ad her zaman yanında yazdığı için süslemedir. */
  function avatar(kisi) {
    const harf = kisi.name.charAt(0).toLocaleUpperCase("tr");
    const kap = el("span", { class: "v2-sohbet__avatar", "aria-hidden": "true" }, harf);
    if (kisi.avatar) {
      const img = el("img", { src: kisi.avatar, alt: "", width: 44, height: 44, decoding: "async" });
      img.addEventListener("error", function () { kap.replaceChildren(harf); });
      kap.replaceChildren(img);
    }
    return kap;
  }

  /* ---------- Konuşma listesi ---------- */
  let konusmalar = [];
  async function listeYukle() {
    const r = await BV.get("/api/conversations");
    konusmalar = r.conversations;
    const ul = $("[data-konusmalar]");
    if (!r.conversations.length) {
      ul.replaceChildren(el("li", { class: "v2-mesaj__liste-bos" }, "Henüz mesajın yok. Bir kiralama ayrıntısından yazışma başlatabilirsin."));
      return;
    }
    if (r.conversations.length > 3) listeSuzgeci();
    const fotolar = new Map(); // aynı kişinin fotoğrafı bir kez istenir
    ul.replaceChildren.apply(ul, r.conversations.map(function (c) {
      if (c.other.avatar) {
        const surum = c.other.name + c.other.avatar.split("?")[1];
        if (fotolar.has(surum)) c.other.avatar = fotolar.get(surum); else fotolar.set(surum, c.other.avatar);
      }
      const son = c.lastMessage;
      const onizleme = !son ? "" : son.hidden ? "Gizlenen mesaj" : son.image ? (son.mine ? "Sen: " : "") + "Fotoğraf" : (son.mine ? "Sen: " : "") + son.preview;
      const a = el("a", { href: "mesajlar.html?konusma=" + c.id, "aria-current": c.id === konusmaId ? "true" : null, "data-konusma": c.id },
        avatar(c.other),
        el("span", { class: "v2-mesaj__kisi" }, c.other.name, el("span", { class: "v2-mesaj__rol" }, " · " + ROL[c.other.role])),
        el("span", { class: "v2-mesaj__ilan" }, c.listing.title + (c.rental && c.rental.start ? " · " + BV.gun(c.rental.start, true) + " – " + BV.gun(c.rental.end, true) : "")),  // P12: aynı kişi ve ilan için konuşmalar ayırt edilsin
        el("span", { class: "v2-mesaj__onizleme" }, onizleme),
        el("span", { class: "v2-mesaj__zaman" }, son ? kisa.format(new Date(son.at)) : ""),
        c.unread ? el("span", { class: "v2-bolumler__sayi", "aria-label": c.unread + " okunmamış" }, String(c.unread)) : null);
      a.addEventListener("click", function (o) {
        if (o.metaKey || o.ctrlKey || o.shiftKey || o.button !== 0) return;
        o.preventDefault();
        adres(a.href);
        ac(c.id, true);
      });
      return el("li", { "data-aranan": BVE.sade(c.other.name + " " + c.listing.title + " " + onizleme), "data-okunmamis": c.unread ? "" : null }, a,
        // Fotoğraf profile gider; satırın geri kalanı konuşmayı açar
        el("a", { class: "v2-mesaj__profil", href: "profil.html?konusma=" + c.id, "aria-label": c.other.name + " profilini aç" }));
    }));
    listeSuz();
  }
  /* Konuşma arama ve "Okunmamış" süzgeci: yüklenmiş liste üzerinde, yazım sırasında. */
  let suzgec = null;
  function listeSuzgeci() {
    if (suzgec) return;
    const girdi = el("input", { type: "search", class: "bve-konusma-ara__girdi", placeholder: "Kişi ya da eşya ara", "aria-label": "Konuşmalarda ara", autocomplete: "off", maxlength: 60 });
    const okunmamis = el("button", { type: "button", class: "v2-cip", "aria-pressed": "false" }, "Okunmamış");
    const sonuc = el("p", { class: "v2-mesaj__liste-bos", role: "status", hidden: true });
    girdi.addEventListener("input", listeSuz);
    okunmamis.addEventListener("click", function () { okunmamis.setAttribute("aria-pressed", String(okunmamis.getAttribute("aria-pressed") !== "true")); listeSuz(); });
    suzgec = { girdi: girdi, okunmamis: okunmamis, sonuc: sonuc };
    $("[data-konusmalar]").before(el("div", { class: "bve-konusma-ara" }, girdi, okunmamis), sonuc);
  }
  function listeSuz() {
    if (!suzgec) return;
    const kelime = BVE.sade(suzgec.girdi.value).split(" ").filter(Boolean), yalniz = suzgec.okunmamis.getAttribute("aria-pressed") === "true";
    let n = 0;
    kap.querySelectorAll("[data-konusmalar] > li[data-aranan]").forEach(function (li) {
      const uyar = kelime.every(function (k) { return li.dataset.aranan.indexOf(k) !== -1; }) && (!yalniz || "okunmamis" in li.dataset || li.querySelector('[aria-current="true"]'));
      li.hidden = !uyar;
      if (uyar) n++;
    });
    suzgec.sonuc.hidden = n > 0;
    suzgec.sonuc.textContent = n ? "" : yalniz && !kelime.length ? "Okunmamış mesajın yok." : "Bu aramaya uyan konuşma yok.";
  }

  /* ---------- Mesaj akışı ---------- */
  function gunBasligi(iso) {
    return el("li", { class: "v2-mesaj__gun" }, el("span", null, gunAdi.format(new Date(iso))));
  }
  function mesajOgesi(m) {
    const li = el("li", { class: "v2-mesaj__balon" + (m.mine ? " v2-mesaj__balon--ben" : ""), "data-id": m.id, "data-gun": gunAnahtari.format(new Date(m.createdAt)) });
    const kutu = el("div", { class: "v2-sohbet__balon" }, el("span", { class: "v2-gizli" }, m.mine ? "Sen: " : konusma.other.name + ": "));
    li.append(avatar(m.mine ? konusma.me : konusma.other), kutu);
    if (m.hidden) {
      li.classList.add("v2-mesaj__balon--gizli");
      kutu.append(el("p", null, "Bu mesaj, kurallara aykırı bulunduğu için ekip tarafından gizlendi."));
    } else {
      if (m.image) {
        kutu.append(el("a", { class: "v2-mesaj__resim", href: m.image.src, target: "_blank", rel: "noopener" },
          el("img", { src: m.image.thumb, alt: (m.mine ? "Gönderdiğin" : konusma.other.name + " adlı kişinin gönderdiği") + " fotoğraf", width: m.image.width, height: m.image.height, loading: "lazy", decoding: "async" })));
      }
      if (m.body) kutu.append(el("p", { class: "v2-mesaj__metin" }, m.body));
      if (m.redacted) kutu.append(el("p", { class: "v2-mesaj__ek" }, "İletişim bilgisi gizlendi"));
    }
    if (m.offer) { const kart = teklifKarti(m.offer); kutu.classList.add("v2-sohbet__balon--teklif"); kutu.append(kart); }
    const alt = el("p", { class: "v2-mesaj__ek" }, el("time", { datetime: m.createdAt }, saat.format(new Date(m.createdAt))));
    if (m.mine && !m.hidden) alt.append(okunduIsareti(m.id));
    if (!m.mine && !m.hidden) {
      alt.append(" · ", el("button", {
        class: "v2-mesaj__bildir", type: "button", "aria-label": saat.format(new Date(m.createdAt)) + " tarihli mesajı bildir",
        onclick: function (o) {
          window.BVBildir.ac({
            baslik: "Mesajı bildir", hedef: { targetType: "message", messageId: m.id },
            nedenler: ["off_platform_payment", "scam", "harassment", "spam", "unsafe", "other"],
            acan: o.currentTarget, sonra: function (t) { durumYaz(t); }, kap: pencere ? kap : null,
          });
        },
      }, "Bildir"));
    }
    kutu.append(alt);
    return li;
  }

  /* ---------- Okundu işareti ---------- */
  const SVG = "http://www.w3.org/2000/svg";
  function okunduIsareti(id) {
    const kap = el("span", { class: "v2-sohbet__okundu", "data-okundu": id });
    okunduYaz(kap);
    return kap;
  }
  function okunduYaz(kap) {
    const okunduMu = Number(kap.getAttribute("data-okundu")) <= konusma.readThrough;
    const deger = okunduMu ? "evet" : "hayir";
    if (kap.dataset.durum === deger) return;
    kap.dataset.durum = deger;
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("viewBox", "0 0 20 12");
    svg.setAttribute("aria-hidden", "true");
    const yol = document.createElementNS(SVG, "path");
    yol.setAttribute("d", okunduMu ? "M1.5 6.5l3.5 3.5 7-8M9 9.5l.5.5 7-8" : "M4.5 6.5L8 10l7-8");
    svg.append(yol);
    kap.dataset.ipucu = okunduMu ? "Okundu" : "Gönderildi";
    kap.replaceChildren(svg, el("span", { class: "v2-gizli" }, okunduMu ? "Okundu" : "Gönderildi"));
  }

  /* ---------- Teklif kartı ---------- */
  const TEKLIF_DURUM = {
    accepted: ["Kabul edildi", "approved"], declined: ["Reddedildi", "rejected"], withdrawn: ["Geri çekildi", "cancelled"],
    replaced: ["Yerine yeni teklif geldi", "cancelled"], expired: ["Süresi doldu", "expired"], pending: ["Yanıt bekliyor", "pending"],
  };
  function teklifKarti(t) {
    const kart = el("div", { class: "v2-teklif", "data-teklif-kart": t.messageId, "data-durum": t.status },
      el("p", { class: "v2-teklif__ust" }, el("strong", null, t.discountKurus ? "Özel teklif" : "Kiralama teklifi"), " ", BV.rozet(TEKLIF_DURUM[t.status][1], TEKLIF_DURUM[t.status][0])),
      el("p", null, BV.gun(t.start, true) + " – " + BV.gun(t.end, true) + " · " + t.days + " gün"),
      el("p", { class: "v2-teklif__tutar" }, t.discountKurus ? el("s", null, el("span", { class: "v2-gizli" }, "Liste tutarı "), BV.para(t.listTotalKurus)) : null, t.discountKurus ? " " : null, el("strong", null, BV.para(t.totalKurus))));
    if (t.depositKurus) kart.append(el("p", { class: "v2-teklif__not" }, "Ayrıca depozito: " + BV.para(t.depositKurus)));
    const dugme = function (ad, sinif, is) { return el("button", { class: "v2-mini" + sinif, type: "button", onclick: is }, ad); };
    if (t.status === "pending" && konusma.canOffer) {
      kart.append(el("p", { class: "v2-teklif__not" }, "Geçerlilik: " + kisa.format(new Date(t.expiresAt)) + " " + saat.format(new Date(t.expiresAt))));
      const satir = el("div", { class: "v2-teklif__dugmeler" });
      if (t.mine) satir.append(dugme("Geri çek", "", function (o) { teklifKapat(t, "withdraw", o.currentTarget, "Teklif geri çekildi."); }));
      else {
        satir.append(dugme("Kabul et", " v2-mini--ana", function (o) { teklifKabul(t, o.currentTarget); }),
          dugme("Reddet", "", function (o) { teklifKapat(t, "decline", o.currentTarget, "Teklif reddedildi."); }));
      }
      kart.append(satir);
    }
    if (t.status === "accepted" && t.rentalId) {
      kart.append(el("div", { class: "v2-teklif__dugmeler" }, el("a", { class: "v2-mini v2-mini--ana", href: "kiralama.html?id=" + t.rentalId }, "Kiralamayı aç")));
    }
    return kart;
  }
  function teklifleriYenile(teklifler) {
    (teklifler || []).forEach(function (t) {
      const eski = liste.querySelector('[data-teklif-kart="' + t.messageId + '"]');
      if (eski && eski.dataset.durum !== t.status) eski.replaceWith(teklifKarti(t));
    });
  }
  async function teklifKapat(t, yol, d, sonuc) {
    d.disabled = true;
    try {
      await BV.post("/api/conversations/" + konusmaId + "/offers/" + t.id + "/" + yol);
      await yeniler();
      durumYaz(sonuc);
    } catch (h) { durumYaz(h.message, true); d.disabled = false; yeniler(); }
  }
  function teklifKabul(t, acan) {
    diyalogAc({
      baslik: "Teklifi kabul et",
      acan: acan,
      govde: [
        el("p", null, BV.gun(t.start, true) + " – " + BV.gun(t.end, true) + ", " + t.days + " gün, toplam " + BV.para(t.totalKurus) + "."),
        el("p", null, konusma.other.role === "owner"
          ? "Kiralama talebin bu gün ve tutarla " + konusma.other.name + " adlı kişinin onayına gider. Onaylandıktan sonra ödeme adımına geçersin."
          : "Bu gün ve tutarla bir kiralama talebi oluşur. Teslim saatini seçip onaylaman için kiralama sayfasında seni bekler."),
      ],
      tamam: "Kabul et",
      gonder: async function () {
        await BV.post("/api/conversations/" + konusmaId + "/offers/" + t.id + "/accept");
        await yeniler();
        listeYukle().catch(function () {});
        durumYaz("Teklif kabul edildi. Kiralamayı aç düğmesiyle devam edebilirsin.");
      },
    });
  }

  /* ---------- Teklif penceresi ---------- */
  function yarin(ek) { return gunAnahtari.format(new Date(Date.now() + ek * 86400000)); }
  function teklifPenceresi(ozel, acan) {
    const c = konusma;
    const id = konusmaId;
    const gelecekte = c.rental.start >= yarin(0);
    const bas = el("input", { id: "teklif-bas", type: "date", required: "", min: yarin(0), value: gelecekte ? c.rental.start : "" });
    const bit = el("input", { id: "teklif-bit", type: "date", required: "", min: yarin(1), value: gelecekte ? c.rental.end : "" });
    const tutar = ozel ? el("input", { id: "teklif-tutar", type: "text", inputmode: "decimal", autocomplete: "off", maxlength: 12, "aria-describedby": "teklif-ozet" }) : null;
    const ozet = el("p", { class: "v2-teklif-ozet", id: "teklif-ozet", role: "status" });
    const alan = function (ad, girdi) { return el("div", { class: "v2-alan" }, el("label", { for: girdi.id }, ad), girdi); };
    let sira = 0;
    let liste_ = null;
    const istemciAnahtari = anahtar();
    async function hesapla() {
      const benim = ++sira;
      liste_ = null;
      if (!bas.value || !bit.value) { ozet.textContent = "Alış ve iade gününü seç; tutar hesaplanır."; return; }
      try {
        const q = (await BV.get("/api/listings/" + c.listing.id + "/quote?start=" + bas.value + "&end=" + bit.value)).quote;
        if (benim !== sira) return;
        liste_ = q;
        ozet.textContent = "Liste tutarı: " + q.days + " gün × " + BV.para(q.dailyPriceKurus) + " = " + BV.para(q.totalKurus) + "." + (q.depositKurus ? " Depozito ayrıca " + BV.para(q.depositKurus) + "." : "");
      } catch (h) { if (benim === sira) ozet.textContent = h.fields ? Object.values(h.fields)[0] : h.message; }
    }
    bas.addEventListener("change", hesapla);
    bit.addEventListener("change", hesapla);
    diyalogAc({
      baslik: ozel ? "Özel teklif gönder" : "Kiralama teklifi oluştur",
      acan: acan,
      govde: [
        el("p", null, c.listing.title + (ozel ? " için liste tutarından düşük bir toplam öner." : " için gün öner; tutar ilandaki günlük fiyattan hesaplanır.")),
        el("div", { class: "v2-teklif-gunler" }, alan("Alış", bas), alan("İade", bit)),
        tutar ? alan("Önerdiğin toplam kira (TL)", tutar) : null,
        ozet,
        el("p", { class: "v2-alan__ipucu" }, "Teklif 48 saat geçerli olur ve açık teklifin yerine geçer. Kabul edilince kiralama talebine dönüşür; onay ve ödeme adımları aynıdır."),
      ].filter(Boolean),
      tamam: "Teklifi gönder",
      gonder: async function () {
        if (!bas.value || !bit.value) throw new Error("Alış ve iade gününü seç.");
        const govde = { start: bas.value, end: bit.value, clientKey: istemciAnahtari };
        if (tutar) {
          const k = BV.kurusOku(tutar.value);
          if (!k) { tutar.focus(); throw new Error("Önerdiğin toplamı yaz (ör. 405 ya da 405,50)."); }
          if (liste_ && k >= liste_.totalKurus) { tutar.focus(); throw new Error("Özel teklif liste tutarından (" + BV.para(liste_.totalKurus) + ") düşük olmalı."); }
          govde.totalKurus = k;
        }
        try { await BV.post("/api/conversations/" + id + "/offers", govde); }
        catch (h) { throw h.fields && Object.values(h.fields)[0] && h.code === "VALIDATION" ? new Error(Object.values(h.fields)[0]) : h; }
        await yeniler();
        enAlta();
        durumYaz("Teklif gönderildi.");
        listeYukle().catch(function () {});
      },
    });
    bas.focus();
    hesapla();
  }
  kap.querySelectorAll("[data-teklif]").forEach(function (d) {
    d.addEventListener("click", function () { if (konusma) teklifPenceresi(d.getAttribute("data-teklif") === "ozel", d); });
  });

  /** Mesajları listeye ekler; gün değişiminde ayraç koyar. basa=true: daha eskiler üste. */
  function ekle(mesajlar, basa) {
    if (!mesajlar.length) return;
    const parca = document.createDocumentFragment();
    const balonlar = liste.querySelectorAll(".v2-mesaj__balon");
    const onceki = basa ? null : balonlar[balonlar.length - 1] || null;
    let oncekiGun = onceki ? onceki.getAttribute("data-gun") : null;
    mesajlar.forEach(function (m) {
      const g = gunAnahtari.format(new Date(m.createdAt));
      if (g !== oncekiGun) parca.append(gunBasligi(m.createdAt));
      oncekiGun = g;
      parca.append(mesajOgesi(m));
    });
    if (basa) {
      // Eski parça ile mevcut ilk gün aynıysa mevcut ayraç kaldırılır (çift başlık olmasın)
      const ilkAyrac = liste.firstElementChild;
      const ilkBalon = liste.querySelector(".v2-mesaj__balon");
      if (ilkAyrac && ilkBalon && ilkBalon.getAttribute("data-gun") === oncekiGun && ilkAyrac.classList.contains("v2-mesaj__gun")) ilkAyrac.remove();
      liste.prepend(parca);
    } else {
      liste.append(parca);
    }
  }
  /* En alta inildikten sonra boy değişirse (fotoğraf iner, durum satırı açılır) son mesaj yarım kalmasın.
     Kişi kaydırmaya başladığı anda bırakılır. */
  let altaBagli = false, altSayac = 0;
  function altaOtur() { if (altaBagli) kaydir.scrollTop = kaydir.scrollHeight; }
  function enAlta(yumusak) {
    altaBagli = true;
    clearTimeout(altSayac);
    if (yumusak && !BVE.azalt()) {
      kaydir.scrollTo({ top: kaydir.scrollHeight, behavior: "smooth" });
      altSayac = setTimeout(altaOtur, 450);
    } else kaydir.scrollTop = kaydir.scrollHeight;
  }
  ["wheel", "touchmove", "pointerdown", "keydown"].forEach(function (t) { kaydir.addEventListener(t, function () { altaBagli = false; clearTimeout(altSayac); }, { passive: true }); });
  if (window.ResizeObserver) { const g = new ResizeObserver(altaOtur); g.observe(kaydir); g.observe(liste); }
  /* Yukarıdaki mesajlar okunurken yeni mesaj sayfayı kaydırmaz; "Aşağı in" düğmesi sayısını gösterir. */
  const asagi = el("button", { type: "button", class: "bve-asagi", "aria-label": "En yeni mesaja in", hidden: true }, BVE.svg("M12 5v13M6 12.5l6 6 6-6", { "stroke-width": "2" }), el("span", { class: "bve-asagi__sayi", hidden: true }));
  let gorulmemis = 0;
  kaydir.after(asagi);
  function asagiYaz() {
    const uzak = kaydir.scrollHeight - kaydir.scrollTop - kaydir.clientHeight > 160;
    if (!uzak) gorulmemis = 0;
    asagi.hidden = !uzak;
    const s = asagi.lastChild;
    s.hidden = !gorulmemis;
    s.textContent = gorulmemis ? String(gorulmemis) : "";
    asagi.setAttribute("aria-label", gorulmemis ? gorulmemis + " yeni mesaj, en alta in" : "En yeni mesaja in");
  }
  kaydir.addEventListener("scroll", asagiYaz, { passive: true });
  asagi.addEventListener("click", function () { enAlta(true); metin.focus({ preventScroll: true }); });
  /** Yalnız canlı gelen ya da gönderilen balon hareketle girer; geçmiş yüklenirken hareket yok. */
  function balonGir(id) {
    const b = liste.querySelector('[data-id="' + id + '"]');
    if (!b || BVE.azalt() || !b.animate) return;
    b.animate([{ opacity: 0, transform: "translateY(10px) scale(0.98)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: "cubic-bezier(0.23,1,0.32,1)" });
  }
  function altta() { return kaydir.scrollHeight - kaydir.scrollTop - kaydir.clientHeight < 80; }

  function baslikCiz() {
    const c = konusma;
    const adBag = $("[data-akis-ad]");
    adBag.textContent = c.other.name;
    adBag.setAttribute("aria-label", c.other.name + ", profilini aç");
    [adBag, $("[data-akis-avatar]")].forEach(function (a) { a.href = "profil.html?konusma=" + c.id; });
    const ust = $("[data-akis-avatar]");
    if (ust.dataset.kim !== c.id + (c.other.avatar || "")) { ust.dataset.kim = c.id + (c.other.avatar || ""); ust.replaceChildren(avatar(c.other)); }
    const rol = $("[data-akis-rol]");
    const rolMetni = (c.other.online ? "Çevrimiçi · " : "") + ROL[c.other.role];
    if (rol.textContent !== rolMetni) rol.textContent = rolMetni;
    rol.classList.toggle("v2-sohbet__cevrimici", c.other.online);
    liste.querySelectorAll("[data-okundu]").forEach(okunduYaz);
    const resim = $("[data-esya-resim]");
    resim.hidden = !c.listing.image;
    if (c.listing.image && resim.getAttribute("src") !== c.listing.image) resim.src = c.listing.image;
    $("[data-esya-ad]").textContent = c.listing.title;
    $("[data-esya-fiyat]").textContent = BV.para(c.listing.dailyPriceKurus) + " / gün";
    $("[data-akis-alt]").replaceChildren(BV.gun(c.rental.start, true) + " – " + BV.gun(c.rental.end, true) + " ", BV.rozet(c.rental.status, c.rental.stageLabel));
    $("[data-ilan-bag]").href = "ilan.html?id=" + c.listing.id;
    $("[data-kira-bag]").href = "kiralama.html?id=" + c.rental.id;
    $("[data-gizlilik-not]").hidden = c.contactShared;
    const engelNot = $("[data-engel-not]");
    engelNot.hidden = !c.blocked;
    $("[data-engel-metin]").textContent = c.blocked === "by_me"
      ? "Bu kişiyi engelledin: ikiniz de bu konuşmaya yazamazsınız ve sana yeni talep gönderemez. Aktif bir kiralamanız varsa teslim için destek ekibine yazabilirsin."
      : c.blocked === "by_other" ? "Bu konuşmaya artık mesaj yazılamıyor." : "";
    const engelle = $("[data-engelle]");
    engelle.textContent = c.blocked === "by_me" ? "Engeli kaldır" : "Engelle";
    engelle.hidden = c.blocked === "by_other";
    form.hidden = !c.canWrite;
    $("[data-teklif-dugmeleri]").hidden = !c.canOffer; // iptal, ret ve süresi dolmuş kiralamada teklif yok
    const kapali = $("[data-kapali]");
    kapali.hidden = c.canWrite || Boolean(c.blocked);
    $("[data-kapali-metin]").textContent = "Bu kiralama kapandı; konuşma artık yalnız okunabilir. Bir sorun varsa destek talebi açabilirsin.";
    baslik(c.other.name + " · Mesajlar | BendeVar");
    if (secenek && secenek.degisti) secenek.degisti(c.id);
  }

  async function ac(id, odakla) {
    durdur();
    konusmaId = id;
    enEski = null;
    enYeni = 0;
    gorulmemis = 0;
    fotoVazgec();
    liste.replaceChildren();
    durumYaz("Yükleniyor…");
    menu.open = false;
    kok.classList.add("v2-mesaj--akista");
    $("[data-akis-bos]").hidden = true;
    $("[data-akis]").hidden = false;
    kap.querySelectorAll("[data-konusma]").forEach(function (a) {
      if (Number(a.getAttribute("data-konusma")) === id) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
    });
    try {
      const r = await BV.get("/api/conversations/" + id);
      if (konusmaId !== id) return;
      konusma = r.conversation;
      baslikCiz();
      ekle(r.messages, false);
      if (r.messages.length) { enEski = r.messages[0].id; enYeni = r.messages[r.messages.length - 1].id; }
      $("[data-eski]").hidden = !r.hasOlder;
      gecmisCiz(r.related || []);
      if (!r.messages.length) liste.append(el("li", { class: "v2-mesaj__liste-bos" }, r.conversation.clearedThrough
        ? "Bu sohbeti temizledin. Yeni mesajlar burada görünür; karşı taraf eski mesajları görmeye devam eder."
        : "Henüz mesaj yok. İlk mesajı sen yaz: teslim saati, yeri ya da eşyayla ilgili sorularını sorabilirsin."));
      durumYaz("");
      enAlta();
      asagiYaz();
      if (odakla && !BVE.azalt() && $("[data-akis]").animate) $("[data-akis]").animate([{ opacity: 0.2, transform: "translateX(8px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: "cubic-bezier(0.23,1,0.32,1)" });
      okundu();
      baslat();
      if (odakla) $("[data-akis-baslik]").focus();
    } catch (hata) {
      if (hata.status === 401) { BV.giriseGit(); return; }
      konusma = null;
      $("[data-akis]").hidden = true;
      const bos = $("[data-akis-bos]");
      bos.hidden = false;
      bos.querySelector("h2").textContent = hata.status === 404 ? "Konuşma bulunamadı" : "Konuşma açılamadı";
      bos.querySelector("p").textContent = hata.status === 404 ? "Bağlantı yanlış olabilir ya da bu konuşma senin hesabına ait değil." : hata.message;
    }
  }

  async function okundu() {
    if (!konusmaId || !enYeni || gizli || document.visibilityState !== "visible") return;
    try {
      await BV.post("/api/conversations/" + konusmaId + "/read", { lastMessageId: enYeni });
      const a = kap.querySelector('[data-konusma="' + konusmaId + '"] .v2-bolumler__sayi');
      if (a) { delete a.closest("li").dataset.okunmamis; a.remove(); }
      document.dispatchEvent(new CustomEvent("bendevar:okundu")); // başlıktaki sayı
    } catch (e) { /* okundu işareti bir sonraki yoklamada yeniden denenir */ }
  }

  async function yeniler() {
    if (!konusmaId) return;
    try {
      const r = await BV.get("/api/conversations/" + konusmaId + "?after=" + enYeni);
      const yeni = r.messages.filter(function (m) { return !liste.querySelector('[data-id="' + m.id + '"]'); });
      konusma = r.conversation;
      baslikCiz();
      teklifleriYenile(r.offers);
      if (yeni.length) {
        const asagida = altta();
        const bos = liste.querySelector(".v2-mesaj__liste-bos");
        if (bos) bos.remove();
        ekle(yeni, false);
        enYeni = yeni[yeni.length - 1].id;
        yeni.forEach(function (m) { balonGir(m.id); });
        const gelen = yeni.filter(function (m) { return !m.mine; }).length;
        if (asagida) enAlta(true); else { gorulmemis += gelen; asagiYaz(); }
        if (gelen) durumYaz(gelen === 1 ? "Yeni mesaj geldi." : gelen + " yeni mesaj geldi.");
        okundu();
      }
    } catch (e) { /* ağ kesintisi: bir sonraki yoklamada yeniden denenir */ }
  }
  let gizli = false; // küçük pencere kapalıyken yoklama yapılmaz
  function baslat() {
    durdur();
    if (!gizli && document.visibilityState === "visible") zamanlayici = setInterval(yeniler, YOKLAMA_MS);
  }
  function durdur() { if (zamanlayici) { clearInterval(zamanlayici); zamanlayici = null; } }
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && konusmaId && !gizli) { yeniler(); baslat(); } else durdur();
  });

  $("[data-eski]").addEventListener("click", async function (o) {
    const d = o.currentTarget;
    d.disabled = true;
    const yukseklik = kaydir.scrollHeight;
    try {
      const r = await BV.get("/api/conversations/" + konusmaId + "?before=" + enEski);
      ekle(r.messages, true);
      if (r.messages.length) enEski = r.messages[0].id;
      d.hidden = !r.hasOlder;
      kaydir.scrollTop = kaydir.scrollHeight - yukseklik; // okunan yer yerinde kalsın
    } catch (h) { durumYaz(h.message, true); }
    d.disabled = false;
  });

  /* ---------- Gönderme ---------- */
  const sayac = $("[data-sayac]");
  function sayacYaz() {
    sayac.textContent = metin.value.length + " / 2000";
    sayac.hidden = metin.value.length < 1500; // yalnız sınıra yaklaşınca
    metin.style.height = "auto"; // kutu yazdıkça uzar; en büyük boyu CSS sınırlar
    metin.style.height = metin.scrollHeight + "px";
  }
  metin.addEventListener("input", sayacYaz);
  metin.addEventListener("keydown", function (o) {
    // Bilgisayarda Enter gönderir, Shift + Enter alt satıra geçer; dokunmatik klavyede Enter hep alt satırdır
    if (o.key === "Enter" && !o.isComposing && (o.ctrlKey || o.metaKey || (!o.shiftKey && !o.altKey && matchMedia("(pointer: fine)").matches))) { o.preventDefault(); form.requestSubmit(); }
  });
  /* Gönderilen metin hemen "Gönderiliyor" balonu olarak görünür; sunucu kabul edince gerçek kayıtla değişir.
     Hata olursa balon kalır ve aynı anahtarla yeniden denenir (ikinci kopya oluşmaz). */
  function geciciBalon(m) {
    const alt = el("p", { class: "v2-mesaj__ek" }, "Gönderiliyor…");
    const li = el("li", { class: "v2-mesaj__balon v2-mesaj__balon--ben bve-gecici", "data-gun": gunAnahtari.format(new Date()) }, avatar(konusma.me),
      el("div", { class: "v2-sohbet__balon" }, el("p", { class: "v2-mesaj__metin" }, m), alt));
    const bos = liste.querySelector(".v2-mesaj__liste-bos");
    if (bos) bos.remove();
    liste.append(li);
    if (!BVE.azalt() && li.animate) li.animate([{ opacity: 0, transform: "translateY(10px) scale(0.98)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: "cubic-bezier(0.23,1,0.32,1)" });
    enAlta(true);
    return { li: li, alt: alt };
  }
  async function gonder(m, istemci, balon, hedef) {
    gonderiliyor = true;
    $("[data-gonder]").disabled = true;
    balon.li.classList.remove("bve-gecici--hata");
    balon.alt.replaceChildren("Gönderiliyor…");
    durumYaz("");
    try {
      const r = await BV.post("/api/conversations/" + hedef + "/messages", { body: m, clientKey: istemci });
      balon.li.remove();
      if (hedef !== konusmaId) return;
      if (!liste.querySelector('[data-id="' + r.message.id + '"]')) {
        ekle([r.message], false);
        enYeni = Math.max(enYeni, r.message.id);
      }
      enAlta();
      durumYaz(r.message.redacted ? "Gönderildi. Kiralama kesinleşmediği için iletişim bilgisi gizlendi." : "Gönderildi.");
      listeYukle().catch(function () {});
    } catch (h) {
      if (hedef !== konusmaId) return;
      if (h.status === 0 || h.status >= 500 || h.status === 429) {
        // Geçici sorun: metin balonda durur
        balon.li.classList.add("bve-gecici--hata");
        balon.alt.replaceChildren("Gönderilemedi. ",
          el("button", { type: "button", class: "v2-mesaj__bildir", onclick: function () { if (!gonderiliyor) gonder(m, istemci, balon, hedef); } }, "Yeniden dene"), " · ",
          el("button", { type: "button", class: "v2-mesaj__bildir", onclick: function () { balon.li.remove(); metin.value = m; sayacYaz(); metin.focus(); } }, "Düzenle"));
        durumYaz(h.message, true);
      } else {
        // Kural hatası (ör. telefon numarası): metin düzeltilsin diye kutuya döner
        balon.li.remove();
        if (!metin.value) { metin.value = m; sayacYaz(); }
        durumYaz(h.message, true);
        if (h.status === 401) BV.giriseGit();
        if (h.code === "BLOCKED" || h.code === "CONVERSATION_CLOSED") yeniler();
      }
    } finally {
      gonderiliyor = false;
      $("[data-gonder]").disabled = false;
    }
  }
  form.addEventListener("submit", async function (o) {
    o.preventDefault();
    if (gonderiliyor || !konusmaId) return;
    const m = metin.value.trim();
    if (secilenFoto) { fotoGonder(); return; }
    if (!m) { metin.setAttribute("aria-invalid", "true"); durumYaz("Göndermek için bir mesaj yaz.", true); metin.focus(); return; }
    metin.removeAttribute("aria-invalid");
    metin.value = "";
    sayacYaz();
    metin.focus();
    gonder(m, anahtar(), geciciBalon(m), konusmaId);
  });
  document.addEventListener("bendevar:cevrimici", function () {
    yeniler();
    const d = liste.querySelector(".bve-gecici--hata button");
    if (d) d.click();
  });

  /* ---------- Fotoğraf: önce önizleme, sonra gerçek ilerleme ---------- */
  let secilenFoto = null;
  const fotoGirdi = $("[data-foto-sec]");
  const fotoKutu = el("div", { class: "bve-foto-on", hidden: true });
  form.prepend(fotoKutu);
  function fotoVazgec() { secilenFoto = null; fotoKutu.hidden = true; fotoKutu.replaceChildren(); fotoGirdi.value = ""; }
  fotoGirdi.addEventListener("change", async function () {
    const dosya = fotoGirdi.files && fotoGirdi.files[0];
    if (!dosya || !konusmaId) return;
    if (dosya.size > 10 * 1024 * 1024) { durumYaz("Fotoğraf en çok 10 MB olabilir.", true); fotoGirdi.value = ""; return; }
    secilenFoto = { dosya: dosya, anahtar: anahtar(), konusma: konusmaId };
    const tuval = el("canvas", { class: "bve-foto-on__resim", width: 96, height: 72, role: "img", "aria-label": "Seçilen fotoğraf" });
    const cubuk = el("progress", { max: 1, value: 0, class: "bve-ilerleme", "aria-label": "Fotoğraf gönderiliyor", hidden: true });
    const yolla = el("button", { type: "button", class: "v2-mini v2-mini--ana", onclick: fotoGonder }, "Fotoğrafı gönder");
    secilenFoto.cubuk = cubuk;
    secilenFoto.yolla = yolla;
    fotoKutu.replaceChildren(tuval, el("div", { class: "bve-foto-on__ic" }, el("p", null, "Konum bilgisi silinerek gönderilir."), cubuk,
      el("div", { class: "bve-foto-on__dugme" }, yolla, el("button", { type: "button", class: "v2-mini", onclick: function () { fotoVazgec(); metin.focus(); } }, "Vazgeç"))));
    fotoKutu.hidden = false;
    yolla.focus();
    try {
      const b = await createImageBitmap(dosya, { imageOrientation: "from-image", resizeWidth: 192 });
      const o = Math.max(96 / b.width, 72 / b.height);
      tuval.getContext("2d").drawImage(b, (96 - b.width * o) / 2, (72 - b.height * o) / 2, b.width * o, b.height * o);
      b.close();
    } catch (e) { fotoVazgec(); durumYaz("Bu dosya açılamadı. JPEG, PNG ya da WebP seç.", true); }
  });
  async function fotoGonder() {
    const f = secilenFoto;
    if (!f || f.gidiyor) return;
    f.gidiyor = true;
    f.yolla.disabled = true;
    f.cubuk.hidden = false;
    const fd = new FormData();
    fd.append("dosya", f.dosya);
    durumYaz("Fotoğraf gönderiliyor…");
    try {
      const r = await BV.yukle("/api/conversations/" + f.konusma + "/images?anahtar=" + f.anahtar, fd, function (p) { if (p < 1) f.cubuk.value = p; else f.cubuk.removeAttribute("value"); });
      if (secilenFoto === f) fotoVazgec();
      if (f.konusma !== konusmaId) return;
      if (!liste.querySelector('[data-id="' + r.message.id + '"]')) { ekle([r.message], false); balonGir(r.message.id); }
      enYeni = Math.max(enYeni, r.message.id);
      enAlta(true);
      durumYaz("Fotoğraf gönderildi.");
      metin.focus();
    } catch (h) {
      f.gidiyor = false;
      f.cubuk.hidden = true;
      f.yolla.disabled = false;
      f.yolla.textContent = "Yeniden dene";
      durumYaz(h.message, true);
    }
  }

  /* ---------- Engelle / bildir ---------- */
  const diyalog = $("[data-diyalog]");
  let diyalogGonder = null;
  let diyalogAcan = null; // kapanınca odak buraya döner
  function diyalogAc(o) {
    $("[data-diyalog-baslik]").textContent = o.baslik;
    $("[data-diyalog-govde]").replaceChildren.apply($("[data-diyalog-govde]"), o.govde);
    $("[data-diyalog-hata]").textContent = "";
    const tamam = $("[data-diyalog-tamam]");
    tamam.textContent = o.tamam;
    tamam.disabled = false;
    diyalogGonder = o.gonder;
    diyalogAcan = o.acan || menuDugmesi;
    diyalog.showModal();
    $("[data-diyalog-vazgec]").focus();
  }
  $("[data-diyalog-form]").addEventListener("submit", async function (o) {
    o.preventDefault();
    const tamam = $("[data-diyalog-tamam]");
    tamam.disabled = true;
    try { await diyalogGonder(); diyalog.close(); } catch (h) { $("[data-diyalog-hata]").textContent = h.message; tamam.disabled = false; }
  });
  $("[data-diyalog-vazgec]").addEventListener("click", function () { diyalog.close(); });
  diyalog.addEventListener("close", function () { (diyalogAcan && diyalogAcan.isConnected ? diyalogAcan : menuDugmesi).focus(); });

  /* ---------- Aynı kişiyle önceki konuşmalar ve sohbeti temizle (2026-12-22) ---------- */
  function gecmisCiz(ilgili) {
    const kutu = $("[data-gecmis]");
    kutu.hidden = !ilgili.length;
    if (!ilgili.length) return;
    $("[data-gecmis-baslik]").textContent = konusma.other.name + " ile önceki konuşmalar (" + ilgili.length + ")";
    $("[data-gecmis-liste]").replaceChildren.apply($("[data-gecmis-liste]"), ilgili.map(function (x) {
      const a = el("a", { href: "mesajlar.html?konusma=" + x.id },
        el("span", { class: "v2-mesaj__ilan" }, x.listing.title + " · " + BV.gun(x.rental.start, true) + " – " + BV.gun(x.rental.end, true)),
        el("span", { class: "v2-mesaj__onizleme" }, (x.rental.stageLabel ? x.rental.stageLabel + " · " : "") + x.messageCount + " mesaj" + (x.lastPreview ? " · " + x.lastPreview : "")));
      a.addEventListener("click", function (o) {
        if (o.metaKey || o.ctrlKey || o.shiftKey || o.button !== 0) return;
        o.preventDefault();
        adres(a.href);
        ac(x.id, true);
      });
      return el("li", null, a);
    }));
  }

  $("[data-temizle]").addEventListener("click", function () {
    if (!konusma) return;
    diyalogAc({
      baslik: "Sohbeti temizle",
      govde: [
        el("p", null, "Bu konuşmadaki mesajlar yalnız senin ekranından kaldırılır."),
        el("ul", { class: "v2-kira__kurallar" },
          el("li", null, konusma.other.name + " mesajları görmeye devam eder."),
          el("li", null, "Kayıtlar silinmez: bir anlaşmazlık ya da şikâyet olursa ekip inceleyebilir."),
          el("li", null, "Yeni mesajlar her zamanki gibi gelir.")),
      ],
      tamam: "Temizle",
      gonder: async function () {
        await BV.post("/api/conversations/" + konusmaId + "/clear");
        await ac(konusmaId, false);
        listeYukle();
        durumYaz("Sohbet temizlendi.");
      },
    });
  });

  $("[data-engelle]").addEventListener("click", function () {
    if (!konusma) return;
    if (konusma.blocked === "by_me") {
      diyalogAc({
        baslik: konusma.other.name + " için engeli kaldır",
        govde: [el("p", null, "Engel kalkınca ikiniz de bu konuşmaya yeniden yazabilirsiniz ve sana yeniden talep gönderebilir.")],
        tamam: "Engeli kaldır",
        gonder: async function () { const r = await BV.del("/api/conversations/" + konusmaId + "/block"); konusma = r.conversation; baslikCiz(); durumYaz("Engel kaldırıldı."); },
      });
      return;
    }
    diyalogAc({
      baslik: konusma.other.name + " adlı kişiyi engelle",
      govde: [
        el("p", null, "Engellediğinde:"),
        el("ul", { class: "v2-kira__kurallar" },
          el("li", null, "İkiniz de bu konuşmaya yazamazsınız."),
          el("li", null, "Sana ya da ilanlarına yeni kiralama talebi gönderemez."),
          el("li", null, "Süren kiralamalar kendiliğinden iptal olmaz; iptal kuralları aynen geçerlidir.")),
        el("p", { class: "v2-alan__ipucu" }, "Engellediğini karşı tarafa söylemeyiz. Engeli Hesabım › Ayarlar'dan kaldırabilirsin. Taciz ya da dolandırıcılık varsa ayrıca bildir."),
      ],
      tamam: "Engelle",
      gonder: async function () { const r = await BV.post("/api/conversations/" + konusmaId + "/block"); konusma = r.conversation; baslikCiz(); durumYaz("Engellendi."); },
    });
  });

  $("[data-kisi-bildir]").addEventListener("click", function () {
    if (!konusma) return;
    window.BVBildir.ac({
      baslik: konusma.other.name + " adlı kişiyi bildir",
      hedef: { targetType: "user", rentalId: konusma.rental.id },
      nedenler: ["off_platform_payment", "scam", "harassment", "unsafe", "spam", "other"],
      acan: menuDugmesi,
      sonra: function (t) { durumYaz(t); },
      kap: pencere ? kap : null,
    });
  });

  /* ---------- Geri gezinti ---------- */
  $("[data-listeye-don]").addEventListener("click", function (o) {
    if (o.metaKey || o.ctrlKey || o.shiftKey || o.button !== 0) return;
    o.preventDefault();
    adres("mesajlar.html");
    kapat();
  });
  function kapat() {
    durdur();
    konusmaId = null;
    konusma = null;
    kok.classList.remove("v2-mesaj--akista");
    $("[data-akis]").hidden = true;
    $("[data-akis-bos]").hidden = false;
    baslik("Mesajlar | BendeVar");
    if (secenek && secenek.degisti) secenek.degisti(null);
    listeYukle().catch(function () {});
    const ilk = kap.querySelector("[data-konusmalar] a");
    (ilk || $("#sayfa-basligi")).focus();
  }
  if (!pencere) window.addEventListener("popstate", function () {
    const k = Number(new URLSearchParams(location.search).get("konusma"));
    if (Number.isInteger(k) && k > 0) ac(k, true); else kapat();
  });

  /* ---------- Başlangıç ---------- */
  BV.oturum().then(async function (o) {
    if (!o) { goster("[data-api-yok]"); return; }
    if (!o.authenticated) {
      const g = $("[data-giris-gerek]");
      g.querySelector("[data-giris-bag]").href = "giris.html?donus=" + encodeURIComponent("mesajlar.html" + location.search);
      goster("[data-giris-gerek]");
      return;
    }
    try {
      // ?kiralama=N: kiralamanın konuşmasını aç (yoksa oluşur), adresi ?konusma= ile değiştir
      const kira = Number(parametre.get("kiralama"));
      let hedef = Number(parametre.get("konusma"));
      if (Number.isInteger(kira) && kira > 0) {
        try {
          hedef = (await BV.post("/api/rentals/" + kira + "/conversation")).conversation.id;
          if (!pencere) history.replaceState(null, "", "mesajlar.html?konusma=" + hedef);
        } catch (h) {
          if (h.status !== 404) throw h;
          hedef = 0;
        }
      }
      await listeYukle();
      goster("[data-mesajlar]");
      // Küçük pencere doğrudan yazışmayla açılır: okunmamış olan, yoksa en son yazışılan
      if (pencere && !(hedef > 0) && konusmalar.length) hedef = (konusmalar.find(function (c) { return c.unread; }) || konusmalar[0]).id;
      if (Number.isInteger(hedef) && hedef > 0) await ac(hedef, false);
      if (secenek && secenek.hazir) secenek.hazir();
    } catch (h) {
      goster("[data-api-yok]");
      $("[data-api-yok] p").textContent = h.message;
    }
  });

  return {
    ac: ac,
    odakla: function () { (form.hidden || !konusmaId ? $("[data-akis-baslik]") : metin).focus({ preventScroll: true }); },
    kiralama: async function (id) { const k = (await BV.post("/api/rentals/" + id + "/conversation")).conversation.id; await ac(k, false); },
    gizle: function () { gizli = true; durdur(); },
    goster: function () { gizli = false; if (konusmaId) { yeniler(); okundu(); baslat(); altaOtur(); } else listeYukle().catch(function () {}); },
  };
  };

  if (document.querySelector("[data-mesajlar]")) window.BVMesajlar(document);
})();
