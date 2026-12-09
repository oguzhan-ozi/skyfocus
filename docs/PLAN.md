# SkyFocus — Plan

Durum: **M0–M12 tamam**; sıradaki adım Netlify'a ilk yayın ve telefonda ölçüm (`docs/DEPLOY.md`). Bu dosya mimariyi, klasör yapısını ve milestone sırasını tanımlar. Karar gerekçeleri `DECISIONS.md`'de, dış kaynakların koşulları `DATA_SOURCES.md`'de.

## 1. Plan öncesi doğrulanan gerçekler (2026-12-03)

Bunlar planı doğrudan şekillendiriyor; ayrıntı ve kaynak linkleri `DATA_SOURCES.md`'de.

| Konu                          | Bulgu                                                                                                                                                                                            | Plana etkisi                                                                                                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OpenSky REST                  | Anonim: **400 kredi/gün**, 10 sn çözünürlük. CORS `Access-Control-Allow-Origin: https://opensky-network.org` → **tarayıcıdan çağrılamaz**. Kullanım koşulları sayfası 403 verdi (doğrulanamadı). | Birincil kaynak olamaz. Yalnızca proxy arkasında yedek; koşullar doğrulanana kadar kapalı.                                                                |
| adsb.lol                      | Anahtarsız **500 istek/gün/IP**, veri **ODbL 1.0**. CORS başlığı **yok** (preflight 405). README: "ileride API anahtarı gerekecek".                                                              | Mod B'nin birincil konum kaynağı, **Netlify Function proxy** arkasında. Anahtar zorunlu olursa Mod B kapanır (§0.1-4).                                    |
| adsbdb                        | Çağrı kodu → kalkış/varış rotası veriyor, `Access-Control-Allow-Origin: *`. Koşul sayfası JS ile render edildiği için okunamadı.                                                                 | Rota bulma **doğrudan tarayıcıdan**. Koşullar M7'de tekrar kontrol edilecek.                                                                              |
| hexdb.io                      | CORS başlığı yok.                                                                                                                                                                                | Kullanılmıyor.                                                                                                                                            |
| Netlify Free                  | 300 kredi/ay, **hard limit**, "You'll never be charged for the Free plan." Functions Free'de var.                                                                                                | §0.1-3 sağlanıyor → proxy yazılabilir. Limit dolunca siteye ne olduğu belgelenmemiş (muhtemelen duraklar); `DECISIONS.md`'de açık madde.                  |
| OpenFreeMap                   | Anahtarsız, limitsiz, ticari kullanım serbest, atıf zorunlu (MapLibre otomatik ekliyor). Liberty stili `fill-extrusion` + `render_height` içeriyor (3D bina var). Otomatik toplu indirme yasak.  | Aday 1'in vektör + bina kaynağı. Workbox tile cache "kullanıcının gördüğü tile'lar" ile sınırlı kalır, ön-indirme yok.                                    |
| AWS Terrain Tiles (Terrarium) | Anahtarsız, CORS `*`. Atıf metni joerd `attribution.md`'de (M1'de okunacak).                                                                                                                     | Arazi kaynağı.                                                                                                                                            |
| NASA GIBS                     | Anahtarsız, CORS `*`.                                                                                                                                                                            | Opsiyonel uydu/Blue Marble katmanı (M1'de lisans teyidi).                                                                                                 |
| EOX Sentinel-2 cloudless      | Ticari olmayan kullanım CC BY-NC-SA 4.0, görünür atıf zorunlu.                                                                                                                                   | Sadece opsiyonel; varsayılan GIBS.                                                                                                                        |
| OurAirports                   | Public Domain.                                                                                                                                                                                   | Havalimanı + pist verisi.                                                                                                                                 |
| Ortam                         | Bu makinede `npm` yok, `bun` var.                                                                                                                                                                | Script'ler `npm run x` ile tanımlanır (Netlify/CI npm kullanır); lokal doğrulama `bun run x` ile. Lockfile: `package-lock.json` CI'da üretilir — bkz. M0. |

### Mod B için kota gerçeği

Proxy arkasında tüm kullanıcılar Netlify çıkış IP'lerinin kotasını paylaşır (500/gün/IP). Bu yüzden:

- Proxy sorguyu 0,5°'lik ızgaraya **kuantize** eder (D15) ve yanıtı Netlify CDN'de 30 sn önbellekler (`Netlify-CDN-Cache-Control`) → aynı bölgedeki kullanıcılar tek upstream çağrısını paylaşır.
- Uçuşa binildikten sonra tek uçak takibi spec'teki 10–15 sn yerine **30 sn** aralıkla, arası dead-reckoning (`DECISIONS.md`'de gerekçe). 1 saatlik takip ≈ 120 istek.
- 429 → üstel geri çekilme; günlük kota bitince Mod B listesi "bugünlük canlı veri kotası doldu" der, devam eden uçuş §5.6 sentetik fallback'e geçer.

Mod B'nin "çok kullanıcıda kota yetmez" sınırı bilinçli kabul ediliyor ve REPORT'a yazılacak.

## 2. Mimari

```
apps/web (React PWA)
 ├─ ui/            ekranlar (Terminal, ModeSelect, Departures, LiveList, BoardingPass, Flight, Arrival, Layover, Logbook, Passport, Settings)
 ├─ state/         Zustand slice'ları: session, flight, settings, live
 ├─ map/           harita motoru adaptörü (lazy chunk) + three.js uçak katmanı + kamera modları
 ├─ workers/       timer.worker.ts, search.worker.ts
 ├─ db/            Dexie şeması (sürümlü), export/import (zod)
 ├─ live/          adsb proxy istemcisi + adsbdb rota istemcisi + polling/backoff
 ├─ audio/         Web Audio prosedürel uğultu + ding, Web Speech anons
 └─ i18n/          tr.ts, en.ts (tipli sözlük, JSON değil — D19)

packages/flight-core (saf TS, DOM yok, three yok)
 ├─ geodesy.ts     geographiclib-geodesic sarmalayıcıları
 ├─ aircraft.ts    performans tablosu, mesafeye göre tip + FL sınırı
 ├─ runways.ts     rota yönüne göre pist ucu seçimi
 ├─ profile.ts     buildFlightPlan, sampleAt, estimateBlockTime
 ├─ holding.ts     duraklatma için bekleme paterni örnekleyici
 └─ live.ts        estimateRemaining, EMA, dead-reckoning + yakınsama, iniş algılama, sentetik fallback

netlify/functions/adsb.ts   tek proxy: kuantize bbox / tek hex sorgusu → adsb.lol, zod ile doğrula, CDN cache başlıkları
```

Akış: UI hiçbir zaman uçuş matematiği yapmaz; `flight-core`'dan `FlightPlan` alır, her karede `sampleAt(plan, now − departureTs)` çağırır. Mod B'de `live.ts` gerçek örneklerden aynı `FlightSample` tipini üretir → harita/kamera katmanı iki modu ayırt etmez.

Timer: worker sadece `departureTs`, `pausedMs` ve `endTs`'i tutar ve 1 sn'de bir "tick" yollar; gerçek süre her zaman `Date.now()` farkından hesaplanır. Aktif uçuş durumu her faz değişiminde ve 15 sn'de bir Dexie `activeFlight`'a yazılır → yenilemede kaldığı yerden devam.

Lazy-load sınırı: Terminal ekranı harita motoru olmadan açılır (statik/CSS dünya veya düşük çözünürlüklü canvas); motor + three.js ayrı chunk, ilk etkileşimde/idle'da indirilir. Ana JS bütçesi < 200 KB gzip.

## 3. Klasör yapısı

Spec §2'deki ağaç aynen; ek olarak:

- `apps/web/public/data/airports.min.json` (commit'lenir), gerekirse `airports.<region>.json`
- `apps/web/public/models/` + `LICENSE.txt`
- `apps/web/e2e/` Playwright
- `docs/DEPLOY.md`

## 4. Milestone'lar

Her milestone sonunda: `typecheck`, `lint`, `test` yeşil + kısa özet bu dosyanın sonundaki günlüğe.

| #   | İçerik                                                                                                                                                                                                    | Kabul                                                    |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| M0  | npm workspaces, Vite+React+TS strict, ESLint/Prettier, Vitest, Husky+lint-staged, CI, `netlify.toml`, MIT LICENSE, boş sayfa                                                                              | `build` geçiyor, CI yaml hazır                           |
| M1  | Spike: MapLibre globe + three custom layer vs CesiumJS (ion'suz). Ölçüm: bundle, ilk yükleme, FPS (laptop; telefon ölçümü kullanıcıdan istenecek — bu ortamda S24 FE yok), max pitch, ufuk, binalar, gece | `DECISIONS.md`'de tablo + karar; `DATA_SOURCES.md` tamam |
| M2  | `data:build` (OurAirports → min JSON, pistler), boyut ölçümü, worker'da TR-duyarsız fuzzy arama                                                                                                           | JSON commit'li, arama testleri                           |
| M3  | flight-core Mod A + §5.5 testleri                                                                                                                                                                         | testler yeşil, AYT→IST aralığı kaynaklı                  |
| M4  | AYT→IST 3D oynatma, chase kamera, rota çizgisi, `?debug=1` hız çarpanı                                                                                                                                    | elle doğrulama + ekran görüntüsü                         |
| M5  | Worker timer, holding, yenilemede devam, Notification, Wake Lock                                                                                                                                          | birim + e2e                                              |
| M6  | Terminal → mod → departures → boarding pass → uçuş → varış → aktarma zinciri                                                                                                                              | e2e mutlu yol                                            |
| M7  | Mod B: proxy, adsbdb rota, kalan süre, yumuşatma, fallback, kota/backoff                                                                                                                                  | `live.ts` testleri sahte ADS-B ile                       |
| M8  | İrtifa katman geçişi, gece/gündüz, ışıklar, 5 kamera, LOD                                                                                                                                                 | elle doğrulama                                           |
| M9  | Dexie sürümleme, logbook, Benim dünyam, damgalar, export/import, veri silme                                                                                                                               | import/migration testleri                                |
| M10 | PWA, offline Mod A, tile cache limitleri, mobil UI, güncelleme akışı                                                                                                                                      | manifest + offline + mobil e2e (Lighthouse PWA yok, D18) |
| M11 | Ses, TR/EN, klavye/ARIA                                                                                                                                                                                   | axe e2e                                                  |
| M12 | Performans ölçümü, visualizer, bellek testi, README, DEPLOY, REPORT                                                                                                                                       | §8 hedefleri raporda                                     |

## 5. Bilinen riskler

1. **Mod B kotası** (yukarıda). En büyük ürün riski; yumuşak bozulma ile yönetiliyor.
2. **adsb.lol anahtar zorunluluğu** ileride gelirse Mod B tamamen kapanır; OpenSky yedeği yalnızca koşulları doğrulanırsa.
3. **Mobil arka plan:** Android/iOS sekme arka plandayken worker'ı da askıya alabilir. Timer zaman damgası tabanlı olduğu için doğruluk korunur; ama bitiş bildirimi gecikebilir (service worker'dan zamanlanmış bildirim desteği tarayıcıya bağlı). `DECISIONS.md`'de.
4. **Gerçek cihaz FPS ölçümü** bu ortamda yapılamaz; M1/M12'de laptop ölçümü + kullanıcıdan telefon ölçümü.
5. **Uçak modeli:** CC0, < 1 MB, livery'siz glTF bulunamazsa prosedürel low-poly model kodla üretilir.

## 6. Milestone günlüğü

- **M0 (2026-12-03) ✓** npm workspaces (`apps/web`, `packages/flight-core`), Vite 8 + React 19 + TS 6.0 strict (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), ESLint 10 flat + typescript-eslint strict, Prettier, Vitest 5 projeleri, Husky + lint-staged, GitHub Actions CI, `netlify.toml` (SPA fallback, cache + güvenlik başlıkları, sıkı CSP), MIT. Temiz kopyada `npm ci` → typecheck/lint/test/build yeşil. Boş sayfa JS: 68.6 KB gzip (React).
- **M1 (2026-12-04) ✓** MapLibre 6 globe + three.js vs CesiumJS (ion'suz) spike'ı, CSP enjekte edilmiş Playwright ölçümü (Intel iGPU + mobil emülasyon). Karar: **MapLibre** (DECISIONS D8). DATA_SOURCES tamamlandı: GIBS (Black Marble/VIIRS gece ışıkları z8), Terrarium atıfları, OSM atıf kuralı, adsbdb rota verisi kısıtı (D7), OpenFlights 2014'te donmuş. CSP tile domain'leriyle güncellendi. Açık: gerçek telefon ve harici GPU ölçümü.
- **M2 (2026-12-04) ✓** `npm run data:build` (OurAirports → `airports.min.json`, 4.571 havalimanı, 834 KB / 335 KB gzip, commit'li), RFC 4180 CSV ayrıştırıcı + test, `Airport`/`Runway` tipleri flight-core'da, worker'da Türkçe-duyarsız + yazım hatası toleranslı arama (testler gerçek veriyle), CSP altında tarayıcı duman testi geçti. Ana sayfada geçici arama kutusu (M6'da Terminal'e dönüşecek).
- **M3 (2026-12-04) ✓** flight-core: `geodesy` (geographiclib + hızlı küresel yardımcılar), `aircraft` (5 tip, mesafeye göre tip ve FL), `runways` (pist ucu seçimi + sentetik pist), `profile` (`buildFlightPlan`, `sampleAt`, `estimateBlockTime`). 32 test (§5.5'in tamamı + kısa hop, iniş hizalaması, Pomodoro senkronu). 400 rastgele rota taraması: 346 geçerli rotada kural ihlali yok (2 taksi döngüsü hatası bulunup düzeltildi). Plan üretimi 2–45 ms. Bkz. D10.
- **M4 (2026-12-04) ✓** `/?demo=AYT-IST&debug=1`: AYT→IST baştan sona 3D (×1/10/50/100/200 hız), chase kamera + yörünge/zoom, uçulan/kalan rota çizgisi, HUD (kalan süre, faz, irtifa, GS, heading, VS). Arazi deniz seviyesine kırpılıyor ve yalnızca alçakta açık. Spike + Cesium silindi. 41 test. NRT→LAX antimeridyen geçişi sorunsuz. Bkz. D11.
- **M5 (2026-12-04) ✓** Zaman damgalı saat (`session/clock.ts`), duraklat = ICAO bekleme turu (flight-core `holding.ts`) + 15 dk sınır, yenileme/kapatma sonrası IndexedDB'den devam (Dexie), worker alarmı, varış bildirimi, Wake Lock, türbülans sayacı, WebGL yoksa zarif düşüş. Kullanıcı geri bildirimiyle seçilebilir rota ekranı + varış ekranı (M6 Terminal'in öncülü). 51 birim + 2 e2e test. Bkz. D12.
- **M6 (2026-12-04) ✓** Terminal (dönen globe, mod kartları) → Kalkışlar (split-flap; 25/50/90/özel dk, kıta, sürpriz, doğrudan varış; worker'da `findDepartures`) → Biniş kartı (yolcu, kapı, koltuk haritası, uçak tipi değişimi, odak hedefi, barkod) → tarama + kamera yaklaşması → uçuş (rota şeklinde ilerleme, kemer işareti, otomatik gizlenen kontroller, H/F) → varış (yerel saat, prosedürel damga) → mola (5 dk / her 4 uçuşta 20 dk, kalıcı) → varış havalimanından yeni tablo. Havalimanı verisine saat dilimi (ODbL). Self-host fontlar. Uçak-bina/arazi gömülme hataları giderildi. 67 birim + 3 e2e. Bkz. D13.
- **M7 (2026-12-04) ✓** Mod B: Netlify Function proxy (adsb.lol, zod, ızgara + CDN önbellek, 429), adsbdb rota (tarayıcıdan, oturum belleği), `flight-core/live.ts` (kalan süre, EMA, dead-reckoning, sentetik yaklaşma, iniş algılama), `LiveTracker` (4 sn yakınsama, 30 sn ETA histerezisi), canlı liste (alan + süre filtresi), molaya çık, divert. Aynı turda kullanıcı isteğiyle grafik: gerçek uçak modelleri (amvlab CC BY 4.0), EOxCloudless uydu görüntüsü (varsayılan, V ile harita), prosedürel bulutlar. 90 birim + 5 e2e. Bkz. D14, D15.
- **M8 (2026-12-04) ✓** Gerçek güneş konumuna bağlı gece/gündüz (gök, uydu parlaklığı, gece gölgesi, NASA Black Marble şehir ışıkları, model ışığı), irtifaya göre bina/POI/şehir ışığı geçişleri, seyrüsefer ışıkları + strobe + beacon, 5 kamera modu (C) yumuşak geçişli, uzak kamerada ikon LOD. Gece/alacakaranlık/her mod ekran görüntüsüyle doğrulandı. 99 birim + 5 e2e. Mobil swipe ertelendi. Bkz. D16.
- **M9 (2026-12-04) ✓** Dexie v2 `flights`, varış/iptal kaydı (idempotent), Seyir defteri ekranı: özet istatistikler + 12 haftalık ısı haritası + son uçuşlar, "Benim dünyam" globe yayları, ülke başına prosedürel damgalı pasaport, JSON yedek indir/paylaş, zod doğrulamalı içe aktarma (birleştir / önce yedek alıp değiştir), tüm verileri sil. 107 birim + 6 e2e. Damga/yolculuk tabloları türetiliyor (D17).
- **M10 (2026-12-09) ✓** Kurulabilir PWA (vite-plugin-pwa 2, manifest, 64/192/512 + maskable ikon), ön-önbellekte uygulama kabuğu + havalimanı verisi + uçak modelleri → Mod A internetsiz çalışıyor. Karolar yalnızca görüldükçe, kaynak başına sınırlı önbelleğe alınıyor. Canlı veri hiç önbelleğe alınmıyor; çevrimdışıyken Mod B kartı kapalı. Güncelleme bildirimi uçuşta gizli. Mobil: dar ekranda katlanan atıf, pinch zoom, güvenli alan. Yeni sistemde bulunan hata da düzeltildi: kalkış tablosunda seçili süreye ya da kıtaya tekrar tıklayınca ekran "aranıyor"da takılıyordu. 107 birim + 10 e2e. Bkz. D18.
- **M11 (2026-12-09) ✓** Ses: faza göre değişen Web Audio kabin uğultusu, kemer dingi, Web Speech anonsları (biniş, seyir, alçalma, iniş), 🔊 düğmesi ve M tuşu, kalıcı ayar. TR/EN: bağımlılıksız tipli sözlük, dil seçici, tarayıcı dilinden başlangıç, `<html lang>`, yerel tarih ve sayı biçimleri. Klavye: oklar ve + / − ile kamera. ARIA düzeltmeleri; her ekran axe (WCAG 2.1 A/AA) e2e'de temiz. Bulunanlar: biniş kartı kontrastı, 3B görünüm rolü, satır etiketleri (2.5.3), listbox içeriği, "Sonuç yok" yarışı. Android bildirimi service worker üzerinden. Sürüm 0.11.0. Doğrulama: typecheck ve lint temiz, 112 birim + 13 e2e test. Ayrıntı: D19.
- **M12 (2026-12-09) ✓** Ölçüm paketi `npm run perf`: yükleme (Slow 4G + 4× CPU), FPS (masaüstü + telefon öykünmesi, beş kamera), bellek (uzun uçuş, arka arkaya 6 uçuş). Bütçe e2e'si (ana JS < 200 KB gzip, havalimanı verisi < 1,5 MB) ve `npm run analyze` paket haritası. Bulunan en büyük hata: harita merkezi uçaktaydı. Aşağı bakan kamera sekmeyi donduruyor, uzun uçuşta heap büyüyor, seyirde karolar eksik yükleniyordu. `recenter` merkezi zemine taşır, `pullNearPlane` uçak katmanının yakın düzlemini düzeltir. Ayrıca three.js katmanı kaldırılmadan harita siliniyordu ("Context Lost", uçuş başına dinleyici birikmesi). Cila: gece binaları, yol kalkanı uyarıları, adsbdb 404'leri. Klavye kısayolları penceresi (`?`). Uçuş kontrolleri: dar ekranda debug paneli "Duraklat"ı örtüyordu. Solmuş kontrolleri uyandıran fare hareketi artık anında işliyor, fare üstlerindeyken de solmuyorlar. Demo bağlantısı uçuşu normal devam yolundan açıyor (süresi geçmişse doğrudan varış). e2e 4 işçiyle koşuyor, çünkü 8 paralel WebGL tarayıcısı makineyi doyuruyor ve ilk yüklemeler zaman aşımına düşüyordu. README, DEPLOY, REPORT. Sürüm 0.12.0. 120 birim + 17 e2e test (iki tam koşu), 5 ölçüm testi. Ayrıntı: D20, ölçümler `docs/REPORT.md`.
- **M12 sonrası (2026-12-09)** Seyir defterinde gün serisi: art arda odak yapılan yerel günler, ısı haritasının başlığında ("SERİ 3 GÜN (EN UZUN 4)"), TR/EN. Terminalde günün özeti ("Bugün 50 dk odak · 3 günlük seri"). "Benim dünyam" haritası erişilebilir bir bölge (axe `nested-interactive`). Arka plan haritasının atıfları Tab ile ulaşılabilir ama ekran okuyucudan gizliydi; artık erişilebilir ve sayfanın sonunda. Harita etiketleri arayüz dilinde. e2e taraması `aria-hidden` içinde odaklanabilir öğe de arıyor. CI build'den sonra bütçe testlerini de koşuyor. Biten uçuşlar artık bellekte birikmiyor: önbellekteki uçak modeli her uçuşun three.js çizicisini ve harita tuvalini tutuyordu. Bellek testi bunu denetliyor. Telefonda ana ekranın harita atfı da 8 sn sonra katlanıyor; önce sayfanın son satırını örtüyordu. Ekranlar 360 px genişlikte tek tek gözden geçirildi; yedek dosyası seçme düğmesi Tailwind'in sıfırlamasıyla düz yazıya dönmüştü, artık diğer düğmeler gibi. Özet kartlarında satır artık birimin ortasında değil, "·" ayraçlarında kırılıyor (TR ve EN). Telefonda uçuş ekranının üstündeki canlı uçuş şeridi ile bekleme ve mola bildirimleri sayaç bloğunun üstüne biniyordu; artık altında. Yan çevrilmiş telefonda uçuş atfı kompakt ve katlanıyor, kontrollerin altına girmiyor. Kamera çevrilince haritada delik kalmıyor (karo indirmeleri iptal edilmiyor), uçuş atfı her ekranda (i) düğmesi, masaüstünde 60 fps, daha büyük karo önbelleği ve terminalde "Harita önbelleğini temizle". Seyirde güneşe göre aydınlanan rölyef gölgesi, uçakta gökyüzü yansıması. Bulutlar gece parlamıyor, gün batımında sıcak renk alıyor. Kokpitten seyirde zemin sade: rota şeridi, yollar ve köy adları gizli. Terminalin alt satırları (günün özeti, önbellek mesajı) haritanın üstünde koyu zeminli; 360 px TR/EN ekran görüntüsüyle bakıldı. Seyirde motorların arkasında iz bulutu. Kamera dönerken yeni bölgeler haritayla değil, bulanık uyduyla açılıyor. 127 birim + 22 e2e test. Bkz. D21–D32.
