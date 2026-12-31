/* Yalnız yerel demo, yalnız istenirse: "node yerel-demo/demo.mjs 8767 fiyat"
   Katalogda her eşyadan bir tane olduğu için ücret önerisi benzer ilan bulamaz. Bu dosya geçici veritabanına
   dört örnek matkap ilanı ekler ki sunumda üç ücret seçeneği gösterilebilsin. Tutarlar örnektir, piyasa verisi değildir. */
import os from "node:os";
import path from "node:path";

const ORNEK = [["Darbeli matkap ve uç seti", 9500, "ece@demo.bendevar.test"], ["Şarjlı matkap, iki bataryalı", 12500, "deniz@demo.bendevar.test"], ["Çantalı şarjlı matkap", 14000, "ece@demo.bendevar.test"], ["Tornavida uçlu akülü matkap", 17500, "deniz@demo.bendevar.test"]];

export function ornekFiyatIlanlari(db, yol) {
  if (!path.resolve(yol).startsWith(path.resolve(os.tmpdir()))) throw new Error("Örnek ilan yalnız geçici demo veritabanına eklenir.");
  const asil = db.prepare("SELECT * FROM listings WHERE title = 'Çantalı akülü matkap ve uç seti' AND status = 'published' AND deleted_at IS NULL ORDER BY id DESC").get();
  if (!asil) return 0;
  const kapak = db.prepare("SELECT * FROM listing_images WHERE listing_id = ? AND deleted_at IS NULL ORDER BY sort_order, id LIMIT 1").get(asil.id);
  const { id, ...satir } = asil;
  const { id: _g, ...gorsel } = kapak;
  const yaz = (tablo, v) => Number(db.prepare(`INSERT INTO ${tablo} (${Object.keys(v).join(", ")}) VALUES (${Object.keys(v).map(() => "?").join(", ")})`).run(...Object.values(v)).lastInsertRowid);
  for (const [title, kurus, eposta] of ORNEK) {
    const sahip = db.prepare("SELECT id FROM users WHERE email = ? AND is_demo = 1").get(eposta);
    if (!sahip) continue;
    yaz("listing_images", { ...gorsel, listing_id: yaz("listings", { ...satir, owner_id: sahip.id, title, daily_price_kurus: kurus, pickup_address_id: null }) });
  }
  return ORNEK.length;
}
