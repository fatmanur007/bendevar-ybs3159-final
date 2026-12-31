// 2026-12-24: açık/koyu görünüm — hata sayfaları betiksiz, iki koyu palet aynı, tema ilk boyamadan önce
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const kok = new URL("../../website/", import.meta.url);
const oku = (y) => readFileSync(new URL(y, kok), "utf8");
const degerler = (blok) => Object.fromEntries([...blok.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));

test("hata sayfalarında hiç betik yok; koyu görünüm cihaz ayarını izler", () => {
  for (const s of ["404.html", "500.html"]) {
    const h = oku(s);
    assert.doesNotMatch(h, /<script|\son\w+=|javascript:/i, s);
    assert.match(h, /href="\/css\/v2-tema-sistem\.css"/, s);
    assert.doesNotMatch(h, /(?:href|src)="(?!\/|#)/, s + ": bütün yollar kökten başlar");
  }
  assert.match(oku("css/v2-tema-sistem.css"), /@media \(prefers-color-scheme: dark\)/);
});
test("betiksiz koyu palet sitedeki koyu paletle birebir aynı", () => {
  const site = degerler(oku("css/v2-tema.css").match(/:root\[data-tema="koyu"\] \{([\s\S]*?)\n\}/)[1]);
  const betiksiz = degerler(oku("css/v2-tema-sistem.css").match(/dark\) \{\s*:root \{([\s\S]*?)\n\}/)[1]);
  assert.ok(Object.keys(site).length > 25);
  assert.deepEqual(betiksiz, site);
});
test("tema kullanan sayfalarda tema.js stillerden önce ve bekletmeden yüklenir", () => {
  const s = readdirSync(kok).filter((a) => a.endsWith(".html") && oku(a).includes('href="css/v2-tema.css"'));
  assert.ok(s.length >= 15);
  for (const a of s) { const h = oku(a), t = h.indexOf('<script src="js/tema.js"></script>'); assert.ok(t > 0 && t < h.indexOf('<link rel="stylesheet"'), a); }
});
