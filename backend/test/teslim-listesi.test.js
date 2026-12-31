/* Teslimde onaylanan parça listesi, ilan sonradan değişse de iki tarafta aynı kalır. */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { DEMO_ILANLAR } from "../../database/demo-katalog.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { DEMO_PAROLA, odemeYap, startTestServer } from "./helpers.js";

const ILAN = DEMO_ILANLAR.find((l) => l.sahip === 1 && l.durum === "published" && l.elden && l.teslimAdresi && l.minGun === 1);

async function kirala(s, icerik) {
  const sahip = s.agent(), kiraci = s.agent();
  await sahip.login("ayse@demo.bendevar.test", DEMO_PAROLA);
  await kiraci.login("mert@demo.bendevar.test", DEMO_PAROLA);
  const yaz = (parcalar) => s.db.prepare("UPDATE listings SET description = ? WHERE id = ?").run(`Uzun ve düzgün bir ilan açıklaması.\n\nİçinde neler var: ${parcalar.join("; ")}.`, ILAN.id);
  yaz(icerik);
  const start = bugunTR(), end = gunEkle(start, 1);
  const q = (await kiraci.get(`/api/listings/${ILAN.id}/quote?start=${start}&end=${end}`)).json.quote;
  const id = (await kiraci.post("/api/rentals", { listingId: ILAN.id, start, end, requestKey: randomBytes(16).toString("base64url"), expectedTotalKurus: q.totalKurus })).json.rental.id;
  assert.equal((await sahip.post(`/api/rentals/${id}/approve`, { pickupTime: "10:00", returnTime: "18:30", meetingNote: "Girişte buluşalım." })).status, 200);
  await odemeYap(kiraci, id);
  const liste = async (a) => (await a.get(`/api/rentals/${id}`)).json.rental.listing;
  return { sahip, kiraci, id, yaz, liste };
}

test("ilk teslim onayındaki liste sabitlenir; ilan düzenlenince değişmez", async (t) => {
  const s = await startTestServer();
  t.after(() => s.close());
  const k = await kirala(s, ["Matkap", "Şarj aleti"]);
  assert.equal((await k.kiraci.post(`/api/rentals/${k.id}/handover`)).status, 200);
  k.yaz(["Matkap", "Şarj aleti", "Yedek batarya"]);
  assert.equal((await k.sahip.post(`/api/rentals/${k.id}/handover`)).json.rental.status, "in_progress");
  for (const a of [k.kiraci, k.sahip]) {
    const l = await k.liste(a);
    assert.deepEqual(l.contents, ["Matkap", "Şarj aleti"]);
    assert.equal(l.contentsFixed, true);
  }
});

test("çok uzun liste kayda sığdırılır ve eksik olduğu yazılır", async (t) => {
  const s = await startTestServer();
  t.after(() => s.close());
  const k = await kirala(s, Array.from({ length: 30 }, (_, i) => `Uzun adlı parça numarası ${i + 1}`));
  assert.equal((await k.liste(k.kiraci)).contentsFixed, false);
  assert.equal((await k.kiraci.post(`/api/rentals/${k.id}/handover`)).status, 200);
  const c = (await k.liste(k.kiraci)).contents;
  assert.match(c.at(-1), /^ve \d+ parça daha$/);
});
