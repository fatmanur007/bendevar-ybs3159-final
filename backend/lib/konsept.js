/* =====================================================================
   Galeri konseptleri (backend/lib/konsept.js) · 2026-12-25
   ---------------------------------------------------------------------
   Burada yalnız "hangi iş için hangi tür eşya gerekir" yazar. İlan, fiyat ve müsaitlik
   ve fotoğraf yazmaz; hepsi yayındaki ilanlardan backend/lib/secki.js ile okunur.
   Kural: { sozler } ilan başlığında aranır (Türkçe harf ve ekten bağımsız), { altlar } ilanın alt
   kategorisidir, { haric } sözü geçen ilan girmez. sec: plan açılınca hazır seçilen ihtiyaç.
   ===================================================================== */

const i = (key, name, kural, sec = false) => Object.freeze({ key, name, sec, kural });

export const IHTIYAC = Object.freeze({
  projeksiyon: { sozler: ["projeksiyon"], altlar: ["sinema-projeksiyon"], haric: ["perde"] },
  perde: { sozler: ["projeksiyon perde", "sinema perde"] },
  ses: { sozler: ["hoparlor", "ses sistemi", "soundbar", "amfi"], altlar: ["parti-ses"], haric: ["karaoke"] },
  karaokeDj: { sozler: ["karaoke", "dj"], altlar: ["karaoke-dj"] },
  oturma: { sozler: ["sandalye", "tabure", "minder", "puf"], altlar: ["kamp-mobilya", "parti-masa-sandalye"] },
  isik: { sozler: ["isik", "isikli", "aydinlatma", "fener", "lamba", "projektor"], altlar: ["parti-isik"], haric: ["hoparlor", "softbox"] },
  enerji: { sozler: ["guc istasyon", "jenerator", "fener", "kafa lambasi", "kamp lambasi"], altlar: ["kamp-enerji"] },
  cadir: { sozler: ["cadir", "golgelik", "tente"], altlar: ["kamp-cadir"] },
  sogutucu: { sozler: ["buzdolabi", "sogutucu", "buzluk", "termos"], altlar: ["kamp-sogutucu"] },
  uyku: { sozler: ["uyku tulum", "kamp mat", "sisme yatak"], altlar: ["kamp-uyku"] },
  suUstu: { sozler: ["sup", "kano", "snorkel"], altlar: ["spor-su"] },
  delme: { sozler: ["matkap", "vidalama"], altlar: ["tamirat-delme"] },
  olcum: { sozler: ["lazer terazi", "lazer metre", "su terazisi"], altlar: ["tamirat-olcum"] },
  zimpara: { sozler: ["zimpara", "testere", "taslama", "kesme makine"], altlar: ["tamirat-kesme"], haric: ["vinil", "cim"] },
  boya: { sozler: ["boya tabanca", "boya", "rulo"], altlar: ["tamirat-boya"] },
  merdiven: { sozler: ["merdiven", "iskele"], altlar: ["tamirat-merdiven", "merdiven-iskele"] },
  supurge: { sozler: ["supurge"], altlar: ["temizlik-supurge"] },
  basincli: { sozler: ["basincli yikama"], altlar: ["temizlik-basincli"] },
  cim: { sozler: ["cim bicme", "tirpan", "misinali"] },
  budama: { sozler: ["budama", "cit kesme", "motorlu testere", "dal kesme"] },
  bahceBakim: { sozler: ["bahce", "toprak", "capa", "budama", "cit kesme"], altlar: ["tamirat-bahce", "bahce-aletleri"], haric: ["cim", "basincli", "masa", "sandalye"] },
  tasima: { sozler: ["vagon", "el arabasi", "tasima arabasi"], altlar: ["seyahat-tasima-arabasi"] },
  aniFoto: { sozler: ["anlik fotograf", "fotograf yazici"], altlar: ["parti-fotograf"] },
  susleme: { sozler: ["susleme", "balon", "kek stand"], altlar: ["parti-sus"] },
  kamera: { sozler: ["vlog kamera", "fotograf makine", "aynasiz", "kamera"], altlar: ["foto-kamera"], haric: ["anlik", "aksiyon", "guvenlik"] },
  video: { sozler: ["aksiyon kamera", "yaka mikrofon", "gimbal", "drone"], altlar: ["foto-aksiyon", "foto-ses"] },
  mikrofon: { sozler: ["mikrofon"], altlar: ["foto-ses"], haric: ["karaoke"] },
  tripod: { sozler: ["tripod", "gimbal"], altlar: ["foto-destek"], haric: ["lazer"] },
  cekimIsigi: { sozler: ["softbox", "led isik", "halka isik", "fon perde", "isik", "isikli"], altlar: ["foto-isik"], haric: ["hoparlor"] },
  koltukYikama: { sozler: ["koltuk", "hali yikama"], altlar: ["temizlik-koltuk-hali"] },
  buharli: { sozler: ["buharli"], altlar: ["temizlik-buhar"] },
});
const N = IHTIYAC;

export const KONSEPTLER = Object.freeze([
  { slug: "film", name: "Bahçe sineması", line: "Projeksiyon, ses ve oturacak yer; gerisi hava kararınca.",
    needs: [i("projeksiyon", "Projeksiyon", N.projeksiyon, true), i("ses", "Ses", N.ses, true), i("oturma", "Oturacak yer", N.oturma, true), i("perde", "Perde", N.perde), i("enerji", "Elektrik ve ışık", N.enerji)] },
  { slug: "kamp", name: "Deniz kenarında kamp", line: "Çadır, serin içecek ve akşam için elektrik.",
    needs: [i("cadir", "Çadır", N.cadir, true), i("oturma", "Masa ve sandalye", N.oturma, true), i("sogutucu", "Soğutucu", N.sogutucu, true), i("uyku", "Uyku tulumu ve mat", N.uyku), i("enerji", "Elektrik ve ışık", N.enerji), i("su", "Su üstü", N.suUstu)] },
  { slug: "tadilat", name: "Ev tadilatı", line: "Del, ölç, zımparala, boya. Aletleri işin bitince geri ver.",
    needs: [i("delme", "Matkap", N.delme, true), i("olcum", "Ölçüm", N.olcum, true), i("zimpara", "Zımpara ve kesme", N.zimpara), i("boya", "Boya", N.boya, true), i("merdiven", "Merdiven", N.merdiven), i("supurge", "Temizlik", N.supurge)] },
  { slug: "dogum-gunu", name: "Doğum günü", line: "Müzik, karaoke ve o günden kalan fotoğraflar.",
    needs: [i("ses", "Ses", N.ses, true), i("ani", "Anı fotoğrafı", N.aniFoto, true), i("karaoke", "Karaoke ve DJ", N.karaokeDj), i("oturma", "Masa ve sandalye", N.oturma), i("sus", "Süsleme", N.susleme), i("projeksiyon", "Projeksiyon", N.projeksiyon)] },
  { slug: "bahce", name: "Bahçe düzenleme", line: "Taşları yıka, çimi biç, dalları taşı.",
    needs: [i("basincli", "Basınçlı yıkama", N.basincli, true), i("cim", "Çim biçme", N.cim, true), i("budama", "Budama", N.budama), i("tasima", "Taşıma", N.tasima, true), i("merdiven", "Merdiven", N.merdiven)] },
  { slug: "foto", name: "Fotoğraf çekimi", line: "Kamera, sabit bir ayak ve temiz ses.",
    needs: [i("kamera", "Kamera", N.kamera, true), i("tripod", "Tripod ve sabitleme", N.tripod, true), i("mikrofon", "Mikrofon", N.mikrofon), i("isik", "Işık", N.cekimIsigi), i("aksiyon", "Aksiyon kamerası", { sozler: ["aksiyon kamera", "drone"], altlar: ["foto-aksiyon"] })] },
]);

/** Galeri sahnelerinin yanında geçen eşyalar (galeri.html › data-esya). Ad, fotoğraf, ücret ve adres seçilen ilandan gelir. */
export const SAHNE_ESYALARI = Object.freeze({
  projeksiyon: N.projeksiyon, sandalye: N.oturma, cadir: N.cadir, kamera: N.kamera, tripod: N.tripod, matkap: N.delme, merdiven: N.merdiven,
  "alet-cantasi": { sozler: ["alet cantasi", "takim cantasi"] },
  canta: { sozler: ["kamp cantasi", "sirt cantasi", "yuruyus cantasi", "kamp sirt"] },
});
