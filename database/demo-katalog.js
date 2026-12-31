/* =====================================================================
   Demo ilan kataloğu (database/demo-katalog.js) · P05
   ---------------------------------------------------------------------
   - 9 konsept görsel × 3 ilan = 27 SENTETİK ilan. Aynı eşya tipi farklı
     sahiplerde, farklı semtlerde, farklı fiyat ve kondisyonla.
   - Hepsi is_demo = 1; arayüzde "Demo ilan" etiketiyle gösterilir.
   - Kişiler uydurma ve işaretli (@demo.bendevar.test). Özel adres yok;
     kamusal konum yalnız semt adı + yuvarlanmış (2 ondalık) koordinat.
   - Fiyatlar kurgusaldır, piyasa araştırmasına dayanmaz.
   - Açıklama metinleri js/urun-data.js'teki konsept katalogdan alındı.
   ===================================================================== */

import { bolgeBul, yuvarla2 } from "../backend/lib/bolgeler.js";

/** P05'te eklenen sentetik üyeler (id 1 ve 2, P04 tohumundaki Ayşe ve Mert). */
export const DEMO_UYELER = Object.freeze([
  { id: 6, email: "deniz@demo.bendevar.test", ad: "Deniz (demo)", bolge: "kadikoy-caferaga" },
  { id: 7, email: "ece@demo.bendevar.test", ad: "Ece (demo)", bolge: "besiktas-levent" },
  { id: 8, email: "kaan@demo.bendevar.test", ad: "Kaan (demo)", bolge: "bakirkoy-atakoy" },
  { id: 9, email: "selin@demo.bendevar.test", ad: "Selin (demo)", bolge: "sisli-tesvikiye" },
  { id: 10, email: "burak@demo.bendevar.test", ad: "Burak (demo)", bolge: "maltepe" },
]);

const TIPLER = {
  g01: {
    kategori: 1,
    gorsel: "assets/images/urunler/g01-matkap.webp",
    alt: "Taş bir levha üzerinde yeşil-siyah akülü matkap; yanında şarj cihazı ve matkap ile vidalama uçlarının dizili olduğu açık bir kutu.",
    aciklama: "Duvara raf, perde rayı ya da tablo asmak gibi kısa işler için akülü bir matkap. Yanında şarj cihazı ve matkap ile vidalama uçlarının durduğu küçük bir kutu var; kablo uzatmadan çalışabilirsin.",
    icerik: ["Akülü matkap gövdesi", "Takılı batarya", "Şarj cihazı", "Uç kutusu: farklı boylarda matkap uçları ve vidalama uçları"],
    guvenlik: "Delmeden önce duvarda elektrik ya da su hattı olmadığından emin ol. Uç değiştirirken bataryayı çıkar, çalışırken koruyucu gözlük kullan.",
  },
  g02: {
    kategori: 1,
    gorsel: "assets/images/urunler/g02-merdiven.webp",
    alt: "Yuvarlak taş bir platform üzerinde dört basamaklı, gümüş renkli katlanır merdiven; tutamağı ve ayak uçları koyu yeşil.",
    aciklama: "Ampul değiştirmek, dolabın üst rafına uzanmak ya da perde takmak için ev tipi katlanır bir merdiven. Üstteki tutamak dengeni korumana yardım eder; kullandıktan sonra katlanıp kapı arkasına sığar.",
    icerik: ["Katlanır merdiven (dört basamak)", "Üstte tutamak", "Ayaklarda kaymaz uç kapakları"],
    guvenlik: "Merdiveni düz ve kuru bir zeminde tamamen açıp kilitlendiğinden emin ol. Çıkarken yüzün merdivene dönük olsun ve tutamağı bırakma.",
  },
  g03: {
    kategori: 1,
    gorsel: "assets/images/urunler/g03-alet-cantasi.webp",
    alt: "Yuvarlak taş bir platform üzerinde açık, yeşil-siyah bir alet çantası; içinde tornavidalar, penseler, ayarlı anahtar, lokma seti, çekiç ve şerit metre dizili.",
    aciklama: "Mobilya kurmak, gevşeyen bir menteşeyi sıkmak ya da küçük onarımlar için temel aletleri tek çantada toplar. Her aletin çanta içinde kendi yeri olduğu için eksik bir parça hemen fark edilir.",
    icerik: ["Farklı boylarda tornavidalar", "İki pense", "Ayarlı anahtar", "Lokma seti ve cırcırlı kol, uzatma çubuğu", "Vidalama uçları ve alyan anahtarları", "Çekiç, şerit metre, maket bıçağı", "Kilitli taşıma çantası"],
    guvenlik: "Maket bıçağını kullanmadığında kapalı tut ve çocukların ulaşamayacağı yerde sakla. İade ederken her aleti çantadaki kendi yerine yerleştir.",
  },
  g04: {
    kategori: 2,
    gorsel: "assets/images/urunler/g04-cadir.webp",
    alt: "Yuvarlak taş bir platform üzerinde kurulu, haki yeşil kubbe çadır; kapısı açık, önünde silindir biçiminde yeşil bir taşıma çantası.",
    aciklama: "Hafta sonu kampı ya da bir festival için kubbe tipi bir çadır. Kapısında sinekliği olan bir pencere var; toplandığında yanındaki silindir çantaya sığar.",
    icerik: ["Kubbe tipi çadır", "Çadır direkleri", "Sineklikli kapı", "Taşıma çantası"],
    guvenlik: "Çadırı ateşten uzak, düz bir zemine kur ve gergi iplerini sabitle. İade etmeden önce kuru olduğundan emin ol; ıslak toplanan çadır küf tutabilir.",
  },
  g05: {
    kategori: 2,
    gorsel: "assets/images/urunler/g05-sandalye.webp",
    alt: "Yuvarlak taş bir platform üzerinde haki yeşil kumaşlı, siyah metal iskeletli katlanır kamp sandalyesi; sol kolçağında file bardak tutucu.",
    aciklama: "Kamp, piknik ya da bahçede bir akşam için katlanır bir sandalye. Kolçaklarından birinde file bardak tutucu var; katlandığında arabanın bagajına kolayca sığar.",
    icerik: ["Katlanır kamp sandalyesi", "Kumaş oturak ve sırtlık", "Kolçakta file bardak tutucu"],
    guvenlik: "Oturmadan önce sandalyenin tamamen açıldığından emin ol. Engebeli zeminde dört ayağın da yere bastığını kontrol et.",
  },
  g06: {
    kategori: 2,
    gorsel: "assets/images/urunler/g06-kamp-cantasi.webp",
    alt: "Yuvarlak taş bir platform üzerinde haki yeşil sırt çantası; önünde çapraz lastik ip, yanlarında siyah file cepler ve bel kemeri.",
    aciklama: "Günübirlik yürüyüş ya da kısa bir kamp için sırt çantası. Ön yüzdeki lastik ipe mont sıkıştırabilir, yan file ceplere su şişesi koyabilirsin; bel kemeri yükü omuzlardan alır.",
    icerik: ["Sırt çantası, kapaklı üst bölme", "Önde fermuarlı cep ve lastik ip", "İki yan file cep", "Dolgulu omuz askıları ve bel kemeri", "Sıkıştırma kayışları"],
    guvenlik: "Ağır eşyaları sırtına yakın yerleştir ve bel kemerini kalçana oturacak şekilde ayarla. İade etmeden önce cepleri boşalt.",
  },
  g07: {
    kategori: 3,
    gorsel: "assets/images/urunler/g07-kamera.webp",
    alt: "Yuvarlak taş bir platform üzerinde siyah, objektifli bir fotoğraf makinesi; üstte ayar düğmeleri, gövdede dokulu tutma yeri.",
    aciklama: "Bir doğum günü, gezi ya da küçük bir çekim için değiştirilebilir objektifli bir fotoğraf makinesi. Fotoğrafta takılı bir objektifle görünüyor; askı bağlantısı yan tarafta.",
    icerik: ["Fotoğraf makinesi gövdesi", "Takılı objektif", "Batarya, şarj cihazı ve hafıza kartı fotoğrafta görünmüyor: kiralamadan önce sor"],
    guvenlik: "Objektifi değiştirirken gövdeyi aşağı doğru tut, toza ve neme karşı dikkatli ol. Objektif camına parmakla dokunma.",
  },
  g08: {
    kategori: 3,
    gorsel: "assets/images/urunler/g08-projeksiyon.webp",
    alt: "Yuvarlak taş bir platform üzerinde krem rengi kompakt projeksiyon cihazı; önünde siyah bir uzaktan kumanda ve toplanmış güç kablosu.",
    aciklama: "Bahçede film gecesi, maç keyfi ya da bir sunum için kompakt bir projeksiyon cihazı. Kumandası ve güç kablosuyla birlikte gelir; düz bir duvar ya da perde yeterli.",
    icerik: ["Projeksiyon cihazı", "Uzaktan kumanda", "Güç kablosu", "Görüntü kaynağıyla bağlantı kablosu fotoğrafta görünmüyor: kiralamadan önce sor"],
    guvenlik: "Havalandırma ızgaralarının önünü kapatma ve cihazı kullanım sırasında taşıma. Mercek ışığına doğrudan bakma.",
  },
  g09: {
    kategori: 3,
    gorsel: "assets/images/urunler/g09-tripod.webp",
    alt: "Yuvarlak taş bir platform üzerinde siyah, üç ayaklı tripod; üstünde kollu bir başlık, ayaklarında kilit mandalları.",
    aciklama: "Gece fotoğrafı, video çekimi ya da uzaktan grup fotoğrafı için bir tripod. Kollu başlık yatay ve dikey çevirmeyi kolaylaştırır; ayaklar kilitlerle farklı boylara ayarlanır.",
    icerik: ["Üç ayaklı tripod", "Kollu başlık ve hızlı bağlama plakası", "Ayak kilitleri ve ara destek kolları", "Orta milde ağırlık kancası"],
    guvenlik: "Makineyi takmadan önce tüm ayak kilitlerinin kapalı olduğunu kontrol et. Rüzgârlı havada orta mildeki kancaya ağırlık asarak dengeyi artırabilirsin.",
  },
};

// İlan galerisinin ikinci görseli (P06): Galeri sayfasındaki kullanım sahnesi. Bu bir KONSEPT görseldir,
// ilandaki eşyanın kendisi değildir; alt metin ve ilan sayfası bunu açıkça söyler.
const KULLANIM = {
  tamirat: {
    yol: "assets/images/galeri/gal03-tamirat.webp",
    alt: "Kullanım fikri, konsept görsel (ilandaki eşya değil): Güneş alan bir oturma odasında bir kadın, şarjlı matkapla ahşap bir rafa vida takıyor.",
  },
  kamp: {
    yol: "assets/images/galeri/gal02-kamp.webp",
    alt: "Kullanım fikri, konsept görsel (ilandaki eşya değil): Çam ormanında üç arkadaş, haki renkli bir kamp çadırını birlikte kuruyor; yanlarında sırt çantası ve katlanır sandalyeler var.",
  },
  fotograf: {
    yol: "assets/images/galeri/gal04-fotograf.webp",
    alt: "Kullanım fikri, konsept görsel (ilandaki eşya değil): Gün batımında göl kıyısındaki bir tepede, bir kadın tripoda takılı fotoğraf makinesiyle manzarayı çekiyor.",
  },
  film: {
    yol: "assets/images/galeri/gal05-film-gecesi.webp",
    alt: "Kullanım fikri, konsept görsel (ilandaki eşya değil): Akşam, ışık zincirleriyle aydınlanan bir bahçede dört arkadaş katlanır sandalyelerde oturmuş; projeksiyonla perdeye yansıtılan filmi izliyor.",
  },
};
const KULLANIM_TIPI = { g01: "tamirat", g02: "tamirat", g03: "tamirat", g04: "kamp", g05: "kamp", g06: "kamp", g07: "fotograf", g08: "film", g09: "fotograf" };

// Aynı semtteki ilanlar haritada üst üste binmesin diye bölge merkezinden ~1 km kaydırma
// 2026-12-22: Bandırma mahalleleri birbirine yakın; kayma yok. Kayıtlı konum yine 2 ondalık (0002 CHECK, ~1 km gizlilik);
// haritadaki iğne istemcide mahalle merkezine konur (js/arama.js, js/ilan.js).
const KAYMALAR = [[0, 0]];

// [sıra, tip, sahip, bölge, başlık, TL/gün, depozito TL, kondisyon, min gün, maks gün, elden teslim, sahibi getirir, durum]
const HAM = [
  [1, "g01", 6, "kadikoy-caferaga", "Akülü matkap ve uç seti", 90, 500, "good", 1, 7, 1, 0, "published"],
  [2, "g01", 7, "besiktas-levent", "Akülü matkap, şarj cihazıyla", 120, 750, "like_new", 1, 14, 1, 1, "published"],
  [3, "g01", 8, "bakirkoy-atakoy", "Matkap ve vidalama ucu kutusu", 75, 400, "fair", 1, 5, 1, 0, "published"],
  [4, "g02", 2, "kadikoy-fenerbahce", "Dört basamaklı katlanır merdiven", 60, 300, "good", 1, 7, 1, 0, "published"],
  [5, "g02", 9, "sisli-tesvikiye", "Tutamaklı ev merdiveni", 70, 300, "like_new", 1, 10, 1, 1, "published"],
  [6, "g02", 10, "maltepe", "Katlanır merdiven", 50, 250, "fair", 2, 10, 1, 0, "published"],
  [7, "g03", 1, "kadikoy-caferaga", "Kilitli alet çantası, tam takım", 110, 600, "good", 1, 7, 1, 0, "published"],
  [8, "g03", 6, "uskudar-kuzguncuk", "Lokma setli alet çantası", 95, 500, "like_new", 1, 7, 1, 1, "published"],
  [9, "g03", 7, "sariyer-emirgan", "Temel alet çantası", 80, 450, "good", 1, 14, 1, 0, "published"],
  [10, "g04", 8, "uskudar-altunizade", "İki kişilik kubbe çadır", 150, 1000, "good", 2, 14, 1, 0, "published"],
  [11, "g04", 2, "kadikoy-goztepe", "Sineklikli kamp çadırı", 180, 1200, "like_new", 2, 10, 1, 1, "published"],
  [12, "g04", 9, "sariyer-tarabya", "Festival çadırı", 140, 900, "fair", 1, 7, 1, 0, "published"],
  [13, "g05", 10, "atasehir", "Katlanır kamp sandalyesi", 45, 200, "good", 1, 14, 1, 0, "published"],
  [14, "g05", 1, "kadikoy-caferaga", "Bardak tutuculu kamp sandalyesi", 40, 150, "like_new", 1, 14, 1, 0, "published"],
  [15, "g05", 6, "besiktas-ortakoy", "Kamp sandalyesi", 55, 200, "new", 1, 7, 1, 1, "published"],
  [16, "g06", 7, "beyoglu-cihangir", "Bel kemerli sırt çantası", 85, 500, "good", 1, 10, 1, 0, "published"],
  [17, "g06", 8, "fatih-balat", "Günübirlik yürüyüş çantası", 70, 400, "fair", 1, 7, 1, 0, "published"],
  [18, "g06", 9, "kadikoy-kozyatagi", "Kamp sırt çantası", 95, 500, "like_new", 1, 10, 1, 0, "paused"],
  [19, "g07", 10, "sisli-mecidiyekoy", "Objektifli fotoğraf makinesi", 450, 5000, "good", 1, 7, 1, 0, "published"],
  [20, "g07", 2, "kadikoy-fenerbahce", "Fotoğraf makinesi ve objektif", 520, 6000, "like_new", 1, 5, 1, 1, "published"],
  [21, "g07", 6, "besiktas-etiler", "Değiştirilebilir objektifli makine", 400, 4000, "good", 1, 7, 1, 0, "draft"],
  [22, "g08", 7, "uskudar", "Kompakt projeksiyon cihazı", 250, 2000, "good", 1, 5, 1, 0, "published"],
  [23, "g08", 1, "kadikoy-caferaga", "Film gecesi projeksiyonu", 220, 1800, "like_new", 1, 4, 1, 0, "published"],
  [24, "g08", 8, "bakirkoy-yesilkoy", "Kumandalı projeksiyon", 200, 1500, "fair", 1, 5, 1, 1, "published"],
  [25, "g09", 9, "besiktas", "Kollu başlıklı tripod", 65, 300, "good", 1, 10, 1, 0, "published"],
  [26, "g09", 10, "kadikoy-acibadem", "Video tripodu", 80, 400, "like_new", 1, 10, 1, 1, "published"],
  [27, "g09", 2, "maltepe", "Hafif tripod", 50, 250, "good", 1, 14, 1, 0, "published"],
];

// Tabloda satırlar eşya tipine göre gruplu yazıldı (okunması kolay). İlan numaraları ise tipleri
// karıştırır: 1–9 her tipten birinci ilan, 10–18 ikinci, 19–27 üçüncü. Böylece varsayılan sırada
// aynı eşya art arda gelmez.
const numaraVer = (sira) => ((sira - 1) % 3) * 9 + Math.floor((sira - 1) / 3) + 1;

// Seçilen tarihlerde müsaitliği sınamak için sahibinin kapattığı günler: [tablodaki sıra, başlangıç, bitiş (hariç), neden]
export const DEMO_KAPALI_GUNLER = Object.freeze(
  [
    [1, "2026-12-19", "2026-12-22", "owner_block"],
    [10, "2026-12-24", "2026-12-28", "maintenance"],
    [11, "2027-01-01", "2027-01-04", "owner_block"],
    [19, "2026-12-12", "2026-12-15", "owner_block"],
    [23, "2026-12-19", "2026-12-21", "owner_block"],
  ].map(([sira, bas, bit, neden]) => Object.freeze([numaraVer(sira), bas, bit, neden])),
);

// P04 tohumundaki özel adresler: sahibin kendi ilanlarına teslim adresi olarak bağlanır (kamusal yanıtlarda görünmez)
const TESLIM_ADRESI = { 1: 1, 2: 2 };

function tamAciklama(t) {
  return `${t.aciklama}\n\nİçinde neler var: ${t.icerik.join("; ")}.\n\nGüvenli kullanım: ${t.guvenlik}`;
}

export const DEMO_ILANLAR = Object.freeze(
  HAM.map(([sira, tip, sahip, bolgeSlug, baslik, tl, depozitoTl, kondisyon, minGun, maksGun, elden, getirir, durum], i) => {
    const id = numaraVer(sira);
    const t = TIPLER[tip];
    const b = bolgeBul(bolgeSlug);
    if (!b) throw new Error(`demo ilan ${id}: bilinmeyen bölge ${bolgeSlug}`);
    const [dLat, dLng] = KAYMALAR[i % KAYMALAR.length];
    return Object.freeze({
      id,
      tip,
      sahip,
      kategori: t.kategori,
      teslimAdresi: TESLIM_ADRESI[sahip] ?? null,
      baslik,
      aciklama: tamAciklama(t),
      kondisyon,
      gunlukKurus: tl * 100,
      depozitoKurus: depozitoTl * 100,
      minGun,
      maksGun,
      elden,
      getirir,
      il: b.il,
      ilce: b.ilce,
      mahalle: b.mahalle,
      lat: yuvarla2(b.lat + dLat),
      lng: yuvarla2(b.lng + dLng),
      durum,
      gorsel: { yol: t.gorsel, alt: t.alt, en: 1600, boy: 1200 },
      kullanimGorseli: { ...KULLANIM[KULLANIM_TIPI[tip]], en: 1600, boy: 1200 },
    });
  }),
);
