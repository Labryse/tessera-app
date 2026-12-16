# Tessera

[English](README.md) · **Türkçe**

Steam, Epic, GOG, Xbox, Battle.net, EA ve Ubisoft oyunlarını ve retro ROM'ları tek bir yerde toplayan, Windows için açık kaynaklı bir oyun kütüphanesi.

**[İndir](https://github.com/Labryse/tessera-app/releases/latest)** · Windows 10/11 · Ücretsiz · GPL-3.0 · [Code signing policy](CODE_SIGNING.md)

![Kütüphane](docs/screenshots/tr/library.webp)

## Kütüphane

Bütün mağazalardaki oyunların tek listede görünür. Aynı oyun iki mağazada varsa tek kart olur ve süreler toplanır. Türe, etikete, süreye, puana ya da Steam Deck desteğine göre filtreleyebilir, filtrelerden otomatik dolan kategoriler kurabilir ya da Steam’de oluşturduğun koleksiyonları olduğu gibi alabilirsin. Playnite’tan mı geliyorsun? Tessera onun kütüphanesini okur; oyun sürelerini, kategorileri, favorileri, puanları, notları ve durumları getirir. Disk alanı sayfası her yüklü oyunun ne kadar yer kapladığını gösterir, aylardır açmadıklarını da işaretler. "Ne oynasam?" kararsız kaldığında bütün kütüphaneden ya da bulunduğun kategoriden bir oyun seçer; önce bir ya da birden çok tür ve kategori seçerek daraltabilirsin.

## Oyun sayfası

![Oyun sayfası](docs/screenshots/tr/game.webp)

Oyunun bilgileri, ekran görüntüleri, başarımları, oturumların ve notların tek sayfada durur. Sayfanın altında, türlerine göre seçilmiş ve ne kadar sevildiğine göre sıralanmış yirmi kadar benzer oyun durur. Mağaza fiyatları yan yana görünür; Türkçede TL, İngilizcede dolar olarak. Mağaza sayfasında iki sekme var. Keşfet’te istediğin oyunu arayıp her mağazadaki fiyatını görürsün; sayfa, oynadığın ve yüksek puan verdiğin oyunlardan çıkan önerilerle, bu haftanın en çok satanlarıyla, popüler kategorilerle ve bütün Steam etiketleriyle açılır. Birden çok tür seçip çok satana, en beğenilene, yükselene ya da yeniye göre sıralayabilirsin. İstek listesi sekmesi tek bir liste: Steam istek listen ve herhangi bir mağazanın fiyat sayfasından eklediğin oyunlar. Listendeki bir oyun indirime girince ya da ucuzlayınca logonun yanındaki zil yanar. Zile basınca bildirimleri görür, okuduklarını tikleyerek işaretlersin; istersen Windows bildirimi de gelir. Mağaza butonları, mağazanın uygulaması kurulu ve açıksa oyunu orada açar; değilse sayfa tarayıcıda açılır. İstemediğin öneriyi tek tıkla gizleyebilirsin. Epic ve Steam’in şu an bedava verdiği oyunlar mağazanın en üstünde durur; istersen yenisi başlayınca bildirim de gelir.

## İstatistikler

![İstatistikler](docs/screenshots/tr/stats.webp)

Haftada ne kadar oynadığını, en çok hangi saatlerde oynadığını ve sıradaki oyunları bitirmenin ne kadar süreceğini gösterir. Bir de yılın özeti var. Bir yılı, bir ayı, türleri ya da tek bir oyunu paylaşılabilir bir resim kartına çevirebilirsin.

## Retro

![Retro](docs/screenshots/tr/retro.webp)

ROM klasörünü gösterirsin; Tessera oyunları tanır, kapaklarını bulur ve seçtiğin emülatörle açar. Switch oyunları (NSP, XCI) kimlik numaralarından tanınır; Eden, Ryujinx ya da başka bir Switch emülatörüyle açılır. RetroAchievements hesabını bağlarsan başarımlar da görünür.

## Geniş ekran

![Geniş ekran](docs/screenshots/tr/big-screen.webp)

Televizyon ve kumanda için tam ekran mod. F11 ile ya da kumandadaki Start veya Xbox/PS tuşuyla açılır (Tessera önce sorar). Uygulamanın geri kalanı da kumandayla kullanılır: yön tuşları kontroller arasında gezer, A basar, B geri döner.

## Tema stüdyosu

![Tema stüdyosu](docs/screenshots/tr/theme-studio.webp)

Beş sade tema geri planda durur: Graphite, Linen, Abyss, Sorbet ve Ember. On iki özel tema renkten öteye geçip arama kutusundan düğmelere, anahtarlardan sayfaların açılışına kadar bütün uygulamayı değiştirir: parlak gökyüzünde baloncuklarla Y2K camı Aero, 8-bit konsol gibi Pixel, 90lar masaüstü Klasik, yeşil fosforlu CRT terminali Phosphor, teknik çizim gibi Blueprint, çizgili kâğıda el yazısı Defter, siyah lake ile altın Deco, pirinç kâğıdında mürekkep ve kırmızı mühürle Sumi, akan ızgaranın üstünde neon gün batımıyla Synthwave, tam oturmamış iki mürekkepli baskı Riso, kalın çizgiler, noktalı baskı ve konuşma balonlarıyla Çizgi roman ve topoğrafik harita Atlas. Bir açık ve bir koyu tema Windows’un açık/koyu moduna göre kendiliğinden değişebilir. Hazır temaların yanında kendi temanı yapabilirsin: renkler, yazı tipleri, köşeler, arka plan resmi, ekranın üstündeki efektler (tarama çizgileri, geçen ışık bandı, baloncuklar, kar, film greni), sayfaların açılışı, düğmelerin, anahtarların ve çubukların biçimi, çizgi kalınlıkları, menünün yeri, oyun listesi sütunu, hangi parçaların görüneceği, hatta menüdeki yazılar. Değişiklikler uygulamanın üstünde anında görünür. Temalar kod olarak kopyalanıp paylaşılabilir.

## Gizlilik

- Hiçbir hesap kendiliğinden bağlanmaz; neyi bağlayacağını sen seçersin.
- Girişler platformun kendi sayfasında yapılır, Tessera şifre görmez. Anahtarlar Windows Kimlik Bilgisi Yöneticisi'nde saklanır.
- Verilerin bilgisayarında kalır, Tessera'nın sunucusu yoktur.
- Tessera her gün veritabanının bir kopyasını alır ve son yedi günü saklar; ayarlardan istediğine geri dönebilirsin.
- Hata raporları sen göndermedikçe hiçbir yere gitmez.

Tessera'nın hangi sunuculara neden bağlandığı [PRIVACY.md](PRIVACY.md) dosyasında tek tek yazıyor.

## Geliştirme

```bash
npm install
npx tauri dev
```

Sadece arayüz üzerinde çalışmak için `npm run dev` yeter; tarayıcıda örnek bir kütüphaneyle açılır. Kaynaklar, bağlantıların nasıl çalıştığı, sürüm çıkarma ve testler için bkz. [docs/AYRINTILAR.md](docs/AYRINTILAR.md).

## Lisans

[GPL-3.0-or-later](LICENSE). Fiyatlar [IsThereAnyDeal](https://isthereanydeal.com/) üzerinden gelir; Tessera onlarla bağlantılı değildir. Oyun adları ve görselleri sahiplerine aittir.
