/* =====================================================================
   Örnek üyelerin kiralama geçmişi (database/demo-gecmis.js) · 2026-12-27
   ---------------------------------------------------------------------
   Kullanım: DATABASE_PATH=… node database/demo-gecmis.js
   SENTETİK VERİ: Keşfet'teki 36 örnek ilana tamamlanmış kiralamalar, iki yönlü
   değerlendirmeler ve kısa yazışmalar ekler (kullanıcı isteği). Sadakat puanı ayrıca
   yazılmaz; bu kayıtlardan hesaplanır (backend/lib/sadakat.js).
   - Yalnız is_demo = 1 üyeler arasında üretilir; değerlendirmeler is_demo = 1 işaretlidir.
     Gerçek üye ne yazan ne de değerlendirilen olur.
   - Seçimler sabit tohumludur; request_key = 'demo-gecmis-…' olan ilana ikinci kez eklenmez.
   - Üyelikten ve ilanın yayınından önce, bugünden sonra kayıt yazılmaz; var olan
     kiralama ve kapalı günlerle çakışan tarih atlanır. Ödeme kaydı (payments) üretilmez.
   ===================================================================== */
import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { bugunTR, gunEkle, gunFarki } from "../backend/lib/tarih.js";
import { audit } from "../backend/lib/util.js";
import { openDatabase, transaction } from "./database.js";

/** İlana özel yorumlar: [yıldız, metin] */
const ESYA = {
  "anlik-fotograf": [[5, "Doğum gününde herkes çok eğlendi. Makine temizdi, filmin nasıl takıldığını tek tek gösterdi."], [4, "Fotoğraflar çok tatlı çıktı. Filmini kendin alman gerekiyor, bunu önceden mesajla söyledi."]],
  "kamp-cadiri": [[5, "Dört kişi rahat sığdık. Çadır kuru ve temizdi, bütün kazıklar tamdı."], [4, "Kurması ilk seferde biraz uzun sürdü ama gece yağmurda içeri su almadı."]],
  "oyun-konsolu": [[5, "İki kol da şarjlı geldi, akşam boyunca hiç sorun çıkmadı. Kurulumunu iki dakikada anlattı."], [5, "Kuzenlerle hafta sonu turnuva yaptık. Kablolar tamdı, iade de çok kolaydı."]],
  "koltuk-yikama": [[5, "Koltuktaki eski kahve lekesi çıktı. Makine temiz teslim edildi, kullanımını da gösterdi."], [4, "Halıda çok iyi sonuç verdi. Biraz ağır, taşırken yardım gerekiyor."]],
  "vlog-kamera": [[5, "Ekranı döndüğü için tek başıma çekim yapabildim. Batarya doluydu, askısı da üzerindeydi."], [5, "Okul ödevi için iki gün kullandım. Görüntü net, sahibi sorduğum her şeye hızlı cevap verdi."]],
  sup: [[5, "Sabah erken saatte aldım, pompası da yanındaydı. Tahta çok dengeli, ilk kez binenler bile alıştı."], [4, "Deniz sakinken harika. Şişirmesi on dakika kadar sürüyor, vaktini ona göre ayarla."]],
  "buyuk-valiz": [[5, "İki haftalık seyahatte tek valiz yetti. Tekerlekleri sessiz, içi tertemizdi."], [4, "Çok geniş. Köşesinde ufak bir çizik vardı, teslimde kendisi gösterdi."]],
  "kesim-makinesi": [[5, "Düğün etiketlerini bununla kestim. Program kurulumunda telefonda yardımcı oldu."], [4, "Kesimi çok temiz. Bıçağı değiştirmek gerekti, yedeğini de vermişti."]],
  matkap: [[5, "Rafları yarım günde taktım. Uçlar tamdı, iki batarya da doluydu."], [5, "Bir perde rayı için matkap almak istemiyordum, tam yerinde oldu. Çantası düzenliydi."]],
  "mini-projeksiyon": [[5, "Balkonda film gecesi yaptık. Görüntü karanlıkta gayet net, kablosu da uzundu."], [4, "Küçük odada çok iyi. Sesi kısık kalıyor, yanına hoparlör almak iyi olur."]],
  "parti-hoparloru": [[5, "Bahçedeki kutlamada sesi herkese yetti. Şarjı akşamdan gece yarısına kadar gitti."], [5, "Işıkları çocukların çok hoşuna gitti. Teslim saatine tam uydu."]],
  "dag-bisikleti": [[5, "Frenler ve vitesler yeni bakımdan çıkmış gibiydi. Seleyi boyuma göre ayarladı."], [4, "Patikada çok rahat. Lastik havası biraz düşüktü, pompasını da verdi."]],
  "guc-istasyonu": [[5, "Kampta iki gün telefon ve lamba çalıştırdık, şarjı bitmedi."], [4, "Elektrik kesintisinde işimizi gördü. Beklediğimden ağır ama taşınıyor."]],
  "grafik-tablet": [[5, "Çizim dersimin final ödevini bununla bitirdim. Kalem ucu yeniydi, ekranı çiziksizdi."], [5, "Almadan önce denemek istiyordum, üç gün yetti. Bağlantı ayarlarını mesajla anlattı."]],
  "kamp-vagonu": [[5, "Şemsiye, termos, sandalye, hepsi tek seferde plaja gitti. Katlanınca bagaja sığdı."], [4, "Kumda biraz zorlanıyor ama asfaltta çok rahat. Temiz teslim edildi."]],
  "yaka-mikrofonu": [[5, "Röportaj çekiminde ses tertemizdi. İki mikrofon da tam şarjlı geldi."], [4, "Rüzgârlı havada tüyleri çok işe yaradı. Telefon bağlantısı için ara kablo gerekebilir."]],
  "lazer-terazi": [[5, "Mutfak dolaplarını düz asabildik. Tripodu sağlam, çizgisi gündüz de görünüyor."], [5, "Fayans işi için iki gün kullandım. Nasıl ayarlandığını teslimde gösterdi."]],
  "buharli-temizleyici": [[5, "Taşınma temizliğinde banyo derzleri bembeyaz oldu. Başlıkları tamdı."], [4, "Zeminde çok iyi. Su haznesi küçük, arada doldurmak gerekiyor."]],
  "vr-gozlugu": [[5, "Çocuklar da biz de bayıldık. Lensleri tertemizdi, oyunların nasıl açıldığını anlattı."], [4, "Bir akşam için çok eğlenceli. Kumandanın biri için yedek pil bile koymuş."]],
  "piknik-seti": [[5, "Masa sağlam, sandalyeler rahat. Göl kenarında bütün gün kullandık."], [5, "Arabanın bagajında az yer kaplıyor. Temiz ve kuru teslim aldım."]],
  "fotograf-yazicisi": [[5, "Gezi fotoğraflarını hemen bastık, buzdolabı doldu. Telefonla eşleşmesi bir dakika sürdü."], [4, "Baskılar küçük ama renkleri güzel. Kağıdını yanında vermesi iyi oldu."]],
  "telefon-gimbali": [[5, "Yürürken çektiğim videolar hiç titremedi. Dengelemeyi teslimde birlikte yaptık."], [4, "Düğün videosu için aldım. Alışmak yarım saat sürüyor, sonra çok rahat."]],
  karaoke: [[5, "Akşamın yıldızı oldu. İki mikrofon da çalışıyor, sesi evde yetiyor."], [5, "Yılın en eğlenceli akşamıydı. Bağlantısını iki dakikada gösterdi, zamanında teslim etti."]],
  "basincli-yikama": [[5, "Balkon taşları yeni gibi oldu. Hortumu uzun, bütün başlıkları yanındaydı."], [4, "Arabayı yıkadım, çok güçlü. Biraz ses yapıyor, akşam saatine bırakmayın."]],
  padel: [[5, "İlk kez denedik, raketler hafif ve bakımlıydı. Üç top da yeniydi."], [5, "Kort saatimize yetişsin diye erken teslim etti. Raket almadan önce denemek için ideal."]],
  portbagaj: [[5, "Tatil yolunda bagaj derdimiz bitti. Takmamıza yardım etti, kilitleri sağlamdı."], [4, "Çok yer açtı. Takarken iki kişi olmak gerekiyor, bunu önceden haber verdi."]],
  zimpara: [[5, "Eski masayı bir günde zımparaladım. Toz torbası ortalığı temiz tuttu."], [4, "İşini görüyor. Kaba kum disk bitmek üzereydi, yenisini de getirdi."]],
  "aksiyon-kamerasi": [[5, "Denizde kullandık, tutacağı suyun üstünde kaldı. Görüntüler çok net."], [5, "Bataryası doluydu, hafıza kartı bile takılıydı. Sorduğum her şeye hemen yanıt verdi."]],
  "yaris-direksiyonu": [[5, "Oyundaki his bambaşka oldu. Pedallar kaymıyor, masaya bağlantısı sağlam."], [4, "Çok keyifli. Kurulum için geniş bir masa gerekiyor."]],
  "dj-kontrol": [[5, "Ev partisinde ilk kez denedim. Temel geçişleri bana beş dakikada gösterdi."], [4, "Tuşları gayet sağlam. Bilgisayara program kurmak gerekiyor, bağlantısını mesajla attı."]],
  "arac-buzdolabi": [[5, "Uzun yolda içecekler hep soğuktu. Çakmak kablosu da yanındaydı."], [4, "Kampta çok işe yaradı. Soğuması bir saat kadar sürüyor, erkenden çalıştırın."]],
  "boya-tabancasi": [[5, "Bahçe çitini öğleden sonra bitirdim. Haznesi temizdi, inceltme ayarını anlattı."], [3, "Boyayı güzel dağıtıyor ama ucu biraz tıkalıydı; temizleyince düzeldi."]],
  "seyahat-cantasi": [[5, "Üç günlük gezide kabin bagajı olarak kullandım. Bölmeleri çok kullanışlı."], [4, "Sırtta rahat duruyor. Dolunca biraz ağırlaşıyor ama fermuarları sağlam."]],
  "dikis-makinesi": [[5, "Perdeleri kendim kısalttım. İpliği nasıl geçireceğimi teslimde gösterdi."], [5, "Dikişi çok düzgün, kılavuzu da içindeydi. Bir aylık almak yerine iki gün yetti."]],
  "katlanir-bisiklet": [[5, "Katlayıp otobüse bindim, hiç sorun olmadı. Frenleri yeni ayarlanmıştı."], [4, "Şehir içinde çok pratik. Sele biraz sert ama kısa mesafede fark etmiyor."]],
  "islak-kuru-supurge": [[5, "Tadilattan sonraki alçı tozunu tek seferde aldı. Filtresi temizdi."], [4, "Su bastığında kurtarıcı oldu. Haznesi büyük, dolunca iki kişi boşaltın."]],
};
const GENEL = [
  [5, "Eşya fotoğraftaki gibiydi. Teslim de iade de beş dakika sürdü."], [5, "Çok güler yüzlü biri. Kapıya kadar indirdi, kullanımını anlattı."], [4, "Her şey yolundaydı, yalnız buluşma yerini bulmak biraz zaman aldı."],
  [5, "Mesajlara hemen döndü, istediğim saate göre ayarladı."], [4, "İyi durumda bir eşya. Kutusu eskiceydi ama içi eksiksizdi."],
  [5, "Satın almadan önce denemek istiyordum, kararımı kolaylaştırdı."], [5, "Teslimde birlikte kontrol ettik, iadede de aynı şekilde baktık. İçim rahat etti."], [4, "Fiyatına göre gayet iyi. Tekrar kiralarım."],
  [3, "Eşya iş gördü ama teslim yarım saat gecikti. Haber vermesi iyi oldu."], [5, "Bir günlük iş için almak yerine kiraladım, bütçem rahatladı."], [5, "Komşu gibi davrandı, iade saatini bir saat uzatmama izin verdi."],
  [4, "Sorunsuz bir kiralama oldu. Açıklamada yazan her şey doğruydu."], [5, "Temiz, bakımlı ve tam zamanında. Teşekkürler."], [5, "Kısa sürede yanıt verdi, aynı gün teslim alabildim."],
  [4, "Eşya iyi çalışıyor. Kullanım notu eklense daha da iyi olur."],
];
const SAHIPTEN = [
  [5, "Söylediği saatte geldi, eşyayı tertemiz geri getirdi."], [5, "İletişimi çok rahattı. Yine kiralamak isterse memnuniyetle veririm."], [4, "Yarım saat geç getirdi ama önceden haber verdi. Eşya sağlamdı."],
  [5, "Eşyama kendi eşyası gibi özen gösterdi."], [5, "Nasıl kullanılacağını dikkatle dinledi, hiçbir sorun yaşamadık."], [5, "İade ederken kontrolü birlikte yaptık, her şey tamdı."],
  [4, "Sorunsuz geçti. Çantasını biraz tozlu bıraktı, önemli değil."], [5, "Hızlı yanıt veren, dakik bir kiracı."], [5, "Güler yüzlü ve saygılı. Gönül rahatlığıyla tavsiye ederim."],
  [5, "Eşyayı silip kutusuna düzgünce yerleştirmiş, çok hoşuma gitti."], [4, "Teslim saatini bir kez değiştirdik, onun dışında her şey yolundaydı."], [5, "Zamanında aldı, zamanında getirdi. Teşekkürler."],
  [5, "İletişimi çok iyi, her adımda haber verdi."], [5, "Bir soru sordu, bir teşekkür etti. Bundan kolayı olmaz."],
];
const YAZISMA = [
  ["Merhaba, sabah onda alabilir miyim?", "Merhaba, olur. Gelmeden yazman yeterli.", "Tamamdır, teşekkürler."],
  ["Merhaba, hafta sonu için hâlâ müsait mi?", "Evet müsait, takvimde de açık görünüyor.", "Harika, talebi gönderiyorum."],
  ["Selam, kullanması zor mu? İlk kez deneyeceğim.", "Hiç zor değil, teslimde beş dakikada gösteririm.", "Süper, içim rahatladı."],
  ["Merhaba, iadeyi akşam yediden sonra yapsam olur mu?", "Olur, sekize kadar evdeyim.", "Çok teşekkür ederim."],
  ["Merhaba, yanında ek bir şey almam gerekir mi?", "Gerekmez, hepsi çantasında.", "Anlaştık, görüşürüz."],
  ["Merhaba, teslim için nerede buluşalım?", "Mahalledeki parkın girişi uygun olur mu?", "Olur, orada olurum."],
];
const YANIT_DK = [6, 12, 18, 25, 40, 55, 75, 130];
const ANAHTAR = "demo-gecmis-";

const an = (gun, saat, dk = 0) => `${gun}T${String(saat).padStart(2, "0")}:${String(dk).padStart(2, "0")}:00.000Z`;
const dkEkle = (t, dk) => new Date(Date.parse(t) + dk * 60000).toISOString();
function rastgele(tohum) { // mulberry32: aynı tohum hep aynı diziyi verir
  let t = tohum;
  return () => { t = (t + 0x6d2b79f5) | 0; let x = Math.imul(t ^ (t >>> 15), 1 | t); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}

/** @returns {{ kiralama: number, degerlendirme: number, mesaj: number }} bu çalıştırmada eklenenler */
export function demoGecmisEkle(db, { komisyonBp = 1000, bugun = bugunTR() } = {}) {
  const ilanlar = db.prepare(`SELECT l.id, l.owner_id, l.daily_price_kurus, l.deposit_kurus, d.demo_id, substr(max(coalesce(l.published_at, l.created_at), u.created_at), 1, 10) AS ilk
      FROM listings l JOIN users u ON u.id = l.owner_id JOIN demo_catalog_items d ON d.listing_id = l.id
     WHERE l.status = 'published' AND l.deleted_at IS NULL AND l.is_demo = 1 AND u.is_demo = 1 AND u.status = 'active'
       AND NOT EXISTS (SELECT 1 FROM rentals r WHERE r.listing_id = l.id AND r.request_key LIKE '${ANAHTAR}%') ORDER BY l.id`).all();
  const sonuc = { kiralama: 0, degerlendirme: 0, mesaj: 0 };
  if (!ilanlar.length) return sonuc;
  const uyeler = db.prepare(`SELECT u.id, substr(u.created_at, 1, 10) AS uyelik, EXISTS (SELECT 1 FROM listings l JOIN demo_catalog_items d ON d.listing_id = l.id WHERE l.owner_id = u.id) AS kesfet
      FROM users u WHERE u.is_demo = 1 AND u.status = 'active' AND NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id) ORDER BY u.id`).all();
  const engelli = new Set(db.prepare("SELECT blocker_id || '-' || blocked_id AS k FROM user_blocks UNION SELECT blocked_id || '-' || blocker_id FROM user_blocks").all().map((x) => x.k));
  const dolu = db.prepare(`SELECT 1 FROM rentals WHERE listing_id = ?1 AND start_date <= ?3 AND end_date >= ?2 UNION ALL
                           SELECT 1 FROM availability_blocks WHERE listing_id = ?1 AND start_date <= ?3 AND end_date >= ?2 LIMIT 1`);
  const kira = db.prepare(`INSERT INTO rentals (listing_id, renter_id, owner_id, start_date, end_date, days, status, payment_status,
      daily_price_kurus, subtotal_kurus, commission_rate_bp, commission_kurus, owner_earning_kurus, deposit_kurus, total_kurus, request_key,
      approved_at, confirmed_at, pickup_planned_at, pickup_actual_at, return_planned_at, return_actual_at,
      handover_owner_at, handover_renter_at, return_owner_at, return_renter_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 'completed', 'paid', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const yorum = db.prepare("INSERT INTO reviews (rental_id, author_id, subject_user_id, direction, rating, body, is_demo, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)");
  const konusma = db.prepare("INSERT INTO conversations (rental_id, last_message_at, created_at, updated_at) VALUES (?, ?, ?, ?)");
  const mesaj = db.prepare("INSERT INTO messages (conversation_id, sender_id, client_key, body, created_at) VALUES (?, ?, ?, ?, ?)");
  const okundu = db.prepare("INSERT OR REPLACE INTO conversation_reads (conversation_id, user_id, last_read_message_id, updated_at) VALUES (?, ?, ?, ?)");

  const r0 = rastgele(20261228);
  const agirlik = new Map(uyeler.map((u) => [u.id, (u.kesfet ? 1 : 0.5) * (0.3 + 2.7 * r0() ** 2)])); // kimi sık, kimi seyrek kiralar: puanlar birbirinden farklı çıkar
  const alinan = new Map(); // kişiye aynı cümle iki kez yazılmaz
  const sec = (rnd, havuz, kisi) => {
    const g = alinan.get(kisi) ?? alinan.set(kisi, new Set()).get(kisi);
    const kalan = havuz.filter(([, m]) => !g.has(m));
    const s = kalan.length ? kalan[Math.floor(rnd() * kalan.length)] : null;
    if (s) g.add(s[1]);
    return s;
  };

  transaction(db, () => {
    for (const l of ilanlar) {
      const rnd = rastgele(l.id * 7919 + 20261228);
      const ozel = [...(ESYA[l.demo_id.replace(/^bv36-/, "")] ?? [])];
      const son = gunEkle(bugun, -2), pencere = gunFarki(l.ilk, son);
      const adet = Math.min(3 + Math.floor(rnd() * 5), Math.floor(pencere / 6));
      const dilim = pencere / Math.max(1, adet); // kiralamalar yayından bugüne eşit dilimlere dağılır
      const kiracilar = new Set();
      for (let i = 0; i < adet; i++) {
        const gun = 1 + Math.floor(rnd() * 3);
        const bas = gunEkle(l.ilk, Math.max(3, Math.floor(dilim * i + 1 + rnd() * Math.max(0, dilim - gun - 1)))), bit = gunEkle(bas, gun);
        if (bit > son || dolu.get(l.id, bas, bit)) continue;
        const adaylar = uyeler.filter((u) => u.id !== l.owner_id && !kiracilar.has(u.id) && u.uyelik < gunEkle(bas, -3) && !engelli.has(`${u.id}-${l.owner_id}`));
        if (!adaylar.length) continue;
        let z = rnd() * adaylar.reduce((t, u) => t + agirlik.get(u.id), 0);
        const kiraci = (adaylar.find((u) => (z -= agirlik.get(u.id)) <= 0) ?? adaylar.at(-1)).id;
        kiracilar.add(kiraci);

        const ara = l.daily_price_kurus * gun, kom = Math.floor((ara * komisyonBp + 5000) / 10000);
        const talep = an(gunEkle(bas, -2), 7 + Math.floor(rnd() * 11), Math.floor(rnd() * 60));
        const onay = dkEkle(talep, 10 + Math.floor(rnd() * 110)), teslim = an(bas, 8 + Math.floor(rnd() * 3), 30 * Math.floor(rnd() * 2)), iade = an(bit, 15 + Math.floor(rnd() * 3), 30 * Math.floor(rnd() * 2));
        const rid = Number(kira.run(l.id, kiraci, l.owner_id, bas, bit, gun, l.daily_price_kurus, ara, komisyonBp, kom, ara - kom, l.deposit_kurus ?? 0, ara, `${ANAHTAR}${String(l.id).padStart(6, "0")}-${i + 1}`,
          onay, dkEkle(onay, 20), teslim, teslim, iade, iade, teslim, teslim, iade, iade, talep, iade).lastInsertRowid);
        sonuc.kiralama++;

        const [soru, cevap, tesekkur] = YAZISMA[Math.floor(rnd() * YAZISMA.length)];
        const m1 = dkEkle(onay, 25), m2 = dkEkle(m1, YANIT_DK[Math.floor(rnd() * YANIT_DK.length)]), m3 = dkEkle(m2, 9);
        const k = Number(konusma.run(rid, m3, m1, m3).lastInsertRowid), no = (n) => `${ANAHTAR}${String(rid).padStart(6, "0")}-${n}`;
        mesaj.run(k, kiraci, no(1), soru, m1);
        mesaj.run(k, l.owner_id, no(2), cevap, m2);
        const enSon = Number(mesaj.run(k, kiraci, no(3), tesekkur, m3).lastInsertRowid);
        okundu.run(k, kiraci, enSon, m3); okundu.run(k, l.owner_id, enSon, m3);
        sonuc.mesaj += 3;

        // İlk iki yorum eşyaya özeldir; sonrakilerin bir kısmı yorumsuz kalır (gerçekte de herkes yazmaz)
        const y1 = ozel.length && i < 2 ? ozel.splice(Math.floor(rnd() * ozel.length), 1)[0] : rnd() < 0.8 ? sec(rnd, GENEL, l.owner_id) : null;
        if (y1) { const t = dkEkle(iade, 60 + Math.floor(rnd() * 1300)); yorum.run(rid, kiraci, l.owner_id, "renter_to_owner", y1[0], y1[1], t, t); sonuc.degerlendirme++; }
        const y2 = rnd() < 0.75 ? sec(rnd, SAHIPTEN, kiraci) : null;
        if (y2) { const t = dkEkle(iade, 90 + Math.floor(rnd() * 1300)); yorum.run(rid, l.owner_id, kiraci, "owner_to_renter", y2[0], y2[1], t, t); sonuc.degerlendirme++; }
      }
    }
    if (sonuc.kiralama) audit(db, { action: "seed.loaded", metadata: { part: "demo-gecmis", rentals: sonuc.kiralama, reviews: sonuc.degerlendirme } });
  });
  return sonuc;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const vt = process.env.DATABASE_PATH;
  if (!vt || !existsSync(vt) || path.basename(vt) === "bendevar-dev.sqlite") {
    console.error("DATABASE_PATH açıkça verilmeli; asıl geliştirme veri tabanına yazılmaz.");
    process.exit(1);
  }
  const db = openDatabase(vt);
  console.log("Eklenen örnek geçmiş:", demoGecmisEkle(db));
  db.close();
}
