/* Sesli okuma (ai-app/src/seslendirme.js) · ElevenLabs
   Anahtar yalnız sunucuda durur ve yalnız xi-api-key başlığında gider: adrese, günlüğe ve hata metnine yazılmaz.
   Ses numarası koda yazılmaz: ELEVENLABS_VOICE_ID boşsa hesaptaki seslerden seçilir. Sıra: kişinin kendi tasarladığı
   ses, Türkçe ses, ötekiler (ücretsiz hesapta Voice Library sesleri API'den kullanılamaz).
   (Hazır "Default" sesler 31 Aralık 2026'da kaldırılıyor; sabit numara o gün bozulurdu.) */

export class SesHatasi extends Error {
  constructor(kod, ayrinti = "") { super(kod + (ayrinti ? ` (${ayrinti})` : "")); this.kod = kod; }
}
const ADRES = "https://api.elevenlabs.io";
const ZAMAN_ASIMI = 20 * 1000;
const SES_NO = /^[A-Za-z0-9]{10,40}$/;

/** Yanıtı kulağa uygun düz metne çevirir ve cümle sonunda keser. */
export function sesMetni(ham, enCok = 600) {
  const duz = String(ham ?? "")
    .split("\n").map((s) => s.trim().replace(/^(?:[-•]|\d+\.)\s+/, "").replace(/[*_#`]+/g, "")).filter(Boolean)
    .map((s) => (/[.!?…:]$/.test(s) ? s : s + ".")).join(" ")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/(\d)\.(?=\d{3}(?!\d))/g, "$1")      // 1.250 → 1250: ondalık gibi okunmasın
    .replace(/(\d[\d,]*)\s*(?:TL|₺)\s*\/\s*gün/g, "günlük $1 lira")
    .replace(/(\d)\s*(?:TL|₺)(?![\p{L}\d])/gu, "$1 lira")
    .replace(/(\d)\s*km(?![\p{L}\d])/gu, "$1 kilometre")
    .replace(/\[[^\]]{0,40}\]/g, "")               // köşeli ayraç bu modellerde ses yönergesi sayılır
    .replace(/\s+/g, " ").trim();
  if (duz.length <= enCok) return duz;
  const kisa = duz.slice(0, enCok);
  const son = Math.max(kisa.lastIndexOf(". "), kisa.lastIndexOf("! "), kisa.lastIndexOf("? "));
  return son > enCok / 3 ? kisa.slice(0, son + 1) : kisa.slice(0, kisa.lastIndexOf(" ")) + ".";
}

export function elevenSeslendirici({ anahtarAl, sesNo = null, model, getir = fetch }) {
  let secilen = sesNo;
  const sira = (v) => (/^(?:generated|cloned)$/.test(v.tur) ? 0 : 2) + (v.turkce ? 0 : 1);
  async function iste(yol, ek = {}) {
    let y;
    try {
      y = await getir(ADRES + yol, { ...ek, headers: { ...ek.headers, "xi-api-key": anahtarAl() }, signal: AbortSignal.timeout(ZAMAN_ASIMI) });
    } catch (h) {
      throw new SesHatasi(h?.name === "TimeoutError" ? "SES_ZAMAN" : "SES_BAGLANTI");
    }
    if (y.ok) return y;
    let d = null;
    try { d = (await y.json())?.detail; } catch { /* gövde JSON değil */ }
    const ipucu = [d?.code, d?.status].find((x) => /^[a-z_]{3,40}$/.test(x ?? "")) ?? "";
    const kota = y.status === 402 || /quota|insufficient_credits/.test(ipucu);
    const kod = kota ? "SES_KOTA" : y.status === 401 || y.status === 403 ? "SES_ANAHTAR" : y.status === 404 ? "SES_BULUNAMADI" : y.status === 429 ? "SES_YOGUN" : "SES_HATA";
    throw new SesHatasi(kod, `${y.status} ${ipucu}`.trim());
  }
  async function sesleriAl() {
    const { voices = [] } = await (await iste("/v2/voices?page_size=100")).json();
    const turkce = (v) => v.labels?.language === "tr" || (v.verified_languages ?? []).some((l) => l.language === "tr");
    return voices.filter((v) => SES_NO.test(v.voice_id ?? "")).map((v) => ({ no: v.voice_id, ad: String(v.name ?? ""), tur: String(v.category ?? ""), turkce: turkce(v) }))
      .sort((a, b) => sira(a) - sira(b));
  }
  return {
    ad: "ElevenLabs", model, sesleriAl,
    /** @returns {Promise<Buffer>} mp3 */
    async uret(metin, yeniden = false) {
      if (!secilen) {
        const [ilk] = await sesleriAl();
        if (!ilk) throw new SesHatasi("SES_BULUNAMADI", "hesapta ses yok");
        secilen = ilk.no;
      }
      let y;
      try {
        y = await iste(`/v1/text-to-speech/${secilen}?output_format=mp3_44100_64`, {
          method: "POST", headers: { "content-type": "application/json", accept: "audio/mpeg" },
          body: JSON.stringify({ text: metin, model_id: model, ...(/^eleven_v[34]/.test(model) ? { language_code: "tr" } : {}) }),
        });
      } catch (h) {
        if (h.kod !== "SES_BULUNAMADI" || yeniden) throw h;
        secilen = null; // ses hesaptan kalkmış: bir kez başka ses seçilir
        return this.uret(metin, true);
      }
      const ses = Buffer.from(await y.arrayBuffer());
      if (!ses.length) throw new SesHatasi("SES_HATA", "boş ses");
      return ses;
    },
  };
}

/** Yapılandırmadan. Anahtar yoksa null: arayüz tarayıcının kendi sesine döner. */
export const seslendiriciKur = (a) => (a?.enabled ? elevenSeslendirici({ anahtarAl: a.anahtarAl, sesNo: a.voiceId, model: a.model }) : null);
