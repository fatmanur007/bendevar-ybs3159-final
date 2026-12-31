/* =====================================================================
   BendeVar 2.0 — Yönetim alanı çekirdeği (yonetim.js) · P10 → P11
   ---------------------------------------------------------------------
   window.BVY: bölüm kaydı (rol → görünür bölüm), tablo, sayfalama, ayrıntı
   penceresi ve gerekçe formu. Bölümler js/yonetim-kayitlar.js ve
   js/yonetim-analitik.js'te kaydolur; burada P10'dan gelen destek talepleri
   (#talepler) ve şikâyetler (#sikayetler) durur.
   Yetki sunucuda denetlenir; rol yalnız hangi bölümün gösterileceğini seçer.
   ===================================================================== */
(function () {
  "use strict";

  const BV = window.BV;
  const kok = document.querySelector("[data-yonetim]");
  if (!BV || !kok) return;
  const el = BV.el;
  const $ = function (s) { return document.querySelector(s); };
  // replaceChildren null/false değerleri "null" metni olarak yazar; önce ayıkla
  const koy = function (kap) { kap.replaceChildren.apply(kap, Array.prototype.slice.call(arguments, 1).filter(function (c) { return c != null && c !== false; })); };
  const an = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });
  const zaman = function (iso) { return iso ? el("time", { datetime: iso }, an.format(new Date(iso))) : "—"; };
  const ONCELIK = { urgent: "Acil", high: "Yüksek", normal: "Normal", low: "Düşük" };
  const HEDEF = { user: "Kişi", message: "Mesaj", review: "Değerlendirme" };
  const SIKAYET_DURUM = { open: "Açık", reviewing: "İnceleniyor", resolved: "Haklı bulundu", dismissed: "Reddedildi" };

  let sayfa = 1;
  let seciliId = null;
  let secili = null;

  function goster(secici) {
    $("[data-yukleniyor]").hidden = true;
    const e = $(secici);
    if (e) e.hidden = false;
  }
  function yaz(kutu, m, hata) { kutu.classList.toggle("v2-durum--hata", Boolean(hata)); kutu.textContent = m || ""; }

  /* ---------- Ortak araçlar (BVY) ---------- */
  const BVY = {
    el: el, koy: koy, zaman: zaman, yaz: yaz, roller: [], ben: null,
    bolumler: {},
    /** ad: bölüm kimliği (id), roller: görebilen roller, yukle(): ilk açılışta, yenile(): tekrar açılışta. */
    bolum: function (ad, tanim) { BVY.bolumler[ad] = tanim; },
    rolVar: function () { return Array.prototype.some.call(arguments, function (r) { return BVY.roller.indexOf(r) !== -1; }); },
    /** Erişilebilir tablo: yatay kaydırılan, adlandırılmış bölge içinde. sutunlar: [{ ad, sayi }]. */
    tablo: function (etiket, sutunlar, satirlar, bosMetin) {
      if (!satirlar.length) return el("div", { class: "v2-bos v2-bos--ince" }, el("p", null, bosMetin || "Bu süzgeçle kayıt yok."));
      return el("div", { class: "v2-tablo-kap", tabindex: 0, role: "region", "aria-label": etiket },
        el("table", { class: "v2-tablo" },
          el("caption", { class: "v2-gizli" }, etiket),
          el("thead", null, el("tr", null, ...sutunlar.map(function (c) { return el("th", { scope: "col", class: c.sayi ? "v2-sayi" : null }, c.ad); }))),
          el("tbody", null, ...satirlar.map(function (hucreler) {
            return el("tr", null, ...hucreler.map(function (h, i) {
              const ilk = i === 0;
              return el(ilk ? "th" : "td", { scope: ilk ? "row" : null, class: sutunlar[i] && sutunlar[i].sayi ? "v2-sayi" : null }, ...(Array.isArray(h) ? h : [h]));
            }));
          }))));
    },
    /** Önceki / sonraki sayfa; r: { page, pageCount, total }. */
    sayfalar: function (kap, r, git) {
      koy(kap,
        r.page > 1 ? el("button", { class: "v2-mini", type: "button", onclick: function () { git(r.page - 1); } }, "Önceki sayfa") : null,
        el("span", { class: "v2-sayfalar__bilgi" }, Number(r.total).toLocaleString("tr-TR") + " kayıt" + (r.pageCount > 1 ? " · sayfa " + r.page + " / " + r.pageCount : "")),
        r.page < r.pageCount ? el("button", { class: "v2-mini", type: "button", onclick: function () { git(r.page + 1); } }, "Sonraki sayfa") : null);
    },
    /** Liste yüklenirken eski çizimi soluk tutar (yerleşim zıplamaz). */
    yukleniyor: function (kap, acik) { kap.classList.toggle("v2-soluk", acik); kap.setAttribute("aria-busy", acik ? "true" : "false"); },
    formVeri: function (form) {
      const v = {};
      Array.prototype.forEach.call(form.elements, function (g) { if (g.name && g.value !== "" && !g.disabled) v[g.name] = g.value.trim(); });
      return v;
    },
    sorgu: function (v) {
      const q = Object.keys(v).filter(function (k) { return v[k] !== "" && v[k] != null; })
        .map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(v[k]); }).join("&");
      return q ? "?" + q : "";
    },
    /** Gerekçeli işlem formu. alanlar: [{ ad, etiket, tur, secenekler, en, ipucu, zorunlu }]. */
    form: function (o) {
      const kimlik = "f" + Math.random().toString(36).slice(2, 8);
      const durum = el("p", { class: "v2-durum", role: "status", "aria-live": "polite" });
      const form = el("form", { class: "v2-form v2-islem-form", novalidate: true });
      if (o.baslik) form.append(el("h4", null, o.baslik));
      if (o.aciklama) form.append(el("p", { class: "v2-alan__ipucu" }, o.aciklama));
      o.alanlar.forEach(function (a) {
        const id = kimlik + "-" + a.ad;
        const ipucuId = a.ipucu ? id + "-ipucu" : null;
        let girdi;
        if (a.tur === "select") {
          girdi = el("select", { id: id, name: a.ad, disabled: a.kilitli || null }, ...a.secenekler.map(function (s) { return el("option", { value: s.deger, selected: s.secili || null }, s.ad); }));
        } else if (a.tur === "textarea") {
          girdi = el("textarea", { id: id, name: a.ad, rows: a.satir || 3, maxlength: a.en || 1000, required: a.zorunlu || null }, a.deger || null);
        } else {
          girdi = el("input", { id: id, name: a.ad, type: a.tur || "text", inputmode: a.inputmode || null, maxlength: a.en || null, required: a.zorunlu || null, disabled: a.kilitli || null, autocomplete: "off", value: a.deger != null ? a.deger : null });
        }
        if (ipucuId) girdi.setAttribute("aria-describedby", ipucuId + " " + id + "-hata");
        else girdi.setAttribute("aria-describedby", id + "-hata");
        form.append(el("div", { class: "v2-alan" }, el("label", { for: id }, a.etiket + (a.kilitli ? " (kilitli)" : "")), girdi,
          a.ipucu ? el("p", { class: "v2-alan__ipucu", id: ipucuId }, a.ipucu) : null,
          el("p", { class: "v2-alan__hata", id: id + "-hata", "data-hata-icin": a.ad, hidden: true })));
      });
      const dugme = el("button", { class: o.tehlike ? "v2-mini v2-mini--tehlike" : "v2-mini v2-mini--ana", type: "submit" }, o.dugme);
      form.append(el("div", { class: "v2-kira__eylemler" }, dugme), durum);
      form.addEventListener("submit", async function (e) {
        e.preventDefault();
        const v = BVY.formVeri(form);
        const hatalar = o.dogrula ? o.dogrula(v) : null;
        if (hatalar && Object.keys(hatalar).length) {
          const ilk = BV.alanHatalari(form, hatalar);
          yaz(durum, Object.values(hatalar)[0], true);
          if (ilk) ilk.focus();
          return;
        }
        BV.alanHatalari(form, {});
        dugme.disabled = true;
        yaz(durum, "Kaydediliyor…");
        try {
          const m = (await o.gonder(v)) || o.basari || "Kaydedildi.";
          // Form, ayrıntı penceresi yeniden çizilince sayfadan kalkar: sonuç pencerenin durum satırına yazılır
          if (form.isConnected) yaz(durum, m); else BVY.durumDuyur(m);
        } catch (h) {
          const ilk = h.fields ? BV.alanHatalari(form, h.fields) : null;
          yaz(durum, h.fields ? Object.values(h.fields)[0] : h.message, true);
          if (ilk) ilk.focus();
        }
        dugme.disabled = false;
      });
      return form;
    },
  };
  window.BVY = BVY;

  /* ---------- Ayrıntı penceresi ---------- */
  const detay = $("[data-detay]");
  const detayGovde = $("[data-detay-govde]");
  let detayYenile = null;
  /** baslik + yukle(): Promise<Node[]>. Pencere açık kalırken yenile() ile yeniden çizilir. */
  BVY.detay = async function (baslik, yukle) {
    $("[data-detay-baslik]").textContent = baslik;
    detayYenile = async function () {
      BVY.yukleniyor(detayGovde, true);
      try {
        const icerik = await yukle();
        koy.apply(null, [detayGovde].concat(icerik));
        // Odaktaki düğme yeniden çizimle kalktıysa odak pencere başlığına döner (klavye kaybolmaz)
        if (!detay.contains(document.activeElement)) $("[data-detay-baslik]").focus();
      } catch (h) {
        koy(detayGovde, el("p", { class: "v2-durum v2-durum--hata" }, h.message));
      }
      BVY.yukleniyor(detayGovde, false);
    };
    koy(detayGovde, el("p", { class: "v2-durum" }, "Yükleniyor…"));
    BVY.durumDuyur("");
    if (!detay.open) detay.showModal();
    $("[data-detay-baslik]").focus();
    await detayYenile();
  };
  BVY.durumDuyur = function (m, hata) { yaz($("[data-detay-durum]"), m, hata); };
  BVY.detayYenile = function () { return detayYenile ? detayYenile() : null; };
  BVY.detayKapat = function () { detay.close(); };
  $("[data-detay-kapat]").addEventListener("click", function () { detay.close(); });
  detay.addEventListener("click", function (e) { if (e.target === detay) detay.close(); });
  detay.addEventListener("close", function () { if (BVY.detayKapaninca) { const f = BVY.detayKapaninca; BVY.detayKapaninca = null; f(); } });

  /* ---------- Bölümler (rol → görünür bölüm) ---------- */
  const yuklendi = {};
  function gorunur(ad) { const b = BVY.bolumler[ad]; return b && BVY.rolVar.apply(null, b.roller); }
  function sekmeAc(ad, odakla) {
    // Varsayılan: menüdeki ilk görünür bölüm (kayıt sırası değil)
    if (!gorunur(ad)) ad = Array.prototype.map.call(document.querySelectorAll("[data-sekme]"), function (a) { return a.getAttribute("data-sekme"); }).filter(gorunur)[0];
    document.querySelectorAll("[data-bolum]").forEach(function (b) { b.hidden = b.id !== ad; });
    document.querySelectorAll("[data-sekme]").forEach(function (a) {
      if (a.getAttribute("data-sekme") === ad) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    const b = BVY.bolumler[ad];
    if (!b) return; // oturum açılmadan ya da rol yokken: gösterilecek bölüm yok
    if (!yuklendi[ad]) { yuklendi[ad] = true; b.yukle(); } else if (b.yenile) b.yenile();
    if (odakla) document.getElementById(ad + "-baslik").focus();
  }
  BVY.ac = function (ad) { if (location.hash === "#" + ad) sekmeAc(ad, true); else location.hash = ad; };
  window.addEventListener("hashchange", function () { sekmeAc(location.hash.slice(1), true); });

  /* ---------- Destek kuyruğu ---------- */
  async function kuyrukYukle() {
    const kap = $("[data-kuyruk]");
    const durum = $("[data-durum-filtre]").value;
    try {
      const r = await BV.get("/api/admin/support/tickets?page=" + sayfa + (durum ? "&status=" + durum : ""));
      if (!r.tickets.length) {
        kap.replaceChildren(el("div", { class: "v2-bos" }, el("h3", null, "Bu görünümde talep yok"), el("p", null, "Filtreyi değiştirerek kapanmış talepleri görebilirsin.")));
      } else {
        kap.replaceChildren(el("div", { class: "v2-tablo-kap", tabindex: 0, role: "region", "aria-label": "Destek talepleri tablosu" },
          el("table", { class: "v2-tablo" },
            el("caption", { class: "v2-gizli" }, "Destek talepleri, toplam " + r.total),
            el("thead", null, el("tr", null, ...["Talep", "Kullanıcı", "Öncelik", "Durum", "İlk yanıt hedefi", "Güncelleme"].map(function (b) { return el("th", { scope: "col" }, b); }))),
            el("tbody", null, ...r.tickets.map(function (t) {
              const a = el("a", { href: "#talepler", "aria-current": t.id === seciliId ? "true" : null }, "#" + t.id + " " + t.subject);
              a.addEventListener("click", function (o) { o.preventDefault(); sec(t.id); });
              return el("tr", null,
                el("td", null, a, el("span", { class: "v2-tablo__ek" }, t.categoryLabel + (t.rental ? " · kiralama #" + t.rental.id : ""))),
                el("td", null, t.user.name),
                el("td", null, BV.rozet(t.priority, ONCELIK[t.priority])),
                el("td", null, BV.rozet(t.status, t.statusLabel)),
                el("td", null, t.firstResponseAt ? "Yanıtlandı" : zaman(t.firstResponseDueAt), t.overdue ? el("span", { class: "v2-tablo__ek" }, "Hedef geçti") : null),
                el("td", null, zaman(t.updatedAt)));
            })))));
      }
      const s = $("[data-sayfalar]");
      koy(s,
        sayfa > 1 ? el("button", { class: "v2-mini", type: "button", onclick: function () { sayfa -= 1; kuyrukYukle(); } }, "Önceki sayfa") : null,
        r.pageCount > 1 ? el("span", null, "Sayfa " + sayfa + " / " + r.pageCount) : null,
        sayfa < r.pageCount ? el("button", { class: "v2-mini", type: "button", onclick: function () { sayfa += 1; kuyrukYukle(); } }, "Sonraki sayfa") : null);
    } catch (h) {
      kap.replaceChildren(el("p", { class: "v2-durum v2-durum--hata" }, h.message));
    }
  }
  $("[data-durum-filtre]").addEventListener("change", function () { sayfa = 1; kuyrukYukle(); });

  function seciliCiz(v) {
    secili = v;
    const t = v.ticket;
    $("[data-secili-baslik]").textContent = "#" + t.id + " " + t.subject;
    $("[data-secili-bos]").hidden = true;
    $("[data-secili-ic]").hidden = false;
    koy($("[data-secili-ust]"), BV.rozet(t.status, t.statusLabel), BV.rozet(t.priority, ONCELIK[t.priority]),
      el("span", null, t.categoryLabel + " · " + t.user.name + (t.assignedTo ? " · üstlenen: " + t.assignedTo.name : "")),
      t.rental ? el("span", null, " · kiralama #" + t.rental.id + " (" + t.rental.statusLabel.toLocaleLowerCase("tr-TR") + ")") : null);
    $("[data-secili-gecmis]").replaceChildren.apply($("[data-secili-gecmis]"), v.messages.map(function (m) {
      return el("li", { class: m.staff ? "v2-gecmis--ekip" : null },
        el("p", { class: "v2-gecmis__kim" }, m.author + " · ", zaman(m.createdAt)),
        m.body ? el("p", { class: "v2-mesaj__metin" }, m.body) : null,
        m.image ? el("a", { class: "v2-mesaj__resim", href: m.image.src, target: "_blank", rel: "noopener" },
          el("img", { src: m.image.thumb, alt: "Kullanıcının eklediği fotoğraf", width: m.image.width, height: m.image.height, loading: "lazy" })) : null);
    }));
    $("[data-ekip-yanit]").hidden = t.status === "closed";
    $("[data-oncelik]").value = t.priority;
    $("[data-kapat-talep]").hidden = t.status === "closed";
  }
  async function sec(id) {
    seciliId = id;
    const durum = $("[data-secili-durum]");
    yaz(durum, "Yükleniyor…");
    try {
      seciliCiz(await BV.get("/api/admin/support/tickets/" + id));
      yaz(durum, "");
      document.querySelectorAll("[data-kuyruk] a").forEach(function (a) {
        if (a.textContent.indexOf("#" + id + " ") === 0) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
      });
      $("[data-secili-baslik]").focus();
    } catch (h) { yaz(durum, h.message, true); }
  }
  async function guncelle(govde, basari) {
    const durum = $("[data-secili-durum]");
    try {
      seciliCiz(await BV.patch("/api/admin/support/tickets/" + seciliId, govde));
      yaz(durum, basari);
      kuyrukYukle();
    } catch (h) { yaz(durum, h.message, true); }
  }
  $("[data-ekip-yanit]").addEventListener("submit", async function (o) {
    o.preventDefault();
    const f = o.currentTarget;
    const m = f.elements.body.value.trim();
    const durum = $("[data-secili-durum]");
    if (!m) { f.elements.body.setAttribute("aria-invalid", "true"); yaz(durum, "Yanıt boş olamaz.", true); f.elements.body.focus(); return; }
    f.elements.body.removeAttribute("aria-invalid");
    const d = f.querySelector("button");
    d.disabled = true;
    try {
      seciliCiz(await BV.post("/api/admin/support/tickets/" + seciliId + "/messages", { body: m, status: f.elements.status.value }));
      f.elements.body.value = "";
      yaz(durum, "Yanıt gönderildi; kullanıcıya bildirim gitti.");
      kuyrukYukle();
    } catch (h) { yaz(durum, h.message, true); }
    d.disabled = false;
  });
  $("[data-oncelik]").addEventListener("change", function (o) { guncelle({ priority: o.currentTarget.value }, "Öncelik değişti."); });
  $("[data-ustlen]").addEventListener("click", function () { guncelle({ assign: "me" }, "Talebi üstlendin."); });
  $("[data-kapat-talep]").addEventListener("click", function () { guncelle({ status: "closed" }, "Talep kapatıldı."); });

  /* ---------- Şikâyetler ---------- */
  const sikayetDurum = $("[data-sikayet-durum]");
  async function sikayetYukle() {
    const gorunum = $("[data-sikayet-gorunum]").value;
    try {
      const r = await BV.get("/api/admin/reports?view=" + gorunum);
      const kap = $("[data-sikayetler]");
      kap.replaceChildren(r.reports.length ? el("ul", { class: "v2-satirlar" }, ...r.reports.map(sikayetKarti))
        : el("p", { class: "v2-alan__ipucu" }, gorunum === "open" ? "Açık şikâyet yok." : "Sonuçlanmış şikâyet yok."));
      const ik = $("[data-ilan-bildirimleri]");
      ik.replaceChildren(r.listingReports.length ? el("ul", { class: "v2-satirlar" }, ...r.listingReports.map(ilanKarti))
        : el("p", { class: "v2-alan__ipucu" }, gorunum === "open" ? "Açık ilan bildirimi yok." : "Sonuçlanmış ilan bildirimi yok."));
    } catch (h) { yaz(sikayetDurum, h.message, true); }
  }
  $("[data-sikayet-gorunum]").addEventListener("change", sikayetYukle);

  function sikayetKarti(s) {
    const acik = s.status === "open" || s.status === "reviewing";
    const notId = "sikayet-not-" + s.id;
    const icerik = s.message
      ? el("blockquote", { class: "v2-alinti" }, s.message.hidden ? "(gizlendi) " : "", s.message.body || (s.message.image ? "[fotoğraf]" : ""))
      : s.review ? el("blockquote", { class: "v2-alinti" }, (s.review.hidden ? "(gizlendi) " : "") + s.review.rating + "/5 · " + (s.review.body || "Yorum metni yok"))
      : null;
    const gonder = async function (dugme, govde, basari) {
      const not = document.getElementById(notId);
      if (not && not.value.trim()) govde.note = not.value.trim();
      dugme.disabled = true;
      try {
        await BV.patch("/api/admin/reports/" + s.id, govde);
        yaz(sikayetDurum, basari);
        sikayetYukle();
      } catch (h) { yaz(sikayetDurum, h.message, true); dugme.disabled = false; if (not && h.status === 400) not.focus(); }
    };
    return el("li", { class: "v2-kutu v2-talep-satir" },
      el("p", { class: "v2-talep-satir__ust" }, BV.rozet(s.status === "dismissed" ? "dismissed" : s.status, SIKAYET_DURUM[s.status]),
        el("span", null, HEDEF[s.targetType] + " · " + s.reasonLabel + " · #" + s.id + " · "), zaman(s.createdAt)),
      el("p", null, "Bildirilen: ", el("strong", null, s.reportedUser.name), " · Bildiren: " + s.reporter.name + (s.rentalId ? " · kiralama #" + s.rentalId : "")),
      icerik,
      s.details ? el("p", null, "Açıklama: ", el("span", { class: "v2-mesaj__metin" }, s.details)) : null,
      s.resolutionNote ? el("p", { class: "v2-alan__ipucu" }, "Karar notu: " + s.resolutionNote) : null,
      acik ? el("div", { class: "v2-alan" }, el("label", { for: notId }, "Karar notu"), el("textarea", { id: notId, rows: 2, maxlength: 1000 }),
        el("p", { class: "v2-alan__ipucu" }, "İçerik gizlenirken zorunlu; neden olarak yazarına da gösterilir.")) : null,
      acik ? el("div", { class: "v2-kira__eylemler" },
        s.status === "open" ? el("button", { class: "v2-mini", type: "button", onclick: function (o) { gonder(o.currentTarget, { status: "reviewing" }, "İncelemeye alındı."); } }, "İncelemeye al") : null,
        (s.message && !s.message.hidden) || (s.review && !s.review.hidden)
          ? el("button", { class: "v2-mini v2-mini--tehlike", type: "button", onclick: function (o) { gonder(o.currentTarget, { status: "resolved", hideContent: true }, "Haklı bulundu; içerik gizlendi."); } }, "Haklı bul ve gizle") : null,
        el("button", { class: "v2-mini", type: "button", onclick: function (o) { gonder(o.currentTarget, { status: "resolved" }, "Haklı bulundu."); } }, "Haklı bul"),
        el("button", { class: "v2-mini", type: "button", onclick: function (o) { gonder(o.currentTarget, { status: "dismissed" }, "Reddedildi."); } }, "Reddet")) : null);
  }

  function ilanKarti(b) {
    const acik = b.status === "open" || b.status === "reviewing";
    const gonder = async function (dugme, durum, basari) {
      dugme.disabled = true;
      try {
        await BV.patch("/api/admin/listing-reports/" + b.id, { status: durum });
        yaz(sikayetDurum, basari);
        sikayetYukle();
      } catch (h) { yaz(sikayetDurum, h.message, true); dugme.disabled = false; }
    };
    return el("li", { class: "v2-kutu v2-talep-satir" },
      el("p", { class: "v2-talep-satir__ust" }, BV.rozet(b.status, SIKAYET_DURUM[b.status]), el("span", null, "İlan · " + b.reasonLabel + " · #" + b.id + " · "), zaman(b.createdAt)),
      el("p", null, el("a", { href: "ilan.html?id=" + b.listing.id }, b.listing.title), " · ilan #" + b.listing.id),
      b.details ? el("p", null, "Açıklama: ", el("span", { class: "v2-mesaj__metin" }, b.details)) : null,
      el("p", null, el("a", { href: "#ilanlar", onclick: function (o) { o.preventDefault(); BVY.ilanAc && BVY.ilanAc(b.listing.id); } }, "İlan kararını aç (askıya alma, gerekçe)")),
      acik ? el("div", { class: "v2-kira__eylemler" },
        b.status === "open" ? el("button", { class: "v2-mini", type: "button", onclick: function (o) { gonder(o.currentTarget, "reviewing", "İncelemeye alındı."); } }, "İncelemeye al") : null,
        el("button", { class: "v2-mini", type: "button", onclick: function (o) { gonder(o.currentTarget, "resolved", "Haklı bulundu."); } }, "Haklı bul"),
        el("button", { class: "v2-mini", type: "button", onclick: function (o) { gonder(o.currentTarget, "dismissed", "Reddedildi."); } }, "Reddet")) : null);
  }

  BVY.bolum("talepler", { roller: ["admin", "ops"], yukle: kuyrukYukle, yenile: kuyrukYukle });
  BVY.bolum("sikayetler", { roller: ["admin", "ops"], yukle: sikayetYukle, yenile: sikayetYukle });

  /* ---------- Başlangıç: bütün bölüm betikleri kaydolduktan sonra ---------- */
  const ROL_ADI = { admin: "Yönetici", ops: "Operasyon", marketing: "Pazarlama" };
  document.addEventListener("DOMContentLoaded", function () {
    BV.oturum().then(function (o) {
      if (!o) { goster("[data-api-yok]"); return; }
      if (!o.authenticated) {
        const g = $("[data-giris-gerek]");
        g.querySelector("[data-giris-bag]").href = "giris.html?donus=" + encodeURIComponent("yonetim.html" + location.hash);
        goster("[data-giris-gerek]");
        return;
      }
      BVY.ben = o.user;
      BVY.roller = (o.user && o.user.roles) || [];
      if (!BVY.rolVar("admin", "ops", "marketing")) { goster("[data-yetki-yok]"); return; }
      // Görülemeyen bölümün bağlantısı menüde hiç çizilmez; boş kalan grup gizlenir
      document.querySelectorAll("[data-sekme]").forEach(function (a) { a.parentElement.hidden = !gorunur(a.getAttribute("data-sekme")); });
      document.querySelectorAll("[data-nav-grup]").forEach(function (g) {
        g.hidden = !Array.prototype.some.call(g.querySelectorAll("[data-sekme]"), function (a) { return !a.parentElement.hidden; });
      });
      $("[data-rol-ozet]").textContent = "Rolün: " + BVY.roller.map(function (r) { return ROL_ADI[r]; }).filter(Boolean).join(", ") +
        ". Gördüğün bölümler rolüne göre; her işlem sunucuda yeniden denetlenir ve denetim kaydına yazılır.";
      goster("[data-yonetim]");
      sekmeAc(location.hash.slice(1), false);
    });
  });
})();
