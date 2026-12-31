/* =====================================================================
   BendeVar — Ürün verisi (urun-data.js) · I06
   ---------------------------------------------------------------------
   Bu dosya YALNIZCA veri içerir; ekrana çizme işi js/urunler.js'tedir.
   Veriyi ayrı tutmak, yeni bir ürün eklemek istediğinde tek bir yere
   bir nesne eklemeni yeterli kılar.

   ÖNEMLİ — Konsept katalog:
   Bu ürünler bir ders projesi için hazırlanmış KONSEPT ürünlerdir.
   Gerçek ilan, stok ya da kiralama garantisi değildir. Bu yüzden:
     • Marka, model, güç, kapasite gibi bilgiler YAZILMADI.
     • "icerik" listeleri yalnızca fotoğrafta GÖRÜNEN parçaları sayar.
     • Günlük bedel bir yer tutucudur ("— ₺ / gün").

   Alanlar:
     id            → benzersiz kimlik (görsel dosyasıyla aynı kod: g01…)
     kategori      → "ev-tamirat" | "kamp-outdoor" | "teknoloji"
     ad            → ürün adı
     kisaAciklama  → kartta TEK SATIR (≈ 40 karakter; 3 sütunda sığsın diye kısa tutuldu)
     uzunAciklama  → detay penceresindeki açıklama
     icerik        → ekipman ve ürün içeriği (dizi)
     guvenlikNotu  → kullanım ve güvenlik notu
     gorsel        → görsel yolu (1600 × 1200, 4:3 WebP — dosyalar kontrol edildi)
     alt           → görselin alternatif metni
     gunlukBedel   → günlük kiralama bedeli (YER TUTUCU)
   ===================================================================== */

window.BENDEVAR_URUNLER = [
  /* ---------- Ev ve Tamirat ---------- */
  {
    id: "g01",
    kategori: "ev-tamirat",
    ad: "Matkap",
    kisaAciklama: "Akülü matkap, şarj cihazı ve uç seti.",
    uzunAciklama:
      "Duvara raf, perde rayı ya da tablo asmak gibi kısa işler için akülü bir matkap. Yanında şarj cihazı ve matkap ile vidalama uçlarının durduğu küçük bir kutu var; kablo uzatmadan çalışabilirsin.",
    icerik: [
      "Akülü matkap gövdesi",
      "Takılı batarya",
      "Şarj cihazı",
      "Uç kutusu: farklı boylarda matkap uçları ve vidalama uçları"
    ],
    guvenlikNotu:
      "Delmeden önce duvarda elektrik ya da su hattı olmadığından emin ol. Uç değiştirirken bataryayı çıkar, çalışırken koruyucu gözlük kullan.",
    gorsel: "assets/images/urunler/g01-matkap.webp",
    alt: "Taş bir levha üzerinde yeşil-siyah akülü matkap; yanında şarj cihazı ve matkap ile vidalama uçlarının dizili olduğu açık bir kutu.",
    gunlukBedel: "— ₺ / gün"
  },
  {
    id: "g02",
    kategori: "ev-tamirat",
    ad: "Merdiven",
    kisaAciklama: "Dört basamaklı, tutamaklı merdiven.",
    uzunAciklama:
      "Ampul değiştirmek, dolabın üst rafına uzanmak ya da perde takmak için ev tipi katlanır bir merdiven. Üstteki tutamak dengeni korumana yardım eder; kullandıktan sonra katlanıp kapı arkasına sığar.",
    icerik: [
      "Katlanır merdiven (dört basamak)",
      "Üstte tutamak",
      "Ayaklarda kaymaz uç kapakları"
    ],
    guvenlikNotu:
      "Merdiveni düz ve kuru bir zeminde tamamen açıp kilitlendiğinden emin ol. Çıkarken yüzün merdivene dönük olsun ve tutamağı bırakma.",
    gorsel: "assets/images/urunler/g02-merdiven.webp",
    alt: "Yuvarlak taş bir platform üzerinde dört basamaklı, gümüş renkli katlanır merdiven; tutamağı ve ayak uçları koyu yeşil.",
    gunlukBedel: "— ₺ / gün"
  },
  {
    id: "g03",
    kategori: "ev-tamirat",
    ad: "Alet Çantası",
    kisaAciklama: "Ev tamiri için temel aletler bir arada.",
    uzunAciklama:
      "Mobilya kurmak, gevşeyen bir menteşeyi sıkmak ya da küçük onarımlar için temel aletleri tek çantada toplar. Her aletin çanta içinde kendi yeri olduğu için eksik bir parça hemen fark edilir.",
    icerik: [
      "Farklı boylarda tornavidalar",
      "İki pense",
      "Ayarlı anahtar",
      "Lokma seti ve cırcırlı kol, uzatma çubuğu",
      "Vidalama uçları ve alyan anahtarları",
      "Çekiç, şerit metre, maket bıçağı",
      "Kilitli taşıma çantası"
    ],
    guvenlikNotu:
      "Maket bıçağını kullanmadığında kapalı tut ve çocukların ulaşamayacağı yerde sakla. İade ederken her aleti çantadaki kendi yerine yerleştir.",
    gorsel: "assets/images/urunler/g03-alet-cantasi.webp",
    alt: "Yuvarlak taş bir platform üzerinde açık, yeşil-siyah bir alet çantası; içinde tornavidalar, penseler, ayarlı anahtar, lokma seti, çekiç ve şerit metre dizili.",
    gunlukBedel: "— ₺ / gün"
  },

  /* ---------- Kamp ve Outdoor ---------- */
  {
    id: "g04",
    kategori: "kamp-outdoor",
    ad: "Kamp Çadırı",
    kisaAciklama: "Kubbe tipi çadır ve taşıma çantası.",
    uzunAciklama:
      "Hafta sonu kampı ya da bir festival için kubbe tipi bir çadır. Kapısında sinekliği olan bir pencere var; toplandığında yanındaki silindir çantaya sığar.",
    icerik: [
      "Kubbe tipi çadır",
      "Çadır direkleri",
      "Sineklikli kapı",
      "Taşıma çantası"
    ],
    guvenlikNotu:
      "Çadırı ateşten uzak, düz bir zemine kur ve gergi iplerini sabitle. İade etmeden önce kuru olduğundan emin ol; ıslak toplanan çadır küf tutabilir.",
    gorsel: "assets/images/urunler/g04-cadir.webp",
    alt: "Yuvarlak taş bir platform üzerinde kurulu, haki yeşil kubbe çadır; kapısı açık, önünde silindir biçiminde yeşil bir taşıma çantası.",
    gunlukBedel: "— ₺ / gün"
  },
  {
    id: "g05",
    kategori: "kamp-outdoor",
    ad: "Kamp Sandalyesi",
    kisaAciklama: "Kolçaklı, bardak tutuculu sandalye.",
    uzunAciklama:
      "Kamp, piknik ya da bahçede bir akşam için katlanır bir sandalye. Kolçaklarından birinde file bardak tutucu var; katlandığında arabanın bagajına kolayca sığar.",
    icerik: [
      "Katlanır kamp sandalyesi",
      "Kumaş oturak ve sırtlık",
      "Kolçakta file bardak tutucu"
    ],
    guvenlikNotu:
      "Oturmadan önce sandalyenin tamamen açıldığından emin ol. Engebeli zeminde dört ayağın da yere bastığını kontrol et.",
    gorsel: "assets/images/urunler/g05-sandalye.webp",
    alt: "Yuvarlak taş bir platform üzerinde haki yeşil kumaşlı, siyah metal iskeletli katlanır kamp sandalyesi; sol kolçağında file bardak tutucu.",
    gunlukBedel: "— ₺ / gün"
  },
  {
    id: "g06",
    kategori: "kamp-outdoor",
    ad: "Kamp Çantası",
    kisaAciklama: "Bel kemerli, çok cepli sırt çantası.",
    uzunAciklama:
      "Günübirlik yürüyüş ya da kısa bir kamp için sırt çantası. Ön yüzdeki lastik ipe mont sıkıştırabilir, yan file ceplere su şişesi koyabilirsin; bel kemeri yükü omuzlardan alır.",
    icerik: [
      "Sırt çantası, kapaklı üst bölme",
      "Önde fermuarlı cep ve lastik ip",
      "İki yan file cep",
      "Dolgulu omuz askıları ve bel kemeri",
      "Sıkıştırma kayışları"
    ],
    guvenlikNotu:
      "Ağır eşyaları sırtına yakın yerleştir ve bel kemerini kalçana oturacak şekilde ayarla. İade etmeden önce cepleri boşalt.",
    gorsel: "assets/images/urunler/g06-kamp-cantasi.webp",
    alt: "Yuvarlak taş bir platform üzerinde haki yeşil sırt çantası; önünde çapraz lastik ip, yanlarında siyah file cepler ve bel kemeri.",
    gunlukBedel: "— ₺ / gün"
  },

  /* ---------- Teknoloji ---------- */
  {
    id: "g07",
    kategori: "teknoloji",
    ad: "Fotoğraf Makinesi",
    kisaAciklama: "Objektifli fotoğraf makinesi.",
    uzunAciklama:
      "Bir doğum günü, gezi ya da küçük bir çekim için değiştirilebilir objektifli bir fotoğraf makinesi. Fotoğrafta takılı bir objektifle görünüyor; askı bağlantısı yan tarafta.",
    icerik: [
      "Fotoğraf makinesi gövdesi",
      "Takılı objektif",
      "Batarya, şarj cihazı ve hafıza kartı fotoğrafta görünmüyor: kiralamadan önce sor"
    ],
    guvenlikNotu:
      "Objektifi değiştirirken gövdeyi aşağı doğru tut, toza ve neme karşı dikkatli ol. Objektif camına parmakla dokunma.",
    gorsel: "assets/images/urunler/g07-kamera.webp",
    alt: "Yuvarlak taş bir platform üzerinde siyah, objektifli bir fotoğraf makinesi; üstte ayar düğmeleri, gövdede dokulu tutma yeri.",
    gunlukBedel: "— ₺ / gün"
  },
  {
    id: "g08",
    kategori: "teknoloji",
    ad: "Projeksiyon",
    kisaAciklama: "Kumandalı, kompakt projeksiyon.",
    uzunAciklama:
      "Bahçede film gecesi, maç keyfi ya da bir sunum için kompakt bir projeksiyon cihazı. Kumandası ve güç kablosuyla birlikte gelir; düz bir duvar ya da perde yeterli.",
    icerik: [
      "Projeksiyon cihazı",
      "Uzaktan kumanda",
      "Güç kablosu",
      "Görüntü kaynağıyla bağlantı kablosu fotoğrafta görünmüyor: kiralamadan önce sor"
    ],
    guvenlikNotu:
      "Havalandırma ızgaralarının önünü kapatma ve cihazı kullanım sırasında taşıma. Mercek ışığına doğrudan bakma.",
    gorsel: "assets/images/urunler/g08-projeksiyon.webp",
    alt: "Yuvarlak taş bir platform üzerinde krem rengi kompakt projeksiyon cihazı; önünde siyah bir uzaktan kumanda ve toplanmış güç kablosu.",
    gunlukBedel: "— ₺ / gün"
  },
  {
    id: "g09",
    kategori: "teknoloji",
    ad: "Tripod",
    kisaAciklama: "Kollu başlıklı, ayarlı ayaklı tripod.",
    uzunAciklama:
      "Gece fotoğrafı, video çekimi ya da uzaktan grup fotoğrafı için bir tripod. Kollu başlık yatay ve dikey çevirmeyi kolaylaştırır; ayaklar kilitlerle farklı boylara ayarlanır.",
    icerik: [
      "Üç ayaklı tripod",
      "Kollu başlık ve hızlı bağlama plakası",
      "Ayak kilitleri ve ara destek kolları",
      "Orta milde ağırlık kancası"
    ],
    guvenlikNotu:
      "Makineyi takmadan önce tüm ayak kilitlerinin kapalı olduğunu kontrol et. Rüzgârlı havada orta mildeki kancaya ağırlık asarak dengeyi artırabilirsin.",
    gorsel: "assets/images/urunler/g09-tripod.webp",
    alt: "Yuvarlak taş bir platform üzerinde siyah, üç ayaklı tripod; üstünde kollu bir başlık, ayaklarında kilit mandalları.",
    gunlukBedel: "— ₺ / gün"
  }
];
