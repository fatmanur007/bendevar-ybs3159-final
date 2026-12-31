/* Yönetim aramaları Türkçe büyük/küçük harfe ve aksana takılmaz (SQLite LIKE yalnız ASCII katlar). */

import test from "node:test";
import assert from "node:assert/strict";
import { DEMO_PAROLA, startTestServer } from "./helpers.js";

test("ilan ve kişi araması Türkçe harflerde aynı kaydı bulur, joker karakter kaçırılır", async (t) => {
  const s = await startTestServer();
  t.after(() => s.close());
  s.db.prepare("UPDATE listings SET title = 'İTFAİYE MERDİVENİ Çelik %50' WHERE id = 1").run();
  s.db.prepare("UPDATE profiles SET display_name = 'Çiğdem IŞIK' WHERE user_id = 1").run();
  const a = s.agent();
  assert.equal((await a.post("/api/auth/login", { email: "yonetici@demo.bendevar.test", password: DEMO_PAROLA })).status, 200);
  const say = async (yol, q) => (await a.get(`/api/admin/${yol}?q=${encodeURIComponent(q)}`)).json.total;
  for (const q of ["itfaiye", "İTFAİYE", "çelik", "ÇELİK", "celik", "%50"]) assert.equal(await say("listings", q), 1, q);
  for (const q of ["çiğdem", "ÇİĞDEM", "ışık", "IŞIK", "ayse@demo", "AYSE@DEMO"]) assert.equal(await say("users", q), 1, q);
  assert.equal(await say("listings", "_%_yok"), 0);
});
