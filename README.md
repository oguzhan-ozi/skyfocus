# SkyFocus

Pomodoro'yu gerçek dünya uçuşlarına dönüştüren odaklanma uygulaması. Odaklanmak istediğin süre kadar süren bir uçuşa binersin. Uçak 3B dünya üzerinde gerçek rotasında uçar, indiğinde mola (aktarma) başlar.

_English: a focus timer that turns each Pomodoro into a real-world flight on a 3D globe. Pick how long you want to focus, board a flight that lasts that long, and take your break at the layover. The UI is available in Turkish and English._

## Ekran Görüntüleri

| Terminal & 3B Dünya                                       | Gün Batımında Seyir (3B Uydu, Bulutlar & İz Bulutu)        |
| --------------------------------------------------------- | ---------------------------------------------------------- |
| ![Terminal](docs/screenshots/terminal.png)                | ![Gün batımında seyir](docs/screenshots/cruise-sunset.png) |
| **Gece Yaklaşması (Şehir, Otoyol & Havalimanı Işıkları)** | **Kokpit HUD (Yapay Ufuk, Pusula Bandı & Güneş)**          |
| ![Gece yaklaşması](docs/screenshots/night-approach.png)   | ![Kokpit HUD](docs/screenshots/cockpit-hud.png)            |

## Özellikler

- **Mod A · Rota seç:** bulunduğun havalimanından, istediğin odak süresine (25/50/90 dk ya da özel) uyan gerçek varış noktaları. Biniş kartı, koltuk seçimi, hedef notu. İnternetsiz de uçar.
- **Mod B · Canlı uçuşa bin:** şu an havadaki gerçek bir uçağa binersin; odak süren, o uçağın inişine kalan süredir (adsb.lol + adsbdb).
- **3B uçuş:** MapLibre globe + three.js uçak; taksi, kalkış, seyir, alçalma, iniş. Yüksek çözünürlüklü uydu görüntüsü (Esri World Imagery), gerçek güneşe göre gece/gündüz, gece şehir/otoyol/pist ışıkları, hacimli bulutlar, kıvrılan iz bulutu, yer gölgesi, güneş/yıldızlar, kokpit HUD'u ve beş kamera modu.
- **Pomodoro çekirdeği:** duraklatma = bekleme turu, sayfa yenilense de kaldığı yerden devam, bitiş bildirimi, ekranı açık tutma.
- **Kabin:** faza göre değişen uğultu, kemer işareti sesi, kaptan anonsları (Web Speech). Ses dosyası yok, hepsi tarayıcıda üretilir.
- **Seyir defteri:** istatistikler, 12 haftalık odak haritası ve gün serisi (ana ekranda da: "Bugün 50 dk odak · 3 günlük seri"), "Benim dünyam" haritası, ülkelere göre pasaport damgaları, JSON yedek alma/yükleme.
- **PWA:** telefona ya da masaüstüne kurulabilir, Mod A çevrimdışı çalışır.
- **Türkçe / English**, klavyeyle kullanım, ekran okuyucu desteği. Her ekran otomatik erişilebilirlik testinden (axe, WCAG 2.1 AA) geçer.

Hesap, reklam ya da izleme yok. Bütün veriler yalnızca senin tarayıcında (IndexedDB) durur.

## Kısayollar (uçuş ekranı)

| Tuş         | İş                                                         |
| ----------- | ---------------------------------------------------------- |
| `Space`     | Duraklat / devam (Mod B: mola)                             |
| `C`         | Kamera modu: takip → pencere → kokpit → sinematik → harita |
| `V`         | Uydu / harita                                              |
| `M`         | Sesi aç / kapat                                            |
| `H`         | Arayüzü gizle                                              |
| `F`         | Tam ekran                                                  |
| `← →` `↑ ↓` | Kamerayı döndür                                            |
| `+` `−`     | Yakınlaştır / uzaklaştır                                   |
| `?`         | Bu listeyi uygulamada aç                                   |

## Lokal çalıştırma

Node 24 gerekir.

```sh
npm install
npm run dev
```

| Komut                                 | Ne yapar                                                                              |
| ------------------------------------- | ------------------------------------------------------------------------------------- |
| `npm run typecheck` / `lint` / `test` | TypeScript, ESLint + Prettier, birim testleri (Vitest)                                |
| `npm run test:e2e`                    | Build + uçtan uca testler (Playwright; ilk seferde `npx playwright install chromium`) |
| `npm run perf`                        | Build + performans ölçümleri (yükleme, FPS, bellek), sonuçlar `docs/REPORT.md`'de     |
| `npm run analyze`                     | Build + paket haritası: `apps/web/stats.html`                                         |
| `npm run data:build`                  | OurAirports'tan `airports.min.json`'ı yeniden üretir                                  |

Mod B yerelde de çalışır: `npm run dev`/`preview`, Netlify fonksiyonunu aynı yoldan (`/.netlify/functions/adsb`) sunar ve gerçek adsb.lol'a gider.

Geliştirici bağlantısı: `/?debug=1&demo=AYT-IST&t=2000` uçuşu doğrudan seyir anından başlatır; sol altta hız çarpanı (×1–×200) ve FPS görünür.

## Belgeler

- [docs/PLAN.md](docs/PLAN.md): mimari, milestone'lar, günlük
- [docs/DECISIONS.md](docs/DECISIONS.md): kararlar ve gerekçeleri
- [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md): her dış kaynak, koşulları ve CSP
- [docs/DEPLOY.md](docs/DEPLOY.md): Netlify'a yayın
- [docs/REPORT.md](docs/REPORT.md): performans ölçümleri, bilinen sınırlar

## Veri ve lisanslar

Kod MIT lisanslıdır (bkz. [LICENSE](LICENSE)). Uygulamanın kullandığı veri ve varlıkların kendi lisansları vardır:

| Kaynak                                    | Lisans                                            |
| ----------------------------------------- | ------------------------------------------------- |
| Harita: OpenFreeMap / OpenStreetMap       | ODbL (© OpenStreetMap katkıcıları)                |
| Uydu görüntüsü: Esri World Imagery        | kişisel / ticari olmayan kullanım için anahtarsız |
| Arazi: AWS Terrain Tiles (Mapzen)         | çeşitli açık kaynaklar, atıf haritada             |
| Gece ışıkları ve globe dokusu: NASA GIBS  | kamu malı                                         |
| Havalimanları: OurAirports                | kamu malı                                         |
| Saat dilimleri: timezone-boundary-builder | ODbL                                              |
| Canlı konum: adsb.lol                     | ODbL                                              |
| Rotalar: adsbdb                           | yalnızca anlık gösterim, saklanmaz (D7)           |
| Uçak modelleri: amvlab/aircraft-models    | CC BY 4.0 (`apps/web/public/models/LICENSE.txt`)  |
| Fontlar: Inter, JetBrains Mono            | OFL 1.1                                           |

Atıflar uygulamada haritanın köşesinde görünür. Ayrıntı: [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md).
