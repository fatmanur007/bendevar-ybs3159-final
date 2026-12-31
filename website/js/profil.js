/* =====================================================================
   Eşya sahibi profili (js/profil.js) · 2026-12-22
   profil.html?ilan=N  → GET /api/listings/N/owner   (eşya sahibi)
   profil.html?yorum=N → GET /api/reviews/N/author   (değerlendirmeyi yazan)
   profil.html?konusma=N → GET /api/conversations/N/profile (mesajlaşılan kişi; yalnız konuşmanın tarafı)
   Metinler textContent ile yazılır.
   ===================================================================== */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const durum = $("[data-profil-durum]");
  const adres = new URLSearchParams(location.search), yorumId = Number(adres.get("yorum")), ilanId = Number(adres.get("ilan")), konusmaId = Number(adres.get("konusma"));
  const gecerli = (n) => Number.isInteger(n) && n > 0;
  const AY_YIL = new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric" });
  const TARIH = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric" });
  const TL = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2, trailingZeroDisplay: "stripIfInteger" });
  const virgul = (x) => String(x).replace(".", ",");
  function el(etiket, sinif, metin) {
    const e = document.createElement(etiket);
    if (sinif) e.className = sinif;
    if (metin != null) e.textContent = metin;
    return e;
  }
  const BVE = window.BVE;
  const SIMGE = { onay: "M12 3l7.5 3v5.5c0 4.6-3.1 7.9-7.5 9.5-4.4-1.6-7.5-4.9-7.5-9.5V6zM8.8 12l2.2 2.2 4.2-4.4", saat: "M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM12 7.5V12l3 2", ev: "M4 11l8-6.5 8 6.5M6 9.8V19.5h12V9.8M10 19.5v-5h4v5" };
  /* Türkçe ekler: "Ayşe'nin", "Mart 2026'dan" */
  const UNLU = "aıoueiöü";
  function iyelik(isim) {
    const k = isim.toLocaleLowerCase("tr"), son = [...k].reverse().find((h) => UNLU.includes(h)) || "i";
    const e = { a: "ı", ı: "ı", o: "u", u: "u", e: "i", i: "i", ö: "ü", ü: "ü" }[son];
    return isim + "’" + (UNLU.includes(k.at(-1)) ? "n" : "") + e + "n";
  }
  function bulunma(ayYil) {
    const son = ayYil.at(-1); // yılın son rakamının okunuşuna göre
    return ayYil + "’" + ({ 0: "dan", 1: "den", 2: "den", 3: "ten", 4: "ten", 5: "ten", 6: "dan", 7: "den", 8: "den", 9: "dan" })[son];
  }
  function sure(dk) {
    if (dk == null) return null;
    if (dk < 60) return "bir saat içinde";
    if (dk < 6 * 60) return "birkaç saat içinde";
    if (dk < 24 * 60) return "gün içinde";
    return "birkaç gün içinde";
  }

  /** Profil gösterilemiyorsa: ne olduğu ve sıradaki adım */
  function profilYok(baslik, metin) {
    const kutu = el("div", "v2-bos"), git = el("a", "v2-dugme v2-dugme--ikincil", "Eşyaları keşfet");
    git.href = "urunler.html";
    if (window.BVKapi) kutu.append(window.BVKapi.cizim("kepenk"));
    kutu.append(el("h1", "v2-profil__yok", baslik), el("p", null, metin), git);
    durum.replaceChildren();
    durum.after(kutu);
  }
  if (!gecerli(ilanId) && !gecerli(yorumId) && !gecerli(konusmaId)) {
    $("[data-profil-geri]").textContent = "Keşfet'e dön";
    profilYok("Bu profil açılamadı", "Profil bağlantısı eksik. Bir ilanı aç; eşya sahibinin profiline oradaki “Profili incele” düğmesiyle ulaşırsın.");
    return;
  }
  if (gecerli(ilanId)) $("[data-profil-geri]").href = "ilan.html?id=" + ilanId;
  else if (gecerli(konusmaId)) { $("[data-profil-geri]").textContent = "Mesajlara dön"; $("[data-profil-geri]").href = "mesajlar.html?konusma=" + konusmaId; }
  else {
    // Değerlendirmeden gelindi: geldiği ilana döner, bilinmiyorsa Keşfet'e
    let gelen = null;
    try { const u = new URL(document.referrer); if (u.origin === location.origin && /\/(ilan|profil)\.html$/.test(u.pathname)) gelen = u; } catch (e) { /* doğrudan açıldı */ }
    $("[data-profil-geri]").textContent = gelen ? "Geri dön" : "Keşfet'e dön";
    $("[data-profil-geri]").href = gelen ? gelen.pathname + gelen.search + (/ilan\.html$/.test(gelen.pathname) ? "#yorumlar" : "") : "urunler.html";
  }

  let ad = "";
  function yorumSatiri(y) {
    const li = el("li", "v2-profil__yorum");
    const ust = el("div", "v2-profil__yorum-ust");
    const pr = y.profile || {}, foto = window.BVKart.kisiFoto("v2-profil__yorum-harf", y.author, pr.avatar);
    const kim = el("div"), kimAd = el("p", "v2-profil__yorum-kim", pr.url ? null : y.author);
    if (pr.url) {
      const b = el("a", "v2-kisi-bag", y.author), f = el("a", "v2-profil__yorum-bag");
      b.href = f.href = pr.url; f.tabIndex = -1; f.setAttribute("aria-hidden", "true");
      f.append(foto); kimAd.append(b); ust.append(f);
    } else ust.append(foto);
    kim.append(kimAd,
      el("p", "v2-profil__yorum-meta", TARIH.format(new Date(y.createdAt + "T12:00:00")) + " · " + (y.role === "renter" ? "Kiralayan" : "Eşya sahibi") + " · " + y.listingTitle));
    ust.append(kim);
    const puan = el("p", "bve-yorum-puan");
    puan.append(BVE.yildiz(y.rating, { boyut: "kucuk" }), BVE.dogrulanmis());
    li.append(ust, puan);
    if (y.body) { const m = el("p", "", y.body); li.append(m); if (y.body.length > 220) BVE.uzunMetin(m, 4); }
    if (y.id && window.BVBildir) {
      const d = el("button", "v2-yorum__bildir", "Bildir"), not = el("p", "v2-durum");
      d.type = "button"; not.setAttribute("role", "status");
      d.setAttribute("aria-label", y.author + " adlı kişinin değerlendirmesini bildir");
      d.addEventListener("click", async () => {
        const o = await window.BV.oturum();
        if (!o || !o.authenticated) { window.BV.giriseGit(); return; }
        window.BVBildir.ac({ baslik: "Değerlendirmeyi bildir", hedef: { targetType: "review", reviewId: y.id }, nedenler: ["fake_review", "harassment", "spam", "other"], acan: d, sonra: (m) => { not.textContent = m; } });
      });
      li.append(d, not);
    }
    return li;
  }

  fetch(gecerli(ilanId) ? "/api/listings/" + ilanId + "/owner" : gecerli(konusmaId) ? "/api/conversations/" + konusmaId + "/profile" : "/api/reviews/" + yorumId + "/author", { headers: { accept: "application/json" }, credentials: "same-origin" })
    .then((y) => y.json().then((v) => ({ y, v })))
    .then(({ y, v }) => {
      if (y.status === 401) throw new Error("Bu profili görmek için giriş yap.");
      if (!y.ok) throw new Error((v && v.error && v.error.message) || "Profil açılamadı.");
      const o = v.owner;
      ad = o.firstName;
      document.title = ad + (v.listings.length ? " | Eşya sahibi" : " | Üye profili") + " | BendeVar";
      const foto = $("[data-profil-foto]");
      if (o.avatar) { const img = el("img"); img.src = o.avatar; img.alt = ad + " profil fotoğrafı"; img.width = 240; img.height = 240; foto.append(img); }
      else foto.textContent = ad.charAt(0).toLocaleUpperCase("tr");
      $("[data-profil-ad]").textContent = ad;
      $("[data-profil-yer]").textContent = (o.areaLabel ? o.areaLabel + " · " : "") + bulunma(AY_YIL.format(new Date(o.memberSince + "-01T12:00:00"))) + " beri üye";
      const genel = $("[data-profil-genel]"), gp = o.rating;
      genel.hidden = !gp.count;
      if (gp.count) genel.replaceChildren(BVE.yildiz(gp.average), el("strong", "", virgul(gp.average.toFixed(1))), el("span", "", gp.count + " değerlendirme"));
      const c = v.contact || {}, mesaj = $("[data-profil-mesaj]");
      mesaj.hidden = !c.url && c.state !== "guest";
      if (c.state === "guest") { mesaj.href = "giris.html?donus=" + encodeURIComponent("profil.html" + location.search); mesaj.textContent = "Mesaj göndermek için giriş yap"; }
      if (c.url) { mesaj.href = c.url; mesaj.textContent = c.state === "self" ? "Profilini düzenle" : "Mesaj gönder"; }
      $("[data-profil-mesaj-not]").hidden = c.state !== "none" || !v.listings.length;
      const guven = [];
      if (o.emailVerified) guven.push(["onay", "E-posta doğrulandı"]);
      if (o.response && o.response.responseRate) guven.push(["saat", o.response.medianMinutes != null ? "Genellikle " + sure(o.response.medianMinutes) + " yanıtlıyor" : "Yanıt oranı %" + o.response.responseRate]);
      guven.push(["ev", o.level + (o.loyalty ? ", " + new Intl.NumberFormat("tr-TR").format(o.loyalty.points) + " sadakat puanı" : "")]);
      $("[data-profil-guven]").replaceChildren(...guven.map(([s, m]) => { const li = el("li"); li.append(BVE.svg(SIMGE[s], { "stroke-width": "1.8" }), document.createTextNode(m)); return li; }));
      const bio = $("[data-profil-bio]");
      bio.hidden = !o.bio;
      bio.textContent = o.bio || "";
      const sayilar = [
        [String(v.listings.length), "Yayında ilan"],
        [String(o.completedAsOwner), "Kiraya verdi"],
        [String(o.completedAsRenter), "Kiraladı"],
      ];
      $("[data-profil-sayilar]").replaceChildren(...sayilar.map(([d, t]) => { const k = el("div"); k.append(el("dt", "", t), el("dd", "", d)); return k; }));

      const kap = el("div");
      $("[data-profil-yorumlar]").replaceWith(kap);
      const panel = BVE.yorumPaneli(kap, {
        yorumlar: v.reviews, satir: yorumSatiri, kart: true, yalnizDagilim: true, sinif: "v2-profil__yorumlar", rolKap: true,
        bosMetin: ad + " henüz yorum almadı. Yorumu yalnız tamamlanmış bir kiralamanın tarafları yazabilir.",
      });
      function rolGoster(rol, degisti) {
        const kiraci = rol === "renter"; // yorumu yazan kiracıysa kişi eşya sahibidir
        const p = kiraci ? o.rating.asOwner : o.rating.asRenter, konular = kiraci ? o.topics.asOwner : o.topics.asRenter;
        document.querySelectorAll("[data-suz]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.suz === rol)));
        const ort = $("[data-profil-ortalama]");
        ort.replaceChildren(...(p.count
          ? [el("strong", "", virgul(p.average.toFixed(1))), BVE.yildiz(p.average), el("span", "", p.count + " değerlendirme")]
          : [el("strong", "", "–"), el("span", "", "Henüz değerlendirme yok")]));
        $("[data-konu-baslik]").textContent = kiraci ? "Kiracılar ne söylüyor?" : "Eşya sahipleri ne söylüyor?";
        const ul = $("[data-konular]");
        ul.replaceChildren(...konular.map((k) => {
          const li = el("li"), c = el("span", "v2-profil__cubuk"), dolu = el("span");
          dolu.style.setProperty("--oran", String(k.score / 5));
          c.setAttribute("aria-hidden", "true");
          c.append(dolu);
          const puan = el("strong", "", virgul(k.score.toFixed(1)));
          puan.append(el("span", "v2-gizli", " / 5"));
          li.append(el("span", "v2-profil__konu", k.label), c, puan, el("span", "v2-profil__konu-sayi", k.mentions + " yorumda geçiyor"));
          return li;
        }));
        $("[data-konu-not]").textContent = konular.length
          ? "Puanlar, yorumlarda bu konulardan söz eden tümcelerden hesaplanır."
          : "Yorumlar biriktikçe burada iletişim, zamanlama ve eşyanın durumu hakkında ne söylendiği görünür.";
        ul.hidden = !konular.length;
        BVE.gorununce(ul, () => ul.classList.add("v2-profil--dolu"));
        if (degisti && !BVE.azalt() && $("[data-profil-puan]").animate) $("[data-profil-puan]").animate([{ opacity: 0.3 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
        panel.rol(rol);
      }
      document.querySelectorAll("[data-suz]").forEach((d) => d.addEventListener("click", () => rolGoster(d.dataset.suz, true)));
      rolGoster(o.rating.asOwner.count || !o.rating.asRenter.count ? "renter" : "owner");

      $("[data-ilan-baslik]").textContent = iyelik(ad) + " ilanları";
      const ILK = 4, ilanlar = $("[data-profil-ilanlar]"), tumu = $("[data-ilan-tumu]");
      ilanlar.replaceChildren(...v.listings.map((i, sira) => {
        const li = window.BVKart.olustur(i, { sira: sira, favori: false });
        li.hidden = sira >= ILK;
        return li;
      }));
      if (!v.listings.length) ilanlar.before(el("p", "v2-alan__ipucu", ad + " adlı üyenin şu an yayında ilanı yok."));
      window.BVKart.bagla(ilanlar);
      tumu.hidden = v.listings.length <= ILK;
      tumu.textContent = "Tümünü gör (" + v.listings.length + ")";
      tumu.addEventListener("click", () => {
        const ac = tumu.getAttribute("aria-expanded") !== "true";
        tumu.setAttribute("aria-expanded", String(ac));
        tumu.textContent = ac ? "Daha az göster" : "Tümünü gör (" + v.listings.length + ")";
        [...ilanlar.children].forEach((li, sira) => { li.hidden = !ac && sira >= ILK; });
      });
      durum.textContent = "";
      durum.hidden = true;
      $("[data-profil-icerik]").hidden = false;
    })
    .catch((h) => { profilYok("Bu profil açılamadı", h.message || "Biraz sonra yeniden dene."); });
})();
