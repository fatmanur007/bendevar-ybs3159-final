// Site değişiklikleri (2026-12-22): sadakat puanı, mesajlarda dış iletişim engeli, Bandırma bölgesi.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { sadakatHesapla } from "../routes/me.js";
import { iletisimEngeli } from "../lib/iletisim.js";
import { BOLGELER, bolgeBul, bolgeEslestir } from "../lib/bolgeler.js";

describe("Site değişiklikleri (2026-12-22)", () => {
  it("sadakat puanı: kiralama 10, değerlendirme 5; seviye sınırları", () => {
    assert.deepEqual(sadakatHesapla({ kiralama: 0, degerlendirme: 0 }).level, "Yeni komşu");
    const a = sadakatHesapla({ kiralama: 4, degerlendirme: 2 });
    assert.equal(a.points, 50);
    assert.equal(a.level, "Güvenilir komşu");
    assert.equal(a.nextLevel, "Mahalle elçisi");
    assert.equal(a.pointsToNext, 100);
    const b = sadakatHesapla({ kiralama: 15, degerlendirme: 0 });
    assert.equal(b.level, "Mahalle elçisi");
    assert.equal(b.nextLevel, null);
  });

  it("mesaj engeli: dış iletişim yakalanır, olağan metin geçer", () => {
    for (const t of ["0532 111 22 33", "+90 (532) 111-22-33", "kerem@ornek.test", "TR33 0006 1005 1978 6457 8413 26",
                     "WhatsApp'tan yaz", "telegramdan ulaş", "İnstagram hesabım", "www.ornek.com", "numaranı ver"]) {
      assert.ok(iletisimEngeli(t), t);
    }
    for (const t of ["Cumartesi 10:00 kapıda buluşalım", "Depozito 500 TL", "12.01.2027 teslim", "İğne ve iplik lazım"]) {
      assert.equal(iletisimEngeli(t), null, t);
    }
  });

  it("bölge: Bandırma ve 20 mahalle; eski İstanbul adresleri Bandırma'ya çözülür, öneride görünmez", () => {
    assert.equal(BOLGELER.length, 21);
    assert.ok(BOLGELER.every((b) => b.il === "Balıkesir" && b.ilce === "Bandırma"));
    assert.equal(bolgeBul("kadikoy-moda").ilce, "Bandırma");
    assert.equal(bolgeEslestir("Kadıköy"), null);
    assert.equal(bolgeEslestir("paşabayır").ad, "Paşabayır");
  });
});
