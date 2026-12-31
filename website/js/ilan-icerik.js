/* =====================================================================
   BendeVar 2.0 — "Fiyata neler dâhil?" ve fotoğraf önerileri (ilan-icerik.js) · 2026-12-23
   ---------------------------------------------------------------------
   İlan sihirbazının 2. adımı. Seçilen parçalar ayrı bir alanda değil, ilanın açıklamasında
   "İçinde neler var: a; b (2 adet)." paragrafı olarak saklanır; ilan sayfası ve kiralamanın
   teslim listesi aynı paragrafı okur (backend/routes/ilan.js › aciklamaBolumleri).
   window.BVIcerik = { ayir(metin), birlestir(metin, parcalar), kur(kap, { degisti }), fotoOnerileri(slug) }
   ===================================================================== */
(function () {
  "use strict";

  const el = window.BV.el;
  const BAS = "İçinde neler var:";
  const EN_COK = 20;

  /* Alt kategori → sık verilen parçalar. Üst kategorininki, alt kategori seçilmediğinde kullanılır. */
  const PARCA = {
    "parti-etkinlik": ["Ana ürün", "Güç kablosu", "Uzatma kablosu", "Taşıma çantası", "Kullanım kılavuzu"],
    "parti-ses": ["Hoparlör", "Güç kablosu", "Ses kablosu", "Kablosuz mikrofon", "Uzatma kablosu", "Taşıma çantası"],
    "karaoke-dj": ["Ana cihaz", "Mikrofon", "Güç kablosu", "Ses kablosu", "Kulaklık", "Taşıma çantası"],
    "parti-fotograf": ["Fotoğraf makinesi", "Film paketi", "Pil", "Boyun askısı", "Fon perdesi", "Aksesuar kutusu"],
    "parti-isik": ["Işık", "Ayak", "Kumanda", "Güç kablosu", "Uzatma kablosu", "Yedek ampul"],
    "parti-masa-sandalye": ["Masa", "Sandalye", "Masa örtüsü", "Gölgelik", "Taşıma çantası"],
    "parti-sus": ["Süsleme seti", "Balon pompası", "Kek standı", "Servis tabağı", "Yapışkan ve ip"],
    "kamp-piknik": ["Ana ürün", "Taşıma çantası", "Kullanım kılavuzu", "Yedek parça"],
    "kamp-cadir": ["Çadır", "Direk", "Kazık", "Gergi ipi", "Çekiç", "Taşıma çantası"],
    "kamp-uyku": ["Uyku tulumu", "Mat", "Şişme yastık", "Pompa", "Taşıma çantası"],
    "kamp-mobilya": ["Masa", "Sandalye", "Bardaklık", "Taşıma çantası"],
    "kamp-ocak": ["Ocak", "Rüzgârlık", "Tencere", "Tava", "Çakmak", "Taşıma çantası"],
    "kamp-sogutucu": ["Buzdolabı", "Araç çakmak kablosu", "Priz adaptörü", "Buz aküsü", "İç sepet"],
    "kamp-enerji": ["Güç istasyonu", "Priz adaptörü", "Araç şarj kablosu", "Güneş paneli", "Fener"],
    "oyun-sinema": ["Ana cihaz", "Kumanda", "Güç kablosu", "HDMI kablosu"],
    "oyun-konsol": ["Oyun konsolu", "Oyun kolu", "Güç kablosu", "HDMI kablosu", "Şarj kablosu", "Oyun"],
    "oyun-vr": ["VR gözlüğü", "Kumanda", "Şarj kablosu", "Yüz pedi", "Taşıma çantası"],
    "oyun-direksiyon": ["Direksiyon", "Pedal seti", "Vites", "Güç kablosu", "Masa kelepçesi"],
    "sinema-projeksiyon": ["Projeksiyon cihazı", "Kumanda", "Güç kablosu", "HDMI kablosu", "Perde", "Taşıma çantası"],
    "oyun-masa": ["Oyun kutusu", "Oyun tahtası", "Kart destesi", "Zar", "Kural kitapçığı"],
    "ev-temizligi": ["Ana cihaz", "Güç kablosu", "Yedek filtre", "Aparat", "Kullanım kılavuzu"],
    "temizlik-koltuk-hali": ["Yıkama makinesi", "Koltuk başlığı", "Halı başlığı", "Temizlik solüsyonu", "Hortum"],
    "temizlik-buhar": ["Buharlı temizleyici", "Zemin başlığı", "Cam başlığı", "Mikrofiber bez", "Ölçü kabı"],
    "temizlik-supurge": ["Süpürge", "Şarj cihazı", "Dar aralık başlığı", "Fırça başlığı", "Yedek filtre"],
    "temizlik-basincli": ["Basınçlı yıkama makinesi", "Tabanca", "Hortum", "Köpük haznesi", "Zemin başlığı"],
    "temizlik-cam": ["Cam temizleyici", "Şarj cihazı", "Mikrofiber bez", "Emniyet ipi"],
    "foto-video": ["Ana ürün", "Batarya", "Şarj cihazı", "Hafıza kartı", "Taşıma çantası"],
    "foto-kamera": ["Kamera gövdesi", "Objektif", "Batarya", "Şarj cihazı", "Hafıza kartı", "Boyun askısı", "Taşıma çantası"],
    "foto-objektif": ["Objektif", "Ön kapak", "Arka kapak", "Parasoley", "Filtre", "Taşıma kılıfı"],
    "foto-aksiyon": ["Kamera", "Batarya", "Şarj kablosu", "Hafıza kartı", "Su geçirmez kılıf", "Bağlantı aparatı"],
    "foto-ses": ["Mikrofon", "Alıcı", "Rüzgâr süngeri", "Şarj kablosu", "Bağlantı kablosu"],
    "foto-isik": ["Işık", "Ayak", "Softbox", "Güç kablosu", "Fon perdesi", "Kelepçe"],
    "foto-destek": ["Tripod", "Telefon tutucu", "Hızlı bağlantı plakası", "Şarj kablosu", "Taşıma çantası"],
    "spor-deniz": ["Ana ürün", "Pompa", "Taşıma çantası", "Tamir seti"],
    "spor-bisiklet": ["Bisiklet", "Kask", "Kilit", "Pompa", "Ön ve arka ışık", "Şarj cihazı"],
    "spor-su": ["Tahta", "Kürek", "Can yeleği", "Pompa", "Bilek ipi", "Taşıma çantası"],
    "spor-raket": ["Raket", "Top", "Raket kılıfı", "Grip"],
    "spor-kis": ["Kayak ya da tahta", "Bağlama", "Baton", "Bot", "Kask", "Taşıma çantası"],
    "spor-fitness": ["Ana ürün", "Ağırlık", "Direnç bandı", "Mat"],
    "spor-doga": ["Baton", "Kafa lambası", "Emniyet kemeri", "Kask", "Taşıma çantası"],
    "seyahat-tasima": ["Ana ürün", "Anahtar", "Bağlama kayışı", "Kullanım kılavuzu"],
    "seyahat-valiz": ["Valiz", "Koruyucu kılıf", "İç düzenleyici", "Kilit anahtarı", "İsim etiketi"],
    "seyahat-canta": ["Sırt çantası", "Yağmurluk", "Bel çantası", "Su haznesi"],
    "seyahat-arac": ["Ana ürün", "Bağlantı ayağı", "Anahtar", "Bağlama kayışı", "Montaj kılavuzu"],
    "seyahat-tasima-arabasi": ["Taşıma arabası", "Bağlama kayışı", "Örtü"],
    "seyahat-bebek": ["Puset ya da koltuk", "Yağmurluk", "Ara bağlantı", "Yedek kılıf"],
    "tasarim-uretim": ["Ana ürün", "Güç kablosu", "Yedek uç", "Kullanım kılavuzu"],
    "tasarim-dikis": ["Dikiş makinesi", "Pedal", "Güç kablosu", "İğne seti", "Masura", "İplik seti"],
    "tasarim-kesim": ["Kesim makinesi", "Kesim matı", "Yedek bıçak", "Güç kablosu", "USB kablosu"],
    "tasarim-3d": ["3D yazıcı", "Filament", "Güç kablosu", "Spatula", "Hafıza kartı"],
    "tasarim-cizim": ["Grafik tablet", "Kalem", "Yedek uç", "USB kablosu", "Kalem tutucu"],
    "tasarim-hobi": ["Ana ürün", "Uç seti", "Kesim altlığı", "Saklama kutusu"],
    "tamirat-yenileme": ["Ana ürün", "Güç kablosu", "Koruyucu gözlük", "Taşıma çantası"],
    "tamirat-delme": ["Matkap", "Batarya", "Şarj cihazı", "Matkap ucu seti", "Vidalama ucu seti", "Taşıma çantası"],
    "tamirat-kesme": ["Makine", "Yedek bıçak ya da zımpara", "Toz torbası", "Güç kablosu", "Koruyucu gözlük"],
    "tamirat-olcum": ["Lazer terazi", "Tripod", "Batarya", "Hedef levhası", "Taşıma çantası"],
    "tamirat-boya": ["Boya tabancası", "Hazne", "Rulo", "Boya küveti", "Güç kablosu", "Koruyucu örtü"],
    "tamirat-merdiven": ["Merdiven", "Kaymaz ayak", "Alet tepsisi", "Bağlama kayışı"],
    "tamirat-bahce": ["Ana ürün", "Batarya", "Şarj cihazı", "Yedek misina ya da bıçak", "Eldiven"],
    "tamirat-el-aleti": ["Takım çantası", "Lokma seti", "Tornavida seti", "Pense", "Çekiç", "Şerit metre"],
  };

  /* Kapaktan sonra hangi açılar işe yarar: boş fotoğraf yerlerinin adı ve hazır açıklaması */
  const FOTO = {
    "oyun-sinema": ["Bağlantı girişleri", "Çalışırken", "Parçaları bir arada"],
    "foto-video": ["Bağlantı girişleri", "Parçaları bir arada", "Yakından görünüm"],
    "parti-etkinlik": ["Çalışırken", "Bağlantı girişleri", "Parçaları bir arada"],
    "tamirat-yenileme": ["Parçaları bir arada", "Kullanırken", "Yakından görünüm"],
    "kamp-piknik": ["Kurulu hâli", "İçi", "Çantasında"],
    "spor-deniz": ["Yandan görünüm", "Parçaları bir arada", "Yakından görünüm"],
    "seyahat-tasima": ["İçi", "Yandan görünüm", "Yakından görünüm"],
    "ev-temizligi": ["Parçaları bir arada", "Kullanırken", "Yakından görünüm"],
    "tasarim-uretim": ["Çalışırken", "Parçaları bir arada", "Yakından görünüm"],
  };
  const FOTO_GENEL = ["Yakından görünüm", "Parçaları bir arada", "Kullanırken"];

  const temizAd = function (s) { return s.replace(/[;\n\r]+/g, " ").replace(/\s+/g, " ").replace(/[.\s]+$/, "").trim().slice(0, 60); };
  const ayni = function (a, b) { return a.toLocaleLowerCase("tr") === b.toLocaleLowerCase("tr"); };

  /** Açıklamayı düz metin ve parça listesi olarak ayırır. */
  function ayir(metin) {
    const parcalar = [], kalan = [];
    String(metin || "").split(/\n\s*\n/).forEach(function (p) {
      if (p.trim().indexOf(BAS) !== 0) { kalan.push(p); return; }
      p.trim().slice(BAS.length).replace(/\.\s*$/, "").split(";").map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (x) {
        const m = x.match(/^(.*?)\s*\((\d{1,2}) adet\)$/);
        parcalar.push({ ad: m ? m[1] : x, adet: m ? Number(m[2]) : 1 });
      });
    });
    return { metin: kalan.join("\n\n"), parcalar: parcalar };
  }
  function birlestir(metin, parcalar) {
    if (!parcalar.length) return metin;
    const p = BAS + " " + parcalar.map(function (x) { return x.ad + (x.adet > 1 ? " (" + x.adet + " adet)" : ""); }).join("; ") + ".";
    return metin.trim() ? metin.replace(/\s+$/, "") + "\n\n" + p : p;
  }

  /** Listeyi kurar. Dönen: { al(), koy(parcalar), kategori(altSlug, ustSlug) } */
  function kur(kap, o) {
    let secili = [];   // { ad, adet }
    let onerilen = PARCA["tamirat-yenileme"].slice(0, 0);
    const ul = el("ul", { class: "v2-icerik__liste" });
    const duyuru = el("p", { class: "v2-gizli", role: "status" });
    const girdi = el("input", { id: "icerik-yeni", type: "text", maxlength: 60, autocomplete: "off", placeholder: "Örnek: Yedek batarya" });
    const ekleDugme = el("button", { class: "v2-mini", type: "button" }, "Ekle");
    const hata = el("p", { class: "v2-alan__hata", role: "alert", hidden: true });
    kap.replaceChildren(ul,
      el("div", { class: "v2-icerik__ekle" }, el("label", { for: "icerik-yeni" }, "Listede olmayan bir parça"), el("div", null, girdi, ekleDugme), hata), duyuru);

    const bul = function (ad) { return secili.find(function (x) { return ayni(x.ad, ad); }); };
    function degisti(m) { duyuru.textContent = m || ""; if (o && o.degisti) o.degisti(); }

    function satir(ad, i) {
      const s = bul(ad), kimlik = "icerik-" + i;
      const kutu = el("input", { id: kimlik, type: "checkbox", checked: Boolean(s) });
      const sag = el("div", { class: "v2-icerik__adet" });
      const li = el("li", { class: "v2-icerik__satir" }, el("label", { for: kimlik }, kutu, el("span", null, ad)), sag);
      function sagCiz() {
        const x = bul(ad);
        li.toggleAttribute("data-secili", Boolean(x));
        if (!x) { sag.replaceChildren(el("span", { class: "v2-icerik__yok" }, "Dâhil değil")); return; }
        const say = el("output", { "aria-label": ad + " adedi" }, String(x.adet));
        const az = el("button", { type: "button", "aria-label": ad + " adedini azalt", disabled: x.adet <= 1 }, "−");
        const cok = el("button", { type: "button", "aria-label": ad + " adedini artır", disabled: x.adet >= 20 }, "+");
        const ayarla = function (fark) {
          x.adet = Math.min(20, Math.max(1, x.adet + fark));
          say.textContent = String(x.adet);
          az.disabled = x.adet <= 1;
          cok.disabled = x.adet >= 20;
          degisti(ad + ": " + x.adet + " adet");
        };
        az.addEventListener("click", function () { ayarla(-1); });
        cok.addEventListener("click", function () { ayarla(1); });
        sag.replaceChildren(az, say, cok);
      }
      kutu.addEventListener("change", function () {
        if (kutu.checked) {
          if (secili.length >= EN_COK) { kutu.checked = false; hata.textContent = "En çok " + EN_COK + " parça ekleyebilirsin."; hata.hidden = false; return; }
          secili.push({ ad: ad, adet: 1 });
        } else secili = secili.filter(function (x) { return !ayni(x.ad, ad); });
        hata.hidden = true;
        sagCiz();
        degisti(ad + (kutu.checked ? " fiyata dâhil." : " dâhil değil."));
      });
      sagCiz();
      return li;
    }
    function ciz() {
      // Seçilmiş olanlar önerilerde yoksa (elle yazılmış ya da kategori değişmiş) listenin sonunda durur
      const adlar = onerilen.concat(secili.map(function (x) { return x.ad; }).filter(function (a) { return !onerilen.some(function (b) { return ayni(a, b); }); }));
      ul.replaceChildren.apply(ul, adlar.map(satir));
      ul.hidden = !adlar.length;
    }
    function ekle() {
      const ad = temizAd(girdi.value);
      hata.hidden = true;
      if (ad.length < 2) { hata.textContent = "Parçanın adını yaz."; hata.hidden = false; girdi.focus(); return; }
      if (secili.length >= EN_COK) { hata.textContent = "En çok " + EN_COK + " parça ekleyebilirsin."; hata.hidden = false; return; }
      if (!bul(ad)) secili.push({ ad: ad, adet: 1 });
      girdi.value = "";
      ciz();
      degisti(ad + " eklendi.");
      girdi.focus();
    }
    ekleDugme.addEventListener("click", ekle);
    girdi.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); ekle(); } });
    return {
      al: function () { return secili; },
      ekle: function (ad) { if (!bul(ad) && secili.length < EN_COK) { secili.push({ ad: ad, adet: 1 }); ciz(); degisti(ad + " listeye eklendi."); } },
      koy: function (p) { secili = p.map(function (x) { return { ad: x.ad, adet: x.adet }; }); ciz(); },
      kategori: function (altSlug, ustSlug) { onerilen = PARCA[altSlug] || PARCA[ustSlug] || []; ciz(); },
    };
  }

  window.BVIcerik = { ayir: ayir, birlestir: birlestir, kur: kur, fotoOnerileri: function (ustSlug) { return FOTO[ustSlug] || FOTO_GENEL; } };
})();
