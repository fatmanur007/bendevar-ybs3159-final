/* =====================================================================
   Veri tabanı komutları (database/cli.js) · P04
     npm run db:migrate            bekleyen göçleri uygular
     npm run db:rollback [-- N]    son N göçü geri alır (varsayılan 1; "all": hepsi)
     npm run db:status             uygulanan / bekleyen göçler
     npm run db:seed               deterministik demo verisi (üretimde çalışmaz)
     npm run crm:seed              sentetik ders verisini crm_* tablolarına yükler (üretimde çalışmaz; tekrar güvenli)
     npm run db:reset              hepsini geri al + göç + tohum (yalnız development)
     npm run db:retention          saklama süresi dolan kayıtları temizler
     npm run db:backup [-- KLASÖR] veri tabanı + fotoğraf yedeği (varsayılan: veri tabanının yanında yedekler/)
     npm run db:restore -- YEDEK   yedeği BOŞ hedefe yükler; var olan dosyanın üstüne yazmaz
   ===================================================================== */

import path from "node:path";
import { loadConfig } from "../backend/config.js";
import { openDatabase } from "./database.js";
import { migrateDown, migrateUp, migrationStatus } from "./migrate.js";
import { runRetention } from "./retention.js";
import { sentetikIlerlet } from "./crm-canli.js";
import { referansVeriSeti, sentetikYukle } from "./crm-sentetik.js";
import { kesfet36Ekle } from "./demo-kesfet36.js";
import { demoAvatarlariEkle } from "./demo-avatar.js";
import { demoTarihleriYay } from "./demo-tarih.js";
import { demoGecmisEkle } from "./demo-gecmis.js";
import { demoZenginlestir } from "./demo-zengin.js";
import { seed } from "./seed.js";
import { yedekAl, yedektenYukle } from "./yedek.js";

const [komut, arg] = process.argv.slice(2);
let config, db;
try {
  config = loadConfig();
  if (["backup", "restore"].includes(komut) && config.databasePath === ":memory:") {
    throw new Error("Bellekteki veri tabanı yedeklenemez; DATABASE_PATH ver.");
  }
  if (komut === "restore") {
    // Veri tabanı AÇILMADAN yapılır (açmak boş dosya oluşturur)
    if (!arg) throw new Error("Yedek klasörünü ver: npm run db:restore -- <klasör>");
    const b = yedektenYukle(path.resolve(arg), { databasePath: config.databasePath, uploadDir: config.uploadDir, ortam: config.nodeEnv });
    console.log(`Geri yüklendi: ${b.createdAt} yedeği, ${b.rows.users ?? 0} kullanıcı, ${b.uploads} fotoğraf dosyası → ${config.databasePath}`);
    process.exit(0);
  }
  db = openDatabase(config.databasePath);
} catch (hata) {
  console.error(`Hata: ${hata.message}`);
  process.exit(1);
}
const yer = config.databasePath === ":memory:" ? "bellek" : config.databasePath;

try {
  switch (komut) {
    case "migrate": {
      const uygulanan = migrateUp(db, { environment: config.nodeEnv });
      console.log(uygulanan.length ? `Uygulandı: ${uygulanan.join(", ")}` : "Bekleyen göç yok.", `(${config.nodeEnv}: ${yer})`);
      break;
    }
    case "rollback": {
      const adim = arg === "all" ? Infinity : Number(arg ?? 1);
      if (!(adim >= 1)) throw new Error("Adım sayısı 1 ya da daha büyük olmalı (ya da \"all\").");
      const geri = migrateDown(db, { environment: config.nodeEnv, steps: adim });
      console.log(geri.length ? `Geri alındı: ${geri.join(", ")}` : "Geri alınacak göç yok.");
      break;
    }
    case "status": {
      const d = migrationStatus(db);
      console.log(`Ortam: ${config.nodeEnv} · Veri tabanı: ${yer}`);
      for (const r of d.applied) console.log(`  ✓ ${r.version} ${r.name}  (${r.applied_at})`);
      for (const g of d.pending) console.log(`  · ${g.version} ${g.name}  (bekliyor)`);
      for (const g of d.changed) console.log(`  ! ${g.version} ${g.name}  DOSYA DEĞİŞMİŞ`);
      break;
    }
    case "seed": {
      const s = await seed(db, config);
      const kesfet = await kesfet36Ekle(db); // Keşfet kategorileri ve 36 ilan olmadan sayfa eksik kalır
      s.categories += kesfet.kategori + demoZenginlestir(db).altKategori; s.users += kesfet.hesap; s.listings += kesfet.ilan;
      demoTarihleriYay(db); demoGecmisEkle(db, { komisyonBp: config.commissionRateBp ?? 1000 }); await demoAvatarlariEkle(db, config.uploadDir); // yalnız demo kayıtlar
      console.log(`Demo verisi yüklendi (${s.parts.join(" + ")}): ${s.users} kullanıcı, ${s.categories} kategori, ${s.addresses} özel adres, ${s.listings} ilan, ${s.blocks} kapalı gün aralığı.`);
      break;
    }
    case "crm-seed": {
      const s = sentetikYukle(db, config);
      sentetikIlerlet(db, config);
      s.dataset = referansVeriSeti(db);
      console.log(`${s.loaded ? "Yüklendi" : "Zaten yüklü"}: ${s.dataset.label}, ${s.dataset.scope_start} – ${s.dataset.scope_end}, içerik özeti ${s.dataset.content_sha256.slice(0, 12)}…`);
      break;
    }
    case "reset": {
      if (config.nodeEnv !== "development") throw new Error("db:reset yalnız development ortamında çalışır.");
      migrateDown(db, { environment: config.nodeEnv, steps: Infinity });
      migrateUp(db, { environment: config.nodeEnv });
      const s = await seed(db, config);
      const kesfet = await kesfet36Ekle(db);
      demoZenginlestir(db);
      demoTarihleriYay(db); demoGecmisEkle(db, { komisyonBp: config.commissionRateBp ?? 1000 }); await demoAvatarlariEkle(db, config.uploadDir);
      s.users += kesfet.hesap; s.listings += kesfet.ilan;
      sentetikYukle(db, config);
      sentetikIlerlet(db, config);
      console.log(`Veri tabanı sıfırlandı: ${s.users} demo kullanıcı, ${s.listings} demo ilan yüklendi.`);
      break;
    }
    case "demo-yorumlar": {
      // 2026-12-22: sentetik kiralama geçmişi ve değerlendirmeler. Gerçek geliştirme veri tabanında çalışmaz.
      if (path.basename(config.databasePath) === "bendevar-dev.sqlite") throw new Error("demo-yorumlar gerçek geliştirme veri tabanında çalıştırılmaz.");
      const { demoYorumlariYukle } = await import("./demo-yorumlar.js");
      const s = demoYorumlariYukle(db, { komisyonBp: config.commissionRateBp ?? 1000 });
      console.log(s.atlandi ? "Demo değerlendirmeleri zaten yüklü." : `Demo geçmişi yüklendi: ${s.kiralama} kiralama, ${s.degerlendirme} değerlendirme, ${s.mesaj} mesaj.`);
      break;
    }
    case "retention": {
      console.log("Temizlenen kayıtlar:", runRetention(db));
      break;
    }
    case "backup": {
      const hedefKok = arg ? path.resolve(arg) : path.join(path.dirname(config.databasePath), "yedekler");
      const b = yedekAl(db, { uploadDir: config.uploadDir, hedefKok, ortam: config.nodeEnv });
      console.log(`Yedek alındı ve denetlendi: ${b.hedef} (${b.rows.users ?? 0} kullanıcı, ${b.uploads} fotoğraf dosyası)`);
      break;
    }
    default:
      console.error("Kullanım: node database/cli.js migrate|rollback [N|all]|status|seed|crm-seed|demo-yorumlar|reset|retention|backup [KLASÖR]|restore YEDEK");
      process.exitCode = 2;
  }
} catch (hata) {
  console.error(`Hata: ${hata.message}`);
  process.exitCode = 1;
} finally {
  db.close();
}
