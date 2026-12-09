# Yayına alma (Netlify)

SkyFocus statik bir PWA'dır. Tek sunucu parçası, canlı uçuş verisi için CORS vekili olan `netlify/functions/adsb.ts` fonksiyonudur. Hiçbir API anahtarı, ortam değişkeni ya da kredi kartı gerekmez (D1, `docs/DATA_SOURCES.md`).

## İlk kurulum

1. Repoyu GitHub'a gönder. Netlify özel (private) repolara da bağlanabildiği için repo özel kalabilir.
2. Netlify'da (ücretsiz plan yeterli): **Add new site → Import an existing project → GitHub** ile repoyu seç.
3. Ayarlar `netlify.toml`'dan okunur, arayüzde bir şey değiştirmeye gerek yok:
   - Build komutu: `npm run build`, yayın klasörü: `apps/web/dist`, Node 24.
   - Fonksiyonlar: `netlify/functions/` (Netlify'ın varsayılan klasörü), `/.netlify/functions/adsb` adresinde yayınlanır.
   - Güvenlik başlıkları ve CSP. CSP'deki alan adları `docs/DATA_SOURCES.md` ile birebir aynıdır.
   - Önbellek kuralları: `index.html` ve `sw.js` her açılışta doğrulanır, `assets/*` bir yıl saklanır (adlarında hash var), `data/` ve `models/` günde bir yenilenir.
4. **Deploy site** ile yayına al. İlk build 1–2 dakika sürer.

## Yayın sonrası kontrol listesi

| Kontrol                           | Nasıl                                                                                                                    |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Uygulama açılıyor, CSP engeli yok | Ana sayfa → geliştirici araçları konsolunda kırmızı `Content-Security-Policy` hatası olmamalı                            |
| Vekil çalışıyor                   | `https://<site>/.netlify/functions/adsb?lat=41&lon=29&r=100` → `{"now":…,"aircraft":[…]}`                                |
| Mod B                             | Terminal → İstanbul → "Canlı Uçuşa Bin": liste dolmalı                                                                   |
| Kurulabilir PWA                   | Android Chrome: menü → "Uygulamayı yükle"; masaüstü Chrome: adres çubuğundaki yükle simgesi                              |
| Çevrimdışı Mod A                  | Uygulamayı bir kez açıp kapat → uçak modu → aç: terminal ve Mod A uçuşu çalışmalı, Mod B kartı "Çevrimdışısın" demeli    |
| Güncelleme akışı                  | Yeni deploy sonrası açık sekmede "Yeni sürüm hazır · Yenile" çıkmalı; uçuş sırasında çıkmamalı                           |
| Telefon FPS'i                     | `https://<site>/?debug=1&demo=AYT-IST&t=2000` → sol altta FPS; sonucu `docs/REPORT.md`'deki "Gerçek cihaz" tablosuna yaz |

## Kotalar ve sınırlar

- **adsb.lol** anahtarsız erişimde IP başına günde 500 istek verir. Vekil fonksiyon tek bir çıkış IP'sinden çalıştığı için bu sınır **tüm kullanıcılar için ortaktır**. Etkisini azaltmak için sorgular 0,5°'lik ızgaraya ve 50/100/250 nm yarıçapa yuvarlanır, yanıtlar Netlify CDN'inde 25 sn (uçak takibi 8 sn, kota hatası 60 sn) önbellekte tutulur. Kota dolunca Mod B nedenini söyler, Mod A etkilenmez (D15, `docs/REPORT.md`).
- **Netlify Free:** ayda 300 kredi, kesin sınır. Aşılırsa ücret çıkmaz; site ay sonuna kadar durur. Hangi işin kaç kredi harcadığı `docs/DATA_SOURCES.md` → "Barındırma" satırındaki bağlantıda.
- **Harita karoları** (OpenFreeMap, EOX, AWS Terrain, NASA GIBS) doğrudan tarayıcıdan, yalnızca görüldükçe indirilir; toplu indirme yapılmaz (D18).

## Geri alma

Netlify → **Deploys** → önceki başarılı deploy → **Publish deploy**. Service worker, kullanıcıya "Yeni sürüm hazır" bildirimiyle eski sürüme döner. Veriler tarayıcıda (IndexedDB) durduğu için kaybolmaz.

## Özel alan adı (isteğe bağlı)

Netlify → **Domain management → Add a domain**. HTTPS sertifikası otomatik gelir. CSP `'self'` kullandığı için alan adı değişince `netlify.toml`'da değişiklik gerekmez.

## Repoyu herkese açmadan önce

`docs/REPORT.md` → "Yayın öncesi denetim" bölümündeki maddeler: git geçmişinde sır yok, varlık lisansları (kod MIT; uçak modelleri CC BY 4.0; uydu görüntüsü CC BY-NC-SA, yani yalnızca ticari olmayan kullanım), kişisel veri yok.
