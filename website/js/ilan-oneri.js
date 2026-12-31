/* =====================================================================
   İlan verme › ücret ve depozito önerisi (js/ilan-oneri.js) · 2026-12-25
   Hesap sunucudadır (backend/lib/oneri.js). Kutulara yalnız kişi "Kullan" derse yazılır.
   ===================================================================== */
(function () {
  "use strict";
  const BV = window.BV, el = BV.el;
  const KONDISYON = { new: "Yeni", like_new: "Yeni gibi", good: "İyi", fair: "Orta" };

  /** o: { iste(govde) → Promise, yaz(alan, kurus) } */
  function kur(ucretKap, depozitoKap, o) {
    let no = 0;
    const secenekler = function (ad, liste, alan, ek) {
      return el("ul", { class: "v2-oneri__secenek", "aria-label": ad }, ...liste.map(function (x) {
        return el("li", null, el("h4", null, x.label), el("p", { class: "v2-oneri__tutar" }, BV.para(x[alan]) + ek), el("p", null, x.hint),
          el("button", { class: "v2-mini", type: "button", "aria-label": x.label + ", " + BV.para(x[alan]) + ek + " kullan", onclick: function () { o.yaz(alan, x[alan]); } }, "Kullan"));
      }));
    };
    const bilgi = function (ciftler) { return el("dl", { class: "v2-oneri__bilgi" }, ...ciftler.filter(Boolean).map(function (c) { return el("div", null, el("dt", null, c[0]), el("dd", null, c[1])); })); };
    const neden = function (baslik, liste, ek) { return el("details", null, el("summary", null, baslik), liste.length ? el("ul", null, ...liste.map(function (x) { return el("li", null, x); })) : null, ek || null); };

    function ucretCiz(p) {
      const benzer = p.similar.length ? el("ul", { class: "v2-oneri__benzer" }, ...p.similar.map(function (x) {
        return el("li", null, el("a", { href: "ilan.html?id=" + x.id, target: "_blank", rel: "noopener" }, x.title), ", " + (KONDISYON[x.condition] || "").toLocaleLowerCase("tr") + " durumda, " + BV.para(x.dailyPriceKurus));
      })) : null;
      const veri = bilgi([
        p.range ? ["Benzer ilan aralığı", p.range.minKurus === p.range.maxKurus ? BV.para(p.range.minKurus) : BV.para(p.range.minKurus) + " – " + BV.para(p.range.maxKurus)] : null,
        p.categoryRange ? ["Kategorideki " + p.categoryRange.count + " ilan (farklı eşyalar)", BV.para(p.categoryRange.minKurus) + " – " + BV.para(p.categoryRange.maxKurus)] : null,
        ["Veri yeterliliği", p.sufficiency],
        p.confidence ? ["Güven düzeyi", p.confidence.label] : null,
        ["Gerçekleşmiş kiralamalar", p.realised ? "Son 1 yılda " + p.realised.count + " kiralama, ortada " + BV.para(p.realised.medianKurus) + " / gün" : "Sonuç çıkaracak kadar kayıt yok"],
        [p.demand && p.demand.area ? p.demand.area + " talebi" : "Kategorideki talep", p.demand ? "Bu kategoride son 1 yılda " + p.demand.requests + " talep" : "Sonuç çıkaracak kadar kayıt yok"],
      ]);
      ucretKap.replaceChildren(...[
        el("h3", null, "Günlük ücret önerisi"),
        p.options.length ? secenekler("Günlük ücret seçenekleri", p.options, "dailyPriceKurus", " / gün")
          : el("p", null, "Karşılaştırabileceğimiz yeterli ilan yok, bu yüzden ücret önermiyoruz. Günlük ücreti sen belirle."),
        veri,
        p.reasons.length || benzer ? neden(p.options.length ? "Nasıl hesaplandı?" : "Bulduğumuz benzer ilanlar", p.reasons, benzer) : null,
        p.options.length ? el("p", { class: "v2-alan__ipucu" }, "Öneri kiralanma garantisi vermez. Son kararı sen verirsin.") : null,
      ].filter(Boolean));
      ucretKap.hidden = false;
    }
    function depozitoCiz(d) {
      depozitoKap.replaceChildren(...[
        el("h3", null, "Depozito önerisi"),
        d.options.length ? secenekler("Depozito seçenekleri", d.options, "depositKurus", "")
          : el("p", null, "Öneri için yukarıya eşyanın güncel değerini yaz."),
        d.damage ? bilgi([["Bu kategorideki kayıtlar", "Son 1 yılda biten " + d.damage.completed + " kiralamanın " + (d.damage.reported ? d.damage.reported + " tanesinde" : "hiçbirinde") + " sorun bildiril" + (d.damage.reported ? "di" : "medi")]]) : null,
        d.reasons.length ? neden("Neye göre?", d.reasons) : null,
        el("p", { class: "v2-alan__ipucu" }, "Depozito kazancın değildir ve komisyona girmez. Kiracının kartında bloke edilir, sorun yoksa iadeden 48 saat sonra kaldırılır. Kesinti yalnız kiracı kabul ederse ya da BendeVar ekibi karar verirse yapılır. ",
          el("a", { href: "guven.html#hasar", target: "_blank", rel: "noopener" }, "Depozito kuralları")),
      ].filter(Boolean));
      depozitoKap.hidden = false;
    }

    async function yenile(govde) {
      const bu = ++no;
      try {
        const r = await o.iste(govde);
        if (bu !== no) return;
        ucretCiz(r.price);
        depozitoCiz(r.deposit);
      } catch (e) { if (bu === no) { ucretKap.hidden = true; depozitoKap.hidden = true; } /* öneri isteğe bağlıdır, ilan vermeyi durdurmaz */ }
    }
    return { yenile: yenile };
  }

  /** Ayda kaç gün kiralanırsa ne kalır? Doluluk bir varsayımdır. */
  function aylik(gunlukKurus, komisyonBp) {
    const govde = el("tbody");
    [5, 10, 15].forEach(function (g) {
      const brut = gunlukKurus * g, kom = Math.floor((brut * komisyonBp + 5000) / 10000);
      govde.append(el("tr", null, el("td", null, g + " gün"), el("td", null, BV.para(brut)), el("td", null, "−" + BV.para(kom)), el("td", null, BV.para(brut - kom))));
    });
    return [el("table", { class: "v2-tahmin" }, el("caption", null, "Ayda kaç gün kiralanırsa?"),
      el("thead", null, el("tr", null, el("th", { scope: "col" }, "Ayda"), el("th", { scope: "col" }, "Brüt"), el("th", { scope: "col" }, "Hizmet bedeli"), el("th", { scope: "col" }, "Net"))), govde),
      el("p", { class: "v2-alan__ipucu" }, "Bu üç satır örnek senaryodur, tahmin edilen talep değildir. Kazanç garanti edilmez.")];
  }
  window.BVOneri = { kur: kur, aylik: aylik };
})();
