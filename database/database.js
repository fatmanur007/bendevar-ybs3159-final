/* =====================================================================
   Veri tabanı bağlantısı (database/database.js) · P04
   ---------------------------------------------------------------------
   node:sqlite (Node 26'da "release candidate") yalnız bu dosyadan açılır.
   API değişirse tek dokunulacak yer burası.
   ===================================================================== */

import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { trAra } from "../backend/lib/util.js";

export function openDatabase(dosya) {
  if (dosya !== ":memory:") mkdirSync(path.dirname(dosya), { recursive: true });
  const db = new DatabaseSync(dosya, { enableForeignKeyConstraints: true, timeout: 5000 });
  db.exec("PRAGMA foreign_keys = ON;");
  db.function("tr_ara", { deterministic: true }, trAra); // LIKE yalnız ASCII harfte büyük/küçük ayırmaz
  if (dosya !== ":memory:") db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
  return db;
}

/** fn'i tek bir yazma işleminde çalıştırır; hata olursa geri alır. fn eşzamanlı olmalı. */
export function transaction(db, fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const sonuc = fn();
    db.exec("COMMIT");
    return sonuc;
  } catch (hata) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw hata;
  }
}

/** SQLite kısıt hatası mı? (CHECK, UNIQUE, FK, tetikleyici: birincil kod 19) */
export function isConstraintError(hata, tur) {
  if (!hata || typeof hata.errcode !== "number" || (hata.errcode & 0xff) !== 19) return false;
  if (!tur) return true;
  return { unique: [2067, 1555], check: [275], foreignKey: [787], trigger: [1811] }[tur]?.includes(hata.errcode) ?? false;
}

export function getMeta(db, anahtar) {
  const tablo = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'app_meta'").get();
  if (!tablo) return undefined;
  return db.prepare("SELECT value FROM app_meta WHERE key = ?").get(anahtar)?.value;
}
