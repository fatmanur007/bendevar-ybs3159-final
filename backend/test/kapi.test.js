// 2026-12-23: kapı ve pencere dili — dosyalar bağlı, gerçek veriye dayanıyor, güvenlik kurallarına uyuyor
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const kok = new URL("../../website/", import.meta.url);
const oku = (y) => readFileSync(new URL(y, kok), "utf8");
const sayfalar = readdirSync(kok).filter((a) => a.endsWith(".html") && oku(a).includes("css/v2-etkilesim.css"));
const js = oku("js/kapi.js");

test("site sayfaları kapı katmanını en son stil olarak ve betiğini ertelenmiş yükler", () => {
  assert.ok(sayfalar.length >= 20);
  for (const s of sayfalar) {
    const h = oku(s), stiller = [...h.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]);
    // Ana sayfa, Keşfet ve galeride en sonda yalnız masaüstü düzeni durur (css/v2-masaustu.css)
    if (["index.html", "urunler.html", "galeri.html"].includes(s)) assert.equal(stiller.pop(), "css/v2-masaustu.css", s);
    assert.equal(stiller.at(-1), "css/v2-kapi.css", s);
    assert.equal((h.match(/<script src="js\/kapi\.js" defer><\/script>/g) || []).length, 1, s);
  }
});
test("hata sayfaları kapı stilini mutlak yolla yükler, betik kullanmaz", () => {
  for (const s of ["404.html", "500.html"]) { const h = oku(s); assert.match(h, /href="\/css\/v2-kapi\.css"/); assert.doesNotMatch(h, /<script\s+src/); }
});
test("sayfalardaki bütün boş durum çizimleri tanımlı", () => {
  const tanimli = new Set([...js.matchAll(/^ {4}([a-z]+): YER/gm)].map((m) => m[1]));
  for (const s of sayfalar) for (const m of oku(s).matchAll(/data-cizim="([^"]+)"/g)) assert.ok(tanimli.has(m[1]), `${s}: ${m[1]}`);
});
test('çizimler sabittir; "Hangi kapıda ne var" bölümü geri gelmedi; bekleyen öge betiksiz görünür', () => {
  assert.equal((js.match(/innerHTML/g) || []).length, 1, "yalnız sabit çizimler innerHTML kullanır");
  assert.doesNotMatch(js, /fetch\(/, "kapı dili veri çekmez");
  assert.doesNotMatch(oku("index.html"), /data-pencereler|data-cephe|Hangi kapıda ne var/);
  // Kaydırınca beliren ögeyi yalnız betik gizler: HTML'de data-gir yazılı değildir
  for (const f of ["index.html", "hakkimizda.html", "nasil-calisir.html", "iletisim.html"]) assert.doesNotMatch(oku(f), /data-gir=/, f);
});
test("kapı katmanı satır içi stil bırakmaz ve hareketi azaltma tercihine uyar", () => {
  for (const s of ["index.html", "nasil-calisir.html", "404.html", "500.html", "kiralama.html"]) for (const m of oku(s).matchAll(/<[^>]*kp-[^>]*>/g)) assert.doesNotMatch(m[0], /\sstyle="/, s);
  assert.match(oku("css/v2-kapi.css"), /prefers-reduced-motion: reduce/);
});
