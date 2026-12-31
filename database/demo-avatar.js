/* =====================================================================
   Demo üyelere profil fotoğrafı (database/demo-avatar.js)
   ---------------------------------------------------------------------
   Kullanım: DATABASE_PATH=… UPLOAD_DIR=… node database/demo-avatar.js
   Yalnız is_demo = 1 olan ve fotoğrafı OLMAYAN hesaba yazar; gerçek üyeye ve
   kullanıcının kendi yüklediği fotoğrafa dokunmaz. Yeniden çalıştırmak zararsızdır.
   Kim hangi fotoğrafı alır: demo-profil/eslesme.json. Eşleşme bir kez kategori içinde
   rastgele (tohum 20261227) yapıldı ve sabittir; her fotoğraf tek kişidedir. Kategorisi
   "belirsiz" olanın ve fotoğraf düşmeyenin fotoğrafı yoktur, baş harfi görünür.
   Seçim profiles.avatar_path alanına yazılır; bütün ekranlar oradan okur.
   İki yol da açıkça verilmelidir: varsayılan (asıl geliştirme) veri tabanına yazılmaz.
   ===================================================================== */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { gorseliIsle, gorseliSakla } from "../backend/lib/gorsel.js";
import { nowIso } from "../backend/lib/util.js";

const DIZIN = path.join(import.meta.dirname, "demo-profil");
/** e-posta → { ad, kategori: kadin|erkek|belirsiz, foto: "kadin/profil-01.webp" | null } */
export const DEMO_PROFIL = Object.freeze(JSON.parse(readFileSync(path.join(DIZIN, "eslesme.json"), "utf8")));
export const demoFotografi = (foto) => readFileSync(path.join(DIZIN, foto));

/** Eklenen üyelerin e-postalarını döner. */
export async function demoAvatarlariEkle(db, uploadDir) {
  const bul = db.prepare(`SELECT u.id, p.display_name AS ad FROM users u JOIN profiles p ON p.user_id = u.id
                           WHERE u.email = ? AND u.is_demo = 1 AND p.avatar_path IS NULL`);
  const yaz = db.prepare("UPDATE profiles SET avatar_path = ?, updated_at = ? WHERE user_id = ? AND avatar_path IS NULL");
  const eklenen = [];
  for (const [eposta, k] of Object.entries(DEMO_PROFIL).sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (!k.foto || !["kadin", "erkek"].includes(k.kategori)) continue;
    const u = bul.get(eposta);
    if (!u || u.ad.trim().split(/\s+/)[0] !== k.ad) continue; // adı değişen hesap için varsayım yapılmaz
    yaz.run(gorseliSakla(uploadDir, await gorseliIsle(demoFotografi(k.foto))), nowIso(), u.id);
    eklenen.push(eposta);
  }
  return eklenen;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { DATABASE_PATH: vt, UPLOAD_DIR: dizin } = process.env;
  if (!vt || !dizin || !existsSync(vt) || path.basename(vt) === "bendevar-dev.sqlite") {
    console.error("DATABASE_PATH ve UPLOAD_DIR açıkça verilmeli; asıl geliştirme veri tabanına yazılmaz.");
    process.exit(1);
  }
  const db = new DatabaseSync(vt);
  console.log("Fotoğraf eklenen demo üyeler:", await demoAvatarlariEkle(db, dizin));
  db.close();
}
