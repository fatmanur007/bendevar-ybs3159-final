/* =====================================================================
   CRM canlı güncelleme, tarayıcı tarafı (crm-canli.js) — iki CRM ekranının ortak katmanı (window.BVCanli)
   ---------------------------------------------------------------------
   Sunucu yalnız "hangi konu değişti" der; ekran kendi konusu değiştiyse verisini uçlardan yeniden ister.
   Tarayıcıda hiçbir sayaç elle artırılmaz.
     bağlantı   Önce SSE (/api/crm/stream). İlk olay 4 saniyede gelmezse (akışı biriktiren tünel) ya da akış
                kurulamazsa, değişiklik olana kadar bekleyen isteğe (/api/crm/changes?wait=1) geçilir.
     nabız      Sunucu akışta 15 saniyede bir işaret yollar. 40 saniye hiçbir şey gelmezse bağlantı ölü sayılır, yeniden kurulur.
     ağ         Bilgisayar internetten düşerse yazı hemen değişir; ağ gelince beklemeden bağlanılır.
     tekrar     Aynı damga ikinci kez gelirse (yeniden bağlanma, iki yoldan gelen haber) işlenmez.
     gizli      Sekme gizliyken bağlantı kapanır; geri gelince damga karşılaştırılır, kaçan değişiklik alınır.
     vurgu      Yenilemeden önce ve sonra kart değerleri karşılaştırılır; yalnız değişen kart kısa süre işaretlenir.
   ===================================================================== */
(() => {
  "use strict";
  const ILK_OLAY_MS = 4000;
  const SESSIZLIK_MS = 40000;
  const az = matchMedia("(prefers-reduced-motion: reduce)");
  const saat = new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Europe/Istanbul" });
  const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

  /**
   * degisti(konular): değişen konu adları. oturumYok(): oturum kapandı.
   * Dönen nesne: guncellendi() ekrandaki veri şimdi tazelendi; durum("yenileniyor"|"hata") başlıktaki yazı.
   */
  function basla({ kap, degisti, oturumYok }) {
    const nokta = document.createElement("i");
    const yazi = document.createElement("span");
    nokta.setAttribute("aria-hidden", "true");
    kap.classList.add("canli");
    kap.replaceChildren(nokta, yazi);
    let konular = null, damga = null, kaynak = null, tur = 0, sseYok = false, son = null, baglanti = "baglaniyor", is = null;

    function yaz() {
      kap.dataset.durum = is ?? baglanti;
      const an = son ? saat.format(son) : null;
      yazi.textContent = is === "yenileniyor" ? "Güncelleniyor…"
        : is === "hata" ? "Güncellenemedi" + (an ? `, veriler ${an}` : "")
          : baglanti === "kopuk" ? "Bağlantı kesildi" + (an ? `, veriler ${an}` : "")
            : an ? `Son güncelleme ${an}` : "Bağlanıyor…";
      kap.title = is === "hata" ? "Yeni veriler alınamadı. Yenile düğmesiyle ya da sonraki değişiklikte yeniden denenir."
        : baglanti === "kopuk" ? "Sunucuya ulaşılamıyor; kendiliğinden yeniden denenir. Ekrandaki veriler son alınanlardır."
          : "Yeni kayıt ve değişiklikler kendiliğinden gelir.";
    }
    function geldi(d) {
      if (baglanti !== "canli") { baglanti = "canli"; yaz(); }
      if (d.stamp === damga) return;
      const once = konular;
      konular = d.topics;
      damga = d.stamp;
      if (!once) return;
      const fark = Object.keys(konular).filter((k) => konular[k] !== once[k]);
      if (fark.length) degisti(fark);
    }
    const koptu = () => { if (baglanti !== "kopuk") { baglanti = "kopuk"; yaz(); } };

    async function uzunIstek(no) {
      let hata = 0;
      while (no === tur) {
        try {
          const y = await fetch("/api/crm/changes" + (damga ? "?wait=1&since=" + encodeURIComponent(damga) : ""), { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(40000) });
          if (no !== tur) return;
          if (y.status === 401 || y.status === 403) return bitir();
          if (!y.ok) throw new Error(String(y.status));
          geldi(await y.json());
          hata = 0;
        } catch {
          if (no !== tur) return;
          hata += 1;
          if (hata > 1) koptu();
          await bekle(Math.min(20000, 1500 * 2 ** hata));
        }
      }
    }
    function sse(no) {
      const e = (kaynak = new EventSource("/api/crm/stream"));
      let geldiMi = false, sonHaber = Date.now();
      const bekci = setInterval(() => { if (no !== tur) clearInterval(bekci); else if (geldiMi && Date.now() - sonHaber > SESSIZLIK_MS) { koptu(); ac(); } }, 5000);
      e.addEventListener("nabiz", () => { if (no !== tur) return; sonHaber = Date.now(); if (baglanti === "kopuk") { baglanti = "canli"; yaz(); } });
      const birak = () => { if (no !== tur) return; e.close(); sseYok = true; uzunIstek(no); };
      const z = setTimeout(() => { if (!geldiMi) birak(); }, ILK_OLAY_MS);
      e.addEventListener("durum", (o) => { if (no !== tur) return; geldiMi = true; sonHaber = Date.now(); clearTimeout(z); geldi(JSON.parse(o.data)); });
      e.addEventListener("error", () => {
        if (no !== tur) return;
        // CLOSED: sunucu akışı vermedi (oturum, sınır); nedeni bekleyen istek bulur. CONNECTING: tarayıcı kendisi yeniden bağlanıyor.
        if (e.readyState === EventSource.CLOSED) { clearTimeout(z); birak(); } else setTimeout(() => { if (no === tur && e.readyState !== EventSource.OPEN) koptu(); }, 5000);
      });
      e.addEventListener("open", () => { if (no === tur && konular && baglanti === "kopuk") { baglanti = "canli"; yaz(); } });
    }
    function ac() {
      kes();
      const no = tur;
      // Başlangıç damgası hemen alınır: akış beklenirken olan değişiklik de fark edilir
      if (!konular) fetch("/api/crm/changes", { credentials: "same-origin", cache: "no-store" }).then((y) => (y.ok ? y.json() : null)).then((d) => { if (d && no === tur && !konular) geldi(d); }).catch(() => {});
      if (sseYok || !("EventSource" in window)) uzunIstek(no); else sse(no);
    }
    function kes() { tur += 1; kaynak?.close(); kaynak = null; }
    const agGitti = () => { kes(); koptu(); };
    const agGeldi = () => { if (!document.hidden) ac(); };
    function bitir() { kes(); document.removeEventListener("visibilitychange", gorunum); removeEventListener("offline", agGitti); removeEventListener("online", agGeldi); oturumYok(); }
    function gorunum() { if (document.hidden) kes(); else ac(); }
    document.addEventListener("visibilitychange", gorunum);
    addEventListener("offline", agGitti);
    addEventListener("online", agGeldi);
    addEventListener("pagehide", kes);
    addEventListener("pageshow", (o) => { if (o.persisted && !document.hidden) ac(); });
    yaz();
    if (!document.hidden) ac();
    return {
      guncellendi() { son = new Date(); is = null; yaz(); },
      durum(d) { is = d; yaz(); },
      kes,
    };
  }

  /* ---------- Değişen kartın vurgusu ---------- */
  const KARTLAR = [[".kpi", ".kpi__ad", ".kpi__deger"], [".sayac", "span", "strong"], [".ln-stat", ".dk-line", ":scope > strong"], [".sm-kutu", "span", "strong"], [".sm-is", "span", "strong"], [".dk-metric", ".dk-line", ".dk-line + .dk-line strong"], [".dk-now", "span", "strong"]];
  function oku(kok) {
    const m = new Map();
    for (const [k, ad, deger] of KARTLAR) for (const e of kok.querySelectorAll(k)) {
      const d = e.querySelector(deger);
      const a = (e.querySelector(ad)?.textContent ?? "").trim();
      if (!d || !a) continue;
      let anahtar = k + "|" + a;
      for (let i = 2; m.has(anahtar); i += 1) anahtar = k + "|" + a + "|" + i;
      m.set(anahtar, { e, d, metin: d.textContent });
    }
    return m;
  }
  const PARCA = /^([^\d-]*)(-?[\d.]+(?:,\d+)?)(\D*)$/;
  const sayi = (s) => Number(s.replaceAll(".", "").replace(",", "."));
  function say(d, once, sonra) {
    const a = PARCA.exec(once), b = PARCA.exec(sonra);
    if (az.matches || !a || !b || a[1] !== b[1] || a[3] !== b[3]) return;
    const [x, y] = [sayi(a[2]), sayi(b[2])];
    const basamak = (b[2].split(",")[1] ?? "").length;
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(y - x) < 2) return; // tek adımda sayılacak ara değer yok
    const b0 = performance.now();
    const adim = (t) => {
      if (!d.isConnected) return;
      const o = Math.min(1, (t - b0) / 450);
      d.textContent = o === 1 ? sonra : b[1] + (x + (y - x) * (1 - (1 - o) ** 3)).toLocaleString("tr-TR", { minimumFractionDigits: basamak, maximumFractionDigits: basamak }) + b[3];
      if (o < 1) requestAnimationFrame(adim);
    };
    requestAnimationFrame(adim);
  }
  /** once: yenilemeden önceki oku(kok). Değişen kart sayısını döndürür. */
  function vurgula(kok, once) {
    let n = 0;
    for (const [k, y] of oku(kok)) {
      const x = once.get(k);
      if (!x || x.metin === y.metin) continue;
      n += 1;
      say(y.d, x.metin, y.metin);
      y.e.classList.add("canli-degisti");
      setTimeout(() => y.e.classList.remove("canli-degisti"), 1800);
    }
    return n;
  }

  /** Hangi bölüm hangi konulara bağlı: konu değişmediyse bölüm yenilenmez. Listede olmayan bölüm her konuda yenilenir. */
  const BAGLI = {
    musteriler: ["customers", "rentals", "listings", "support"], kiralamalar: ["rentals", "customers", "listings"], ilanlar: ["listings", "rentals", "customers"], parcalar: ["listings", "rentals"], iadeler: ["finance", "rentals"], talep: ["rentals", "listings"],
    hizmet: ["support", "customers", "rentals", "tasks"], takvim: ["rentals", "listings", "support", "campaigns"], gorevler: ["tasks", "rentals", "listings", "support", "customers"],
    finans: ["finance", "rentals"], analitik: ["rentals", "customers", "support", "campaigns"], pazarlama: ["campaigns", "customers", "rentals"], segmentler: ["customers", "rentals"], firsatlar: ["rentals", "listings", "tasks"],
    genel: ["customers", "rentals", "listings", "support", "finance", "campaigns", "tasks"], denetim: ["customers", "rentals", "listings", "support", "finance", "campaigns", "tasks"],
    asistan: [], // açık konuşma kendiliğinden yeniden çizilmez
  };
  const ilgili = (bolum, konular) => !BAGLI[bolum] || konular.some((k) => BAGLI[bolum].includes(k));
  window.BVCanli = { basla, oku, vurgula, ilgili };
})();
