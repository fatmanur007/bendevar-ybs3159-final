/* BendeVar — Mevsim seçkileri (mevsim.js) · 2026-12-25
   [data-mevsim]: süren kampanyaya tek satırlık bağlantı (ana sayfa, Keşfet). Süren kampanya yoksa hiçbir şey görünmez.
   [data-ms-ayrinti]: kampanyalar.html. Dönem, durum, ilan ve ücretler /api/sezon'dan gelir. */
(function () {
  "use strict";
  const satirlar = document.querySelectorAll("[data-mevsim]"), ayrinti = document.querySelector("[data-ms-ayrinti]");
  if (!satirlar.length && !ayrinti) return;
  const TL = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2, trailingZeroDisplay: "stripIfInteger" });
  const GUN = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", timeZone: "UTC" });
  const gun = (g) => GUN.format(new Date(g + "T12:00:00Z"));
  const el = (ad, oz, ...ic) => { const n = document.createElement(ad); for (const k in oz || {}) if (oz[k] != null && oz[k] !== false) n.setAttribute(k, oz[k] === true ? "" : oz[k]); n.append(...ic.flat().filter((x) => x != null && x !== "")); return n; };
  async function al(yol) { const y = await fetch(yol, { headers: { accept: "application/json" } }); if (!y.ok) throw new Error(String(y.status)); return y.json(); }
  const donem = (k) => (k.status === "active" ? gun(k.end) + " sonuna kadar" : k.status === "upcoming" ? gun(k.start) + " başlıyor" : "Dönemi geçti");

  const hepsi = al("/api/sezon");
  hepsi.then((v) => {
    const k = v.campaigns.find((x) => x.status === "active" && x.count > 0);
    if (k) satirlar.forEach((p) => { p.replaceChildren(el("a", { class: "v2-bag", href: "kampanyalar.html?k=" + k.slug }, k.title), ", " + k.season.toLocaleLowerCase("tr") + " için " + k.count + " ilan"); p.hidden = false; });
  }).catch(() => { /* satır gizli kalır */ });
  if (!ayrinti) return;

  const liste = document.querySelector("[data-ms-liste]"), ic = ayrinti.querySelector(".v2-izgara");
  function kart(x, durumGunu, surer) {
    const r = x.rating.count ? new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(x.rating.average) + " puan" : null;
    return el("li", { class: "v2-kart" },
      el("div", { class: "v2-kart__gorsel" }, el("img", { src: x.image.src, alt: x.image.alt || "", width: x.image.width || 720, height: x.image.height || 540, loading: "lazy", decoding: "async" })),
      el("div", { class: "v2-kart__metin" },
        el("h4", { class: "v2-kart__baslik" }, el("a", { class: "v2-kart__ac", href: "ilan.html?id=" + x.id }, x.title)),
        el("p", { class: "v2-kart__yer" }, [x.areaLabel, x.owner.firstName, r, x.owner.loyalty && (x.owner.loyalty.points ? x.owner.loyalty.points : x.owner.loyalty.level + ", 0") + " sadakat puanı"].filter(Boolean).join(" · ")),
        el("p", { class: "v2-kart__fiyat" }, el("strong", null, TL.format(x.dailyPriceKurus / 100) + " TL"), " / gün"),
        x.status ? el("p", { class: "ms-bos", "data-dolu": !x.status.ok }, x.status.ok ? (surer ? "Bugün boş" : gun(durumGunu) + " günü boş") : (surer ? "Bugün dolu" : gun(durumGunu) + " günü dolu")) : null));
  }
  async function ac(slug, odak) {
    ayrinti.setAttribute("aria-busy", "true");
    try {
      const v = await al("/api/sezon/" + encodeURIComponent(slug)), k = v.campaign;
      liste.querySelectorAll("a").forEach((a) => (a.dataset.slug === slug ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
      const dolu = v.groups.filter((g) => g.items.length), bos = v.groups.filter((g) => !g.items.length);
      const surer = k.status === "active";
      ic.replaceChildren(
        el("div", { class: "ms-ust" },
          el("img", { src: k.image, alt: "", width: 1200, height: 900, decoding: "async" }),
          el("div", null, el("h2", { id: "ms-ad", tabindex: "-1" }, k.title), el("p", { class: "ms-ust__line" }, k.line),
            el("p", { class: "ms-ust__donem" }, el("strong", null, surer ? "Şu an sürüyor" : k.status === "upcoming" ? "Yaklaşan" : "Dönemi geçti"), " " + gun(k.start) + " – " + gun(k.end)),
            el("p", { class: "ms-ust__not" }, "Ücretleri ilan sahipleri belirler; bu bir indirim değil, mevsime göre seçkidir."))),
        ...dolu.map((g) => el("div", { class: "ms-grup" }, el("h3", null, g.name, el("small", null, g.items.length + " ilan")), el("ul", { role: "list", class: "ms-kartlar" }, g.items.map((x) => kart(x, v.availabilityDay, surer))))),
        bos.length ? el("p", { class: "ms-yok" }, (dolu.length ? "Şu an ilanı olmayanlar: " : "Bu seçkide henüz ilan yok: ") + bos.map((g) => g.name.toLocaleLowerCase("tr")).join(", ") + ". Sende varsa ", el("a", { class: "v2-bag", href: "kirala.html" }, "ilan verebilirsin"), ".") : "");
      if (odak) ic.querySelector("#ms-ad").focus({ preventScroll: true });
    } catch (e) {
      ic.replaceChildren(el("p", { class: "ms-durum", role: "status" }, "Seçki yüklenemedi. ", el("a", { class: "v2-bag", href: "kampanyalar.html" }, "Yeniden dene")));
    } finally { ayrinti.setAttribute("aria-busy", "false"); }
  }
  const istenen = (v) => { const s = new URLSearchParams(location.search).get("k"); return (v.campaigns.find((x) => x.slug === s) || v.campaigns[0]).slug; };
  hepsi.then((v) => {
    if (!v.campaigns.length) { ic.replaceChildren(el("p", { class: "ms-durum" }, "Şu an yayında seçki yok. ", el("a", { class: "v2-bag", href: "urunler.html" }, "Bütün ilanlara bak"))); return; }
    liste.replaceChildren(...v.campaigns.map((k) => el("li", null, el("a", { href: "kampanyalar.html?k=" + k.slug, "data-slug": k.slug }, el("b", null, k.season), el("small", null, donem(k))))));
    liste.addEventListener("click", (o) => {
      const a = o.target.closest("a");
      if (!a || o.metaKey || o.ctrlKey || o.shiftKey || o.button) return;
      o.preventDefault();
      history.pushState(null, "", a.getAttribute("href"));
      ac(a.dataset.slug, true);
    });
    addEventListener("popstate", () => ac(istenen(v)));
    ac(istenen(v));
  }).catch(() => ic.replaceChildren(el("p", { class: "ms-durum", role: "status" }, "Seçkiler yüklenemedi. ", el("a", { class: "v2-bag", href: "kampanyalar.html" }, "Yeniden dene"))));
})();
