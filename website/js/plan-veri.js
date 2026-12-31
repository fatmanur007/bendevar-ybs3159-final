/* BendeVar — Plan verisi (plan-veri.js): ana sayfadaki plan ile Keşfet'teki "Planındaki ilanlar" aynı kaydı ve aynı
   ilan yanıtını kullanır. Kayıtta yalnız ilan numaraları ve günler durur; ad, fotoğraf, ücret ve boş günler her
   sayfada /api/listings/:id'den okunur. Hiçbir ilan burada başka bir ilanla değiştirilmez. */
window.BVPlan = (function () {
  "use strict";
  const ANAHTAR = "bendevar-plan";
  const TL = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2, trailingZeroDisplay: "stripIfInteger" });
  const bellek = new Map(); // ilan numarası → söz
  function oku() { try { const v = JSON.parse(sessionStorage.getItem(ANAHTAR) || "null"); return v && typeof v === "object" ? v : null; } catch (e) { return null; } }
  function yaz(v) { try { sessionStorage.setItem(ANAHTAR, JSON.stringify(v)); } catch (e) { /* özel mod: plan yalnız açık sayfada kalır */ } }
  /** { durum: "var", ilan } | { durum: "kapali" } (yayından kalkmış) | { durum: "hata" } (ulaşılamadı; saklanmaz, yeniden denenebilir) */
  function ilan(id) {
    if (!bellek.has(id)) {
      const soz = (async () => {
        const iptal = new AbortController(), sure = setTimeout(() => iptal.abort(), 12000);
        try {
          const y = await fetch("/api/listings/" + id, { headers: { accept: "application/json" }, signal: iptal.signal });
          if (y.status === 404 || y.status === 410) return { durum: "kapali" };
          if (!y.ok) throw new Error(String(y.status));
          const v = await y.json(), l = v.listing;
          return { durum: "var", ilan: { id: l.id, title: l.title, dailyPriceKurus: l.dailyPriceKurus, area: l.area, category: l.category, image: l.images[0] || null, minDays: l.minDays, maxDays: l.maxDays, dolu: v.calendar.unavailable, son: v.calendar.to } };
        } catch (e) { bellek.delete(id); return { durum: "hata" }; } finally { clearTimeout(sure); }
      })();
      bellek.set(id, soz);
    }
    return bellek.get(id);
  }
  const gunSayisi = (alis, iade) => (alis && iade ? Math.round((Date.parse(iade) - Date.parse(alis)) / 864e5) : 0);
  /** Günler seçilmediyse ya da ilan o günlerde boşsa "" döner; değilse nedenini yazar. */
  function engel(x, alis, iade) {
    const g = gunSayisi(alis, iade);
    if (g < 1) return "";
    if (g < x.minDays) return "En az " + x.minDays + " gün kiralanır.";
    if (g > x.maxDays) return "En çok " + x.maxDays + " gün kiralanır.";
    return iade > x.son || x.dolu.some((d) => d.start < iade && d.end > alis) ? "Seçtiğin günlerde dolu." : "";
  }
  return { ANAHTAR, oku, yaz, ilan, engel, gunSayisi, tl: (kurus) => TL.format(kurus / 100) + " TL", temizle: () => bellek.clear() };
})();
