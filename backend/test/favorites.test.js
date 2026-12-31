/* P05 · Favoriler: oturum, CSRF, yalnız yayındaki ilan, kullanıcı ayrımı, geçici favorileri birleştirme */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, describe, it } from "node:test";
import { DEMO_PAROLA, startTestServer } from "./helpers.js";

describe("favoriler", () => {
  let s;
  before(async () => {
    s = await startTestServer();
  });
  after(() => s.close());

  const girisli = async (email) => {
    const a = s.agent();
    assert.equal((await a.login(email, DEMO_PAROLA)).status, 200);
    return a;
  };

  it("sayfanın gönderdiği ekleme vekil sunucudan da geçer: PUT gövdesiz gitmez", async () => {
    // Paylaşım linki (tünel) gövdesiz PUT'u türsüz, parçalı iletir; sunucu bunu 415 ile reddeder. Sayfa bu yüzden JSON gövde gönderir.
    const kod = readFileSync(new URL("../../website/js/etkilesim.js", import.meta.url), "utf8");
    assert.match(kod, /method: "PUT", headers: \{ "content-type": "application\/json"[^}]*\}, body: "\{\}"/);
    const a = await girisli("mert@demo.bendevar.test");
    assert.equal((await a.put("/api/me/favorites/9", {})).status, 204);
    assert.ok((await a.get("/api/me/favorites")).json.listingIds.includes(9));
    assert.equal((await a.del("/api/me/favorites/9")).status, 204);
  });

  it("girişsiz istek 401", async () => {
    const a = s.agent();
    assert.equal((await a.get("/api/me/favorites")).status, 401);
    assert.equal((await a.put("/api/me/favorites/3")).status, 401);
  });

  it("ekleme CSRF belirteci ister; ekleme ve silme tekrarlanabilir", async () => {
    const a = await girisli("ayse@demo.bendevar.test");
    assert.equal((await a.put("/api/me/favorites/3", { withCsrf: false })).status, 403);
    assert.equal((await a.put("/api/me/favorites/3")).status, 204);
    assert.equal((await a.put("/api/me/favorites/3")).status, 204, "ikinci ekleme de 204");
    assert.equal((await a.put("/api/me/favorites/5")).status, 204);
    assert.deepEqual((await a.get("/api/me/favorites")).json.listingIds.sort(), [3, 5]);
    assert.equal((await a.del("/api/me/favorites/3", { withCsrf: false })).status, 403);
    assert.equal((await a.del("/api/me/favorites/3")).status, 204);
    assert.equal((await a.del("/api/me/favorites/3")).status, 204, "olmayanı silmek de 204");
    assert.deepEqual((await a.get("/api/me/favorites")).json.listingIds, [5]);
  });

  it("yalnız yayındaki ilan eklenir; yayından kalkan listeden düşer", async () => {
    const a = await girisli("mert@demo.bendevar.test");
    assert.equal((await a.put("/api/me/favorites/24")).status, 404, "duraklatılmış");
    assert.equal((await a.put("/api/me/favorites/25")).status, 404, "taslak");
    assert.equal((await a.put("/api/me/favorites/99999")).status, 404, "yok");
    assert.equal((await a.put("/api/me/favorites/abc")).status, 400);
    assert.equal((await a.put("/api/me/favorites/12")).status, 204);
    s.db.prepare("UPDATE listings SET status = 'paused' WHERE id = 12").run();
    assert.deepEqual((await a.get("/api/me/favorites")).json.listingIds, []);
    s.db.prepare("UPDATE listings SET status = 'published' WHERE id = 12").run();
    assert.deepEqual((await a.get("/api/me/favorites")).json.listingIds, [12]);
  });

  it("her kullanıcı yalnız kendi favorilerini görür", async () => {
    const ayse = await girisli("ayse@demo.bendevar.test");
    const deniz = await girisli("deniz@demo.bendevar.test");
    await ayse.put("/api/me/favorites/7");
    const d = (await deniz.get("/api/me/favorites")).json.listingIds;
    assert.ok(!d.includes(7) && !d.includes(5));
  });

  it("geçici favoriler birleştirilir: geçersiz ve yayında olmayanlar atlanır", async () => {
    const a = await girisli("selin@demo.bendevar.test");
    await a.put("/api/me/favorites/2");
    const r = await a.post("/api/me/favorites/merge", { listingIds: [2, 4, 4, 24, 25, 99999] });
    assert.equal(r.status, 200);
    assert.equal(r.json.added, 1);
    assert.deepEqual(r.json.listingIds.sort(), [2, 4]);
    assert.equal((await a.post("/api/me/favorites/merge", { listingIds: Array.from({ length: 51 }, (_, i) => i + 1) })).status, 400);
    assert.equal((await a.post("/api/me/favorites/merge", { listingIds: ["1"] })).status, 400);
    assert.equal((await a.post("/api/me/favorites/merge", { listingIds: [1] }, { withCsrf: false })).status, 403);
  });

  it("yayından kalkan favori ayrı uçta görünür; iç neden ve başkasının favorisi sızmaz", async () => {
    assert.equal((await s.agent().get("/api/me/favorites/kapali")).status, 401);
    const a = await girisli("ayse@demo.bendevar.test");
    assert.equal((await a.put("/api/me/favorites/3")).status, 204);
    const kapali = async (kim) => (await kim.get("/api/me/favorites/kapali")).json.items;
    assert.deepEqual(await kapali(a), []);
    const eski = s.db.prepare("SELECT status FROM listings WHERE id = 3").get().status;
    const yaz = (d) => s.db.prepare("UPDATE listings SET status = ?, status_reason = ? WHERE id = 3").run(d, d === "suspended" ? "deneme nedeni" : null);
    try {
      yaz("paused");
      const [k] = await kapali(a);
      assert.deepEqual(Object.keys(k).sort(), ["id", "paused", "title"]);
      assert.equal(k.id, 3);
      assert.equal(k.paused, true);
      yaz("suspended");
      assert.equal((await kapali(a))[0].paused, false, "askıya alma nedeni söylenmez");
      assert.deepEqual(await kapali(await girisli("deniz@demo.bendevar.test")), []);
    } finally {
      yaz(eski);
    }
  });
});
