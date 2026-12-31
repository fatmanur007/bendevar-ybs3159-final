/* Dil modeli sağlayıcısı (ai-app/src/saglayici.js) · P17
   Ortak arayüz:
     { ad: "gemini" | "simulation" | "test", simule: boolean, model,
       uret({ sistem, icerik, araclar, aracsiz }) → { icerik, metin, cagrilar: [{ id, ad, arg }], kullanim: { giren, cikan } } }
   Gemini bağlantısı Ders 08 uygulamasındaki (BendeVar_ai) mantığın Node karşılığıdır: aynı sağlayıcı, aynı hata
   sınıfları, kotada bekleyip yeniden deneme. Ek paket yok; resmî REST ucu ve Node'un kendi fetch'i kullanılır.
   Anahtar yalnız x-goog-api-key başlığında gider: adrese, günlüğe ve hata metnine yazılmaz. */

import { simulasyonSaglayici } from "./simulasyon.js";

export class LlmHatasi extends Error {
  constructor(kod, ayrinti = "") { super(kod + (ayrinti ? ` (${ayrinti})` : "")); this.kod = kod; }
}
const YEDEK_MODEL = "gemini-3.5-flash-lite"; // ayarlanan model bulunamazsa, kotası dolarsa (kota model başınadır), yoğunsa ya da gecikirse
const KOTA_MOLASI = 10 * 60 * 1000;          // bu süre yedekle sürer, sonra asıl model yeniden denenir
const YOGUN_MOLASI = 3 * 60 * 1000;         // yoğunluk ve gecikme daha çabuk geçer
const ZAMAN_ASIMI = 30 * 1000, ASIL_SURESI = 12 * 1000; // yoğun saatte asıl model 30 sn'yi aşıyordu; kişi o kadar beklemez
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

export function geminiSaglayici({ anahtarAl, model, getir = fetch, adres = "https://generativelanguage.googleapis.com/v1beta/models/", gecikmeler = [1500, 4000] }) {
  let asil = model, molaSonu = 0, etkin = model;
  async function iste(govde) {
    let y;
    try {
      y = await getir(`${adres}${etkin}:generateContent`, {
        method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": anahtarAl() }, body: JSON.stringify(govde), signal: AbortSignal.timeout(etkin === YEDEK_MODEL ? ZAMAN_ASIMI : ASIL_SURESI),
      });
    } catch (h) {
      throw new LlmHatasi(h?.name === "TimeoutError" ? "LLM_TIMEOUT" : "LLM_OFFLINE");
    }
    let j = null;
    try { j = await y.json(); } catch { /* gövde JSON değil */ }
    if (y.ok) return j;
    const durum = String(j?.error?.status ?? "");
    const anahtarSorunu = (j?.error?.details ?? []).some((d) => d?.reason === "API_KEY_INVALID");
    if (y.status === 401 || y.status === 403 || anahtarSorunu) throw new LlmHatasi("LLM_AUTH", String(y.status));
    if (y.status === 404) throw new LlmHatasi("LLM_MODEL", etkin);
    if (y.status === 429) throw new LlmHatasi("LLM_QUOTA", "429");
    if (y.status >= 500) throw new LlmHatasi("LLM_BUSY", String(y.status));
    throw new LlmHatasi("LLM_FAILED", `${y.status} ${/^[A-Z_]{3,40}$/.test(durum) ? durum : ""}`.trim());
  }
  return {
    ad: "gemini", simule: false, get model() { return etkin; },
    async uret({ sistem, icerik, araclar, aracsiz = false }) {
      const govde = {
        systemInstruction: { parts: [{ text: sistem }] }, contents: icerik,
        ...(araclar?.length ? { tools: [{ functionDeclarations: araclar }], ...(aracsiz ? { toolConfig: { functionCallingConfig: { mode: "NONE" } } } : {}) } : {}),
        generationConfig: { maxOutputTokens: 4096, },
      };
      etkin = Date.now() < molaSonu ? YEDEK_MODEL : asil;
      let j;
      for (let deneme = 0; ; deneme++) {
        // Asıl model varsayılan düzeyde 15-40 sn sürüyordu. Yedeğin varsayılanı zaten en düşük düzey.
        if (etkin === YEDEK_MODEL) delete govde.generationConfig.thinkingConfig; else govde.generationConfig.thinkingConfig = { thinkingLevel: "LOW" };
        try { j = await iste(govde); break; } catch (h) {
          if (h.kod === "LLM_MODEL" && etkin !== YEDEK_MODEL) { etkin = asil = YEDEK_MODEL; continue; }
          if (["LLM_QUOTA", "LLM_BUSY", "LLM_TIMEOUT"].includes(h.kod) && etkin !== YEDEK_MODEL) { molaSonu = Date.now() + (h.kod === "LLM_QUOTA" ? KOTA_MOLASI : YOGUN_MOLASI); etkin = YEDEK_MODEL; continue; }
          if (!["LLM_QUOTA", "LLM_BUSY"].includes(h.kod) || deneme >= gecikmeler.length) throw h;
          await bekle(gecikmeler[deneme]);
        }
      }
      const a = j?.candidates?.[0];
      if (!a?.content?.parts?.length) throw new LlmHatasi(j?.promptFeedback?.blockReason || a?.finishReason === "SAFETY" ? "LLM_REFUSED" : "LLM_EMPTY");
      const p = a.content.parts;
      return {
        icerik: { ...a.content, role: "model" }, // düşünce imzaları (thoughtSignature) dahil AYNEN geri gönderilir; yoksa API 400 döner
        metin: p.filter((x) => typeof x.text === "string" && !x.thought).map((x) => x.text).join("").trim(),
        cagrilar: p.filter((x) => x.functionCall).map((x) => ({ id: x.functionCall.id, ad: x.functionCall.name, arg: x.functionCall.args ?? {} })),
        kullanim: { giren: j.usageMetadata?.promptTokenCount ?? null, cikan: (j.usageMetadata?.candidatesTokenCount ?? 0) + (j.usageMetadata?.thoughtsTokenCount ?? 0) || null },
      };
    },
  };
}

/** Yapılandırmadan sağlayıcı. none → null: asistan kapalı olduğunu söyler, sitenin geri kalanı etkilenmez. */
export function saglayiciKur(a) {
  if (a.provider === "gemini") return geminiSaglayici({ anahtarAl: a.anahtarAl, model: a.model });
  return a.provider === "simulation" ? simulasyonSaglayici() : null;
}
