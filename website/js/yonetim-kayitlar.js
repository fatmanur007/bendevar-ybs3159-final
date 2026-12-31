/* =====================================================================
   BendeVar 2.0 — Yönetim: kayıt bölümleri (yonetim-kayitlar.js) · P11
   ---------------------------------------------------------------------
   #genel, #mesajlar, #musteriler, #ilanlar, #kiralamalar, #odemeler, #uyusmazliklar, #denetim
   Veri: /api/admin/summary, /users[/:id[/suspend|/reinstate]], /notes,
   /listings[/:id[/decision]], /rentals[/:id], /finance, /disputes[/:id/decision],
   /audit-events, /contact[/:id]. Yetki sunucuda; bu dosya yalnız arayüzdür. Metin hep textContent.
   ===================================================================== */
(function () {
  "use strict";

  const BV = window.BV;
  const BVY = window.BVY;
  if (!BV || !BVY) return;
  const el = BV.el;
  const koy = BVY.koy;
  const zaman = BVY.zaman;
  const $ = function (s) { return document.querySelector(s); };
  const sayi = new Intl.NumberFormat("tr-TR");

  const HESAP_DURUM = { active: "Etkin", suspended: "Askıda", deleted: "Silindi" };
  const ROL_ADI = { admin: "Yönetici", ops: "Operasyon", marketing: "Pazarlama" };
  const MUSTERI_TURU = { none: "Henüz kiralama ya da ilan yok", renter: "Kiracı", owner: "Eşya sahibi", both: "Kiracı ve eşya sahibi" };
  const IZIN_ADI = { marketing_email: "E-posta ile kampanya", marketing_sms: "SMS ile kampanya", analytics: "Kişisel analitik" };
  const AKTOR = { renter: "Kiracı", owner: "Eşya sahibi", ops: "Operasyon", admin: "Yönetici", system: "Sistem", staff: "BendeVar ekibi" };
  const EKSEN = { rental: "Kiralama", payment: "Ödeme", deposit: "Depozito", dispute: "Uyuşmazlık" };
  const KIRA_DURUM = { pending: "onay bekliyor", approved: "ödeme bekliyor", confirmed: "kesinleşti", in_progress: "kirada", completed: "tamamlandı", cancelled: "iptal", rejected: "reddedildi", expired: "süresi doldu" };
  const ILAN_DURUM = { draft: "taslak", pending_review: "onay bekliyor", changes_requested: "düzeltme bekliyor", published: "yayında", paused: "duraklatıldı", suspended: "askıda", rejected: "reddedildi", archived: "arşivde", removed: "kaldırıldı" };
  const UYUSMAZLIK = { none: "Yok", open: "Açık", resolved: "Karara bağlandı" };
  const ODEME_DURUM = { initiated: "Başlatıldı", processing: "İşleniyor", paid: "Ödendi", failed: "Başarısız", cancelled: "İptal", expired: "Süresi doldu" };
  const IADE_DURUM = { pending: "Bekliyor", succeeded: "Tamamlandı", failed: "Başarısız" };
  const HAKEDIS_DURUM = { pending: "Bekliyor", on_hold: "Uyuşmazlık nedeniyle tutuluyor", released: "Aktarım onaylandı", paid: "Aktarıldı (TEST)", cancelled: "İptal (tam iade)" };
  const IADE_NEDEN = { renter_cancel: "Kiracı iptali", renter_cancel_late: "Geç kiracı iptali", owner_cancel: "Sahip iptali", system_cancel: "Sistem iptali", late_payment: "Geç gelen ödeme", duplicate: "Mükerrer ödeme" };
  const AMAC = { rental: "Kira", deposit: "Depozito blokesi" };
  const DEFTER = {
    rent_charged: "Kira tahsil edildi", commission: "Komisyon", commission_vat: "Komisyon KDV'si", owner_share: "Sahip payı", provider_fee: "Ödeme kuruluşu ücreti",
    refund: "İade", commission_reversal: "Komisyon geri alımı", owner_share_reversal: "Sahip payı geri alımı",
    deposit_held: "Depozito blokesi", deposit_released: "Bloke çözüldü", deposit_captured: "Depozitodan tahsil", deposit_expired: "Bloke süresi doldu",
    payout_released: "Hak ediş onaylandı", payout_paid: "Hak ediş aktarıldı",
  };
  const OLAY = { handover_owner: "Sahip teslim etti", handover_renter: "Kiracı teslim aldı", return_owner: "Sahip geri aldı", return_renter: "Kiracı iade etti" };
  const ASAMA = { pickup: "Teslimde", return: "İadede", during: "Kiralama sırasında" };
  const DENETIM = {
    "user.suspended": "Hesap askıya alındı", "user.reinstated": "Hesabın askısı kaldırıldı", "role.grant": "Yetki verildi", "role.revoke": "Yetki geri alındı",
    "listing.equipment_declared": "Parça fotoğrafı eşleştirildi", "listing.equipment_reviewed": "Parça fotoğrafı için karar verildi",
    "listing.approved": "İlan onaylandı", "listing.rejected": "İlan reddedildi", "listing.changes_requested": "İlan için düzeltme istendi", "listing.suspended": "İlan askıya alındı", "listing.reinstated": "İlan yeniden yayında",
    "dispute.decided": "Uyuşmazlık karara bağlandı", "staff_note.added": "Ekip notu eklendi",
    "campaign.created": "Kampanya oluşturuldu", "campaign.updated": "Kampanya güncellendi", "campaign.archived": "Kampanya arşivlendi", "season.updated": "Mevsim kampanyası değişti",
    "auth.login": "Giriş", "auth.login_failed": "Başarısız giriş", "auth.logout": "Çıkış", "auth.register": "Hesap açıldı",
    "rental.requested": "Kiralama talebi", "rental.approved": "Talep onaylandı", "rental.confirmed": "Kiralama kesinleşti", "rental.completed": "Kiralama tamamlandı", "rental.cancelled": "Kiralama iptal",
    "payment.succeeded": "Ödeme alındı", "payment.failed": "Ödeme başarısız", "payment.refunded": "İade yapıldı",
    "deposit.captured": "Depozitodan tahsil", "deposit.released": "Bloke çözüldü", "payout.released": "Hak ediş onaylandı",
    "contact.received": "İletişim mesajı geldi", "contact.read": "Okundu işaretlendi", "contact.unread": "Okunmadı yapıldı",
    "contact.assigned": "Sorumlu değişti", "contact.status_changed": "Durum değişti", "contact.email_retried": "E-posta bildirimi yeniden denendi",
    "report.updated": "Şikâyet güncellendi", "listing_report.updated": "İlan bildirimi güncellendi",
  };

  const tl = function (k) { return BV.para(k); };
  const durumRozet = function (kod, ad) { return BV.rozet(kod, ad || kod); };
  const tarihAraligi = function (a, b) { return BV.gun(a, true) + " – " + BV.gun(b, true); };
  const dl = function (ciftler) {
    return el("dl", { class: "v2-ozet-liste" }, ...ciftler.filter(Boolean).reduce(function (t, c) {
      t.push(el("dt", null, c[0]), el("dd", null, ...(Array.isArray(c[1]) ? c[1] : [c[1] == null || c[1] === "" ? "—" : c[1]])));
      return t;
    }, []));
  };
  const altBaslik = function (m) { return el("h3", { class: "v2-detay__alt" }, m); };
  const acButon = function (metin, ac, etiket) {
    return el("button", { class: "v2-bag-dugme", type: "button", "aria-label": etiket ? metin + " · " + etiket : null, onclick: function () { ac(); } }, metin);
  };

  /* ---------- Ortak: ekip notu ---------- */
  function notlar(tur, id, liste) {
    return [
      altBaslik("Ekip notları"),
      el("p", { class: "v2-alan__ipucu" }, "Yalnız ekip görür; müşteriye gösterilmez. Not eklenir, değiştirilmez."),
      liste.length ? el("ol", { class: "v2-gecmis" }, ...liste.map(function (n) {
        return el("li", { class: "v2-gecmis--ekip" }, el("p", { class: "v2-gecmis__kim" }, (n.author || "Ekip") + " · ", zaman(n.createdAt)), el("p", { class: "v2-mesaj__metin" }, n.body));
      })) : el("p", { class: "v2-alan__ipucu" }, "Henüz not yok."),
      BVY.form({
        alanlar: [{ ad: "body", etiket: "Not", tur: "textarea", en: 1000, satir: 2 }],
        dugme: "Not ekle",
        basari: "Not eklendi.",
        dogrula: function (v) { return (v.body || "").length < 3 ? { body: "Not en az 3 karakter olmalı." } : null; },
        gonder: async function (v) { await BV.post("/api/admin/notes", { targetType: tur, targetId: id, body: v.body }); await BVY.detayYenile(); },
      }),
    ];
  }
  const gerekceDogrula = function (en) {
    return function (v) { return (v.reason || "").length < en ? { reason: "Gerekçe en az " + en + " karakter olmalı." } : null; };
  };

  /* ---------- Liste bölümü kalıbı ---------- */
  function listeBolumu(ad, cizici) {
    const form = $("[data-filtre='" + ad + "']");
    const kap = $("[data-liste='" + ad + "']");
    const sayfaKap = $("[data-sayfa='" + ad + "']");
    let sayfa = 1;
    async function yukle(n) {
      if (typeof n === "number") sayfa = n;
      BVY.yukleniyor(kap, true);
      try {
        const r = await cizici.getir(Object.assign(form ? BVY.formVeri(form) : {}, { page: sayfa }));
        koy(kap, cizici.ciz(r));
        if (sayfaKap) BVY.sayfalar(sayfaKap, r, function (s) { yukle(s); document.getElementById(ad + "-baslik").focus(); });
      } catch (h) {
        koy(kap, el("p", { class: "v2-durum v2-durum--hata" }, h.message));
      }
      BVY.yukleniyor(kap, false);
    }
    if (form) form.addEventListener("submit", function (e) { e.preventDefault(); yukle(1); });
    if (form) form.querySelectorAll("select").forEach(function (s) { s.addEventListener("change", function () { yukle(1); }); });
    return { yukle: function () { yukle(1); }, yenile: function () { yukle(); } };
  }

  /* =========================== Genel bakış =========================== */
  const KUYRUK = [
    { kod: "listingsPendingReview", ad: "İnceleme bekleyen ilan", hedef: "ilanlar", kur: function () { $("#ilan-durum").value = "pending_review"; } },
    { kod: "openDisputes", ad: "Açık uyuşmazlık", hedef: "uyusmazliklar" },
    { kod: "openContactMessages", ad: "Çözülmemiş iletişim mesajı", hedef: "mesajlar", kur: function () { $("#msj-durum").value = "open"; } },
    { kod: "openTickets", ad: "Açık destek talebi", hedef: "talepler" },
    { kod: "reports", ad: "Açık şikâyet (kişi, mesaj, değerlendirme)", hedef: "sikayetler" },
    { kod: "listingReports", ad: "Açık ilan bildirimi", hedef: "sikayetler" },
    { kod: "failedRefunds", ad: "Başarısız iade", hedef: "odemeler", kur: function () { $("#fin-gorunum").value = "refunds"; finDurumSecenek(); $("#fin-durum").value = "failed"; } },
  ];
  async function genelYukle() {
    if (BVY.rolVar("admin", "ops")) {
      $("[data-genel-kuyruk]").hidden = false;
      const kap = $("[data-kuyruklar]");
      BVY.yukleniyor(kap, true);
      try {
        const q = (await BV.get("/api/admin/summary")).queues;
        koy(kap, ...KUYRUK.map(function (k) {
          const n = q[k.kod];
          return el("li", null, el("a", {
            class: "v2-kuyruk" + (n ? "" : " v2-kuyruk--bos"), href: "#" + k.hedef,
            onclick: function (e) { e.preventDefault(); if (k.kur) k.kur(); BVY.ac(k.hedef); },
          }, el("span", { class: "v2-kuyruk__sayi" }, sayi.format(n)), el("span", { class: "v2-kuyruk__ad" }, k.ad)));
        }));
      } catch (h) { koy(kap, el("li", { class: "v2-durum v2-durum--hata" }, h.message)); }
      BVY.yukleniyor(kap, false);
    }
    if (BVY.rolVar("admin", "marketing") && BVY.genelGosterge) {
      $("[data-genel-gosterge]").hidden = false;
      BVY.genelGosterge($("[data-genel-kpi]"));
    }
  }
  BVY.bolum("genel", { roller: ["admin", "ops", "marketing"], yukle: genelYukle, yenile: genelYukle });

  /* =========================== İletişim mesajları (P14) =========================== */
  const MESAJ_DURUM = { new: "Yeni", in_progress: "İnceleniyor", resolved: "Çözüldü" };
  const sentetikRozet = function () { return BV.rozet("synthetic", "Sentetik test"); };
  const mesajlar = listeBolumu("mesajlar", {
    getir: function (v) { return BV.get("/api/admin/contact" + BVY.sorgu(v)); },
    ciz: function (r) {
      $("[data-eposta-not]").textContent = r.emailConnected
        ? "Her başvurunun bir kopyası destek kutusuna e-postayla gider. “E-posta gönderildi”, Gmail'in iletiyi kabul ettiğini gösterir; kutuya ulaştığını göstermez."
        : "E-posta gönderimi kapalı: başvurular burada birikir, kimseye e-posta gitmez.";
      return BVY.tablo("İletişim mesajları, toplam " + r.total, [{ ad: "Başvuru" }, { ad: "Gönderen" }, { ad: "Durum" }, { ad: "Sorumlu" }, { ad: "Geliş" }],
        r.messages.map(function (m) {
          return [
            [acButon(m.reference, function () { mesajAc(m.id, m.reference); }, m.name + " mesajını aç"), el("span", { class: "v2-tablo__ek" }, m.topicLabel),
              el("span", { class: "v2-tablo__etiketler" }, m.read ? null : BV.rozet("unread", "Okunmadı"), m.synthetic ? sentetikRozet() : null, m.emailStatus ? epostaRozet(m.emailStatus) : null)],
            m.name,
            durumRozet(m.status, m.statusLabel),
            m.assignedTo ? m.assignedTo.name || "Adsız hesap" : "Atanmadı",
            zaman(m.createdAt),
          ];
        }), "Bu süzgeçle iletişim mesajı yok.");
    },
  });
  BVY.bolum("mesajlar", { roller: ["admin", "ops"], yukle: mesajlar.yukle, yenile: mesajlar.yenile });

  /* Destek bildirimi (P15). "Gönderildi" = Gmail iletiyi kabul etti; kutuya ulaştığı buradan bilinemez. */
  const EPOSTA_ADI = { pending: "E-posta bekliyor", sent: "E-posta gönderildi", failed: "E-posta başarısız" };
  const EPOSTA_HATA = {
    EAUTH: "Gmail girişi reddetti; sunucu ayarı denetlenmeli",
    EXPIRED: "24 saat içinde gönderilemedi",
    UNCERTAIN: "Bağlantı gönderim sırasında koptu; ileti ulaşmış olabilir",
    EDNS: "Gmail sunucusu bulunamadı", ETLS: "Güvenli bağlantı kurulamadı",
    ETIMEDOUT: "Gmail zamanında yanıt vermedi", ESOCKET: "Gmail'e bağlanılamadı", ECONNECTION: "Gmail'e bağlanılamadı",
    EENVELOPE: "Gmail gönderimi reddetti", EMESSAGE: "Gmail iletiyi reddetti",
  };
  const epostaRozet = function (d) { return BV.rozet("mail-" + d, EPOSTA_ADI[d]); };
  const hataAdi = function (k) { return (EPOSTA_HATA[k] || "Gönderim hatası") + " (" + k + ")"; };
  function epostaDurumu(e) {
    if (!e) return "Yok (kayıt, e-posta bildirimi eklenmeden önce geldi)";
    if (e.status === "sent") return [epostaRozet("sent"), el("span", { class: "v2-eposta-not" }, "Gmail ", zaman(e.sentAt), " tarihinde kabul etti. Kutuya ulaştığı buradan doğrulanamaz.")];
    if (e.status === "failed") return [epostaRozet("failed"), el("span", { class: "v2-eposta-not" }, hataAdi(e.lastError || "BILINMIYOR"))];
    return [epostaRozet("pending"), el("span", { class: "v2-eposta-not" },
      !e.providerConnected ? "E-posta gönderimi kapalı; açılınca gönderilir."
      : e.nextAttemptAt ? ["Son deneme: " + hataAdi(e.lastError || "BILINMIYOR") + ". Yeniden denenecek: ", zaman(e.nextAttemptAt)]
      : "Bir dakika içinde gönderilir.")];
  }
  function gecmisMetni(h) {
    const d = h.detail || {};
    if (h.action === "contact.assigned") return d.assignedTo ? "Sorumlu: " + (d.name || "#" + d.assignedTo) : "Sorumlu kaldırıldı";
    if (h.action === "contact.status_changed") return "Durum: " + MESAJ_DURUM[d.from] + " → " + MESAJ_DURUM[d.to];
    if (h.action === "contact.email_retried") return "E-posta bildirimi yeniden sıraya alındı. Önceki sonuç: " + hataAdi(d.previousError || "BILINMIYOR");
    return DENETIM[h.action] || h.action;
  }

  function mesajAc(id, kod) {
    BVY.detayKapaninca = mesajlar.yenile;
    const adres = "/api/admin/contact/" + id;
    let ilk = true;
    return BVY.detay("Başvuru " + kod, async function () {
      let v = await BV.get(adres);
      // Pencere ilk açılışta okundu sayılır; "Okunmadı yap" sonrası yeniden çizim bunu geri almaz
      if (ilk && !v.message.read) v = await BV.patch(adres, { read: true });
      ilk = false;
      const m = v.message;
      const degistir = async function (govde) { await BV.patch(adres, Object.assign({ version: m.version }, govde)); await BVY.detayYenile(); };
      const dugme = function (metin, govde, basari) {
        return el("button", { class: "v2-mini", type: "button", onclick: async function (o) {
          o.currentTarget.disabled = true;
          try { await degistir(govde); BVY.durumDuyur(basari); } catch (h) { BVY.durumDuyur(h.message, true); await BVY.detayYenile(); }
        } }, metin);
      };
      const yenidenDugmesi = function (belirsiz) {
        return el("button", { class: "v2-mini", type: "button", onclick: async function (o) {
          o.currentTarget.disabled = true;
          try {
            await BV.post(adres + "/notification/retry", belirsiz ? { acceptDuplicate: true } : {});
            await BVY.detayYenile();
            BVY.durumDuyur("E-posta yeniden sıraya alındı.");
          } catch (h) { BVY.durumDuyur(h.message, true); await BVY.detayYenile(); }
        } }, belirsiz ? "Kutuda yok, yeniden gönder" : "E-postayı yeniden dene");
      };
      return [
        m.synthetic ? el("p", { class: "v2-sentetik", role: "note" }, "Sentetik test kaydı: ayrılmış bir test adresiyle yazıldı, gerçek müşteri değil.") : null,
        dl([
          ["Durum", durumRozet(m.status, m.statusLabel)],
          ["Gönderen", m.name],
          ["E-posta", m.email],
          ["Konu", m.topicLabel],
          ["Geliş", zaman(m.createdAt)],
          ["Sorumlu", m.assignedTo ? m.assignedTo.name || "Adsız hesap" : "Atanmadı"],
          ["Okunma", m.read ? [zaman(m.readAt), m.readBy ? " · " + (m.readBy.name || "Ekip") : ""] : "Okunmadı"],
          ["Destek bildirimi", epostaDurumu(m.notification)],
          ["Aydınlatma", ["Okudu · ", zaman(m.noticeReadAt), " · " + m.noticeVersion]],
        ]),
        altBaslik("Mesaj"),
        el("p", { class: "v2-mesaj__metin v2-mesaj-kutusu" }, m.body),
        altBaslik("İşlemler"),
        el("div", { class: "v2-kira__eylemler" },
          m.status === "new" ? dugme("İncelemeye al", { status: "in_progress" }, "İncelemeye alındı.") : null,
          m.status === "resolved" ? dugme("Yeniden aç", { status: "in_progress" }, "Başvuru yeniden açıldı.") : null,
          m.read ? dugme("Okunmadı yap", { read: false }, "Okunmadı olarak işaretlendi.") : dugme("Okundu yap", { read: true }, "Okundu olarak işaretlendi."),
          m.notification && m.notification.status === "failed" ? yenidenDugmesi(m.notification.lastError === "UNCERTAIN") : null),
        m.notification && m.notification.lastError === "UNCERTAIN" && m.notification.status === "failed"
          ? el("p", { class: "v2-alan__ipucu" }, "Önce destek kutusunda " + m.reference + " numarasını ara. İleti oradaysa yeniden gönderme; ikinci kopya oluşur.") : null,
        BVY.form({
          alanlar: [{ ad: "assignedTo", etiket: "Sorumlu", tur: "select", secenekler: [{ deger: "yok", ad: "Atanmadı", secili: !m.assignedTo }].concat(v.staff.map(function (p) {
            return { deger: String(p.id), ad: (p.name || "#" + p.id) + (BVY.ben && BVY.ben.id === p.id ? " (ben)" : ""), secili: Boolean(m.assignedTo && m.assignedTo.id === p.id) };
          })) }],
          dugme: "Sorumluyu kaydet",
          basari: "Sorumlu kaydedildi.",
          gonder: function (f) { return degistir({ assignedTo: f.assignedTo === "yok" ? null : Number(f.assignedTo) }); },
        }),
        m.status === "resolved"
          ? el("p", null, el("strong", null, "Çözüm notu: "), el("span", { class: "v2-mesaj__metin" }, m.resolutionNote), " · ", m.resolvedBy ? (m.resolvedBy.name || "Ekip") + " · " : "", zaman(m.resolvedAt))
          : BVY.form({
            alanlar: [{ ad: "resolutionNote", etiket: "Çözüm notu", tur: "textarea", en: 1000, satir: 2, ipucu: "Yalnız ekip görür; gönderene iletilmez." }],
            dugme: "Çözüldü olarak işaretle",
            basari: "Başvuru çözüldü olarak işaretlendi.",
            dogrula: function (f) { return (f.resolutionNote || "").length < 5 ? { resolutionNote: "Çözüm notu en az 5 karakter olmalı." } : null; },
            gonder: function (f) { return degistir({ status: "resolved", resolutionNote: f.resolutionNote }); },
          }),
        altBaslik("Geçmiş"),
        el("ol", { class: "v2-gecmis" }, ...v.history.map(function (h) {
          return el("li", null, el("p", { class: "v2-gecmis__kim" }, (h.actor || "İletişim formu") + " · ", zaman(h.createdAt)), el("p", null, gecmisMetni(h)));
        })),
      ].filter(Boolean);
    });
  }

  /* =========================== Hesaplar =========================== */
  const hesaplar = listeBolumu("musteriler", {
    getir: function (v) { return BV.get("/api/admin/users" + BVY.sorgu(v)); },
    ciz: function (r) {
      return BVY.tablo("Hesaplar, toplam " + r.total, [{ ad: "Hesap" }, { ad: "E-posta" }, { ad: "Durum" }, { ad: "Rol" }, { ad: "Açılış" }],
        r.users.map(function (u) {
          return [
            [acButon(u.displayName || "Adsız hesap", function () { kullaniciAc(u.id); }, (u.displayName || "Adsız hesap") + " hesabını aç"), el("span", { class: "v2-tablo__ek" }, "#" + u.id + (u.isDemo ? " · demo" : ""))],
            u.email,
            durumRozet(u.status, HESAP_DURUM[u.status]),
            u.roles.length ? u.roles.map(function (x) { return ROL_ADI[x] || x; }).join(", ") : "Müşteri",
            BV.gun(u.createdAt, true),
          ];
        }), "Bu süzgeçle hesap yok.");
    },
  });
  BVY.bolum("musteriler", { roller: ["admin", "ops"], yukle: hesaplar.yukle, yenile: hesaplar.yenile });

  function kullaniciAc(id) {
    BVY.detayKapaninca = hesaplar.yenile;
    return BVY.detay("Hesap #" + id, async function () {
      const v = await BV.get("/api/admin/users/" + id);
      const u = v.user;
      $("[data-detay-baslik]").textContent = (u.displayName || "Adsız hesap") + " · #" + u.id;
      const sayim = function (o, adlar) { const k = Object.keys(o); return k.length ? k.map(function (d) { return (adlar[d] || d) + " " + o[d]; }).join(", ") : "Yok"; };
      const parcalar = [
        dl([
          ["Durum", durumRozet(u.status, HESAP_DURUM[u.status])],
          ["Müşteri türü", MUSTERI_TURU[u.customerType]],
          ["E-posta", [u.email, u.emailVerified ? "" : " (doğrulanmadı)"]],
          ["Rol", u.roles.length ? u.roles.map(function (x) { return ROL_ADI[x] || x; }).join(", ") : "Müşteri"],
          ["Semt", u.area],
          ["Açılış", zaman(u.createdAt)],
          ["Son giriş", zaman(u.lastLoginAt)],
          u.isDemo ? ["Not", "Demo hesap"] : null,
        ]),
        altBaslik("Hareket özeti"),
        dl([
          ["Kiracı olarak", sayim(v.rentals.renter, KIRA_DURUM)],
          ["Sahip olarak", sayim(v.rentals.owner, KIRA_DURUM)],
          ["İlanlar", sayim(v.listings, ILAN_DURUM)],
          ["Açık destek talebi", sayi.format(v.openTickets)],
          ["Hakkında açık şikâyet", sayi.format(v.openReportsAgainst)],
        ]),
        v.recentRentals.length ? BVY.tablo("Son kiralamalar", [{ ad: "Kiralama" }, { ad: "Rolü" }, { ad: "Tarih" }, { ad: "Durum" }],
          v.recentRentals.map(function (r) {
            return [acButon("#" + r.id + " " + r.title, function () { kiralamaAc(r.id); }), r.role === "renter" ? "Kiracı" : "Sahip", tarihAraligi(r.start, r.end), durumRozet(r.status, r.statusLabel)];
          })) : null,
        altBaslik("İletişim izinleri"),
        v.consents.length ? el("ul", { class: "v2-duz-liste" }, ...v.consents.map(function (c) {
          return el("li", null, (IZIN_ADI[c.purpose] || c.purpose) + ": " + (c.granted ? "verdi" : "vermedi") + " · ", zaman(c.updatedAt));
        })) : el("p", { class: "v2-alan__ipucu" }, "Kayıtlı izin yok; kampanya kitlesine girmez."),
        altBaslik("Askı geçmişi"),
        v.moderation.length ? el("ol", { class: "v2-gecmis" }, ...v.moderation.map(function (m) {
          return el("li", null, el("p", { class: "v2-gecmis__kim" }, (m.action === "suspend" ? "Askıya alındı" : "Askı kaldırıldı") + " · " + (m.actor || "Ekip") + " · ", zaman(m.createdAt)), el("p", { class: "v2-mesaj__metin" }, m.reason));
        })) : el("p", { class: "v2-alan__ipucu" }, "Askı kaydı yok."),
      ];
      if (v.can.suspend) {
        parcalar.push(BVY.form({
          baslik: "Hesabı askıya al",
          aciklama: "Oturumlar kapanır ve giriş yapılamaz. Yayındaki ilanlar aramadan çekilir (durumları değişmez). Bekleyen ve ödeme bekleyen talepler kapanır, karşı taraf bilgilendirilir. Kesinleşmiş ve süren kiralamalar sürer. Kayıt silinmez.",
          alanlar: [{ ad: "reason", etiket: "Gerekçe", tur: "textarea", en: 500, ipucu: "En az 10 karakter. Askı geçmişinde kalır; denetim kaydına yazılmaz." }],
          dugme: "Askıya al", tehlike: true, basari: "Hesap askıya alındı.",
          dogrula: gerekceDogrula(10),
          gonder: async function (x) {
            const r = await BV.post("/api/admin/users/" + id + "/suspend", { reason: x.reason });
            await BVY.detayYenile();
            return r.closedRequests ? "Hesap askıya alındı; " + r.closedRequests + " bekleyen talep kapatıldı." : "Hesap askıya alındı.";
          },
        }));
      } else if (v.can.reinstate) {
        parcalar.push(BVY.form({
          baslik: "Askıyı kaldır",
          aciklama: "Hesap yeniden giriş yapabilir; ilanları aramaya döner. Kapanan talepler geri açılmaz.",
          alanlar: [{ ad: "reason", etiket: "Gerekçe", tur: "textarea", en: 500, ipucu: "En az 10 karakter." }],
          dugme: "Askıyı kaldır", basari: "Askı kaldırıldı.",
          dogrula: gerekceDogrula(10),
          gonder: async function (x) { await BV.post("/api/admin/users/" + id + "/reinstate", { reason: x.reason }); await BVY.detayYenile(); },
        }));
      } else if (u.id === BVY.ben.id) {
        parcalar.push(el("p", { class: "v2-alan__ipucu" }, "Kendi hesabında askı işlemi yapamazsın."));
      } else if (u.roles.length && !BVY.rolVar("admin")) {
        parcalar.push(el("p", { class: "v2-alan__ipucu" }, "Ekip hesabında askı işlemini yalnız yönetici yapar."));
      }
      return parcalar.concat(notlar("user", id, v.notes));
    });
  }
  BVY.kullaniciAc = kullaniciAc;

  /* =========================== İlanlar =========================== */
  const ilanlar = listeBolumu("ilanlar", {
    getir: function (v) { return BV.get("/api/admin/listings" + BVY.sorgu(v)); },
    ciz: function (r) {
      return BVY.tablo("İlanlar, toplam " + r.total, [{ ad: "İlan" }, { ad: "Sahip" }, { ad: "Durum" }, { ad: "İşaret" }, { ad: "Günlük", sayi: true }, { ad: "Güncelleme" }],
        r.listings.map(function (l) {
          const isaret = [];
          if (l.ruleCodes.length) isaret.push("Kural: " + l.ruleCodes.join(", "));
          if (l.openReports) isaret.push(l.openReports + " açık bildirim");
          return [
            [acButon(l.title, function () { ilanAc(l.id); }, l.title + " ilanını aç"), el("span", { class: "v2-tablo__ek" }, "#" + l.id + " · " + l.category + (l.isDemo ? " · demo" : ""))],
            [l.owner.name || "—", l.owner.suspended ? el("span", { class: "v2-tablo__ek" }, "Hesabı askıda: ilan aramada görünmez") : null],
            durumRozet(l.status, l.statusLabel),
            isaret.length ? isaret.join(" · ") : "—",
            tl(l.dailyPriceKurus),
            BV.gun(l.updatedAt, true),
          ];
        }), "Bu süzgeçle ilan yok.");
    },
  });
  BVY.bolum("ilanlar", { roller: ["admin", "ops"], yukle: ilanlar.yukle, yenile: ilanlar.yenile });

  function ilanAc(id) {
    BVY.detayKapaninca = ilanlar.yenile;
    return BVY.detay("İlan #" + id, async function () {
      const v = await BV.get("/api/admin/listings/" + id);
      const l = v.listing;
      $("[data-detay-baslik]").textContent = l.title + " · #" + l.id;
      const parcalar = [
        dl([
          ["Durum", [durumRozet(l.status, l.statusLabel), l.statusReason ? el("span", { class: "v2-tablo__ek" }, "Sahibe gösterilen gerekçe: " + l.statusReason) : null]],
          ["Sahip", [acButon(l.owner.name || "Sahip", function () { kullaniciAc(l.owner.id); }), l.owner.suspended ? " (hesabı askıda)" : ""]],
          ["Kategori", l.category],
          ["Durum (eşya)", l.condition],
          ["Günlük ücret", tl(l.dailyPriceKurus)],
          ["Depozito", l.depositKurus ? tl(l.depositKurus) : "Yok"],
          ["Semt (herkese açık)", l.area],
          ["Yayın", zaman(l.publishedAt)],
        ]),
        v.images.length ? el("ul", { class: "v2-detay__gorseller", "aria-label": "İlan fotoğrafları" }, ...v.images.map(function (g) {
          return el("li", null, el("img", { src: g.src, alt: g.alt || "", width: 160, height: 120, loading: "lazy" }));
        })) : null,
        l.description ? el("p", { class: "v2-mesaj__metin" }, l.description) : null,
        l.rules ? el("p", { class: "v2-alan__ipucu" }, "Kurallar: " + l.rules) : null,
        altBaslik("Durum geçmişi"),
        v.history.length ? el("ol", { class: "v2-gecmis" }, ...v.history.map(function (e) {
          return el("li", null, el("p", { class: "v2-gecmis__kim" }, (e.toLabel || e.to) + " · " + (AKTOR[e.actorKind] || e.actorKind) + " · ", zaman(e.createdAt)),
            e.reason ? el("p", { class: "v2-mesaj__metin" }, e.reason) : null,
            e.ruleCodes.length ? el("p", { class: "v2-alan__ipucu" }, "Kural kodları: " + e.ruleCodes.join(", ")) : null);
        })) : el("p", { class: "v2-alan__ipucu" }, "Geçmiş yok."),
        v.reports.length ? altBaslik("Bildirimler") : null,
        v.reports.length ? el("ul", { class: "v2-duz-liste" }, ...v.reports.map(function (b) {
          return el("li", null, "#" + b.id + " · " + b.reason + " · " + b.status + " · ", zaman(b.createdAt), b.details ? el("span", { class: "v2-tablo__ek v2-mesaj__metin" }, b.details) : null);
        })) : null,
      ];
      if (v.actions.length) {
        const gerekli = {};
        v.actions.forEach(function (a) { gerekli[a.action] = a.reasonRequired; });
        parcalar.push(BVY.form({
          baslik: "Karar ver",
          aciklama: "Ret ve askı gerekçesi ilan sahibine bildirimle gider. Kayıt silinmez; her karar geçmişte kalır.",
          alanlar: [
            { ad: "action", etiket: "Karar", tur: "select", secenekler: v.actions.map(function (a) { return { deger: a.action, ad: a.label + (a.reasonRequired ? " (gerekçe zorunlu)" : "") }; }) },
            { ad: "reason", etiket: "Gerekçe", tur: "textarea", en: 500, ipucu: "Ret, askı ve yeniden yayında en az 10 karakter." },
          ],
          dugme: "Kararı kaydet", basari: "Karar kaydedildi.",
          dogrula: function (x) { return gerekli[x.action] ? gerekceDogrula(10)(x) : null; },
          gonder: async function (x) {
            await BV.post("/api/admin/listings/" + id + "/decision", x.reason ? { action: x.action, reason: x.reason } : { action: x.action });
            await BVY.detayYenile();
            return "Karar kaydedildi; sahibe bildirim gitti.";
          },
        }));
      } else {
        parcalar.push(el("p", { class: "v2-alan__ipucu" }, "Bu durumda ekip kararı yok (taslak, arşiv ya da sahibin elindeki durumlar)."));
      }
      return parcalar.concat(notlar("listing", id, v.notes));
    });
  }
  BVY.ilanAc = function (id) { return ilanAc(id); };

  /* =========================== Kiralamalar =========================== */
  const kiralamalar = listeBolumu("kiralamalar", {
    getir: function (v) { return BV.get("/api/admin/rentals" + BVY.sorgu(v)); },
    ciz: function (r) {
      return BVY.tablo("Kiralamalar, toplam " + r.total, [{ ad: "Kiralama" }, { ad: "Kiracı · sahip" }, { ad: "Tarih" }, { ad: "Durum" }, { ad: "Ödeme" }, { ad: "Uyuşmazlık" }, { ad: "Toplam", sayi: true }],
        r.rentals.map(function (k) {
          return [
            [acButon("#" + k.id + " " + k.title, function () { kiralamaAc(k.id); }, "Kiralama " + k.id + " ayrıntısı")],
            [k.renter || "—", el("span", { class: "v2-tablo__ek" }, k.owner || "—")],
            tarihAraligi(k.start, k.end),
            durumRozet(k.status, k.statusLabel),
            k.paymentLabel,
            UYUSMAZLIK[k.dispute],
            tl(k.totalKurus),
          ];
        }), "Bu süzgeçle kiralama yok.");
    },
  });
  BVY.bolum("kiralamalar", { roller: ["admin", "ops"], yukle: kiralamalar.yukle, yenile: kiralamalar.yenile });

  function kiralamaAc(id, sonra) {
    BVY.detayKapaninca = sonra || kiralamalar.yenile;
    return BVY.detay("Kiralama #" + id, async function () {
      const v = await BV.get("/api/admin/rentals/" + id);
      const r = v.rental;
      const p = r.price;
      $("[data-detay-baslik]").textContent = "Kiralama #" + r.id + " · " + r.listing.title;
      const parcalar = [
        el("p", { class: "v2-test-not", role: "note" }, "Ödeme kayıtları TEST simülasyonudur; gerçek para hareketi yok."),
        dl([
          ["Durum", [durumRozet(r.status, r.statusLabel), r.statusReason ? el("span", { class: "v2-tablo__ek" }, r.statusReason) : null]],
          ["Ödeme", r.paymentLabel + (r.paymentWaived ? " (ödeme gerekmedi)" : "")],
          ["Uyuşmazlık", UYUSMAZLIK[r.dispute]],
          ["Tarih", tarihAraligi(r.start, r.end) + " · " + r.days + " gün"],
          ["Kiracı", acButon(r.renter.name || "Kiracı", function () { kullaniciAc(r.renter.id); })],
          ["Eşya sahibi", acButon(r.owner.name || "Sahip", function () { kullaniciAc(r.owner.id); })],
          ["İlan", acButon(r.listing.title, function () { ilanAc(r.listing.id); })],
        ]),
        altBaslik("Tutar"),
        BVY.tablo("Tutar dökümü", [{ ad: "Kalem" }, { ad: "Tutar", sayi: true }], [
          ["Günlük ücret", tl(p.dailyKurus)], ["Ara toplam", tl(p.subtotalKurus)], ["İndirim", tl(p.discountKurus)], ["Hizmet bedeli", tl(p.serviceFeeKurus)],
          ["Komisyon (%" + (p.commissionRateBp / 100).toLocaleString("tr-TR") + ")", tl(p.commissionKurus)], ["Sahibin kazancı", tl(p.ownerEarningKurus)],
          ["Kiracının ödediği", tl(p.totalKurus)], ["Depozito (bloke, gelir değil)", tl(p.depositKurus)],
        ]),
        altBaslik("Zaman çizelgesi"),
        el("ol", { class: "v2-gecmis" }, ...v.history.map(function (e) {
          return el("li", null, el("p", { class: "v2-gecmis__kim" }, (EKSEN[e.axis] || e.axis) + ": " + (e.from || "—") + " → " + e.to + " · " + (AKTOR[e.actorKind] || e.actorKind) + " · ", zaman(e.createdAt)),
            e.reason ? el("p", { class: "v2-mesaj__metin" }, e.reason) : null);
        }).concat(v.events.map(function (e) {
          return el("li", null, el("p", { class: "v2-gecmis__kim" }, (OLAY[e.kind] || e.kind) + " · " + (AKTOR[e.actorKind] || e.actorKind) + " · ", zaman(e.createdAt)));
        }))),
        el("p", { class: "v2-alan__ipucu" }, "Kanıt fotoğrafı: " + v.evidenceCount + " adet. Buluşma notu yalnız taraflara açıktır; fotoğraflar açık uyuşmazlıkta CRM'deki uyuşmazlık dosyasında görünür."),
      ];
      if (v.damageReports.length || v.claim || v.deposit) {
        parcalar.push(altBaslik("Hasar, kesinti ve depozito"));
        if (v.damageReports.length) {
          parcalar.push(el("ul", { class: "v2-duz-liste" }, ...v.damageReports.map(function (h) {
            return el("li", null, (h.reporterRole === "owner" ? "Sahip" : "Kiracı") + " · " + (ASAMA[h.stage] || h.stage) + " · " + h.status + " · ", zaman(h.createdAt),
              el("span", { class: "v2-tablo__ek v2-mesaj__metin" }, h.description), h.resolutionNote ? el("span", { class: "v2-tablo__ek" }, "Sonuç: " + h.resolutionNote) : null);
          })));
        }
        parcalar.push(dl([
          v.claim ? ["Kesinti teklifi", tl(v.claim.amountKurus) + " · " + v.claim.statusLabel] : null,
          v.claim && v.claim.note ? ["Sahibin notu", v.claim.note] : null,
          v.deposit ? ["Depozito", tl(v.deposit.amountKurus) + " · " + v.deposit.statusLabel + (v.deposit.capturedKurus ? " · tahsil " + tl(v.deposit.capturedKurus) : "")] : null,
        ]));
      }
      if (v.decision) {
        parcalar.push(altBaslik("Ekip kararı"), dl([
          ["Kesinti", tl(v.decision.capturedKurus)], ["Karar veren", v.decision.decidedBy || "Yönetici"], ["Tarih", zaman(v.decision.createdAt)], ["Gerekçe", v.decision.note],
        ]));
      } else if (r.dispute === "open") {
        parcalar.push(altBaslik("Uyuşmazlık kararı"));
        if (v.decisionLimitKurus === null) {
          parcalar.push(el("p", { class: "v2-alan__ipucu" }, "Kiracının kesinti teklifine yanıtı bekleniyor; yanıt gelmeden ya da süre dolmadan karar verilemez."));
        } else if (!BVY.rolVar("admin")) {
          parcalar.push(el("p", { class: "v2-alan__ipucu" }, "Bu uyuşmazlıkta depozitodan kesinti kararını yalnız yönetici verir. İnceleme notunu aşağıya ekleyebilirsin."));
        } else {
          const ust = v.decisionLimitKurus;
          parcalar.push(BVY.form({
            aciklama: ust > 0
              ? "Kesinti 0 ile " + tl(ust) + " arasında olabilir (sahibin istediği ve bloke tutarından küçük olan). 0 girersen bloke çözülür. Tahsil TEST yolundan yapılır ve sahibin hak edişine eklenir; komisyon alınmaz."
              : !v.deposit || v.deposit.status !== "held"
                ? "Bu kiralamada tutulan depozito yok; tek seçenek 0. Karar uyuşmazlığı kapatır ve hak edişi serbest bırakır."
                : "Kesinti teklifi olmadığı için tek seçenek 0: bloke çözülür, hak ediş serbest kalır.",
            alanlar: [
              { ad: "amount", etiket: "Kesinti (TL)", inputmode: "decimal", en: 12, deger: "0", ipucu: "Örneğin 450 ya da 450,50." },
              { ad: "note", etiket: "Gerekçe", tur: "textarea", en: 1000, ipucu: "En az 20 karakter. İki tarafa bildirilir." },
            ],
            dugme: "Kararı kaydet", basari: "Karar kaydedildi; iki tarafa bildirim gitti.",
            dogrula: function (x) {
              const h = {};
              const k = BV.kurusOku(x.amount || "0");
              if (k === null || Number.isNaN(k)) h.amount = "Tutarı sayı olarak yaz (örneğin 450,50).";
              else if (k > ust) h.amount = ust > 0 ? "Kesinti en çok " + tl(ust) + " olabilir." : "Bu uyuşmazlıkta kesinti yalnız 0 olabilir.";
              if ((x.note || "").length < 20) h.note = "Gerekçe en az 20 karakter olmalı.";
              return h;
            },
            gonder: async function (x) {
              await BV.post("/api/admin/disputes/" + id + "/decision", { capturedKurus: BV.kurusOku(x.amount || "0") || 0, note: x.note });
              await BVY.detayYenile();
            },
          }));
        }
      }
      parcalar.push(altBaslik("Ödeme kayıtları"),
        BVY.tablo("Ödemeler", [{ ad: "Ödeme" }, { ad: "Amaç" }, { ad: "Durum" }, { ad: "Tahsil", sayi: true }, { ad: "Bloke", sayi: true }, { ad: "Tarih" }],
          v.payments.map(function (x) {
            return ["#" + x.id + (x.isTest ? " (TEST)" : ""), AMAC[x.purpose] || x.purpose, (ODEME_DURUM[x.status] || x.status) + (x.failureCode ? " · " + x.failureCode : ""), tl(x.chargeKurus), tl(x.preauthKurus), BV.gun(x.paidAt || x.createdAt, true)];
          }), "Ödeme kaydı yok."));
      if (v.refunds.length) {
        parcalar.push(BVY.tablo("İadeler", [{ ad: "İade" }, { ad: "Neden" }, { ad: "Durum" }, { ad: "Tutar", sayi: true }, { ad: "Komisyon geri alımı", sayi: true }],
          v.refunds.map(function (f) { return ["#" + f.id, IADE_NEDEN[f.reason] || f.reason, IADE_DURUM[f.status] || f.status, tl(f.amountKurus), tl(f.commissionReversalKurus)]; })));
      }
      if (v.payout) {
        parcalar.push(dl([
          ["Hak ediş", v.payout.statusLabel],
          ["Kira payı", tl(v.payout.rentShareKurus)],
          ["Depozito kesintisi", tl(v.payout.depositCaptureKurus)],
          ["Toplam", tl(v.payout.amountKurus)],
          ["Serbest kalma", zaman(v.payout.availableAt)],
        ]));
      }
      if (v.ledger.length) {
        parcalar.push(el("details", { class: "v2-detay__acilir" }, el("summary", null, "Muhasebe defteri (" + v.ledger.length + " satır)"),
          BVY.tablo("Defter", [{ ad: "Kayıt" }, { ad: "Tutar", sayi: true }, { ad: "Tarih" }], v.ledger.map(function (x) { return [DEFTER[x.kind] || x.kind, tl(x.amountKurus), zaman(x.createdAt)]; }))));
      }
      if (v.tickets.length) {
        parcalar.push(altBaslik("Bağlı destek talepleri"), el("ul", { class: "v2-duz-liste" }, ...v.tickets.map(function (t) { return el("li", null, "#" + t.id + " " + t.subject + " · " + t.status); })));
      }
      return parcalar.concat(notlar("rental", id, v.notes));
    });
  }
  BVY.kiralamaAc = kiralamaAc;

  /* =========================== Ödeme, iade, hak ediş =========================== */
  const FIN_DURUM = { payments: ODEME_DURUM, refunds: IADE_DURUM, payouts: HAKEDIS_DURUM };
  function finDurumSecenek() {
    const s = $("#fin-durum");
    const m = FIN_DURUM[$("#fin-gorunum").value];
    koy(s, el("option", { value: "" }, "Hepsi"), ...Object.keys(m).map(function (k) { return el("option", { value: k }, m[k]); }));
  }
  finDurumSecenek();
  $("#fin-gorunum").addEventListener("change", finDurumSecenek);
  const kiraBag = function (id) { return acButon("#" + id, function () { kiralamaAc(id, odemeler.yenile); }, "Kiralama " + id + " ayrıntısı"); };
  const odemeler = listeBolumu("odemeler", {
    getir: function (v) { return BV.get("/api/admin/finance" + BVY.sorgu(v)); },
    ciz: function (r) {
      if (r.view === "refunds") {
        return BVY.tablo("İadeler, toplam " + r.total, [{ ad: "İade" }, { ad: "Kiralama" }, { ad: "Neden" }, { ad: "Durum" }, { ad: "Tutar", sayi: true }, { ad: "Komisyon geri alımı", sayi: true }, { ad: "Tarih" }],
          r.rows.map(function (f) { return ["#" + f.id, kiraBag(f.rentalId), IADE_NEDEN[f.reason] || f.reason, (IADE_DURUM[f.status] || f.status) + (f.attempts > 1 ? " · " + f.attempts + " deneme" : ""), tl(f.amountKurus), tl(f.commissionReversalKurus), BV.gun(f.completedAt || f.createdAt, true)]; }), "Bu süzgeçle iade yok.");
      }
      if (r.view === "payouts") {
        return BVY.tablo("Hak edişler, toplam " + r.total, [{ ad: "Hak ediş" }, { ad: "Kiralama" }, { ad: "Sahip" }, { ad: "Durum" }, { ad: "Kira payı", sayi: true }, { ad: "Kesinti", sayi: true }, { ad: "Toplam", sayi: true }],
          r.rows.map(function (h) { return ["#" + h.id, kiraBag(h.rentalId), h.owner || "—", h.statusLabel, tl(h.rentShareKurus), tl(h.depositCaptureKurus), tl(h.amountKurus)]; }), "Bu süzgeçle hak ediş yok.");
      }
      return BVY.tablo("Ödemeler, toplam " + r.total, [{ ad: "Ödeme" }, { ad: "Kiralama" }, { ad: "Amaç" }, { ad: "Durum" }, { ad: "Tahsil", sayi: true }, { ad: "Komisyon", sayi: true }, { ad: "Tarih" }],
        r.rows.map(function (x) { return ["#" + x.id + (x.isTest ? " (TEST)" : ""), kiraBag(x.rentalId), AMAC[x.purpose] || x.purpose, ODEME_DURUM[x.status] || x.status, tl(x.chargeKurus), tl(x.commissionKurus), BV.gun(x.paidAt || x.createdAt, true)]; }), "Bu süzgeçle ödeme yok.");
    },
  });
  BVY.bolum("odemeler", { roller: ["admin", "ops"], yukle: odemeler.yukle, yenile: odemeler.yenile });

  /* =========================== Uyuşmazlıklar =========================== */
  const uyusmazlik = listeBolumu("uyusmazliklar", {
    getir: function () { return BV.get("/api/admin/disputes").then(function (r) { return Object.assign(r, { page: 1, pageCount: 1, total: r.disputes.length }); }); },
    ciz: function (r) {
      return BVY.tablo("Açık uyuşmazlıklar, " + r.total + " kayıt", [{ ad: "Kiralama" }, { ad: "Kiracı · sahip" }, { ad: "Açılış" }, { ad: "Kesinti teklifi" }, { ad: "Depozito" }, { ad: "Karar" }],
        r.disputes.map(function (u) {
          return [
            [acButon("#" + u.rentalId + " " + u.title, function () { kiralamaAc(u.rentalId, uyusmazlik.yenile); }, "Kiralama " + u.rentalId + " uyuşmazlığını aç"), el("span", { class: "v2-tablo__ek" }, u.openReports + " açık hasar bildirimi")],
            [u.renter || "—", el("span", { class: "v2-tablo__ek" }, u.owner || "—")],
            zaman(u.openedAt),
            u.claim ? [tl(u.claim.amountKurus), el("span", { class: "v2-tablo__ek" }, u.claim.statusLabel)] : "Teklif yok",
            u.deposit ? [tl(u.deposit.amountKurus), el("span", { class: "v2-tablo__ek" }, u.deposit.statusLabel)] : "Yok",
            u.readyForDecision ? (BVY.rolVar("admin") ? "Karar verilebilir" : "Yönetici kararı bekliyor") : "Kiracı yanıtı bekleniyor",
          ];
        }), "Açık uyuşmazlık yok.");
    },
  });
  BVY.bolum("uyusmazliklar", { roller: ["admin", "ops"], yukle: uyusmazlik.yukle, yenile: uyusmazlik.yenile });

  /* =========================== Denetim kaydı =========================== */
  const TUR_ADI = { user: "Hesap", listing: "İlan", rental: "Kiralama", campaign: "Kampanya", payment: "Ödeme", refund: "İade", payout: "Hak ediş", report: "Şikâyet", support_ticket: "Destek talebi", review: "Değerlendirme", listing_report: "İlan bildirimi", conversation: "Konuşma", message: "Mesaj", address: "Adres" };
  let turlerDoldu = false;
  const denetim = listeBolumu("denetim", {
    getir: function (v) {
      if (v.targetId && !/^[1-9][0-9]*$/.test(v.targetId)) return Promise.reject(new Error("Hedef no yalnız rakam olabilir."));
      return BV.get("/api/admin/audit-events" + BVY.sorgu(v));
    },
    ciz: function (r) {
      if (!turlerDoldu) {
        turlerDoldu = true;
        const s = $("#den-tur");
        r.targetTypes.forEach(function (t) { s.append(el("option", { value: t }, TUR_ADI[t] || t)); });
      }
      return BVY.tablo("Denetim kaydı, toplam " + r.total, [{ ad: "Zaman" }, { ad: "Kim" }, { ad: "İşlem" }, { ad: "Hedef" }, { ad: "Ayrıntı" }],
        r.events.map(function (e) {
          const m = e.metadata ? Object.keys(e.metadata).map(function (k) { const x = e.metadata[k]; return k + ": " + (typeof x === "object" ? JSON.stringify(x) : x); }).join(" · ") : "—";
          return [zaman(e.createdAt), e.actor, [DENETIM[e.action] || e.action, el("span", { class: "v2-tablo__ek" }, el("code", null, e.action))],
            e.targetType ? (TUR_ADI[e.targetType] || e.targetType) + (e.targetId ? " #" + e.targetId : "") : "—", el("span", { class: "v2-tablo__ek" }, m)];
        }), "Bu süzgeçle kayıt yok.");
    },
  });
  BVY.bolum("denetim", { roller: ["admin"], yukle: denetim.yukle, yenile: denetim.yenile });
})();
