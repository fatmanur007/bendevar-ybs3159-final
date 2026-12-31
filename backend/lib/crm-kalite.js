/* =====================================================================
   CRM veri kalitesi denetimleri ve veri profili (backend/lib/crm-kalite.js) · P16, P18-A
   ---------------------------------------------------------------------
   sentetikDenetim(db, dsId)  Hafta 11 adım 06'nın 16 bağımsız denetimi, verilen veri seti sürümünde.
                              Ham crm_syn_* tablolarını okur: eski sürüm de aynı denetimden geçebilir.
                              Hacim ve oran denetimleri referans döneme (1 Ocak – 31 Ekim) bakar; günlük devam hariç.
   butunlukDenetimi(...)      BendeVar'a özgü bütünlük: web hesabı ↔ müşteri, komisyon, ölçü zinciri, RFM.
   veriProfili(db, dsId)      Hedef ve gerçekleşen karşılaştırması.
   Her sonuç: { code, name, rule, observed, status: pass | fail | not_run, errors, samples[], pass }
   ===================================================================== */

import { KOPUK_KIRALAMA_SQL } from "./crm-esleme.js";
import { DEMO_KAPSAM } from "../../database/analitik-demo.js";
import { gunEkle } from "./tarih.js";
import { donemOlculeri, rfmHesapla, rfmOzeti } from "./crm-metrik.js";

/** Referans dönemin bittiği an (31 Ekim 24:00, Türkiye). Sonrası günlük devamdır. */
const SINIR = new Date(Date.parse(`${gunEkle(DEMO_KAPSAM.bit, 1)}T00:00:00+03:00`)).toISOString();
const TR = (alan) => `date(${alan}, '+3 hours')`;

/** BendeVar'a uyarlanmış kabul aralıkları. Gerekçeleri docs/v2/p18-a-veri-raporu.md §3. */
export const KABUL = Object.freeze({
  musteri: { hedef: 800, alt: 720, ust: 880 },
  kesinlesen: { hedef: 2500, alt: 1500, ust: 3000 },
  iptalOrani: { alt: 3, ust: 6 },
  ortalamaTutar: { alt: 250, ust: 550, hoca: [350, 450] },
});

const sonuc = (code, name, rule, { observed, errors = 0, samples = [], notRun = null }) => ({
  code, name, rule, observed: notRun ?? observed, status: notRun ? "not_run" : errors === 0 ? "pass" : "fail",
  errors: notRun ? null : errors, samples: samples.slice(0, 3), pass: !notRun && errors === 0,
});
const yuzde = (pay, payda) => (payda ? Math.round((pay * 1000) / payda) / 10 : null);
/** Türkçe yüzde metni: %3,7 */
const yz = (pay, payda) => (payda ? `%${yuzde(pay, payda).toLocaleString("tr-TR")}` : "—");
const tl = (kurus) => `${(kurus / 100).toLocaleString("tr-TR", { maximumFractionDigits: 2 })} TL`;

/** Veri setinin talep sonucu kaydı var mı (sürüm 2). Sürüm 1'de sahip kararı tutulmuyordu. */
const kararVar = (db, ds) => db.prepare("SELECT count(*) AS n FROM crm_syn_rentals WHERE dataset_id = ? AND decision IS NOT NULL").get(ds).n > 0;

/** Referans döneme ait temel sayılar; profil ve denetimler aynı sayıları kullanır. */
function olgular(db, ds) {
  const g = (sql) => db.prepare(sql).get(ds, SINIR);
  const a = (sql) => db.prepare(sql).all(ds, SINIR);
  const karar = kararVar(db, ds);
  const talep = g("SELECT count(*) AS n FROM crm_syn_rentals WHERE dataset_id = ?1 AND created_at < ?2").n;
  // Karar, kesitten ÖNCE verildiyse referans döneme sayılır. Kesitte kararı bekleyen talep ("bekleyen") ayrı durur;
  // günlük devam o talebe Kasım'da karar verse de Ocak–Ekim sayıları değişmez.
  const sonuclar = g(`SELECT sum(decision = 'approved' AND decided_at < ?2) AS onay, sum(decision = 'rejected' AND decided_at < ?2) AS ret,
                             sum(decision = 'expired' AND decided_at < ?2) AS sure, sum(decision IS NULL OR decided_at >= ?2) AS bekleyen,
                             sum(decision = 'approved' AND decided_at < ?2 AND status = 'cancelled') AS iptal, sum(status = 'cancelled') AS tumIptal,
                             sum(status <> 'cancelled') AS iptalDisi
                        FROM crm_syn_rentals WHERE dataset_id = ?1 AND created_at < ?2`);
  // Geçerli kiralama: tamamlandı, net > 0, tamamlanma referans dönemde
  const gecerli = a(`SELECT r.external_ref AS ref, r.renter_customer_id AS kisi, substr(${TR("r.completed_at")}, 1, 7) AS ay,
                            sum(i.days * i.daily_price_kurus - i.discount_kurus - i.refund_kurus) AS net,
                            group_concat(DISTINCT l.category) AS kategoriler
                       FROM crm_syn_rentals r JOIN crm_syn_rental_items i ON i.rental_id = r.id JOIN crm_syn_listings l ON l.id = i.listing_id
                      WHERE r.dataset_id = ?1 AND r.status = 'completed' AND r.completed_at < ?2
                      GROUP BY r.id HAVING net > 0`);
  const musteri = g("SELECT count(*) AS n FROM crm_customers WHERE dataset_id = ?1 AND created_at < ?2").n;
  const hicTalep = g(`SELECT count(*) AS n, sum(c.customer_kind = 'owner') AS sahip FROM crm_customers c
                       WHERE c.dataset_id = ?1 AND c.created_at < ?2
                         AND NOT EXISTS (SELECT 1 FROM crm_syn_rentals r WHERE r.renter_customer_id = c.id AND r.created_at < ?2)`);
  const talepler = g(`SELECT count(*) AS n, sum(first_response_at IS NOT NULL) AS yanitli,
                             sum(first_response_at > strftime('%Y-%m-%dT%H:%M:%fZ', created_at, '+' || CASE priority WHEN 'high' THEN 24 WHEN 'normal' THEN 48 ELSE 72 END || ' hours')) AS asan
                        FROM crm_syn_tickets WHERE dataset_id = ?1 AND created_at < ?2`);
  const yanitSaat = a(`SELECT (julianday(first_response_at) - julianday(created_at)) * 24 AS s FROM crm_syn_tickets
                        WHERE dataset_id = ?1 AND created_at < ?2 AND first_response_at IS NOT NULL ORDER BY s`).map((x) => x.s);
  const kampanya = db.prepare("SELECT count(*) AS n FROM crm_syn_campaigns WHERE dataset_id = ? AND start_date <= ?").get(ds, DEMO_KAPSAM.bit).n;
  const ilan = g("SELECT count(*) AS n FROM crm_syn_listings WHERE dataset_id = ?1 AND created_at < ?2").n;
  const aylik = new Map();
  for (const x of gecerli) {
    const m = aylik.get(x.ay) ?? { n: 0, net: 0, kategori: new Set() };
    m.n += 1; m.net += x.net;
    for (const k of x.kategoriler.split(",")) m.kategori.add(k);
    aylik.set(x.ay, m);
  }
  const kisiBasi = new Map();
  for (const x of gecerli) kisiBasi.set(x.kisi, (kisiBasi.get(x.kisi) ?? 0) + 1);
  return { karar, talep, ...sonuclar, gecerli, musteri, hicTalep, talepler, yanitSaat, kampanya, ilan, aylik, kisiBasi };
}

/** Hafta 11 · adım 06: 16 bağımsız denetim. */
export function sentetikDenetim(db, ds) {
  const o = olgular(db, ds);
  const satir = (sql, ...p) => db.prepare(sql).all(ds, ...p);
  const ornek = (rows) => rows.map((x) => x.ref);
  const K = KABUL;
  const out = [];

  out.push(sonuc("K01", "Müşteri sayısı", `${K.musteri.alt}–${K.musteri.ust} kişi (hedef ${K.musteri.hedef})`,
    { observed: `${o.musteri} kişi`, errors: o.musteri >= K.musteri.alt && o.musteri <= K.musteri.ust ? 0 : 1 }));

  const kesin = o.karar ? o.onay : o.iptalDisi;
  out.push(sonuc("K02", "Kesinleşen kiralama hacmi (siparişin karşılığı)", `${K.kesinlesen.alt.toLocaleString("tr-TR")}–${K.kesinlesen.ust.toLocaleString("tr-TR")} (hocanın hedefi ~${K.kesinlesen.hedef.toLocaleString("tr-TR")})`,
    { observed: `${kesin} kesinleşen, ${o.talep} talep${o.karar ? "" : " (sürüm 1: sahip kararı yok, iptal dışı talepler sayıldı)"}`, errors: kesin >= K.kesinlesen.alt && kesin <= K.kesinlesen.ust ? 0 : 1 }));

  const cakisan = satir(`SELECT a.external_ref || ' ↔ ' || b.external_ref AS ref FROM crm_syn_rentals a
      JOIN crm_syn_rental_items ia ON ia.rental_id = a.id JOIN crm_syn_rental_items ib ON ib.listing_id = ia.listing_id
      JOIN crm_syn_rentals b ON b.id = ib.rental_id AND b.id > a.id
     WHERE a.dataset_id = ?1 AND a.status NOT IN ('cancelled', 'pending') AND b.status NOT IN ('cancelled', 'pending')
       AND a.start_date < b.end_date AND b.start_date < a.end_date`);
  out.push(sonuc("K03", "Takvim çakışması yok (rezervasyonun karşılığı)", "Aynı eşya aynı günlerde iki kesinleşen kiralamada olamaz",
    { observed: `${cakisan.length} çakışma`, errors: cakisan.length, samples: ornek(cakisan) }));

  const tekrar = satir(`SELECT external_ref AS ref FROM (
      SELECT external_ref FROM crm_customers WHERE dataset_id = ?1 UNION ALL SELECT external_ref FROM crm_syn_rentals WHERE dataset_id = ?1
      UNION ALL SELECT external_ref FROM crm_syn_listings WHERE dataset_id = ?1 UNION ALL SELECT external_ref FROM crm_syn_tickets WHERE dataset_id = ?1)
     GROUP BY external_ref HAVING count(*) > 1`);
  out.push(sonuc("K04", "Kimlikler benzersiz", "Müşteri, kiralama, ilan ve talep kimliği veri setinde bir kez geçer",
    { observed: `${tekrar.length} tekrar eden kimlik`, errors: tekrar.length, samples: ornek(tekrar) }));

  const eksik = satir(`SELECT external_ref AS ref FROM crm_syn_rentals WHERE dataset_id = ?1 AND (created_at = '' OR start_date = '' OR end_date = '' OR channel = '')
     UNION ALL SELECT external_ref FROM crm_customers WHERE dataset_id = ?1 AND (display_name IS NULL OR created_at = '' OR acquisition_channel IS NULL)
     UNION ALL SELECT external_ref FROM crm_syn_tickets WHERE dataset_id = ?1 AND (category = '' OR created_at = '')`);
  out.push(sonuc("K05", "Zorunlu alanlar dolu", "Kayıt anı, tarih, kanal, ad ve kategori boş olamaz",
    { observed: `${eksik.length} eksik alanlı kayıt`, errors: eksik.length, samples: ornek(eksik) }));

  const fk = db.prepare("PRAGMA foreign_key_check").all().length;
  const yabanci = satir(`SELECT r.external_ref AS ref FROM crm_syn_rentals r JOIN crm_customers k ON k.id = r.renter_customer_id JOIN crm_customers s ON s.id = r.owner_customer_id
     WHERE r.dataset_id = ?1 AND (k.dataset_id IS NOT r.dataset_id OR s.dataset_id IS NOT r.dataset_id)
     UNION ALL SELECT t.external_ref FROM crm_syn_tickets t JOIN crm_customers k ON k.id = t.customer_id WHERE t.dataset_id = ?1 AND k.dataset_id IS NOT t.dataset_id`);
  out.push(sonuc("K06", "Yabancı anahtarlar sağlam", "Her başvuru var olan bir kayda ve aynı veri seti sürümüne gider",
    { observed: `${fk} anahtar ihlali, ${yabanci.length} sürümler arası bağ`, errors: fk + yabanci.length, samples: ornek(yabanci) }));

  const tur = satir(`SELECT external_ref AS ref FROM crm_syn_rentals WHERE dataset_id = ?1 AND (julianday(created_at) IS NULL OR date(start_date) IS NOT start_date
       OR (completed_at IS NOT NULL AND julianday(completed_at) IS NULL) OR (decided_at IS NOT NULL AND julianday(decided_at) IS NULL))
     UNION ALL SELECT r.external_ref FROM crm_syn_rental_items i JOIN crm_syn_rentals r ON r.id = i.rental_id WHERE r.dataset_id = ?1
       AND (typeof(i.daily_price_kurus) <> 'integer' OR typeof(i.days) <> 'integer' OR typeof(i.refund_kurus) <> 'integer')`);
  out.push(sonuc("K07", "Alan türleri ve biçimleri doğru", "Tarihler ISO biçiminde, tutar ve gün tam sayı (kuruş)",
    { observed: `${tur.length} hatalı alan`, errors: tur.length, samples: ornek(tur) }));

  const durum = satir(`SELECT external_ref AS ref FROM crm_syn_rentals WHERE dataset_id = ?1 AND (
         (decision IN ('rejected', 'expired') AND status <> 'cancelled')
      OR (decision IS NULL AND ?2 = 1 AND status <> 'pending')
      OR (cancelled_by IS NOT NULL AND (status <> 'cancelled' OR decision IS NOT 'approved'))
      OR (status IN ('completed', 'refunded')) <> (completed_at IS NOT NULL))`, o.karar ? 1 : 0);
  out.push(sonuc("K08", "Durumlar geçerli ve birbiriyle tutarlı", "Reddedilen ve süresi dolan talep kiralamaya dönüşmez; iptal edenin adı yalnız onaylanmış iptalde",
    { observed: `${durum.length} tutarsız durum`, errors: durum.length, samples: ornek(durum) }));

  const aralik = satir(`SELECT r.external_ref AS ref FROM crm_syn_rentals r JOIN crm_datasets d ON d.id = r.dataset_id WHERE r.dataset_id = ?1
      AND (r.start_date < d.scope_start OR ${TR("r.created_at")} > d.scope_end OR ${TR("r.completed_at")} > d.scope_end)`);
  out.push(sonuc("K09", "Kayıtlar kapsam tarihleri içinde", "Başlangıç kapsamdan önce, kayıt ve tamamlanma kapsamdan sonra olamaz",
    { observed: `${aralik.length} kapsam dışı`, errors: aralik.length, samples: ornek(aralik) }));

  const sira = satir(`SELECT external_ref AS ref FROM crm_syn_rentals WHERE dataset_id = ?1 AND (${TR("created_at")} > start_date OR decided_at < created_at
         OR ${TR("completed_at")} < start_date OR refunded_at < completed_at)
     UNION ALL SELECT external_ref FROM crm_syn_tickets WHERE dataset_id = ?1 AND (resolved_at < created_at OR first_response_at < created_at OR resolved_at < first_response_at)`);
  out.push(sonuc("K10", "Olaylar doğru sırada", "Talep ≤ karar ≤ alış ≤ iade ≤ geri ödeme; destekte açılış ≤ ilk yanıt ≤ çözüm",
    { observed: `${sira.length} sıra hatası`, errors: sira.length, samples: ornek(sira) }));

  const miktar = satir(`SELECT r.external_ref AS ref FROM crm_syn_rental_items i JOIN crm_syn_rentals r ON r.id = i.rental_id WHERE r.dataset_id = ?1
      AND (i.days NOT BETWEEN 1 AND 30 OR i.daily_price_kurus NOT BETWEEN 1000 AND 500000 OR i.days <> julianday(r.end_date) - julianday(r.start_date))`);
  out.push(sonuc("K11", "Gün ve fiyat aralıkta", "Kiralama 1–30 gün, günlük fiyat 10–5.000 TL, gün sayısı tarihlerle aynı",
    { observed: `${miktar.length} aralık dışı kalem`, errors: miktar.length, samples: ornek(miktar) }));

  const hesap = satir(`SELECT r.external_ref AS ref FROM crm_syn_rental_items i JOIN crm_syn_rentals r ON r.id = i.rental_id JOIN crm_datasets d ON d.id = r.dataset_id
     WHERE r.dataset_id = ?1 AND (i.discount_kurus + i.refund_kurus > i.days * i.daily_price_kurus OR i.commission_bp <> d.commission_bp
        OR (r.status = 'refunded' AND i.refund_kurus <> i.days * i.daily_price_kurus - i.discount_kurus)
        OR (r.status NOT IN ('completed', 'refunded') AND i.refund_kurus > 0))`);
  out.push(sonuc("K12", "Toplam ve kalem aritmetiği", "Brüt − indirim − iade ≥ 0; komisyon oranı veri setiyle aynı (%10); tam iadede net 0; tamamlanmayanda iade yok",
    { observed: `${hesap.length} hatalı kalem`, errors: hesap.length, samples: ornek(hesap) }));

  const aylar = [...o.aylik.entries()].sort();
  const aov = aylar.map(([ay, m]) => [ay, m.net / m.n / 100]);
  const disarida = aov.filter(([, v]) => v < K.ortalamaTutar.alt || v > K.ortalamaTutar.ust);
  const enAz = aov.reduce((a, b) => (b[1] < a[1] ? b : a), aov[0] ?? ["—", 0]);
  const enCok = aov.reduce((a, b) => (b[1] > a[1] ? b : a), aov[0] ?? ["—", 0]);
  const genel = o.gecerli.length ? o.gecerli.reduce((t, x) => t + x.net, 0) / o.gecerli.length : 0;
  out.push(sonuc("K13", "Ortalama kiralama tutarı makul", `Her ay ${K.ortalamaTutar.alt}–${K.ortalamaTutar.ust} TL (katalog fiyatı × kiralama süresinden; hocanın 350–450 TL'si restoran hesabı)`,
    { observed: `Genel ${tl(genel)}; aylık ${enAz[1].toFixed(0)} TL (${enAz[0]}) – ${enCok[1].toFixed(0)} TL (${enCok[0]})`, errors: disarida.length, samples: disarida.map(([ay, v]) => `${ay}: ${v.toFixed(0)} TL`) }));

  out.push(o.karar
    ? sonuc("K14", "İptal oranı (onaydan sonra)", `%${K.iptalOrani.alt}–${K.iptalOrani.ust}; sahibin reddi ve süresi dolan talep ayrı izlenir`,
        { observed: `${yz(o.iptal, o.onay)} (${o.iptal} / ${o.onay} onay); ret ${yz(o.ret, o.talep)}, süresi dolan ${yz(o.sure, o.talep)}`,
          errors: yuzde(o.iptal, o.onay) >= K.iptalOrani.alt && yuzde(o.iptal, o.onay) <= K.iptalOrani.ust ? 0 : 1 })
    : sonuc("K14", "İptal oranı (onaydan sonra)", `%${K.iptalOrani.alt}–${K.iptalOrani.ust}`,
        { notRun: `Ölçülemedi: bu sürümde sahip kararı kaydı yok, iptal ile ret ayrılamıyor. Bütün iptaller / talepler = ${yz(o.tumIptal, o.talep)}.` }));

  const azKategori = aylar.filter(([, m]) => m.kategori.size < 4).map(([ay, m]) => `${ay}: ${m.kategori.size} kategori`);
  const kisiler = [...o.kisiBasi.values()];
  const tek = yuzde(kisiler.filter((x) => x === 1).length, kisiler.length);
  const tekrarli = yuzde(kisiler.filter((x) => x >= 2).length, kisiler.length);
  const dengesiz = tek < 20 || tekrarli < 20;
  out.push(sonuc("K15", "Çeşitlilik ve aylık hacim", "Her ay geçerli kiralama var ve en az 4 kategori; tek ve tekrar kiralayan ikisi de en az %20",
    { observed: `${aylar.length} ay, en az ${aylar.length ? Math.min(...aylar.map(([, m]) => m.kategori.size)) : 0} kategori; tek %${tek?.toLocaleString("tr-TR")}, tekrar %${tekrarli?.toLocaleString("tr-TR")}`,
      errors: azKategori.length + (aylar.length < 10 ? 1 : 0) + (dengesiz ? 1 : 0), samples: azKategori }));

  const kimlik = satir(`SELECT external_ref AS ref FROM crm_customers WHERE dataset_id = ?1 AND (user_id IS NOT NULL OR email IS NOT NULL OR display_name NOT LIKE '%(sentetik %)')`);
  out.push(sonuc("K16", "Sentetik kimlik", "Sentetik kişinin e-postası ve site hesabı yok, adı “sentetik” etiketi taşır",
    { observed: `${kimlik.length} etiketsiz ya da hesaba bağlı kayıt`, errors: kimlik.length, samples: ornek(kimlik) }));
  return out;
}

/** BendeVar'a özgü bütünlük denetimleri (web ve sentetik). */
export function butunlukDenetimi(db, crm, sentetik) {
  const say = (sql) => db.prepare(`SELECT count(*) AS n FROM (${sql})`).get().n;
  const t = (code, name, rule, errors) => sonuc(code, name, rule, { observed: `${errors} hatalı kayıt`, errors });
  const out = [
    t("BV01", "Her web hesabının tek müşteri kaydı var", "Site hesabı ↔ CRM müşterisi bire bir", say("SELECT u.id FROM users u WHERE (SELECT count(*) FROM crm_customers k WHERE k.user_id = u.id) <> 1")),
    t("BV02", "Aynı e-posta iki müşteride değil", "CRM'de eklenen kişi, aynı e-postayla açılan hesaba bağlanır", say("SELECT k.id FROM crm_customers k JOIN users u ON u.email = k.email WHERE k.user_id IS NOT u.id")),
    t("BV03", "İptal ve tam iade geçerli kiralama sayılmıyor", "Gelire yalnız tamamlanmış ve ödemesi alınmış kiralama girer", say("SELECT id FROM crm_v_rentals WHERE is_settled AND (status IN ('cancelled', 'rejected', 'expired') OR payment_status = 'refunded')")),
    t("BV04", "Komisyon net tutarı aşmıyor", "Komisyon ≤ net, net ≥ 0", say("SELECT rental_id FROM crm_v_rental_items WHERE commission_kurus > net_kurus OR net_kurus < 0")),
    t("BV09", "Her site kiralaması CRM'de bir kez görünüyor", "Site kiralaması ↔ CRM kiralaması bire bir; tutarı da aynıdır", say(KOPUK_KIRALAMA_SQL) + say(`SELECT r.id FROM rentals r JOIN crm_v_rental_items i ON i.source = 'web' AND i.rental_id = r.id WHERE i.gross_kurus <> r.subtotal_kurus OR i.discount_kurus <> r.discount_kurus`)),
    t("BV05", "Çözülen web talebinin çözüm anı var", "Durum ‘çözüldü’ ise çözüm anı dolu", say("SELECT id FROM support_tickets WHERE status = 'resolved' AND resolved_at IS NULL")),
  ];
  for (const ad of ["web", ...(sentetik ? ["synthetic"] : [])]) {
    const k = crm.kaynakAl(ad);
    const etiket = ad === "web" ? "web" : "sentetik";
    const d = donemOlculeri(k.veri, { bas: k.kapsam.bas, bit: k.kapsam.bit });
    out.push(t(`BV06-${etiket}`, `Brüt − indirim − iade = net = komisyon + sahip payı (${etiket})`, "Bütün kapsamda ölçü zinciri kapanır",
      d.grossKurus - d.discountKurus - d.refundKurus === d.netVolumeKurus && d.commissionKurus + d.ownerEarningKurus === d.netVolumeKurus ? 0 : 1));
    const o = rfmOzeti(rfmHesapla(k.veri.rentals, k.kapsam.bit), 0);
    out.push(t(`BV07-${etiket}`, `RFM matrisi her kiralayanı bir kez sayıyor (${etiket})`, "Hücre toplamı = segment toplamı = kiralayan sayısı",
      o.matrix.reduce((x, y) => x + y.customers, 0) === o.total && o.segments.reduce((x, y) => x + y.customers, 0) === o.total ? 0 : 1));
  }
  if (sentetik) {
    out.push(t("BV08", "Sentetik kalem, kiralamanın sahibine ait", "Bir kiralamadaki bütün eşyalar aynı sahibindir",
      say("SELECT i.id FROM crm_syn_rental_items i JOIN crm_syn_rentals r ON r.id = i.rental_id JOIN crm_syn_listings l ON l.id = i.listing_id WHERE l.owner_customer_id <> r.owner_customer_id")));
  }
  return out;
}

/** Sistem ekranının tek listesi: 16 ders denetimi (sentetik yoksa “çalıştırılmadı”) + bütünlük denetimleri. */
export function crmKalite(db, crm, sentetik) {
  const ders = sentetik
    ? sentetikDenetim(db, crm.kaynakAl("synthetic").dataset.id)
    : Array.from({ length: 16 }, (_, i) => sonuc(`K${String(i + 1).padStart(2, "0")}`, "Sentetik veri denetimi", "—", { notRun: "Sentetik veri yüklü değil." }));
  return [...ders.map((x) => ({ ...x, group: "course" })), ...butunlukDenetimi(db, crm, sentetik).map((x) => ({ ...x, group: "integrity" }))];
}

/** Hedef ve gerçekleşen karşılaştırması (referans dönem). */
export function veriProfili(db, ds) {
  const o = olgular(db, ds);
  const K = KABUL;
  const sapma = (g, h) => (h ? `${g >= h ? "+" : "−"}%${(Math.abs(Math.round(((g - h) * 1000) / h)) / 10).toLocaleString("tr-TR")}` : null);
  const kisiler = [...o.kisiBasi.values()];
  const aylar = [...o.aylik.entries()].sort();
  const medyan = o.yanitSaat.length ? o.yanitSaat[o.yanitSaat.length >> 1] : null;
  const kesin = o.karar ? o.onay : o.iptalDisi;
  const genel = o.gecerli.length ? o.gecerli.reduce((t, x) => t + x.net, 0) / o.gecerli.length / 100 : null;
  return [
    { metric: "Müşteri", target: "800", actual: o.musteri, deviation: sapma(o.musteri, 800) },
    { metric: "Kesinleşen kiralama (hocanın “sipariş”i)", target: "~2.500", actual: kesin, deviation: sapma(kesin, 2500), note: "BendeVar'da kiralama sıklığı restoran ziyaretinden düşüktür; kabul aralığı 1.500–3.000." },
    { metric: "Kiralama talebi (tümü)", target: "Hedef yok", actual: o.talep, note: o.karar ? `${o.onay} onay + ${o.ret} ret + ${o.sure} süresi doldu + ${o.bekleyen} kesitte karar bekliyor` : "Reddedilen ve süresi dolan talepler dahil." },
    { metric: "Rezervasyon", target: "~1.200", actual: null, note: "BendeVar'da ayrı rezervasyon yok: her talep alış ve iade tarihi taşır." },
    { metric: "Onaydan sonra iptal", target: "%3–6", actual: o.karar ? `${yz(o.iptal, o.onay)}` : null, note: o.karar ? `${o.iptal} iptal / ${o.onay} onaylanan talep (payda: sahibin onayladığı talepler)` : `Ölçülemez; bütün iptaller ${yz(o.tumIptal, o.talep)}` },
    { metric: "Sahibin reddi", target: "Hedef yok", actual: o.karar ? `${yz(o.ret, o.talep)}` : null, note: o.karar ? `${o.ret} talep` : "Sürüm 1'de kayıt yok" },
    { metric: "24 saatte yanıtsız (süresi dolan)", target: "Hedef yok", actual: o.karar ? `${yz(o.sure, o.talep)}` : null, note: o.karar ? `${o.sure} talep` : "Sürüm 1'de kayıt yok" },
    { metric: "Ortalama kiralama tutarı", target: `${K.ortalamaTutar.alt}–${K.ortalamaTutar.ust} TL (hoca 350–450)`, actual: genel === null ? null : tl(genel * 100),
      note: aylar.length ? `Aylık ${Math.min(...aylar.map(([, m]) => m.net / m.n / 100)).toFixed(0)}–${Math.max(...aylar.map(([, m]) => m.net / m.n / 100)).toFixed(0)} TL` : null },
    { metric: "Aylık büyüme (geçerli kiralama)", target: "Artan", actual: aylar.length ? `${aylar[0][1].n} → ${aylar.at(-1)[1].n}` : null, note: aylar.length ? `${aylar[0][0]} → ${aylar.at(-1)[0]}` : null },
    { metric: "Hiç talep açmayan müşteri", target: "Hedef yok", actual: `${yz(o.hicTalep.n, o.musteri)}`, note: `${o.hicTalep.n} kişi (yalnız eşya sahibi: ${o.hicTalep.sahip ?? 0})` },
    { metric: "Tek kez / tekrar kiralayan", target: "İkisi de var", actual: `${yz(kisiler.filter((x) => x === 1).length, kisiler.length)} / ${yz(kisiler.filter((x) => x >= 2).length, kisiler.length)}`, note: `${kisiler.length} kiralayan` },
    { metric: "İlan", target: "Hedef yok", actual: o.ilan },
    { metric: "Destek talebi", target: "Hedef yok", actual: o.talepler.n, note: o.talepler.yanitli ? `İlk yanıt medyanı ${medyan.toLocaleString("tr-TR", { maximumFractionDigits: 1 })} saat; hedefi aşan: ${o.talepler.asan}` : "İlk yanıt anı kayıtlı değil" },
    { metric: "Kampanya", target: "6", actual: o.kampanya, deviation: sapma(o.kampanya, 6) },
  ];
}
