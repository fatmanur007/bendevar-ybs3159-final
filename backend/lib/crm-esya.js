/* =====================================================================
   Eşya ve ilan ayrımı (backend/lib/crm-esya.js)
   ---------------------------------------------------------------------
   İlan  sitedeki yayın kaydıdır (listings satırı).
   Eşya  ilanın anlattığı fiziksel üründür. Veritabanında ayrı satırı yoktur; ilanlardan bulunur: aynı sahibin, aynı
         kategorideki, adı (varsa marka ve modeli) aynı ilanları TEK eşyadır. Başlıksız taslak ya da sahibi bilinmeyen
         kayıt başka kayıtla birleştirilmez. Büyük/küçük harf ve fazla boşluk fark sayılmaz.
   Sınır: sahibin birbirinin aynısı iki ürünü aynı adla iki ilansa tek eşya görünür; sahibi ikisini farklı adla girerse ayrılır.
   Adı farklı yazılmış aynı ürün iki eşya görünür. Kesin ayrım için ilanlara eşya numarası gerekir (yeni göç).

   Eşyanın tek durumu vardır, sıra: kirada > bakımda > kiralamaya uygun > pasif.
   ===================================================================== */

/** Sitedeki ve örnek verideki benzer kategoriler tek adla toplanır ve birlikte süzülür; kayıttaki ad değişmez. */
export const KATEGORI_GRUBU = Object.freeze({ "Ev ve Tamirat": "Ev ve bakım", "Ev temizliği": "Ev ve bakım", "Kamp ve Outdoor": "Kamp ve açık hava", "Kamp ve piknik": "Kamp ve açık hava", Teknoloji: "Elektronik" });
export const grup = (k) => KATEGORI_GRUBU[k] ?? k;
/** Süzgeç yoksa her kayıt, varsa aynı gruptaki kategori uyar. */
export const kategoriUyar = (kategori, suzgec) => !suzgec || grup(kategori) === grup(suzgec);

export const ESYA_DURUM = Object.freeze({ rented: "Kirada", maintenance: "Bakımda", available: "Kiralamaya uygun", passive: "Pasif" });

const sade = (s) => String(s ?? "").toLocaleLowerCase("tr").replace(/\s+/g, " ").trim();
const anahtar = (l) => (l.untitled || !sade(l.title) || !l.owner ? "tek:" + l.id : [l.source, l.owner.id, grup(l.category), sade(l.title), sade(l.brand), sade(l.model)].join("|"));

/** Bugün fiilen kirada olan ilanlar: teslim edilmiş ve dönmemiş (gecikmiş olsa da) ya da bugünü kapsayan kesinleşmiş kiralama. */
export const kiradakiIlanlar = (rentals, bugun) => new Set(rentals
  .filter((r) => r.status === "in_progress" || (r.status === "confirmed" && r.start <= bugun && (r.source === "synthetic" ? r.end >= bugun : r.end > bugun)))
  .flatMap((r) => r.items.map((i) => i.listingId)));

/** ilanlar: ctx.crmIlanlar(...) · kirada / bakim / kapali: bugün o durumda olan ilan kimlikleri */
export function esyalar(ilanlar, { kirada, bakim, kapali }) {
  const m = new Map();
  for (const l of ilanlar) {
    if (l.status === "removed") continue;
    const a = anahtar(l);
    if (!m.has(a)) m.set(a, []);
    m.get(a).push(l);
  }
  return [...m.values()].map((l) => {
    const sirali = [...l].sort((a, b) => a.id - b.id);
    const yuz = sirali.find((x) => x.status === "published") ?? sirali[0];
    const state = l.some((x) => kirada.has(x.id)) ? "rented" : l.some((x) => bakim.has(x.id)) ? "maintenance" : l.some((x) => x.status === "published" && !kapali.has(x.id)) ? "available" : "passive";
    return {
      id: sirali[0].id, source: yuz.source, title: yuz.title, category: grup(yuz.category), owner: yuz.owner, state, stateLabel: ESYA_DURUM[state], active: l.some((x) => x.status === "published"),
      listings: sirali.map((x) => ({ id: x.id, reference: x.reference, status: x.needsChanges ? "changes_requested" : x.status, statusLabel: x.statusLabel })),
      createdAt: l.map((x) => x.createdAt).sort()[0], rentals: l.reduce((t, x) => t + x.rentals, 0), netKurus: l.reduce((t, x) => t + x.netKurus, 0),
    };
  }).sort((a, b) => b.id - a.id);
}
