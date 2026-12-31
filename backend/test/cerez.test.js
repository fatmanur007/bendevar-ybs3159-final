/* Çerez tercihi (js/cerez.js): gerçek dosya, sahte belge ve depolarla çalıştırılır. */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";

const KAYNAK = readFileSync(path.join(import.meta.dirname, "../../website/js/cerez.js"), "utf8");
const KONUM = "bendevar-konum";

function depo(ilk = {}, kapali = false) {
  const m = new Map(Object.entries(ilk));
  const y = (f) => (...a) => { if (kapali) throw new Error("depolama kapalı"); return f(...a); };
  return { m, getItem: y((k) => (m.has(k) ? m.get(k) : null)), setItem: y((k, v) => void m.set(k, String(v))), removeItem: y((k) => void m.delete(k)) };
}
/** Bir sekme açar. Aynı `yerel` ve `kavanoz` verilirse aynı tarayıcının başka sekmesidir. */
function sekme({ yerel = depo(), oturum = depo(), kavanoz = { cerez: "" }, cerezKapali = false } = {}) {
  // Şerit çizilebilsin diye her şeye boş yanıt veren öğe; burada yalnız saklama davranışı sınanır.
  const oge = () => new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : oge()), apply: () => oge(), set: () => true });
  const document = {
    createElement: oge, body: oge(), documentElement: oge(),
    addEventListener() {}, querySelector: () => null, visibilityState: "visible",
    get cookie() { return kavanoz.cerez; },
    set cookie(v) { if (!cerezKapali) kavanoz.cerez = v.split(";")[0]; },
  };
  const window = { addEventListener() {} };
  vm.runInNewContext(KAYNAK, { window, document, localStorage: yerel, sessionStorage: oturum, location: { protocol: "http:" }, setTimeout() {}, CustomEvent: class {} });
  return { bv: window.BVCerez, yerel, oturum, kavanoz };
}

test("izin süresi dolmuşsa eski kalıcı değer okunmaz ve silinir", () => {
  const s = sekme({ yerel: depo({ [KONUM]: "Eski Semt", "bendevar-favoriler": "[4]" }) });
  assert.equal(s.bv.oku(KONUM), null);
  assert.equal(s.yerel.m.has(KONUM), false, "yeni izinde canlanmasın");
  assert.equal(s.yerel.m.get("bendevar-favoriler"), "[4]", "zorunlu kayda dokunulmaz");
});

test("karar verilmeden ya da reddedilmişken yalnız açık sekmeye yazılır", () => {
  for (const cerez of ["", "bv_cerez=zorunlu", "bv_cerez=bozuk", "bv_cerez=tercihler"]) {
    const s = sekme({ kavanoz: { cerez } });
    s.bv.sakla(KONUM, "Dere");
    assert.equal(s.yerel.m.size, 0, cerez);
    assert.equal(s.bv.oku(KONUM), "Dere", cerez);
  }
});

test("kabul edilince kalıcı olur, yeni sekmede okunur", () => {
  const a = sekme();
  a.bv.sakla(KONUM, "Dere");
  assert.equal(a.bv.sec("tercih"), true);
  assert.equal(sekme({ yerel: a.yerel, kavanoz: a.kavanoz }).bv.oku(KONUM), "Dere");
});

test("geri alınınca kalıcı kayıt silinir ve açık kalan eski sekme geri yazamaz", () => {
  const yerel = depo({ [KONUM]: "Dere" }), kavanoz = { cerez: "bv_cerez=tercih" };
  const eski = sekme({ yerel, kavanoz }), yeni = sekme({ yerel, kavanoz });
  assert.equal(yeni.bv.sec("zorunlu"), true);
  assert.equal(yerel.m.size, 0);
  eski.bv.sakla(KONUM, "Bentbaşı");
  assert.equal(yerel.m.size, 0);
  assert.equal(yeni.bv.oku(KONUM), "Dere", "seçim yapılan sekmede arama bozulmaz");
});

test("tercih saklanamıyorsa kaydedildi sayılmaz; depolama kapalıyken hata vermez", () => {
  const s = sekme({ cerezKapali: true, yerel: depo({}, true), oturum: depo({}, true) });
  assert.equal(s.bv.sec("tercih"), false);
  assert.equal(s.bv.oku(KONUM), null);
  assert.doesNotThrow(() => s.bv.sakla(KONUM, "Dere"));
});
