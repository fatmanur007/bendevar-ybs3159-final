/* =====================================================================
   Yedekleme ve geri yükleme (database/yedek.js) · P13
   ---------------------------------------------------------------------
   Yedek klasörü: bendevar.sqlite + uploads/ + yedek.json (özet ve satır sayıları).
   - VACUUM INTO, sunucu çalışırken de tutarlı tek dosya üretir (WAL dahil).
   - Yedek, yazıldıktan hemen sonra açılıp denetlenir; bozuksa hata verir ve silinir.
   - Geri yükleme var olan veri tabanının ya da fotoğraf klasörünün ÜSTÜNE YAZMAZ.
   Yedekte kişisel veri vardır: şifreli ve erişimi sınırlı yerde saklanmalıdır.
   ===================================================================== */

import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const DOSYA = "bendevar.sqlite";
const ozet = (yol) => createHash("sha256").update(readFileSync(yol)).digest("hex");
const fotoSayisi = (dizin) => (existsSync(dizin) ? readdirSync(dizin).length : 0);

function denetle(dosya) {
  const db = new DatabaseSync(dosya, { readOnly: true });
  try {
    const butun = db.prepare("PRAGMA integrity_check").get().integrity_check;
    if (butun !== "ok") throw new Error(`Veri tabanı bütünlük denetiminden geçmedi: ${butun}`);
    const yabanci = db.prepare("PRAGMA foreign_key_check").all();
    if (yabanci.length) throw new Error(`Yabancı anahtar hatası: ${yabanci.length} satır`);
    const tablolar = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
    return Object.fromEntries(tablolar.map((t) => [t.name, db.prepare(`SELECT count(*) AS n FROM "${t.name}"`).get().n]));
  } finally {
    db.close();
  }
}

export function yedekAl(db, { uploadDir, hedefKok, ortam, simdi = new Date() }) {
  const hedef = path.join(hedefKok, `yedek-${simdi.toISOString().replace(/[:.]/g, "-")}`);
  if (existsSync(hedef)) throw new Error(`Bu adla bir yedek zaten var: ${hedef}`);
  mkdirSync(hedef, { recursive: true, mode: 0o700 });
  try {
    const dosya = path.join(hedef, DOSYA);
    db.prepare("VACUUM INTO ?").run(dosya);
    // Önce veri tabanı, sonra fotoğraflar: yedek sırasında eklenen foto fazlalık olur, eksiklik değil.
    if (existsSync(uploadDir)) cpSync(uploadDir, path.join(hedef, "uploads"), { recursive: true });
    const bilgi = {
      createdAt: simdi.toISOString(),
      environment: ortam,
      sha256: ozet(dosya),
      rows: denetle(dosya),
      uploads: fotoSayisi(path.join(hedef, "uploads")),
    };
    writeFileSync(path.join(hedef, "yedek.json"), JSON.stringify(bilgi, null, 2) + "\n", { mode: 0o600 });
    return { hedef, ...bilgi };
  } catch (hata) {
    rmSync(hedef, { recursive: true, force: true });
    throw hata;
  }
}

export function yedektenYukle(kaynak, { databasePath, uploadDir, ortam }) {
  const bilgi = JSON.parse(readFileSync(path.join(kaynak, "yedek.json"), "utf8"));
  const dosya = path.join(kaynak, DOSYA);
  if (bilgi.environment !== ortam) throw new Error(`Yedek "${bilgi.environment}" ortamına ait, şu an "${ortam}".`);
  if (ozet(dosya) !== bilgi.sha256) throw new Error("Yedek dosyası değişmiş ya da bozulmuş (özet tutmuyor).");
  for (const y of [databasePath, `${databasePath}-wal`, `${databasePath}-shm`]) {
    if (existsSync(y)) throw new Error(`Hedefte dosya var, üstüne yazılmaz: ${y}. Sunucuyu durdurup dosyayı başka yere taşı.`);
  }
  if (fotoSayisi(uploadDir)) throw new Error(`Hedef fotoğraf klasörü dolu, üstüne yazılmaz: ${uploadDir}`);
  mkdirSync(path.dirname(databasePath), { recursive: true });
  cpSync(dosya, databasePath);
  if (existsSync(path.join(kaynak, "uploads"))) cpSync(path.join(kaynak, "uploads"), uploadDir, { recursive: true });
  const satirlar = denetle(databasePath);
  if (JSON.stringify(satirlar) !== JSON.stringify(bilgi.rows)) throw new Error("Geri yüklenen satır sayıları yedekle tutmuyor.");
  return { ...bilgi, uploads: fotoSayisi(uploadDir) };
}
