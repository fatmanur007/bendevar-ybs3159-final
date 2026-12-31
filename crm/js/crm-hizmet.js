/* CRM › Müşteri hizmetleri (P16.8). Karar ve yazma uçları P10–P15'teki /api/admin/* uçlarıdır. */

import {
  AD, D, aciklama, adres, an, anaBag, api, bilgi, bildir, bolum, bos, donemAlanlari, dugme, durum, ek, el, enAz, filtre, form, gecmisListesi, gun, islem, kaynakEtiketi, kpiler, kutu, notListesi, onayla, panel, panelYenile, para,
  sayfalar, ornekKayit, sayi, sekmeler, sorgu, sure, tablo, yuzde,
} from "./crm-cekirdek.js";
import { cubuklar } from "./crm-grafik.js";
import { egilimKutusu, modulGostergeleri } from "./crm-gosterge.js";
import { dosyaAsamasi, dosyaPaneli } from "./crm-dosya.js";
import { ilanPaneli, kiralamaPaneli } from "./crm-kira.js";

const sekme = (s) => sekmeler("Gelen başvurular", [["#/hizmet/talepler", "Destek talepleri", "talepler"], ["#/hizmet/mesajlar", "İletişim formu", "mesajlar"]], s);
const yazar = () => D.oturum.can.manageOps; // destek ve şikâyet kararları yalnız operasyonundur; yönetici izler
const YAZAMAZ = () => el("p", { class: "not" }, "Bu kaydı operasyon ekibi yürütür; burada yalnız izlersin.");
const MESAJ = { new: "Yeni", in_progress: "İnceleniyor", resolved: "Çözüldü" };
const KONU = { kiralama: "Kiralama", odeme: "Ödeme", hasar: "Hasar ve iade", hesap: "Hesap ve veriler", ilan: "İlan verme", oneri: "Öneri ve iş birliği" };
const KATEGORI = { account: "Hesap", listing: "İlan", rental: "Kiralama", payment: "Ödeme", damage: "Hasar ve kesinti", safety: "Güvenlik", other: "Diğer" };

export async function hizmet({ q, p }) {
  const s = p[0] || "ozet";
  if (s !== "ozet") return ({ talepler, mesajlar, sikayetler, uyusmazliklar }[s] || ozet)(q);
  return ozet(q);
}

/* =========================== Destek analizi =========================== */
/* Bütün kart, grafik ve dağılımlar tek yanıttan gelir: süzgeç değişince hepsi birlikte değişir. */
async function ozet(q) {
  const kapsam = D.oturum.sources[D.kaynak].scope;
  const v = await api.get("/api/crm/service/analytics" + sorgu({ source: D.kaynak, start: q.start || kapsam.start, end: q.end, category: q.category, stage: q.stage, priority: q.priority }));
  const c = v.compliance;
  const bag = (x) => adres("hizmet/talepler", { from: q.start, to: q.end, category: q.category, stage: q.stage, priority: q.priority, ...x });
  const dagilim = (baslik, l) => kutu(baslik, l.some((x) => x.deger) ? cubuklar(l.map((x) => ({ ...x, metin: x.metin ?? sayi(x.deger) }))) : bos("Bu süzgeçle talep yok"), { sinif: "e4" });
  const h = v.targets;
  const uyum = (x) => (x.rate === null ? "Ölçülebilir talep yok" : `${sayi(x.completedMet)} hedefte, ${sayi(x.completedMissed + x.breached)} aşıldı`);
  return {
    alt: q.start || q.end ? `${gun(v.period.start)} – ${gun(v.period.end)}` : "Bütün zamanlar",
    icerik: [
      filtre("hizmet", q, [
        ...donemAlanlari(q, "start", "end", "Dönem"), { ad: "category", etiket: "Konu", secenek: v.categoryNames.map((x) => [x, x]) },
        { ad: "stage", etiket: "Durum", secenek: v.stages.map((x) => [x.value, x.label]) }, { ad: "priority", etiket: "Öncelik", secenek: Object.entries(AD.oncelik) },
      ]),
      kpiler([
        { ad: "Açılan talep", olcu: { value: v.created }, bicim: sayi, alt: `${sayi(v.reopened)} tanesi yeniden açıldı`, href: bag() },
        { ad: "Çözülen talep", olcu: { value: v.resolved }, bicim: sayi, alt: "Çözümü bu dönemde" },
        { ad: "Açık talep", olcu: { value: v.openTickets }, bicim: sayi, alt: "Dönem sonunda" },
        { ad: "Ort. ilk yanıt", olcu: { value: v.avgFirstResponseHours }, bicim: sure, yok: "İlk yanıt kaydı yok", alt: c.firstResponse.rate === null ? undefined : `Hedefe uyum ${yuzde(c.firstResponse.rate)}`, tanim: uyum(c.firstResponse) },
        { ad: "Ort. çözüm", olcu: { value: v.avgResolutionHours }, bicim: sure, yok: "Çözülen talep yok", alt: c.resolution.rate === null ? undefined : `Hedefe uyum ${yuzde(c.resolution.rate)}`, tanim: uyum(c.resolution) },
      ]),
      egilimKutusu("hizmet", "Açılan ve çözülen talepler", [["created", "Açılan"], ["resolved", "Çözülen"]], { period: q.start || q.end ? v.period : null, today: v.period.end }, v.trend),
      el("div", { class: "izgara izgara--esit" },
        dagilim("Konu", v.byCategory.map((x) => ({ ad: x.key, deger: x.tickets, href: bag({ category: x.key }) }))),
        dagilim("Durum", v.byStage.map((x) => ({ ad: x.label, deger: x.tickets, href: bag({ stage: x.key }) }))),
        dagilim("Öncelik", v.byPriority.map((x) => ({ ad: AD.oncelik[x.key], deger: x.tickets, href: bag({ priority: x.key }) })))),
      v.breachedOpen.length ? kutu("Hedefi aşan açık talepler", tablo("Hedefi aşan açık talepler", [{ ad: "Talep" }, { ad: "Öncelik" }, { ad: "Aşılan hedef" }, { ad: "Açılış" }], v.breachedOpen.map((t) => [[anaBag(t.subject, () => talepAc(t)), ek(t.reference)], durum(t.priority, AD.oncelik[t.priority]), [t.firstResponse === "breached" ? "İlk yanıt" : null, t.resolution === "breached" ? "Çözüm" : null].filter(Boolean).join(", "), an(t.createdAt)])), { duz: true }) : null,
      aciklama("Nasıl hesaplanır?", el("p", null, "Dağılımlar dönemde açılan taleplerdir. Uyum oranı yalnız sonucu belli taleplerden hesaplanır; zaman bilgisi eksik olanlar girmez."),
        el("p", null, `İlk yanıt hedefi: acil ${h.firstResponseHours.urgent}, yüksek ${h.firstResponseHours.high}, normal ${h.firstResponseHours.normal}, düşük ${h.firstResponseHours.low} saat. Çözüm hedefi: acil ${h.resolutionHours.urgent}, yüksek ${h.resolutionHours.high}, normal ${h.resolutionHours.normal}, düşük ${h.resolutionHours.low} saat. Bunlar iç hedeftir, müşteriye verilen bir garanti değildir.`),
        el("p", null, "Müşteriden puan toplanmadığı için memnuniyet ölçülmez.")),
    ],
  };
}

/* =========================== Destek talepleri =========================== */
const ASAMA_AD = { new: "Yeni", reviewing: "İnceleniyor", waiting_user: "Kullanıcıdan Bilgi Bekleniyor", awaiting_reply: "Yanıt Bekliyor", resolved: "Çözüldü", closed: "Kapatıldı" };
const dagit = () => dugme("Sorumlusuzları dağıt", async () => {
  try { const r = await api.post("/api/crm/service/auto-assign", {}); bildir(r.assigned ? `${sayi(r.assigned)} talep, iş yükü en az olan çalışanlara dağıtıldı.` : "Dağıtılacak talep yok; hepsinin sorumlusu var."); D.yenile(); } catch (h) { bildir(h.message, true); }
});
async function talepler(q) {
  const yol = "hizmet/talepler";
  const { source, ...f } = q;
  const [v, gosterge] = await Promise.all([api.get("/api/crm/service/tickets" + sorgu({ ...f, source: D.kaynak })), modulGostergeleri("support", (({ page, sort, dir, from, to, ...x }) => ({ ...x, start: from, end: to }))(f), (({ page, sort, dir, ...x }) => x)(f))]);
  return {
    alt: `${sayi(v.total)} talep`,
    icerik: [
      sekme("talepler"),
      filtre(yol, f, [
        { ad: "q", tur: "ara", etiket: "Ara", ornek: "Konu, no, müşteri ya da e-posta" }, { ad: "status", etiket: "Durum", secenek: [["unresolved", "Çözülmeyenler"], ...Object.entries(AD.talep)] }, q.stage ? { ad: "stage", etiket: "Aşama", secenek: [["waiting", "Yanıt bekleyen"], ["processing", "İşlemde"], ...(["waiting", "processing"].includes(q.stage) ? [] : [[q.stage, ASAMA_AD[q.stage] || q.stage]])] } : null, { ad: "category", etiket: "Konu", secenek: v.categoryNames.map((x) => [x, x]) }, { ad: "priority", etiket: "Öncelik", secenek: Object.entries(AD.oncelik) },
        { ad: "assigned", etiket: "Sorumlu", secenek: [["me", "Ben"], ["none", "Atanmadı"]] }, { ad: "sla", etiket: "İlk yanıt", secenek: Object.entries(AD.sla) }, { ad: "resolution", etiket: "Çözüm hedefi", secenek: Object.entries(AD.hedef) },
        ...donemAlanlari(q, "from", "to", "Açılış"),
      ]),
      ...gosterge,
      yazar() ? el("div", { class: "eylemler" }, el("button", { class: "dugme dugme--ana", type: "button", onclick: () => yeniTalep() }, "Müşteri adına talep aç"), dagit()) : YAZAMAZ(),
      kutu(null, [
        tablo("Destek talepleri", [{ ad: "Talep" }, { ad: "Müşteri" }, { ad: "Öncelik", sirala: "priority" }, { ad: "Durum" }, { ad: "Sorumlu" }, { ad: "İlk yanıt" }, { ad: "Çözüm hedefi" }, { ad: "Açılış", sirala: "created" }, { ad: "Çözüm" }],
          v.tickets.map((t) => [
            [anaBag(t.subject, () => talepAc(t)), ek(`${t.reference}, ${KATEGORI[t.category] || t.category}` + (t.reopened ? ", yeniden açıldı" : ""))], t.customer ? [el("a", { href: adres("musteriler/" + t.customer.id) }, t.contactName || t.customer.name), t.email ? ek(t.email) : null] : "—", durum(t.priority, AD.oncelik[t.priority]), durum(t.status, t.stageLabel),
            t.assignee || "Atanmadı", AD.sla[t.sla], durum(t.slaTargets.resolution.state, AD.hedef[t.slaTargets.resolution.state]), an(t.createdAt), an(t.resolvedAt),
          ]), { siralama: { yol, q: f, varsayilan: "priority" }, bos: bos("Bu filtreyle talep yok"), kap: "tablo-kap--dar" }),
        sayfalar(v, yol, f),
      ], { duz: true }),
    ],
  };
}
const gecmisMetni = (l, ad) => gecmisListesi([...l].reverse().map((e) => ({ metin: (e.from === "resolved" && e.to !== "closed" ? "Yeniden açıldı: " : "") + ad[e.to], ek: [e.note ? "Çözüm notu: " + e.note : "", e.backfilled ? "Geçmiş kaydı bu tarihten önce tutulmuyordu; yalnız bilinen çözüm." : ""].filter(Boolean).join("\n"), zaman: e.at })));

export function talepPaneli(id) {
  const yol = "/api/admin/support/tickets/" + id;
  return panel("Talep #" + id, async () => {
    const [v, g, c] = await Promise.all([api.get(yol), api.get("/api/crm/service/history?ticket=" + id), api.get(`/api/crm/service/tickets/${id}?source=web`)]);
    const t = v.ticket;
    const guncelle = (b) => () => api.patch(yol, b);
    const kapali = t.status === "closed" || !yazar();
    return { baslik: `#${t.id} ${t.subject}`, icerik: [
      bilgi([
        ["Durum", durum(t.status, t.stageLabel)], ["Öncelik", durum(t.priority, AD.oncelik[t.priority])], t.contactName ? ["Formdaki ad soyad", t.contactName] : null, ["E-posta", t.user?.email || "—"], ["Müşteri", t.user?.id ? el("a", { href: adres("musteriler/u" + t.user.id) }, t.user.name) : t.user?.name || "—"], ["Konu", t.categoryLabel], ["E-posta bildirimi", EPOSTA[t.emailStatus] || "Yok"], ["Sorumlu", c.ticket.assignee?.name || "Atanmadı"],
        t.rental ? ["Kiralama", el("button", { class: "metin-dugme", type: "button", onclick: () => kiralamaPaneli(t.rental.id) }, "#" + t.rental.id)] : null, ["Açılış", an(t.createdAt)], ["İlk yanıt", t.firstResponseAt ? an(t.firstResponseAt) : `Bekliyor, hedef ${an(t.firstResponseDueAt)}`],
      ]),
      kapali ? null : el("div", { class: "eylemler" },
        atamaSec(c, id), t.status === "resolved" ? null : islem("Çözüldü yap", guncelle({ status: "resolved" }), "Talep çözüldü olarak işaretlendi."), islem("Kapat", guncelle({ status: "closed" }), "Talep kapatıldı."),
        oncelikSec(t, yol), durumSec(t, "talep")),
      bolum("Yazışma", el("div", null, ...v.messages.map((m) => el("div", { class: "ileti" + (m.staff ? " ileti--ekip" : "") }, el("p", { class: "ikincil" }, `${m.author}, ${an(m.createdAt)}`), m.body ? el("p", { class: "cok-satir" }, m.body) : null, m.image ? el("a", { href: m.image.src, target: "_blank", rel: "noopener" }, el("img", { src: m.image.thumb, alt: "Müşterinin eklediği fotoğraf", loading: "lazy" })) : null)))),
      kapali ? null : bolum("Yanıtla", form({
        alanlar: [{ ad: "body", etiket: "Yanıt", tur: "uzun", en: 2000, ipucu: "Müşteri bu metni sitede görür." }, { ad: "status", etiket: "Yanıttan sonra durum", tur: "sec", secenek: [["waiting_user", "Kullanıcıdan Bilgi Bekleniyor"], ["in_progress", "İnceleniyor"], ["resolved", "Çözüldü"]] }], dugme: "Yanıtı gönder", basari: "Yanıt kaydedildi; müşteri sitede görecek.", dogrula: enAz("body", 1, "Yanıt"),
        gonder: async (x) => { await api.post(yol + "/messages", x); await panelYenile(); },
      })),
      yazar() ? null : YAZAMAZ(),
      hedefKutusu(c),
      bolum("Durum geçmişi", gecmisMetni(g.events, AD.talep)),
      bolum("İşlem geçmişi", gecmisListesi(c.history.filter((x) => x.kind !== "status").reverse().map((x) => ({ metin: x.text, kim: x.actor, zaman: x.at })))),
      bolum("Ekip notları", notListesi(c.notes), form({
        alanlar: [{ ad: "body", etiket: "Yeni not", tur: "uzun", en: 1000, ipucu: "Yalnız ekip görür; müşteriye gitmez. Not sonradan değiştirilemez ve silinemez." }], dugme: "Not ekle", basari: "Not eklendi.", dogrula: enAz("body", 3, "Not"),
        gonder: async (x) => { await api.post(`/api/crm/service/tickets/${id}/notes`, x); await panelYenile(); },
      })),
    ] };
  });
}
/* Altı durum: seçilebilecekleri sunucu bildirir (backend/lib/destek-durum.js). */
function durumSec(t, tur) {
  const s = el("select", { class: "girdi", "aria-label": "Durum", style: "width:auto" }, el("option", { value: "" }, "Durum: " + t.stageLabel), ...t.transitions.map((x) => el("option", { value: x.to }, "Durum: " + x.label)));
  s.addEventListener("change", async () => {
    if (!s.value) return;
    try { await api.patch(`/api/crm/support/inbox/${tur}/${t.id}`, { stage: s.value }); bildir("Durum değişti."); }
    catch (h) { bildir(h.message, true); }
    finally { await panelYenile(); }
  });
  return s;
}
/* P18-D5: yetkili çalışana atama (yönetici ya da operasyon). Kapalı talepte sunucu reddeder. */
function atamaSec(c, id) {
  const simdiki = c.ticket.assignee?.id ?? "";
  const s = el("select", { class: "girdi", "aria-label": "Sorumlu", style: "width:auto" }, el("option", { value: "" }, "Sorumlu: atanmadı"),
    ...c.staff.map((x) => el("option", { value: x.id, selected: simdiki === x.id }, `Sorumlu: ${x.name} (${x.roles.map((r) => (r === "admin" ? "yönetici" : "operasyon")).join(", ")})`)));
  s.addEventListener("change", async () => {
    try { await api.post(`/api/crm/service/tickets/${id}/assign`, { assigneeId: s.value ? Number(s.value) : null }); bildir(s.value ? "Talep atandı." : "Atama kaldırıldı."); }
    catch (h) { bildir(h.message, true); }
    finally { await panelYenile(); }
  });
  return s;
}

/* P18-D6: iki ayrı iç hedef. Hizmet garantisi değildir; süre uydurulmaz. */
const SAAT = (h) => (h === null || h === undefined ? "—" : sure(Math.abs(h)));
function hedefSatiri(ad, x) {
  const ayr = x.state === "unmeasured" ? "Gerekli zaman bilgisi yok ya da kayıt tutarsız; süre tahmin edilmez."
    : x.state === "completed" ? `${SAAT(x.hours)} sürede tamamlandı, hedef ${x.targetHours} saat: ${x.met ? "hedef tuttu" : "hedef aşıldı"}.`
    : x.state === "breached" ? `Hedef zamanı ${an(x.dueAt)}; ${SAAT(x.remainingHours)} geçti.`
    : `Hedef zamanı ${an(x.dueAt)}; ${SAAT(x.remainingHours)} kaldı (hedef ${x.targetHours} saat).`;
  return [ad, [durum(x.state === "completed" && x.met === false ? "missed" : x.state, AD.hedef[x.state] + (x.state === "completed" && x.met === false ? ", hedef aşılarak" : "")), ek(ayr)]];
}
function hedefKutusu(c) {
  return bolum("Hizmet hedefleri", bilgi([hedefSatiri("İlk yanıt", c.sla.firstResponse), hedefSatiri("Çözüm", c.sla.resolution), c.ticket.reopened ? ["Yeniden açılma", `${sayi(c.ticket.reopened)} kez; çözüm süresi talebin açılışından son çözüme kadar ölçülür.`] : null]),
    el("p", { class: "ikincil" }, "Bunlar BendeVar ekibinin iç operasyon hedefleridir; müşteriye verilen bir hizmet garantisi değildir. Hedef “yaklaşıyor” sayılır: kalan süre hedefin dörtte birinden az olduğunda."));
}

export const talepAc = (t) => (ornekKayit(t.id) ? ornekTalep(t.id) : talepPaneli(t.id));
/* Örnek işletme verisinin talebi: salt okunur. Ara adımların kaydı yok; yalnız bilinen anlar gösterilir. */
function ornekTalep(id) {
  return panel("Talep", async () => {
    const c = await api.get(`/api/crm/service/tickets/${id}?source=all`);
    const t = c.ticket;
    return { baslik: `${t.reference} ${t.subject}`, icerik: [
      el("p", { class: "not" }, "Bu talep salt okunurdur; atama, yanıt ve not eklenemez."),
      bilgi([["Durum", durum(t.status, t.stageLabel)], ["Öncelik", durum(t.priority, AD.oncelik[t.priority])], ["Müşteri", c.customer ? el("a", { href: adres("musteriler/" + c.customer.id) }, c.customer.name) : "—"], ["Konu", KATEGORI[t.category] || t.category], ["Kanal", AD.kanal?.[t.channel] || t.channel || "—"], ["Sorumlu", t.assignee?.name || "Atanmadı"],
        c.rental ? ["Kiralama", `${c.rental.reference}, ${c.rental.title} (${c.rental.statusLabel})`] : null, ["Açılış", an(t.createdAt)], ["İlk yanıt", an(t.firstResponseAt)], ["Çözüm", an(t.resolvedAt)]]),
      hedefKutusu(c),
      bolum("İşlem geçmişi", gecmisListesi([...c.history].reverse().map((x) => ({ metin: x.text, zaman: x.at })))),
    ] };
  });
}

/* Ekip, sitede hesabı olan müşteri adına talep açar (ör. telefonla gelen). E-posta gönderilmez; müşteri sitede görür. */
export function yeniTalep(musteri) {
  return panel("Yeni destek talebi", async () => {
    const ekip = await api.get("/api/crm/service/staff");
    return { baslik: "Müşteri adına destek talebi", icerik: [
      el("p", { class: "ikincil" }, "Talep müşterinin site hesabına bağlanır ve müşteri “Destek taleplerim”de görür. E-posta ya da SMS gönderilmez. Sitede hesabı olmayan müşteri için talep açılamaz."),
      form({
        alanlar: [
          { ad: "customer", etiket: "Müşteri kodu", en: 20, deger: musteri ? `${musteri.code}, ${musteri.name}` : "", kilitli: Boolean(musteri), ipucu: musteri ? null : "Müşteri kartındaki BV-M kodu, ör. BV-M00002." },
          [{ ad: "category", etiket: "Konu", tur: "sec", secenek: Object.entries(KATEGORI) }, { ad: "priority", etiket: "Öncelik", tur: "sec", deger: "normal", secenek: Object.entries(AD.oncelik) }],
          { ad: "rentalId", etiket: "İlgili kiralama no (isteğe bağlı)", en: 12, inputmode: "numeric", ipucu: "Müşterinin taraf olduğu bir kiralama olmalı." },
          { ad: "assigneeId", etiket: "Sorumlu", tur: "sec", secenek: [["", "Atanmadı"], ...ekip.staff.map((x) => [x.id, x.name])] },
          { ad: "subject", etiket: "Konu başlığı", en: 120 },
          { ad: "body", etiket: "Açıklama", tur: "uzun", en: 4000, ipucu: "Müşteri bu metni sitede görür." },
        ],
        dugme: "Talebi aç", basari: "Talep açıldı.",
        dogrula: (x) => ({ ...(musteri || /^BV-M\d{5}$/i.test(x.customer || "") ? {} : { customer: "BV-M ile başlayan müşteri kodunu yaz." }), ...(x.subject.length < 5 ? { subject: "Konu en az 5 karakter olmalı." } : {}), ...(x.body.length < 10 ? { body: "Açıklama en az 10 karakter olmalı." } : {}), ...(x.rentalId && !/^\d+$/.test(x.rentalId) ? { rentalId: "Yalnız rakam yaz." } : {}) }),
        gonder: async (x) => {
          let id = musteri?.id;
          if (!id) {
            const kod = x.customer.toUpperCase();
            const l = await api.get("/api/crm/customers" + sorgu({ q: kod, scope: "live", archived: "all" }));
            id = l.customers.find((c) => c.code === kod)?.id;
            if (!id) throw Object.assign(new Error("Bu kodla site hesabı olan müşteri bulunamadı."), { fields: { customer: "Bu kodla site hesabı olan müşteri yok." } });
          }
          const r = await api.post("/api/crm/service/tickets", { customerId: Number(id), category: x.category, priority: x.priority, subject: x.subject, body: x.body, ...(x.rentalId ? { rentalId: Number(x.rentalId) } : {}), ...(x.assigneeId ? { assigneeId: Number(x.assigneeId) } : {}) });
          await panelYenile();
          talepPaneli(r.ticket.id);
        },
      }),
    ] };
  });
}

function oncelikSec(t, yol) {
  const s = el("select", { class: "girdi", "aria-label": "Öncelik", style: "width:auto" }, ...Object.entries(AD.oncelik).map(([k, a]) => el("option", { value: k, selected: t.priority === k }, "Öncelik: " + a)));
  s.addEventListener("change", async () => { try { await api.patch(yol, { priority: s.value }); } finally { await panelYenile(); } });
  return s;
}

/* =========================== İletişim mesajları =========================== */
const EPOSTA = { pending: "E-posta bekliyor", sent: "E-posta gönderildi", failed: "E-posta başarısız" };
async function mesajlar(q) {
  const yol = "hizmet/mesajlar";
  const v = await api.get("/api/admin/contact" + sorgu({ q: q.q, status: q.status, topic: q.topic, kind: q.kind, assigned: q.assigned, page: q.page }));
  return {
    alt: `${sayi(v.total)} mesaj, ${sayi(v.unread)} okunmamış. Destek kutusu bildirimi ${v.emailConnected ? "açık" : "kapalı"}.`,
    icerik: [
      sekme("mesajlar"),
      filtre(yol, q, [{ ad: "q", tur: "ara", etiket: "Ara", ornek: "Ad, e-posta ya da başvuru no" }, { ad: "status", etiket: "Durum", secenek: Object.entries(MESAJ) }, { ad: "topic", etiket: "Konu", secenek: Object.entries(KONU) }, { ad: "assigned", etiket: "Sorumlu", secenek: [["me", "Ben"], ["none", "Atanmadı"]] }, { ad: "kind", etiket: "Kayıt", secenek: [["real", "Gerçek adres"], ["synthetic", "Test adresi"]] }]),
      kutu(null, [tablo("İletişim mesajları", [{ ad: "Gönderen" }, { ad: "Konu" }, { ad: "Durum" }, { ad: "Sorumlu" }, { ad: "Destek bildirimi" }, { ad: "Geliş" }], v.messages.map((m) => [
        [anaBag(m.name, () => iletisimPaneli(m.id, m.reference)), ek(m.reference)], m.topicLabel, el("span", { class: "etiketler" }, durum(m.status, m.statusLabel), m.read ? null : durum("new", "Okunmadı"), m.synthetic ? kaynakEtiketi("test") : null), m.assignedTo?.name || "Atanmadı", EPOSTA[m.emailStatus] || "—", an(m.createdAt)]), { bos: bos("Bu filtreyle mesaj yok") }), sayfalar(v, yol, q)], { duz: true }),
    ],
  };
}
export function iletisimPaneli(id, kod) {
  const yol = "/api/admin/contact/" + id;
  let ilk = true;
  return panel("Mesaj " + (kod || "#" + id), async () => {
    let v = await api.get(yol);
    if (ilk && yazar() && !v.message.read) v = await api.patch(yol, { read: true });
    ilk = false;
    const m = v.message;
    const [g, k] = await Promise.all([api.get("/api/crm/service/history?contact=" + id), api.get("/api/crm/support/inbox/mesaj/" + id).catch((h) => { if (h.status === 404) return null; throw h; })]); // k: yazışma ve altı durum
    const yaz = (b) => () => api.patch(yol, { version: m.version, ...b });
    const e = m.notification;
    const belirsiz = e?.lastError === "UNCERTAIN";
    return { baslik: `${m.reference} ${m.name}`, icerik: [
      bilgi([
        ["Durum", el("span", { class: "etiketler" }, durum(m.status, k?.item.stageLabel ?? m.statusLabel), m.synthetic ? kaynakEtiketi("test") : null)], ["E-posta", m.email], ["Kategori", m.topicLabel], m.subject ? ["Konu", m.subject] : null, m.rentalNumber ? ["Yazdığı kiralama no", "#" + m.rentalNumber] : null, ["Geliş", an(m.createdAt)], ["Sorumlu", m.assignedTo?.name || "Atanmadı"],
        ["Destek bildirimi", !e ? "Yok" : e.status === "sent" ? `Gmail ${an(e.sentAt)} tarihinde kabul etti` : e.status === "failed" ? `Başarısız (${e.lastError || "bilinmiyor"})` : e.providerConnected ? "Sırada" : "E-posta gönderimi kapalı"],
      ]),
      bolum("Mesaj", el("p", { class: "ileti cok-satir" }, m.body)),
      k && k.messages.length > 1 ? bolum("Yanıtlar", ...k.messages.slice(1).map((x) => el("div", { class: "ileti ileti--ekip" }, el("p", { class: "ikincil" }, `${x.author}, ${an(x.createdAt)}`), el("p", { class: "cok-satir" }, x.body)))) : null,
      yazar() ? null : YAZAMAZ(),
      yazar() && k?.item.canReply ? bolum("Yanıtla", form({
        alanlar: [{ ad: "body", etiket: "Yanıt", tur: "uzun", en: 4000, ipucu: k.emailConnected ? "Gönderenin hesabı yok; yanıt e-posta adresine gönderilir." : "E-posta gönderimi kapalı: yanıt kaydedilir ama gönderene ulaşmaz." }, { ad: "stage", etiket: "Yanıttan sonra durum", tur: "sec", secenek: [["waiting_user", "Kullanıcıdan Bilgi Bekleniyor"], ["reviewing", "İnceleniyor"], ["resolved", "Çözüldü"]] }], dugme: "Yanıtı gönder", basari: "Yanıt kaydedildi.", dogrula: enAz("body", 1, "Yanıt"),
        gonder: async (x) => { await api.post(`/api/crm/support/inbox/mesaj/${id}/replies`, x); await panelYenile(); },
      })) : null,
      !yazar() ? null : el("div", { class: "eylemler" },
        m.status === "new" ? islem("İncelemeye al", yaz({ status: "in_progress" }), "İncelemeye alındı.", { ana: true }) : null, m.status === "resolved" && k?.item.stage !== "closed" ? islem("Yeniden aç", yaz({ status: "in_progress" }), "Mesaj yeniden açıldı.") : null,
        k?.item.transitions.length ? durumSec(k.item, "mesaj") : null,
        islem(m.read ? "Okunmadı yap" : "Okundu yap", () => api.patch(yol, { read: !m.read }), m.read ? "Okunmadı olarak işaretlendi." : "Okundu olarak işaretlendi."),
        e?.status === "failed" ? el("button", { class: "dugme", type: "button", onclick: () => onayla({ baslik: "Bildirim yeniden gönderilsin mi?", metin: belirsiz ? `Önce destek kutusunda ${m.reference} numarasını ara. İleti oradaysa ikinci kopya oluşur.` : "Bu başvurunun bildirimi destek kutusuna yeniden gönderilir.", dugme: "Yeniden gönder", yap: async () => { await api.post(yol + "/notification/retry", belirsiz ? { acceptDuplicate: true } : {}); await panelYenile(); return "Bildirim yeniden sıraya alındı."; } }) }, "Bildirimi yeniden gönder") : null),
      !yazar() ? null : bolum("Sorumlu", form({ alanlar: [{ ad: "assignedTo", etiket: "Sorumlu kişi", tur: "sec", deger: m.assignedTo?.id ?? "", secenek: [["", "Atanmadı"], ...v.staff.map((x) => [x.id, x.name || "#" + x.id])] }], dugme: "Sorumluyu kaydet", basari: "Sorumlu kaydedildi.", gonder: async (x) => { await yaz({ assignedTo: x.assignedTo ? Number(x.assignedTo) : null })(); await panelYenile(); } })),
      m.status === "resolved" ? bolum("Çözüm", el("p", { class: "cok-satir" }, m.resolutionNote), el("p", { class: "ikincil" }, `${m.resolvedBy?.name || "Ekip"}, ${an(m.resolvedAt)}`))
        : !yazar() ? null : bolum("Çöz", form({ alanlar: [{ ad: "resolutionNote", etiket: "Çözüm notu", tur: "uzun", en: 1000, ipucu: "Yalnız ekip görür; gönderene iletilmez." }], dugme: "Çözüldü olarak işaretle", basari: "Mesaj çözüldü olarak işaretlendi.", dogrula: enAz("resolutionNote", 5, "Çözüm notu"), gonder: async (x) => { await yaz({ status: "resolved", ...x })(); await panelYenile(); } })),
      bolum("Durum geçmişi", gecmisMetni(g.events, MESAJ)),
    ] };
  });
}

/* =========================== Şikâyetler =========================== */
const SIKAYET = { open: "Açık", reviewing: "İnceleniyor", resolved: "Haklı bulundu", dismissed: "Reddedildi" };
async function sikayetler(q) {
  const view = q.view || "open";
  const v = await api.get("/api/admin/reports?view=" + view);
  const kart = (baslik, s, icerik, eylemler, zaman) => el("li", { class: "kutu" }, el("div", { class: "kutu__ic secim" }, el("div", { class: "etiketler" }, el("strong", null, baslik), durum(s, SIKAYET[s])), ...icerik, el("p", { class: "ikincil" }, an(zaman)), eylemler));
  const acik = (s) => yazar() && ["open", "reviewing"].includes(s);
  const karar = (yol, baslik, govde, notlu) => el("button", { class: "dugme", type: "button", onclick: () => onayla({
    baslik: baslik + "?", metin: notlu ? "Not zorunludur; içerik gizlenirse yazarına da gösterilir." : "Karar kaydedilir.", dugme: baslik, alanlar: notlu === undefined ? [] : [{ ad: "note", etiket: "Karar notu", tur: "uzun", en: 1000 }], dogrula: notlu ? enAz("note", 5, "Not") : undefined,
    yap: async (x) => { await api.patch(yol, { ...govde, ...(x.note ? { note: x.note } : {}) }); D.yenile(); return "Karar kaydedildi."; } }) }, baslik);
  const kisi = v.reports.map((s) => kart(`#${s.id} ${{ user: "Kişi", message: "Mesaj", review: "Değerlendirme" }[s.targetType]}: ${s.reasonLabel}`, s.status, [
    el("p", null, `Bildirilen: ${s.reportedUser.name}. Bildiren: ${s.reporter.name}.`), s.message ? el("p", { class: "ileti cok-satir" }, s.message.body || "[fotoğraf]") : s.review ? el("p", { class: "ileti cok-satir" }, `${s.review.rating}/5 ${s.review.body || ""}`) : null, s.details ? el("p", { class: "cok-satir" }, s.details) : null, s.resolutionNote ? el("p", { class: "not" }, "Karar notu: " + s.resolutionNote) : null],
    acik(s.status) ? el("div", { class: "eylemler" }, s.status === "open" ? karar("/api/admin/reports/" + s.id, "İncelemeye al", { status: "reviewing" }) : null, (s.message && !s.message.hidden) || (s.review && !s.review.hidden) ? karar("/api/admin/reports/" + s.id, "Haklı bul ve gizle", { status: "resolved", hideContent: true }, true) : null, karar("/api/admin/reports/" + s.id, "Haklı bul", { status: "resolved" }, false), karar("/api/admin/reports/" + s.id, "Reddet", { status: "dismissed" }, false)) : null, s.createdAt));
  const ilan = v.listingReports.map((b) => kart(`#${b.id} İlan: ${b.reasonLabel}`, b.status, [el("p", null, el("button", { class: "metin-dugme", type: "button", onclick: () => ilanPaneli(b.listing.id) }, b.listing.title)), b.details ? el("p", { class: "cok-satir" }, b.details) : null],
    acik(b.status) ? el("div", { class: "eylemler" }, b.status === "open" ? karar("/api/admin/listing-reports/" + b.id, "İncelemeye al", { status: "reviewing" }) : null, karar("/api/admin/listing-reports/" + b.id, "Haklı bul", { status: "resolved" }), karar("/api/admin/listing-reports/" + b.id, "Reddet", { status: "dismissed" })) : null, b.createdAt));
  return { alt: `${kisi.length + ilan.length} kayıt`, icerik: [yazar() ? null : YAZAMAZ(), filtre("hizmet/sikayetler", q, [{ ad: "view", etiket: "Görünüm", hepsi: false, deger: view, temizle: false, secenek: [["open", "Açık"], ["closed", "Sonuçlanan"]] }]), kisi.length + ilan.length ? el("ul", { class: "izgara" }, ...[...kisi, ...ilan].map((x) => { x.classList.add("e6"); return x; })) : kutu(null, bos(view === "open" ? "Açık şikâyet yok" : "Sonuçlanan şikâyet yok"))] };
}

/* =========================== Uyuşmazlıklar =========================== */
async function uyusmazliklar() {
  const [v, a] = await Promise.all([api.get("/api/admin/disputes"), api.get("/api/crm/disputes")]);
  const asama = new Map(a.disputes.map((x) => [x.rentalId, x]));
  return { alt: `${v.disputes.length} açık uyuşmazlık`, icerik: [kutu(null, tablo("Açık uyuşmazlıklar", [{ ad: "Kiralama" }, { ad: "Kiracı" }, { ad: "Eşya sahibi" }, { ad: "Kesinti teklifi", sag: true }, { ad: "Depozito", sag: true }, { ad: "Aşama" }, { ad: "Açılış" }], v.disputes.map((u) => [
    [anaBag(u.title, () => dosyaPaneli(u.rentalId)), ek("#" + u.rentalId)], u.renter || "—", u.owner || "—", u.claim ? para(u.claim.amountKurus) : "Yok", u.deposit ? para(u.deposit.amountKurus) : "Yok", asama.has(u.rentalId) ? dosyaAsamasi(asama.get(u.rentalId)) : "—", an(u.openedAt)]), { bos: bos("Açık uyuşmazlık yok", "Hasar bildirimi gelince burada görünür.") }), { duz: true })] };
}
