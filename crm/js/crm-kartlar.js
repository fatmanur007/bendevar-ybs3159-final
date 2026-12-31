/* =====================================================================
   Gösterge kartlarının tanımı (crm-kartlar.js) — çalışma alanları ve pano aynı adı, aynı alanı gösterir (window.BVKart).
   Veri: GET /api/crm/indicators. Kart: [ad, değer, alt satır, bölüm süzgeci, biçim]. Değeri undefined olan kart
   (rolün görmediği alan) çizilmez.
   ===================================================================== */
(() => {
  "use strict";
  const n = (x) => Number(x).toLocaleString("tr-TR");
  const tl = (k) => n(Math.round(k / 100)) + " TL";
  /* Hazır dönemler: iki CRM ekranındaki bütün tarih süzgeçleri bu listeyi kullanır. Günler Türkiye günüdür, iki uç dahildir. */
  const bugunTR = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" });
  const ekle = (g, k) => new Date(Date.parse(g + "T00:00:00Z") + k * 86400000).toISOString().slice(0, 10);
  const DONEMLER = [["bugun", "Bugün"], ["7", "Son 7 gün"], ["30", "Son 30 gün"], ["90", "Son 90 gün"], ["ay", "Bu ay"], ["gecen", "Geçen ay"], ["yil", "Bu yıl"], ["hepsi", "Bütün tarihler"]];
  function donemAraligi(kod, bugun = bugunTR()) {
    const ay = bugun.slice(0, 8) + "01";
    if (kod === "bugun") return { start: bugun, end: bugun };
    if (kod === "ay") return { start: ay, end: bugun };
    if (kod === "gecen") return { start: ekle(ay, -1).slice(0, 8) + "01", end: ekle(ay, -1) };
    if (kod === "yil") return { start: bugun.slice(0, 5) + "01-01", end: bugun };
    if (kod === "hepsi") return { start: "", end: "" };
    return { start: ekle(bugun, 1 - Number(kod)), end: bugun };
  }
  /** Seçili aralığın hazır dönemi; yoksa "ozel". ilk: kayıtların başladığı gün, hazır dönem ondan önceye taşmaz. */
  function donemKodu(start, end, bugun = bugunTR(), ilk = "") {
    if ((!start && !end) || (ilk && start === ilk && end === bugun)) return "hepsi";
    return DONEMLER.map((x) => x[0]).find((k) => { const a = donemAraligi(k, bugun); return k !== "hepsi" && (a.start < ilk ? ilk : a.start) === start && a.end === end; }) ?? "ozel";
  }
  const KART = {
    customers: (d, y) => [
      ["Toplam müşteri", d.total, "Arşiv dahil", { archived: "all" }], ["Yeni müşteri", d.new, y.period?.start ? "Seçili dönemde" : "Son 30 günde"], ["Aktif müşteri", d.active, "Son 90 günde işlemi var", { lifecycle: "active" }],
      ["Tekrar kiralayan", d.repeat, `${n(d.renters)} kiralayandan`], ["Şampiyon", d.champions, "RFM segmenti", { segment: "champions" }], ["Toplam harcama", d.netSpendKurus, "İade düşülmüş", null, "tl"], ["Kişi başı kiralama", d.rentalsPerRenter, "Kiralayan başına", null, "ondalik"],
    ],
    rentals: (d, y) => [
      ["Toplam kiralama", d.total, "Bütün talepler"], ["Aktif", d.active, "Şu an kirada"], ["Geciken", d.overdue, "Aktifin içinde", { focus: "overdue" }], ["Bekleyen", d.pending, "Onay ya da ödeme"], ["Teslim bekleyen", d.upcoming, "Ödemesi alındı"], ["Tamamlanan", d.completed, y.period ? `Dönemde biten ${n(d.completedInPeriod)}, ${n(d.paidRentals)} ödemeli` : `${n(d.paidRentals)} tanesi gelire girdi`, { stage: "completed" }],
      ["İptal edilen", d.cancelled, `${n(d.cancelledParts.cancelled)} iptal, ${n(d.cancelledParts.rejected)} ret, ${n(d.cancelledParts.expired)} süre aşımı`, { stage: "cancelled" }], ["Net kiralama hacmi", d.netVolumeKurus, "Tamamlanan ve ödenen", null, "tl"], ["Komisyon geliri", d.commissionKurus, "İade düşülmüş", null, "tl"],
    ],
    items: (d) => [
      ["Toplam eşya", d.total, d.multiListed ? `${n(d.listings)} ilanda; ${n(d.multiListed)} eşyanın birden çok ilanı var` : `${n(d.listings)} ilanda`], ["Aktif eşya", d.active, "En az bir ilanı yayında", { state: "active" }], ["Kiralamaya uygun", d.available, "Bugün müsait", { state: "available" }], ["Kiralanmış", d.rented, "Bugün kirada", { state: "rented" }],
      ["Bakımda", d.maintenance, "Takvimde bakım kaydı", { state: "maintenance" }], ["Pasif eşya", d.passive, "Yayında ilanı yok ya da kapalı", { state: "passive" }],
      ["Kullanım oranı", d.utilizationRate, "Kirada, müsait ve bakımdakiler içinde", null, "yuzde"],
    ],
    listings: (d) => [
      ["Toplam ilan", d.total, "Silinenler hariç"], ["Yayında", d.published, null, { status: "published" }], ["Onay bekleyen", d.pending, null, { status: "pending_review" }], ["Düzeltme istenen", d.changes, "Sahibinde", { status: "changes_requested" }], ["Reddedilen", d.rejected, null, { status: "rejected" }],
      ["Pasif ilan", d.passive, `${n(d.passiveParts.paused)} duraklatılmış, ${n(d.passiveParts.draft)} taslak`], ["Askıda", d.suspended, null, { status: "suspended" }], ["Kiralanmış", d.rented, "Eşyası şu an kirada"],
    ],
    support: (d, y) => [
      ["Toplam talep", d.total, "İletişim formu hariç"], ["Açık talep", d.open, "Yanıt bekleyen ve işlemde", { status: "unresolved" }], ["Yanıt bekleyen", d.waiting, "Ekipten", { stage: "waiting" }], ["İşlemde", d.processing, "İnceleniyor ya da müşteriyi bekliyor", { stage: "processing" }], ["Çözümlenen", d.resolved, y.period ? `Dönemde çözülen ${n(d.resolvedInPeriod)}` : null, { status: "resolved" }], ["Kapatılan", d.closed, null, { status: "closed" }],
      ["Ort. çözüm süresi", d.avgResolutionHours, "Çözülen taleplerde", null, "sure"],
    ],
  };
  /** Genel bakış: büyük sayı bugüne kadarki durum (modül ekranındaki süzgeçsiz sayı), alt satır seçili dönem. */
  const genel = ({ data: { customers: m, rentals: k }, flows: f }) => [
    ["Toplam müşteri", m.total, "Arşiv dahil", "/crm/#/musteriler"], ["Yeni müşteri", f.customers, "Seçili dönemde", "/crm/#/musteriler"], ["Toplam kiralama", k.total, `Dönemde ${n(f.rentals)} yeni`, "/crm/pazarlama#/kiralamalar"], ["Aktif kiralama", k.active, `${n(k.overdue)} geciken`, "/crm/operasyon#/kiralamalar?stage=active"], ["Tamamlanan kiralama", k.completed, `Dönemde ${n(f.completedRentals)}${f.paidRentals === f.completedRentals ? "" : `, ${n(f.paidRentals)} ödemeli`}`, "/crm/pazarlama#/kiralamalar?stage=completed"],
    ["Toplam gelir", k.commissionKurus, f.commissionKurus === undefined ? null : `Komisyon; dönemde ${tl(f.commissionKurus)}`, "/crm/yonetici#/finans", "tl"],
  ];
  const GRAFIK = {
    customers: ["Müşteri kazanımı", [["customers", "Yeni müşteri"]]], rentals: ["Kiralama sayıları", [["created", "Açılan talep"], ["completed", "Tamamlanan"]]],
    items: ["Eklenen eşyalar", [["created", "Yeni eşya"]]], listings: ["İlan oluşturma", [["created", "Yeni ilan"]]], support: ["Destek talepleri", [["created", "Açılan"], ["resolved", "Çözülen"]]],
  };
  const KONU = { account: "Hesap", listing: "İlan", rental: "Kiralama", payment: "Ödeme", damage: "Hasar ve kesinti", safety: "Güvenlik", other: "Diğer" };
  /** Dağılım satırları: aynı ada düşen konular (site kodu ve örnek kaydın adı) tek satırda toplanır. */
  function dagilim(modul, d) {
    if (modul === "customers") return { ad: "Müşteri segmentleri", satirlar: d.segments.map((x) => ({ ad: x.label, n: x.count, suz: { segment: x.code ?? "none" } })) };
    const m = new Map();
    for (const x of d.categories) { const ad = (modul === "support" && KONU[x.key]) || x.key || "Belirtilmedi"; m.set(ad, (m.get(ad) ?? 0) + x.count); }
    return { ad: modul === "support" ? "Talep konuları" : "Kategori dağılımı", satirlar: [...m].map(([ad, k]) => ({ ad, n: k, suz: null })).sort((a, b) => b.n - a.n).slice(0, 10) };
  }
  /** Analitik ekranı: [veri anahtarı, başlık, seriler, biçim]. Rolün görmediği seri ve grafik çizilmez. */
  const ANALIZ = [
    ["rentals", "Kiralama trendi", [["created", "Açılan talep"], ["completed", "Tamamlanan"]]], ["revenue", "Gelir değişimi", [["netVolumeKurus", "Net hacim"], ["commissionKurus", "Komisyon"]], "tl"],
    ["customers", "Müşteri kazanımı", [["customers", "Yeni müşteri"]]], ["listings", "Eklenen ilanlar", [["created", "Yeni ilan"]]], ["support", "Destek talebi trendi", [["created", "Açılan"], ["resolved", "Çözülen"]]],
  ];
  const analizler = (y) => ANALIZ.filter(([k]) => y.data[k]).map(([k, ad, s, bicim]) => ({ k, ad, bicim, trend: y.data[k].trend, seriler: s.filter(([a]) => y.data[k].trend.monthly.some((x) => x[a] !== undefined)) })).filter((x) => x.seriler.length);
  /** Günlük eksen en çok 62 gündür; daha uzun dönemde son 30 gün çizilir ve bu yazılır. */
  const eksenNotu = (y, siklik) => (siklik === "monthly" ? "En çok son 12 ay" : y.period?.start && (Date.parse(y.period.end ?? y.today) - Date.parse(y.period.start)) / 86400000 < 62 ? "Dönemin her günü" : "Son 30 gün");
  /** Günlük eksenin göstermediği kadar uzun bir dönem seçiliyse grafik aylık açılır; böylece kartlarla aynı dönemi anlatır. */
  const ilkSiklik = (y) => (y.period?.start && eksenNotu(y, "daily") === "Son 30 gün" ? "monthly" : "daily");
  const bosNotu = (y, siklik) => (siklik === "daily" && eksenNotu(y, siklik) === "Son 30 gün" ? "Son 30 günde kayıt yok. Daha eskisi için Aylık’ı seç." : "Bu aralıkta kayıt yok.");
  /* Geri dönüş tablosu: tek renk, açıktan koyuya beş basamak; koyu hücre daha çok geri dönüş demektir. Basamaklar yan yana karışmayacak kadar aralıklıdır. Aralık tablodaki gerçek en düşük ve en yüksek orana göre bölünür; ilk ay hep %100 olduğundan ölçeğe girmez. */
  const DONUS = [["#E4F5EA", "#17251C"], ["#A9DDBC", "#17251C"], ["#5CB583", "#10231B"], ["#1D7F4C", "#FFFFFF"], ["#0E5132", "#FFFFFF"]];
  const DONUS_ILK = ["#E6EAE8", "#33443C"];
  function donusOlcegi(oranlar) {
    const l = oranlar.filter((x) => x !== null && x !== undefined);
    const alt = l.length ? Math.floor(Math.min(...l)) : 0, ust = l.length ? Math.ceil(Math.max(...l)) : 0;
    const adim = Math.max(1, Math.ceil((ust - alt) / DONUS.length));
    const araliklar = l.length ? DONUS.map((r, i) => ({ renk: r[0], bas: alt + i * adim, son: alt + (i + 1) * adim })).filter((x) => x.bas < ust || x.bas === alt) : [];
    return { araliklar, renk: (o) => DONUS[Math.max(0, Math.min(DONUS.length - 1, Math.floor((o - alt) / adim)))] };
  }
  const donusAnahtari = (olcek) => window.BV.el("ul", { class: "donus-anahtar", "aria-label": "Renk anahtarı, geri dönüş oranı; açık az, koyu çok" }, ...olcek.araliklar.map((x) => {
    const i = window.BV.el("i", { "aria-hidden": "true" });
    i.style.background = x.renk;
    return window.BV.el("li", null, i, `%${x.bas}–${Math.min(100, x.son)}`);
  }));
  window.BVKart = { DONUS_ILK, donusOlcegi, donusAnahtari, DONEMLER, donemAraligi, donemKodu, bugunTR, analizler, eksenNotu, ilkSiklik, bosNotu, KART, GRAFIK, genel, dagilim, kartlar: (modul, y) => KART[modul](y.data, y).filter((x) => x[1] !== undefined) };
})();
