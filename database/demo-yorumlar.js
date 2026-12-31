/* =====================================================================
   Demo değerlendirme geçmişi (database/demo-yorumlar.js) · 2026-12-22
   ---------------------------------------------------------------------
   Sentetik veri: yayındaki her demo ilana geçmişte tamamlanmış 1–4 kiralama,
   iki yönlü değerlendirmeler ve kısa yazışmalar ekler. Profil sayfası, kart
   puanları ve yanıt süresi böylece dolu görünür.
   - Yalnız demo kullanıcılar (users.is_demo = 1) arasında üretilir.
   - Tekrar çalıştırılırsa ikinci kez eklemez (is_demo = 1 değerlendirme varsa durur).
   - Ödeme kaydı (payments) üretilmez; kiralama satırı payment_status = 'paid' olur.
   Gerçek veri tabanında ÇALIŞTIRILMAZ: yalnız demo/test kopyaları için.
   ===================================================================== */

const KIRALAYAN_YORUM = [
  [5, "Eşya ilandaki gibi temiz ve eksiksizdi. Teslim saatine tam uydu, kullanımı da tek tek gösterdi."],
  [5, "Çok ilgili bir komşu. Sorduğum her şeye hızlıca cevap verdi, iade de birkaç dakikada bitti."],
  [4, "Eşya iyi durumdaydı, sadece kutusu biraz yıpranmıştı. Yine de sorunsuz kullandım, tavsiye ederim."],
  [5, "Satın almak yerine kiraladığım iyi oldu. Parçalar eksiksizdi, teslimde birlikte kontrol ettik."],
  [4, "Teslimde küçük bir gecikme oldu ama önceden haber verdi. Eşyanın kendisi çok iyiydi."],
  [5, "Açıklama net, fiyat makul. Bir dahaki sefere yine buradan kiralarım."],
  [3, "Eşya çalışıyordu ama şarj aleti eksikti; sonradan getirdi. Genel olarak idare eder."],
  [5, "Hafta sonu kamp için kullandım, her şey yolundaydı. Güler yüzlü ve dakik."],
];
const SAHIP_YORUM = [
  [5, "Eşyayı aldığı gibi temiz ve zamanında geri getirdi. Gönül rahatlığıyla yine kiralarım."],
  [5, "İletişimi çok iyiydi, teslim ve iade sorunsuz geçti."],
  [4, "Zamanında iade etti, küçük bir kirlenme vardı ama önemli değil."],
  [5, "Özenli ve dakik bir kiracı. Teşekkürler."],
];
const SORULAR = [
  "Merhaba, cumartesi sabah teslim alabilir miyim?",
  "Merhaba, eşyanın tüm parçaları tam mı? Kullanım için ek bir şey gerekiyor mu?",
  "Merhaba, iadeyi pazar akşamı yapsam olur mu?",
  "Merhaba, teslimde kısaca nasıl kullanıldığını gösterebilir misiniz?",
];
const CEVAPLAR = [
  "Merhaba, olur. Saat 10:00 gibi uygun musunuz?",
  "Merhaba, hepsi tam. Teslimde birlikte kontrol ederiz.",
  "Merhaba, pazar akşamı uygun, 19:00'da görüşelim.",
  "Tabii, teslimde gösteririm, beş dakikalık iş.",
];
const TESEKKUR = ["Harika, teşekkürler!", "Tamamdır, görüşürüz.", "Çok teşekkürler, iyi günler."];
const YANIT_DK = [8, 25, 40, 95, 15, 180, 30, 60];

const iso = (gun, saat = 10, dk = 0) => `${gun}T${String(saat).padStart(2, "0")}:${String(dk).padStart(2, "0")}:00.000Z`;
function gunEkle(gun, n) {
  const d = new Date(`${gun}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const dkEkle = (t, dk) => new Date(Date.parse(t) + dk * 60000).toISOString();

export function demoYorumlariYukle(db, { komisyonBp = 1000 } = {}) {
  if (db.prepare("SELECT 1 FROM reviews WHERE is_demo = 1 LIMIT 1").get()) return { atlandi: true };
  const uyeler = db.prepare(`SELECT u.id FROM users u WHERE u.is_demo = 1 AND u.status = 'active'
                               AND u.id NOT IN (SELECT l.owner_id FROM listings l JOIN demo_catalog_items d ON d.listing_id = l.id)
                               AND NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id AND r.role IN ('admin', 'ops', 'operations', 'marketing'))
                             ORDER BY u.id`).all().map((x) => x.id);
  const ilanlar = db.prepare(`SELECT l.id, l.owner_id, l.daily_price_kurus, l.deposit_kurus FROM listings l JOIN users u ON u.id = l.owner_id
                               WHERE l.status = 'published' AND l.deleted_at IS NULL AND u.is_demo = 1
                                 AND l.id NOT IN (SELECT listing_id FROM demo_catalog_items) ORDER BY l.id`).all();
  const kira = db.prepare(`INSERT INTO rentals (listing_id, renter_id, owner_id, start_date, end_date, days, status, payment_status,
      daily_price_kurus, subtotal_kurus, commission_rate_bp, commission_kurus, owner_earning_kurus, deposit_kurus, total_kurus,
      approved_at, confirmed_at, pickup_planned_at, pickup_actual_at, return_planned_at, return_actual_at,
      handover_owner_at, handover_renter_at, return_owner_at, return_renter_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 'completed', 'paid', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const yorum = db.prepare(`INSERT INTO reviews (rental_id, author_id, subject_user_id, direction, rating, body, is_demo, created_at, updated_at)
                            VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`);
  const konusma = db.prepare("INSERT INTO conversations (rental_id, last_message_at, created_at, updated_at) VALUES (?, ?, ?, ?)");
  const mesaj = db.prepare("INSERT INTO messages (conversation_id, sender_id, client_key, body, created_at) VALUES (?, ?, ?, ?, ?)");
  const okundu = db.prepare(`INSERT OR REPLACE INTO conversation_reads (conversation_id, user_id, last_read_message_id, updated_at) VALUES (?, ?, ?, ?)`);

  let kiralama = 0, degerlendirme = 0, mesajSay = 0, sayac = 0;
  db.exec("BEGIN");
  try {
    for (const l of ilanlar) {
      const adet = (l.id % 4) + 1;
      const adaylar = uyeler.filter((u) => u !== l.owner_id);
      if (!adaylar.length) continue;
      let bas = gunEkle("2026-06-01", (l.id * 7) % 30);
      for (let i = 0; i < adet; i++, sayac++) {
        const kiraci = adaylar[(l.id + i * 3) % adaylar.length];
        const gun = 1 + ((l.id + i) % 3);
        const son = gunEkle(bas, gun);
        if (son > "2026-12-12") break;
        const ara = l.daily_price_kurus * gun;
        const kom = Math.floor((ara * komisyonBp + 5000) / 10000);
        const talep = iso(gunEkle(bas, -3), 9, 15);
        const onay = dkEkle(talep, 50);
        const teslim = iso(bas, 10);
        const iade = iso(son, 18);
        const r = kira.run(l.id, kiraci, l.owner_id, bas, son, gun, l.daily_price_kurus, ara, komisyonBp, kom, ara - kom, l.deposit_kurus ?? 0, ara,
          onay, dkEkle(onay, 20), teslim, teslim, iade, iade, teslim, teslim, iade, iade, talep, iade);
        const rid = Number(r.lastInsertRowid);
        kiralama++;
        // Yazışma: kiracı sorar, sahip cevaplar, kiracı teşekkür eder
        const m1 = dkEkle(onay, 30);
        const m2 = dkEkle(m1, YANIT_DK[sayac % YANIT_DK.length]);
        const m3 = dkEkle(m2, 12);
        const k = Number(konusma.run(rid, m3, m1, m3).lastInsertRowid);
        const anahtar = (n) => `demo-yorum-${String(rid).padStart(6, "0")}-${n}`;
        mesaj.run(k, kiraci, anahtar(1), SORULAR[sayac % SORULAR.length], m1);
        mesaj.run(k, l.owner_id, anahtar(2), CEVAPLAR[sayac % CEVAPLAR.length], m2);
        const son3 = Number(mesaj.run(k, kiraci, anahtar(3), TESEKKUR[sayac % TESEKKUR.length], m3).lastInsertRowid);
        okundu.run(k, kiraci, son3, m3); okundu.run(k, l.owner_id, son3, m3);
        mesajSay += 3;
        // Değerlendirmeler: kiracıdan her zaman, sahipten çoğunlukla
        const [p1, y1] = KIRALAYAN_YORUM[sayac % KIRALAYAN_YORUM.length];
        const t1 = dkEkle(iade, 120);
        yorum.run(rid, kiraci, l.owner_id, "renter_to_owner", p1, y1, t1, t1); degerlendirme++;
        if (sayac % 4 !== 3) {
          const [p2, y2] = SAHIP_YORUM[sayac % SAHIP_YORUM.length];
          const t2 = dkEkle(iade, 300);
          yorum.run(rid, l.owner_id, kiraci, "owner_to_renter", p2, y2, t2, t2); degerlendirme++;
        }
        bas = gunEkle(son, 9 + (sayac % 11));
      }
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return { kiralama, degerlendirme, mesaj: mesajSay };
}
