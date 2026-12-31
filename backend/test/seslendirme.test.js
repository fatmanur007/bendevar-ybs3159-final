/* Asistanın sesli okuması. GERÇEK hizmet çağrılmaz: sahte ağ ve sahte seslendirici kullanılır. */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { SesHatasi, elevenSeslendirici, sesMetni } from "../../ai-app/src/seslendirme.js";
import { loadConfig } from "../config.js";
import { DEMO_PAROLA, startTestServer } from "./helpers.js";

const yanit = (durum, govde) => new Response(typeof govde === "string" ? govde : JSON.stringify(govde), { status: durum });

describe("sesli okuma: metin ve bağlantı", () => {
  it("tutar, uzaklık ve listeler kulağa uygun okunur; uzun metin cümle sonunda biter", () => {
    assert.equal(sesMetni("Önerim:\n- Çadır: 1.250 TL / gün\n- Uzaklık 2,4 km"), "Önerim: Çadır: günlük 1250 lira. Uzaklık 2,4 kilometre.");
    assert.equal(sesMetni("**Tamam** [fısıltı] 31.12.2026"), "Tamam 31.12.2026.");
    const uzun = sesMetni("Bu bir cümledir. ".repeat(100));
    assert.ok(uzun.length <= 600 && uzun.endsWith("cümledir."));
    assert.equal(sesMetni("  \n"), "");
  });
  it("anahtar yalnız başlıkta gider; ses hesaptan seçilir, kendi tasarladığı ses öne geçer", async () => {
    const istekler = [];
    const s = elevenSeslendirici({
      anahtarAl: () => "gizli-anahtar-0123456789", model: "eleven_v4",
      getir: async (u, o) => {
        istekler.push([u, o]);
        return u.includes("/v2/voices") ? yanit(200, { voices: [
          { voice_id: "kutuphane00001", name: "K", category: "professional", labels: { language: "tr" } },
          { voice_id: "tasarlanan00001", name: "T", category: "generated", labels: {} },
        ] }) : yanit(200, "mp3");
      },
    });
    assert.equal(String(await s.uret("Merhaba.")), "mp3");
    assert.match(istekler[1][0], /text-to-speech\/tasarlanan00001\?/);
    assert.deepEqual(JSON.parse(istekler[1][1].body), { text: "Merhaba.", model_id: "eleven_v4", language_code: "tr" });
    for (const [u, o] of istekler) { assert.ok(!u.includes("gizli") && !String(o.body ?? "").includes("gizli")); assert.equal(o.headers["xi-api-key"], "gizli-anahtar-0123456789"); }
  });
  it("kaldırılmış ses yerine bir kez başka ses seçilir; hata kodları ayrılır ve anahtar içermez", async () => {
    let n = 0;
    const s = elevenSeslendirici({ anahtarAl: () => "gizli", sesNo: "eskises0000001", model: "eleven_v4", getir: async (u) => {
      n++;
      if (u.includes("eskises")) return yanit(404, { detail: { code: "voice_not_found" } });
      return u.includes("/v2/voices") ? yanit(200, { voices: [{ voice_id: "yenises0000001", name: "Y", category: "generated" }] }) : yanit(200, "yeni");
    } });
    assert.equal(String(await s.uret("a")), "yeni");
    assert.equal(n, 3);
    for (const [durum, detay, kod] of [[401, { code: "invalid_api_key" }, "SES_ANAHTAR"], [402, { code: "insufficient_credits" }, "SES_KOTA"], [401, { status: "quota_exceeded" }, "SES_KOTA"], [429, {}, "SES_YOGUN"], [500, {}, "SES_HATA"]]) {
      const h = elevenSeslendirici({ anahtarAl: () => "gizli", sesNo: "ses0000000001", model: "m", getir: async () => yanit(durum, { detail: { ...detay, message: "gizli" } }) });
      await assert.rejects(h.uret("a"), (x) => x.kod === kod && !x.message.includes("gizli"));
    }
  });
  it("yapılandırma: anahtar boşsa kapalı, JSON'a yazılmaz, testte verilemez", () => {
    const t = { NODE_ENV: "development", DATABASE_PATH: ":memory:" }, A = "sk_0123456789abcdef0123456789";
    assert.equal(loadConfig(t).speech.enabled, false);
    const c = loadConfig({ ...t, ELEVENLABS_API_KEY: A });
    assert.equal(c.speech.anahtarAl(), A);
    assert.ok(!JSON.stringify(c).includes(A));
    assert.throws(() => loadConfig({ ...t, NODE_ENV: "test", ELEVENLABS_API_KEY: A }), (h) => !h.message.includes(A));
    assert.throws(() => loadConfig({ ...t, ELEVENLABS_API_KEY: "hatalı anahtar değeri!!" }), (h) => !h.message.includes("hatalı anahtar"));
  });
});

describe("sesli okuma: uç", () => {
  const okunan = []; let s, hata = null;
  const model = { ad: "test", simule: false, model: "sahte", uret: async () => ({ icerik: { role: "model", parts: [{ text: "Tamam." }] }, metin: "Bana deneme@ornek.com adresinden yaz.", cagrilar: [], kullanim: {} }) };
  before(async () => { s = await startTestServer({ asistanSaglayici: model, seslendirici: { ad: "ElevenLabs", uret: async (m) => { okunan.push(m); if (hata) throw hata; return Buffer.from("0123456789"); } } }); });
  after(() => s.close());
  const sor = async (a) => (await a.post("/api/asistan/mesaj", { message: "Merhaba, ne yapabilirsin?" })).json;
  const al = (no, headers = {}) => fetch(`${s.base}/api/asistan/ses/${no}`, { headers });

  it("ses yalnız istenince üretilir, bir kez üretilir ve kişisel bilgi gönderilmez", async () => {
    const v = await sor(s.agent());
    assert.match(v.speech, /^[\w-]{43}$/);
    assert.equal(okunan.length, 0);
    const y = await al(v.speech);
    assert.equal(y.status, 200);
    assert.equal(y.headers.get("content-type"), "audio/mpeg");
    assert.equal(y.headers.get("cache-control"), "private, no-store");
    const p = await al(v.speech, { range: "bytes=2-4" });
    assert.deepEqual([p.status, p.headers.get("content-range"), await p.text()], [206, "bytes 2-4/10", "234"]);
    assert.equal((await al(v.speech, { range: "bytes=99-" })).status, 416);
    assert.equal(okunan.length, 1);
    assert.doesNotMatch(okunan[0], /ornek\.com/);
  });
  it("uydurma numara ve başka kişinin yanıtı okunmaz", async () => {
    assert.equal((await al("a".repeat(43))).status, 404);
    assert.equal((await al("kisa")).status, 400);
    const a = s.agent();
    await a.login("mert@demo.bendevar.test", DEMO_PAROLA);
    const v = await sor(a);
    assert.equal((await al(v.speech)).status, 404);
  });
  it("kota bitince uç kapanır, sohbet sürer", async () => {
    const v = await sor(s.agent());
    hata = new SesHatasi("SES_KOTA", "402");
    assert.equal((await al(v.speech)).status, 503);
    assert.equal((await (await fetch(s.base + "/api/asistan/durum")).json()).speech, null);
    const w = await sor(s.agent());
    assert.equal(w.speech, null);
    assert.ok(w.text);
  });
});
