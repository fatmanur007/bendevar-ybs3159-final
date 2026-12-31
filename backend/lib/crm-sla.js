/* =====================================================================
   Destek hizmet hedefleri (backend/lib/crm-sla.js) · P18-D6
   ---------------------------------------------------------------------
   İki ayrı ölçü, birbirine karışmaz:
     İlk yanıt  talebin açılışından ekibin müşteriye ilk yazdığı ana kadar.
                Hedef anı talep açılırken sitede yazılır (support_tickets.first_response_due_at);
                önceliği sonradan değişse de değişmez. Sentetik talepte hedef, sitedeki kuralla hesaplanır.
     Çözüm      talebin açılışından en son "Çözüldü" anına kadar. Hedef, talebin GÜNCEL önceliğine göre.
                Yeniden açılan talep yeniden çözülünce süre son çözüme kadar uzar; ilk çözüm anı ayrıca saklanır.
   Hedefler iç operasyon hedefidir; müşteriye söz ya da hizmet garantisi değildir.
   Saat, duvar saatidir: "Müşteriyi bekliyor" durumunda saat durmaz (açıklanabilirlik için).
   Zaman bilgisi eksikse süre uydurulmaz: durum "unmeasured" (Hesaplanamıyor).
   ===================================================================== */

/** İlk yanıt hedefi (saat): sitedeki kural (backend/routes/destek.js ILK_YANIT_SAAT). */
export const ILK_YANIT_HEDEF_SAAT = Object.freeze({ urgent: 4, high: 24, normal: 48, low: 72 });
/** Çözüm hedefi (saat), kullanıcının onayladığı iç hedef (2026-12-21). */
export const COZUM_HEDEF_SAAT = Object.freeze({ urgent: 24, high: 48, normal: 72, low: 120 });
/** Kalan süre hedefin bu oranından azsa "Hedef süre yaklaşıyor". */
export const YAKLASIYOR_ORANI = 0.25;

export const SLA_DURUMLARI = Object.freeze(["within", "approaching", "breached", "completed", "unmeasured"]);
const KAPALI = ["resolved", "closed"];
const saat = (a, b) => Math.round(((Date.parse(b) - Date.parse(a)) / 3600000) * 10) / 10;
const gecerli = (iso) => typeof iso === "string" && !Number.isNaN(Date.parse(iso));

/**
 * Tek ölçünün durumu.
 * @param o.baslangic açılış anı, o.hedef hedef anı, o.an gerçekleşme anı (yoksa null), o.hedefSaat, o.simdi
 * @param o.bitti     ölçü artık gerçekleşemez mi (ilk yanıt için: yanıtsız kapandı)
 */
function olcu({ baslangic, hedef, an, hedefSaat, simdi, bitti = false }) {
  const temel = { targetHours: hedefSaat ?? null, dueAt: gecerli(hedef) ? hedef : null, at: gecerli(an) ? an : null, hours: null, met: null, remainingHours: null };
  if (!gecerli(baslangic) || !gecerli(hedef)) return { ...temel, state: "unmeasured" };
  if (gecerli(an)) {
    if (an < baslangic) return { ...temel, state: "unmeasured" }; // sırası bozuk kayıt: süre uydurulmaz
    return { ...temel, state: "completed", hours: saat(baslangic, an), met: an <= hedef };
  }
  if (bitti) return { ...temel, state: "unmeasured" };
  const kalanMs = Date.parse(hedef) - Date.parse(simdi);
  const kalan = Math.round((kalanMs / 3600000) * 10) / 10;
  if (kalanMs < 0) return { ...temel, state: "breached", remainingHours: kalan };
  const toplamMs = Date.parse(hedef) - Date.parse(baslangic);
  return { ...temel, state: toplamMs > 0 && kalanMs < toplamMs * YAKLASIYOR_ORANI ? "approaching" : "within", remainingHours: kalan };
}

/**
 * Talebin iki hedefi. t: crm-veri biçimindeki talep (createdAt, priority, status, firstResponseAt, firstResponseDueAt, resolvedAt).
 * simdi: kaynağın şimdisi (sentetikte veri kapsamının sonu).
 */
export function slaOzeti(t, simdi) {
  const kapali = KAPALI.includes(t.status);
  const cozumSaat = COZUM_HEDEF_SAAT[t.priority] ?? null;
  const cozumHedef = gecerli(t.createdAt) && cozumSaat ? new Date(Date.parse(t.createdAt) + cozumSaat * 3600000).toISOString() : null;
  return {
    firstResponse: olcu({
      baslangic: t.createdAt, hedef: t.firstResponseDueAt, an: t.firstResponseAt, simdi, bitti: kapali,
      hedefSaat: gecerli(t.firstResponseDueAt) && gecerli(t.createdAt) ? saat(t.createdAt, t.firstResponseDueAt) : null,
    }),
    // Kapalı talepte resolvedAt hep doludur (tablo kuralı); değilse ölçülmez
    resolution: olcu({ baslangic: t.createdAt, hedef: cozumHedef, an: kapali ? t.resolvedAt : null, simdi, hedefSaat: cozumSaat, bitti: kapali && !gecerli(t.resolvedAt) }),
  };
}

/** Hedefe uyum: tamamlanan ve hedefi aşan açık talepler paydadadır; ölçülemeyen ve süresi işleyen girmez. */
export function uyumOrani(liste) {
  const s = { within: 0, approaching: 0, breached: 0, completedMet: 0, completedMissed: 0, unmeasured: 0 };
  for (const x of liste) {
    if (x.state === "completed") s[x.met ? "completedMet" : "completedMissed"] += 1;
    else s[x.state] += 1;
  }
  const payda = s.completedMet + s.completedMissed + s.breached;
  return { ...s, rate: payda ? Math.round((s.completedMet * 1000) / payda) / 10 : null, measured: payda };
}
