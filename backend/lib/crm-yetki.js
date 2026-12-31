/* =====================================================================
   CRM rol kuralları (backend/lib/crm-yetki.js) · P18-F2
   ---------------------------------------------------------------------
   Modül ve işlem yetkilerinin TEK kaynağı. /crm/session (menü ve düğmeler) ve
   /crm/access (rol ve erişim matrisi) buradan okur. Uç yetkileri ise her ucun kendi
   requireRoles korumasından, sunucu açılırken toplanır (security.js › yetkiKaydi).
   ===================================================================== */

export const ROLLER = Object.freeze(["admin", "ops", "marketing"]);
export const ROL_ADLARI = Object.freeze({ admin: "Yönetici", ops: "Operasyon", marketing: "Pazarlama" });

const HEPSI = ROLLER;
const PERSONEL = Object.freeze(["admin", "ops"]);
const ANALITIK = Object.freeze(["admin", "marketing"]);

/** Menü modülleri, menüdeki sırayla. */
export const MODUL_ROLLERI = Object.freeze([
  ["genel", "Özet", HEPSI],
  ["denetim", "Departman denetimi", Object.freeze(["admin"])],
  ["gorevler", "Görevler", PERSONEL],
  ["takvim", "Takvim", PERSONEL],
  ["musteriler", "Müşteriler", PERSONEL],
  ["kiralamalar", "Kiralamalar", HEPSI],
  ["ilanlar", "Eşya ve ilanlar", HEPSI],
  ["parcalar", "Parça kontrolü", PERSONEL],
  ["iadeler", "İade işlemleri", PERSONEL],
  ["talep", "Talep analizi", PERSONEL],
  ["finans", "Finans", Object.freeze(["admin"])],
  ["hizmet", "Müşteri hizmetleri", PERSONEL],
  ["segmentler", "Müşteri segmentleri", ANALITIK],
  ["pazarlama", "Pazarlama", ANALITIK],
  ["analitik", "Analitik", ANALITIK],
  ["sistem", "Sistem yönetimi", Object.freeze(["admin"])],
  ["asistan", "Asistan", HEPSI],
].map(([code, label, roles]) => Object.freeze({ code, label, roles })));

/** Uç düzeyinin altındaki işlem kuralları; işleyiciler ve arayüz aynı listeyi kullanır. */
export const YETENEK_ROLLERI = Object.freeze({
  personel: Object.freeze({ label: "Müşteri ve kiralama kayıtlarını görmek", roles: PERSONEL, where: "Menü ve bağlantılar" }),
  analytics: Object.freeze({ label: "Analitik ve kampanya sonuçlarını görmek", roles: ANALITIK, where: "Menü ve bağlantılar" }),
  manageOps: Object.freeze({ label: "Destek talebi, şikâyet, ilan onayı ve parça kontrolünü yönetmek", roles: Object.freeze(["ops"]), where: "Destek, ilan kararı ve parça kontrolü uçları; yönetici yalnız görür" }),
  editCampaigns: Object.freeze({ label: "Kampanya oluşturmak ve değiştirmek", roles: Object.freeze(["marketing"]), where: "Kampanya uçları" }),
  approveCampaigns: Object.freeze({ label: "Kampanyayı, bütçesini ve kullanım sınırını onaylamak, duraklatmak", roles: Object.freeze(["admin"]), where: "Kampanya onay uçları; kendi gönderdiğini onaylayamaz" }),
  viewCoupons: Object.freeze({ label: "Kiralamadaki kupon indirimini görmek", roles: PERSONEL, where: "Kupon uçları" }),
  cancelPaid: Object.freeze({ label: "Ödemesi alınmış kiralamayı iptal etmek", roles: Object.freeze(["admin"]), where: "Kiralama iptal ucu, işleyicide" }),
  decideDisputes: Object.freeze({ label: "Uyuşmazlığı karara bağlamak", roles: Object.freeze(["admin"]), where: "Yönetim paneli uyuşmazlık ucu" }),
  finance: Object.freeze({ label: "Hacim, komisyon, hak ediş ve mutabakat tutarlarını görmek", roles: Object.freeze(["admin"]), where: "Finans uçları ve bütün CRM yanıtlarındaki alan süzgeci" }),
  proposeDisputes: Object.freeze({ label: "Uyuşmazlık için çözüm önerisi hazırlamak", roles: PERSONEL, where: "Uyuşmazlık öneri ucu" }),
  exportEmails: Object.freeze({ label: "Müşteri CSV'sinde e-posta sütununu almak", roles: Object.freeze(["admin"]), where: "CSV dışa aktarma ucu, işleyicide (CSV'nin kendisi yönetici ve operasyona açık)" }),
  churnPersons: Object.freeze({ label: "Pasifleşme sinyalindeki kişi listesini görmek", roles: Object.freeze(["admin"]), where: "Pasifleşme ucu, işleyicide (sayılar yönetici ve pazarlamaya açık)" }),
});

/* ---------- Çalışma alanları ----------
   Tek CRM, üç çalışma alanı: aynı sayfa ve aynı kayıtlar; menü, ana ekran ve öncelik role göre değişir.
   Menü satırı: [ad, adres, simge]. "/crm/#/…" yöneticinin pano ekranıdır; "#/…" çalışma alanının içidir. */
const M = (label, href, icon) => Object.freeze({ label, href, icon });
const G = (title, ...items) => Object.freeze({ title, items: Object.freeze(items) });
export const CALISMA_ALANLARI = Object.freeze({
  admin: Object.freeze({ role: "admin", code: "yonetici", path: "/crm/yonetici", title: "Yönetici paneli", home: "Finans", assistant: "Yönetici asistanı",
    modules: Object.freeze(["finans", "denetim", "sistem"]), menu: Object.freeze([
    G("Yönetim", M("Finans", "#/finans", "finans"), M("Analitik", "/crm/#/analitik", "analitik"), M("Müşteriler", "/crm/#/musteriler", "musteriler"), M("CRM panosu", "/crm/#/genel", "segmentler")),
    G("Denetim", M("Operasyon denetimi", "#/denetim/operasyon", "gorevler"), M("Pazarlama denetimi", "#/denetim/pazarlama", "pazarlama"), M("Ekip ve yetkilendirme", "#/sistem/ekip", "ekip")),
  ]) }),
  ops: Object.freeze({ role: "ops", code: "operasyon", path: "/crm/operasyon", title: "Operasyon paneli", home: "Operasyon özeti", assistant: "Operasyon asistanı",
    modules: Object.freeze(["genel", "gorevler", "takvim", "kiralamalar", "ilanlar", "parcalar", "hizmet", "iadeler", "musteriler", "talep", "asistan"]), menu: Object.freeze([
    G("Bugün", M("Operasyon özeti", "#/genel", "genel"), M("Görevler", "#/gorevler", "gorevler"), M("Günlük işler", "#/gorevler/gunluk", "kohort"), M("Takvim", "#/takvim", "takvim")),
    G("Kiralama", M("Kiralama yönetimi", "#/kiralamalar", "kiralamalar"), M("İlan onayı ve eşyalar", "#/ilanlar", "ilanlar"), M("Parça kontrolü", "#/parcalar", "parcalar"), M("İade işlemleri", "#/iadeler", "finans"), M("Talep analizi", "#/talep", "analitik")),
    G("Müşteri ve destek", M("Destek talepleri", "#/hizmet/talepler", "hizmet"), M("Destek analizi", "#/hizmet", "karsilastir"), M("Şikâyetler", "#/hizmet/sikayetler", "sikayet"), M("Uyuşmazlıklar", "#/hizmet/uyusmazliklar", "uyusmazlik"), M("Müşteriler", "#/musteriler", "musteriler")),
    G("Yardım", M("Operasyon asistanı", "#/asistan", "asistan")),
  ]) }),
  marketing: Object.freeze({ role: "marketing", code: "pazarlama", path: "/crm/pazarlama", title: "Pazarlama paneli", home: "Pazarlama özeti", assistant: "Pazarlama asistanı",
    modules: Object.freeze(["genel", "segmentler", "analitik", "kiralamalar", "ilanlar", "pazarlama", "asistan"]), menu: Object.freeze([
    G("Müşteri", M("Pazarlama özeti", "#/genel", "genel"), M("Müşteri segmentasyonu", "#/segmentler", "segmentler"), M("Performans analizi", "#/analitik", "analitik"), M("Kohort analizi", "#/analitik/kohort", "kohort")),
    G("Kampanya", M("Kampanya yönetimi", "#/pazarlama", "pazarlama"), M("Kampanya onayları", "#/pazarlama/onaylar", "gorevler"), M("Kampanya analizi", "#/pazarlama/analiz", "karsilastir")),
    G("Pazar yeri", M("Kiralamalar", "#/kiralamalar", "kiralamalar"), M("Eşya ve ilanlar", "#/ilanlar", "ilanlar")),
    G("Yardım", M("Pazarlama asistanı", "#/asistan", "asistan")),
  ]) }),
});
/** Panele giriş: kişinin kendi rolü ya da denetim için yönetici. Panele girmek yetki vermez; her işlem yine ucun kendi rol korumasındadır. */
export const alanaGirer = (kullaniciRolleri, alan) => rolVar(kullaniciRolleri, [alan.role, "admin"]);
/** Kişinin girebildiği alanlar, öncelik sırasıyla (yönetici, operasyon, pazarlama). */
export const calismaAlanlari = (kullaniciRolleri) => ROLLER.map((r) => CALISMA_ALANLARI[r]).filter((a) => alanaGirer(kullaniciRolleri, a));
/** Sağ üstteki panel değiştirici: üç panel de listelenir, kapalı olan kilitli görünür. */
export const paneller = (kullaniciRolleri) => ROLLER.map((r) => CALISMA_ALANLARI[r]).map((a) => ({ role: a.role, path: a.path, label: ROL_ADLARI[a.role], open: alanaGirer(kullaniciRolleri, a) }));
/** Girişten sonra ekip üyesinin gideceği yer (kendi rolü); ekip rolü olmayan üye sitede kalır (null). */
export const ekipAdresi = (kullaniciRolleri) => CALISMA_ALANLARI[ROLLER.find((r) => kullaniciRolleri.includes(r))]?.path ?? null;

/* ---------- Hassas alan süzgeci ----------
   CRM ve yönetim uçlarının yanıtından, rolün görmemesi gereken alan adları gönderilmeden önce çıkarılır.
   Birden çok rolü olan kişide yalnız bütün rollerine kapalı olan alan çıkar. */
const PLATFORM_GELIRI = ["commissionKurus", "commissionRateBp", "commissionReversalKurus", "ownerCommissionKurus", "attributedCommissionKurus", "ownerEarningKurus", "ownerShareKurus", "rentShareKurus", "payout", "payouts", "ledger", "reconciliation"];
const GIZLI_ALANLAR = Object.freeze({
  admin: new Set(),
  // Operasyon kiralama, depozito ve kesinti teklifi tutarını görür; platformun gelir tablosunu görmez
  ops: new Set([...PLATFORM_GELIRI, "netVolumeKurus", "netSpendKurus", "netKurus", "avgRentalKurus", "monetaryKurus", "avgMonetaryKurus", "rentalAmount"]),
  // Pazarlama toplu kiralama hacmini görür; komisyon, depozito ve destek ölçüsü görmez
  marketing: new Set([...PLATFORM_GELIRI, "depositKurus", "deposit", "deposits", "openTickets", "avgResolutionHours", "avgFirstResponseHours", "ticketStatus"]),
});
export const gizliAlanlar = (kullaniciRolleri) => {
  const [ilk, ...oteki] = kullaniciRolleri.filter((r) => ROLLER.includes(r)).map((r) => GIZLI_ALANLAR[r]);
  return ilk ? new Set([...ilk].filter((a) => oteki.every((s) => s.has(a)))) : new Set();
};
export function alanSuz(v, gizli) {
  if (!gizli.size || v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map((x) => alanSuz(x, gizli));
  if (Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null) return v;
  const o = {};
  for (const [k, x] of Object.entries(v)) if (!gizli.has(k)) o[k] = alanSuz(x, gizli);
  return o;
}
export const rolVar = (kullaniciRolleri, izinli) => kullaniciRolleri.some((r) => izinli.includes(r));
export const moduller = (kullaniciRolleri) => MODUL_ROLLERI.filter((m) => rolVar(kullaniciRolleri, m.roles)).map((m) => m.code);
export const yetenekler = (kullaniciRolleri) => Object.fromEntries(Object.entries(YETENEK_ROLLERI).map(([k, v]) => [k, rolVar(kullaniciRolleri, v.roles)]));

/* Uç adresinden ekran bölümüne. Yalnız gruplama ve okunur ad içindir; yetkiyi belirlemez. */
const BOLUMLER = [
  [/^\/api\/crm\/(session|changes|notifications|dashboard|operations|desk|workspace)\b/, "genel"],
  [/^\/api\/crm\/(tasks|work)\b/, "gorevler"],
  [/^\/api\/crm\/calendar\b/, "takvim"],
  [/^\/api\/crm\/customers\b/, "musteriler"],
  [/^\/api\/crm\/rentals\b/, "kiralamalar"],
  [/^\/api\/crm\/(items|listings)\b/, "ilanlar"],
  [/^\/api\/crm\/finance\b/, "finans"],
  [/^\/api\/crm\/refunds\b/, "iadeler"],
  [/^\/api\/crm\/demand\b/, "talep"],
  [/^\/api\/crm\/inspections\b/, "parcalar"],
  [/^\/api\/crm\/(service|support|disputes)\b/, "hizmet"],
  [/^\/api\/crm\/coupons\b/, "pazarlama"],
  [/^\/api\/admin\/disputes\b/, "hizmet"],
  [/^\/api\/admin\/(equipment|listings\/:id\/equipment)\b/, "parcalar"],
  [/^\/api\/admin\/(finance|payments)\b/, "finans"],
  [/^\/api\/(crm\/campaigns|admin\/campaigns|marketing)\b/, "pazarlama"],
  [/^\/api\/crm\/(analytics|rfm|cohorts)\b/, "analitik"],
  [/^\/api\/crm\/(system|access)\b/, "sistem"],
  [/^\/api\/(crm\/)?(asistan|assistant)\b/, "asistan"],
];
export const ucBolumu = (yol) => BOLUMLER.find(([d]) => d.test(yol))?.[1] ?? "yonetim";

const FIIL = { GET: "Görüntüleme", POST: "Kayıt / işlem", PATCH: "Değiştirme", PUT: "Ekleme / değiştirme", DELETE: "Silme / kaldırma" };
export const islemAdi = (yontem) => FIIL[yontem] ?? yontem;
