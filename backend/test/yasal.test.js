/* Yasal metinler ve ortak footer (2026-12-23): dört bağlantı her sayfada var ve dolu bir sayfaya gider. */

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { WEB_KOKU } from "../config.js";
import { startTestServer } from "./helpers.js";

const oku = (dosya) => readFileSync(path.join(WEB_KOKU, dosya), "utf8");
const FOOTER = /<footer class="v2-alt"[\s\S]*?<\/footer>/;
const BAGLAR = [["kvkk.html", "KVKK Aydınlatma Metni"], ["gizlilik.html", "Gizlilik Politikası"], ["kosullar.html", "Kullanım Koşulları"], ["iletisim.html", "İletişim"]];
const METINLER = {
  "kvkk.html": { bolum: 8, konular: [/Veri Sorumlusu/, /Hukuki sebep/, /aktarıldığı üçüncü kişileri bilme/, /otomatik sistemlerle analiz/, /9\. maddesi/, /saklama süreleri henüz belirlenmemiştir/] },
  "gizlilik.html": { bolum: 11, konular: [/üyelik bilgilerinin korunması/, /E-posta ve iletişim/, /kullanıcı işlemleri/, /güvenliğinin sağlanması/, /Üçüncü taraf/, /saklama ve silme/, /talepleriniz/] },
  "kosullar.html": { bolum: 14, konular: [/çalışma sistemi/, /Doğru bilgi verme/, /Eşya sahiplerinin/, /Kiracıların/, /teslim alma ve iade/, /Hasar/, /anlaşmazlıklar/, /izin verilmeyen/, /askıya alınması/, /sorumluluk sınırları/, /güncellenmesi/] },
};

describe("footer ve yasal metinler", () => {
  let s;
  before(async () => { s = await startTestServer(); });
  after(() => s.close());

  it("ortak footer her sayfada aynıdır ve dört bağlantıyı taşır", () => {
    const footer = readdirSync(WEB_KOKU).filter((f) => f.endsWith(".html")).map((f) => [f, oku(f).match(FOOTER)?.[0]]).filter(([, a]) => a);
    assert.equal(footer.length, 26); // kampanyalar.html eklendi
    const sade = (h) => h.replace(' aria-current="page"', "");
    for (const [f, a] of footer) {
      assert.equal(sade(a), sade(footer[0][1]), f);
      for (const [adres, ad] of BAGLAR) assert.match(sade(a), new RegExp(`<a href="${adres}"[^>]*>${ad}</a>`), `${f} › ${ad}`);
      assert.ok(oku(f).includes('src="js/yasal.js"'), f);
    }
  });

  it("hata sayfalarında da dört bağlantı vardır", () => {
    for (const f of ["404.html", "500.html"]) for (const [adres, ad] of BAGLAR) assert.ok(oku(f).includes(`<a href="/${adres}">${ad}</a>`), `${f} › ${ad}`);
  });

  it("dört adres açılır; üç metin sunucudan dolu gelir ve istenen konuları kapsar", async () => {
    for (const [adres] of BAGLAR) assert.equal((await fetch(`${s.base}/${adres}`)).status, 200, adres);
    for (const [adres, { bolum, konular }] of Object.entries(METINLER)) {
      const html = await (await fetch(`${s.base}/${adres}`)).text();
      const metin = html.match(/data-yasal-metin[^>]*>([\s\S]*?)<\/article>/)[1];
      assert.equal(metin.match(/<h2 id="b\d+">/g).length, bolum, adres);
      for (const k of konular) assert.match(metin, k, adres);
      assert.match(metin, /eşya kiralama ve kiraya verme hizmeti sunan bir platform/, adres);
      assert.doesNotMatch(metin, /Son güncelleme/, adres);
      for (const [, no] of html.matchAll(/href="#(b\d+)"/g)) assert.ok(metin.includes(`id="${no}"`), `${adres}#${no}`);
    }
  });

  it("hiçbir sayfada öğrenci ya da ders projesi ifadesi yoktur", () => {
    for (const f of readdirSync(WEB_KOKU).filter((a) => a.endsWith(".html"))) assert.doesNotMatch(oku(f), /öğrenci|ders (proje|kapsam)|akademik|üniversite|eğitim amac|platform projesi|prototip|proje (ekibi|aşama)/i, f);
  });

  it("ödeme, depozito ve güvence çalışıyormuş gibi anlatılmaz", () => {
    const k = oku("kosullar.html");
    assert.match(k, /ödeme ve depozito hizmeti henüz aktif değildir/);
    assert.match(k, /Sigorta, garanti veya hasar güvencesi yoktur/);
    assert.match(k, /Depozito hizmeti henüz aktif olmadığı için gerçek bir güvence sağlamaz/);
  });

  it("iletişim sayfasında e-posta adresi tıklanabilir", () => {
    assert.ok(oku("iletisim.html").includes('<a href="mailto:bendevar.destek@gmail.com">bendevar.destek@gmail.com</a>'));
  });
});
