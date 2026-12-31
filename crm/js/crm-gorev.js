/* =====================================================================
   CRM görev listesi (crm-gorev.js) · P18-F1
   Açık destek talepleri, geciken iadeler ve incelenecek ilanlar tek listede.
   "Bana ata" ve "Sorumluyu değiştir" sunucuya beklenen sorumluyla gider; bu arada başkası
   değiştirdiyse işlem reddedilir ve liste yenilenir. Her değişiklik denetim kaydına yazılır.
   ===================================================================== */

import { AD, D, aciklama, adres, an, anaBag, api, bildir, bilgi, bos, bugun, dugme, durum, ek, el, enAz, filtre, form, gun, islem, kpiler, kutu, onayla, panel, panelKapat, sayi, sorgu, tablo } from "./crm-cekirdek.js";
import { dosyaPaneli } from "./crm-dosya.js";
import { talepPaneli } from "./crm-hizmet.js";
import { ilanPaneli, kiralamaPaneli } from "./crm-kira.js";

const SORUMLU = [["me", "Bana atanan"], ["unassigned", "Atanmamış"], ["others", "Başkasına atanan"], ["shared", "Ekip kuyruğu"], ["all", "Hepsi"]];
const ac = (g) => (g.type === "ticket" ? talepPaneli(g.id) : g.type === "overdue_return" ? kiralamaPaneli(g.id) : g.type === "dispute_review" ? dosyaPaneli(g.id) : ilanPaneli(g.id));

function ayrinti(g) {
  if (g.type === "ticket") return [durum(g.detail.priority, AD.oncelik[g.detail.priority]), " ", durum(g.detail.status, g.detail.statusLabel)];
  if (g.type === "overdue_return") return durum("late", `${sayi(g.detail.daysLate)} gün gecikti`, "hata");
  if (g.type === "dispute_review") return [durum("dispute", g.detail.state === "returned" ? "Yönetici geri gönderdi" : "Öneri bekliyor", "uyari")];
  if (g.type === "parts_check") return durum("parts", `${sayi(g.detail.waiting)} parça bekliyor`, "bilgi");
  return [g.detail.pendingReview ? durum("pending_review", "Onay bekliyor", "uyari") : null, g.detail.openReports ? durum("report", `${sayi(g.detail.openReports)} açık bildirim`, "hata") : null].filter(Boolean);
}

async function ata(g, yeni, mesaj) {
  try {
    await api.post(`/api/crm/tasks/${g.type}/${g.id}/assign`, { assigneeId: yeni, expectedAssigneeId: g.assignee?.id ?? null });
    bildir(mesaj);
  } catch (h) {
    bildir(h.message, true);
  }
  D.yenile();
}

function degistir(g, ekip) {
  onayla({
    baslik: "Sorumluyu değiştir",
    metin: `${g.reference}: ${g.title}. Şu anki sorumlu: ${g.assignee?.name || "yok"}. Değişiklik denetim kaydına yazılır.`,
    alanlar: [{ ad: "kisi", etiket: "Yeni sorumlu", tur: "sec", deger: g.assignee?.id ?? "", secenek: [["", "Sorumlu yok (atamayı kaldır)"], ...ekip.map((u) => [u.id, `${u.name} (${u.roles.map((r) => AD.rol[r]).join(", ")})`])] }],
    dogrula: (v) => (String(g.assignee?.id ?? "") === v.kisi ? { kisi: "Şu anki sorumludan farklı birini seç." } : {}),
    dugme: "Kaydet",
    yap: async (v) => {
      await api.post(`/api/crm/tasks/${g.type}/${g.id}/assign`, { assigneeId: v.kisi ? Number(v.kisi) : null, expectedAssigneeId: g.assignee?.id ?? null });
      D.yenile();
      return v.kisi ? "Sorumlu değişti." : "Atama kaldırıldı.";
    },
  });
}

export async function gorevler({ q }) {
  const sorumlu = SORUMLU.some(([k]) => k === q.assignee) ? q.assignee : "me";
  const v = await api.get("/api/crm/tasks" + sorgu({ assignee: sorumlu, type: q.type }));
  const ben = D.oturum.user.id;
  const c = v.counts;
  const satir = (g) => [
    [anaBag(g.title, () => ac(g)), ek(`${v.types[g.type]}, ${g.reference}`)],
    el("div", { class: "eylemler" }, ...[ayrinti(g)].flat()),
    g.type === "overdue_return" ? gun(g.detail.end) : an(g.since),
    g.assignee ? [el("strong", null, g.assignee.name), g.assignee.id === ben ? ek("Sen") : null] : el("span", { class: "ikincil" }, g.assignable ? "Atanmadı" : "Ekip kuyruğu"),
    el("div", { class: "eylemler" },
      !g.assignable || g.assignee?.id === ben ? null : dugme("Bana ata", () => ata(g, ben, "Görev sana atandı."), { ana: !g.assignee }),
      g.assignable ? dugme("Sorumluyu değiştir", () => degistir(g, v.staff)) : dugme("İncele", () => ac(g), { ana: true }),
      g.customerId ? el("a", { class: "dugme", href: adres("musteriler/" + g.customerId) }, "Müşteri") : null),
  ];
  const bosMetin = {
    me: ["Sana atanmış açık görev yok", "Atanmamış görevlere bakıp “Bana ata” ile üstlenebilirsin."],
    unassigned: ["Atanmamış görev yok", "Açık görevlerin hepsinin bir sorumlusu var."],
    others: ["Başkasına atanmış görev yok", null],
    shared: ["Ekip kuyruğu boş", "Uyuşmazlık incelemesi ve parça kontrolü çıkınca burada görünür."],
    all: ["Açık görev yok", "Açık destek talebi, geciken iade, incelenecek ilan, uyuşmazlık ya da parça kontrolü bulunmuyor."],
  }[sorumlu];
  return {
    alt: "Web sitesinin açık işleri. Görev kayıttan çıkar; iade alınınca, ilan karara bağlanınca ya da talep çözülünce listeden düşer.",
    icerik: [
      kpiler([
        { ad: "Bana atanan", olcu: { value: c.mine }, bicim: sayi, alt: "Açık görevler", href: adres("gorevler", { assignee: "me" }) },
        { ad: "Atanmamış", olcu: { value: c.unassigned }, bicim: sayi, alt: "Sorumlu bekliyor", href: adres("gorevler", { assignee: "unassigned" }) },
        { ad: "Destek talebi", olcu: { value: c.byType.ticket }, bicim: sayi, alt: "Çözülmemiş", href: adres("gorevler", { assignee: "all", type: "ticket" }) },
        { ad: "Geciken iade", olcu: { value: c.byType.overdue_return }, bicim: sayi, alt: "Bitiş günü geçti, iade alınmadı", href: adres("gorevler", { assignee: "all", type: "overdue_return" }) },
      ]),
      filtre("gorevler", { ...q, assignee: sorumlu === "me" ? undefined : sorumlu }, [
        { ad: "assignee", etiket: "Sorumlu", hepsi: false, deger: sorumlu, secenek: SORUMLU, degis: (x, degis) => degis({ assignee: x === "me" ? undefined : x }) },
        { ad: "type", etiket: "Görev türü", hepsi: "Bütün türler", secenek: Object.entries(v.types).map(([k, ad]) => [k, `${ad} (${sayi(c.byType[k])})`]) },
      ]),
      kutu(`${SORUMLU.find(([k]) => k === sorumlu)[1]}: ${sayi(v.tasks.length)} görev`,
        tablo("Görevler", [{ ad: "Görev" }, { ad: "Durum" }, { ad: "Başlangıç" }, { ad: "Sorumlu" }, { ad: "İşlem" }], v.tasks.map(satir), { bos: bos(...bosMetin) }),
        { duz: true }),
      aciklama("Görevler nereden gelir?", el("p", null, "Görev, sitedeki açık işlerden kendiliğinden çıkar; iade alınınca, ilan karara bağlanınca ya da talep çözülünce listeden düşer. Uyuşmazlık ve parça kontrolü ekip kuyruğudur, kişiye atanmaz. Her atama değişikliği denetim kaydına yazılır.")),
    ],
  };
}

/* =========================== Günlük işler: ekibin kendi iş listesi =========================== */
function isFormu(ekip) {
  panel("Yeni iş", async () => form({
    alanlar: [{ ad: "title", etiket: "Yapılacak iş", en: 200 }, { ad: "desc", etiket: "Açıklama (isteğe bağlı)", tur: "uzun", en: 400 }, [{ ad: "due", etiket: "Son gün", tur: "tarih", deger: bugun() }, { ad: "assigneeId", etiket: "Sorumlu", tur: "sec", secenek: [["", "Atanmadı"], ...ekip.map((x) => [x.id, x.name])] }]],
    dugme: "İşi ekle", dogrula: enAz("title", 2, "İş adı"),
    gonder: async (x) => { await api.post("/api/crm/work", { source: "web", title: x.title, ...(x.desc ? { desc: x.desc } : {}), ...(x.due ? { due: x.due } : {}), ...(x.assigneeId ? { assigneeId: Number(x.assigneeId) } : {}) }); panelKapat(); D.yenile(); return "İş eklendi."; },
  }));
}
const isPaneli = (x) => panel("Günlük iş", async () => ({ baslik: x.title, icerik: [x.desc ? el("p", { class: "cok-satir" }, x.desc) : null, bilgi([["Sorumlu", x.who || "Atanmadı"], ["Son gün", x.due ? gun(x.due) : "Belirtilmedi"], ["Ekleyen", x.author || "Ekip"], ["Eklenme", an(x.createdAt)], x.done ? ["Tamamlanma", an(x.doneAt)] : null, x.ids.length ? ["Bağlı kiralama", sayi(x.ids.length)] : null])] }));
export async function gunlukIsler({ q }) {
  const [{ items }, { staff }] = await Promise.all([api.get("/api/crm/work" + sorgu({ source: D.kaynak })), api.get("/api/crm/service/staff")]);
  const g = bugun();
  const ben = D.oturum.user.id;
  const gorunum = { open: (x) => !x.done, today: (x) => !x.done && x.due === g, late: (x) => !x.done && x.due && x.due < g, done: (x) => x.done };
  const n = (k) => items.filter(gorunum[k]).length;
  const secili = gorunum[q.view] ? q.view : "open";
  const l = items.filter((x) => gorunum[secili](x) && (q.mine !== "1" || x.assigneeId === ben)).sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
  const kart = (ad, k, alt) => ({ ad, olcu: { value: n(k) }, bicim: sayi, alt, href: adres("gorevler/gunluk", { ...q, view: k === "open" ? undefined : k }) });
  const bitir = (x, done) => islem(done ? "Tamamla" : "Yeniden aç", async () => { await api.patch("/api/crm/work/" + x.id, { done }); D.yenile(); }, done ? "İş tamamlandı." : "İş yeniden açıldı.", { ana: done });
  return {
    alt: `${gun(g)}. ${sayi(n("open"))} açık iş`,
    icerik: [
      kpiler([kart("Bugün", "today", "Son günü bugün"), kart("Günü geçen", "late", "Tamamlanmadı"), kart("Açık", "open", "Hepsi"), kart("Tamamlanan", "done", "Bütün zamanlar")]),
      filtre("gorevler/gunluk", { ...q, view: secili === "open" ? undefined : secili }, [
        { ad: "view", etiket: "Görünüm", hepsi: false, deger: secili, secenek: [["open", "Açık işler"], ["today", "Bugün"], ["late", "Günü geçen"], ["done", "Tamamlanan"]], degis: (x, degis) => degis({ view: x === "open" ? undefined : x }) },
        { ad: "mine", etiket: "Sorumlu", secenek: [["1", "Bana atanan"]] },
      ], [dugme("İş ekle", () => isFormu(staff), { ana: true, simge: "arti" })]),
      kutu(null, tablo("Günlük işler", [{ ad: "İş" }, { ad: "Sorumlu" }, { ad: "Son gün" }, { ad: "İşlem" }], l.map((x) => [
        [anaBag(x.title, () => isPaneli(x)), x.desc ? ek(x.desc) : null], x.who || "Atanmadı", x.due ? [gun(x.due), !x.done && x.due < g ? durum("late", "Günü geçti", "hata") : null] : "—", bitir(x, !x.done)]),
      { bos: bos("Bu görünümde iş yok", "Yeni bir iş ekleyip ekipten birine atayabilirsin.") }), { duz: true }),
    ],
  };
}
