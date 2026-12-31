/* =====================================================================
   Görsellerin 20 piksellik önizlemelerini js/gorsel-onizleme.js dosyasına yazar.
   js/etkilesim.js bunları, asıl görsel inene kadar bulanık zemin olarak kullanır.
   Site görseli eklenince ya da değişince:  node backend/scripts/gorsel-onizleme.js
   Veritabanına dokunmaz; kullanıcı fotoğrafları bu dosyaya girmez.
   ===================================================================== */
import { readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const KOK = fileURLToPath(new URL("../../website/", import.meta.url));
const dosyalar = readdirSync(KOK + "assets/images", { recursive: true, withFileTypes: true })
  .filter((d) => d.isFile() && d.name.endsWith(".webp"))
  .map((d) => (d.parentPath + "/" + d.name).replaceAll("\\", "/").split("/assets/images/")[1])
  .filter((y) => y.includes("/") || y === "hikaye.webp")
  .sort();
const satirlar = [];
for (const y of dosyalar) {
  const b = await sharp(KOK + "assets/images/" + y).resize(20).webp({ quality: 35 }).toBuffer();
  satirlar.push(`  ${JSON.stringify(y)}: ${JSON.stringify(b.toString("base64"))}`);
}
writeFileSync(KOK + "js/gorsel-onizleme.js",
  "/* Otomatik üretilir: node backend/scripts/gorsel-onizleme.js — elle düzenleme. */\nwindow.BVOnizleme = {\n" + satirlar.join(",\n") + "\n};\n");
console.log(satirlar.length + " önizleme yazıldı.");
