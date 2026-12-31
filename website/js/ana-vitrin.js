/* BendeVar — Bugün müsait (ana-vitrin.js)
   Veri /api/vitrin/bugun'dan gelir: takvim, kapalı günler, süren kiralamalar ve en az gün kuralı sunucuda hesaplanır.
   Uygun ilan yoksa ya da yanıt gelmezse bölüm hiç görünmez. */
(function () {
  "use strict";
  const bolum = document.querySelector("[data-vitrin]");
  if (!bolum) return;
  const TL = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2, trailingZeroDisplay: "stripIfInteger" });
  const PUAN = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const tarih = (g) => new Date(g + "T12:00:00Z");
  const bicim = (o) => { const f = new Intl.DateTimeFormat("tr-TR", { timeZone: "UTC", ...o }); return (g) => f.format(tarih(g)); };
  const gunAy = bicim({ day: "numeric", month: "long" }), haftaGunu = bicim({ weekday: "short" }), gunNo = bicim({ day: "numeric" });
  const el = (ad, sinif, metin) => { const n = document.createElement(ad); if (sinif) n.className = sinif; if (metin) n.textContent = metin; return n; };
  const ertesi = (g, n) => { const t = tarih(g); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

  function boslukYaz(x) {
    if (!x.freeUntil) return "Bugünden itibaren boş";
    const ay = Number(x.freeUntil.slice(5, 7));
    return gunAy(x.freeUntil) + (ay === 9 || ay === 10 ? "’e" : "’a") + " kadar boş";
  }
  /** Yalnız kayıtlarda olan güven bilgisi; yoksa hiçbir şey yazılmaz. */
  function guvenYaz(x) {
    const s = x.owner;
    if (x.rating.count) return PUAN.format(x.rating.average) + " puan, " + x.rating.count + " değerlendirme";
    if (s.rating.count) return "sahibi " + PUAN.format(s.rating.average) + " puanlı";
    if (s.emailVerified) return "sahibinin e-postası doğrulanmış";
    return "";
  }
  function kart(x, sira) {
    const li = el("li"), a = el("a", "v2-vitrin__bag"), img = el("img"), metin = el("span", "v2-vitrin__metin");
    a.href = "ilan.html?id=" + x.id;
    img.src = sira === 0 ? x.image.src.replace(/\?boyut=kucuk$/, "") : x.image.src;
    img.alt = ""; img.width = x.image.width || 720; img.height = x.image.height || 540; img.decoding = "async"; img.loading = "lazy";
    const fiyat = el("span", "v2-vitrin__fiyat", TL.format(x.dailyPriceKurus / 100) + " TL");
    fiyat.append(el("small", "", " / gün"));
    const takvim = el("span", "v2-vitrin__takvim"), hafta = el("span", "v2-vitrin__hafta");
    hafta.setAttribute("aria-hidden", "true"); // aynı bilgi yanındaki cümlede
    x.week.forEach((g, i) => { const c = el("span"); if (!g.free) c.setAttribute("data-dolu", ""); c.append(el("small", "", i === 0 ? "Bugün" : haftaGunu(g.date) + " " + gunNo(g.date))); hafta.append(c); });
    takvim.append(hafta, el("span", "", boslukYaz(x)));
    const yer = [x.areaLabel, x.owner.firstName, guvenYaz(x)].filter(Boolean).join(" · ");
    metin.append(el("span", "v2-vitrin__ad", x.title), fiyat, el("span", "v2-vitrin__yer", yer), takvim);
    a.append(img, metin);
    li.append(a);
    return li;
  }
  (async function () {
    try {
      const y = await fetch("/api/vitrin/bugun", { headers: { accept: "application/json" } });
      if (!y.ok) return;
      const v = await y.json();
      if (!v.items.length) return;
      bolum.querySelector("ul").replaceChildren(...v.items.map(kart));
      bolum.querySelector("[data-vitrin-sayi]").textContent = v.total + " eşya bugün teslim alınabilir.";
      bolum.querySelector("[data-vitrin-hepsi]").href = "urunler.html?alis=" + v.today + "&iade=" + ertesi(v.today, 1);
      bolum.hidden = false;
    } catch (e) { /* bölüm gizli kalır */ } finally { bolum.setAttribute("data-bitti", ""); }
  })();
})();
