/* IDOR: kullanıcı A, kullanıcı B'nin özel kaydını okuyamaz, değiştiremez, silemez */

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { DEMO_PAROLA, startTestServer } from "./helpers.js";

let s, ayse, mert, ayseAdres, mertAdres;

before(async () => {
  s = await startTestServer();
  ayse = s.agent();
  mert = s.agent();
  await ayse.login("ayse@demo.bendevar.test", DEMO_PAROLA);
  await mert.login("mert@demo.bendevar.test", DEMO_PAROLA);
  ayseAdres = (
    await ayse.post("/api/me/addresses", {
      label: "Atölye",
      line1: "Gizli Sokak No: 7 (sentetik)",
      neighborhood: "Moda",
      district: "Kadıköy",
      city: "İstanbul",
      postalCode: "34710",
      latitude: 40.987654,
      longitude: 29.026543,
    })
  ).json.address;
  mertAdres = (await mert.get("/api/me/addresses")).json.addresses[0];
});
after(async () => {
  await s.close();
});

describe("özel adreslere erişim", () => {
  it("sahibi kendi adresini tam koordinatla görür", async () => {
    const r = await ayse.get(`/api/me/addresses/${ayseAdres.id}`);
    assert.equal(r.status, 200);
    assert.equal(r.json.address.line1, "Gizli Sokak No: 7 (sentetik)");
    assert.equal(r.json.address.latitude, 40.987654);
  });

  it("B, A'nın adresini kimlik numarasıyla okuyamaz (404, varlığı da sızmaz)", async () => {
    const r = await mert.get(`/api/me/addresses/${ayseAdres.id}`);
    assert.equal(r.status, 404);
    assert.equal(r.json.error.code, "NOT_FOUND");
    assert.doesNotMatch(r.text, /Gizli Sokak|40\.98/);
    const yok = await mert.get("/api/me/addresses/999999");
    assert.deepEqual(r.json, yok.json, "başkasının kaydı ile hiç olmayan kayıt aynı yanıtı verir");
  });

  it("B, A'nın adresini değiştiremez ve silemez; A'nın kaydı aynı kalır", async () => {
    const once = (await ayse.get(`/api/me/addresses/${ayseAdres.id}`)).json.address;
    assert.equal((await mert.patch(`/api/me/addresses/${ayseAdres.id}`, { line1: "Ele geçirildi" })).status, 404);
    assert.equal((await mert.del(`/api/me/addresses/${ayseAdres.id}`)).status, 404);
    const sonra = (await ayse.get(`/api/me/addresses/${ayseAdres.id}`)).json.address;
    assert.deepEqual(sonra, once);
  });

  it("kimlik numarası taraması yalnız kendi kayıtlarını döndürür", async () => {
    const enBuyuk = s.db.prepare("SELECT max(id) AS n FROM private_addresses").get().n;
    const bulunan = [];
    for (let id = 1; id <= enBuyuk + 2; id++) {
      const r = await mert.get(`/api/me/addresses/${id}`);
      if (r.status === 200) bulunan.push(r.json.address.id);
    }
    assert.deepEqual(bulunan, [mertAdres.id]);
  });

  it("liste uçları yalnız sahibinin kayıtlarını içerir", async () => {
    const m = (await mert.get("/api/me/addresses")).json.addresses;
    assert.ok(m.every((a) => a.id !== ayseAdres.id));
    assert.doesNotMatch(JSON.stringify(m), /Gizli Sokak/);
  });

  it("gövdeye başka kullanıcı kimliği eklemek işe yaramaz (fazla alanlar atılır)", async () => {
    const r = await mert.post("/api/me/addresses", {
      label: "Deneme",
      line1: "Örnek Cadde 9",
      neighborhood: "Moda",
      district: "Kadıköy",
      city: "İstanbul",
      userId: 1,
      user_id: 1,
    });
    assert.equal(r.status, 201);
    const sahip = s.db.prepare("SELECT user_id FROM private_addresses WHERE id = ?").get(r.json.address.id).user_id;
    assert.equal(sahip, 2);
  });

  it("silinen adres sahibine de görünmez; ikinci silme 404", async () => {
    const yeni = (await mert.post("/api/me/addresses", { label: "Geçici", line1: "Silinecek Sokak 1", neighborhood: "Moda", district: "Kadıköy", city: "İstanbul" })).json.address;
    assert.equal((await mert.del(`/api/me/addresses/${yeni.id}`)).status, 204);
    assert.equal((await mert.get(`/api/me/addresses/${yeni.id}`)).status, 404);
    assert.equal((await mert.del(`/api/me/addresses/${yeni.id}`)).status, 404);
    assert.ok(s.db.prepare("SELECT deleted_at FROM private_addresses WHERE id = ?").get(yeni.id).deleted_at, "yumuşak silme");
  });

  it("adres alanları sunucuda doğrulanır", async () => {
    const r = await mert.post("/api/me/addresses", { label: "X", line1: "ab", neighborhood: "M", district: "Kadıköy", city: "İstanbul", postalCode: "12ab", latitude: 41 });
    assert.equal(r.status, 400);
    assert.deepEqual(Object.keys(r.json.error.fields).sort(), ["line1", "longitude", "neighborhood", "postalCode"]);
  });

  it("profil yalnız kendi kaydını günceller", async () => {
    const r = await mert.patch("/api/me/profile", { displayName: "Mert Yeni (demo)", bio: "Merhaba", city: null });
    assert.equal(r.status, 200);
    assert.equal(r.json.profile.displayName, "Mert Yeni (demo)");
    assert.equal(r.json.profile.city, null);
    assert.equal((await ayse.get("/api/me")).json.profile.displayName, "Ayşe (demo)");
  });
});
