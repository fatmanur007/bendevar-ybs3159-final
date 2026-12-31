/* CRM › Kiralamalar, Eşya ve ilanlar, Finans (P16.7, P16.4). */

import {
  AD, D, aciklama, adres, an, anaBag, api, aralik, bilgi, bolum, bos, donemAlanlari, donemFiltresi, donemMetni, donemSorgusu, dugme, durum, ek, ekipNotlari, el, enAz, filtre, form, gecmisListesi, gunAn, kpiler, kurusOku, kurusYaz, kutu,
  onayla, panel, panelYenile, para, rol, sayfalar, ornekKayit, sayi, sekmeler, sorgu, tablo, tl,
} from "./crm-cekirdek.js";
import { kuponMaliyeti, kuponSatirlari } from "./crm-kampanya.js";
import { modulGostergeleri } from "./crm-gosterge.js";
import { dosyaPaneli } from "./crm-dosya.js"; // karşılıklı bağ yalnız tıklamada kullanılır
import { trendGrafigi } from "./crm-genel.js";

export const KIRA = { pending: "Onay bekliyor", approved: "Ödeme bekliyor", confirmed: "Kesinleşti", in_progress: "Kirada", completed: "Tamamlandı", cancelled: "İptal edildi", rejected: "Reddedildi", expired: "Süresi doldu" };
const ODEME = { unpaid: "Ödeme yok", paid: "Ödendi", partially_refunded: "Kısmi iade", refunded: "Tam iade", refund_pending: "İade işleniyor", failed: "Başarısız" };
export const ILAN = { pending_review: "Onay Bekliyor", changes_requested: "Düzeltme Bekliyor", published: "Yayında", paused: "Duraklatıldı", suspended: "Askıda", rejected: "Reddedildi", draft: "Taslak", archived: "Arşivde", removed: "Kaldırıldı" };
/** Kiralamanın yedi aşaması; sunucu hesaplar, kullanıcı sitede aynı adı görür. */
export const ASAMA = { new: "Yeni Talep", awaiting: "Onay Bekliyor", approved: "Onaylandı", active: "Devam Ediyor", returning: "İade Bekliyor", completed: "Tamamlandı", cancelled: "İptal Edildi" };
export const kiraDurumu = (r) => durum(r.status, r.stageLabel || KIRA[r.status] || r.statusLabel);
const kiraGorseli = (r) => (r.image ? el("img", { class: "kira-gorsel", src: r.image.src || r.image, alt: "", width: 44, height: 44, loading: "lazy" }) : null);
const kisiler = () => D.oturum.can.personel; // pazarlama kişi adı ve e-posta görmez; sunucu da göndermez
const suzgec = ({ page, sort, dir, from, to, ...f }) => ({ ...f, start: from, end: to }); // listenin süzgeci kartlara ve grafiklere de uygulanır
const tasinan = ({ page, sort, dir, ...f }) => f;
const kisiBagi = (k) => (!k ? "—" : k.id ? el("a", { href: adres("musteriler/" + k.id) }, k.name) : k.name);

/* =========================== Liste =========================== */
const ODAK = { pickups: "7 gün içinde teslim", returns: "7 gün içinde iade", overdue: "Geciken iade", assistant: "Asistandan gelenler" };
const ISTEK = { web: "Site formu", assistant_web: "Asistan (web)", assistant_desktop: "Asistan (masaüstü)" };
export async function kiralamalar({ q }) {
  const yol = "kiralamalar";
  const { source, ...f } = q;
  const [v, gosterge] = await Promise.all([api.get("/api/crm/rentals" + sorgu({ ...f, source: D.kaynak })), modulGostergeleri("rentals", suzgec(f), tasinan(f))]);
  return {
    alt: D.oturum.can.finance ? `${sayi(v.total)} kayıt, geçerli ${sayi(v.totals.valid)} kiralamanın net hacmi ${tl(v.totals.netKurus)}` : `${sayi(v.total)} kayıt, ${sayi(v.totals.valid)} geçerli kiralama`,
    icerik: [
      filtre(yol, f, [
        { ad: "q", tur: "ara", etiket: "Ara", ornek: kisiler() ? "No, eşya, kişi ya da e-posta" : "No ya da eşya" },
        { ad: "stage", etiket: "Durum", secenek: Object.entries(ASAMA) },
        { ad: "payment", etiket: "Ödeme", secenek: Object.entries(ODEME) },
        { ad: "focus", etiket: "Takip", hepsi: "Hepsi", secenek: Object.entries(ODAK) },
        { ad: "channel", etiket: "Kanal", secenek: Object.entries(AD.kanal) },
        { ad: "dispute", etiket: "Uyuşmazlık", secenek: [["open", "Açık"], ["resolved", "Karara bağlandı"]] },
        { ad: "dateField", etiket: "Tarih alanı", hepsi: false, deger: q.dateField || "created", temizle: false, secenek: [["created", "Talep"], ["start", "Teslim"], ["end", "İade"], ["completed", "Tamamlanma"]] },
        ...donemAlanlari(q),
        { ad: "category", etiket: "Kategori", secenek: v.categories.map((c) => [c, c]) },
        { ad: "valid", etiket: "Kapsam", hepsi: "Bütün kayıtlar", secenek: [["1", "Yalnız geçerli"]] },
      ]),
      ...gosterge,
      kutu(null, [kiraTablosu(v.rentals, { siralama: { yol, q: f, varsayilan: "created" } }), sayfalar(v, yol, f)], { duz: true }),
    ],
  };
}
export function kiraTablosu(liste, o = {}) {
  const gelir = D.oturum.can.finance; // net tutar platform gelir tablosudur, yalnız yöneticide
  return tablo("Kiralamalar", [{ ad: "Kiralama" }, ...(o.rol ? [{ ad: "Rolü" }] : kisiler() ? [{ ad: "Kiracı" }, { ad: "Eşya sahibi" }] : []), { ad: "Teslim, iade", sirala: "start" }, { ad: "Durum" }, { ad: "Ödeme" }, { ad: "Toplam ücret", sag: true }, ...(gelir ? [{ ad: "Net tutar", sag: true, sirala: "net" }] : []), { ad: "Talep", sirala: "created" }],
    liste.map((r) => [
      [kiraGorseli(r), anaBag(r.title, () => kiralamaAc(r)), ek(r.reference + (r.itemCount > 1 ? `, ${r.itemCount} kalem` : "") + (r.source === "synthetic" ? `, ${AD.kanal[r.channel]}` : r.requestSource && r.requestSource !== "web" ? `, ${ISTEK[r.requestSource]}` : ""))],
      ...(o.rol ? [r.role === "renter" ? "Kiralayan" : "Eşya sahibi"] : !kisiler() ? [] : [[kisiBagi(r.renter), r.renter?.email ? ek(r.renter.email) : ""], kisiBagi(r.owner)]),
      aralik(r.start, r.end),
      el("span", { class: "etiketler" }, kiraDurumu(r), r.dispute === "open" ? durum("failed", "Uyuşmazlık") : null),
      r.paymentStatus ? ODEME[r.paymentStatus] || r.paymentLabel : "—",
      tl(r.totalKurus),
      ...(gelir ? [tl(r.netKurus)] : []),
      gunAn(r.createdAt),
    ]), { siralama: o.siralama, bos: bos("Bu filtreyle kiralama yok", "Filtreyi genişletmeyi dene.") });
}
export const kiralamaAc = (r) => (!kisiler() ? ozetKira(r) : ornekKayit(r.id) ? ornekKira(r.id) : kiralamaPaneli(r.id));

/** Pazarlamanın salt okunur özeti: kişi, ödeme ayrıntısı ve işlem yoktur. */
const ozetKira = (r) => panel("Kiralama", async () => ({ baslik: `${r.reference} ${r.title}`, icerik: [
  bilgi([["Durum", kiraDurumu(r)], ["Tarih", aralik(r.start, r.end)], ["Kanal", AD.kanal[r.channel] || ISTEK[r.requestSource] || "Site"], ["Kalem", sayi(r.itemCount)], ["Toplam ücret", para(r.totalKurus)], ["Talep", an(r.createdAt)]]),
  el("p", { class: "not" }, "Kişi bilgisi ve kiralama işlemleri Operasyon panelindedir."),
] }));

/* =========================== Ayrıntı =========================== */
function ornekKira(id) {
  return panel("Kiralama", async () => {
    const { rental: r, items } = await api.get("/api/crm/rentals/synthetic/" + id);
    return { baslik: `${r.reference} ${r.title}`, icerik: [
      el("p", { class: "not" }, "Bu kayıt değiştirilemez."),
      bilgi([["Durum", kiraDurumu(r)], ["Ödeme", r.paymentStatus ? ODEME[r.paymentStatus] : "Kayıt yok"], ["Kiracı", kisiBagi(r.renter)], ["Eşya sahibi", kisiBagi(r.owner)], ["Kanal", AD.kanal[r.channel]], ["Tarih", aralik(r.start, r.end)], ["Talep", an(r.createdAt)], ["Tamamlanma", an(r.completedAt)]]),
      bolum("Kalemler", tablo("Kalemler", [{ ad: "Eşya" }, { ad: "Brüt", sag: true }, { ad: "İndirim", sag: true }, { ad: "İade", sag: true }, ...(D.oturum.can.finance ? [{ ad: "Net", sag: true }] : [])], items.map((i) => [[i.title, ek(i.category)], para(i.grossKurus), para(i.discountKurus), para(i.refundKurus), ...(D.oturum.can.finance ? [para(i.netKurus)] : [])]), { sik: true })),
      !D.oturum.can.finance ? null : bolum("Dağılım", bilgi([["Net tutar", para(r.netKurus)], ["Platform komisyonu", para(r.commissionKurus)], ["Eşya sahibinin payı", para(r.ownerEarningKurus)], ["Gelire girer mi", r.valid ? "Evet, geçerli kiralama" : "Hayır"]])),
    ] };
  });
}

const EKSEN = { rental: "Kiralama", payment: "Ödeme", deposit: "Depozito", dispute: "Uyuşmazlık" };
const OLAY = { handover_owner: "Sahip teslim etti", handover_renter: "Kiracı teslim aldı", return_owner: "Sahip geri aldı", return_renter: "Kiracı iade etti" };
const DURUMLAR = { ...KIRA, ...ODEME, authorized: "Onaylandı", held: "Bloke edildi", released: "Serbest bırakıldı", captured: "Tahsil edildi", not_held: "Bloke yok", open: "Açıldı", resolved: "Karara bağlandı", none: "Yok" };
export function kiralamaPaneli(id) {
  return panel("Kiralama #" + id, async () => {
    const [v, h, s, { coupon: kupon }] = await Promise.all([api.get("/api/admin/rentals/" + id), api.get(`/api/crm/rentals/${id}/handover`), api.get("/api/crm/rentals/" + id), api.get(`/api/crm/rentals/${id}/coupon`)]);
    const r = v.rental;
    const p = r.price;
    const kisi = (k) => el("a", { href: adres("musteriler/u" + k.id) }, k.name || "Adsız hesap");
    const iptal = ["pending", "approved"].includes(r.status) || (r.status === "confirmed" && D.oturum.can.cancelPaid);
    const gecmis = [...v.history.map((e) => ({ metin: `${EKSEN[e.axis]}: ${DURUMLAR[e.to] || e.to}`, ek: e.reason, kim: AD.aktor[e.actorKind], zaman: e.createdAt, tur: e.axis })), ...v.events.map((e) => ({ metin: OLAY[e.kind] || e.kind, kim: AD.aktor[e.actorKind], zaman: e.createdAt, tur: "rental" }))].sort((a, b) => (a.zaman < b.zaman ? 1 : -1));
    return { baslik: `#${r.id} ${r.listing.title}`, icerik: [
      bilgi([
        ["Durum", [kiraDurumu(r), r.statusReason ? ek(r.statusReason) : ""]], ["Talep kaynağı", ISTEK[r.requestSource] || "Site formu"], ["Ödeme", r.paymentLabel + (r.paymentWaived ? " (eski demo kaydı, ödeme alınmadı)" : "")], ["Uyuşmazlık", AD.uyusmazlik[r.dispute]],
        ["Tarih", `${aralik(r.start, r.end)}, ${r.days} gün`], ["Kiracı", [kisi({ ...r.renter, name: s.rental.renter?.name || r.renter.name }), s.rental.renter?.email ? ek(s.rental.renter.email) : ""]], ["Eşya sahibi", kisi(r.owner)], ["Toplam ücret", para(p.totalKurus)], ["Oluşturulma", an(r.times.createdAt)], ["İlan", el("button", { class: "metin-dugme", type: "button", onclick: () => ilanPaneli(r.listing.id) }, r.listing.title)],
      ]),
      kiraGorseli(s.rental),
      durumFormu(s, id),
      iptal ? el("div", { class: "eylemler" }, dugme("Kiralamayı iptal et", () => onayla({
        baslik: `#${r.id} iptal edilsin mi?`, tehlike: true, dugme: "İptal et",
        metin: r.status === "confirmed" ? `Kiracının ödediği ${para(p.totalKurus - (kupon?.amountKurus ?? 0))} tam iade edilir (TEST ödeme).${kupon ? " Kupon hakkı da geri verilir." : ""} İşlem geri alınamaz.` : "Talep kapanır ve günler yeniden açılır. İşlem geri alınamaz.",
        alanlar: [{ ad: "reason", etiket: "Gerekçe", tur: "uzun", en: 250, ipucu: "En az 10 karakter. Kiracı ve eşya sahibi bu metni görür." }], dogrula: enAz("reason", 10),
        yap: async (x) => { const s = await api.post(`/api/crm/rentals/${id}/cancel`, { reason: x.reason, expectedStatus: r.status }); await panelYenile(); return s.refundKurus ? `İptal edildi, ${para(s.refundKurus)} iade başlatıldı.` : "Kiralama iptal edildi."; },
      }), { tehlike: true }))
        : r.status === "confirmed" ? el("p", { class: "not" }, "Ödemesi alınmış kiralamayı yalnız yönetici iptal edebilir.")
        : null,
      teslimPlani(h, id),
      v.rental.dispute === "open" ? el("div", { class: "eylemler" }, dugme("Uyuşmazlık dosyasını aç", () => dosyaPaneli(id), { ana: true })) : uyusmazlikKarari(v, id),
      bolum("Tutar", bilgi([
        ["Ara toplam", `${para(p.subtotalKurus)} (${r.days} gün × ${para(p.dailyKurus)})`], p.discountKurus ? ["İndirim", para(p.discountKurus)] : null, [kupon ? "Kira toplamı" : "Kiracının ödeyeceği", para(p.totalKurus)], ...kuponSatirlari(kupon, p.totalKurus),
        ...(D.oturum.can.finance ? [["Komisyon", `${para(p.commissionKurus)} (%${p.commissionRateBp / 100})`], ["Sahibin payı", para(p.ownerEarningKurus)]] : []), ["Depozito", `${para(p.depositKurus)}, bloke edilir, gelir değildir`],
      ])),
      v.deposit || v.claim || v.damageReports.length ? bolum("Depozito ve hasar", bilgi([
        v.deposit ? ["Depozito", `${para(v.deposit.amountKurus)}, ${v.deposit.statusLabel}${v.deposit.capturedKurus ? `, kesilen ${para(v.deposit.capturedKurus)}` : ""}`] : null,
        v.claim ? ["Kesinti teklifi", `${para(v.claim.amountKurus)}, ${v.claim.statusLabel}`] : null, v.claim?.note ? ["Sahibin notu", v.claim.note] : null,
        ...v.damageReports.map((h) => [h.reporterRole === "owner" ? "Sahibin bildirimi" : "Kiracının bildirimi", [h.description, ek(an(h.createdAt))]]), ["Kanıt fotoğrafı", `Teslim ${v.evidenceByStage.handover || 0}, kiralama sırasında ${v.evidenceByStage.during || 0}, iade ${v.evidenceByStage.return || 0} (yalnız taraflar görür)`],
      ])) : null,
      v.refunds.length || v.payout ? bolum(v.payout ? "İade ve hak ediş" : "İadeler", bilgi([
        ...v.refunds.map((f) => [`İade #${f.id}`, `${para(f.amountKurus)}, ${{ pending: "bekliyor", succeeded: "tamamlandı", failed: "başarısız" }[f.status]}`]), v.payout ? ["Hak ediş", `${para(v.payout.amountKurus)}, ${v.payout.statusLabel}`] : null,
      ])) : null,
      bolum("Geçmiş", gecmisListesi(gecmis)),
      ekipNotlari("rental", id, v.notes),
    ] };
  });
}

/* Durum değiştirme: aynı kayıt sitede de okunur; ödeme, depozito ve takvim kuralları sunucuda ekip için de geçerlidir. İptal ayrı düğmededir. */
function durumFormu(s, id) {
  const acik = s.transitions.filter((x) => x.allowed && x.to !== "cancelled");
  const kapali = s.transitions.filter((x) => !x.allowed);
  if (!acik.length) return s.transitions.length && kapali.length ? el("p", { class: "not" }, kapali[0].why) : null;
  return bolum("Durumu değiştir", form({
    alanlar: [
      { ad: "to", etiket: "Yeni durum", tur: "sec", secenek: acik.map((x) => [x.to, x.label]), ipucu: acik.map((x) => `${x.label}: ${x.note}`).join(" ") },
      ...(acik.some((x) => x.to === "approved") ? [[{ ad: "pickupTime", etiket: "Onayda teslim saati", deger: "10:00", en: 5 }, { ad: "returnTime", etiket: "Onayda iade saati", deger: "18:00", en: 5 }]] : []),
    ],
    dugme: "Durumu kaydet", basari: "Kiralamanın durumu kaydedildi.",
    dogrula: (x) => (x.to === "approved" ? Object.fromEntries(["pickupTime", "returnTime"].filter((a) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(x[a])).map((a) => [a, "Saati 10:00 biçiminde yaz."])) : {}),
    gonder: async (x) => {
      await api.post(`/api/crm/rentals/${id}/status`, { to: x.to, expectedStage: s.rental.stage, ...(x.to === "approved" ? { pickupTime: x.pickupTime, returnTime: x.returnTime } : {}) });
      await panelYenile();
    },
  }), kapali.length ? el("details", null, el("summary", null, "Şu an seçilemeyen durumlar"), ...kapali.map((x) => el("p", { class: "ikincil" }, `${x.label}: ${x.why}`))) : null);
}

/* P18-D: ekibin taraflarla kararlaştırdığı teslim ve iade türü. İkisi bağımsızdır; kayıt yoksa "Belirtilmemiş".
   Web sitesinin kiralama formu bu alanı sormaz ve değiştirmez. Geçmiş kayıt silinmez. */
function teslimPlani(h, id) {
  const satir = (x) => (x.at ? [x.label, ek(`${x.actor || "Ekip"}, ${an(x.at)}${x.note ? ". Not: " + x.note : ""}`)] : [x.label, ek("Ekip henüz kaydetmedi.")]);
  const teklif = [h.listingOffers.renterPickup ? "kiracı gelip alır" : null, h.listingOffers.ownerDelivery ? "sahibi getirir" : null].filter(Boolean).join(", ");
  const yaz = (kind, method, note) => api.post(`/api/crm/rentals/${id}/handover`, { kind, method, ...(note ? { note } : {}) });
  const secenek = (adlar, yasak) => Object.entries(adlar).filter(([k]) => k !== yasak).map(([k, a]) => [k, a]);
  return bolum("Teslim ve iade planı", bilgi([["Teslim türü", satir(h.delivery)], ["İade türü", satir(h.return)], ["İlanın sunduğu", teklif || "—"]]),
    h.editable ? form({
      aciklama: "Taraflarla kararlaştırılan türü kaydet. Teslim ve iade ayrı kaydedilir; değişiklik geçmişte kalır.",
      alanlar: [
        { ad: "delivery", etiket: "Teslim türü", tur: "sec", deger: h.delivery.method === "unspecified" ? "" : h.delivery.method, secenek: [["", "Değiştirme"], ...secenek(h.options.delivery, h.listingOffers.ownerDelivery ? null : "owner_delivery")] },
        { ad: "return", etiket: "İade türü", tur: "sec", deger: h.return.method === "unspecified" ? "" : h.return.method, secenek: [["", "Değiştirme"], ...secenek(h.options.return)] },
        { ad: "note", etiket: "Not (isteğe bağlı)", en: 300, ipucu: "Ör. buluşma yeri ya da saati. Yalnız ekip görür." },
      ],
      dugme: "Planı kaydet", basari: "Teslim ve iade planı kaydedildi.",
      dogrula: (x) => (!x.delivery && !x.return ? { delivery: "En az bir tür seç." } : {}),
      gonder: async (x) => {
        const d = x.delivery && x.delivery !== h.delivery.method;
        const r = x.return && x.return !== h.return.method;
        if (!d && !r) throw new Error("Seçilen türler zaten kayıtlı; değişiklik yok.");
        if (d) await yaz("delivery", x.delivery, x.note);
        if (r) await yaz("return", x.return, x.note);
        await panelYenile();
      },
    }) : el("p", { class: "not" }, "Bu kiralama kapandığı için teslim ve iade türü değiştirilemez. Geçmiş kayıtlar için tahmin yürütülmez."),
    h.history.length ? el("details", null, el("summary", null, `Plan geçmişi (${h.history.length})`), gecmisListesi(h.history.map((x) => ({ metin: `${x.kind === "delivery" ? "Teslim" : "İade"}: ${x.label}`, ek: x.note, kim: x.actor, zaman: x.at })))) : null);
}

/** on: { kurus: önerilen tutar, dosyada: dosya panelinde (rol açıklaması orada yazılır) } */
export function uyusmazlikKarari(v, id, on = {}) {
  if (v.decision) return bolum("Uyuşmazlık kararı", bilgi([["Kesinti", para(v.decision.capturedKurus)], ["Gerekçe", v.decision.note], ["Karar", `${v.decision.decidedBy || "Yönetici"}, ${an(v.decision.createdAt)}`]]));
  if (v.rental.dispute !== "open") return null;
  if (v.decisionLimitKurus === null) return el("p", { class: "not not--uyari" }, "Kiracının kesinti teklifine yanıtı bekleniyor. Yanıt gelmeden ya da süre dolmadan karar verilemez.");
  if (!rol("admin")) return on.dosyada ? null : el("p", { class: "not not--uyari" }, "Bu uyuşmazlıkta kesinti kararını yalnız yönetici verir.");
  const ust = v.decisionLimitKurus;
  return bolum("Uyuşmazlık kararı", form({
    aciklama: ust ? `Kesinti 0 ile ${para(ust)} arasında olabilir. 0 yazarsan depozito serbest kalır.` : "Kesilebilecek depozito yok; karar uyuşmazlığı kapatır.",
    alanlar: [{ ad: "amount", etiket: "Kesinti (TL)", deger: on.kurus ? kurusYaz(on.kurus) : "0", inputmode: "decimal", en: 12 }, { ad: "note", etiket: "Gerekçe", tur: "uzun", en: 1000, ipucu: "En az 20 karakter. İki tarafa bildirilir." }],
    dugme: "Kararı kaydet", basari: "Karar kaydedildi.",
    dogrula: (x) => { const k = kurusOku(x.amount || "0"); return { ...(Number.isNaN(k) ? { amount: "Tutarı sayı olarak yaz." } : k > ust ? { amount: `En çok ${para(ust)} olabilir.` } : {}), ...enAz("note", 20)(x) }; },
    gonder: async (x) => { await api.post(`/api/admin/disputes/${id}/decision`, { capturedKurus: kurusOku(x.amount || "0") || 0, note: x.note }); await panelYenile(); },
  }));
}

/* =========================== İlanlar =========================== */
const ilanSekmeleri = (secili) => sekmeler("Eşya ve ilanlar", [["#/ilanlar", "İlanlar", "ilanlar"], ["#/ilanlar/esyalar", "Eşyalar", "esyalar"]], secili);
const ESYA = { active: "Aktif (ilanı yayında)", available: "Kiralamaya uygun", rented: "Kiralanmış", maintenance: "Bakımda", passive: "Pasif" };
const esyaRengi = { available: "published", rented: "in_progress", maintenance: "paused", passive: "draft" };

/** Eşya: ilanın anlattığı fiziksel ürün. Bir eşyanın birden çok ilanı olabilir (backend/lib/crm-esya.js). */
async function esyalar(q) {
  const yol = "ilanlar/esyalar";
  const { source, ...f } = q;
  const [v, gosterge] = await Promise.all([api.get("/api/crm/items" + sorgu({ ...f, source: D.kaynak })), modulGostergeleri("items", suzgec(f), tasinan(f))]);
  return {
    alt: `${sayi(v.total)} eşya, ${sayi(v.listingTotal)} ilan`,
    icerik: [
      ilanSekmeleri("esyalar"),
      filtre(yol, f, [
        { ad: "q", tur: "ara", etiket: "Ara", ornek: kisiler() ? "Eşya, sahip ya da ilan no" : "Eşya ya da ilan no" },
        { ad: "state", etiket: "Eşya durumu", secenek: Object.entries(ESYA) },
        { ad: "category", etiket: "Kategori", secenek: v.categories.map((c) => [c, c]) },
        { ad: "listed", etiket: "İlan sayısı", secenek: [["multi", "Birden çok ilanı olanlar"]] },
        ...donemAlanlari(q, "from", "to", "Eklenme"),
      ]),
      ...gosterge,
      kutu(null, [
        tablo("Eşyalar", [{ ad: "Eşya", sirala: "title" }, { ad: "Kategori" }, ...(kisiler() ? [{ ad: "Eşya sahibi" }] : []), { ad: "Eşya durumu" }, { ad: "İlanları", sirala: "listings" }, { ad: "Geçerli kiralama", sag: true, sirala: "rentals" }, ...(D.oturum.can.finance ? [{ ad: "Net hacim", sag: true, sirala: "net" }] : []), { ad: "Eklenme", sirala: "created" }],
          v.items.map((x) => [anaBag(x.title, () => (x.listings.length > 1 ? esyaPaneli(x) : ilanAc(x.listings[0]))), x.category, ...(kisiler() ? [kisiBagi(x.owner)] : []), durum(esyaRengi[x.state], x.stateLabel), x.listings.map((l) => ek(`${l.reference}, ${l.statusLabel}`)), sayi(x.rentals), ...(D.oturum.can.finance ? [tl(x.netKurus)] : []), gunAn(x.createdAt)]),
          { siralama: { yol, q: f, varsayilan: "created" }, bos: bos("Bu filtreyle eşya yok") }),
        sayfalar(v, yol, f)], { duz: true }),
      aciklama("Eşya nasıl sayılır?", el("p", null, "Aynı sahibin aynı kategoride, aynı ad, marka ve modelle açtığı ilanlar tek eşya sayılır.")),
    ],
  };
}
const esyaPaneli = (x) => panel("Eşya", async () => ({ baslik: x.title, icerik: [
  bilgi([["Kategori", x.category], kisiler() ? ["Eşya sahibi", kisiBagi(x.owner)] : null, ["Eşya durumu", x.stateLabel], ["Geçerli kiralama", sayi(x.rentals)]]),
  bolum("Bu eşyanın ilanları", tablo("İlanlar", [{ ad: "İlan" }, { ad: "Yayın durumu" }], x.listings.map((l) => [anaBag(l.reference, () => ilanAc(l)), durum(l.status, l.statusLabel)]), { sik: true })),
] }));

export async function ilanlar({ q, p = [] }) {
  if (p[0] === "esyalar") return esyalar(q);
  const yol = "ilanlar";
  const { source, ...f } = q;
  const [v, gosterge] = await Promise.all([api.get("/api/crm/listings" + sorgu({ ...f, source: D.kaynak })), modulGostergeleri("listings", suzgec(f), tasinan(f))]);
  return {
    alt: `${sayi(v.total)} ilan`,
    icerik: [
      ilanSekmeleri("ilanlar"),
      filtre(yol, f, [
        { ad: "q", tur: "ara", etiket: "Ara", ornek: kisiler() ? "İlan, no ya da sahip" : "İlan ya da no" },
        { ad: "status", etiket: "Durum", secenek: Object.entries(ILAN) },
        { ad: "category", etiket: "Kategori", secenek: v.categories.map((c) => [c, c]) },
        { ad: "availability", etiket: "Bugün", secenek: [["free", "Müsait"], ["busy", "Dolu"]] },
        ...donemAlanlari(q, "from", "to", "Eklenme"),
      ]),
      ...gosterge,
      kutu(null, [ilanTablosu(v.listings, { yol, q: f, varsayilan: "created" }), sayfalar(v, yol, f)], { duz: true }),
    ],
  };
}
export const ilanTablosu = (liste, siralama, sahipsiz) => tablo("İlanlar", [{ ad: "İlan", sirala: "title" }, { ad: "Kategori" }, ...(sahipsiz || !kisiler() ? [] : [{ ad: "Eşya sahibi" }]), { ad: "Durum" }, { ad: "Günlük", sag: true, sirala: "price" }, { ad: "Geçerli kiralama", sag: true, sirala: "rentals" }, ...(D.oturum.can.finance ? [{ ad: "Net hacim", sag: true, sirala: "net" }] : [])],
  liste.map((l) => [
    [anaBag(l.title, () => ilanAc(l)), ek(l.reference)], l.category, ...(sahipsiz || !kisiler() ? [] : [kisiBagi(l.owner)]),
    el("span", { class: "etiketler" }, durum(l.status, l.statusLabel), l.availability ? durum(l.availability, l.availability === "busy" ? "Bugün dolu" : "Bugün müsait") : null), para(l.dailyPriceKurus), sayi(l.rentals), ...(D.oturum.can.finance ? [tl(l.netKurus)] : []),
  ]), { siralama, bos: bos("Bu filtreyle ilan yok") });
const ozetIlan = (l) => panel("İlan", async () => ({ baslik: l.title || l.reference, icerik: [
  bilgi([["No", l.reference], l.category ? ["Kategori", l.category] : null, ["Durum", durum(l.status, l.statusLabel)], l.dailyPriceKurus ? ["Günlük ücret", para(l.dailyPriceKurus)] : null, l.rentals === undefined ? null : ["Geçerli kiralama", sayi(l.rentals)], l.createdAt ? ["Eklenme", gunAn(l.createdAt)] : null]),
  l.status === "published" && !ornekKayit(l.id) ? el("p", null, el("a", { href: "/ilan.html?id=" + l.id, target: "_blank", rel: "noopener" }, "İlanı sitede aç")) : null,
  el("p", { class: "not" }, "İlan onayı ve parça kontrolü Operasyon panelindedir."),
] }));
export const ilanAc = (l) => (!kisiler() ? ozetIlan(l) : ornekKayit(l.id)
  ? panel("İlan", async () => {
      const x = (await api.get("/api/crm/listings/synthetic/" + l.id)).listing;
      return { baslik: x.title, icerik: [el("p", { class: "not" }, "Bu ilan CRM'de incelenir; sitede yayınlanmaz ve değiştirilemez."), bilgi([["No", x.reference], ["Kategori", x.category], ["Eşya sahibi", kisiBagi(x.owner)], ["Durum", x.statusLabel], ["Günlük ücret", para(x.dailyPriceKurus)], ["Geçerli kiralama", sayi(x.rentals)], D.oturum.can.finance ? ["Net hacim", para(x.netKurus)] : null, ["Eklenme", gunAn(x.createdAt)]])] };
    })
  : ilanPaneli(l.id));

/** Parça ve fotoğraf: beyan, görülen fotoğraf ve karar. "Doğrulandı" yalnız buradan verilir. */
function parcaBolumu(id, e) {
  const bakilan = e.items.filter((x) => x.declared);
  const no = (f) => e.images.findIndex((g) => g.id === f) + 1;
  return bolum("Parçalar ve fotoğraflar", [
    e.warnings.length ? el("ul", { class: "ikincil" }, ...e.warnings.map((u) => el("li", null, u.text))) : null,
    tablo("Parçalar", [{ ad: "Parça" }, { ad: "Fotoğraf" }, { ad: "Durum" }], e.items.map((x) => [
      [x.label, x.mandatory ? ek("Zorunlu") : null], x.imageId ? el("a", { href: "/" + e.images[no(x.imageId) - 1].full.replace(/^\//, ""), target: "_blank", rel: "noopener" }, `${no(x.imageId)}. fotoğraf`) : "Yok",
      [x.awaitsAnswer ? "Sahibi listeye yazmamış" : x.statusLabel, x.note ? ek(x.note) : null],
    ]), { sik: true }),
    !D.oturum.can.manageOps ? el("p", { class: "not" }, "Parça kararını operasyon ekibi verir.") : e.ownListing ? el("p", { class: "not" }, "Bu senin ilanın; kararı başka bir yetkili vermeli.") : !bakilan.length ? null : form({
      aciklama: "Parçayı fotoğrafta kendin görüyorsan doğrula. Fotoğrafta olmaması, pakette olmadığı anlamına gelmez.",
      alanlar: [{ ad: "key", etiket: "Parça", tur: "sec", secenek: bakilan.map((x) => [x.key, x.label]) },
        { ad: "imageId", etiket: "Baktığın fotoğraf", tur: "sec", secenek: [["", "Seçilmedi"], ...e.images.map((g, i) => [g.id, `${i + 1}. ${g.alt}`.slice(0, 80)])] },
        { ad: "action", etiket: "Karar", tur: "sec", secenek: [["verified", "Fotoğrafta görülüyor, doğrula"], ["photo_needed", "Ek fotoğraf iste"], ["mismatch", "Beyan ile fotoğraf uyuşmuyor"]] },
        { ad: "note", etiket: "Not", tur: "uzun", en: 500, ipucu: "Ek fotoğraf ve uyumsuzlukta zorunlu; ilan sahibi okur." }],
      dugme: "Kararı kaydet",
      dogrula: (x) => (x.action === "verified" ? (x.imageId ? {} : { imageId: "Fotoğraf seç." }) : enAz("note", 10)(x)),
      gonder: async (x) => { await api.post(`/api/admin/listings/${id}/equipment`, { key: x.key, label: bakilan.find((y) => y.key === x.key).label, action: x.action, imageId: Number(x.imageId) || null, note: x.note }); await panelYenile(); },
    }),
  ]);
}

export function ilanPaneli(id) {
  return panel("İlan #" + id, async () => {
    const [v, t, e] = await Promise.all([api.get("/api/admin/listings/" + id), api.get(`/api/crm/listings/${id}/availability`), api.get(`/api/admin/listings/${id}/equipment`).catch(() => null)]);
    const l = v.listing;
    return { baslik: `#${l.id} ${l.title}`, icerik: [
      v.images.length ? el("div", { class: "gorseller", tabindex: 0, role: "region", "aria-label": "İlan fotoğrafları" }, ...v.images.map((g) => el("img", { src: g.src[0] === "/" ? g.src : "/" + g.src, alt: g.alt || "", width: 132, height: 99, loading: "lazy" }))) : null,
      v.ownListing ? el("p", { class: "not" }, "Bu senin ilanın; kararı başka bir yetkili vermeli.") : null,
      bilgi([["Durum", [durum(l.status, l.statusLabel), l.statusReason ? ek(l.statusReason) : ""]], ["Eşya sahibi", [el("a", { href: adres("musteriler/u" + l.owner.id) }, l.owner.name || "Adsız hesap"), ek(l.owner.email)]], ["Oluşturulma", an(l.createdAt)], ["Kategori", l.category], ["Günlük ücret", para(l.dailyPriceKurus)], ["Depozito", l.depositKurus ? para(l.depositKurus) : "Yok"], ["Semt", l.area], ["Yayın", an(l.publishedAt)]]),
      l.status === "published" ? el("p", null, el("a", { href: "/ilan.html?id=" + l.id, target: "_blank", rel: "noopener" }, "İlanı sitede aç")) : null,
      bolum("Dolu günler", t.ranges.length ? tablo("Dolu günler", [{ ad: "Neden" }, { ad: "Aralık" }], t.ranges.map((x) => [x.label, aralik(x.start, x.end)]), { sik: true }) : el("p", { class: "ikincil" }, "Bugünden sonra dolu gün yok.")),
      v.actions.length && !D.oturum.can.manageOps ? el("p", { class: "not" }, "İlan kararını operasyon ekibi verir.") : v.actions.length ? bolum("Karar ver", form({
        alanlar: [{ ad: "action", etiket: "Karar", tur: "sec", secenek: v.actions.map((a) => [a.action, a.label]) }, { ad: "reason", etiket: "Gerekçe", tur: "uzun", en: 500, ipucu: "Onay dışındaki kararlarda zorunlu; sahibe bildirilir." }], dugme: "Kararı kaydet", basari: "Karar kaydedildi.",
        dogrula: (x) => (v.actions.find((a) => a.action === x.action).reasonRequired ? enAz("reason", 10)(x) : {}),
        gonder: async (x) => { await api.post(`/api/admin/listings/${id}/decision`, x.reason ? { action: x.action, reason: x.reason } : { action: x.action }); await panelYenile(); },
      })) : null,
      e ? parcaBolumu(id, e) : null,
      l.description ? bolum("Açıklama", el("p", { class: "cok-satir" }, l.description)) : null,
      bolum("Geçmiş", gecmisListesi([...v.history].reverse().map((e) => ({ metin: e.toLabel || ILAN[e.to] || e.to, ek: e.reason, kim: e.staffName || AD.aktor[e.actorKind], zaman: e.createdAt, tur: "listing" })))),
      ekipNotlari("listing", id, v.notes),
    ] };
  });
}

/* =========================== Finans =========================== */
export async function finans({ q }) {
  const v = await api.get("/api/crm/finance" + donemSorgusu(q));
  const m = v.metrics;
  const tutar = (ad, o, isaret, kalin) => [kalin ? el("strong", null, ad) : ad, kalin ? el("strong", null, para(o.value)) : (isaret && o.value ? "− " : "") + para(o.value)];
  const depozito = v.deposits ? kutu("Depozitolar", v.deposits.length ? tablo("Depozitolar", [{ ad: "Durum" }, { ad: "Adet", sag: true }, { ad: "Bloke tutarı", sag: true }, { ad: "Kesilen", sag: true }], v.deposits.map((x) => [DEPOZITO[x.status] || x.status, sayi(x.count), para(x.amountKurus), para(x.capturedKurus)]), { sik: true }) : bos("Depozito kaydı yok"), { duz: true, alt: "Şu anki durum. Depozito gelir değildir." }) : null;
  return {
    alt: donemMetni(v),
    icerik: [
      donemFiltresi("finans", q),
      kpiler([{ ad: "Net kiralama hacmi", olcu: m.netVolumeKurus, bicim: tl }, { ad: "Net komisyon geliri", olcu: m.commissionKurus, bicim: tl }, { ad: "Eşya sahiplerinin payı", olcu: m.ownerEarningKurus, bicim: tl }, { ad: "Geçerli kiralama", olcu: m.validRentals, bicim: sayi, href: "/crm/pazarlama" + adres("kiralamalar", { valid: 1, dateField: "completed", from: v.period.start, to: v.period.end, channel: q.channel }) }], true),
      el("div", { class: "izgara izgara--esit" },
        kutu("Hacim ve komisyon", m.validRentals.value ? trendGrafigi(v) : bos("Bu dönemde geçerli kiralama yok"), { sinif: "e7" }),
        kutu("Brütten paya", tablo("Brütten paya", [{ ad: "Kalem" }, { ad: "Tutar", sag: true }], [
          tutar("Brüt kiralama hacmi", m.grossKurus), tutar("İndirimler", m.discountKurus, true), tutar("İadeler", m.refundKurus, true), tutar("Net kiralama hacmi", m.netVolumeKurus, false, true), tutar("Platform komisyonu", m.commissionKurus), tutar("Eşya sahiplerinin payı", m.ownerEarningKurus),
        ], { sik: true }), { sinif: "e5", duz: true, alt: "İptal ve tam iade girmez." })),
      kuponMaliyeti(v.coupons, depozito),
    ],
  };
}

const DEPOZITO = { not_held: "Bloke edilmedi", held: "Bloke", released: "Serbest bırakıldı", captured: "Tahsil edildi", partially_captured: "Kısmen tahsil edildi", expired: "Süresi doldu", failed: "Başarısız", cancelled: "İptal" };
