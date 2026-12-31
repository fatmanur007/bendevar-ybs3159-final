/* Rol sınırları: admin / ops / marketing sunucuda denetlenir; yetki kendine verilemez */

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { DEMO_PAROLA, startTestServer } from "./helpers.js";

let s;
const ajan = {};
before(async () => {
  s = await startTestServer();
  for (const ad of ["ayse", "mert", "yonetici", "operasyon", "pazarlama"]) {
    ajan[ad] = s.agent();
    const r = await ajan[ad].login(`${ad}@demo.bendevar.test`, DEMO_PAROLA);
    assert.equal(r.status, 200, ad);
  }
});
after(async () => {
  await s.close();
});

const kod = async (a, yontem, yol) => (await a[yontem](yol)).status;

describe("rol sınırları", () => {
  it("rolsüz kullanıcı personel uçlarına erişemez; oturumsuz istek 401", async () => {
    for (const yol of ["/api/admin/users", "/api/admin/audit-events", "/api/marketing/consents/summary"]) {
      assert.equal(await kod(ajan.ayse, "get", yol), 403, yol);
      assert.equal(await kod(s.agent(), "get", yol), 401, yol);
    }
    assert.equal(await kod(ajan.ayse, "put", "/api/admin/users/2/roles/admin"), 403);
  });

  it("aynı hesap hem kiralayan hem eşya sahibi bağlamını kullanır: rol gerekmez", async () => {
    const r = await ajan.ayse.get("/api/me");
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.user.roles, []);
  });

  it("ops kullanıcı listesini okur ama yetki veremez, denetim kaydını göremez", async () => {
    const r = await ajan.operasyon.get("/api/admin/users");
    assert.equal(r.status, 200);
    assert.equal(r.json.total, 10); // P04: 5 hesap + P05: 5 demo üye
    assert.doesNotMatch(r.text, /argon2|password/i, "parola özeti dönmez");
    assert.doesNotMatch(r.text, /sentetik adres/, "adres dönmez");
    assert.equal(await kod(ajan.operasyon, "put", "/api/admin/users/2/roles/ops"), 403);
    assert.equal(await kod(ajan.operasyon, "get", "/api/admin/audit-events"), 403);
    assert.equal(await kod(ajan.operasyon, "get", "/api/marketing/consents/summary"), 403);
  });

  it("marketing yalnız toplu izin özetini görür", async () => {
    const r = await ajan.pazarlama.get("/api/marketing/consents/summary");
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.summary, [
      { purpose: "marketing_email", granted: false, users: 1 },
      { purpose: "marketing_email", granted: true, users: 1 },
    ]);
    assert.doesNotMatch(r.text, /@/, "kişi bilgisi yok");
    assert.equal(await kod(ajan.pazarlama, "get", "/api/admin/users"), 403);
    assert.equal(await kod(ajan.pazarlama, "get", "/api/admin/audit-events"), 403);
  });

  it("admin kendi yetkisini değiştiremez", async () => {
    for (const yontem of ["put", "del"]) {
      const r = await ajan.yonetici[yontem]("/api/admin/users/3/roles/marketing");
      assert.equal(r.status, 403);
      assert.equal(r.json.error.code, "SELF_ROLE_CHANGE");
    }
  });

  it("admin yetki verir; yetki bir sonraki istekte etkili olur ve geri alınabilir; denetim kaydına düşer", async () => {
    assert.equal(await kod(ajan.mert, "get", "/api/admin/users"), 403);
    const ver = await ajan.yonetici.put("/api/admin/users/2/roles/ops");
    assert.equal(ver.status, 200);
    assert.deepEqual(ver.json.roles, ["ops"]);
    assert.equal(await kod(ajan.mert, "get", "/api/admin/users"), 200, "yeni giriş gerekmeden");
    assert.equal(await kod(ajan.mert, "put", "/api/admin/users/1/roles/admin"), 403, "ops yetki dağıtamaz");

    const al = await ajan.yonetici.del("/api/admin/users/2/roles/ops");
    assert.deepEqual(al.json.roles, []);
    assert.equal(await kod(ajan.mert, "get", "/api/admin/users"), 403);

    const d = await ajan.yonetici.get("/api/admin/audit-events");
    assert.equal(d.status, 200);
    const eylemler = d.json.events.map((e) => `${e.action}:${e.targetId}:${e.metadata?.role ?? ""}`);
    assert.ok(eylemler.includes("role.grant:2:ops"));
    assert.ok(eylemler.includes("role.revoke:2:ops"));
  });

  it("geçersiz rol ya da olmayan kullanıcı reddedilir", async () => {
    assert.equal(await kod(ajan.yonetici, "put", "/api/admin/users/2/roles/superuser"), 400);
    assert.equal(await kod(ajan.yonetici, "put", "/api/admin/users/9999/roles/ops"), 404);
  });

  it("personel istekleri de CSRF belirteci ister", async () => {
    const r = await ajan.yonetici.put("/api/admin/users/2/roles/marketing", { withCsrf: false });
    assert.equal(r.status, 403);
    assert.equal(r.json.error.code, "CSRF");
  });

  it("kullanıcı araması joker karakterleri kaçışlar", async () => {
    assert.equal((await ajan.yonetici.get("/api/admin/users?q=ayse")).json.total, 1);
    assert.equal((await ajan.yonetici.get("/api/admin/users?q=%25")).json.total, 0);
  });
});
