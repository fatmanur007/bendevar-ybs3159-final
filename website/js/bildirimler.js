/* =====================================================================
   BendeVar 2.0 — Bildirim listesi (bildirimler.js) · 2026-12-27
   ---------------------------------------------------------------------
   Hesabım (kiralayan) ve Eşya sahibi paneli aynı listeyi kullanır; her biri yalnız kendi
   tarafının bildirimlerini gösterir ve okur. Tarafı sunucu belirler: GET /api/me/notifications?role=
   BVBildirim.kur({ rol, kok, bos, hataKutusu, bosMetin, bolumler, yenile }) → { yukle, guncelle, bolumAcildi }
   bolumler (isteğe bağlı): [{ id, tur, rozet }] menüdeki öteki sayaçlar. Sayı, türü "tur" ile başlayan okunmamış
   bildirimlerdir; bölüm açılınca okundu olurlar. yenile(id) açık bölümün listesini tazeler.
   ===================================================================== */
window.BVBildirim = (function () {
  "use strict";

  const BV = window.BV;
  const el = BV.el;

  function bildirimMetni(n) {
    const baslik = n.listingTitle ? "“" + n.listingTitle + "”" : "Bir ilan";
    const kira = n.data.rentalId ? "kiralama.html?id=" + n.data.rentalId : null;
    const aralik = n.data.start ? BV.gun(n.data.start, true) + " – " + BV.gun(n.data.end, true) : "";
    switch (n.type) {
      case "campaign.coupon":
        return { metin: "Sana özel " + BV.para(n.data.amountKurus) + " kupon: " + n.data.title + (n.data.until ? ". " + BV.gun(n.data.until) + " gününe kadar kullanabilirsin." : "."), bag: "hesap.html#kampanyalar", bagAd: "Kuponumu gör" };
      case "rental.requested":
        return { metin: baslik + " için yeni kiralama talebi: " + aralik + ". 24 saat içinde yanıtla.", bag: kira, bagAd: "Talebi yanıtla" };
      case "rental.withdrawn":
        return { metin: baslik + " için gelen bir talep geri çekildi.", bag: kira, bagAd: "Ayrıntı" };
      case "rental.approved":
        return { metin: baslik + " için talebin onaylandı (" + aralik + "). Günler 12 saat senin için tutuluyor; ödemeyi tamamla.", bag: n.data.rentalId ? "odeme.html?kiralama=" + n.data.rentalId : kira, bagAd: "Ödemeye geç" };
      case "rental.in_review":
        return { metin: baslik + " için talebin incelendi (" + aralik + "). Eşya sahibinin onayı bekleniyor.", bag: kira, bagAd: "Ayrıntı" };
      case "rental.approved_by_staff":
        return { metin: baslik + " için gelen talebi BendeVar ekibi senin adına onayladı (" + aralik + ").", bag: kira, bagAd: "Ayrıntı" };
      case "rental.return_requested":
        return { metin: baslik + " için iade bekleniyor. İade günü " + BV.gun(n.data.end, true) + ".", bag: kira, bagAd: "Ayrıntı" };
      case "rental.rejected":
        return { metin: baslik + " için talebin karşılanamadı (" + aralik + ").", bag: kira, bagAd: "Ayrıntı" };
      case "rental.expired":
        return { metin: baslik + " için talep süresi içinde yanıtlanmadı ve düştü (" + aralik + ").", bag: kira, bagAd: "Ayrıntı" };
      case "rental.hold_expired":
        return { metin: baslik + " için ödeme süresi doldu; günler yeniden açıldı (" + aralik + ").", bag: kira, bagAd: "Ayrıntı" };
      case "rental.confirmed":
        return { metin: baslik + " kiralaması kesinleşti (" + aralik + "). Ödeme alındı.", bag: kira, bagAd: "Ayrıntı" };
      case "rental.cancelled_by_owner":
        return { metin: baslik + " kiralaması eşya sahibi tarafından iptal edildi (" + aralik + ").", bag: kira, bagAd: "Gerekçeyi gör" };
      case "rental.cancelled_by_staff":
        return { metin: baslik + " kiralamasını BendeVar ekibi iptal etti (" + aralik + ").", bag: kira, bagAd: "Gerekçeyi gör" };
      case "rental.cancelled_by_renter":
        return { metin: baslik + " kiralaması kiracı tarafından iptal edildi (" + aralik + ").", bag: kira, bagAd: "Ayrıntı" };
      case "rental.no_handover":
        return { metin: baslik + " kiralamasında teslim iki tarafça onaylanmadı; kiralama iptal sayıldı.", bag: kira, bagAd: "Ayrıntı" };
      case "rental.handover_waiting":
        return { metin: baslik + " için karşı taraf teslimi onayladı. Sen de onayla.", bag: kira, bagAd: "Teslimi onayla" };
      case "rental.started":
        return { metin: baslik + " kiralaması başladı. İade günü " + BV.gun(n.data.end, true) + ".", bag: kira, bagAd: "Ayrıntı" };
      case "rental.late":
        return { metin: baslik + " için iade günü geçti.", bag: kira, bagAd: "Ayrıntı" };
      case "rental.return_waiting":
        return { metin: baslik + " için karşı taraf iadeyi onayladı. Sen de onayla.", bag: kira, bagAd: "İadeyi onayla" };
      case "rental.completed":
        return { metin: baslik + " kiralaması tamamlandı.", bag: kira, bagAd: "Ayrıntı" };
      case "rental.damage_reported":
        return { metin: baslik + " kiralaması için hasar / eksik bildirimi açıldı.", bag: kira, bagAd: "Bildirimi gör" };
      case "rental.damage_withdrawn":
        return { metin: baslik + " kiralamasındaki hasar bildirimi geri çekildi.", bag: kira, bagAd: "Ayrıntı" };
      case "payment.refunded":
        return { metin: baslik + " kiralaması için " + (n.data.amountKurus ? BV.para(n.data.amountKurus) + " " : "") + "iade edildi.", bag: kira, bagAd: "Ayrıntı" };
      case "payment.refunded_unaccepted":
        return { metin: baslik + " için ödemen kiralamaya işlenemedi (süre dolmuştu ya da ikinci kez alınmıştı); tamamı iade edildi.", bag: kira, bagAd: "Ayrıntı" };
      case "deposit.held":
        return { metin: baslik + " kiralaması için kiracının depozitosu kartında bloke edildi.", bag: kira, bagAd: "Ayrıntı" };
      case "deposit.released":
        return { metin: baslik + " kiralamasındaki depozito blokesi kaldırıldı.", bag: kira, bagAd: "Ayrıntı" };
      case "deposit.captured":
        return { metin: baslik + " kiralaması için depozitodan " + (n.data.amountKurus ? BV.para(n.data.amountKurus) + " " : "") + "tahsil edildi; kalan bloke kaldırıldı.", bag: kira, bagAd: "Ayrıntı" };
      case "deposit.expired":
        return { metin: baslik + " kiralamasındaki depozito blokesinin süresi doldu ve kalktı.", bag: kira, bagAd: "Ayrıntı" };
      case "deposit.claim_proposed":
        return { metin: baslik + " için eşya sahibi depozitodan " + (n.data.amountKurus ? BV.para(n.data.amountKurus) + " " : "") + "kesinti önerdi. 48 saat içinde yanıtla.", bag: kira, bagAd: "Teklifi gör" };
      case "deposit.claim_accepted":
        return { metin: baslik + " için kesinti teklifin kabul edildi.", bag: kira, bagAd: "Ayrıntı" };
      case "deposit.claim_rejected":
        return { metin: baslik + " için kesinti teklifin kabul edilmedi; destek ekibi inceleyecek.", bag: kira, bagAd: "Ayrıntı" };
      case "deposit.claim_expired":
        return { metin: baslik + " için kesinti teklifi süresinde yanıtlanmadı; destek ekibi inceleyecek.", bag: kira, bagAd: "Ayrıntı" };
      case "payout.on_hold":
        return { metin: baslik + " kiralamasındaki payın açık bir bildirim nedeniyle bekletiliyor.", bag: kira, bagAd: "Ayrıntı" };
      case "payout.released":
        return { metin: baslik + " kiralamasındaki payın " + (n.data.amountKurus ? "(" + BV.para(n.data.amountKurus) + ") " : "") + "aktarıma onaylandı.", bag: "panel.html#kazanc", bagAd: "Kazançlarım" };
      case "dispute.resolved":
        return { metin: baslik + " kiralamasındaki uyuşmazlık BendeVar ekibi kararıyla kapandı" + (n.data.capturedKurus ? "; depozitodan " + BV.para(n.data.capturedKurus) + " kesildi." : "; depozitodan kesinti yapılmadı."), bag: kira, bagAd: "Kararı gör" };
      case "listing.approved":
        return { metin: "“" + (n.data.title || "İlanın") + "” incelendi ve yayına alındı.", bag: n.data.listingId ? "ilan.html?id=" + n.data.listingId : "panel.html", bagAd: "İlanı gör" };
      case "listing.rejected":
        return { metin: "“" + (n.data.title || "İlanın") + "” yayına alınmadı." + (n.data.reason ? " Gerekçe: " + n.data.reason : ""), bag: "panel.html#ilanlar", bagAd: "İlanlarım" };
      case "listing.changes_requested":
        return { metin: "“" + (n.data.title || "İlanın") + "” için düzeltme istendi." + (n.data.reason ? " Ekibin notu: " + n.data.reason : "") + " Düzeltip yeniden gönderebilirsin.", bag: n.data.listingId ? "kirala.html?ilan=" + n.data.listingId : "panel.html#ilanlar", bagAd: "İlanı düzelt" };
      case "listing.suspended":
        return { metin: "“" + (n.data.title || "İlanın") + "” BendeVar ekibince askıya alındı." + (n.data.reason ? " Gerekçe: " + n.data.reason : ""), bag: "panel.html#ilanlar", bagAd: "İlanlarım" };
      case "listing.equipment_note":
        return { metin: "“" + (n.data.title || "İlanın") + "” ilanında “" + n.data.item + "” için ek bilgi gerekiyor." + (n.data.reason ? " Ekibin notu: " + n.data.reason : ""), bag: n.data.listingId ? "kirala.html?ilan=" + n.data.listingId + "&adim=2" : "panel.html", bagAd: "Fotoğrafları düzenle" };
      case "listing.equipment_verified":
        return { metin: "“" + (n.data.title || "İlanın") + "” ilanındaki zorunlu parçaların fotoğrafları doğrulandı.", bag: n.data.listingId ? "ilan.html?id=" + n.data.listingId : "panel.html", bagAd: "İlanı gör" };
      case "listing.reinstated":
        return { metin: "“" + (n.data.title || "İlanın") + "” yeniden yayında.", bag: n.data.listingId ? "ilan.html?id=" + n.data.listingId : "panel.html", bagAd: "İlanı gör" };
      case "rental.handover_soon":
        return { metin: baslik + " için teslim günü yaklaşıyor: " + BV.gun(n.data.start, true) + ". Saati ve buluşma yerini kiralama sayfasından kontrol et.", bag: kira, bagAd: "Ayrıntı" };
      case "rental.return_soon":
        return { metin: baslik + " için iade günü yaklaşıyor: " + BV.gun(n.data.end, true) + ".", bag: kira, bagAd: "Ayrıntı" };
      case "message.new":
        return { metin: baslik + " kiralaması hakkında yeni mesajın var.", bag: n.data.conversationId ? "mesajlar.html?konusma=" + n.data.conversationId : kira, bagAd: "Mesajı oku" };
      case "review.received":
        return { metin: baslik + " kiralaması için hakkında bir değerlendirme yazıldı.", bag: kira, bagAd: "Değerlendirmeyi gör" };
      case "review.hidden":
        return { metin: "Yazdığın bir değerlendirme kurallara aykırı bulunduğu için gizlendi. Nedeni kiralama sayfasında yazıyor.", bag: kira, bagAd: "Ayrıntı" };
      case "support.replied":
        return { metin: "Destek ekibi talebini yanıtladı.", bag: n.data.ticketId ? "destek.html?talep=" + n.data.ticketId : "destek.html", bagAd: "Yanıtı gör" };
      case "support.resolved":
        return { metin: "Destek talebin çözüldü olarak işaretlendi. Sorun sürüyorsa 7 gün içinde yanıt yazarak yeniden açabilirsin.", bag: n.data.ticketId ? "destek.html?talep=" + n.data.ticketId : "destek.html", bagAd: "Talebi gör" };
      case "report.closed":
        return { metin: "Bildirdiğin içerik incelendi ve bildirimin sonuçlandı. Teşekkürler.", bag: null };
      case "listing.review_pending":
        return { metin: baslik + " incelemeye gönderildi. Ekip onaylayınca yayına çıkar; kararı burada görürsün.", bag: "panel.html#ilanlar", bagAd: "İlanlarıma git" };
      default:
        return { metin: "Hesabınla ilgili bir güncelleme var.", bag: null };
    }
  }

  function kur(o) {
    const bolum = document.getElementById("bildirimler");
    const kap = bolum.querySelector("[data-bildirimler]");
    const hepsiniOku = bolum.querySelector("[data-hepsini-oku]");
    const rozet = document.querySelector("[data-okunmamis]");
    const oteki = document.querySelector("[data-baglam]"); // öteki tarafın bağlantısı: orada bekleyen bildirim sayısı
    const otekiAd = oteki.textContent.trim();
    const otekiRozet = el("span", { class: "v2-bolumler__sayi", "aria-hidden": "true", hidden: true });
    oteki.append(" ", otekiRozet);
    const adres = "/api/me/notifications?role=" + o.rol;
    const yeniler = new Set();
    const bolumler = o.bolumler || [];
    let son = []; // son alınan bildirimler
    const acik = function () { return !o.kok.hidden && !bolum.hidden && document.visibilityState === "visible"; };

    function sayac(e, n) { e.hidden = !n; e.textContent = n ? String(n) : ""; }
    function okunmamisYaz(s) {
      const n = s[o.rol], d = s[o.rol === "owner" ? "renter" : "owner"];
      sayac(rozet, n);
      hepsiniOku.hidden = !n;
      sayac(otekiRozet, d);
      if (d) oteki.setAttribute("aria-label", otekiAd + ", " + d + " okunmamış bildirim"); else oteki.removeAttribute("aria-label");
    }
    const bolumYenileri = function (b) { return son.filter(function (n) { return !n.read && n.type.indexOf(b.tur) === 0; }); };
    function bolumleriYaz() { bolumler.forEach(function (b) { sayac(b.rozet, bolumYenileri(b).length); }); }
    async function oku(ids) {
      const s = (await BV.post("/api/me/notifications/read", { ids: ids })).unreadByRole;
      son.forEach(function (n) { if (ids.indexOf(n.id) !== -1) n.read = true; });
      okunmamisYaz(s);
      bolumleriYaz();
    }
    /** Menüden açılan bölümün bildirimleri okundu olur, sayısı kalkar; yeni bir şey varsa listesi tazelenir. */
    async function bolumAcildi(id) {
      const b = bolumler.find(function (x) { return x.id === id; });
      const ids = b ? bolumYenileri(b).map(function (n) { return n.id; }) : [];
      if (!ids.length || o.kok.hidden || document.visibilityState !== "visible") return;
      o.yenile(id);
      try { await oku(ids); } catch (e) { /* sayaç aynı kalır, sonraki turda yeniden denenir */ }
    }
    /* Ekranda gösterilen bildirimler okundu olur; listede olmayan eskiler okunmamış kalır. Kayıt sunucudadır,
       bu yüzden sayaç yenilemede ve öteki cihazda aynıdır. "Yeni" etiketi bu bakışta görünmeye devam eder. */
    async function gorulenleriOku(liste) {
      const ids = liste.filter(function (n) { return !n.read; }).map(function (n) { return n.id; });
      if (!ids.length || !acik()) return;
      try { await oku(ids); } catch (e) { /* sayaç aynı kalır, sonraki bakışta yeniden denenir */ }
    }
    function ciz(r) {
      son = r.notifications;
      okunmamisYaz(r.unreadByRole);
      bolumleriYaz();
      if (!r.notifications.length) { kap.replaceChildren(o.bos("Bildirimin yok", o.bosMetin)); return; }
      const liste = el("ul", { class: "v2-satirlar" });
      r.notifications.forEach(function (n) {
        const m = bildirimMetni(n);
        if (!n.read) yeniler.add(n.id);
        liste.append(el("li", { class: "v2-kutu" },
          el("p", null, n.read && !yeniler.has(n.id) ? null : el("strong", null, "Yeni · "), m.metin),
          el("p", { class: "v2-ilan-satir__meta" }, BV.gun(n.createdAt),
            m.bag ? " · " : null, m.bag ? el("a", { href: m.bag }, m.bagAd) : null)));
      });
      kap.replaceChildren(liste);
      gorulenleriOku(r.notifications);
    }
    async function yukle() {
      try { ciz(await BV.get(adres)); } catch (hata) { o.hataKutusu(kap, hata, yukle); }
    }
    async function guncelle() {
      try {
        const r = await BV.get(adres);
        if (acik() && r.notifications.some(function (n) { return !n.read; })) ciz(r); // bölüm açıkken gelen yeni bildirim hemen görünür
        else {
          son = r.notifications;
          okunmamisYaz(r.unreadByRole);
          bolumleriYaz();
          const b = bolumler.find(function (x) { return !document.getElementById(x.id).hidden; });
          if (b) await bolumAcildi(b.id); // bölüm zaten açıkken gelen
        }
      } catch (e) { /* sayaç yalnız yardımcı */ }
    }
    hepsiniOku.addEventListener("click", async function () {
      hepsiniOku.disabled = true;
      yeniler.clear();
      try { await BV.post("/api/me/notifications/read", { role: o.rol }); await yukle(); } finally { hepsiniOku.disabled = false; }
    });
    return { yukle: yukle, guncelle: guncelle, bolumAcildi: bolumAcildi };
  }

  return { kur: kur };
})();
