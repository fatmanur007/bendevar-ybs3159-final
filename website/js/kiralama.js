/* =====================================================================
   BendeVar 2.0 — Kiralama ayrıntısı (kiralama.js) · P08 + P09 ödeme
   ---------------------------------------------------------------------
   kiralama.html?id=N. Kiracı ve eşya sahibi aynı sayfayı görür; hangi
   düğmenin çıkacağını sunucunun döndürdüğü "actions" listesi belirler
   (sunucu her adımda aynı kuralı yeniden denetler).
   Veri: GET /api/rentals/:id. Eylemler: approve, reject, withdraw,
   cancel, handover, return, evidence, damage, deposit-claim(/respond).
   P10: mesajlar (mesajlar.html?kiralama=N), kişiyi bildir (bildir.js),
   değerlendirme yaz / düzenle / kaldır (POST/PATCH/DELETE /api/rentals/:id/review).
   Ödeme odeme.html'de (P09). Bu ortamda ödeme TEST simülasyonudur:
   ödeme kutusunda ve kurallarda gerçek para hareketi olmadığı yazar.
   Sunucudan gelen metin DOM'a yalnız textContent ile yazılır (BV.el).
   ===================================================================== */
(function () {
  "use strict";

  const BV = window.BV;
  const kok = document.querySelector("[data-kira]");
  if (!BV || !kok) return;
  const el = BV.el;
  const $ = function (s) { return document.querySelector(s); };
  const id = Number(new URLSearchParams(location.search).get("id"));

  const anBicim = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });
  const an = function (iso) { return iso ? anBicim.format(new Date(iso)) : "—"; };
  const ROL = { renter: "kiracı", owner: "eşya sahibi", system: "sistem", ops: "destek ekibi", admin: "yönetici" };
  const DURUM = {
    pending: "Onay bekliyor", approved: "Onaylandı · ödeme bekleniyor", confirmed: "Kesinleşti", in_progress: "Kirada",
    completed: "Tamamlandı", cancelled: "İptal edildi", rejected: "Reddedildi", expired: "Süresi doldu",
  };
  const OLAY = {
    handover_owner: "Eşya sahibi teslim ettiğini onayladı",
    handover_renter: "Kiracı teslim aldığını onayladı",
    return_owner: "Eşya sahibi iadeyi aldığını onayladı",
    return_renter: "Kiracı iade ettiğini onayladı",
    late: "İade gecikti",
    evidence: "Fotoğraf kanıtı eklendi",
    damage_reported: "Hasar / eksik bildirildi",
    damage_withdrawn: "Hasar bildirimi geri çekildi",
  };
  const ASAMA = { handover: "Teslim", during: "Kiralama sırası", return: "İade" };

  let k = null;
  const durumYazi = $("[data-eylem-durum]");

  /* ---------- Yükleme ---------- */
  function goster(secici) {
    $("[data-yukleniyor]").hidden = true;
    const e = $(secici);
    if (e) e.hidden = false;
  }
  async function yukle(odakla) {
    try {
      k = (await BV.get("/api/rentals/" + id)).rental;
      ciz();
      goster("[data-kira]");
      if (odakla) $("[data-simdi-baslik]").focus();
    } catch (hata) {
      if (hata.status === 404 || hata.status === 400) goster("[data-bulunamadi]");
      else if (hata.status === 401) girisGerek();
      else {
        goster("[data-api-yok]");
        $("[data-api-yok] p").textContent = hata.message;
      }
    }
  }
  $("[data-yeniden]").addEventListener("click", function () { $("[data-api-yok]").hidden = true; $("[data-yukleniyor]").hidden = false; yukle(true); });
  function girisGerek() {
    const g = $("[data-giris-gerek]");
    g.querySelector("[data-giris-bag]").href = "giris.html?donus=" + encodeURIComponent("kiralama.html" + location.search);
    goster("[data-giris-gerek]");
  }

  /** Yanıt tam ayrıntıysa onu çizer; kısa biçimse (ör. geri çekme) ayrıntıyı yeniden ister. */
  async function uygula(r) {
    if (r && r.rental && r.rental.role) { k = r.rental; ciz(); }
    else await yukle(false);
  }

  /** Eylemi gönderir, sonucu yazar, sayfayı yeniler. Hata olursa düğmeyi geri açar. */
  async function eylem(dugme, yol, govde, basari) {
    if (dugme) dugme.disabled = true;
    durumYazi.classList.remove("v2-durum--hata");
    durumYazi.textContent = "Gönderiliyor…";
    try {
      const r = await BV.post("/api/rentals/" + id + "/" + yol, govde);
      await uygula(r);
      durumYazi.textContent = basari || "Kaydedildi.";
      $("[data-simdi-baslik]").focus();
      return true;
    } catch (hata) {
      durumYazi.classList.add("v2-durum--hata");
      durumYazi.textContent = hata.message;
      if (dugme) dugme.disabled = false;
      if (hata.status === 409) yukle(false); // durum başka yerde değişmiş olabilir
      return false;
    }
  }

  /* ---------- Onay penceresi (yerel <dialog>) ---------- */
  const diyalog = $("[data-diyalog]");
  let diyalogGonder = null;
  function diyalogAc(o) {
    // o: { baslik, govde: [düğümler], tamam: düğme adı, gonder(form) → Promise }
    $("[data-diyalog-baslik]").textContent = o.baslik;
    $("[data-diyalog-govde]").replaceChildren.apply($("[data-diyalog-govde]"), o.govde);
    $("[data-diyalog-hata]").textContent = "";
    const tamam = $("[data-diyalog-tamam]");
    tamam.textContent = o.tamam;
    tamam.disabled = false;
    diyalogGonder = o.gonder;
    diyalog.showModal();
    // Yazılacak alan varsa odak onda; yoksa geri dönülmez düğme değil "Vazgeç" ilk odak olur
    const alan = $("[data-diyalog-govde]").querySelector("textarea, input, select");
    (alan || $("[data-diyalog-vazgec]")).focus();
  }
  $("[data-diyalog-form]").addEventListener("submit", async function (olay) {
    olay.preventDefault();
    const tamam = $("[data-diyalog-tamam]");
    tamam.disabled = true;
    try {
      await diyalogGonder(olay.currentTarget);
      diyalog.close();
      $("[data-simdi-baslik]").focus();
    } catch (hata) {
      $("[data-diyalog-hata]").textContent = hata.message;
      tamam.disabled = false;
    }
  });
  $("[data-diyalog-vazgec]").addEventListener("click", function () { diyalog.close(); });

  /** Düz metin paragrafı: "Şimdi" bölümü ve onay pencereleri kullanır. */
  function p(m) { return el("p", null, m); }
  function metinAlani(oz) {
    return el("div", { class: "v2-alan" },
      el("label", { for: oz.id }, oz.etiket),
      el("textarea", { id: oz.id, name: oz.ad, rows: 3, maxlength: oz.max, required: oz.zorunlu || null, "aria-describedby": oz.ipucu ? oz.id + "-ipucu" : null }),
      oz.ipucu ? el("p", { class: "v2-alan__ipucu", id: oz.id + "-ipucu" }, oz.ipucu) : null);
  }
  /** Diyalogdan gelen eylem: hata fırlatırsa diyalog açık kalır ve hatayı gösterir. */
  async function diyalogEylemi(yol, govde, basari) {
    const r = await BV.post("/api/rentals/" + id + "/" + yol, govde);
    await uygula(r);
    durumYazi.classList.remove("v2-durum--hata");
    durumYazi.textContent = basari;
  }

  /** İptal penceresindeki iade cümlesi. Kesin tutarı sunucu hesaplar; burada yalnız kural anlatılır. */
  function iadeTahmini(sahip, ucretsiz) {
    const o = k.payment;
    if (!o || !o.paid) return "Ödeme alınmadığı için iade edilecek bir tutar yok.";
    if (sahip || ucretsiz) return "Kiracıya ödediği " + BV.para(o.paidKurus) + " tutarın tamamı iade edilir. Depozito blokesi kaldırılır.";
    const oran = o.policy.lateCancelRefundBp / 10000;
    return "Geç iptalde ödediğin tutarın %" + Math.round(oran * 100) + "'si, yaklaşık " + BV.para(Math.floor(o.paidKurus * oran)) + " iade edilir. Depozito blokesi kaldırılır.";
  }

  function iptalAc() {
    const sahip = k.role === "owner";
    const ucretsiz = k.deadlines.freeCancelUntil && Date.now() < Date.parse(k.deadlines.freeCancelUntil);
    const aciklama = sahip
      ? "Kiracıya iptal bildirimi gider ve gerekçeni görür. Eşya sahibi iptalleri kayda geçer."
      : ucretsiz
        ? "Alış gününden 24 saat öncesine kadar iptal ücretsizdir. Şu an ücretsiz iptal süresindesin."
        : "Ücretsiz iptal süresi geçti (alıştan 24 saat önce). İptal edebilirsin ama “geç iptal” olarak kaydedilir.";
    diyalogAc({
      baslik: "Kiralamayı iptal et",
      tamam: "İptal et",
      tehlike: true,
      govde: [
        el("p", null, aciklama),
        el("p", { class: "v2-alan__ipucu" }, iadeTahmini(sahip, ucretsiz)),
        metinAlani({ id: "iptal-neden", ad: "reason", etiket: sahip ? "Kiracıya gerekçe" : "Gerekçe (isteğe bağlı)", max: 300, zorunlu: sahip, ipucu: sahip ? "En az 5 karakter. Telefon ya da adres yazma." : null }),
      ],
      gonder: function (form) {
        const neden = form.elements.reason.value.trim();
        if (sahip && neden.length < 5) return Promise.reject(new Error("Kiracıya kısa bir gerekçe yaz (en az 5 karakter)."));
        return diyalogEylemi("cancel", neden ? { reason: neden } : {}, "Kiralama iptal edildi.");
      },
    });
  }

  /* ---------- Çizim ---------- */
  function ciz() {
    document.title = (k.listing ? k.listing.title + " · " : "") + "Kiralama | BendeVar";
    $("[data-baslik]").textContent = k.listing ? k.listing.title : "Kiralama";
    $("[data-ozet]").textContent = BV.gun(k.start) + " – " + BV.gun(k.end) + " · " + k.days + " gün · " +
      (k.role === "owner" ? "Kiracı: " : "Eşya sahibi: ") + k.counterpart.name;
    $("[data-rozet]").replaceChildren(BV.asamaRozeti(k));
    $("[data-kira-no]").textContent = "#" + k.id;
    const geri = $("[data-geri]");
    geri.href = k.role === "owner" ? "panel.html#talepler" : "hesap.html#kiralamalar";
    geri.textContent = k.role === "owner" ? "Gelen talepler" : "Taleplerim";
    adimlarCiz();
    neredeCiz();
    simdiCiz();
    teslimCiz();
    kanitCiz();
    hasarCiz();
    degerlendirmeCiz();
    tarihceCiz();
    ozetCiz();
    iletisimCiz();
  }

  /* Adım çizgisi: Talep → Onay → Ödeme → Teslim → Kirada → İade → Tamamlandı */
  const ADIMLAR = ["Talep", "Onay", "Ödeme", "Teslim", "Kirada", "İade", "Tamamlandı"];
  function etkinAdim() {
    switch (k.status) {
      case "pending": return 1;
      case "approved": return 2;
      case "confirmed": return 3;
      case "in_progress": return k.return.ownerConfirmedAt || k.return.renterConfirmedAt ? 5 : 4;
      case "completed": return 7;
      default: {
        // Durduğu adım: son durum değişikliğinin çıktığı durum
        const son = k.timeline.filter(function (o) { return o.type === "status" && o.axis === "rental"; }).pop();
        return { pending: 1, approved: 2, confirmed: 3 }[son && son.from] || 1;
      }
    }
  }
  function adimlarCiz() {
    const etkin = etkinAdim();
    const bitti = ["cancelled", "rejected", "expired"].indexOf(k.status) !== -1;
    $("[data-adimlar]").replaceChildren.apply($("[data-adimlar]"), ADIMLAR.map(function (ad, i) {
      const durum = i < etkin ? "tamam" : i === etkin ? (bitti ? "durdu" : "simdi") : "sonra";
      const yazi = { tamam: "tamamlandı", simdi: "şu an", durdu: "burada durdu", sonra: "sırada" }[durum];
      return el("li", { "data-durum": durum, "aria-current": durum === "simdi" ? "step" : null },
        el("span", { class: "v2-kira__adim-ad" }, ad),
        el("span", { class: "v2-kira__adim-durum" }, yazi));
    }));
  }

  /* Eşya şu an kimin kapısında: yalnız kiralama durumundan ve iki tarafın onaylarından çıkar.
     Bu tarayıcıda en son görülen konum saklanır; değiştiyse eşya oradan yeni yerine gider. */
  let kapilar = null;
  function neredeCiz() {
    const kap = $("[data-esya-nerede]");
    if (!kap || !window.BVKapi) return;
    const sahipBen = k.role === "owner", karsi = k.counterpart.name;
    const h = k.handover || {}, i = k.return || {};
    const teslimYarim = k.status === "confirmed" && (h.ownerConfirmedAt || h.renterConfirmedAt);
    const iadeYarim = k.status === "in_progress" && (i.ownerConfirmedAt || i.renterConfirmedAt);
    let yer = 0, soz = sahipBen ? "Eşya sende." : "Eşya sahibinde.", not = null;
    if (teslimYarim || iadeYarim) { yer = 0.5; soz = "Eşya el değiştiriyor."; not = "İki tarafın da onayı gerekiyor."; }
    else if (k.status === "in_progress") { yer = 1; soz = sahipBen ? "Eşya kiracıda." : "Eşya sende."; not = "İade: " + BV.gun(k.end); }
    else if (k.status === "confirmed") not = "Teslim: " + BV.gun(k.start);
    else if (k.status === "completed") { soz = sahipBen ? "Eşya sana döndü." : "Eşya sahibine döndü."; not = "İki taraf da onayladı."; }
    else if (k.status === "pending" || k.status === "approved") not = "Kiralama henüz kesinleşmedi.";
    else not = "Kiralama başlamadan kapandı.";
    if (!kapilar) {
      kapilar = window.BVKapi.yol({
        sol: { ad: sahipBen ? "Sen" : karsi, not: "eşya sahibi" }, sag: { ad: sahipBen ? karsi : "Sen", not: "kiracı" },
        gorsel: k.listing && k.listing.image ? k.listing.image.src : null, canli: true,
      });
      kap.append(kapilar.kok);
      let son = NaN;
      try { son = parseFloat(sessionStorage.getItem("bendevar-esya-" + k.id)); } catch (e) { /* kapalı olabilir */ }
      if (son !== yer && son >= 0 && son <= 1) {
        kapilar.ayarla(son, soz, not, true);
        setTimeout(function () { kapilar.ayarla(yer, soz, not); }, 450);
      } else kapilar.ayarla(yer, soz, not, true);
    } else kapilar.ayarla(yer, soz, not);
    try { sessionStorage.setItem("bendevar-esya-" + k.id, String(yer)); } catch (e) { /* önemli değil */ }
  }

  function var_(e) { return k.actions.indexOf(e) !== -1; }
  function dugme(ad, oz) {
    return el("button", Object.assign({ class: "v2-dugme", type: "button" }, oz || {}), ad);
  }
  function iptalDugmesi() {
    return var_("cancel") ? el("button", { class: "v2-dugme v2-dugme--ikincil", type: "button", onclick: iptalAc }, "Kiralamayı iptal et") : null;
  }

  /** Bloke ayrı adımda alınacak ve henüz alınmadıysa teslim beklemede kalır (eski demo kayıtları hariç). */
  function depozitoBekleniyor() {
    const dp = k.payment.deposit;
    return Boolean(dp && dp.status === "not_held" && !k.paymentWaived);
  }
  function iadeOzeti() {
    const o = k.payment;
    if (!o.paid && !o.refunds.length) return el("p", null, "Ödeme alınmadığı için iade edilecek bir tutar yok.");
    if (!o.refunds.length) return el("p", null, "Bu iptalde iade yapılmadı.");
    return el("p", null, "İade: " + o.refunds.map(function (f) {
      return BV.para(f.amountKurus) + " · " + f.reasonLabel + " · " + (f.status === "succeeded" ? "tamamlandı " + an(f.completedAt) : f.status === "failed" ? "yeniden deneniyor" : "işleniyor");
    }).join("; ") + ".");
  }

  /* Teslim ve iade: buluşma kodu → ortak kontrol → iki ayrı onay (js/bulusma.js). Kutu bir kez kurulur;
     sayfa verisi yenilenince yazılan kod ve işaretler yerinde kalır. */
  let bulusma = null, erkenKutu = null;
  function hasaraGit() { const h = $("#hasar-baslik"); h.tabIndex = -1; h.scrollIntoView({ block: "start" }); h.focus({ preventScroll: true }); }
  function bulusmaKur() {
    if (!bulusma) {
      bulusma = window.BVBulusma.kur({
        kok: el("div"), id: id, yenile: function () { yukle(false); }, diyalogAc: diyalogAc,
        baslik: function (m) { if (!erkenKutu || erkenKutu.open) $("[data-simdi-baslik]").textContent = m; },
        odakla: function () { $("[data-simdi-baslik]").focus(); },
        sorunaGit: hasaraGit,
        etkin: function (acik) { if (acik && erkenKutu) erkenKutu.open = true; },
      });
    }
    return bulusma.kok;
  }

  function simdiCiz() {
    const kap = $("[data-simdi-icerik]");
    const baslik = $("[data-simdi-baslik]");
    const sahip = k.role === "owner";
    const karsi = sahip ? "kiracı" : "eşya sahibi";
    const sira = el("div", { class: "v2-kira__eylemler" });
    let icerik = [];

    if (k.status === "pending") {
      if (sahip && var_("approve")) {
        baslik.textContent = "Talebi yanıtla";
        const form = el("form", { class: "v2-form v2-kira__onay", novalidate: true },
          p("Son yanıt: " + an(k.deadlines.responseDueAt) + ". Yanıtlamazsan talep düşer ve kiracıya bildirilir."),
          el("div", { class: "v2-ikili" },
            el("div", { class: "v2-alan" }, el("label", { for: "onay-alis" }, "Teslim saati (" + BV.gun(k.start, true) + ")"),
              el("input", { id: "onay-alis", name: "pickupTime", type: "time", value: "10:00", required: true })),
            el("div", { class: "v2-alan" }, el("label", { for: "onay-iade" }, "İade saati (" + BV.gun(k.end, true) + ")"),
              el("input", { id: "onay-iade", name: "returnTime", type: "time", value: "18:00", required: true }))),
          metinAlani({ id: "onay-not", ad: "meetingNote", etiket: "Buluşma notu (isteğe bağlı)", max: 300, ipucu: "Yalnız kiracı görür. Örnek: “Apartman girişinde buluşalım.” Telefon numarası yazma; adresin kiralama kesinleşince paylaşılır." }),
          el("div", { class: "v2-kira__eylemler" },
            el("button", { class: "v2-dugme", type: "submit" }, "Onayla"),
            el("button", {
              class: "v2-dugme v2-dugme--ikincil", type: "button",
              onclick: function () {
                diyalogAc({
                  baslik: "Talebi reddet", tamam: "Reddet", tehlike: true,
                  govde: [p("Kiracıya bildirim gider. Gerekçe yazarsan kiracı görür."), metinAlani({ id: "ret-neden", ad: "reason", etiket: "Gerekçe (isteğe bağlı)", max: 300 })],
                  gonder: function (f) { const n = f.elements.reason.value.trim(); return diyalogEylemi("reject", n ? { reason: n } : {}, "Talep reddedildi."); },
                });
              },
            }, "Reddet")));
        form.addEventListener("submit", function (olay) {
          olay.preventDefault();
          const f = olay.currentTarget;
          const govde = { pickupTime: f.elements.pickupTime.value, returnTime: f.elements.returnTime.value };
          if (!govde.pickupTime || !govde.returnTime) { durumYazi.textContent = "Teslim ve iade saatini seç."; durumYazi.classList.add("v2-durum--hata"); return; }
          const not = f.elements.meetingNote.value.trim();
          if (not) govde.meetingNote = not;
          eylem(f.querySelector("button[type=submit]"), "approve", govde, "Talep onaylandı. Kiracının ödeme adımı bekleniyor.");
        });
        icerik = [form];
      } else if (sahip) {
        baslik.textContent = "Talep yanıt süresinde değil";
        icerik = [p("Bu talep artık yanıtlanamıyor. Sayfayı yenile.")];
      } else {
        baslik.textContent = "Eşya sahibinin yanıtı bekleniyor";
        icerik = [p("Eşya sahibi " + an(k.deadlines.responseDueAt) + " saatine kadar yanıt verir. Yanıt gelmezse talep düşer; sana bildirim gelir."),
          p("Bekleyen talep takvimi kapatmaz: aynı günlere başkası da talep gönderebilir.")];
        if (var_("withdraw")) {
          sira.append(el("button", {
            class: "v2-dugme v2-dugme--ikincil", type: "button",
            onclick: function () {
              diyalogAc({ baslik: "Talebi geri çek", tamam: "Geri çek", tehlike: true, govde: [p("Eşya sahibine bildirim gider. Bu işlem geri alınamaz; istersen yeniden talep gönderebilirsin.")],
                gonder: function () { return diyalogEylemi("withdraw", {}, "Talep geri çekildi."); } });
            },
          }, "Talebi geri çek"));
        }
      }
    } else if (k.status === "approved") {
      const son = k.payment.lastAttempt;
      baslik.textContent = sahip ? "Kiracının ödemesi bekleniyor" : son && son.status === "processing" ? "Ödemen işleniyor" : "Onaylandı: ödemeyi tamamla";
      icerik = sahip
        ? [p("Günler " + an(k.deadlines.holdExpiresAt) + " saatine kadar bu kiralama için tutuluyor. Kiracı ödeyince kiralama kesinleşir; süre dolarsa günler yeniden açılır ve sana bildirim gelir.")]
        : [p("Talebin onaylandı. Günler " + an(k.deadlines.holdExpiresAt) + " saatine kadar senin için tutuluyor; bu sürede ödemeyi tamamla."),
          son && son.status === "processing" ? p("Bankanın yanıtı bekleniyor. Sonuç gelince kiralama kendiliğinden güncellenir; yeni bir ödeme başlatma.") : null,
          son && son.status === "failed" ? el("div", { class: "v2-not v2-not--uyari" }, el("p", null, el("strong", null, "Son deneme tamamlanmadı. "), son.failureLabel || "")) : null,
          !k.payment.enabled ? el("div", { class: "v2-not v2-not--uyari" }, p("Bu ortamda ödeme sağlayıcısı kapalı; kiralama ödeme alınmadan kesinleşmez.")) : null];
      if (var_("pay")) {
        sira.append(el("a", { class: "v2-dugme", href: "odeme.html?kiralama=" + k.id }, son && son.status === "processing" ? "Ödeme durumunu gör" : "Ödemeye geç"));
      }
    } else if (k.status === "confirmed") {
      const mBen = sahip ? k.handover.ownerConfirmedAt : k.handover.renterConfirmedAt;
      const mKarsi = sahip ? k.handover.renterConfirmedAt : k.handover.ownerConfirmedAt;
      if (var_("confirmHandover")) {
        icerik = [bulusmaKur()];
      } else if (depozitoBekleniyor()) {
        const dp = k.payment.deposit;
        const acik = var_("payDeposit");
        baslik.textContent = sahip ? "Kiracının depozito blokesi bekleniyor" : acik ? "Teslimden önce depozitoyu bloke et" : "Kiralama kesinleşti";
        icerik = [
          sahip
            ? p("Bu kiralamada depozito teslimden önce ayrı bir adımla bloke edilir (" + an(dp.availableFrom) + " tarihinden itibaren). Bloke alınmadan teslim onaylanamaz; kiracıya hatırlatılır.")
            : p(acik
              ? "Teslim günü yaklaştı. " + BV.para(dp.amountKurus) + " depozito kartında bloke edilir, çekilmez. Bloke alınmadan teslim onaylanamaz."
              : "Teslim günü: " + BV.gun(k.start) + ". Depozito blokesi " + an(dp.availableFrom) + " tarihinden itibaren, teslimden önce bu sayfadan alınır."),
          k.payment.lastDepositAttempt && k.payment.lastDepositAttempt.status === "failed" && !sahip
            ? el("div", { class: "v2-not v2-not--uyari" }, el("p", null, el("strong", null, "Son bloke denemesi tamamlanmadı. "), k.payment.lastDepositAttempt.failureLabel || "")) : null,
        ];
        if (acik) sira.append(el("a", { class: "v2-dugme", href: "odeme.html?kiralama=" + k.id + "&amac=depozito" }, "Depozitoyu bloke et"));
      } else if (mBen) {
        icerik = [bulusmaKur()];
      } else {
        baslik.textContent = "Kiralama kesinleşti";
        icerik = [p("Teslim günü: " + BV.gun(k.start) + (k.meeting && k.meeting.pickupTime ? ", saat " + k.meeting.pickupTime : "") + ". Teslim günü geldiğinde iki taraf da bu sayfadan teslimi onaylar."),
          k.paymentWaived ? p("Ödeme alınmadan kesinleşmiş eski bir kayıt.") : null];
      }
    } else if (k.status === "in_progress") {
      const iBen = sahip ? k.return.ownerConfirmedAt : k.return.renterConfirmedAt;
      const iKarsi = sahip ? k.return.renterConfirmedAt : k.return.ownerConfirmedAt;
      const gec = k.late ? el("div", { class: "v2-not v2-not--uyari" }, el("p", null, el("strong", null, "İade gecikti. "), "İade günü " + BV.gun(k.end) + " idi. Gecikme kayda geçti; ek ücret otomatik kesilmez.")) : null;
      // İade günü gelmeden iade "erken iade" olarak açılır bölümde durur; karşı taraf başlatırsa kendiliğinden açılır
      const erken = BV.bugun() < k.end && !iBen && !iKarsi;
      const bul = bulusmaKur();
      icerik = [gec];
      if (erken) {
        baslik.textContent = sahip ? "Eşya kirada" : "Eşya sende";
        icerik.push(p("İade günü: " + BV.gun(k.end) + (k.meeting && k.meeting.returnTime ? ", saat " + k.meeting.returnTime : "") + ". O gün iade kodu ve kontrol listesi burada açılır."),
          erkenKutu = el("details", { class: "v2-kira__erken" }, el("summary", null, "Erken iade yapıyorsanız başlayın"), bul));
      } else { erkenKutu = null; icerik.push(bul); }
      icerik.push(window.BVBulusma.ozet(k, "teslim"));
    } else if (k.status === "completed") {
      baslik.textContent = "Kiralama tamamlandı";
      const kes = k.payment.claim;
      const acikSorun = k.damageReports.filter(function (d) { return d.status === "open"; });
      let sorunKutu = null;
      if (acikSorun.length) {
        baslik.textContent = "İade bitti, sorun açık";
        const b = BVSorun.beklenen({ asama: "iade", rol: k.role, bildiren: acikSorun.map(function (d) { return d.by; }), bitti: true, onay: {}, teklif: Boolean(kes && kes.status === "proposed") });
        const parca = [].concat(...acikSorun.map(function (d) { return BVSorun.oku(d.description).parcalar; }));
        sorunKutu = BVSorun.kutu([parca.length ? ["Sorunlu parça", parca.join(", ")] : null, ["Senden beklenen", b.ben], [k.counterpart.name, b.o], ["Sonraki adım", b.sonra]]);
        if (k.communication.conversation.id || k.communication.conversation.canWrite) sira.append(el("a", { class: "v2-dugme", href: "mesajlar.html?kiralama=" + k.id }, k.counterpart.name + " ile yazış"));
        sira.append(dugme("Bildirimin ayrıntısı", { class: "v2-dugme v2-dugme--ikincil", onclick: hasaraGit }), el("a", { class: "v2-bag", href: "destek.html?kiralama=" + k.id }, "Destek talebi aç"));
      }
      icerik = [sorunKutu, sorunKutu ? sira : null, window.BVBulusma.ozet(k, "iade"), window.BVBulusma.ozet(k, "teslim"), p("Eşya " + an(k.return.actualAt) + " tarihinde iade edildi." + (k.late ? " İade gecikmeli yapıldı." : "")),
        k.evidenceStage ? p("İadeden sonraki " + k.policy.evidenceHoursAfterReturn + " saat içinde fotoğraf ya da hasar bildirimi ekleyebilirsin.") : null,
        var_("respondClaim") ? el("div", { class: "v2-not v2-not--uyari" }, el("p", null, el("strong", null, "Eşya sahibi depozitodan " + BV.para(kes.amountKurus) + " kesinti önerdi. "),
          "Yanıtın için son: " + an(kes.respondDueAt) + ". Ayrıntı ve yanıt aşağıdaki “Hasar ya da eksik” bölümünde.")) : null,
        k.communication.review.canWrite ? p("Deneyimini aşağıdaki “Değerlendirme” bölümünden paylaşabilirsin.") : null];
    } else {
      // Kapanan talep: kim kapattı, neden, para ne oldu, şimdi ne yapılabilir
      const c = k.cancellation, ad = k.counterpart.name, ben = c && c.by === k.role;
      const cekildi = c && c.by === "renter" && k.statusReason === "Kiracı talebi geri çekti.";
      baslik.textContent = k.status === "rejected" ? (sahip ? "Talebi reddettin" : ad + " talebini reddetti")
        : cekildi ? (ben ? "Talebini geri çektin" : ad + " talebini geri çekti")
          : c && c.by !== "system" ? (ben ? "Kiralamayı iptal ettin" : ad + " kiralamayı iptal etti") : k.statusLabel;
      const neden = k.statusReason && !/^Kiracı (talebi geri çekti|iptal etti)\.$/.test(k.statusReason) ? k.statusReason : null;
      icerik = [BVSorun.kutu([
        neden ? ["Gerekçe", neden] : k.status === "rejected" || (c && c.by !== "system" && !cekildi) ? ["Gerekçe", "Yazılmadı."] : null,
        c && c.late ? ["Kayıt", "Geç iptal olarak kaydedildi."] : null,
        ["Ödeme", iadeOzeti()],
        ["Senden beklenen", "Yapman gereken bir şey yok."],
        ["Sonraki adım", sahip ? "Bu kiralama takvimini artık kapatmıyor; ilanına yeni talep gelebilir."
          : k.listing && k.listing.available ? "Aynı eşya için başka bir tarih seçebilir ya da benzer eşyalara bakabilirsin." : "Bu ilan şu an yayında değil. Benzer eşyalara bakabilirsin."],
      ])];
      if (sahip) sira.append(el("a", { class: "v2-dugme v2-dugme--ikincil", href: "panel.html#talepler" }, "Gelen taleplere dön"));
      else {
        if (k.listing && k.listing.available) sira.append(el("a", { class: "v2-dugme", href: "ilan.html?id=" + k.listing.id }, "Yeni tarih seç"));
        sira.append(el("a", { class: "v2-dugme v2-dugme--ikincil", href: "urunler.html" }, "Eşyaları keşfet"));
      }
    }
    const iptal = iptalDugmesi();
    if (iptal) sira.append(iptal);
    kap.replaceChildren.apply(kap, icerik.filter(Boolean).concat(sira.children.length && icerik.indexOf(sira) === -1 ? [sira] : []));
    if (bulusma && kap.contains(bulusma.kok)) bulusma.kiralama(k);
  }

  function teslimCiz() {
    const bolum = $("[data-teslim-bolum]");
    bolum.hidden = ["confirmed", "in_progress", "completed"].indexOf(k.status) === -1;
    if (bolum.hidden) return;
    const satir = function (ad, z) { return el("div", null, el("dt", null, ad), el("dd", null, z ? "Onayladı · " + an(z) : "Bekleniyor")); };
    $("[data-teslim]").replaceChildren(
      el("div", { class: "v2-kira__onaylar" },
        el("div", { class: "v2-kutu" }, el("h3", null, "Teslim" + (k.handover.actualAt ? " · tamam" : "")),
          el("dl", { class: "v2-kira__dl" }, satir("Eşya sahibi", k.handover.ownerConfirmedAt), satir("Kiracı", k.handover.renterConfirmedAt))),
        el("div", { class: "v2-kutu" }, el("h3", null, "İade" + (k.return.actualAt ? " · tamam" : "")),
          el("dl", { class: "v2-kira__dl" }, satir("Kiracı", k.return.renterConfirmedAt), satir("Eşya sahibi", k.return.ownerConfirmedAt)))));
  }

  function kanitCiz() {
    const bolum = $("[data-kanit-bolum]");
    const ekle = var_("addEvidence");
    bolum.hidden = !ekle && !k.evidence.length && !k.handover.ownerConfirmedAt;
    if (bolum.hidden) return;
    // Söylenen ile gösterilebilen ayrı durur: ilk sütun tarafların beyanı, ikincisi kayıttaki fotoğraf
    const fotoSay = function (asama, kim) { return k.evidence.filter(function (e) { return e.stage === asama && e.by === kim; }).length; };
    const fotoYazi = function (asama) { const a = fotoSay(asama, "owner"), b = fotoSay(asama, "renter"); return a + b ? "Eşya sahibi " + a + ", kiracı " + b + " fotoğraf" : "Fotoğraf yok"; };
    const onayYazi = function (a) { return "Eşya sahibi: " + (a.ownerConfirmedAt ? "onayladı" : "onay yok") + ". Kiracı: " + (a.renterConfirmedAt ? "onayladı" : "onay yok") + "."; };
    const bildirim = function (a) { const n = k.damageReports.filter(function (d) { return d.status !== "withdrawn" && (d.stage === "handover") === a; }).length; return n ? " " + n + " sorun bildirimi var." : ""; };
    const beyanSay = k.listing ? k.listing.contents.length : 0, dogru = k.listing ? k.listing.contents.filter(function (x) { return k.listing.contentsVerified.indexOf(x) !== -1; }).length : 0;
    const parcalar = [el("table", { class: "v2-delil" }, el("caption", null, "Beyan ve kanıt"),
      el("thead", null, el("tr", null, el("th", { scope: "col" }, "Aşama"), el("th", { scope: "col" }, "Tarafların beyanı"), el("th", { scope: "col" }, "Kayıttaki kanıt"))),
      el("tbody", null,
        el("tr", null, el("th", { scope: "row" }, "İlan"), el("td", null, beyanSay ? "Eşya sahibi " + beyanSay + " parça yazdı." : "Parça listesi yok."), el("td", null, dogru ? "Ekip " + dogru + " parçayı ilan fotoğrafında gördü" : "Ekipçe doğrulanan parça yok")),
        el("tr", null, el("th", { scope: "row" }, "Teslim"), el("td", null, onayYazi(k.handover) + bildirim(true)), el("td", null, fotoYazi("handover"))),
        el("tr", null, el("th", { scope: "row" }, "İade"), el("td", null, onayYazi(k.return) + bildirim(false)), el("td", null, fotoYazi("return")))))];
    if (k.evidence.length) {
      parcalar.push(el("ul", { class: "v2-kira__kanitlar" }, ...k.evidence.map(function (e) {
        const ad = ASAMA[e.stage] + " · " + (e.by === "owner" ? "eşya sahibi" : "kiracı") + " · " + an(e.createdAt);
        return el("li", null, el("a", { href: e.src, target: "_blank", rel: "noopener" },
          el("img", { src: e.thumb, alt: ad + " (büyük boyutta aç)", width: 640, height: Math.round(640 * e.height / e.width), loading: "lazy", decoding: "async" })),
          el("p", { class: "v2-ilan-satir__meta" }, ad));
      })));
    }
    if (ekle) {
      const durum = el("p", { class: "v2-durum", role: "status" });
      const girdi = el("input", { id: "kanit-dosya", type: "file", accept: "image/jpeg,image/png,image/webp", "aria-describedby": "kanit-ipucu" });
      const gonder = el("button", { class: "v2-mini v2-mini--ana", type: "button" }, "Fotoğrafı ekle");
      gonder.addEventListener("click", async function () {
        if (!girdi.files.length) { durum.textContent = "Önce bir fotoğraf seç."; return; }
        const fd = new FormData();
        fd.append("dosya", girdi.files[0]);
        gonder.disabled = true;
        durum.textContent = "Yükleniyor…";
        try {
          await uygula(await BV.yukle("/api/rentals/" + id + "/evidence", fd, function (p) { durum.textContent = p < 1 ? "Yükleniyor… %" + Math.round(p * 100) : "Fotoğraf işleniyor…"; }));
          durumYazi.textContent = "Fotoğraf eklendi.";
        } catch (hata) {
          durum.textContent = hata.message;
          gonder.disabled = false;
        }
      });
      parcalar.push(el("div", { class: "v2-kutu v2-kira__yukle" },
        el("div", { class: "v2-alan" }, el("label", { for: "kanit-dosya" }, ASAMA[k.evidenceStage] + " fotoğrafı"), girdi,
          el("p", { class: "v2-alan__ipucu", id: "kanit-ipucu" }, "JPEG, PNG ya da WebP; en çok 10 MB. Her aşamada en çok 6 fotoğraf. Fotoğraflar silinmez; tarihçede kalır.")),
        gonder, durum));
    }
    $("[data-kanit]").replaceChildren.apply($("[data-kanit]"), parcalar);
  }

  /** Bildirilen parça için kayıtta ne var? Hüküm vermez; ekip ve taraflar aynı bilgiye bakar. */
  function eksikDegerlendir(d) {
    if (!k.listing) return null;
    const say = function (a) { return k.evidence.filter(function (e) { return e.stage === a; }).length; };
    const adlar = BVSorun.oku(d.description).parcalar.filter(function (x) { return k.listing.contents.indexOf(x) !== -1; });
    if (!adlar.length) return null;
    return el("ul", { class: "v2-liste" }, ...adlar.map(function (ad) {
      return el("li", null, ad + ": teslim listesinde yazıyor. " + (d.stage !== "handover" && k.handover.ownerConfirmedAt && k.handover.renterConfirmedAt ? "Teslimde iki taraf da listeyi onayladı. " : "") +
        (k.listing.contentsVerified.indexOf(ad) !== -1 ? "Ekip ilan fotoğrafında gördü. " : "İlan fotoğrafında doğrulanmadı. ") + "Teslim fotoğrafı: " + say("handover") + ", iade fotoğrafı: " + say("return") + ".");
    }));
  }

  function hasarCiz() {
    const bolum = $("[data-hasar-bolum]");
    const ac = var_("reportDamage");
    const kes = k.payment.claim;
    bolum.hidden = !ac && !k.damageReports.length && !kes;
    if (bolum.hidden) return;
    const parcalar = [el("p", { class: "v2-adim__giris" }, "Otomatik bir bedel kesilmez. Depozitodan kesinti yalnız kiracı kabul ederse yapılır. Açık bir bildirim varken eşya sahibinin hak edişi beklemede kalır. Anlaşamazsanız bu kiralama için destek talebi açıp kanıtları ekleyebilirsin.")];
    if (k.damageReports.length) {
      parcalar.push(el("ul", { class: "v2-satirlar" }, ...k.damageReports.map(function (d) {
        const durum = { open: "Açık", withdrawn: "Geri çekildi", resolved: "Çözüldü" }[d.status];
        return el("li", { class: "v2-kutu" },
          el("p", null, el("strong", null, durum + " · "), ASAMA[d.stage] + " · " + (d.by === "owner" ? "eşya sahibi" : "kiracı") + " bildirdi · " + an(d.createdAt)),
          BVSorun.parcalar(d.description),
          eksikDegerlendir(d),
          d.mine && d.status === "open" ? el("button", {
            class: "v2-mini", type: "button",
            onclick: function (o) { eylem(o.currentTarget, "damage/" + d.id + "/withdraw", {}, "Bildirim geri çekildi."); },
          }, "Bildirimi geri çek") : null);
      })));
    }
    if (ac) {
      const form = el("form", { class: "v2-form v2-kutu", novalidate: true },
        metinAlani({ id: "hasar-metin", ad: "description", etiket: "Ne oldu?", max: 1000, zorunlu: true, ipucu: "10–1000 karakter. Hasarı, eksik parçayı ya da sorunu açıkça yaz. Telefon ya da adres yazma." }),
        el("div", { class: "v2-kira__eylemler" }, el("button", { class: "v2-mini v2-mini--ana", type: "submit" }, "Bildirimi gönder")));
      form.addEventListener("submit", function (olay) {
        olay.preventDefault();
        const f = olay.currentTarget;
        const m = f.elements.description.value.trim();
        if (m.length < 10) { f.elements.description.setAttribute("aria-invalid", "true"); f.elements.description.focus(); durumYazi.textContent = "Ne olduğunu en az 10 karakterle anlat."; return; }
        eylem(f.querySelector("button"), "damage", { description: m }, "Bildirimin kaydedildi; karşı tarafa haber verildi.");
      });
      parcalar.push(form);
    }
    const kesinti = kesintiCiz();
    if (kesinti) parcalar.push(kesinti);
    $("[data-hasar]").replaceChildren.apply($("[data-hasar]"), parcalar);
  }

  /* Depozitodan kesinti: sahip hasar bildirimine bağlı teklif yapar; kiracı kabul ya da ret eder. */
  function kesintiCiz() {
    const kes = k.payment.claim;
    const dp = k.payment.deposit;
    if (kes) {
      const kutu = el("div", { class: "v2-kutu" },
        el("h3", null, "Depozitodan kesinti teklifi · " + kes.statusLabel),
        el("p", null, el("strong", null, BV.para(kes.amountKurus)), " (depozito " + BV.para(dp ? dp.amountKurus : 0) + ") · " + an(kes.createdAt)),
        el("p", { class: "v2-kira__metin" }, kes.note),
        kes.status === "proposed" ? el("p", { class: "v2-ilan-satir__meta" }, "Yanıt için son: " + an(kes.respondDueAt) + ". Yanıt gelmezse destek ekibi inceler; otomatik kesinti yapılmaz.") : null,
        kes.status === "rejected" ? el("p", { class: "v2-ilan-satir__meta" }, "Kiracı kabul etmedi. Bloke ve hak ediş, destek ekibi karar verene dek bekler.") : null,
        kes.status === "accepted" ? el("p", { class: "v2-ilan-satir__meta" }, "Kabul edildi: tutar depozitodan tahsil edildi, kalan bloke kaldırıldı.") : null);
      if (var_("respondClaim")) {
        kutu.append(el("div", { class: "v2-kira__eylemler" },
          el("button", { class: "v2-dugme", type: "button", onclick: function () {
            diyalogAc({ baslik: "Kesintiyi kabul et", tamam: "Kabul ediyorum", tehlike: true,
              govde: [p(BV.para(kes.amountKurus) + " depozitondan tahsil edilir; kalan bloke kaldırılır. Bu işlem geri alınamaz.")],
              gonder: function () { return diyalogEylemi("deposit-claim/respond", { decision: "accept" }, "Kesintiyi kabul ettin."); } });
          } }, "Kabul et"),
          el("button", { class: "v2-dugme v2-dugme--ikincil", type: "button", onclick: function () {
            diyalogAc({ baslik: "Kesintiyi kabul etme", tamam: "Kabul etmiyorum",
              govde: [p("Kesinti yapılmaz. Bildirim açık kalır; bloke ve eşya sahibinin hak edişi destek ekibi karar verene dek bekler.")],
              gonder: function () { return diyalogEylemi("deposit-claim/respond", { decision: "reject" }, "Teklifi kabul etmediğini bildirdik."); } });
          } }, "Kabul etmiyorum")));
      }
      return kutu;
    }
    if (!var_("proposeClaim")) return null;
    const acikRapor = k.damageReports.some(function (d) { return d.mine && d.status === "open"; });
    if (!acikRapor) {
      return el("p", { class: "v2-alan__ipucu" }, "Depozitodan kesinti önermek için önce yukarıdan bir hasar ya da eksik bildirimi aç; teklif o bildirime bağlanır.");
    }
    const form = el("form", { class: "v2-form v2-kutu", novalidate: true },
      el("h3", null, "Depozitodan kesinti öner"),
      el("p", { class: "v2-alan__ipucu" }, "Kiracı kabul ederse tutar depozitodan tahsil edilir ve hak edişine eklenir; kabul etmezse destek ekibi inceler. Depozito: " + BV.para(dp.amountKurus) + "."),
      el("div", { class: "v2-alan" }, el("label", { for: "kesinti-tutar" }, "Tutar (TL)"),
        el("input", { id: "kesinti-tutar", name: "amount", type: "text", inputmode: "decimal", autocomplete: "off", required: true, "aria-describedby": "kesinti-tutar-ipucu" }),
        el("p", { class: "v2-alan__ipucu", id: "kesinti-tutar-ipucu" }, "1 TL ile " + BV.para(dp.amountKurus) + " arası. Örnek: 250 ya da 250,50")),
      metinAlani({ id: "kesinti-not", ad: "note", etiket: "Gerekçe", max: 500, zorunlu: true, ipucu: "10–500 karakter. Neyin onarımı ya da yerine konması için olduğunu yaz." }),
      el("button", { class: "v2-mini v2-mini--ana", type: "submit" }, "Teklifi gönder"));
    form.addEventListener("submit", function (olay) {
      olay.preventDefault();
      const f = olay.currentTarget;
      const tutar = BV.kurusOku(f.elements.amount.value);
      const not = f.elements.note.value.trim();
      f.elements.amount.removeAttribute("aria-invalid");
      f.elements.note.removeAttribute("aria-invalid");
      durumYazi.classList.add("v2-durum--hata");
      if (!Number.isInteger(tutar) || tutar < 100 || tutar > dp.amountKurus) {
        f.elements.amount.setAttribute("aria-invalid", "true");
        f.elements.amount.focus();
        durumYazi.textContent = "Kesinti 1 TL ile depozito tutarı arasında olmalı.";
        return;
      }
      if (not.length < 10) {
        f.elements.note.setAttribute("aria-invalid", "true");
        f.elements.note.focus();
        durumYazi.textContent = "Gerekçeyi en az 10 karakterle yaz.";
        return;
      }
      durumYazi.classList.remove("v2-durum--hata");
      eylem(f.querySelector("button"), "deposit-claim", { amountKurus: tutar, note: not }, "Kesinti teklifin kiracıya gönderildi.");
    });
    return form;
  }

  /* P12: ödeme ve depozito eksenindeki ham durum kodları yerine Türkçe ad */
  const EKSEN_DURUM = {
    payment: { authorized: "Ödeme onaylandı", paid: "Ödeme alındı", failed: "Ödeme başarısız", refund_pending: "İade başlatıldı", refunded: "Ödeme iade edildi", partially_refunded: "Ödemenin bir kısmı iade edildi" },
    deposit: { held: "Depozito kartta bloke edildi", released: "Depozito blokesi kaldırıldı", captured: "Depozitodan tahsil edildi", partially_captured: "Depozitodan kısmi tahsil yapıldı", expired: "Depozito blokesinin süresi doldu" },
  };

  function tarihceCiz() {
    $("[data-tarihce]").replaceChildren.apply($("[data-tarihce]"), k.timeline.map(function (o) {
      let metin;
      if (o.type === "status" && o.axis === "rental") metin = o.from ? DURUM[o.to] : "Talep gönderildi";
      else if (o.type === "status" && o.axis === "dispute") metin = o.to === "open" ? "Uyuşmazlık açıldı" : "Uyuşmazlık kapandı";
      else if (o.type === "status") metin = (EKSEN_DURUM[o.axis] && EKSEN_DURUM[o.axis][o.to]) || "Durum güncellendi";
      else metin = OLAY[o.kind] || o.kind;
      return el("li", null,
        el("p", null, el("strong", null, metin), /^(handover|return)_/.test(o.kind || "") ? null : " · " + ROL[o.by]),
        o.note ? el("p", { class: "v2-ilan-satir__meta v2-kira__metin" }, o.note) : null,
        el("p", { class: "v2-ilan-satir__meta" }, el("time", { datetime: o.at }, an(o.at))));
    }).reverse());
  }

  function ozetCiz() {
    const sat = function (dt, dd) { return el("div", null, el("dt", null, dt), el("dd", null, dd)); };
    const f = k.price;
    const liste = [
      k.listing ? sat("İlan", k.listing.available ? el("a", { href: "ilan.html?id=" + k.listing.id }, k.listing.title) : k.listing.title) : null,
      k.listing && k.listing.areaLabel ? sat("Semt", k.listing.areaLabel) : null,
      sat("Tarihler", BV.gun(k.start) + " – " + BV.gun(k.end) + " (" + k.days + " gün)"),
      sat(k.role === "owner" ? "Kiracı" : "Eşya sahibi", k.counterpart.name),
      sat(k.role === "owner" ? "Kiracı olarak aldığı puan" : "Eşya sahibi olarak aldığı puan", puanMetni(k.communication.counterpartReviews)),
      sat("Günlük ücret", BV.para(f.dailyPriceKurus)),
      f.discountKurus ? sat("İndirim", "−" + BV.para(f.discountKurus)) : null,
      f.serviceFeeKurus ? sat("Hizmet bedeli", BV.para(f.serviceFeeKurus)) : null,
      sat("Toplam", BV.para(f.totalKurus)),
      f.depositKurus ? sat("Depozito", BV.para(f.depositKurus) + " (bloke edilir, çekilmez)") : null,
      k.role === "owner" && !(k.payment.payout) ? sat("Tahmini payın", BV.para(f.ownerEarningKurus)) : null,
      sat("Ödeme", k.paymentLabel),
    ];
    odemeCiz();
    $("[data-ozet-liste]").replaceChildren.apply($("[data-ozet-liste]"), liste.filter(Boolean));

    // Buluşma: onaydan sonra; adres yalnız kiracıya ve yalnız kesinleşmiş / süren kiralamada
    const b = $("[data-bulusma]");
    b.hidden = !k.meeting;
    if (k.meeting) {
      const m = k.meeting;
      const a = k.pickupAddress;
      const notlar = [
        el("dl", { class: "v2-kira__dl" },
          sat("Teslim", BV.gun(k.start) + (m.pickupTime ? ", " + m.pickupTime : "")),
          sat("İade", BV.gun(k.end) + (m.returnTime ? ", " + m.returnTime : "")),
          m.note ? sat("Not", m.note) : null,
          a ? sat("Teslim adresi", el("address", null, a.line1, a.line2 ? el("br") : null, a.line2 || null, el("br"), a.neighborhood + ", " + a.district + " / " + a.city)) : null),
        k.role === "owner"
          ? el("p", { class: "v2-alan__ipucu" }, k.addressShared ? "Teslim adresin bu kiralama sürerken kiracıyla paylaşılıyor."
            : !(k.listing && k.listing.deliveryPickup) ? "Bu ilanda kayıtlı adres paylaşılmaz; teslim yerini buluşma notuyla bildir."
            : ["pending", "approved"].indexOf(k.status) >= 0 ? "Teslim adresin kiralama kesinleşince yalnız bu kiracıyla paylaşılır."
            : "Teslim adresin artık bu kiracıya gösterilmiyor.")
          : !a ? el("p", { class: "v2-alan__ipucu" }, !(k.listing && k.listing.deliveryPickup) ? "Teslim yerini eşya sahibiyle buluşma notundan takip et."
            : ["pending", "approved"].indexOf(k.status) >= 0 ? "Teslim adresi kiralama kesinleşince burada görünür."
            : "Teslim adresi yalnız kiralama sürerken görünür.") : null];
      // replaceChildren boş değeri "null" metnine çevirir: yalnız düğümler verilir
      $("[data-bulusma-icerik]").replaceChildren.apply($("[data-bulusma-icerik]"), notlar.filter(Boolean));
    }

    const p = k.policy;
    $("[data-kurallar]").replaceChildren.apply($("[data-kurallar]"), [
      el("li", null, "Eşya sahibi talebi " + p.responseHours + " saat içinde yanıtlar (en geç alış günü biterken)."),
      el("li", null, "Onaydan sonra günler " + p.holdHours + " saat tutulur; ödeme adımı tamamlanmazsa yeniden açılır."),
      el("li", null, "Kiracı, alış gününden " + p.freeCancelHours + " saat öncesine kadar ücretsiz iptal eder; sonrası “geç iptal” olarak kaydedilir."),
      el("li", null, "Teslimde ve iadede buluşma koduyla eşleşir, listeyi birlikte kontrol edersiniz; işlem iki tarafın ayrı onayıyla tamamlanır."),
      el("li", null, "Ödeme sonrası kiracı iptalinde: ücretsiz iptal süresinde tam iade, sonrasında %" + Math.round(k.payment.policy.lateCancelRefundBp / 100) + " iade. Eşya sahibi iptalinde tam iade."),
      el("li", null, "Depozito çekilmez, kartta bloke edilir; iadeden " + k.payment.policy.payoutHoursAfterReturn + " saat sonra kaldırılır. Kesinti yalnız kiracı kabul ederse yapılır."),
      k.role === "owner" ? el("li", null, "Payın, iadeden " + k.payment.policy.payoutHoursAfterReturn + " saat sonra açık bir uyuşmazlık yoksa aktarılır.") : null,
      el("li", null, "Çevrim içi ödeme henüz açılmadı; gerçek para hareketi olmaz.")].filter(Boolean));
  }

  /* Ödeme: alınan tutar, iadeler, depozito ve (sahip için) hak ediş */
  function odemeCiz() {
    const o = k.payment;
    const bolum = $("[data-odeme-bolum]");
    const dp = o.deposit;
    const h = o.payout;
    bolum.hidden = !o.paid && !o.refunds.length && !(dp && dp.status) && !h;
    if (bolum.hidden) return;
    const satir = function (ad, deger) { return el("li", null, el("span", null, ad), el("strong", null, deger)); };
    const liste = el("ul", { class: "v2-odeme__liste" });
    if (o.paid) {
      liste.append(satir("Ödenen (" + an(o.paidAt) + ")", BV.para(o.paidKurus)));
      if (o.coupon) liste.append(satir(k.role === "owner" ? "Kiracının kuponu (BendeVar karşılar, payın değişmez)" : "Kupon indirimi · " + o.coupon.name + (o.coupon.returned ? " (hakkın geri verildi)" : ""), BV.para(o.coupon.amountKurus)));
    }
    o.refunds.forEach(function (f) {
      liste.append(satir("İade · " + f.reasonLabel + (f.status === "succeeded" ? "" : " (işleniyor)"), "−" + BV.para(f.amountKurus)));
    });
    if (dp && dp.status) {
      liste.append(satir("Depozito · " + dp.statusLabel, BV.para(dp.amountKurus)));
      if (dp.capturedKurus) liste.append(satir("Depozitodan tahsil edilen", BV.para(dp.capturedKurus)));
    }
    if (h) {
      liste.append(satir("Payın · " + h.statusLabel, BV.para(h.amountKurus)));
      if (h.depositCaptureKurus) liste.append(satir("Bunun depozito kesintisi kısmı", BV.para(h.depositCaptureKurus)));
    }
    const notlar = [];
    if (dp && dp.status === "held" && dp.authExpiresAt) notlar.push("Bloke en geç " + an(dp.authExpiresAt) + " tarihinde kendiliğinden kalkar." + (dp.coversReturn === false ? " Bu tarih iade sonrası 48 saati kapsamıyor." : ""));
    if (h && h.status === "pending" && h.availableAt) notlar.push("Aktarım: " + an(h.availableAt) + " (açık uyuşmazlık yoksa).");
    if (h && h.status === "on_hold") notlar.push("Açık bir bildirim ya da kesinti teklifi olduğu için payın bekletiliyor.");
    $("[data-odeme-icerik]").replaceChildren.apply($("[data-odeme-icerik]"), [liste].concat(notlar.map(function (n) { return el("p", { class: "v2-alan__ipucu" }, n); }),
      [el("p", { class: "v2-alan__ipucu" }, "Çevrim içi ödeme henüz açılmadı; gerçek para hareketi olmaz.")]));
  }

  /* ---------- Mesajlar ve bildirme (P10) ---------- */
  function puanMetni(o) {
    return o && o.count ? o.average.toLocaleString("tr-TR") + " / 5 · " + o.count + " değerlendirme" : "Henüz değerlendirme yok";
  }
  function iletisimCiz() {
    const c = k.communication.conversation;
    const durum = $("[data-iletisim-durum]");
    $("[data-destek-bag]").href = "destek.html?kiralama=" + k.id;
    const ipucu = function (m) { return el("p", { class: "v2-alan__ipucu" }, m); };
    const acilabilir = c.id || c.canWrite;
    const parcalar = [
      el("p", null, c.unread ? c.unread + " okunmamış mesajın var." : acilabilir ? k.counterpart.name + " ile bu kiralama hakkında yazışabilirsin." : "Bu kiralama için yazışma yok."),
      acilabilir ? el("p", null, el("a", { class: "v2-mini" + (c.unread ? " v2-mini--ana" : ""), href: "mesajlar.html?kiralama=" + k.id }, c.id ? "Mesajları aç" : "Mesaj yaz")) : null,
      c.blocked === "by_me" ? ipucu("Bu kişiyi engelledin; ikiniz de yazamazsınız.") : c.blocked === "by_other" ? ipucu("Bu kişiye mesaj yazılamıyor.")
        : !c.canWrite && c.id ? ipucu("Kiralama kapandığı için konuşma yalnız okunabilir.") : null,
      !c.contactShared && acilabilir ? ipucu("Kiralama kesinleşene dek mesajlardaki telefon, e-posta ve IBAN gizlenir. Ödemeyi yalnız BendeVar üzerinden yap.") : null,
      el("p", null, el("button", {
        class: "v2-mini", type: "button",
        onclick: function (o) {
          window.BVBildir.ac({
            baslik: k.counterpart.name + " adlı kişiyi bildir",
            hedef: { targetType: "user", rentalId: k.id },
            nedenler: ["off_platform_payment", "scam", "harassment", "unsafe", "spam", "other"],
            acan: o.currentTarget,
            sonra: function (t) { durum.textContent = t; },
          });
        },
      }, "Kişiyi bildir")),
    ];
    $("[data-iletisim]").replaceChildren.apply($("[data-iletisim]"), parcalar.filter(Boolean));
  }

  /* ---------- Değerlendirme (P10): yalnız ödenmiş ve tamamlanmış kiralamada, taraf başına bir ---------- */
  const PUAN_ADI = { 1: "Çok kötü", 2: "Kötü", 3: "İdare eder", 4: "İyi", 5: "Çok iyi" };
  function degerlendirmeFormu(mevcut) {
    const form = el("form", { class: "v2-form v2-kutu", novalidate: true },
      el("fieldset", { class: "bve-yildiz-sec" },
        el("legend", null, k.role === "owner" ? "Kiracıya puanın" : "Eşya sahibine ve eşyaya puanın"),
        ...[1, 2, 3, 4, 5].map(function (n) {
          return [el("input", { type: "radio", id: "puan-" + n, name: "rating", value: n, checked: mevcut ? mevcut.rating === n : null }),
            el("label", { for: "puan-" + n }, window.BVE.svg("M12 2.6l2.87 5.98 6.58.86-4.82 4.54 1.22 6.52L12 17.36 6.15 20.5l1.22-6.52L2.55 9.44l6.58-.86z", { fill: "currentColor", stroke: "none" }),
              el("span", { class: "v2-gizli" }, n + " yıldız, " + PUAN_ADI[n]))];
        }).flat(),
        el("output", { class: "bve-yildiz-sec__ad", "aria-hidden": "true" }, mevcut ? PUAN_ADI[mevcut.rating] : "Puan seç")),
      el("div", { class: "v2-alan" },
        el("label", { for: "yorum-metin" }, "Yorumun (isteğe bağlı)"),
        el("textarea", { id: "yorum-metin", name: "body", rows: 4, maxlength: 1000, "aria-describedby": "yorum-hata yorum-ipucu" }),
        el("p", { class: "v2-durum v2-durum--hata", id: "yorum-hata" }),
        el("p", { class: "v2-alan__ipucu", id: "yorum-ipucu" }, "10–1000 karakter ya da boş. " +
          (k.role === "owner" ? "Kiracının profil özetinde görünür." : "İlan sayfasında adının ilk kelimesiyle herkese görünür.") +
          " Telefon, e-posta ve IBAN otomatik gizlenir.")),
      el("div", { class: "v2-form__gonder" },
        el("button", { class: "v2-dugme", type: "submit" }, mevcut ? "Değişikliği kaydet" : "Değerlendirmeyi yayımla"),
        mevcut ? el("button", { class: "v2-dugme v2-dugme--ikincil", type: "button", onclick: function () { degerlendirmeCiz(); $("#degerlendirme-baslik").focus(); } }, "Vazgeç") : null));
    if (mevcut && mevcut.body) form.elements.body.value = mevcut.body;
    // Üzerine gelinen yıldıza kadar dolar; ayrılınca seçilen puan kalır
    const alan = form.querySelector(".bve-yildiz-sec"), adYaz = alan.querySelector("output");
    const goster_ = function (n) { alan.dataset.puan = n || ""; adYaz.textContent = n ? PUAN_ADI[n] : "Puan seç"; };
    const secilen = function () { const x = alan.querySelector(":checked"); return x ? Number(x.value) : 0; };
    alan.addEventListener("pointerover", function (o) { const l = o.pointerType === "mouse" && o.target.closest("label"); if (l) goster_(Number(l.htmlFor.slice(5))); });
    alan.addEventListener("pointerleave", function () { goster_(secilen()); });
    alan.addEventListener("change", function () {
      const n = secilen();
      goster_(n);
      const y = alan.querySelector("label[for='puan-" + n + "'] svg");
      if (y && !window.BVE.azalt() && y.animate) y.animate([{ transform: "scale(0.85)" }, { transform: "scale(1.15)", offset: 0.5 }, { transform: "scale(1)" }], { duration: 260, easing: "cubic-bezier(0.23,1,0.32,1)" });
    });
    goster_(secilen());
    form.addEventListener("submit", async function (olay) {
      olay.preventDefault();
      if (form.querySelector("[type=submit]").disabled) return; // kayıt sürüyor
      const durum = $("[data-degerlendirme-durum]");
      const secili = form.querySelector("[name=rating]:checked");
      const metin = form.elements.body.value.trim();
      // Metnin hatası alanın hemen altında yazar; durum satırı bölümün başında kalır
      const alanHatasi = function (m) { durum.textContent = ""; form.querySelector("#yorum-hata").textContent = m; form.elements.body.setAttribute("aria-invalid", "true"); form.elements.body.focus(); };
      form.querySelector("#yorum-hata").textContent = "";
      durum.classList.add("v2-durum--hata");
      if (!secili) { durum.textContent = "1 ile 5 arasında bir puan seç."; form.querySelector("[name=rating]").focus(); return; }
      if (metin && metin.length < 10) { alanHatasi("Yorum en az 10 karakter olmalı ya da boş bırakılmalı."); return; }
      form.elements.body.removeAttribute("aria-invalid");
      const d = form.querySelector("[type=submit]");
      d.disabled = true;
      durum.classList.remove("v2-durum--hata");
      durum.textContent = "Kaydediliyor…";
      try {
        const govde = { rating: Number(secili.value), body: metin || null };
        const r = mevcut ? await BV.patch("/api/rentals/" + id + "/review", govde) : await BV.post("/api/rentals/" + id + "/review", govde);
        k.communication.review = r.review;
        degerlendirmeCiz();
        simdiCiz();
        durum.textContent = mevcut ? "Değerlendirmen güncellendi." : "Değerlendirmen yayımlandı.";
        window.BVE.bildir(durum.textContent, { tur: "basari" });
        $("#degerlendirme-baslik").focus();
      } catch (h) {
        durum.classList.add("v2-durum--hata");
        if (h.fields && h.fields.body) alanHatasi(h.message);
        else durum.textContent = h.message;
        d.disabled = false;
      }
    });
    return form;
  }
  function degerlendirmeCiz() {
    const r = k.communication.review;
    const bolum = $("[data-degerlendirme-bolum]");
    bolum.hidden = !r.canWrite && !r.mine && !r.theirs;
    if (bolum.hidden) return;
    const parcalar = [];
    const m = r.mine;
    if (m && m.deleted) parcalar.push(el("p", { class: "v2-alan__ipucu" }, "Bu kiralama için yazdığın değerlendirmeyi kaldırdın."));
    else if (m) {
      parcalar.push(el("div", { class: "v2-kutu" },
        el("p", null, el("strong", null, "Senin değerlendirmen: "), window.BVE.yildiz(m.rating), " ", el("span", { class: "v2-puan" }, PUAN_ADI[m.rating])),
        m.body ? el("p", { class: "v2-mesaj__metin" }, m.body) : null,
        el("p", { class: "v2-alan__ipucu" }, "Yayımlandı " + an(m.createdAt) + (m.editedAt ? " · düzenlendi " + an(m.editedAt) : "")),
        m.hidden ? el("p", { class: "v2-durum v2-durum--hata" }, "Ekip bu değerlendirmeyi gizledi: " + m.hidden.reason) : null,
        el("div", { class: "v2-kira__eylemler" },
          m.canEdit ? el("button", { class: "v2-mini", type: "button", onclick: function () {
            $("[data-degerlendirme]").replaceChildren(degerlendirmeFormu(m));
            const sec = $("[data-degerlendirme] [name=rating]:checked");
            if (sec) sec.focus();
          } }, "Düzenle") : null,
          el("button", { class: "v2-mini v2-mini--tehlike", type: "button", onclick: function () {
            diyalogAc({
              baslik: "Değerlendirmeyi kaldır",
              govde: [el("p", null, "Değerlendirmen yayından kalkar ve bu kiralama için yeniden yazılamaz.")],
              tamam: "Kaldır",
              gonder: async function () {
                const y = await BV.del("/api/rentals/" + id + "/review");
                k.communication.review = y.review;
                degerlendirmeCiz();
                simdiCiz();
                $("[data-degerlendirme-durum]").textContent = "Değerlendirmen kaldırıldı.";
              },
            });
          } }, "Kaldır")),
        !m.canEdit && !m.hidden ? el("p", { class: "v2-alan__ipucu" }, "Değerlendirme yalnız yazıldıktan sonraki 48 saat içinde düzenlenebilir.") : null));
    }
    if (r.canWrite) {
      parcalar.push(el("p", { class: "v2-adim__giris" }, (k.role === "owner" ? "Kiracıyı" : "Eşya sahibini ve eşyayı") +
        " değerlendir. Değerlendirmen gönderilince yayımlanır; 48 saat içinde düzenleyebilirsin." + (r.dueAt ? " Son gün: " + an(r.dueAt) + "." : "")));
      parcalar.push(degerlendirmeFormu(null));
    }
    if (r.theirs) {
      const t = r.theirs;
      parcalar.push(el("div", { class: "v2-kutu" },
        el("p", null, el("strong", null, k.counterpart.name + " senin hakkında: "), window.BVE.yildiz(t.rating), " ", el("span", { class: "v2-puan" }, PUAN_ADI[t.rating])),
        t.body ? el("p", { class: "v2-mesaj__metin" }, t.body) : null,
        el("p", { class: "v2-alan__ipucu" }, an(t.createdAt) + (t.editedAt ? " · düzenlendi" : ""))));
    } else if (m || !r.canWrite) {
      parcalar.push(el("p", { class: "v2-alan__ipucu" }, k.counterpart.name + " henüz değerlendirme yazmadı."));
    }
    $("[data-degerlendirme]").replaceChildren.apply($("[data-degerlendirme]"), parcalar);
  }

  /* ---------- Başlangıç ---------- */
  if (!Number.isInteger(id) || id < 1) { goster("[data-bulunamadi]"); return; }
  BV.oturum().then(function (o) {
    if (!o) { goster("[data-api-yok]"); return; }
    if (!o.authenticated) { girisGerek(); return; }
    yukle(false);
    BV.canli(yenile);
  });

  /* Karşı taraf ya da BendeVar ekibi durumu değiştirdiğinde sayfa kendiliğinden güncellenir. Açık pencere ve yazılan metin bozulmaz. */
  const iz = function (r) {
    return JSON.stringify([r.status, r.stage, r.statusReason, r.paymentStatus, r.disputeStatus, r.handover, r.return, r.meeting && [r.meeting.pickupTime, r.meeting.returnTime], r.actions, r.timeline.length]);
  };
  async function yenile() {
    const yazan = document.activeElement && document.activeElement.matches("input, textarea, select");
    if (!k || yazan || document.querySelector("dialog[open]")) return;
    const y = (await BV.get("/api/rentals/" + id)).rental;
    if (iz(y) === iz(k)) return;
    const eski = k.stage;
    k = y;
    ciz();
    if (k.stage !== eski) {
      durumYazi.classList.remove("v2-durum--hata");
      durumYazi.textContent = "Kiralamanın durumu güncellendi: " + k.stageLabel + ".";
    }
  }
})();
