/* =====================================================================
   Göç çalıştırıcısı (database/migrate.js) · P04
   ---------------------------------------------------------------------
   migrations/NNNN_ad.up.sql + NNNN_ad.down.sql çiftlerini sırayla uygular.
   - Her göç tek işlemde (transaction) çalışır; hata olursa hiçbir parçası kalmaz.
   - schema_migrations, dosyanın SHA-256 özetini tutar. Uygulanmış bir göç
     dosyası sonradan değişirse çalıştırıcı durur (deterministik şema).
   - app_meta.environment veri tabanının hangi ortama ait olduğunu kaydeder;
     başka ortamın veri tabanına göç uygulanmaz.
   ===================================================================== */

import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getMeta, transaction } from "./database.js";

export const GOC_DIZINI = path.join(path.dirname(fileURLToPath(import.meta.url)), "migrations");

const oku = (dizin, dosya) => readFileSync(path.join(dizin, dosya), "utf8").replace(/\r\n/g, "\n");
const ozet = (metin) => createHash("sha256").update(metin).digest("hex");

export function listMigrations(dizin = GOC_DIZINI) {
  const dosyalar = readdirSync(dizin);
  return dosyalar
    .filter((f) => /^\d{4}_[a-z0-9_]+\.up\.sql$/.test(f))
    .sort()
    .map((f) => {
      const asagi = f.replace(/\.up\.sql$/, ".down.sql");
      if (!dosyalar.includes(asagi)) throw new Error(`${f} için geri alma dosyası yok: ${asagi}`);
      const up = oku(dizin, f);
      return { version: f.slice(0, 4), name: f.slice(5, -7), up, down: oku(dizin, asagi), checksum: ozet(up) };
    });
}

function tabloyuHazirla(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version    TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    checksum   TEXT NOT NULL,
    applied_at TEXT NOT NULL
  ) STRICT;`);
}

export function migrationStatus(db, dizin = GOC_DIZINI) {
  tabloyuHazirla(db);
  const gocler = listMigrations(dizin);
  const uygulanan = db.prepare("SELECT version, name, checksum, applied_at FROM schema_migrations ORDER BY version").all();
  const uygulananHarita = new Map(uygulanan.map((r) => [r.version, r]));
  const dosyaHarita = new Map(gocler.map((g) => [g.version, g]));
  return {
    applied: uygulanan,
    pending: gocler.filter((g) => !uygulananHarita.has(g.version)),
    changed: gocler.filter((g) => uygulananHarita.has(g.version) && uygulananHarita.get(g.version).checksum !== g.checksum),
    unknown: uygulanan.filter((r) => !dosyaHarita.has(r.version)),
  };
}

/**
 * Göçü tek işlemde çalıştırır. İlk satırı "-- bv:foreign_keys=off" olan göçlerde
 * (tabloyu yeniden kurma) yabancı anahtarlar işlem DIŞINDA kapatılır; işlem bitmeden
 * PRAGMA foreign_key_check ile bütün başvurular denetlenir, sonra yeniden açılır.
 * SQLite'ın resmî yöntemi: https://www.sqlite.org/lang_altertable.html#otheralter
 */
function yabanciAnahtarliCalistir(db, sql, fn) {
  if (!sql.startsWith("-- bv:foreign_keys=off")) return transaction(db, fn);
  db.exec("PRAGMA foreign_keys = OFF");
  try {
    return transaction(db, () => {
      const sonuc = fn();
      const ihlal = db.prepare("PRAGMA foreign_key_check").all();
      if (ihlal.length) throw new Error(`Göç yabancı anahtar kuralını bozuyor: ${JSON.stringify(ihlal.slice(0, 3))}`);
      return sonuc;
    });
  } finally {
    db.exec("PRAGMA foreign_keys = ON");
  }
}

function ortamiDenetle(db, ortam) {
  const kayitli = getMeta(db, "environment");
  if (kayitli && kayitli !== ortam) {
    throw new Error(`Bu veri tabanı "${kayitli}" ortamına ait; şu anki ortam "${ortam}". İşlem durduruldu.`);
  }
}

export function migrateUp(db, { environment, dizin = GOC_DIZINI } = {}) {
  if (!environment) throw new Error("migrateUp: environment gerekli.");
  ortamiDenetle(db, environment);
  const durum = migrationStatus(db, dizin);
  if (durum.changed.length) {
    throw new Error(`Uygulanmış göç dosyası değişmiş: ${durum.changed.map((g) => g.version).join(", ")}. Yeni bir göç ekleyin.`);
  }
  if (durum.unknown.length) {
    throw new Error(`Veri tabanında dosyası olmayan göç var: ${durum.unknown.map((g) => g.version).join(", ")}.`);
  }
  const kaydet = db.prepare("INSERT INTO schema_migrations (version, name, checksum, applied_at) VALUES (?, ?, ?, ?)");
  for (const g of durum.pending) {
    yabanciAnahtarliCalistir(db, g.up, () => {
      db.exec(g.up);
      kaydet.run(g.version, g.name, g.checksum, new Date().toISOString());
    });
  }
  const metaVar = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'app_meta'").get();
  if (metaVar) db.prepare("INSERT OR IGNORE INTO app_meta (key, value) VALUES ('environment', ?)").run(environment);
  return durum.pending.map((g) => g.version);
}

/** Son `adim` göçü geri alır (adim = Infinity: hepsi). Üretimde çalışmaz. */
export function migrateDown(db, { environment, steps = 1, dizin = GOC_DIZINI } = {}) {
  if (!environment) throw new Error("migrateDown: environment gerekli.");
  if (environment === "production") {
    throw new Error("Üretimde otomatik geri alma kapalı. Yedek alıp elle, onaylı bir planla yapılır (P13).");
  }
  ortamiDenetle(db, environment);
  const gocler = new Map(listMigrations(dizin).map((g) => [g.version, g]));
  const uygulanan = migrationStatus(db, dizin).applied.map((r) => r.version).reverse();
  const geriAlinan = [];
  const sil = db.prepare("DELETE FROM schema_migrations WHERE version = ?");
  for (const surum of uygulanan.slice(0, steps)) {
    const g = gocler.get(surum);
    if (!g) throw new Error(`${surum} için dosya yok; geri alınamaz.`);
    yabanciAnahtarliCalistir(db, g.down, () => {
      db.exec(g.down);
      sil.run(surum);
    });
    geriAlinan.push(surum);
  }
  return geriAlinan;
}

/** Şemanın karşılaştırılabilir dökümü (testler: up → down → up aynı şemayı üretmeli). */
export function schemaDump(db) {
  return db
    .prepare("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name")
    .all()
    .map((r) => ({ ...r }));
}
