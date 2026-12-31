/* Yalnız yerel demo: teslimi ve iadesi bugün olan iki hazır örnek kiralama ve kolay erişim sayfası.
   demo.mjs'in geçici veritabanına yazar; başka bir veritabanıyla çağrılmaz. */
import path from "node:path";
import os from "node:os";

const KIRACI = "mert@demo.bendevar.test", SAHIP = "deniz@demo.bendevar.test";

export function ornekKiralamalar(db, { yol, bugun, gunEkle, aciklamaBolumleri }) {
  if (!path.resolve(yol).startsWith(path.resolve(os.tmpdir()))) throw new Error("Örnek kiralama yalnız geçici demo veritabanına eklenir.");
  const kisi = (e) => db.prepare("SELECT id FROM users WHERE email = ? AND is_demo = 1").get(e).id;
  const kiraci = kisi(KIRACI), sahip = kisi(SAHIP);
  const tumu = db.prepare("SELECT id, title, description, daily_price_kurus FROM listings WHERE owner_id = ? AND status = 'published' AND deleted_at IS NULL ORDER BY id DESC").all(sahip);
  const ilanlar = tumu.slice().reverse().map((l) => ({ ...l, parcalar: aciklamaBolumleri(l.description || "").contents })).filter((l) => l.parcalar.length >= 2);
  const ekle = db.prepare(`INSERT INTO rentals (listing_id, renter_id, owner_id, start_date, end_date, days, status, payment_status, daily_price_kurus, subtotal_kurus,
      commission_rate_bp, commission_kurus, owner_earning_kurus, deposit_kurus, total_kurus, approved_at, confirmed_at, pickup_planned_at, return_planned_at,
      pickup_actual_at, handover_owner_at, handover_renter_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 2, ?, 'paid', ?, ?, 1000, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const durum = db.prepare("INSERT INTO rental_status_events (rental_id, axis, from_status, to_status, actor_user_id, actor_kind, reason, created_at) VALUES (?, 'rental', ?, ?, ?, ?, ?, ?)");
  const olay = db.prepare("INSERT INTO rental_events (rental_id, kind, actor_user_id, actor_kind, note, created_at) VALUES (?, ?, ?, ?, ?, ?)");
  const an = (gun, saat) => new Date(`${gun}T${saat}:00+03:00`).toISOString();
  const kur = (asama) => {
    const iade = asama === "iade", bas = iade ? gunEkle(bugun, -2) : bugun, son = gunEkle(bas, 2);
    while (ilanlar.length) {
      const l = ilanlar.shift(), ara = l.daily_price_kurus * 2, kom = Math.floor(ara / 10);
      const talep = an(gunEkle(bas, -2), "09:15"), onay = an(gunEkle(bas, -2), "10:05"), kesin = an(gunEkle(bas, -2), "10:30"), t = iade ? an(bas, "10:00") : null;
      let id;
      try {
        id = Number(ekle.run(l.id, kiraci, sahip, bas, son, iade ? "in_progress" : "confirmed", l.daily_price_kurus, ara, kom, ara - kom, ara, onay, kesin, an(bas, "10:00"), an(son, "18:00"), t, t, t, talep, t ?? kesin).lastInsertRowid);
      } catch (h) { if (/takvim|cakis|çakış|dolu|overlap/i.test(h.message)) continue; throw h; } // o günler dolu: sıradaki ilan
      durum.run(id, null, "pending", kiraci, "renter", null, talep);
      durum.run(id, "pending", "approved", sahip, "owner", null, onay);
      durum.run(id, "approved", "confirmed", null, "system", null, kesin);
      if (iade) {
        olay.run(id, "handover_owner", sahip, "owner", "Kontrol listesi: " + l.parcalar.join("; "), t);
        olay.run(id, "handover_renter", kiraci, "renter", null, t);
        durum.run(id, "confirmed", "in_progress", kiraci, "renter", "İki taraf teslimi onayladı.", t);
      }
      return { id, baslik: l.title };
    }
    throw new Error("Örnek kiralama için boş ilan bulunamadı.");
  };
  /** Ret ve iptal ekranları için: yanıt bekleyen bir talep ve üç gün sonrasına kesinleşmiş bir kiralama */
  const ileri = (asama) => {
    const bekler = asama === "talep", bas = gunEkle(bugun, 3), son = gunEkle(bas, 2);
    const simdi = new Date(), t = simdi.toISOString(), yarin = new Date(simdi.getTime() + 24 * 3600e3).toISOString();
    while (tumu.length) {
      const l = tumu.shift(), ara = l.daily_price_kurus * 2, kom = Math.floor(ara / 10);
      let id;
      try {
        id = Number(db.prepare(`INSERT INTO rentals (listing_id, renter_id, owner_id, start_date, end_date, days, status, payment_status, daily_price_kurus, subtotal_kurus,
            commission_rate_bp, commission_kurus, owner_earning_kurus, deposit_kurus, total_kurus, response_due_at, approved_at, confirmed_at, pickup_planned_at, return_planned_at, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, 2, ?, ?, ?, ?, 1000, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)`).run(l.id, kiraci, sahip, bas, son, bekler ? "pending" : "confirmed", "unpaid", l.daily_price_kurus, ara, kom, ara - kom, ara,
          yarin, bekler ? null : t, bekler ? null : t, bekler ? null : an(bas, "10:00"), bekler ? null : an(son, "18:00"), t, t).lastInsertRowid);
      } catch (h) { if (/takvim|cakis|çakış|dolu|overlap/i.test(h.message)) continue; throw h; }
      durum.run(id, null, "pending", kiraci, "renter", null, t);
      if (!bekler) { durum.run(id, "pending", "approved", sahip, "owner", null, t); durum.run(id, "approved", "confirmed", null, "system", null, t); }
      return { id, baslik: l.title };
    }
    throw new Error("Örnek kiralama için boş ilan bulunamadı.");
  };
  return { teslim: kur("teslim"), iade: kur("iade"), talep: ileri("talep"), iptal: ileri("iptal") };
}

/** /demo-bulusma: yalnız demo sürecinde vardır; asıl sunucuda ve projede böyle bir sayfa yoktur. */
export function erisimSayfasi(app, o) {
  const e = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const kart = (r, ad, ilk) => `<section class="v2-kutu"><h2>${ad}: ${e(r.baslik)}</h2><p>${ilk}</p><p><a class="v2-dugme" href="/kiralama.html?id=${r.id}">Kiralamayı aç</a></p></section>`;
  app.get("/demo-bulusma", async (req, reply) => reply.type("text/html; charset=utf-8").send(`<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Örnek teslim ve iade | BendeVar yerel demo</title>
<link rel="stylesheet" href="/css/tokens.css"><link rel="stylesheet" href="/css/style.css"><link rel="stylesheet" href="/css/v2.css"><link rel="stylesheet" href="/css/v2-sayfa.css"><link rel="stylesheet" href="/css/v2-hesap.css"></head>
<body><main class="v2-izgara" style="padding-block:3rem"><div style="grid-column:1/-1;display:grid;gap:1.5rem;max-width:46rem">
<h1 class="v2-h2">Örnek teslim ve iade</h1>
<ol><li>Bu sayfayı normal pencerede aç, <b>${KIRACI}</b> ile giriş yap (kiracı).</li><li>Aynı sayfayı gizli pencerede aç, <b>${SAHIP}</b> ile giriş yap (eşya sahibi).</li><li>İki pencerede de aynı kiralamayı aç ve yan yana koy.</li></ol>
<p>Parola: proje klasöründe <code>database/seed.js</code> dosyasındaki <code>DEMO_PAROLA</code> satırı.</p>
${kart(o.teslim, "Teslim", "Eşya sahibi kodu gösterir, kiracı yazar.")}${kart(o.iade, "İade", "Kiracı yeni bir kod gösterir, eşya sahibi yazar.")}${kart(o.talep, "Ret", "Talep yanıt bekliyor. Eşya sahibi reddeder; kiracı gerekçeyi ve sonraki adımı görür.")}${kart(o.iptal, "İptal", "Kesinleşmiş kiralama. İki taraftan biri iptal eder; öteki ekran nedenini gösterir.")}
<p>Baştan denemek için demoyu kapatıp yeniden aç; örnekler sıfırdan kurulur.</p></div></main></body></html>`));
}
