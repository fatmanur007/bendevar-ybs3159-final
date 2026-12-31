/* Göçler, geri alma, ortam koruması ve veri tabanı kısıtları */

import assert from "node:assert/strict";
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { openDatabase } from "../../database/database.js";
import { GOC_DIZINI, migrateDown, migrateUp, migrationStatus, schemaDump } from "../../database/migrate.js";
import { tempDir } from "./helpers.js";

const BEKLENEN_TABLOLAR = [
  "app_meta", "users", "profiles", "user_roles", "sessions", "auth_tokens", "dev_mail_outbox", "consents", "audit_events",
  "categories", "private_addresses", "listings", "listing_images", "availability_blocks", "favorites",
  "rentals", "rental_status_events", "payments", "deposits", "refunds", "payouts",
  "payment_events", "deposit_claims", "ledger_entries", "payout_accounts",
  "conversations", "conversation_reads", "user_blocks", "messages", "reviews", "reports", "notifications",
  "support_tickets", "support_ticket_messages", "campaigns", "listing_reports", "listing_status_events", "user_settings",
  "user_moderation_events", "staff_notes", "dispute_decisions",
  "contact_messages", "contact_email_jobs", "support_email_jobs", "assistant_drafts", "assistant_runs",
  "crm_datasets", "crm_customers", "crm_customer_notes", "crm_customer_archive_events", "crm_syn_listings", "crm_syn_rentals", "crm_syn_rental_items", "crm_syn_tickets",
  "crm_syn_interactions", "crm_syn_campaigns", "crm_syn_campaign_events", "crm_syn_consents", "service_status_events", "crm_campaign_simulations",
  "crm_rental_handover_events", "crm_ticket_notes",
  "crm_task_assignments", "contact_replies", "support_reply_emails",
];

function yeniDb() {
  const db = openDatabase(":memory:");
  migrateUp(db, { environment: "test" });
  return db;
}

const T = "2026-12-01T09:00:00.000Z";
const H = "$argon2id$v=19$m=19456,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

/** İki kullanıcı, bir kategori, bir adres, bir ilan (id 1). */
function temelVeri(db) {
  const u = db.prepare("INSERT INTO users (id, email, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?)");
  u.run(1, "a@ornek.test", H, T, T);
  u.run(2, "b@ornek.test", H, T, T);
  db.prepare("INSERT INTO categories (id, slug, name, created_at) VALUES (1, 'ev-tamirat', 'Ev ve Tamirat', ?)").run(T);
  db.prepare(`INSERT INTO private_addresses (id, user_id, label, line1, neighborhood, district, city, created_at, updated_at)
              VALUES (?, ?, 'Ev', 'Demo Sokak 1', 'Caferağa', 'Kadıköy', 'İstanbul', ?, ?)`).run(1, 1, T, T);
  db.prepare(`INSERT INTO private_addresses (id, user_id, label, line1, neighborhood, district, city, created_at, updated_at)
              VALUES (?, ?, 'Ev', 'Demo Sokak 2', 'Moda', 'Kadıköy', 'İstanbul', ?, ?)`).run(2, 2, T, T);
  db.prepare(`INSERT INTO listings (id, owner_id, category_id, pickup_address_id, title, condition, daily_price_kurus,
              public_city, public_district, created_at, updated_at)
              VALUES (1, 1, 1, 1, 'Matkap', 'good', 15000, 'İstanbul', 'Kadıköy', ?, ?)`).run(T, T);
}

// Durum bütünlüğü (0007): bekleyen talebin yanıt süresi, onaylının onay ve kesinleşme zamanı olmalı.
const GELECEK = "2999-01-01T00:00:00.000Z";
function kiralama(db, { id, renter = 2, owner = 1, start = "2026-12-10", end = "2026-12-12", days = 2, status = "pending", gunluk = 15000, bp = 1200, indirim = 0, komisyon, kazanc } = {}) {
  const ara = gunluk * days;
  const k = komisyon ?? Math.floor(((ara - indirim) * bp + 5000) / 10000);
  return db
    .prepare(`INSERT INTO rentals (id, listing_id, renter_id, owner_id, start_date, end_date, days, status, daily_price_kurus,
              subtotal_kurus, discount_kurus, commission_rate_bp, commission_kurus, owner_earning_kurus, total_kurus,
              response_due_at, approved_at, hold_expires_at, confirmed_at, created_at, updated_at)
              VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id ?? null, renter, owner, start, end, days, status, gunluk, ara, indirim, bp, k, kazanc ?? ara - indirim - k, ara - indirim,
      status === "pending" ? GELECEK : null, status === "pending" ? null : T, status === "approved" ? GELECEK : null,
      status === "confirmed" ? T : null, T, T);
}

describe("göçler", () => {
  it("bütün göçleri uygular ve beklenen tabloları kurar", () => {
    const db = yeniDb();
    const tablolar = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name);
    for (const t of BEKLENEN_TABLOLAR) assert.ok(tablolar.includes(t), `${t} tablosu yok`);
    const d = migrationStatus(db);
    assert.equal(d.applied.length, 33);
    assert.equal(d.pending.length, 0);
    assert.equal(db.prepare("SELECT value FROM app_meta WHERE key = 'environment'").get().value, "test");
    assert.equal(db.prepare("PRAGMA foreign_keys").get().foreign_keys, 1);
    db.close();
  });

  it("ikinci çalıştırmada hiçbir şey yapmaz", () => {
    const db = yeniDb();
    assert.deepEqual(migrateUp(db, { environment: "test" }), []);
    db.close();
  });

  it("hepsini geri alıp yeniden uygulayınca aynı şemayı üretir (deterministik)", () => {
    const db = yeniDb();
    const once = schemaDump(db);
    assert.deepEqual(migrateDown(db, { environment: "test", steps: Infinity }), ["0047", "0046", "0045", "0044", "0043", "0042", "0041", "0040", "0025", "0024", "0023", "0022", "0021", "0020", "0019", "0018", "0017", "0016", "0015", "0014", "0013", "0012", "0011", "0010", "0009", "0008", "0007", "0006", "0005", "0004", "0003", "0002", "0001"]);
    const kalan = db.prepare("SELECT name FROM sqlite_master WHERE type IN ('table','trigger','index') AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name);
    assert.deepEqual(kalan, ["schema_migrations"], "geri almadan sonra yalnız göç tablosu kalmalı");
    migrateUp(db, { environment: "test" });
    assert.deepEqual(schemaDump(db), once);
    db.close();
  });

  it("0010 geri alınır; kampanyalar 0004 biçimine döner, kayıtlar korunur", () => {
    const db = yeniDb();
    const T = "2026-12-19T10:00:00.000Z";
    db.prepare(`INSERT INTO campaigns (name, channel, consent_purpose, segment, start_date, end_date, status, created_at, updated_at)
                VALUES ('Bahar bakımı', 'email', 'marketing_email', 'all', '2026-03-01', '2026-03-31', 'active', ?, ?)`).run(T, T);
    assert.throws(() => db.prepare("DELETE FROM campaigns").run(), /arsivlenir/);
    assert.throws(() => db.prepare(`INSERT INTO campaigns (name, channel, consent_purpose, start_date, end_date, created_at, updated_at)
                                    VALUES ('Yanlış', 'sms', 'marketing_email', '2026-03-01', '2026-03-31', ?, ?)`).run(T, T), /CHECK/);
    assert.deepEqual(migrateDown(db, { environment: "test", steps: 24 }), ["0047", "0046", "0045", "0044", "0043", "0042", "0041", "0040", "0025", "0024", "0023", "0022", "0021", "0020", "0019", "0018", "0017", "0016", "0015", "0014", "0013", "0012", "0011", "0010"]);
    const tablolar = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name);
    for (const t of ["user_moderation_events", "staff_notes", "dispute_decisions"]) assert.ok(!tablolar.includes(t), t);
    const c = db.prepare("SELECT name, status, scheduled_at FROM campaigns").get();
    assert.deepEqual({ ...c }, { name: "Bahar bakımı", status: "scheduled", scheduled_at: "2026-03-01" });
    assert.deepEqual(migrateUp(db, { environment: "test" }), ["0010", "0011", "0012", "0013", "0014", "0015", "0016", "0017", "0018", "0019", "0020", "0021", "0022", "0023", "0024", "0025", "0040", "0041", "0042", "0043", "0044", "0045", "0046", "0047"]);
    assert.equal(db.prepare("SELECT status FROM campaigns").get().status, "active");
    db.close();
  });

  it("0009 geri alınınca 0004 iletişim tabloları geri kurulur", () => {
    const db = yeniDb();
    assert.deepEqual(migrateDown(db, { environment: "test", steps: 25 }), ["0047", "0046", "0045", "0044", "0043", "0042", "0041", "0040", "0025", "0024", "0023", "0022", "0021", "0020", "0019", "0018", "0017", "0016", "0015", "0014", "0013", "0012", "0011", "0010", "0009"]);
    const tablolar = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name);
    assert.ok(!tablolar.includes("reports"));
    assert.ok(!tablolar.includes("user_blocks"));
    assert.ok(tablolar.includes("conversation_participants"), "0004'teki boş tablo geri kurulur");
    assert.ok(tablolar.includes("ledger_entries"));
    const kolonlar = db.prepare("SELECT name FROM pragma_table_info('notifications')").all().map((r) => r.name);
    assert.ok(!kolonlar.includes("email_state"));
    assert.deepEqual(migrateUp(db, { environment: "test" }), ["0009", "0010", "0011", "0012", "0013", "0014", "0015", "0016", "0017", "0018", "0019", "0020", "0021", "0022", "0023", "0024", "0025", "0040", "0041", "0042", "0043", "0044", "0045", "0046", "0047"]);
    db.close();
  });

  it("uygulanmış göç dosyası değişirse durur", () => {
    const dizin = tempDir();
    try {
      cpSync(GOC_DIZINI, dizin, { recursive: true });
      const db = openDatabase(":memory:");
      migrateUp(db, { environment: "test", dizin });
      const dosya = path.join(dizin, "0002_katalog.up.sql");
      writeFileSync(dosya, readFileSync(dosya, "utf8") + "\n-- değişiklik\n");
      assert.throws(() => migrateUp(db, { environment: "test", dizin }), /değişmiş/);
      db.close();
    } finally {
      rmSync(dizin, { recursive: true, force: true });
    }
  });

  it("başka ortamın veri tabanına göç uygulamaz; üretimde geri almayı reddeder", () => {
    const db = openDatabase(":memory:");
    migrateUp(db, { environment: "development" });
    assert.throws(() => migrateUp(db, { environment: "test" }), /ortamına ait/);
    assert.throws(() => migrateDown(db, { environment: "production" }), /Üretimde/);
    db.close();
  });
});

describe("veri tabanı kısıtları", () => {
  const reddet = (db, sql, ...args) => assert.throws(() => db.prepare(sql).run(...args), /constraint|ABORT|cakisma|degil|asiyor|degistirilemez|acik/i);

  it("e-posta benzersiz ve küçük harf; parola yalnız argon2id özeti", () => {
    const db = yeniDb();
    temelVeri(db);
    reddet(db, "INSERT INTO users (email, password_hash, created_at, updated_at) VALUES ('a@ornek.test', ?, ?, ?)", H, T, T);
    reddet(db, "INSERT INTO users (email, password_hash, created_at, updated_at) VALUES ('Buyuk@ornek.test', ?, ?, ?)", H, T, T);
    reddet(db, "INSERT INTO users (email, password_hash, created_at, updated_at) VALUES ('c@ornek.test', 'duz-parola', ?, ?)", T, T);
    db.close();
  });

  it("yabancı anahtarlar zorunlu", () => {
    const db = yeniDb();
    reddet(db, `INSERT INTO listings (owner_id, category_id, title, condition, daily_price_kurus, public_city, public_district, created_at, updated_at)
                VALUES (99, 99, 'Yok', 'good', 1000, 'İstanbul', 'Kadıköy', ?, ?)`, T, T);
    db.close();
  });

  it("kimse kendine yetki veremez", () => {
    const db = yeniDb();
    temelVeri(db);
    reddet(db, "INSERT INTO user_roles (user_id, role, granted_by, granted_at) VALUES (1, 'admin', 1, ?)", T);
    db.prepare("INSERT INTO user_roles (user_id, role, granted_by, granted_at) VALUES (2, 'ops', 1, ?)").run(T);
    db.close();
  });

  it("ilanın teslim adresi ilan sahibine ait olmalı", () => {
    const db = yeniDb();
    temelVeri(db);
    reddet(db, `INSERT INTO listings (owner_id, category_id, pickup_address_id, title, condition, daily_price_kurus, public_city, public_district, created_at, updated_at)
                VALUES (1, 1, 2, 'Başkasının adresi', 'good', 1000, 'İstanbul', 'Kadıköy', ?, ?)`, T, T);
    reddet(db, "UPDATE listings SET pickup_address_id = 2 WHERE id = 1");
    db.close();
  });

  it("kamusal koordinat en fazla 2 ondalık (~1 km)", () => {
    const db = yeniDb();
    temelVeri(db);
    reddet(db, "UPDATE listings SET approx_lat = 40.98712, approx_lng = 29.02631 WHERE id = 1");
    db.prepare("UPDATE listings SET approx_lat = 40.99, approx_lng = 29.03 WHERE id = 1").run();
    db.close();
  });

  it("geçersiz takvim günü ve ters aralık reddedilir", () => {
    const db = yeniDb();
    temelVeri(db);
    reddet(db, "INSERT INTO availability_blocks (listing_id, start_date, end_date, created_at) VALUES (1, '2026-02-30', '2026-03-02', ?)", T);
    reddet(db, "INSERT INTO availability_blocks (listing_id, start_date, end_date, created_at) VALUES (1, '2026-3-1', '2026-03-02', ?)", T);
    reddet(db, "INSERT INTO availability_blocks (listing_id, start_date, end_date, created_at) VALUES (1, '2026-03-05', '2026-03-05', ?)", T);
    db.close();
  });

  it("kiralama: kendi ilanı, yanlış sahip, gün sayısı ve para tutarlılığı", () => {
    const db = yeniDb();
    temelVeri(db);
    assert.throws(() => kiralama(db, { renter: 1 }), /constraint/i, "kendi ilanını kiralayamaz");
    assert.throws(() => kiralama(db, { owner: 2, renter: 1 }), /sahibi/, "owner_id ilan sahibi olmalı");
    assert.throws(() => kiralama(db, { days: 3 }), /constraint/i, "gün sayısı tarihlerle uyuşmalı");
    assert.throws(() => kiralama(db, { komisyon: 1 }), /constraint/i, "komisyon %12 kuralına uymalı");
    assert.throws(() => kiralama(db, { kazanc: 1 }), /constraint/i, "komisyon + kazanç = ara toplam");
    kiralama(db, { id: 1 });
    const r = db.prepare("SELECT subtotal_kurus, commission_kurus, owner_earning_kurus, total_kurus FROM rentals WHERE id = 1").get();
    assert.deepEqual({ ...r }, { subtotal_kurus: 30000, commission_kurus: 3600, owner_earning_kurus: 26400, total_kurus: 30000 });
    db.close();
  });

  it("takvim: etkin kiralamalar [start, end) aralığında çakışamaz", () => {
    const db = yeniDb();
    temelVeri(db);
    kiralama(db, { id: 1, status: "confirmed", start: "2026-12-10", end: "2026-12-12" });
    assert.throws(() => kiralama(db, { status: "confirmed", start: "2026-12-11", end: "2026-12-13" }), /cakisma/);
    kiralama(db, { status: "confirmed", start: "2026-12-12", end: "2026-12-14" }); // bitiş günü boş: [10,12) ile [12,14) çakışmaz
    kiralama(db, { id: 9, status: "pending", start: "2026-12-11", end: "2026-12-13" }); // bekleyen talep günleri tutmaz
    const onayla = db.prepare("UPDATE rentals SET status = 'approved', approved_at = ?, hold_expires_at = ? WHERE id = 9");
    assert.throws(() => onayla.run(T, GELECEK), /cakisma/, "süresi dolmamış hold da günleri tutar");
    kiralama(db, { id: 10, status: "pending", start: "2026-12-30", end: "2027-01-02", days: 3 });
    db.prepare("UPDATE rentals SET status = 'approved', approved_at = ?, hold_expires_at = ? WHERE id = 10").run(T, GELECEK);
    assert.throws(() => kiralama(db, { status: "confirmed", start: "2026-12-31", end: "2027-01-01", days: 1 }), /cakisma/, "canlı hold");
    db.prepare("UPDATE rentals SET hold_expires_at = '2000-01-01T00:00:00.000Z' WHERE id = 10").run();
    kiralama(db, { status: "confirmed", start: "2026-12-31", end: "2027-01-01", days: 1 }); // süresi geçmiş hold günleri tutmaz
    assert.throws(
      () => db.prepare("INSERT INTO availability_blocks (listing_id, start_date, end_date, created_at) VALUES (1, '2026-12-11', '2026-12-12', ?)").run(T),
      /cakisma/,
    );
    db.prepare("INSERT INTO availability_blocks (listing_id, start_date, end_date, created_at) VALUES (1, '2026-12-20', '2026-12-22', ?)").run(T);
    assert.throws(() => kiralama(db, { status: "confirmed", start: "2026-12-21", end: "2026-12-23" }), /cakisma/);
    db.close();
  });

  it("ödeme: tek kabul, iade toplamı tahsilatı aşamaz, durum geri gitmez, defter değişmez (0008)", () => {
    const db = yeniDb();
    temelVeri(db);
    kiralama(db, { id: 1 });
    const odeme = db.prepare(`INSERT INTO payments (id, rental_id, purpose, provider, conversation_id, idempotency_key, charge_kurus, preauth_kurus,
                                commission_rate_bp, commission_kurus, owner_share_kurus, expires_at, created_at, updated_at)
                              VALUES (?, 1, 'rental', 'simulation', ?, ?, 30000, 0, 1200, 3600, 26400, ?, ?, ?)`);
    odeme.run(1, "bv-konusma-000000000001", "odeme-anahtari-0001", T, T, T);
    odeme.run(2, "bv-konusma-000000000002", "odeme-anahtari-0002", T, T, T);
    assert.throws(() => odeme.run(3, "bv-konusma-000000000003", "odeme-anahtari-0001", T, T, T), /UNIQUE/i, "aynı idempotency anahtarı");
    assert.throws(() => db.prepare(`INSERT INTO payments (rental_id, purpose, provider, is_test, conversation_id, idempotency_key, charge_kurus, preauth_kurus,
                                     commission_rate_bp, commission_kurus, owner_share_kurus, expires_at, created_at, updated_at)
                                   VALUES (1, 'rental', 'simulation', 0, 'bv-konusma-000000000009', 'odeme-anahtari-0009', 100, 0, 0, 0, 100, ?, ?, ?)`).run(T, T, T),
      /CHECK/, "simülasyon her zaman TEST");
    assert.throws(() => db.prepare("UPDATE payments SET charge_kurus = 1 WHERE id = 1").run(), /tutari degistirilemez/);
    const iade = db.prepare(`INSERT INTO refunds (payment_id, idempotency_key, amount_kurus, commission_reversal_kurus, owner_reversal_kurus, reason, created_at, updated_at)
                             VALUES (1, ?, ?, ?, ?, ?, ?, ?)`);
    assert.throws(() => iade.run("iade-anahtari-00001", 100, 0, 100, "owner_cancel", T, T), /yalniz tahsil/, "ödenmemişe iade yok");
    const ode = db.prepare("UPDATE payments SET status = 'paid', paid_at = ?, provider_payment_id = ? WHERE id = ?");
    ode.run(T, "sim_pay_1", 1);
    ode.run(T, "sim_pay_2", 2);
    db.prepare("UPDATE payments SET accepted = 1 WHERE id = 1").run();
    assert.throws(() => db.prepare("UPDATE payments SET accepted = 1 WHERE id = 2").run(), /UNIQUE/i, "kiralamaya tek ödeme kabul edilir");
    assert.throws(() => db.prepare("UPDATE payments SET status = 'failed' WHERE id = 1").run(), /gecersiz odeme durum gecisi/);
    iade.run("iade-anahtari-00001", 15000, 1800, 13200, "renter_cancel_late", T, T);
    assert.throws(() => iade.run("iade-anahtari-00002", 15001, 0, 15001, "owner_cancel", T, T), /asiyor/);
    assert.throws(() => iade.run("iade-anahtari-00003", 100, 0, 100, "renter_cancel_late", T, T), /UNIQUE/i, "ödeme başına neden başına bir iade");
    assert.throws(() => iade.run("iade-anahtari-00004", 100, 0, 99, "owner_cancel", T, T), /CHECK/, "düzeltmeler iade tutarına eşit");
    // Hak ediş yalnız eşya sahibine; uyuşmazlık açıkken serbest bırakılamaz
    const hak = db.prepare(`INSERT INTO payouts (owner_id, rental_id, payment_id, rent_share_kurus, amount_kurus, created_at, updated_at) VALUES (?, 1, 1, 100, 100, ?, ?)`);
    assert.throws(() => hak.run(2, T, T), /hak edis/);
    hak.run(1, T, T);
    db.prepare("UPDATE rentals SET dispute_status = 'open' WHERE id = 1").run();
    assert.throws(() => db.prepare("UPDATE payouts SET status = 'released', released_at = ?, provider_approval_id = 'a' WHERE rental_id = 1").run(T), /uyusmazlik/);
    assert.throws(() => db.prepare("UPDATE payouts SET status = 'paid', paid_at = ? WHERE rental_id = 1").run(T), /gecersiz hak edis/);
    // Defter değişmez
    db.prepare("INSERT INTO ledger_entries (rental_id, payment_id, kind, amount_kurus, entry_key, created_at) VALUES (1, 1, 'rent_charged', 30000, 'pay:1:rent', ?)").run(T);
    assert.throws(() => db.prepare("UPDATE ledger_entries SET amount_kurus = 1").run(), /degistirilemez/);
    assert.throws(() => db.prepare("DELETE FROM ledger_entries").run(), /silinemez/);
    // Depozito: kesinti blokedekini aşamaz
    db.prepare(`INSERT INTO deposits (rental_id, amount_kurus, mode, status, payment_id, provider_preauth_id, authorized_at, auth_expires_at, created_at, updated_at)
                VALUES (1, 5000, 'with_payment', 'held', 1, 'sim_pre_1', ?, ?, ?, ?)`).run(T, T, T, T);
    db.prepare(`INSERT INTO damage_reports (id, rental_id, reporter_id, reporter_role, stage, description, created_at, updated_at)
                VALUES (1, 1, 1, 'owner', 'return', 'Gövdede çatlak var.', ?, ?)`).run(T, T);
    const kes = db.prepare(`INSERT INTO deposit_claims (rental_id, damage_report_id, amount_kurus, note, respond_due_at, created_at, updated_at) VALUES (1, 1, ?, 'Çatlak onarımı bedeli.', ?, ?, ?)`);
    assert.throws(() => kes.run(5001, T, T, T), /asiyor/);
    kes.run(2000, T, T, T);
    assert.throws(() => db.prepare("UPDATE deposits SET status = 'not_held' WHERE rental_id = 1").run(), /gecersiz depozito/);
    db.close();
  });

  it("değerlendirme yalnız tamamlanmış kiralamanın taraflarına, taraf başına bir kez", () => {
    const db = yeniDb();
    temelVeri(db);
    kiralama(db, { id: 1, status: "confirmed" });
    const yaz = db.prepare(`INSERT INTO reviews (rental_id, author_id, subject_user_id, direction, rating, created_at, updated_at)
                            VALUES (1, ?, ?, ?, 5, ?, ?)`);
    assert.throws(() => yaz.run(2, 1, "renter_to_owner", T, T), /tamamlanmis/);
    assert.throws(() => db.prepare("UPDATE rentals SET status = 'completed' WHERE id = 1").run(), /gecersiz kiralama durum gecisi|CHECK/);
    db.prepare(`UPDATE rentals SET status = 'in_progress', handover_owner_at = ?, handover_renter_at = ?, pickup_actual_at = ? WHERE id = 1`).run(T, T, T);
    db.prepare(`UPDATE rentals SET status = 'completed', return_owner_at = ?, return_renter_at = ?, return_actual_at = ? WHERE id = 1`).run(T, T, T);
    assert.throws(() => yaz.run(2, 1, "renter_to_owner", T, T), /tamamlanmis/, "ödenmemiş kiralama değerlendirilemez (P10)");
    db.prepare("UPDATE rentals SET payment_status = 'paid' WHERE id = 1").run();
    assert.throws(() => yaz.run(1, 2, "renter_to_owner", T, T), /tamamlanmis/, "yön ve taraf uyuşmalı");
    yaz.run(2, 1, "renter_to_owner", T, T);
    assert.throws(() => yaz.run(2, 1, "renter_to_owner", T, T), /UNIQUE/i);
    db.close();
  });

  it("mesajı yalnız kiralamanın tarafları gönderebilir; engelde kimse yazamaz; mesaj değişmez; bildirim tekrarlanmaz", () => {
    const db = yeniDb();
    temelVeri(db);
    db.prepare("INSERT INTO users (id, email, password_hash, created_at, updated_at) VALUES (3, 'c@ornek.test', ?, ?, ?)").run(H, T, T);
    kiralama(db, { id: 1 });
    db.prepare("INSERT INTO conversations (id, rental_id, created_at, updated_at) VALUES (1, 1, ?, ?)").run(T, T);
    assert.throws(() => db.prepare("INSERT INTO conversations (rental_id, created_at, updated_at) VALUES (1, ?, ?)").run(T, T), /UNIQUE/i, "kiralama başına tek konuşma");
    let n = 0;
    const msj = db.prepare("INSERT INTO messages (conversation_id, sender_id, client_key, body, created_at) VALUES (1, ?, ?, 'Merhaba', ?)");
    const yaz = (k) => msj.run(k, `istemci-anahtari-${++n}`, T);
    yaz(1);
    yaz(2);
    assert.throws(() => yaz(3), /tarafi degil/);
    assert.throws(() => db.prepare("INSERT INTO conversation_reads (conversation_id, user_id, updated_at) VALUES (1, 3, ?)").run(T), /tarafi degil/);
    assert.throws(() => db.prepare("UPDATE messages SET body = 'Değişti' WHERE id = 1").run(), /degistirilemez/);
    db.prepare("INSERT INTO user_blocks (blocker_id, blocked_id, created_at) VALUES (1, 2, ?)").run(T);
    assert.throws(() => yaz(2), /engellenmis/);
    assert.throws(() => yaz(1), /engellenmis/, "engelleyen de yazamaz");
    assert.throws(() => db.prepare("INSERT INTO user_blocks (blocker_id, blocked_id, created_at) VALUES (1, 1, ?)").run(T), /CHECK/i);
    const bil = db.prepare("INSERT INTO notifications (user_id, type, dedupe_key, created_at) VALUES (1, 'rental.requested', 'rental:1:requested', ?)");
    bil.run(T);
    assert.throws(() => bil.run(T), /UNIQUE/i);
    db.close();
  });

  it("denetim kaydı değiştirilemez", () => {
    const db = yeniDb();
    temelVeri(db);
    db.prepare("INSERT INTO audit_events (actor_user_id, action, created_at) VALUES (1, 'test.event', ?)").run(T);
    assert.throws(() => db.prepare("UPDATE audit_events SET action = 'baska'").run(), /degistirilemez/);
    db.close();
  });
});
