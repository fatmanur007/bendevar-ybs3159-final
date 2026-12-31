/* Buluşma kodu: teslim ve iadede iki ayrı oturumun eşleşmesi, kontrol listesi ve çift onay. */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { DEMO_ILANLAR } from "../../database/demo-katalog.js";
import { KOD_MS, bulusmaDefteri } from "../lib/bulusma.js";
import { bugunTR, gunEkle } from "../lib/tarih.js";
import { DEMO_PAROLA, odemeYap, startTestServer, yeniKullanici } from "./helpers.js";

const ILANLAR = DEMO_ILANLAR.filter((l) => l.sahip === 1 && l.durum === "published" && l.minGun === 1);

describe("buluşma kodu", () => {
  let s, sahip, kiraci, yabanci, sira = 0;
  beforeEach(async () => { // her deneme kendi geçici sunucusunda
    sira = 0;
    s = await startTestServer();
    sahip = s.agent();
    kiraci = s.agent();
    await sahip.login("ayse@demo.bendevar.test", DEMO_PAROLA);
    await kiraci.login("mert@demo.bendevar.test", DEMO_PAROLA);
    yabanci = await yeniKullanici(s, "yabanci@ornek.test", undefined, "Yabancı Kişi");
  });
  afterEach(() => s.close());

  /** Bugün teslim edilecek, kesinleşmiş kiralama (depozitosuz ilan; TEST ödemesi). */
  async function kesin() {
    const l = ILANLAR[sira++ % ILANLAR.length];
    s.db.prepare("UPDATE listings SET deposit_kurus = 0 WHERE id = ?").run(l.id);
    const start = bugunTR(), end = gunEkle(start, 1);
    const q = (await s.agent().get(`/api/listings/${l.id}/quote?start=${start}&end=${end}`)).json.quote;
    const t = await kiraci.post("/api/rentals", { listingId: l.id, start, end, requestKey: randomBytes(16).toString("base64url"), expectedTotalKurus: q.totalKurus });
    assert.equal(t.status, 201, t.text);
    const id = t.json.rental.id;
    assert.equal((await sahip.post(`/api/rentals/${id}/approve`, { pickupTime: "10:00", returnTime: "18:00" })).status, 200);
    assert.equal((await odemeYap(kiraci, id)).dogrulama.json.rental.status, "confirmed");
    return id;
  }
  const b = async (a, id) => (await a.get(`/api/rentals/${id}/bulusma`)).json.meeting;
  const p = (a, id, yol, govde) => a.post(`/api/rentals/${id}/bulusma/${yol}`, govde);
  const kod = async (a, id, stage, ek = {}) => (await p(a, id, "kod", { stage, ...ek })).json.meeting.code.value;
  const hepsi = async (a, id) => (await b(a, id)).checklist.map((m) => m.id);
  const eslestir = async (gosteren, giren, id, stage) => { const k = await kod(gosteren, id, stage); assert.equal((await p(giren, id, "esles", { stage, code: k })).status, 200); return k; };
  const teslimEt = async (id) => {
    const k = await eslestir(sahip, kiraci, id, "teslim");
    for (const a of [sahip, kiraci]) assert.equal((await p(a, id, "onay", { stage: "teslim", checked: await hepsi(a, id) })).status, 200);
    return k;
  };

  it("teslimden iadeye bütün akış: kod yalnız gösterende, eşleşme tek başına tamamlamaz, iki onay tamamlar", async () => {
    const id = await kesin();
    const k = await kod(sahip, id, "teslim");
    assert.match(k, /^\d{6}$/);
    const goren = await kiraci.get(`/api/rentals/${id}/bulusma`);
    assert.equal(goren.json.meeting.codeActive, true);
    assert.equal(goren.json.meeting.code, null);
    assert.ok(!goren.text.includes(k), "kod girene hiçbir alanda gitmez");
    assert.equal((await p(kiraci, id, "kod", { stage: "teslim" })).status, 403, "kiracı teslim kodu üretemez");
    assert.equal((await p(sahip, id, "esles", { stage: "teslim", code: k })).status, 403, "gösteren kendi kodunu giremez");

    assert.equal((await p(kiraci, id, "onay", { stage: "teslim", checked: [] })).json.error.code, "NOT_MATCHED");
    assert.equal((await p(kiraci, id, "esles", { stage: "teslim", code: k })).json.replay, false);
    assert.equal((await p(kiraci, id, "esles", { stage: "teslim", code: k })).json.replay, true, "çift tıklama");
    assert.equal(s.db.prepare("SELECT status FROM rentals WHERE id = ?").get(id).status, "confirmed", "eşleşme işlemi tamamlamaz");

    const liste = await hepsi(sahip, id);
    assert.ok(liste.length >= 4);
    assert.equal((await p(sahip, id, "onay", { stage: "teslim", checked: liste.slice(1) })).json.error.code, "CHECKLIST_INCOMPLETE");
    assert.equal((await p(sahip, id, "onay", { stage: "teslim", checked: liste })).status, 200);
    let g = await b(kiraci, id);
    assert.ok(g.theirApprovalAt && !g.myApprovalAt && g.stage === "teslim", "tek onay: karşı taraf bekleniyor");
    const [x, y] = await Promise.all([1, 2].map(() => p(kiraci, id, "onay", { stage: "teslim", checked: liste })));
    assert.deepEqual([x.status, y.status], [200, 200], "eşzamanlı çift tıklama");
    assert.equal(s.db.prepare("SELECT count(*) AS n FROM rental_events WHERE rental_id = ? AND kind LIKE 'handover_%'").get(id).n, 2);

    g = await b(kiraci, id);
    assert.equal(g.stage, "iade");
    assert.equal(g.matched, false, "teslim eşleşmesi iadeye taşınmaz");
    assert.equal((await p(sahip, id, "kod", { stage: "iade" })).status, 403, "iade kodunu kiracı gösterir");
    assert.equal((await p(sahip, id, "kod", { stage: "teslim" })).json.error.code, "STAGE_CHANGED");
    const ik = await kod(kiraci, id, "iade");
    assert.notEqual(ik, k);
    assert.equal((await p(sahip, id, "esles", { stage: "iade", code: k })).json.error.code, "CODE_OTHER_STAGE", "teslim kodu iadede geçmez");
    assert.equal((await b(sahip, id)).code, null);
    assert.equal((await p(sahip, id, "esles", { stage: "iade", code: ik })).status, 200);
    for (const a of [kiraci, sahip]) assert.equal((await p(a, id, "onay", { stage: "iade", checked: await hepsi(a, id) })).status, 200);
    const son = (await kiraci.get(`/api/rentals/${id}`)).json.rental;
    assert.equal(son.status, "completed");
    assert.ok(son.handover.actualAt && son.return.actualAt);
    assert.equal((await b(kiraci, id)).stage, null);
  });

  it("yanlış, yenilenen, süresi dolan ve kilitlenen kod", async () => {
    const id = await kesin();
    const k1 = await kod(sahip, id, "teslim");
    assert.equal(await kod(sahip, id, "teslim"), k1, "yeniden tıklamak kodu değiştirmez");
    const k2 = await kod(sahip, id, "teslim", { renew: true });
    assert.notEqual(k1, k2);
    assert.equal((await p(kiraci, id, "esles", { stage: "teslim", code: k1 })).json.error.code, "CODE_STALE");
    const yanlis = () => p(kiraci, id, "esles", { stage: "teslim", code: ["000001", "000002"].find((c) => c !== k2 && c !== k1) });
    for (let i = 0; i < 4; i++) assert.equal((await yanlis()).json.error.code, "CODE_WRONG");
    assert.equal((await yanlis()).json.error.code, "CODE_LOCKED");
    assert.equal((await p(kiraci, id, "esles", { stage: "teslim", code: k2 })).status, 409, "kilitlenen kod doğru olsa da geçmez");
    const k3 = await kod(sahip, id, "teslim");
    mock.timers.enable({ apis: ["Date"], now: Date.now() + KOD_MS + 1000 });
    try {
      const r = await p(kiraci, id, "esles", { stage: "teslim", code: k3 });
      assert.match(r.json.error.message, /süresi doldu/);
      assert.equal((await b(sahip, id)).closed, "sure");
    } finally { mock.timers.reset(); }
    assert.equal((await p(kiraci, id, "esles", { stage: "teslim", code: "12a456" })).status, 400);
  });

  it("yabancı, girişsiz ve CSRF'siz istek mevcut kurallarla reddedilir; kod başka kiralamada geçmez", async () => {
    const [id, oteki] = [await kesin(), await kesin()];
    assert.equal((await yabanci.get(`/api/rentals/${id}/bulusma`)).status, 404);
    assert.equal((await p(yabanci, id, "kod", { stage: "teslim" })).status, 404);
    assert.equal((await s.agent().get(`/api/rentals/${id}/bulusma`)).status, 401);
    assert.equal((await sahip.post(`/api/rentals/${id}/bulusma/kod`, { stage: "teslim" }, { withCsrf: false })).status, 403);
    const k = await kod(sahip, id, "teslim");
    await kod(sahip, oteki, "teslim");
    assert.notEqual((await p(kiraci, oteki, "esles", { stage: "teslim", code: k })).status, 200);
    assert.equal((await b(kiraci, oteki)).matched, false);
  });

  it("vazgeçme eşleşmeyi kapatır, eski kodu geçersiz kılar, kaydedilmiş onaya dokunmaz", async () => {
    const id = await kesin();
    const k = await eslestir(sahip, kiraci, id, "teslim");
    await p(sahip, id, "onay", { stage: "teslim", checked: await hepsi(sahip, id) });
    assert.equal((await p(kiraci, id, "vazgec", { stage: "teslim" })).json.meeting.matched, false);
    assert.equal((await p(kiraci, id, "esles", { stage: "teslim", code: k })).json.error.code, "CODE_STALE");
    assert.ok((await b(sahip, id)).myApprovalAt);
    await eslestir(sahip, kiraci, id, "teslim");
    await p(kiraci, id, "onay", { stage: "teslim", checked: await hepsi(kiraci, id) });
    assert.equal((await b(kiraci, id)).stage, "iade");
  });

  it("teslimde eksik parça: bildirim açılır, iki taraf da onaylayamaz; geri çekilince sürer", async () => {
    const id = await kesin();
    await eslestir(sahip, kiraci, id, "teslim");
    const govde = { stage: "teslim", description: "Eksik: şarj cihazı kutudan çıkmadı." };
    const [x, y] = [await p(kiraci, id, "sorun", govde), await p(kiraci, id, "sorun", govde)];
    assert.equal(x.json.replay, false, x.text);
    assert.equal(y.json.replay, true, "çift tıklama ikinci bildirim açmaz");
    for (const a of [sahip, kiraci]) assert.equal((await p(a, id, "onay", { stage: "teslim", checked: await hepsi(a, id) })).json.error.code, "ISSUE_OPEN");
    assert.equal((await kiraci.get(`/api/rentals/${id}`)).json.rental.disputeStatus, "open");
    const rapor = (await b(kiraci, id)).openReports[0].id;
    assert.equal((await kiraci.post(`/api/rentals/${id}/damage/${rapor}/withdraw`, {})).status, 200);
    assert.equal((await p(kiraci, id, "onay", { stage: "teslim", checked: await hepsi(kiraci, id) })).status, 200);
  });

  it("iadede hasar: sahip mevcut hasar akışıyla kaydeder, sorunsuz onay reddedilir, bildirim açık kalır", async () => {
    const id = await kesin();
    await teslimEt(id);
    await eslestir(kiraci, sahip, id, "iade");
    const r = await p(sahip, id, "sorun", { stage: "iade", description: "Gövdede yeni bir çatlak var." });
    assert.equal(r.status, 200, r.text);
    assert.ok(r.json.meeting.myApprovalAt);
    assert.equal((await p(kiraci, id, "onay", { stage: "iade", checked: await hepsi(kiraci, id) })).json.error.code, "ISSUE_OPEN");
    assert.equal((await p(kiraci, id, "onay", { stage: "iade", checked: [], withIssue: true })).status, 200);
    const son = (await sahip.get(`/api/rentals/${id}`)).json.rental;
    assert.equal(son.status, "completed");
    assert.equal(son.disputeStatus, "open");
  });

  it("defter: yeniden başlayan sunucu eski kodu tanımaz", () => {
    const a = bulusmaDefteri(), y = bulusmaDefteri();
    const k = a.kodAc(1, "teslim").kod;
    assert.notEqual(a.acilis, y.acilis);
    assert.throws(() => y.esles(1, "teslim", k, () => []), { code: "NO_CODE" });
  });
});
