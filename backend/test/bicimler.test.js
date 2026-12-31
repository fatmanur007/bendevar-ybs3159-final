/* Tarayıcıdaki ortak biçimler: Türkiye günü ve kuruşlu tutar. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const bos = () => undefined;
const belge = { addEventListener: bos, querySelector: () => null, querySelectorAll: () => [], documentElement: { dataset: {} }, createElement: () => ({}) };
const o = { document: belge, location: { pathname: "/", search: "", hash: "" }, addEventListener: bos, Intl, Date, URL, console };
o.window = o;
vm.runInNewContext(readFileSync(new URL("../../website/js/bv-api.js", import.meta.url), "utf8"), o);

test("gece yarısından sonraki kayıt Türkiye gününü gösterir", () => {
  assert.equal(o.BV.gun("2026-12-23T21:18:00.000Z"), "24 Aralık 2026");
  assert.equal(o.BV.gun("2026-12-24"), "24 Aralık 2026");
});
test("kuruş varsa iki hane, yoksa tam lira yazılır", () => {
  assert.equal(o.BV.para(15050), "150,50 TL");
  assert.equal(o.BV.para(125000), "1.250 TL");
});
