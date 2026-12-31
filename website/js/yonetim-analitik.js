/* =====================================================================
   BendeVar 2.0 — Yönetim: analitik ve kampanyalar (yonetim-analitik.js) · P11
   ---------------------------------------------------------------------
   #analitik (admin, marketing) · #pazarlama (marketing yazar, admin okur)
   Veri: GET /api/admin/analytics[?source=real|demo&start&end&channel],
   /analytics/rentals (ayrıntı, kişisiz), /analytics/quality (sentetik set),
   /campaigns, /campaigns/audience, POST/PATCH /campaigns[/:id].
   Sabit sayı yoktur: her gösterge ve grafik o anki kayıtlardan, aynı süzgeçle gelir.
   Grafikler: tek seri tek renk (marka yeşili); iki seride doğrulanmış çift
   (#08783B yeşil · #7A5CC8 mor; dataviz doğrulayıcısı, açık zemin: hepsi geçti).
   Renk tek başına bilgi taşımaz: lejant + doğrudan etiket + tablo görünümü.
   ===================================================================== */
(function () {
  "use strict";

  const BV = window.BV;
  const BVY = window.BVY;
  if (!BV || !BVY) return;
  const el = BV.el;
  const koy = BVY.koy;
  const $ = function (s) { return document.querySelector(s); };
  const SVG = "http://www.w3.org/2000/svg";
  const sayi = new Intl.NumberFormat("tr-TR");
  const ondalik = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });
  const kisaTL = new Intl.NumberFormat("tr-TR", { notation: "compact", maximumFractionDigits: 1 });
  const ayAd = new Intl.DateTimeFormat("tr-TR", { month: "short", timeZone: "UTC" });
  const ayUzun = new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric", timeZone: "UTC" });
  const ayTarih = function (m) { return new Date(m + "-01T00:00:00Z"); };
  const KANAL = { all: "Hepsi", web: "Web", app: "Uygulama", referral: "Tavsiye" };
  // Artınca kötü olan göstergeler (renk + ok + sözcük birlikte)
  const ARTIS_KOTU = { openTickets: true, avgResolutionHours: true };

  /* ---------- Biçimler ---------- */
  function deger(birim, v) {
    if (v === null || v === undefined) return "Hesaplanamaz";
    if (birim === "kurus") return BV.para(v);
    if (birim === "yuzde") return "%" + ondalik.format(v);
    if (birim === "saat") return ondalik.format(v) + " sa";
    return sayi.format(v);
  }
  const tlKisa = function (kurus) { return kisaTL.format(kurus / 100) + " TL"; };

  /* ---------- Gösterge kartları ---------- */
  function kpiKartlari(kpis, karsilastirma) {
    return el("ul", { class: "v2-kpi" }, ...kpis.map(function (k) {
      let fark = null;
      if (karsilastirma && k.value !== null && k.previous !== null) {
        const yon = k.change > 0 ? 1 : k.change < 0 ? -1 : 0;
        const iyi = yon === 0 ? "notr" : (yon > 0) !== Boolean(ARTIS_KOTU[k.code]) ? "iyi" : "kotu";
        const ok = yon > 0 ? "▲" : yon < 0 ? "▼" : "＝";
        const soz = yon > 0 ? "arttı" : yon < 0 ? "azaldı" : "değişmedi";
        const oran = k.changePct !== null ? " %" + ondalik.format(Math.abs(k.changePct)) : "";
        fark = el("p", { class: "v2-kpi__fark v2-kpi__fark--" + iyi },
          el("span", { "aria-hidden": "true" }, ok + " "), soz + oran,
          el("span", { class: "v2-kpi__once" }, " · önceki dönem " + deger(k.unit, k.previous)));
      } else if (karsilastirma && k.value !== null && k.previous === null) {
        fark = el("p", { class: "v2-kpi__fark v2-kpi__fark--notr" }, "Önceki dönemde hesaplanamaz");
      }
      return el("li", { class: "v2-kpi__kart" },
        el("p", { class: "v2-kpi__ad" }, k.label),
        el("p", { class: "v2-kpi__deger" + (k.value === null ? " v2-kpi__deger--yok" : "") }, deger(k.unit, k.value)),
        k.value === null ? el("p", { class: "v2-kpi__once" }, "Payda sıfır: bu dönemde hesaplanacak kayıt yok.") : null,
        fark);
    }));
  }

  /* ---------- İpucu (tooltip): değer önde, ad arkada; tablo görünümü her zaman var ---------- */
  function ipucu(kap) {
    const d = el("div", { class: "v2-grafik__ipucu", "aria-hidden": "true", hidden: true });
    kap.append(d);
    return {
      goster: function (x, y, satirlar) {
        koy(d, ...satirlar.map(function (s) {
          return el("p", null, s.renk ? el("span", { class: "v2-grafik__anahtar", style: "background:" + s.renk }) : null, el("strong", null, s.deger), s.ad ? " " + s.ad : "");
        }));
        d.hidden = false;
        const g = kap.clientWidth;
        const w = d.offsetWidth;
        d.style.left = Math.max(0, Math.min(g - w, x - w / 2)) + "px";
        d.style.top = Math.max(0, y - d.offsetHeight - 10) + "px";
      },
      gizle: function () { d.hidden = true; },
    };
  }

  /* ---------- Eksen: temiz adımlar ---------- */
  function adimlar(maks) {
    if (!(maks > 0)) return [0, 1];
    const ham = maks / 4;
    const us = Math.pow(10, Math.floor(Math.log10(ham)));
    const k = ham / us;
    const adim = (k <= 1 ? 1 : k <= 2 ? 2 : k <= 2.5 ? 2.5 : k <= 5 ? 5 : 10) * us;
    const t = [];
    for (let v = 0; v < maks + adim * 0.001; v += adim) t.push(Math.round(v * 1000) / 1000);
    if (t[t.length - 1] < maks) t.push(t[t.length - 1] + adim);
    return t;
  }
  const s = function (ad, oz) {
    const e = document.createElementNS(SVG, ad);
    Object.keys(oz || {}).forEach(function (k) { if (oz[k] !== null && oz[k] !== undefined) e.setAttribute(k, oz[k]); });
    return e;
  };
  const metinS = function (oz, m) { const t = s("text", oz); t.textContent = m; return t; };
  /** Taban kare, uç 4px yuvarlak sütun. */
  function sutunYolu(x, y, w, taban) {
    const h = taban - y;
    if (h <= 0) return "";
    const r = Math.min(4, w / 2, h);
    return "M" + x + "," + taban + "V" + (y + r) + "Q" + x + "," + y + " " + (x + r) + "," + y + "H" + (x + w - r) + "Q" + (x + w) + "," + y + " " + (x + w) + "," + (y + r) + "V" + taban + "Z";
  }

  /**
   * Aylık grafik (sütun, gruplu sütun ya da çizgi). seriler: [{ ad, renk, degerler[] }].
   * Her ayın bandı odaklanabilir ve tıklanabilir: ayrıntı listesini o aya daraltır.
   */
  function aylikGrafik(kap, o) {
    const W = Math.max(280, kap.clientWidth || 600);
    const H = 240;
    const n = o.aylar.length;
    const maks = Math.max.apply(null, o.seriler.map(function (x) { return Math.max.apply(null, x.degerler.concat([0])); }));
    const t = adimlar(maks);
    const ust = t[t.length - 1] || 1;
    const solY = Math.max.apply(null, t.map(function (v) { return o.eksen(v).length; })) * 7 + 12;
    const m = { u: 18, s: 12, a: 30, l: solY };
    const iw = W - m.l - m.s;
    const ih = H - m.u - m.a;
    const y = function (v) { return m.u + ih - (v / ust) * ih; };
    const bant = iw / Math.max(1, n);
    const svg = s("svg", { viewBox: "0 0 " + W + " " + H, width: W, height: H, class: "v2-grafik__svg", role: "img", "aria-label": o.baslik + ". Değerler aşağıdaki tabloda." });
    t.forEach(function (v) {
      svg.append(s("line", { x1: m.l, x2: W - m.s, y1: y(v), y2: y(v), class: v === 0 ? "v2-grafik__taban" : "v2-grafik__izgara" }));
      svg.append(metinS({ x: m.l - 8, y: y(v) + 4, "text-anchor": "end", class: "v2-grafik__eksen" }, o.eksen(v)));
    });
    const seyrek = n > 8 && bant < 44;
    o.aylar.forEach(function (a, i) {
      if (seyrek && i % 2 && i !== n - 1) return;
      const d = ayTarih(a);
      const etiket = ayAd.format(d) + (i === 0 || d.getUTCMonth() === 0 ? " " + d.getUTCFullYear() : "");
      svg.append(metinS({ x: m.l + bant * i + bant / 2, y: H - 10, "text-anchor": "middle", class: "v2-grafik__eksen" }, etiket));
    });
    const tip = o.tip;
    const ser = o.seriler.length;
    const kalin = tip === "cizgi" ? 0 : Math.min(24, (bant * 0.64 - 2 * (ser - 1)) / ser);
    const isaretler = [];
    if (tip === "cizgi") {
      const x0 = function (i) { return m.l + bant * i + bant / 2; };
      const v = o.seriler[0].degerler;
      if (n > 1) {
        const alan = "M" + x0(0) + "," + y(0) + v.map(function (d, i) { return "L" + x0(i) + "," + y(d); }).join("") + "L" + x0(n - 1) + "," + y(0) + "Z";
        svg.append(s("path", { d: alan, class: "v2-grafik__alan" }));
        svg.append(s("path", { d: v.map(function (d, i) { return (i ? "L" : "M") + x0(i) + "," + y(d); }).join(""), class: "v2-grafik__cizgi" }));
      }
      const son = n - 1;
      svg.append(s("circle", { cx: x0(son), cy: y(v[son]), r: 4, class: "v2-grafik__nokta" }));
      svg.append(metinS({ x: x0(son), y: y(v[son]) - 10, "text-anchor": n > 1 ? "end" : "middle", class: "v2-grafik__etiket" }, o.bicim(v[son])));
    } else {
      o.seriler.forEach(function (x, si) {
        x.degerler.forEach(function (d, i) {
          const bx = m.l + bant * i + (bant - (kalin * ser + 2 * (ser - 1))) / 2 + si * (kalin + 2);
          const yol = sutunYolu(bx, y(d), kalin, y(0));
          if (yol) svg.append(s("path", { d: yol, fill: x.renk, class: "v2-grafik__sutun" }));
          isaretler.push({ i: i, si: si, x: bx + kalin / 2, y: y(d), d: d });
        });
      });
      // Seçici doğrudan etiket: yalnız tek seride en yüksek ve son değer
      if (ser === 1) {
        const v = o.seriler[0].degerler;
        const enY = v.indexOf(Math.max.apply(null, v));
        [enY, n - 1].filter(function (i, k, a) { return a.indexOf(i) === k && v[i] > 0; }).forEach(function (i) {
          const im = isaretler[i];
          svg.append(metinS({ x: im.x, y: im.y - 6, "text-anchor": "middle", class: "v2-grafik__etiket" }, o.bicim(v[i])));
        });
      }
    }
    const kilavuz = s("line", { y1: m.u, y2: m.u + ih, class: "v2-grafik__kilavuz", visibility: "hidden" });
    svg.append(kilavuz);
    const sar = el("div", { class: "v2-grafik__alanlar" });
    sar.append(svg);
    const ip = ipucu(sar);
    o.aylar.forEach(function (a, i) {
      const satirlar = o.seriler.map(function (x) { return { renk: ser > 1 ? x.renk : null, deger: o.bicim(x.degerler[i]), ad: x.ad }; });
      const ad = ayUzun.format(ayTarih(a)) + ": " + satirlar.map(function (r) { return r.deger + " " + r.ad; }).join(", ");
      const hedef = s("rect", { x: m.l + bant * i, y: m.u, width: bant, height: ih, class: "v2-grafik__hedef", tabindex: 0, role: "button", "aria-label": ad + ". Bu ayın kiralamalarını listele." });
      const ac = function () {
        const cx = m.l + bant * i + bant / 2;
        if (tip === "cizgi") { kilavuz.setAttribute("x1", cx); kilavuz.setAttribute("x2", cx); kilavuz.setAttribute("visibility", "visible"); }
        hedef.classList.add("v2-grafik__hedef--etkin");
        const enUst = Math.min.apply(null, o.seriler.map(function (x) { return y(x.degerler[i]); }));
        ip.goster(cx * (sar.clientWidth / W), enUst * (sar.clientHeight / H), [{ deger: ayUzun.format(ayTarih(a)) }].concat(satirlar));
      };
      const kapa = function () { kilavuz.setAttribute("visibility", "hidden"); hedef.classList.remove("v2-grafik__hedef--etkin"); ip.gizle(); };
      hedef.addEventListener("pointerenter", ac);
      hedef.addEventListener("pointerleave", kapa);
      hedef.addEventListener("focus", ac);
      hedef.addEventListener("blur", kapa);
      hedef.addEventListener("click", function () { o.sec(a); });
      hedef.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); o.sec(a); } });
      svg.append(hedef);
    });
    return sar;
  }

  /** Yatay sıralı çubuklar (HTML): ad | çubuk + uçta tek sayı. Satır tıklanınca ayrıntı süzülür. */
  function yatayCubuk(satirlar, o) {
    const maks = Math.max.apply(null, satirlar.map(function (x) { return x.deger; }).concat([1]));
    const toplam = satirlar.reduce(function (t, x) { return t + x.deger; }, 0) || 1;
    return el("ul", { class: "v2-cubuklar" }, ...satirlar.map(function (x) {
      const oran = (x.deger / maks) * 100;
      return el("li", null, el("button", {
        class: "v2-cubuk", type: "button",
        "aria-label": x.ad + ": " + o.bicim(x.deger) + (o.pay ? ", toplamın %" + ondalik.format((x.deger / toplam) * 100) + "'i" : "") + ". Kiralamalarını listele.",
        onclick: function () { o.sec(x); },
      },
      el("span", { class: "v2-cubuk__ad" }, x.ad),
      el("span", { class: "v2-cubuk__iz" },
        el("span", { class: "v2-cubuk__dolgu", style: "--o:" + (x.deger > 0 ? Math.max(oran, 0.6) / 100 : 0) }),
        el("span", { class: "v2-cubuk__deger" }, o.bicim(x.deger)))));
    }));
  }

  function tabloGorunumu(etiket, basliklar, satirlar) {
    return el("details", { class: "v2-grafik__tablo" }, el("summary", null, "Tablo olarak göster"), BVY.tablo(etiket, basliklar, satirlar, "Veri yok."));
  }
  function sekil(baslik, alt, govde, tablo) {
    const id = "g-" + Math.random().toString(36).slice(2, 8);
    return el("figure", { class: "v2-grafik", "aria-labelledby": id },
      el("figcaption", null, el("h4", { id: id }, baslik), alt ? el("p", { class: "v2-alan__ipucu" }, alt) : null),
      govde, tablo);
  }

  /* =========================== Analitik bölümü =========================== */
  const form = $("[data-analitik-filtre]");
  const durum = $("[data-analitik-durum]");
  const kok = $("[data-analitik]");
  let son = null; // son yanıt (yeniden çizim için)
  const suzgec = { ay: null, kategori: null, ilan: null, ilanAd: null };
  let ayrintiSayfa = 1;

  function onAyarlar(kaynak, kapsam) {
    const bugun = BV.bugun();
    const liste = kaynak === "demo"
      ? [["Ekim 2026", "2026-10-01", "2026-10-31"], ["3. çeyrek", "2026-07-01", "2026-09-30"], ["Tüm kapsam (Oca–Eki)", kapsam.start, kapsam.end]]
      : [["Son 7 gün", BV.gunEkle(bugun, -6), bugun], ["Son 30 gün", BV.gunEkle(bugun, -29), bugun], ["Son 90 gün", BV.gunEkle(bugun, -89), bugun], ["Bu yıl", bugun.slice(0, 4) + "-01-01", bugun]];
    koy($("[data-on-ayarlar]"), ...liste.map(function (x) {
      const secili = form.elements.start.value === x[1] && form.elements.end.value === x[2];
      return el("button", { class: "v2-mini", type: "button", "aria-pressed": secili ? "true" : "false", onclick: function () {
        form.elements.start.value = x[1]; form.elements.end.value = x[2]; analitikYukle(true);
      } }, x[0]);
    }));
  }

  async function analitikYukle(suzgecSifirla) {
    if (suzgecSifirla) { suzgec.ay = suzgec.kategori = suzgec.ilan = suzgec.ilanAd = null; ayrintiSayfa = 1; }
    const v = BVY.formVeri(form);
    const h = {};
    if (v.start && v.end && v.end < v.start) h.end = "Bitiş başlangıçtan önce olamaz.";
    BV.alanHatalari(form, h);
    if (h.end) { BVY.yaz(durum, h.end, true); form.elements.end.focus(); return; }
    BVY.yukleniyor(kok, true);
    BVY.yaz(durum, "Hesaplanıyor…");
    try {
      const r = await BV.get("/api/admin/analytics" + BVY.sorgu(v));
      son = r;
      form.elements.start.value = r.period.start;
      form.elements.end.value = r.period.end;
      form.elements.start.min = form.elements.end.min = r.scope.start;
      form.elements.start.max = form.elements.end.max = r.scope.end;
      const kanal = form.elements.channel;
      const secKanal = r.period.channel;
      koy(kanal, ...r.channels.map(function (c) { return el("option", { value: c, selected: c === secKanal || null }, KANAL[c] || c); }));
      onAyarlar(r.source, r.scope);
      ciz(r);
      BVY.yaz(durum, "");
      ayrintiYukle();
      kaliteYukle(r.synthetic);
    } catch (hata) {
      const ilk = hata.fields ? BV.alanHatalari(form, hata.fields) : null;
      BVY.yaz(durum, hata.fields ? Object.values(hata.fields)[0] : hata.message, true);
      if (ilk) ilk.focus();
    }
    BVY.yukleniyor(kok, false);
  }

  function ciz(r) {
    const not = $("[data-sentetik]");
    not.hidden = !r.synthetic;
    if (r.synthetic) not.textContent = r.sourceLabel + ". Üretim kayıtlarıyla karışmaz: ayrı dosyadan, salt okunur açılır. Kişiler ve ilanlar gerçek değildir. " + r.commissionNote;
    const p = r.period;
    const once = r.previousPeriod;
    $("[data-donem-ozet]").textContent = (r.synthetic ? "" : r.sourceLabel + ". ") + "Dönem: " + BV.gun(p.start) + " – " + BV.gun(p.end) + " · Kanal: " + (KANAL[p.channel] || p.channel) +
      (once ? " · Karşılaştırma: " + BV.gun(once.start) + " – " + BV.gun(once.end) + " (aynı uzunlukta önceki dönem)" : " · Önceki dönem veri kapsamının dışında, karşılaştırma yok.") +
      (r.synthetic ? "" : " " + r.commissionNote) + " Net kiralama hacmi: " + BV.para(r.netVolumeKurus) + ".";
    koy($("[data-kpi]"), kpiKartlari(r.kpis, Boolean(r.previousPeriod)));
    koy($("[data-tanimlar]"), ...r.kpis.reduce(function (t, k) { t.push(el("dt", null, k.label), el("dd", null, k.description)); return t; }, []));
    grafikleriCiz(r);
  }

  function grafikleriCiz(r) {
    const kap = $("[data-grafikler]");
    const c = r.charts;
    const aylar = c.monthlyRevenue.map(function (x) { return x.month; });
    const bos = r.kpis.filter(function (k) { return k.code === "validRentals"; })[0].value === 0;
    const ayYaz = function (m) { return ayUzun.format(ayTarih(m)); };
    const tekAy = aylar.length === 1 ? el("p", { class: "v2-alan__ipucu" }, "Tek ay seçili; aylık eğilim için dönemi genişlet.") : null;
    const bosNot = el("div", { class: "v2-bos v2-bos--ince" }, el("p", null, "Bu dönemde geçerli kiralama yok. Dönemi genişlet ya da kaynağı değiştir."));
    // Kap önce boşaltılır ki ölçülen genişlik gerçek olsun
    koy(kap);
    const parcalar = [];
    // Gerçek bir grafik hücresinin iç genişliği ölçülür (ızgara 1 ya da 2 sütun olabilir)
    const olcu = el("div", { class: "v2-grafik__alanlar" });
    kap.append(el("figure", { class: "v2-grafik" }, olcu));
    const genislik = olcu.clientWidth;
    kap.replaceChildren();
    const olc = { clientWidth: genislik };

    parcalar.push(sekil("Aylık net platform geliri", "Geçerli kiralamaların komisyonu; depozito ve kira hacmi dahil değil.",
      bos ? bosNot.cloneNode(true) : el("div", null, tekAy, aylikGrafik(olc, {
        baslik: "Aylık net platform geliri", tip: "cizgi", aylar: aylar,
        seriler: [{ ad: "net gelir", renk: "var(--grafik-1)", degerler: c.monthlyRevenue.map(function (x) { return x.valueKurus; }) }],
        eksen: tlKisa, bicim: BV.para, sec: ayDaral,
      })),
      tabloGorunumu("Aylık net platform geliri", [{ ad: "Ay" }, { ad: "Net gelir", sayi: true }], c.monthlyRevenue.map(function (x) { return [ayYaz(x.month), BV.para(x.valueKurus)]; }))));

    parcalar.push(sekil("Aylık geçerli kiralama", "Tamamlanan, net tutarı sıfırdan büyük kiralamalar.",
      bos ? bosNot.cloneNode(true) : aylikGrafik(olc, {
        baslik: "Aylık geçerli kiralama", tip: "sutun", aylar: aylar,
        seriler: [{ ad: "kiralama", renk: "var(--grafik-1)", degerler: c.monthlyRentals.map(function (x) { return x.value; }) }],
        eksen: function (v) { return sayi.format(v); }, bicim: function (v) { return sayi.format(v); }, sec: ayDaral,
      }),
      tabloGorunumu("Aylık geçerli kiralama", [{ ad: "Ay" }, { ad: "Kiralama", sayi: true }], c.monthlyRentals.map(function (x) { return [ayYaz(x.month), sayi.format(x.value)]; }))));

    parcalar.push(sekil("Kategoriye göre net kiralama hacmi", "Kira tutarı, indirim ve kısmi iade düşülmüş; komisyon değil.",
      c.categoryVolume.length ? yatayCubuk(c.categoryVolume.map(function (x) { return { ad: x.category, deger: x.valueKurus, kod: x.category }; }), {
        bicim: tlKisa, pay: true, sec: function (x) { suzgec.kategori = x.kod; suzgec.ay = suzgec.ilan = suzgec.ilanAd = null; ayrintiSayfa = 1; ayrintiYukle(true); },
      }) : bosNot.cloneNode(true),
      tabloGorunumu("Kategoriye göre net kiralama hacmi", [{ ad: "Kategori" }, { ad: "Net hacim", sayi: true }], c.categoryVolume.map(function (x) { return [x.category, BV.para(x.valueKurus)]; }))));

    const lejant = el("ul", { class: "v2-lejant", "aria-label": "Seriler" },
      el("li", null, el("span", { class: "v2-lejant__isaret", style: "background:var(--grafik-1)" }), "Mevcut kiracı"),
      el("li", null, el("span", { class: "v2-lejant__isaret", style: "background:var(--grafik-2)" }), "Yeni kiracı (ilk geçerli kiralaması bu ayda)"));
    parcalar.push(sekil("Yeni ve mevcut kiracılar", "Her ay geçerli kiralaması olan benzersiz kiracılar.",
      bos ? bosNot.cloneNode(true) : el("div", null, lejant, aylikGrafik(olc, {
        baslik: "Aylık yeni ve mevcut kiracılar", tip: "sutun", aylar: aylar,
        seriler: [
          { ad: "mevcut", renk: "var(--grafik-1)", degerler: c.newVsExisting.map(function (x) { return x.existing; }) },
          { ad: "yeni", renk: "var(--grafik-2)", degerler: c.newVsExisting.map(function (x) { return x.new; }) },
        ],
        eksen: function (v) { return sayi.format(v); }, bicim: function (v) { return sayi.format(v); }, sec: ayDaral,
      })),
      tabloGorunumu("Aylık yeni ve mevcut kiracılar", [{ ad: "Ay" }, { ad: "Mevcut", sayi: true }, { ad: "Yeni", sayi: true }], c.newVsExisting.map(function (x) { return [ayYaz(x.month), sayi.format(x.existing), sayi.format(x.new)]; }))));

    parcalar.push(sekil("Komisyona göre ilk 5 ilan", "Dönemdeki geçerli kiralamalardan alınan komisyon.",
      c.topListings.length ? yatayCubuk(c.topListings.map(function (x) { return { ad: x.title, deger: x.commissionKurus, kod: x.listingId }; }), {
        bicim: BV.para, sec: function (x) { suzgec.ilan = x.kod; suzgec.ilanAd = x.ad; suzgec.ay = suzgec.kategori = null; ayrintiSayfa = 1; ayrintiYukle(true); },
      }) : bosNot.cloneNode(true),
      tabloGorunumu("Komisyona göre ilk 5 ilan", [{ ad: "İlan" }, { ad: "Komisyon", sayi: true }], c.topListings.map(function (x) { return [x.title + " (#" + x.listingId + ")", BV.para(x.commissionKurus)]; }))));
    kap.replaceChildren(...parcalar);
  }
  function ayDaral(a) { suzgec.ay = a; suzgec.kategori = suzgec.ilan = suzgec.ilanAd = null; ayrintiSayfa = 1; ayrintiYukle(true); }

  async function ayrintiYukle(odakla) {
    const kap = $("[data-liste='ayrinti']");
    const etiket = $("[data-ayrinti-suzgec]");
    const v = BVY.formVeri(form);
    const q = Object.assign({}, v, { page: ayrintiSayfa });
    if (suzgec.ay) q.month = suzgec.ay;
    if (suzgec.kategori) q.category = suzgec.kategori;
    if (suzgec.ilan) q.listing = suzgec.ilan;
    const aktif = suzgec.ay ? ayUzun.format(ayTarih(suzgec.ay)) : suzgec.kategori ? "Kategori: " + suzgec.kategori : suzgec.ilan ? "İlan: " + suzgec.ilanAd : null;
    koy(etiket, aktif ? el("span", { class: "v2-suzgec-cip" }, aktif, " ", el("button", { class: "v2-mini", type: "button", onclick: function () {
      suzgec.ay = suzgec.kategori = suzgec.ilan = suzgec.ilanAd = null; ayrintiSayfa = 1; ayrintiYukle(true);
    } }, "Süzgeci kaldır")) : null);
    BVY.yukleniyor(kap, true);
    try {
      const r = await BV.get("/api/admin/analytics/rentals" + BVY.sorgu(q));
      koy(kap, el("p", { class: "v2-alan__ipucu" }, sayi.format(r.totals.count) + " kiralama · net hacim " + BV.para(r.totals.netKurus) + " · komisyon " + BV.para(r.totals.commissionKurus)),
        BVY.tablo("Kiralama ayrıntısı, toplam " + r.total, [{ ad: "Kiralama" }, { ad: "Tamamlanma" }, { ad: "Kanal" }, { ad: "Kalemler" }, { ad: "Net", sayi: true }, { ad: "Komisyon", sayi: true }],
          r.rentals.map(function (x) {
            return [String(x.id), BV.gun(x.completedAt, true), KANAL[x.channel] || x.channel,
              x.items.map(function (i) { return i.title + " (" + i.category + ")"; }).join(", "), BV.para(x.netKurus), BV.para(x.commissionKurus)];
          }), "Bu süzgeçle kiralama yok."));
      BVY.sayfalar($("[data-sayfa='ayrinti']"), r, function (n) { ayrintiSayfa = n; ayrintiYukle(true); });
      if (odakla) $("#ayrinti-baslik").focus();
    } catch (h) { koy(kap, el("p", { class: "v2-durum v2-durum--hata" }, h.message)); }
    BVY.yukleniyor(kap, false);
  }

  let kaliteYuklendi = false;
  async function kaliteYukle(sentetik) {
    const bolum = $("[data-kalite]");
    bolum.hidden = !sentetik;
    if (!sentetik || kaliteYuklendi) return;
    try {
      const r = await BV.get("/api/admin/analytics/quality");
      kaliteYuklendi = true;
      const gecen = r.tests.filter(function (t) { return t.pass; }).length;
      $("[data-kalite-ozet]").textContent = r.tests.length + " testten " + gecen + " tanesi geçti. Seed " + r.meta.seed + ", kapsam " + BV.gun(r.meta.scopeStart) + " – " + BV.gun(r.meta.scopeEnd) + ". Aynı seed aynı içeriği üretir (içerik özeti " + r.meta.contentSha256.slice(0, 12) + "…).";
      koy($("[data-kalite-tablo]"), BVY.tablo("Veri kalitesi testleri", [{ ad: "Kod" }, { ad: "Kural" }, { ad: "Sonuç" }, { ad: "İncelenen", sayi: true }, { ad: "Hata", sayi: true }, { ad: "Not" }],
        r.tests.map(function (t) {
          return [t.code, t.name, el("span", { class: "v2-sonuc v2-sonuc--" + (t.pass ? "gecti" : "kaldi") }, el("span", { "aria-hidden": "true" }, t.pass ? "✓ " : "✗ "), t.pass ? "Geçti" : "Kaldı"),
            sayi.format(t.checked), sayi.format(t.errors), t.note || (t.samples.length ? "Örnek: " + t.samples.join(", ") : "—")];
        })));
    } catch (h) { koy($("[data-kalite-tablo]"), el("p", { class: "v2-durum v2-durum--hata" }, h.message)); }
  }

  form.addEventListener("submit", function (e) { e.preventDefault(); analitikYukle(true); });
  form.elements.source.addEventListener("change", function () {
    // Kaynak değişince dönem o kaynağın varsayılanına döner (gerçek: son 30 gün, demo: Ekim 2026)
    form.elements.start.value = ""; form.elements.end.value = ""; form.elements.channel.value = "all";
    kaliteYuklendi = false;
    analitikYukle(true);
  });
  form.elements.channel.addEventListener("change", function () { analitikYukle(true); });
  let boyutZaman = null;
  window.addEventListener("resize", function () {
    if (!son || $("#analitik").hidden) return;
    clearTimeout(boyutZaman);
    boyutZaman = setTimeout(function () { grafikleriCiz(son); }, 150);
  });
  BVY.bolum("analitik", { roller: ["admin", "marketing"], yukle: function () { analitikYukle(true); }, yenile: function () { if (son) grafikleriCiz(son); } });

  /** Genel bakış: gerçek kayıtlardan son 30 gün (karşılaştırmasız kısa görünüm). */
  BVY.genelGosterge = async function (kap) {
    BVY.yukleniyor(kap, true);
    try {
      const r = await BV.get("/api/admin/analytics");
      koy(kap, kpiKartlari(r.kpis, Boolean(r.previousPeriod)));
      $("[data-genel-gosterge-not]").textContent = "Gerçek kayıtlardan, " + BV.gun(r.period.start) + " – " + BV.gun(r.period.end) + ". Tanımlar ve grafikler Analitik bölümünde.";
    } catch (h) { koy(kap, el("p", { class: "v2-durum v2-durum--hata" }, h.message)); }
    BVY.yukleniyor(kap, false);
  };

  /* =========================== Kampanyalar =========================== */
  const KANAL_SECENEK = [{ deger: "email", ad: "E-posta (e-posta izni gerekir)" }, { deger: "sms", ad: "SMS (SMS izni gerekir)" }, { deger: "in_app", ad: "Uygulama içi" }];
  const GECIS = { draft: [["active", "Etkinleştir"], ["archived", "Arşivle"]], active: [["ended", "Bitir"], ["archived", "Arşivle"]], ended: [["archived", "Arşivle"]] };
  let segmentler = [];
  let duzenleyebilir = false;
  const kampForm = $("[data-filtre='pazarlama']");
  const kampKap = $("[data-liste='pazarlama']");

  const kitleMetni = function (a) {
    return a ? sayi.format(a.reachable) + " ulaşılabilir / " + sayi.format(a.segmentSize) + " kitlede" : "—";
  };
  async function kampanyaYukle() {
    BVY.yukleniyor(kampKap, true);
    try {
      const r = await BV.get("/api/admin/campaigns" + BVY.sorgu(BVY.formVeri(kampForm)));
      segmentler = r.segments;
      duzenleyebilir = r.canEdit;
      $("[data-kampanya-yeni]").hidden = !duzenleyebilir;
      $("[data-kampanya-rol]").textContent = duzenleyebilir
        ? "Kampanya oluşturup düzenleyebilirsin. Etkinleşen kampanyanın kanalı, kitlesi ve başlangıcı kilitlenir; arşivlenen kampanya değiştirilemez."
        : "Kampanyaları okuyabilirsin; değişikliği pazarlama ekibi yapar.";
      koy(kampKap, BVY.tablo("Kampanyalar, " + r.campaigns.length + " kayıt", [{ ad: "Kampanya" }, { ad: "Kanal" }, { ad: "Hedef kitle" }, { ad: "Dönem" }, { ad: "Durum" }, { ad: "Kitle" }, { ad: "Bütçe", sayi: true }],
        r.campaigns.map(function (c) {
          return [
            el("button", { class: "v2-bag-dugme", type: "button", onclick: function () { kampanyaAc(c); } }, c.name),
            c.channelLabel, c.segmentLabel, BV.gun(c.start, true) + " – " + BV.gun(c.end, true),
            BV.rozet(c.status === "active" ? "published" : c.status === "archived" ? "archived" : c.status === "ended" ? "completed" : "draft", c.statusLabel),
            kitleMetni(c.audience), BV.para(c.budgetKurus),
          ];
        }), duzenleyebilir ? "Bu görünümde kampanya yok. “Kampanya oluştur” ile başla." : "Bu görünümde kampanya yok."));
    } catch (h) { koy(kampKap, el("p", { class: "v2-durum v2-durum--hata" }, h.message)); }
    BVY.yukleniyor(kampKap, false);
  }
  kampForm.addEventListener("submit", function (e) { e.preventDefault(); kampanyaYukle(); });
  kampForm.querySelector("select").addEventListener("change", kampanyaYukle);

  function kampanyaDogrula(v) {
    const h = {};
    if ((v.name || "").length < 3) h.name = "Ad en az 3 karakter olmalı.";
    if ("start" in v || "end" in v) {
      if (!v.start) h.start = "Başlangıç tarihini seç.";
      if (!v.end) h.end = "Bitiş tarihini seç.";
      if (v.start && v.end && v.end < v.start) h.end = "Bitiş başlangıçtan önce olamaz.";
    }
    if (v.budget) { const k = BV.kurusOku(v.budget); if (k === null || Number.isNaN(k)) h.budget = "Bütçeyi sayı olarak yaz (örneğin 1.500)."; }
    return h;
  }
  const govde = function (v) {
    const b = {};
    ["name", "channel", "segment", "start", "end", "note"].forEach(function (k) { if (v[k] !== undefined) b[k] = v[k]; });
    if (v.budget !== undefined) b.budgetKurus = BV.kurusOku(v.budget) || 0;
    return b;
  };
  function kitleOnizleme(form) {
    const p = el("p", { class: "v2-alan__ipucu", "aria-live": "polite" });
    const guncelle = async function () {
      const sg = form.elements.segment.value;
      const kn = form.elements.channel.value;
      try {
        const a = (await BV.get("/api/admin/campaigns/audience?segment=" + sg + "&channel=" + kn)).audience;
        p.textContent = "Tahmini kitle: " + kitleMetni(a) + " (izin vermeyen ve askıdaki hesaplar sayılmaz).";
      } catch (h) { p.textContent = h.message; }
    };
    form.elements.segment.addEventListener("change", guncelle);
    form.elements.channel.addEventListener("change", guncelle);
    guncelle();
    return p;
  }
  function alanlar(c) {
    const kilit = c && c.status !== "draft";
    return [
      { ad: "name", etiket: "Kampanya adı", en: 120, deger: c ? c.name : "" },
      { ad: "channel", etiket: "Kanal", tur: "select", kilitli: kilit, secenekler: KANAL_SECENEK.map(function (k) { return { deger: k.deger, ad: k.ad, secili: c && c.channel === k.deger }; }) },
      { ad: "segment", etiket: "Hedef kitle", tur: "select", kilitli: kilit, secenekler: segmentler.map(function (x) { return { deger: x.code, ad: x.label, secili: c && c.segment === x.code }; }) },
      { ad: "start", etiket: "Başlangıç", tur: "date", kilitli: kilit, deger: c ? c.start : BV.gunEkle(BV.bugun(), 1) },
      { ad: "end", etiket: "Bitiş", tur: "date", deger: c ? c.end : BV.gunEkle(BV.bugun(), 14) },
      { ad: "budget", etiket: "Bütçe (TL)", inputmode: "decimal", en: 14, deger: c ? BV.kurusYaz(c.budgetKurus) : "0", ipucu: "Plan tutarı; bu sürümde harcama yapılmaz." },
      { ad: "note", etiket: "Not", tur: "textarea", en: 500, deger: c && c.note ? c.note : "", ipucu: "Ekip içi; kişisel veri yazma." },
    ];
  }
  $("[data-kampanya-yeni]").addEventListener("click", function () {
    BVY.detayKapaninca = kampanyaYukle;
    BVY.detay("Kampanya oluştur", async function () {
      const f = BVY.form({
        alanlar: alanlar(null), dugme: "Taslak olarak kaydet", basari: "Kampanya taslağı kaydedildi.",
        dogrula: kampanyaDogrula,
        // Kayıttan sonra pencere yeni kampanyanın ayrıntısına geçer; sonuç pencerenin durum satırına yazılır
        gonder: async function (v) { const r = await BV.post("/api/admin/campaigns", govde(v)); await kampanyaAc(r.campaign); return "Kampanya taslağı kaydedildi. Gönderim yapılmadı."; },
      });
      f.insertBefore(kitleOnizleme(f), f.querySelector(".v2-kira__eylemler"));
      return [el("p", { class: "v2-alan__ipucu" }, "Kampanya taslak başlar. Gönderim sağlayıcısı olmadığı için hiçbir mesaj gönderilmez."), f];
    });
  });

  function kampanyaAc(c0) {
    BVY.detayKapaninca = kampanyaYukle;
    return BVY.detay(c0.name, async function () {
      const liste = (await BV.get("/api/admin/campaigns?status=" + c0.status)).campaigns;
      const c = liste.filter(function (x) { return x.id === c0.id; })[0] || c0;
      $("[data-detay-baslik]").textContent = c.name;
      const parcalar = [dl2([
        ["Durum", c.statusLabel], ["Kanal", c.channelLabel], ["Gereken izin", c.consentPurpose === "none" ? "Yok (uygulama içi)" : c.consentPurpose === "marketing_email" ? "E-posta ile kampanya" : "SMS ile kampanya"],
        ["Hedef kitle", c.segmentLabel], ["Kitle", kitleMetni(c.audience)], ["Dönem", BV.gun(c.start) + " – " + BV.gun(c.end)], ["Bütçe", BV.para(c.budgetKurus)],
        ["Oluşturan", c.createdBy || "—"], ["Not", c.note || "—"], c.archivedAt ? ["Arşiv", BV.gun(c.archivedAt)] : null,
      ])];
      if (duzenleyebilir && c.status !== "archived") {
        parcalar.push(BVY.form({
          baslik: "Düzenle", alanlar: alanlar(c), dugme: "Değişiklikleri kaydet", basari: "Kampanya güncellendi.",
          dogrula: kampanyaDogrula,
          gonder: async function (v) { await BV.patch("/api/admin/campaigns/" + c.id, govde(v)); await BVY.detayYenile(); },
        }));
        parcalar.push(el("div", { class: "v2-kira__eylemler" }, ...(GECIS[c.status] || []).map(function (g) {
          return el("button", { class: g[0] === "archived" ? "v2-mini v2-mini--tehlike" : "v2-mini", type: "button", onclick: async function (e) {
            e.currentTarget.disabled = true;
            try {
              await BV.patch("/api/admin/campaigns/" + c.id, { status: g[0] });
              c0.status = g[0];
              await BVY.detayYenile();
              BVY.durumDuyur(g[0] === "archived" ? "Kampanya arşivlendi; artık değiştirilemez." : "Durum değişti: " + g[1].toLocaleLowerCase("tr-TR") + ".");
            } catch (h) { BVY.durumDuyur(h.message, true); e.currentTarget.disabled = false; }
          } }, g[1]);
        })));
      } else if (c.status === "archived") {
        parcalar.push(el("p", { class: "v2-alan__ipucu" }, "Arşivlenen kampanya değiştirilemez ve silinmez."));
      }
      return parcalar;
    });
  }
  function dl2(ciftler) {
    return el("dl", { class: "v2-ozet-liste" }, ...ciftler.filter(Boolean).reduce(function (t, c) { t.push(el("dt", null, c[0]), el("dd", null, c[1])); return t; }, []));
  }
  BVY.bolum("pazarlama", { roller: ["admin", "marketing"], yukle: kampanyaYukle, yenile: kampanyaYukle });
})();
