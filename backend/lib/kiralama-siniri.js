/* =====================================================================
   Kiralama sınırları (backend/lib/kiralama-siniri.js) · 2026-12-24
   ---------------------------------------------------------------------
   Sınırın, eksik koşulun ve talep kararının TEK hesabı. Keşfet, ilan sayfası,
   Hesabım, talep, teklif, sahip onayı ve ödeme aynı sonucu kullanır.

   Sınır günlük ücrete ya da depozitoya değil, ekibin kontrol ettiği eşya
   değerine bakar. Seviye adı puana göredir; sınır için puan VE kiracı olarak
   başarılı iade birlikte gerekir, biri eksikse karşılanan alt sınır geçerlidir.
   Başarılı iade: iki tarafın onayladığı ve açık hasar bildirimi kalmayan iade.
   Süren kiralama: süresi geçmemiş onaylı, kesinleşmiş ya da kirada. Bekleyen
   talep yer tutmaz; sahip onayında aynı işlem içinde yeniden denetlenir.

   Yazan işlevler çağıranın transaction()'ı içinde çalışmalıdır (BEGIN IMMEDIATE):
   paralel istekler sıraya girer, ikincisi birincinin kaydını görür.
   ===================================================================== */

import { AppError, nowIso } from "./util.js";

export const PUAN = Object.freeze({ kiralama: 10, degerlendirme: 5 });
export const SEVIYE_ADLARI = Object.freeze(["Yeni komşu", "Güvenilir komşu", "Mahalle elçisi"]);

const TL = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2, trailingZeroDisplay: "stripIfInteger" });
export const tlYaz = (kurus) => `${TL.format(kurus / 100)} TL`;

const politikaOku = (s) => s && Object.freeze({
  version: s.version,
  enabled: s.enabled === 1,
  tiers: Object.freeze([
    Object.freeze({ name: SEVIYE_ADLARI[0], points: 0, returns: 0, limitKurus: s.limit1_kurus }),
    Object.freeze({ name: SEVIYE_ADLARI[1], points: s.points2, returns: s.returns2, limitKurus: s.limit2_kurus }),
    Object.freeze({ name: SEVIYE_ADLARI[2], points: s.points3, returns: s.returns3, limitKurus: s.limit3_kurus }),
  ]),
  note: s.note,
  createdAt: s.created_at,
});

/** Puan ve iadeyi birlikte karşılayan en üst basamak (0, 1, 2). */
export function basamak({ points, returns }, politika) {
  let i = 0;
  while (i + 1 < politika.tiers.length && points >= politika.tiers[i + 1].points && returns >= politika.tiers[i + 1].returns) i++;
  return i;
}

/**
 * Bir kişinin bir eşyayı kiralayıp kiralayamayacağı. Kayıt okumaz, yazmaz.
 * state: open | review (talep açılır, yetkili onayı gerekir) | level | value | one_item | total | unknown_active
 */
export function degerlendir(kisi, degerKurus, politika) {
  const i = basamak(kisi, politika);
  const sinir = politika.tiers[i].limitKurus;
  const enUst = politika.tiers.at(-1);
  const ortak = { limitKurus: sinir, valueKurus: degerKurus ?? null, needsReview: false, missing: null, required: null };
  if (!degerKurus) return { ...ortak, state: "value" };
  const inceleme = degerKurus > enUst.limitKurus;
  const gerekli = inceleme ? enUst : politika.tiers.find((t) => degerKurus <= t.limitKurus);
  ortak.needsReview = inceleme;
  ortak.required = { level: gerekli.name, points: gerekli.points, returns: gerekli.returns };
  ortak.missing = { points: Math.max(0, gerekli.points - kisi.points), returns: Math.max(0, gerekli.returns - kisi.returns) };
  if (ortak.missing.points || ortak.missing.returns) return { ...ortak, state: "level" };
  if (kisi.returns === 0 && kisi.activeCount > 0) return { ...ortak, state: "one_item" };
  if (inceleme) return { ...ortak, state: "review" };
  if (kisi.activeUnknown > 0) return { ...ortak, state: "unknown_active" };
  if (kisi.activeTotalKurus + degerKurus > sinir) return { ...ortak, state: "total" };
  return { ...ortak, state: "open" };
}

export function eksikYaz(m) {
  return [m.points ? `${m.points} puan` : "", m.returns ? `${m.returns} iade` : ""].filter(Boolean).join(" ve ");
}

const servisler = new WeakMap();
export function kiralamaSiniri(db) {
  let s = servisler.get(db);
  if (!s) servisler.set(db, (s = kur(db)));
  return s;
}

function kur(db) {
  const SURENDE = "(r.status IN ('confirmed', 'in_progress') OR (r.status = 'approved' AND r.hold_expires_at > :simdi))";
  const st = {
    politika: db.prepare("SELECT * FROM rental_limit_policies ORDER BY version DESC LIMIT 1"),
    surum: db.prepare("SELECT * FROM rental_limit_policies WHERE version = ?"),
    // :an verilirse o andaki durum (iade sonrası kazanımın öncesi ve sonrası)
    kisi: db.prepare(`SELECT
        (SELECT count(*) FROM rentals r WHERE :kisi IN (r.renter_id, r.owner_id) AND r.status = 'completed'
            AND (:an IS NULL OR coalesce(r.return_actual_at, r.updated_at) <= :an) AND r.id <> :haric) AS biten,
        (SELECT count(*) FROM rentals r WHERE r.renter_id = :kisi AND r.status = 'completed' AND r.dispute_status <> 'open'
            AND (:an IS NULL OR coalesce(r.return_actual_at, r.updated_at) <= :an) AND r.id <> :haric) AS iade,
        (SELECT count(DISTINCT v.rental_id) FROM reviews v WHERE v.author_id = :kisi AND v.deleted_at IS NULL
            AND (:an IS NULL OR v.created_at <= :an)) AS yorum,
        (SELECT status FROM user_identity_checks WHERE user_id = :kisi) AS kimlik`),
    suren: db.prepare(`SELECT count(*) AS n, coalesce(sum(d.deger), 0) AS toplam, coalesce(sum(d.deger IS NULL), 0) AS bilinmeyen FROM (
        SELECT coalesce(rl.value_kurus, CASE WHEN lv.status = 'approved' THEN lv.value_kurus END) AS deger
          FROM rentals r LEFT JOIN rental_limits rl ON rl.rental_id = r.id LEFT JOIN listing_values lv ON lv.listing_id = r.listing_id
         WHERE r.renter_id = :kisi AND r.id <> :haric AND ${SURENDE}) d`),
    deger: db.prepare("SELECT value_kurus FROM listing_values WHERE listing_id = ? AND status = 'approved'"),
    kayit: db.prepare("SELECT * FROM rental_limits WHERE rental_id = ?"),
    ekle: db.prepare(`INSERT INTO rental_limits (rental_id, value_kurus, policy_version, review_status, created_at) VALUES (?, ?, ?, ?, ?)`),
    degerYaz: db.prepare("UPDATE rental_limits SET value_kurus = ? WHERE rental_id = ?"),
    durumYaz: db.prepare(`UPDATE rental_limits SET value_kurus = ?, review_status = ?, authorized_total_kurus = NULL, note = NULL,
                            decided_by = NULL, decided_at = NULL WHERE rental_id = ?`),
    karar: db.prepare(`UPDATE rental_limits SET review_status = ?, authorized_total_kurus = ?, value_kurus = ?, note = ?, decided_by = ?, decided_at = ?
                        WHERE rental_id = ? AND review_status = 'pending'`),
    bekleyenler: db.prepare(`SELECT r.id, lv.value_kurus AS deger, rl.review_status AS inceleme, rl.policy_version AS surum
        FROM rentals r JOIN listing_values lv ON lv.listing_id = r.listing_id AND lv.status = 'approved'
        LEFT JOIN rental_limits rl ON rl.rental_id = r.id
       WHERE r.status = 'pending' AND (:ilan IS NULL OR r.listing_id = :ilan)`),
  };

  const politika = () => politikaOku(st.politika.get());
  const surumAl = (v) => politikaOku(st.surum.get(v));
  const deger = (ilanId) => st.deger.get(ilanId)?.value_kurus ?? null;

  function kisiDurumu(kisi, { haric = 0, an = null, bitenHaric = 0, simdi = nowIso() } = {}) {
    const k = st.kisi.get({ kisi, an, haric: bitenHaric });
    const a = st.suren.get({ kisi, haric, simdi });
    return {
      points: k.biten * PUAN.kiralama + k.yorum * PUAN.degerlendirme,
      returns: k.iade,
      identity: k.kimlik ?? "none",
      activeCount: a.n,
      activeTotalKurus: a.toplam,
      activeUnknown: a.bilinmeyen,
    };
  }

  /** kendisi: iletiyi kiracı mı okuyor? Sahibe kiracının puanı, iadesi ve toplamı söylenmez. */
  function hata(durum, kisi, kendisi) {
    if (durum.state === "value") {
      return new AppError(409, "LIMIT_VALUE", kendisi
        ? "Bu eşyanın değeri henüz kontrol edilmedi; şimdilik kiralanamıyor."
        : "Bu ilanın eşya değeri henüz kontrol edilmedi. İlanda değeri tamamla; kontrol bitince devam edebilirsin.");
    }
    if (!kendisi) return new AppError(409, "LIMIT_RENTER", "Kiracı şu an bu eşya için kiralama koşullarını karşılamıyor. Ayrıntıyı kendi hesabında görebilir.");
    if (durum.state === "identity") return new AppError(403, "LIMIT_IDENTITY", "İlk kiralamadan önce kimliğinin doğrulanması gerekiyor. Hesabım sayfasından başvurabilirsin.");
    if (durum.state === "level") return new AppError(403, "LIMIT_LEVEL", `Bu eşya için ${eksikYaz(durum.missing)} kaldı. Kiralama sınırın ${tlYaz(durum.limitKurus)}.`);
    if (durum.state === "one_item") return new AppError(409, "LIMIT_ONE_ITEM", "İlk iadeni tamamlayana kadar aynı anda bir eşya kiralayabilirsin.");
    if (durum.state === "unknown_active") return new AppError(409, "LIMIT_ACTIVE", "Süren kiralamandaki eşyanın değeri henüz kontrol edilmedi. Kontrol ya da iade tamamlanınca yeniden dene.");
    return new AppError(409, "LIMIT_ACTIVE", `Süren kiralamalarınla birlikte sınırını aşıyor. Sınırın ${tlYaz(durum.limitKurus)}, süren kiralamalarının toplamı ${tlYaz(kisi.activeTotalKurus)}.`);
  }

  const kimlikli = (kisi, durum) => (kisi.identity === "verified" ? durum : { ...durum, state: "identity" });

  /** Yeni talep: denetler. Kiralama eklendikten sonra dönen işlev kaydı yazar. Özellik kapalıysa null. */
  function yeniTalep({ kiraci, ilanId, kendisi = true }) {
    const p = politika();
    if (!p.enabled) return null;
    const kisi = kisiDurumu(kiraci);
    const durum = kimlikli(kisi, degerlendir(kisi, deger(ilanId), p));
    if (!["open", "review"].includes(durum.state)) throw hata(durum, kisi, kendisi);
    return {
      review: durum.state === "review",
      kaydet: (rentalId, simdi) => st.ekle.run(rentalId, durum.valueKurus, p.version, durum.state === "review" ? "pending" : "none", simdi),
    };
  }

  /** Bekleyen talebin günleri değişti (teklif kabulü): koşullar yeniden denetlenir, varsa istisna yeniden incelenir. */
  function talepDegisti(r, { kendisi }) {
    const p = politika();
    if (!p.enabled) return;
    const kayit = st.kayit.get(r.id);
    const kisi = kisiDurumu(r.renter_id, { haric: r.id });
    const durum = kimlikli(kisi, degerlendir(kisi, deger(r.listing_id), kayit ? surumAl(kayit.policy_version) : p));
    if (!["open", "review"].includes(durum.state)) throw hata(durum, kisi, kendisi);
    const inceleme = durum.state === "review" ? "pending" : "none";
    if (kayit) st.durumYaz.run(durum.valueKurus, inceleme, r.id);
    else st.ekle.run(r.id, durum.valueKurus, p.version, inceleme, nowIso());
  }

  const incelemeKilidi = (kayit) => {
    if (kayit?.review_status === "pending") throw new AppError(409, "LIMIT_REVIEW", "Bu talep BendeVar incelemesinde. Karar verilmeden ilerleyemez.");
    if (kayit?.review_status === "rejected") throw new AppError(409, "LIMIT_REVIEW", "Bu talebin incelemesi olumsuz sonuçlandı.");
  };
  /** Onaylı istisna yalnız bu talebe ve karar anındaki toplama kadar geçerlidir. */
  function kosul(r, kayit, eskiDeger, p, kendisi) {
    const kisi = kisiDurumu(r.renter_id, { haric: r.id });
    let durum = kimlikli(kisi, degerlendir(kisi, eskiDeger, p));
    if (durum.state === "review") {
      if (kayit?.review_status !== "approved") throw new AppError(409, "LIMIT_REVIEW", "Bu talep BendeVar incelemesinden geçmeden ilerleyemez.");
      if (kisi.activeUnknown || kisi.activeTotalKurus + eskiDeger > kayit.authorized_total_kurus) durum = { ...durum, state: "total" };
      else return;
    }
    if (durum.state !== "open") throw hata(durum, kisi, kendisi);
  }

  /** Sahibin onayı: güncel değerle yeniden denetler ve değeri bu kiralama için sabitler. */
  function sahipOnayi(r) {
    const kayit = st.kayit.get(r.id);
    incelemeKilidi(kayit);
    const p = politika();
    if (!p.enabled) return;
    const guncel = deger(r.listing_id);
    kosul(r, kayit, guncel, kayit ? surumAl(kayit.policy_version) : p, false);
    if (kayit) st.degerYaz.run(guncel, r.id);
    else st.ekle.run(r.id, guncel, p.version, "none", nowIso());
  }

  /** Ödeme başlarken: onaydan sonra koşullar değişmiş olabilir. Özellikten önce onaylanan kiralama etkilenmez. */
  function odemeOncesi(r) {
    const kayit = st.kayit.get(r.id);
    incelemeKilidi(kayit);
    if (!kayit || !politika().enabled) return;
    kosul(r, kayit, kayit.value_kurus, surumAl(kayit.policy_version), true);
  }

  /** Değer onaylanınca ya da özellik açılınca, bekleyen taleplerin inceleme gereği güncellenir. */
  function bekleyenleriEsitle(ilanId = null) {
    const p = politika();
    if (!p.enabled) return;
    for (const b of st.bekleyenler.all({ ilan: ilanId })) {
      const ust = (b.surum ? surumAl(b.surum) : p).tiers.at(-1).limitKurus;
      const gerek = b.deger > ust;
      if (!b.surum) st.ekle.run(b.id, b.deger, p.version, gerek ? "pending" : "none", nowIso());
      else if (gerek && b.inceleme === "none") st.durumYaz.run(b.deger, "pending", b.id);
      else if (!gerek && b.inceleme === "pending") st.durumYaz.run(b.deger, "none", b.id);
      else if (b.inceleme === "none" || b.inceleme === "pending") st.degerYaz.run(b.deger, b.id);
    }
  }

  /** Yetkilinin tek seferlik kararı. Onayda koşullar yeniden denetlenir. true: yazıldı. */
  function incelemeKarari(r, { onay, not, yetkili, simdi }) {
    const kayit = st.kayit.get(r.id);
    let toplam = null;
    let v = kayit.value_kurus;
    if (onay) {
      v = deger(r.listing_id);
      if (!v) throw new AppError(409, "LIMIT_VALUE", "Önce eşyanın değerini onayla.");
      const kisi = kisiDurumu(r.renter_id, { haric: r.id });
      const durum = kimlikli(kisi, degerlendir(kisi, v, surumAl(kayit.policy_version)));
      if (durum.state === "identity") throw new AppError(409, "LIMIT_IDENTITY", "Kiracının kimliği doğrulanmamış.");
      if (durum.state !== "review") throw new AppError(409, "LIMIT_LEVEL", "Kiracı puan ve iade koşulunu artık karşılamıyor; talep onaylanamaz.");
      if (kisi.activeUnknown) throw new AppError(409, "LIMIT_ACTIVE", "Kiracının süren kiralamasındaki eşya değeri bilinmiyor. Önce o değeri onayla.");
      toplam = kisi.activeTotalKurus + v;
    }
    return st.karar.run(onay ? "approved" : "rejected", toplam, v, not, yetkili, simdi, r.id).changes === 1;
  }

  return {
    politika, surumAl, deger, kisiDurumu, yeniTalep, talepDegisti, sahipOnayi, odemeOncesi, bekleyenleriEsitle, incelemeKarari,
    kayit: (id) => st.kayit.get(id) ?? null,
    /** me.js ve ilan.js için seviye adları ve puan eşikleri */
    seviyeler: () => politika().tiers.map((t) => ({ ad: t.name, alt: t.points })),
    /** Ekranlar için: kimlik ayrı bilgi olarak döner, değerlendirme sonucu gizlenmez. */
    ekran(kisiId) {
      const p = politika();
      if (!p.enabled) return null;
      const kisi = kisiDurumu(kisiId);
      const i = basamak(kisi, p);
      const sonraki = p.tiers[i + 1] ?? null;
      return {
        politika: p,
        kisi,
        ozet: {
          points: kisi.points, returns: kisi.returns, identity: kisi.identity,
          limitKurus: p.tiers[i].limitKurus, activeCount: kisi.activeCount, activeTotalKurus: kisi.activeTotalKurus,
          remainingKurus: kisi.returns === 0 && kisi.activeCount ? 0 : Math.max(0, p.tiers[i].limitKurus - kisi.activeTotalKurus),
          oneItemOnly: kisi.returns === 0, tier: i,
          next: sonraki && { limitKurus: sonraki.limitKurus, points: sonraki.points, returns: sonraki.returns,
                             missing: { points: Math.max(0, sonraki.points - kisi.points), returns: Math.max(0, sonraki.returns - kisi.returns) } },
          tiers: p.tiers,
        },
      };
    },
  };
}

/** Kartta ve ilan sayfasında gösterilen kısa etiket; açık ilanda null. */
export function kilitEtiketi(d) {
  switch (d.state) {
    case "open": return null;
    case "review": return "Ek inceleme";
    case "value": return "Değeri kontrol ediliyor";
    case "level": return `${eksikYaz(d.missing)} kaldı`;
    case "one_item": return "Önce ilk iadeni tamamla";
    default: return "Sınırın dolu";
  }
}
