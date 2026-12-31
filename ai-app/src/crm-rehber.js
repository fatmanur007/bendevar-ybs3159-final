/* CRM kullanım rehberi (ai-app/src/crm-rehber.js)
   Ekip asistanının "nasıl yapılır" bilgisi. Metin yalnız sorulan konu için modele gider; konu listesi kişinin rolüne göredir.
   Düğme ve ekran adları arayüzle aynıdır. Ekran değişince burası da güncellenir. */

const Y = "/crm/yonetici#/", P = "/crm/#/", O = "/crm/operasyon#/", Z = "/crm/pazarlama#/";

export const KONULAR = Object.freeze([
  { kod: "kampanya_hazirlama", ad: "Kampanya hazırlama", yol: { marketing: ["Kampanya yönetimi", Z + "pazarlama"] },
    metin: `Kampanya yönetimi ekranında "Kampanya oluştur" düğmesine basılır; müşteri grubu, kupon, tarih ve istenen bütçe seçilir. Kampanya taslak olarak kaydedilir. Hazır olunca "Onaya gönder" kullanılır; karar verilene kadar "Onaydan geri çek" ile taslağa döndürülebilir. Reddedilen kampanya düzeltilip yeniden gönderilebilir. Yönetici onaylamadan hiçbir müşteriye kupon tanımlanmaz. Yeni üyeler için "Hoş geldin kuponu" düğmesi formu hazır açar: müşteri grubu "Yeni kayıt olanlar"dır, kupon kampanya sürdükçe her yeni üyeye kendiliğinden tanımlanır ve yalnız ilk kiralamada geçer. Onaylanan kampanya uygun müşterinin sitedeki hesabında görünür; e-posta ya da SMS gönderilmez.` },
  { kod: "kampanya_onayi", ad: "Kampanya onayı ve bütçe", yol: { admin: ["Kampanya onayları", Z + "pazarlama/onaylar"] },
    metin: `Kampanya onayları ekranında "Onay bekliyor" durumundaki kampanya açılır. "Bütçeyi belirle ve onayla" ile bütçe ve kullanım sınırı yazılır; "Reddet" gerekçe ister. Onaydan sonra kampanya hemen ya da başlangıç gününde başlar. Süren kampanya "Duraklat" ve "Sürdür" ile yönetilir, "Bütçe sınırını değiştir" ile sınır güncellenir. Kampanyayı pazarlama ekibi hazırlar; yönetici oluşturmaz, kimse kendi gönderdiği kampanyayı onaylayamaz.` },
  { kod: "kiralama_yonetimi", ad: "Kiralama durumu ve iptal", yol: { admin: ["Kiralama yönetimi", O + "kiralamalar"], ops: ["Kiralama yönetimi", O + "kiralamalar"] },
    metin: `Kiralamalar ekranında kayıt numarayla ya da adla aranır ve açılır. "Durumu değiştir" ile yalnız o anda izin verilen sonraki durum seçilir. "Kiralamayı iptal et" gerekçe ister; kiracı ve eşya sahibi bu gerekçeyi görür. Ödemesi alınmış kiralamayı yalnız yönetici iptal edebilir.` },
  { kod: "destek", ad: "Destek talepleri", yol: { ops: ["Destek talepleri", O + "hizmet/talepler"] },
    metin: `Sitede açılan talebin konusu, önceliği ve sorumlusu kurala göre kendiliğinden belirlenir; ekip değiştirebilir. Sorumlusu olmayan talepler "Sorumlusuzları dağıt" ile paylaştırılır. Destek talepleri ekranında talep açılır; yanıt, ekip notu, sorumlu ve durum aynı pencereden işlenir. Yanıtı müşteri sitede görür, ekip notunu yalnız ekip görür. İlk yanıt hedefi acil talepte 4, yüksek öncelikte 24, normalde 48, düşükte 72 saattir. Kupon sorgusu Pazarlama panelindedir; operasyon yalnız kuponla ilgili şikâyeti yanıtlar.` },
  { kod: "uyusmazlik", ad: "Hasar ve uyuşmazlık dosyası", yol: { admin: ["Uyuşmazlıklar", O + "hizmet/uyusmazliklar"], ops: ["Uyuşmazlıklar", O + "hizmet/uyusmazliklar"] },
    metin: `Uyuşmazlıklar ekranında dosya açılır; kanıt fotoğrafları, beyanlar ve kesinti teklifi aynı yerdedir. Operasyon dosyayı inceleyip öneri hazırlar. Kesinti ve iade kararını yalnız yönetici verir; eksik bulursa "Operasyona geri gönder" ile gerekçe yazar.` },
  { kod: "ilan_onayi", ad: "İlan onayı", yol: { ops: ["İlan onayı ve eşyalar", O + "ilanlar"] },
    metin: `Sitede gönderilen ilan önce İlan onayı ve eşyalar ekranına düşer. Kararı yalnız operasyon verir: onay, ret ya da düzeltme isteği. Ret ve düzeltme gerekçe ister; eşya sahibi gerekçeyi sitede görür. Kimse kendi ilanına karar veremez.` },
  { kod: "parca_kontrolu", ad: "Teslim öncesi ve iade sonrası kontrol", yol: { ops: ["Parça kontrolü", O + "parcalar"] },
    metin: `Parça kontrolü ekranında bekleyen kiralama açılır; parçalar, durum ve fotoğraflar satır satır işaretlenir. Bütün satırlar uygunsa "Kontrolü onayla", eksik ya da hasar varsa "Sorun bildir ve reddet" kullanılır; ret için not gerekir. Her karar kontrol geçmişinde kalır ve değiştirilemez.` },
  { kod: "gorevler", ad: "Görevler", yol: { ops: ["Görevler", O + "gorevler"] },
    metin: `Görevler ekranı bekleyen işleri gösterir. Atanmamış iş "Bana ata" ile alınır, "Sorumluyu değiştir" ile başkasına verilir, "İncele" ilgili kaydı açar.` },
  { kod: "olcu_tanimlari", ad: "Göstergelerin tanımı", yol: { admin: ["CRM panosu", P + "genel"], ops: ["Operasyon özeti", O + "genel"], marketing: ["Performans analizi", Z + "analitik"] },
    metin: `Geçerli kiralama: tamamlanmış, ödemesi alınmış ve net tutarı sıfırdan büyük kiralama. Net kiralama hacmi: brüt tutardan indirim ve iade düşülür. Net komisyon: her kiralamanın kendi kayıtlı oranıyla hesaplanan platform payı. Ortalama kiralama tutarı: net hacim bölü geçerli kiralama. Aktif kiralayan: dönemde en az bir geçerli kiralaması olan kişi. Yeni kiralayan: ilk geçerli kiralaması bu dönemde olan kişi. Dönemsel tekrar oranı: dönemde en az iki geçerli kiralaması olanların aktif kiralayana oranı. Depozito gelir değildir. Önceki dönem, aynı uzunlukta ve hemen önceki aralıktır.` },
  { kod: "segmentler", ad: "RFM, kohort ve pasifleşme", yol: { admin: ["Analitik", P + "analitik"], marketing: ["Müşteri segmentasyonu", Z + "segmentler"] },
    metin: `RFM üç şeye bakar: son kiralamanın üstünden geçen gün, kiralama sayısı ve net harcama. Segmenti ilk ikisi belirler. Şampiyonlar yakın zamanda ve sık kiralayanlardır; risk altındakiler eskiden kiralayıp uzaklaşanlardır. Hiç kiralamayanlar ayrı gruptur. Kohort, ilk kiralamasını aynı ay yapan kişilerin sonraki aylarda ne kadarının geri döndüğünü gösterir. Bu bir özetleme kuralıdır, makine öğrenmesi tahmini değildir.` },
  { kod: "yetkiler", ad: "Rol ve yetkiler", yol: { admin: ["Ekip ve yetkilendirme", Y + "sistem/ekip"], ops: ["Operasyon özeti", O + "genel"], marketing: ["Pazarlama özeti", Z + "genel"] },
    metin: `Yönetici finansı, kampanya onayını, uyuşmazlık kararını ve ekip yetkilerini yönetir; üç paneli de açar ama destek, ilan onayı ve parça kontrolünü yalnız görür. Operasyon müşteri, kiralama, ilan onayı, parça kontrolü, destek ve görevleri yürütür; platform gelirini görmez. Pazarlama segmentleri, analitiği ve kampanyaları yürütür; finansı, depozitoyu ve destek yazışmalarını görmez. Yetkiyi yalnız yönetici, Ekip ve yetkilendirme ekranından verir ya da kaldırır.` },
  { kod: "ekran_kullanimi", ad: "Ekranı kullanma", yol: { admin: ["Finans", Y + "finans"], ops: ["Operasyon özeti", O + "genel"], marketing: ["Pazarlama özeti", Z + "genel"] },
    metin: `Sol menü üstteki menü düğmesiyle açılıp kapanır. Sağ üstteki panel seçici rolünün açabildiği panele yeniden giriş yapmadan geçirir. Açık ve koyu görünüm sağ üstteki düğmeyle değişir. Zil, birimi ilgilendiren yeni olayları gösterir. Tarih süzgeci bulunduğu ekrandaki kartları, grafikleri ve listeyi birlikte değiştirir.` },
].map(Object.freeze));

export const konular = (roller) => KONULAR.filter((k) => roller.some((r) => k.yol[r]));
export const konuYolu = (k, roller) => { const r = ["admin", "ops", "marketing"].find((x) => roller.includes(x) && k.yol[x]); return r ? { label: k.yol[r][0], href: k.yol[r][1] } : null; };

/** Araç → sonucun ayrıntısının durduğu ekran. */
const EKRAN = {
  donem_ozeti: { admin: ["CRM panosu", P + "genel"], ops: ["Operasyon özeti", O + "genel"], marketing: ["Performans analizi", Z + "analitik"] },
  dagilim: { admin: ["Analitik", P + "analitik"], marketing: ["Performans analizi", Z + "analitik"] },
  rfm_ozeti: { admin: ["Analitik", P + "analitik"], marketing: ["RFM analizi", Z + "segmentler/rfm"] },
  hizmet_ozeti: { admin: ["Destek analizi", O + "hizmet"], ops: ["Destek talepleri", O + "hizmet/talepler"] },
  yonetici_ozeti: { admin: ["CRM panosu", P + "genel"] },
  pazarlama_ozeti: { marketing: ["Pazarlama özeti", Z + "genel"] },
  operasyon_ozeti: { ops: ["Operasyon özeti", O + "genel"] },
  kampanya_durumu: { admin: ["Kampanya onayları", Z + "pazarlama/onaylar"], marketing: ["Kampanya yönetimi", Z + "pazarlama"] },
  finans_ozeti: { admin: ["Finans", Y + "finans"] },
  kiralama_listesi: { admin: ["Kiralama yönetimi", O + "kiralamalar"], ops: ["Kiralama yönetimi", O + "kiralamalar"] },
};
export const aracEkrani = (ad, roller) => (EKRAN[ad] ? konuYolu({ yol: EKRAN[ad] }, roller) : null);

/** Yanıttan sonra önerilen soru: [bu araç kullanıldıysa, gereken araç, soru]. Yalnız rolün yanıtını alabileceği soru önerilir. */
const SONRAKI = [
  ["kampanya_taslagi", "kampanya_taslagi", "Aynı segment için uygulama içi bir taslak da öner."],
  ["yonetici_ozeti", "kampanya_durumu", "Onay bekleyen kampanyaları değerlendir."],
  ["yonetici_ozeti", "finans_ozeti", "Finans tarafında dikkat etmem gereken ne var?"],
  ["operasyon_ozeti", "kiralama_listesi", "Geciken iadeleri listele."],
  ["operasyon_ozeti", "hizmet_ozeti", "Hedefi riskli destek taleplerini göster."],
  ["pazarlama_ozeti", "kampanya_taslagi", "En riskli segment için kampanya taslağı öner."],
  ["pazarlama_ozeti", "kampanya_durumu", "Kampanyalarımız ne durumda?"],
  ["donem_ozeti", "dagilim", "Bu dönemde hangi kategoriler öne çıktı?"],
  ["dagilim", "rfm_ozeti", "Hangi müşteri grubuna öncelik vermeliyiz?"],
  ["rfm_ozeti", "kampanya_taslagi", "Risk altındakiler için kampanya taslağı öner."],
  ["hizmet_ozeti", "crm_rehberi", "İlk yanıt hedefleri kaç saat?"],
  ["kampanya_durumu", "pazarlama_ozeti", "Pasifleşen segmentleri göster."],
  ["kampanya_durumu", "crm_rehberi", "Kampanya onayı nasıl işliyor?"],
  ["finans_ozeti", "donem_ozeti", "Seçili dönemi önceki dönemle karşılaştır."],
  ["kiralama_listesi", "crm_rehberi", "Kiralama durumu nasıl değiştirilir?"],
];
export function sonrakiSorular(kullanilan, araclar) {
  const var_ = new Set(araclar.map((a) => a.name));
  return SONRAKI.filter(([a, gerek]) => kullanilan.includes(a) && var_.has(gerek) && (gerek === a || !kullanilan.includes(gerek))).map((x) => x[2]).slice(0, 2);
}
