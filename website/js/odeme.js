/* =====================================================================
   BendeVar 2.0 — Ödeme ekranı (odeme.js) · P09
   ---------------------------------------------------------------------
   odeme.html?kiralama=N            kira bedeli (+ gerekiyorsa depozito blokesi)
   odeme.html?kiralama=N&amac=depozito   teslimden önce ayrı depozito blokesi
   …&donus=1                        ödeme sayfasından dönüş: sonucu sunucu doğrular

   Kurallar:
   - Kart bilgisi burada yok; "Güvenli ödeme sayfasına git" sağlayıcının sayfasına yönlendirir.
   - Dönüş adresi tek başına başarı sayılmaz: POST …/payment/verify sağlayıcıya sunucudan sorar.
   - Aynı tıklama iki niyet açmaz: istek anahtarı sayfa açıkken sabit; ağ hatasında aynı anahtarla
     yeniden denenir. Sonuç kesinleşince (başarısız / vazgeçildi) yeni deneme yeni anahtar alır.
   - Bu ortamda sağlayıcı TEST simülasyonudur; hiçbir ekranda gerçek ödeme gibi gösterilmez.
   Sunucudan gelen metin DOM'a yalnız textContent ile yazılır (BV.el).
   ===================================================================== */
(function () {
  "use strict";

  const BV = window.BV;
  const kok = document.querySelector("[data-odeme]");
  if (!BV || !kok) return;
  const el = BV.el;
  const $ = function (s) { return document.querySelector(s); };
  const q = new URLSearchParams(location.search);
  const id = Number(q.get("kiralama"));
  const depozitoAmaci = q.get("amac") === "depozito";
  const amac = depozitoAmaci ? "deposit" : "rental";
  let donus = q.get("donus") === "1";

  const anBicim = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });
  const an = function (iso) { return iso ? anBicim.format(new Date(iso)) : "—"; };
  const p = function (m) { return el("p", null, m); };
  const durumYazi = $("[data-durum]");

  let k = null;
  let anahtar = null;
  let kuponlar = []; // bu kiralamada görünen kuponlar; uygunluk ve ödenecek tutar sunucudan gelir
  let kupon = null;
  let sayacZaman = null;
  let sorguZaman = null;
  let sorguSayisi = 0;
  const SORGU_ARALIK_MS = 4000;
  const SORGU_SINIR = 30; // ≈ 2 dakika; sonra kullanıcı elle yeniler

  function yeniAnahtar() {
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    return Array.from(b, function (x) { return x.toString(16).padStart(2, "0"); }).join("");
  }

  /* ---------- Yükleme ---------- */
  function goster(secici) {
    $("[data-yukleniyor]").hidden = true;
    const e = $(secici);
    if (e) e.hidden = false;
  }
  function girisGerek() {
    const g = $("[data-giris-gerek]");
    g.querySelector("[data-giris-bag]").href = "giris.html?donus=" + encodeURIComponent("odeme.html" + location.search);
    goster("[data-giris-gerek]");
  }
  function hataGoster(hata) {
    if (hata.status === 404 || hata.status === 400) goster("[data-bulunamadi]");
    else if (hata.status === 401) girisGerek();
    else {
      goster("[data-api-yok]");
      $("[data-api-yok] p").textContent = hata.message;
    }
  }

  /** Dönüşte sunucu sağlayıcıya sorar; aksi hâlde yalnız ayrıntı okunur. */
  async function yukle(dogrula) {
    try {
      k = dogrula
        ? (await BV.post("/api/rentals/" + id + "/payment/verify", {})).rental
        : (await BV.get("/api/rentals/" + id)).rental;
      kuponlar = [];
      if (!depozitoAmaci && k.role === "renter" && odenebilir()) {
        try { kuponlar = (await BV.get("/api/rentals/" + id + "/coupons")).coupons; } catch (h) { /* kupon okunamazsa kuponsuz ödenir */ }
      }
      kupon = kupon && kuponlar.find(function (x) { return x.id === kupon.id && x.usable; }) || null;
      ciz();
      goster("[data-odeme]");
      return true;
    } catch (hata) {
      hataGoster(hata);
      return false;
    }
  }

  /* ---------- Durum çıkarımı ---------- */
  const o = function () { return k.payment; };
  const d = function () { return k.payment.deposit; };
  /** Bu sayfadaki denemenin son durumu (kira ya da depozito). */
  function sonDeneme() { return depozitoAmaci ? o().lastDepositAttempt : o().lastAttempt; }
  function tamamlandi() { return depozitoAmaci ? Boolean(d() && d().status === "held") : o().paid; }
  function odenebilir() { return k.actions.indexOf(depozitoAmaci ? "payDeposit" : "pay") !== -1; }
  /** Bu ödemede tahsil edilecek ve bloke edilecek tutar (sunucu aynısını yeniden hesaplar). */
  function tutarlar() {
    if (depozitoAmaci) return { tahsil: 0, bloke: k.price.depositKurus };
    const birlikte = d() && d().mode === "with_payment";
    return { tahsil: kupon ? kupon.chargeKurus : k.price.totalKurus, bloke: birlikte ? k.price.depositKurus : 0 };
  }

  /* ---------- Ödeme sayfasına geçiş ---------- */
  async function odemeyeGec(dugme) {
    dugme.disabled = true;
    durumYazi.classList.remove("v2-durum--hata");
    durumYazi.textContent = "Ödeme sayfası hazırlanıyor…";
    if (!anahtar) anahtar = yeniAnahtar();
    try {
      const r = await BV.post("/api/rentals/" + id + "/payment/checkout", {
        purpose: amac,
        idempotencyKey: anahtar,
        expectedChargeKurus: tutarlar().tahsil,
        expectedDepositKurus: k.price.depositKurus,
        ...(kupon ? { couponId: kupon.id } : {}),
      });
      if (!r.paymentPageUrl) {
        // Bu anahtarın denemesi kapanmış (ör. süresi doldu): yeni anahtarla bir kez daha
        anahtar = null;
        durumYazi.textContent = "Önceki deneme kapanmış. Yeniden “Güvenli ödeme sayfasına git” düğmesine bas.";
        dugme.disabled = false;
        return;
      }
      // Yalnız aynı kökene yönlendir (TEST sağlayıcı bu sunucuda). Gerçek sağlayıcıda izinli alan listesi gerekir.
      const hedef = new URL(r.paymentPageUrl, location.href);
      if (hedef.origin !== location.origin) throw new Error("Beklenmeyen ödeme adresi. Sayfayı yenileyip yeniden dene.");
      durumYazi.textContent = "Ödeme sayfasına yönlendiriliyorsun…";
      location.assign(hedef.href);
    } catch (hata) {
      durumYazi.classList.add("v2-durum--hata");
      durumYazi.textContent = hata.message;
      dugme.disabled = false;
      if (hata.status && hata.status !== 503) anahtar = null; // ağ / sağlayıcı hatası dışında yeni deneme yeni anahtar
      if (hata.code === "PRICE_CHANGED" || hata.code === "HOLD_EXPIRED" || hata.code === "INVALID_STATE" || hata.code === "ALREADY_PAID" || /^COUPON_/.test(hata.code || "")) yukle(false);
    }
  }

  /* ---------- Gecikmeli sonuç: kısa aralıklarla sunucuya sor ---------- */
  function sorguyuDurdur() { clearTimeout(sorguZaman); sorguZaman = null; }
  function sorguyuPlanla() {
    sorguyuDurdur();
    if (sorguSayisi >= SORGU_SINIR) return;
    sorguZaman = setTimeout(async function () {
      sorguSayisi += 1;
      const once = sonDeneme() && sonDeneme().status;
      await yukle(true);
      const sonra = tamamlandi() ? "paid" : sonDeneme() && sonDeneme().status;
      if (sonra !== once) $("[data-adim-baslik]").focus();
    }, SORGU_ARALIK_MS);
  }

  /* ---------- Hold geri sayımı (ekran okuyucuya her dakika okunmaz) ---------- */
  function kalanYazi(iso) {
    const ms = Date.parse(iso) - Date.now();
    if (ms <= 0) return null;
    const dk = Math.ceil(ms / 60000);
    const sa = Math.floor(dk / 60);
    return (sa ? sa + " sa " : "") + (dk % 60) + " dk";
  }
  function sayaciKur(hedef, iso) {
    clearInterval(sayacZaman);
    const yaz = function () {
      const kalan = kalanYazi(iso);
      if (!kalan) { clearInterval(sayacZaman); yukle(false); return; }
      hedef.textContent = kalan;
    };
    yaz();
    sayacZaman = setInterval(yaz, 30000);
  }

  /* ---------- Çizim ---------- */
  function ciz() {
    sorguyuDurdur();
    const kiraBag = "kiralama.html?id=" + k.id;
    const geri = $("[data-geri]");
    geri.href = kiraBag;
    geri.textContent = "Kiralamaya dön";
    $("[data-kira-bag]").href = kiraBag;
    const baslik = depozitoAmaci ? "Depozito blokesi" : "Ödeme";
    $("[data-baslik]").textContent = baslik + (k.listing ? ": " + k.listing.title : "");
    document.title = baslik + (k.listing ? " · " + k.listing.title : "") + " | BendeVar";
    ozetCiz();
    dokumCiz();
    depozitoCiz();
    iptalCiz();
    adimCiz();
  }

  /** Kupon seçimi: bir ödemede tek kupon. Uygun olmayan kupon nedeniyle birlikte görünür, seçilemez. */
  function kuponSecimi() {
    const sec = function (x) {
      const g = el("input", { type: "radio", name: "kupon", value: x ? String(x.id) : "", disabled: Boolean(x && !x.usable) });
      g.checked = (kupon ? kupon.id : null) === (x ? x.id : null);
      g.addEventListener("change", function () {
        kupon = x; anahtar = null;
        durumYazi.classList.remove("v2-durum--hata");
        dokumCiz(); adimCiz();
        const yeni = document.querySelector('[name="kupon"]:checked');
        if (yeni) yeni.focus();
        durumYazi.textContent = x ? "Kupon seçildi. Ödenecek tutar " + BV.para(x.chargeKurus) + "." : "Kuponsuz devam ediyorsun.";
      });
      return el("label", null, g, el("span", null, x ? x.name : "Kupon kullanma"), x ? el("b", null, "−" + BV.para(x.amountKurus)) : null,
        x ? el("small", null, x.usable ? "Son gün " + BV.gun(x.expiresAt) + ". Bir kez kullanılır." : x.reason) : null);
    };
    return el("fieldset", { class: "v2-kupon-sec" }, el("legend", null, "Kuponların"), ...kuponlar.map(sec), sec(null));
  }

  function adimCiz() {
    const kap = $("[data-adim]");
    const baslik = $("[data-adim-baslik]");
    const kiraBag = "kiralama.html?id=" + k.id;
    const parca = [];
    const son = sonDeneme();

    if (k.role !== "renter") {
      baslik.textContent = "Bu adım kiracı için";
      parca.push(p("Ödemeyi kiracı kendi hesabından yapar. Ödeme alındığında kiralama ayrıntısında görürsün."),
        el("p", null, el("a", { class: "v2-dugme v2-dugme--ikincil", href: kiraBag }, "Kiralama ayrıntısına dön")));
      kap.replaceChildren.apply(kap, parca);
      return;
    }

    if (!o().enabled && !tamamlandi()) {
      baslik.textContent = "Ödeme şu an açık değil";
      parca.push(p("Bu ortamda ödeme sağlayıcısı kapalı. Kiralama, ödeme alınmadan kesinleşmez."));
    } else if (tamamlandi()) {
      donus = false;
      if (depozitoAmaci) {
        baslik.textContent = "Depozito blokesi alındı";
        parca.push(p("Kartından para çekilmedi; " + BV.para(d().amountKurus) + " tutarında bloke konuldu" + (d().authExpiresAt ? ", en geç " + an(d().authExpiresAt) + " tarihinde kendiliğinden kalkar." : ".")),
          p("Artık teslim günü iki taraf da teslimi onaylayabilir."));
      } else {
        baslik.textContent = "Ödeme alındı, kiralama kesinleşti";
        parca.push(p(BV.para(o().paidKurus) + " ödendi olarak kaydedildi (" + an(o().paidAt) + "). Kartından para çekilmedi."));
        if (o().coupon) parca.push(p("“" + o().coupon.name + "” kuponunla " + BV.para(o().coupon.amountKurus) + " indirim uygulandı."));
        if (d() && d().status === "held") parca.push(p("Depozito " + BV.para(d().amountKurus) + " kartında bloke edildi; çekilmedi."));
        if (d() && d().status === "not_held") {
          parca.push(el("div", { class: "v2-not" }, p("Depozito blokesi " + an(d().availableFrom) + " tarihinden itibaren, teslimden önce ayrı bir adımla alınır. Zamanı gelince kiralama ayrıntısında “Depozitoyu bloke et” düğmesi çıkar.")));
        }
      }
      parca.push(el("p", null, el("a", { class: "v2-dugme", href: kiraBag }, "Kiralama ayrıntısına git")));
    } else if (son && son.status === "processing") {
      baslik.textContent = "Bankanın yanıtı bekleniyor";
      parca.push(p("Ödemen işleniyor. Sonuç gelince bu sayfa kendini günceller. Sayfayı kapatsan da sonuç kiralamana işlenir ve sana bildirim gelir."),
        p("Bu sırada yeni bir ödeme başlatma: ikinci bir tahsilat olursa kabul edilmez ve tamamı iade edilir."));
      const yenile = el("button", { class: "v2-dugme v2-dugme--ikincil", type: "button" }, "Durumu şimdi sorgula");
      yenile.addEventListener("click", async function () {
        yenile.disabled = true;
        durumYazi.textContent = "Sorgulanıyor…";
        sorguSayisi = 0;
        await yukle(true);
        durumYazi.textContent = "Durum güncel.";
      });
      parca.push(el("div", { class: "v2-kira__eylemler" }, yenile));
      if (sorguSayisi < SORGU_SINIR) sorguyuPlanla();
    } else if (odenebilir()) {
      const t = tutarlar();
      baslik.textContent = depozitoAmaci ? "Teslimden önce depozitoyu bloke et" : "Ödemeyi tamamla";
      if (son && son.status === "failed" && donus) {
        parca.push(el("div", { class: "v2-not v2-not--uyari", role: "alert" }, el("p", null, el("strong", null, "Ödeme tamamlanmadı. "), son.failureLabel || "Yeniden deneyebilirsin."), p("Kiralaman değişmedi; günler hâlâ senin için tutuluyor.")));
      } else if (donus && son && son.status === "initiated") {
        parca.push(el("div", { class: "v2-not" }, p("Ödeme sayfasından ödeme yapmadan döndün. Hazır olduğunda yeniden başlatabilirsin.")));
      }
      if (kuponlar.length) parca.push(kuponSecimi());
      const satirlar = [];
      if (t.tahsil) satirlar.push(el("div", null, el("dt", null, "Şimdi ödenecek"), el("dd", null, BV.para(t.tahsil))));
      if (t.bloke) satirlar.push(el("div", null, el("dt", null, "Kartında bloke (çekilmez)"), el("dd", null, BV.para(t.bloke))));
      parca.push(el("dl", { class: "v2-odeme__toplam" }, ...satirlar));
      if (!depozitoAmaci && k.deadlines.holdExpiresAt) {
        const kalan = el("strong", null);
        parca.push(el("p", null, "Günler senin için tutuluyor: ", kalan, " kaldı (son: " + an(k.deadlines.holdExpiresAt) + "). Süre dolarsa günler yeniden açılır."));
        sayaciKur(kalan, k.deadlines.holdExpiresAt);
      }
      const git = el("button", { class: "v2-dugme", type: "button" }, depozitoAmaci ? "Bloke için güvenli sayfaya git" : "Güvenli ödeme sayfasına git");
      git.addEventListener("click", function () { odemeyeGec(git); });
      parca.push(el("div", { class: "v2-kira__eylemler" }, git),
        el("p", { class: "v2-alan__ipucu" }, "Ödeme kuruluşunun sayfasında " + o().policy.sessionMinutes + " dakika içinde tamamla. Kart bilgisi istenmez; açılan sayfada ödemenin sonucunu seçersin."));
    } else if (depozitoAmaci && d() && d().status === "not_held" && k.status === "confirmed" && Date.now() < Date.parse(d().availableFrom)) {
      baslik.textContent = "Depozito blokesi henüz alınmıyor";
      parca.push(p("Bloke en çok " + o().policy.depositHoldDays + " gün sürebildiği için iade gününü kapsayacak zamanda alınır: " + an(d().availableFrom) + " tarihinden itibaren."),
        el("p", null, el("a", { class: "v2-dugme v2-dugme--ikincil", href: kiraBag }, "Kiralama ayrıntısına dön")));
    } else {
      baslik.textContent = "Bu kiralama için ödeme yapılamaz";
      parca.push(p("Kiralamanın durumu: " + k.statusLabel + "." + (k.statusReason ? " " + k.statusReason : "")));
      if (o().refunds.length) parca.push(p("İade: " + o().refunds.map(function (f) { return BV.para(f.amountKurus) + " (" + f.reasonLabel + ", " + (f.status === "succeeded" ? "tamamlandı" : "işleniyor") + ")"; }).join("; ") + "."));
      parca.push(el("p", null, el("a", { class: "v2-dugme v2-dugme--ikincil", href: kiraBag }, "Kiralama ayrıntısına dön")));
    }
    kap.replaceChildren.apply(kap, parca);
  }

  function ozetCiz() {
    const sat = function (dt, dd) { return el("div", null, el("dt", null, dt), el("dd", null, dd)); };
    $("[data-ozet-liste]").replaceChildren.apply($("[data-ozet-liste]"), [
      k.listing ? sat("İlan", k.listing.title) : null,
      k.listing && k.listing.areaLabel ? sat("Semt", k.listing.areaLabel) : null,
      sat("Tarihler", BV.gun(k.start) + " – " + BV.gun(k.end) + " (" + k.days + " gün)"),
      k.meeting && k.meeting.pickupTime ? sat("Teslim", BV.gun(k.start, true) + ", " + k.meeting.pickupTime) : null,
      sat("Eşya sahibi", k.counterpart.name),
      sat("Durum", k.statusLabel),
    ].filter(Boolean));
  }

  function dokumCiz() {
    const f = k.price;
    const sat = function (dt, dd, sinif) { return el("div", sinif ? { class: sinif } : null, el("dt", null, dt), el("dd", null, dd)); };
    const kap = $("[data-dokum]");
    const indirim = depozitoAmaci ? null : o().paid ? (o().coupon && o().coupon.name ? o().coupon : null) : kupon;
    $("[data-dokum-bolum]").hidden = depozitoAmaci;
    kap.replaceChildren.apply(kap, [
      sat(BV.para(f.dailyPriceKurus) + " × " + k.days + " gün", BV.para(f.subtotalKurus)),
      f.discountKurus ? sat("İndirim", "−" + BV.para(f.discountKurus)) : null,
      f.serviceFeeKurus ? sat("Hizmet bedeli", BV.para(f.serviceFeeKurus)) : null,
      indirim ? sat("Kira toplamı", BV.para(f.totalKurus)) : null,
      indirim ? sat("Kupon indirimi (" + indirim.name + ")", "−" + BV.para(indirim.amountKurus)) : null,
      sat("Toplam", BV.para(f.totalKurus - (indirim ? indirim.amountKurus : 0)), "v2-odeme__toplam-satir"),
      f.depositKurus ? sat("Depozito (ayrı; çekilmez, bloke edilir)", BV.para(f.depositKurus)) : null,
    ].filter(Boolean));
  }

  function depozitoCiz() {
    const bolum = $("[data-depozito-bolum]");
    const dp = d();
    bolum.hidden = !dp;
    if (!dp) return;
    const pol = o().policy;
    const metin = [];
    metin.push(p("Depozito kira bedelinin parçası değildir. Kartından çekilmez; " + BV.para(dp.amountKurus) + " tutarında bloke (ön provizyon) konur ve iadeden " + pol.payoutHoursAfterReturn + " saat sonra kaldırılır."));
    if (dp.mode === "with_payment") metin.push(p("Bu kiralamada bloke ödemeyle birlikte alınır."));
    else if (dp.mode === "before_handover") metin.push(p("Bir bloke en çok " + pol.depositHoldDays + " gün sürebildiği için bu kiralamada bloke ödemeyle alınmaz; " + an(dp.availableFrom) + " tarihinden itibaren, teslimden önce ayrı bir adımla alınır. Bloke alınmadan teslim onaylanamaz."));
    metin.push(p("Hasar ya da eksik olursa eşya sahibi bir kesinti önerebilir. Kesinti yalnız sen kabul edersen yapılır; kabul etmezsen destek ekibi inceler. Otomatik kesinti yoktur."));
    $("[data-depozito]").replaceChildren.apply($("[data-depozito]"), metin);
  }

  function iptalCiz() {
    const pol = o().policy;
    const ucretsiz = k.deadlines.freeCancelUntil;
    const oran = Math.round(pol.lateCancelRefundBp / 100);
    const gecti = ucretsiz && Date.now() >= Date.parse(ucretsiz);
    $("[data-iptal]").replaceChildren(
      el("li", null, gecti
        ? el("strong", null, "Ücretsiz iptal süresi geçti (" + an(ucretsiz) + "). Ödedikten sonra iptal edersen kira bedelinin %" + oran + "'si iade edilir.")
        : ucretsiz ? an(ucretsiz) + " tarihine kadar iptal edersen ödediğin tutarın tamamı iade edilir." : "Alış gününden 24 saat öncesine kadar iptal edersen ödediğin tutarın tamamı iade edilir."),
      gecti ? el("li", null, "Ücretsiz iptal, alış gününden 24 saat öncesine kadardır.") : el("li", null, "Bu süreden sonra iptal edersen (geç iptal) kira bedelinin %" + oran + "'si iade edilir."),
      el("li", null, "Eşya sahibi iptal ederse ya da teslim gerçekleşmezse tamamı iade edilir."),
      el("li", null, "İptalde depozito blokesi kaldırılır."),
      el("li", null, "İade, ödeme kuruluşunun kartına iade süresine bağlıdır."));
  }

  /* ---------- Başlangıç ---------- */
  if (!Number.isInteger(id) || id < 1) { goster("[data-bulunamadi]"); return; }
  BV.oturum().then(async function (s) {
    if (!s) { goster("[data-api-yok]"); return; }
    if (!s.authenticated) { girisGerek(); return; }
    await yukle(donus);
    if (donus) $("[data-adim-baslik]").focus();
  });
})();
