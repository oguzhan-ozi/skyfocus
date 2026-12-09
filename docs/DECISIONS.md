# Kararlar

Format: tarih · karar · gerekçe · spec'ten sapma varsa belirtilir.

## 2026-12-03 · D1 · Mod B konum kaynağı: adsb.lol, Netlify Function proxy arkasında

- OpenSky CORS'u yalnızca `https://opensky-network.org`'a izin veriyor (curl ile `Origin` başlığıyla test edildi) → tarayıcıdan doğrudan çağrılamaz. Anonim kota 400 kredi/gün. Kullanım koşulları sayfası 403 → doğrulanamadı. Koşullar doğrulanana kadar kullanılmıyor.
- adsb.lol: anahtarsız 500/gün/IP, ODbL. CORS yok → proxy gerekli.
- Netlify Free: "You'll never be charged for the Free plan", hard limit → §0.1-3 koşulu sağlanıyor.
- **Açık madde:** Free limit dolunca sitenin duraklatıldığı belgelerde açıkça yazmıyor; ücret çıkmadığı açık.

## 2026-12-03 · D2 · Tek uçak takibi 30 sn (spec: 10–15 sn) — sapma

Proxy kotası tüm kullanıcılarca paylaşılıyor. 30 sn + dead-reckoning görsel olarak ayırt edilemez, kota tüketimini yarıya indirir.

## 2026-12-03 · D3 · Rota bulma: adsbdb doğrudan tarayıcıdan

`api.adsbdb.com` `Access-Control-Allow-Origin: *` döndürüyor; proxy gereksiz, kota kullanıcının kendi IP'sinde. hexdb.io CORS vermiyor. adsbdb koşul sayfası okunamadı (JS render) — M7'de tekrar.

## 2026-12-03 · D4 · Paket yöneticisi

Geliştirme makinesinde `npm` yok, `bun` var. Script'ler npm uyumlu tanımlanır (Netlify ve CI `npm ci` kullanır); lokal doğrulama `bun run`. `package-lock.json`'ın üretimi için M0 notuna bakın.
Uygulama: `package-lock.json` tek kilit dosyası; `bunx npm@11 install --package-lock-only` ile temiz bir kopyada üretildi (mevcut `node_modules` varken npm "reading 'matches'" hatası veriyor). `bun.lock` gitignore'da — Netlify `bun.lock` görürse bun'a geçerdi.

## 2026-12-03 · D5 · TypeScript 6.0 (7.0 değil)

TS 7.0.2 güncel, ama typescript-eslint 8.74 peer aralığı `>=4.8.4 <6.1.0`. TS 6.0.3'e sabitlendi; typescript-eslint TS 7'yi desteklediğinde yükseltilecek.

## 2026-12-03 · D6 · flight-core build adımı yok

Paket `exports: ./src/index.ts` ile kaynak TS'i dışa veriyor; Vite ve Vitest doğrudan derliyor. Ayrı yayın gerekmediği için build/tsc emit katmanı eklenmedi.

## 2026-12-03 · D7 · adsbdb rota verisi: yalnızca anlık gösterim

adsbdb README'si rota verisinin David J Taylor'ın izni olmadan "copied, published, or incorporated into other databases" yapılamayacağını söylüyor. Uygulama rotayı yalnızca kullanıcının tarayıcısında anlık gösterir; hiçbir sunucuda toplanmaz, önbelleklenip yeniden dağıtılmaz. Logbook'a kullanıcının kendi uçuşunun kalkış/varış IATA kodu yazılır (kişisel kayıt, veritabanı kopyası değil). **Açık risk:** bu yorum tartışmaya açık; M7'de izin talebi ya da alternatif (adsb.lol `routeset`, aynı proxy üzerinden) değerlendirilecek. İkisi de olmazsa Mod B rota bilgisini yalnızca "Bilinmeyen varış" olmadan gösteremez → özellik kapanır.

## 2026-12-04 · D8 · Harita motoru: **MapLibre GL JS 6 (globe) + three.js custom layer**

Spike (M4'te silindi; git geçmişinde yok, kod hiç commit'lenmedi): `apps/web/spike/` (`maplibre.html`, `cesium.html`, `run-bench.ts`). Aynı 3 senaryo: **airport** (IST üzeri 300 m, pitch 75°, 3D bina), **cruise** (FL360, pitch 85°, ufuk), **globe** (zoom 1.6, dönen dünya). Ölçüm: Playwright Chromium (headed, vsync kapalı), sayfaya `netlify.toml` CSP'si enjekte edilerek; FPS = motorun kendi render olay sayısı / 15 sn.

Donanım: Intel Raptor Lake-P UHD (tümleşik) — `ANGLE (Intel, Mesa … OpenGL ES 3.2)`. Makinede RTX 4060 da var ama Wayland altında PRIME offload Chromium'a uygulanmadı; **harici GPU ölçülmedi**. "Mobil emülasyon" = 412×892 CSS px, DPR 2.625, CPU 4× yavaşlatma; **GPU yavaşlatılmaz**, gerçek telefon değildir.

|                                        | MapLibre + three                                                                                       | Cesium (CesiumWidget, ion'suz)                                                                             |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| JS (gzip)                              | 409 KB ana + 155 KB worker (paralel)                                                                   | 1007 KB + 7.7 MB statik runtime (Workers/Assets, kısmen indirilir)                                         |
| İlk görünüm hazır (masaüstü)           | 2.3–2.8 s                                                                                              | 8.9–20 s (özel Terrarium sağlayıcısıyla `tilesLoaded`)                                                     |
| FPS masaüstü airport / cruise / globe  | 137 / 227 / 388                                                                                        | 47 / 85 / 46                                                                                               |
| FPS mobil-emü airport / cruise / globe | 71 / 83 / 93                                                                                           | 96 / 143 / 172 ⚠                                                                                           |
| 3D bina (anahtarsız)                   | ✅ OpenFreeMap `fill-extrusion`, IST terminali net                                                     | ❌ OSM Buildings yalnızca ion üzerinden → yasak                                                            |
| Ufuk / max pitch                       | ✅ pitch 85° test edildi, ufuk + sky görünür; dokümana göre `maxPitch` 95°'e kadar                     | ✅ tam serbest kamera                                                                                      |
| Gece/gündüz                            | ⚠ yerleşik güneş aydınlatması yok → stil geçişi + GIBS VIIRS Black Marble + sky renkleri ile yapılacak | ✅ `enableLighting` gerçek güneş konumu                                                                    |
| Arazi                                  | ✅ Terrarium yerel destek (`encoding: 'terrarium'`)                                                    | ⚠ özel `CustomHeightmapTerrainProvider` yazmak gerekti; Mercator→coğrafi örnekleme hatası yüzünden dalgalı |
| CSP                                    | ✅ `setWorkerUrl` ile self-hosted worker; `unsafe-eval` gerekmez                                       | ⚠ `Viewer` (Knockout) `unsafe-eval` ister → `CesiumWidget` zorunlu                                         |
| three.js uçak                          | ✅ `defaultProjectionData.mainMatrix` × Mercator model matrisi globe+terrain'de doğru yerde çiziliyor  | — (Entity ile)                                                                                             |

⚠ Cesium mobil-emü FPS'i masaüstünden yüksek çünkü `useBrowserRecommendedResolution` varsayılanı DPR'yi yok sayıp CSS piksel çözünürlüğünde çiziyor (0.37 MP vs MapLibre'nin 2.5 MP'si). Karşılaştırılabilir değil.

**Karar: MapLibre.** Ana JS bütçesi (< 200 KB, harita hariç) için harita lazy chunk olur; Cesium'un 1 MB+ çekirdeği ve 3D binasız görüntüsü mobil + PWA önceliğiyle çelişiyor. MapLibre'nin tek ciddi eksiği (gerçek güneş aydınlatması) M8'de stil/sky geçişleriyle telafi edilecek.

**Bilinen spike bulguları (M4/M8'e):**

- Pitch 75° airport görünümünde ufuk çizgisinde ince siyah yatay şeritler var (globe + sky/terrain artefaktı) — M8'de incelenecek.
- Kamera merkezi `elevation` ile uçağa bağlanınca uçak ekran merkezinin üstünde kalıyor; chase kamerası M4'te `calculateCameraOptionsFromTo` / offset ile çerçevelenecek.
- **Telefon ölçümü yapılmadı** (kullanıcı şimdilik test edemiyor). Netlify'a ilk deploy sonrası `/spike/maplibre.html?scenario=airport|cruise|globe` sayfası S24 FE'de açılıp sol üstteki FPS okunacak; sonuç bu tabloya eklenecek. **M4 güncellemesi:** spike ve Cesium silindi; telefon ölçümü artık gerçek uçuş ekranıyla yapılır: `/?demo=AYT-IST&debug=1` (sol alttaki panelde FPS, `&t=2000` ile seyir anına atlanır).

## 2026-12-04 · D9 · Havalimanı verisi ve arama

- **Kaynak:** OurAirports CSV'leri (`davidmegginson.github.io/ourairports-data`, ourairports.com/data'nın gösterdiği ayna). `large_airport` + `medium_airport` + geçerli 3 harfli IATA → **4.571 havalimanı**.
- **Format:** anahtarsız tuple dizisi (`AirportTuple` / `RunwayTuple`, `packages/flight-core/src/airports.ts`), koordinatlar 5 ondalık (~1 m). **834 KB ham / 335 KB gzip** → 1.5 MB bütçesinin altında, bölgelere bölünmedi. `decodeAirports` sürüm alanını (`v`) kontrol eder; kendi ürettiğimiz, aynı origin'den gelen dosya olduğu için zod kullanılmadı.
- **Pistler:** her pist ucu ayrı kayıt (eşik koordinatı, `heading_degT` yoksa uçlar arası bearing). Kapalı ve eşik koordinatı olmayan pistler atılır. **483 havalimanında kullanılabilir pist yok** → flight-core (M3) bu durumda rota yönünde sentetik pist üretecek. Kaydırılmış eşikler (displaced threshold) yok sayılır.
- **Arama:** kendi skorlayıcımız (`apps/web/src/search/search.ts`), bağımlılık yok (fuse.js eklenmedi). Sıra: IATA tam eşleşme > ICAO > şehir öneki > şehir kelime öneki > ad kelime öneki > ülke adı (TR+EN, `Intl.DisplayNames`) > alt dize > yazım hatası toleransı (Levenshtein ≤ 1, ≥ 7 harfte ≤ 2). Eşitlikte en uzun pist kazanır (büyük havalimanı önce). Çok kelimeli sorguda her kelime bir alanla eşleşmeli.
- **Türkçe duyarsızlık:** `İ/I/ı → i` katlaması küçük harfe çevirmeden _önce_ yapılır (locale'e bağımlı değil), sonra NFD + birleşik işaret silme.
- **Worker:** JSON parse + indeks + arama `search.worker.ts`'de. Ölçüm (masaüstü, Bun): parse+indeks 40 ms, sorgu 2–20 ms.
- Not: CLDR Türkiye'nin İngilizce adını da "Türkiye" veriyor; "turkey" araması ülke eşleşmesi döndürmez (şehir/havalimanı adı aramaları etkilenmez).

## 2026-12-04 · D10 · Uçuş modeli (flight-core, Mod A)

- **Yöntem:** Zaman adımlı nokta-kütle simülasyonu (`profile.ts`). Yanal: rota-takip kanunu (bacak rotası − çapraz sapma/100 m, ±45° kesişme), dönüşler 3°/s ve 25° yatışla sınırlı; büyük daire bacakları. Dikey: tırmanışta tip tablosundaki fpm (deniz seviyesi→TOC doğrusal), alçalmada **yol tabanlı profil** — FAF'a kadar tipe göre uçulabilir eğim (A320: ~300 ft/nm ≈ 3:1 kuralı), FAF'tan sonra 3° süzülüş (318 ft/nm), pist eşiğinde 50 ft. TOD ayrı hesaplanmaz: profil irtifası uçağın irtifasının altına indiği an alçalma başlar → kısa rotalarda seyir fazı kendiliğinden kısalır/kaybolur.
- **Hız:** 1000 ft AGL'ye kadar Vr+15; 10.000 ft altında ≤ 250 kt (11.000 ft'te hedef 250, ek olarak sert sınır); IF'ten itibaren 220 → 180 (FAF) → Vref (3 nm). Rüzgâr yok, GS = TAS.
- **Pist seçimi:** rota yönüne en yakın pist ucu (tip için yeterli uzunlukta olanlar arasından). Eşik verisi olmayan 483 havalimanı için havalimanı noktasından geçen 9000 ft sentetik pist (`SYN`). METAR rüzgârı v2.
- **Kalkış/varış geometrisi:** pist yönünde 1500 ft AGL'ye tırmanış → IF'e direkt → IF–FAF–eşik hattı (gerekirse geniş U dönüşü). IF/FAF uzaklığı mesafeyle ölçeklenir (IF = rota×%15, 10–20 nm; FAF = IF/2).
- **Taksi:** temsili düz yol (havalimanı referans noktası ↔ eşik), 15 kt; minimum süreler bekleme/pushback ile doldurulur: çıkış 3–8 dk, varış 1.5–4 dk (rota uzunluğuyla). **Sapma:** gerçek blok sürelerindeki uzun taksi/bekleme pay'ı kasıtlı olarak kısaltıldı; aksi hâlde en kısa uçuş ~30 dk olur ve 25 dk'lık pomodoro bulunamaz. IST→SAW (35 nm, ATR 72) = 23.5 dk.
- **Seyir irtifası:** tip bandı, mesafeyle sınırlı (≈ 130 ft/nm) ve yarım daire kuralına göre (doğu tek, batı çift bin) aşağı yuvarlanır; her iki havalimanının 3000 ft üstünden düşük olamaz.
- **Örnekleme:** 1 s adım; düz ve seviyeli seyirde 10 s'lik adım/örnek. `sampleAt` ikili arama + doğrusal enterpolasyon (açı ve boylam sarmalama güvenli).
- **`estimateBlockTime`:** aynı simülasyon, 4 s adım, seyirde TOD'a 2 dk kalana kadar 120 s'lik adımlar, örnek tutmaz. Tam planla fark: testlerde < %0.6, 400 rastgele rotada en kötü %0.33. **Maliyet:** rota başına ~8 ms (çoğu iniş/kalkış fazlarında) → tüm dünyaya karşı hesaplamak ~35 s sürer; M6'da kaba mesafe ön-filtresi + yalnızca adaylar için tahmin yapılacak.
- **Doğrulama:** IST→LHR mesafesi bağımsız bir Python Vincenty uygulamasıyla 1346.05 nm (geographiclib sonucu ile < 0.01 nm fark). AYT→IST blok 66 dk — yayımlanmış tarifeler 1s30–1s45 blok (IST taksi/bekleme payı dahil), ortalama havada kalış ≈ 1s02 (airportia.com, flight.info, flightsfrom.com; 2026-12-03). Test aralığı 60–85 dk.
- **Bilinçli basitleştirmeler:** arazi (en-route MSA) yok, SID/STAR yok, rüzgâr yok, kaydırılmış eşik yok, taksi yolları gerçek değil. Simülasyon döngüsü küresel (R = 6371 km) matematik kullanır; dışa açık mesafeler WGS84 (geographiclib).

## 2026-12-04 · D11 · Uçan uçak (M4)

- **Ekran:** `FlightView` (lazy chunk: MapLibre + three, 1.64 MB ham / 438 KB gzip; ana chunk 70 KB gzip). Geçici giriş `/?demo=AYT-IST[&debug=1][&fps=60][&t=<sn>]`; gerçek akış M6'da gelecek. Duvar saati şimdilik bileşende; M5'te zaman damgalı oturum durumuna taşınacak.
- **Chase kamera:** uçağın 110 m arkasından, pitch 74°, heading 1.2 s zaman sabitiyle yumuşatılır; sürükleme yörünge, tekerlek zoom (pinch M10). `centerClampedToGround: false` + kamera merkezi uçak irtifasında.
- **Uçak modeli:** prosedürel low-poly (telif riski yok), three custom layer; projeksiyon × model matrisi JS'te float64 çarpılır (float32 titreşimi yok).
- **Rota çizgisi:** uçulan (turuncu `#ea580c`, düz) / kalan (koyu mavi, kesikli), antimeridyende boylam açılmış; 2 sn sim zamanında bir güncellenir. İlk renkler (açık amber/beyaz) liberty zemininde görünmüyordu.
- **Arazi düzeltmeleri:**
  - Terrarium deniz tabanını içerir (−10 km'ye kadar); globe'da okyanus üzerinde dikişler siyah çizgiler olarak görünüyordu. `terrarium-land://` protokolü (MapLibre `addProtocol`) karoyu indirip **0 m altını 0'a kırpar** (`map/terrain.ts`, testli). Kaynak aynı AWS URL'si, CSP değişmedi.
  - Arazi yalnızca 11.000 ft altında açılır (13.000 ft'te kapanır, histerezis): seyirde karada kalan ufuk dikişleri yok olur ve GPU yükü düşer. Seyirde arazi rölyefi zaten bu mesafeden algılanmıyor.
- **Düzeltilen hata:** MapLibre CSS'i konteynere `position: relative` verip Tailwind `absolute inset-0`'ı eziyordu → harita yüksekliği 0. Harita kendi `h-full w-full` iç div'ine alındı.
- **Ölçüm (Intel iGPU, 1280×720, Chromium, CSP enjekte):** AYT→IST ×200 tam oynatma: ortalama 71–78 fps, en düşük 27 (iniş sonrası 3D binalı apron). Seyir 95–140 fps. Konsol hatası yok.
- **Açık (M8):** alçak irtifada (arazi açıkken) ufukta hâlâ birkaç kısa siyah dikiş; uçak irtifası ile arazi yüksekliği arasında olası küçük fark (`queryTerrainElevation` ile hizalama); EOX artık kullanılmıyor (CSP'den çıkarıldı).

## 2026-12-04 · D12 · Pomodoro çekirdeği (M5)

- **Saat:** `session/clock.ts` — saf, testli. Plan zamanı epoch ms'den türetilir (`anchorWall`, `anchorT`, `rate`, `pausedAt`); sayaç saymaz. Uygulama kapanıp açılınca aynı nesne aynı sonucu verir. `rate` yalnızca `?debug=1` hız düğmeleri için; değişince saat yeniden çapalanır, uçak zıplamaz. Duvar saati `Date.now()` (worker ile sayfa `performance.now()` kökeni farklı ve yenilemeyi atlatmaz). Kullanıcı sistem saatini değiştirirse süre de kayar — kabul edildi.
- **Duraklat = bekleme turu:** flight-core `holdingSample` (ICAO standart: sağ dönüşler, 3°/s, 1 dk bacaklar, 4 dk tur, ≤ 230 kt), mevcut irtifada; yerdeyken uçak durur. Devam edince 45 sim-saniyede turdan plan rotasına yumuşak geçiş (`blendSamples`). **Maksimum duraklama 15 dk** (sabit; ayar ekranı M9'da); süre dolunca uçuş kendiliğinden devam eder ve bu saat nesnesine yazılır.
- **Arka plan:** render rAF'ta, sekme gizliyken tamamen durur. Varış alarmı **dedicated worker**'da `setTimeout` (sayfa zamanlayıcılarının arka plan kısıtlamasına girmez); sayfa yine her şeyi zaman damgasından hesaplar.
- **Mobil kısıtlar:** iOS Safari ve Android Chrome arka plandaki sekmeyi (worker dahil) dondurabilir/öldürebilir → bildirim zamanında gelmeyebilir; kullanıcı dönünce uçak doğru konumda, süre dolmuşsa varış ekranı açılır. `new Notification()` Android Chrome'da service worker olmadan çalışmaz (sessizce atlanır); M10'da `registration.showNotification`'a geçilecek. Kesin zamanlı bildirim için push sunucusu gerekir → "sunucu yok" kuralı nedeniyle kapsam dışı.
- **Bildirim izni** "Uçuşa başla" tıklamasında istenir (kullanıcı hareketi şart); yalnızca sekme gizliyken bildirim gösterilir.
- **Wake Lock:** varsayılan açık, rota ekranında kutucuk, `settings` tablosunda saklanır; sayfa her görünür olduğunda yeniden alınır, destek yoksa sessizce atlanır.
- **Kalıcılık:** Dexie 4 (Apache-2.0), `skyfocus` DB, v1: `activeFlight`, `settings`. Aktif uçuşta yalnızca girdiler (IATA'lar, uçak tipi, saat) saklanır; plan yüklemede yeniden üretilir (deterministik, doğrulandı). IndexedDB yoksa/bozuksa uygulama belleğe düşer, uçuş sürer. M9 `flights/journeys/stamps` tablolarını `version(2)` ile ekleyecek.
- **Sekme değiştirme** = "türbülans" sayacı (yalnızca istatistik, varış ekranında). Kapatma ayarı M9.
- **İptal:** onaydan sonra kalkış havalimanına dönülür. Logbook'a "diverted" kaydı M9.
- **Geçici rota ekranı:** kullanıcı M4 sonrası arama kutusunda seçim yapılamadığını bildirdi. M6'nın Terminal akışından önce asgari bir ekran eklendi: kalkış/varış combobox'ları (WAI-ARIA, klavye ↑↓ Enter Esc, dokunma), odak süresi/mesafe/uçak özeti, "Uçuşa başla". Varıştan sonra "X çıkışlı yeni uçuş" ile aktarma zinciri başlıyor. Son kalkış havalimanı `settings.homeAirport`'ta.
- **WebGL yoksa** harita oluşturma hatası yakalanır, "3B görünüm açılamadı — süre çalışmaya devam ediyor" yazılır; zamanlayıcı etkilenmez.
- **Düzeltilen hata:** MapLibre kontrolleri (atıf, z-index 2) uçuş düğmelerinin üstüne biniyordu; harita sarmalayıcısı `isolate` ile kendi istifleme bağlamına alındı.
- **e2e:** `apps/web/e2e/session.e2e.ts` (Playwright): rota seç (fare + klavye) → başla → duraklat → süre donuk → yenile → hâlâ beklemede, aynı süre → Space ile devam → iptal → kalkışa dönüş; ve uygulama kapalıyken biten uçuşun varış ekranı. `vite preview` artık `netlify.toml` CSP'sini gönderiyor, e2e üretim CSP'siyle koşuyor. Playwright'ın varsayılan headless kabuğu WebGL'i yazılımla (SwiftShader) çiziyor ve "stable element" beklemeleri zaman aşımına uğruyordu → `channel: 'chromium'` + GPU bayrakları. GPU'suz CI'da yavaş olacağı için e2e şimdilik CI'da değil (M12'de değerlendirilecek).
- **Bütçe:** ana chunk 117.9 KB gzip (M4: 70 KB; + flight-core/geographiclib, Dexie, rota ekranı) — 200 KB hedefinin altında.

## 2026-12-04 · D13 · Bilet akışı (M6)

- **Akış:** Terminal (bulunduğun havalimanı + mod kartları) → Kalkışlar tablosu → Biniş kartı → biniş taraması → uçuş → varış (damga) → aktarma/mola → varış havalimanından yeni tablo. **Sapma:** spec'teki ayrı "mod seçimi" ekranı Terminal'le birleştirildi (bir tık az; iki büyük kart Terminal'de). Mod B kartı M7'ye kadar "yakında".
- **Kalkış arama:** `flight-core/departures.ts` `findDepartures` — (1) sentetik varışlarla mesafe→blok süresi eğrisi kaba ızgarada örneklenir (25 nm × 1.15ⁿ, hedefi aşınca durur), (2) hedef ± tolerans bandındaki havalimanları (en uzun pisti olandan başlayarak, en fazla 120) seçilir, (3) gerçek `estimateBlockTime` ile süzülür. Tolerans: max(5 dk, %10). Ölçüm: sorgu başına 8–100 ms, worker'da. Testler gerçek veriyle (IST/AYT/LHR, 25/50/90 dk, kıta filtresi).
- **Süre filtresi:** 25 / 50 / 90 dk + özel (15–900 dk); kıta filtresi; "Sürpriz rota" listeden rastgele; ya da doğrudan varış seçimi (hata mesajlı). "Hiç gitmediğim yerler" filtresi uçuş geçmişi gerektirir → **M9**.
- **Havayolu kimliği:** yalnızca kurgusal ad ("SkyFocus Air", "Pomodoro Airways") + numara. 2/3 harfli kodlar kullanılmadı: "SF", "SKY", "PA" gibi kodların hepsi gerçek havayollarına atanmış. Uçuş no / kapı / varsayılan pencere koltuğu rota+gün hash'inden (FNV-1a), gün içinde sabit. Barkod dekoratif (gerçek simgeleme değil).
- **Uçak tipi** biletten değiştirilebilir; yalnızca menzili yeten tipler listelenir; süre anında yeniden hesaplanır.
- **Yerel saat:** OurAirports'ta saat dilimi yok → `data:build` her havalimanına IANA saat dilimi ekler (`@photostructure/tz-lookup`, kod CC0; veri timezone-boundary-builder, **ODbL**). Format v2 (`tz` 11. alan). 913 KB / 357 KB gzip. Tüm değerler `Intl` ile doğrulandı.
- **Mola:** 5 dk; her 4. uçuştan sonra 20 dk "gece konaklaması" (spec 15–30). Zaman damgalı, `settings.layover`'da saklanır; yenilemede devam eder, süresi dolmuşsa doğrudan tablo açılır. Sayaç bitince worker alarmı + (arka plandaysa) bildirim. Ayak sayısı `settings.journeyLegs` (M9'da `journeys` tablosuna taşınacak).
- **Uçuş ekranı:** rota şeklinde ilerleme çubuğu (eşdikdörtgen, orta enlemle ölçekli SVG; uçulan kısım çizilen uzunluğa göre), kemer işareti (yerde, kalkış/yaklaşma/iniş ve 10.000 ft altı), odak hedefi, kontroller 3 sn hareketsizlikte söner, `H` tüm arayüzü gizler, `F` tam ekran, `Space` duraklat. Biniş sonrası kamera 3.5 sn'de uzaktan uçağa yaklaşır (reduced-motion'da yok).
- **Arka plan sahneleri:** Terminal'de yavaş dönen globe, molada şehir/havalimanı üzerinde dönen kamera. Sürekli render yerine 15 fps `jumpTo` adımı, sekme gizliyken durur, reduced-motion'da sabit.
- **Fontlar:** Inter + JetBrains Mono (variable, `@fontsource-variable`, OFL-1.1), bundle'a dahil → self-host, CDN isteği yok. Vite küçük woff2'leri `data:` olarak gömüyordu, CSP (`font-src 'self'`) engelledi → fontlar için `assetsInlineLimit` kapatıldı (CSP gevşetilmedi).
- **Düzeltilen hatalar:**
  - Kapı noktası = havalimanı referans noktası, çoğu zaman terminal binasının içinde → uçak 3D binanın içinde kalıyordu. Yerdeyken uçağın 80 m çevresindeki 3D binalar filtrelenir (MapLibre `distance` ifadesi; 2D taban kalır), filtre yalnızca uçak 40 m ilerleyince yenilenir, havalanınca kaldırılır.
  - Plan irtifası (OurAirports pist rakımı) ile DEM arasında birkaç metre fark uçağı gömüyordu → yerde uçak arazi yüzeyine + 4 m iniş takımı yüksekliğine oturtulur, havada araziden aşağı çizilmez (`renderAltitudeM`, testli). M4'te açık kalan madde kapandı.
  - Yabancı şehir adları Türkçe büyük harfle "CAİRO" oluyordu → Türkçe büyük harf yalnızca TR havalimanlarında.
  - favicon yoktu (404) → kendi SVG'miz.
- **e2e (3 test):** tam zincir (ilk açılış → AYT → 90 dk → ilk uçuş → koltuk 3A + hedef → biniş → duraklat/yenile/Space → ×200 → varış + damga → aktarma → yenile → mola sürüyor → tablo varış havalimanından), iptal → kalkış tablosu, kapalıyken biten uçuş → varış.
- **Bütçe:** ana chunk 123.6 KB gzip; FlightView chunk 146 KB gzip (MapLibre + three ayrı paylaşılan chunk'ta).

## 2026-12-04 · D14 · Grafik yükseltmesi: gerçek uçak modelleri, uydu görüntüsü, bulutlar (kullanıcı isteği, M8'den öne alındı)

- **Uçak modelleri:** [amvlab/aircraft-models](https://github.com/amvlab/aircraft-models), **CC BY 4.0**, logosuz varyantlar (A320, B737, B787; 175–250 KB, 2.7–5.2 bin üçgen, tek doku). Spec CC0 tercih ediyor: CC0 gerçekçi bir yolcu uçağı bulunamadı (poly.pizza'dakiler oyuncak/CC BY 3.0, glintair CC BY-NC-SA, Flightradar24 GPL-2.0). CC BY yalnızca atıf istiyor → harita köşesinde "Aircraft: amvlab (CC BY 4.0)" + `public/models/LICENSE.txt`. **Sapma:** Draco/meshopt sıkıştırma yok; dosyalar zaten < 1 MB, çözücü eklemek kazançtan büyük. A321neo = A320 gövdesi uzatılarak, ATR 72 = A320 küçültülerek (turboprop modeli yok — `shortcut:` notu). Model yüklenemezse eski prosedürel uçak kalır.
- **Uydu görüntüsü:** EOxCloudless 2024 (Sentinel-2, 10 m/piksel), uçuş ekranında **varsayılan**; "Harita/Uydu" düğmesi ve `V` tuşu, tercih IndexedDB'de. Anahtarsız küresel alternatif yok: Esri World Imagery hesap şartı koşuyor, Bing/Mapbox/Google anahtar istiyor, NASA GIBS en fazla ~250 m. **Lisans:** CC BY-NC-SA 4.0 → yalnızca ticari olmayan kullanım; SkyFocus ücretsiz ve reklamsız. Uygulama ticarileşirse bu katman kapatılmalı (DATA_SOURCES'ta not). Gerçek çözünürlük z14'te biter; kapıda (kamera ~110 m) görüntü bulanık → katman pist/apron vektör çizgilerinin **altında**, yere yaklaştıkça %50'ye kadar saydamlaşır ve net vektör harita görünür. Opaklık zoom'a değil irtifaya bağlı (takip kamerası hep ~zoom 18).
- **Bulutlar:** prosedürel, dünyaya sabit kümülüs alanı (`map/clouds.ts`): 3 km hücreler, hücre koordinatından hash → aynı yer hep aynı gökyüzü; 60 km "hava" hücreleri kapalılığı değiştirir (%5–65). Taban 1200–2800 m. Tek `InstancedMesh` (≤ 4000 dörtgen, tek draw call), kameraya dönük; 30 km yarıçapın kenarında küçülerek kaybolur. Sabit enlem bantlı ızgara (bulutlar uçak kuzeye giderken kaymaz). Gerçek hava verisi değil (anahtarsız ve CORS'lu küresel bulut verisi yok); M8 gece/gündüz renklendirmesi bunlara da uygulanacak.
- **CSP:** GLTFLoader dokuları `blob:` URL'sinden `fetch` ile okuyor → `connect-src`'ye `blob:` eklendi (yalnızca aynı köken blob'ları). `tiles.maps.eox.at` img/connect'e eklendi.
- **Ölçüm (Intel iGPU, 1280×720, ×1):** seyirde 115–135 fps, yerde 30 fps sınırında; FlightView chunk 146 → 171 KB gzip.

## 2026-12-04 · D15 · Mod B — canlı uçuşa binme (M7)

- **Veri yolu:** tarayıcı → `/.netlify/functions/adsb` (adsb.lol, CORS yok) ; tarayıcı → adsbdb (CORS `*`). Proxy tek dosya: sorguyu doğrular (hex `^[0-9a-f]{6}$`, alan 0,5° ızgaraya ve 50/100/250 nm'ye yuvarlanır), adsb.lol'u zod ile doğrular, alanları kırpar, CDN'de 25 sn (alan) / 8 sn (tek uçak) önbellekler, 429'u `Retry-After` ile geçirir ve 60 sn önbellekler. Tarayıcı aynı şemayla (`live/schema.ts`) tekrar doğrular; bozuk uçak tek tek atılır. Yerelde aynı fonksiyon Vite eklentisiyle `dev`/`preview`'da aynı yoldan sunulur.
- **Kota (bilinen sınır):** proxy'nin çıkış IP'si tüm kullanıcılar için ortak → adsb.lol'un 500/gün sınırı **toplam** kota. Izgara + CDN önbellek aynı bölgeye bakan kullanıcıları tek isteğe indirir; yine de çok kullanıcıda yetmez. Kota dolunca liste "kota doldu, Rota Seç'i kullan" der; uçuştaysa sinyal kaybı yoluna düşer (uçuş bozulmaz). REPORT'a yazılacak.
- **Liste:** bulunduğun havalimanı çevresi (50/100/250 nm), yalnızca havadaki, çağrı kodu ve rotası bilinen, rotası uçağın konumuyla tutarlı (iki havalimanının arasında) ve inişe ≥ 8 dk kalan uçaklar; süre filtresi (≤30 dk / 30–60 / 1–2 sa / 2 sa+). **Sapmalar:** spec'teki "harita + liste"den yalnızca liste (harita uçuş ekranında); "tüm dünya" seçeneği yok — adsb.lol'un anahtarsız küresel uç noktası yok, 250 nm'den geniş alan kotayı hızla tüketir.
- **`flight-core/live.ts` (saf, testli):** `estimateRemaining` (yumuşatılmış yer hızıyla seyir + irtifadan 3:1 alçalma + 12 nm/150 kt yaklaşma), `ema` (τ = 90 sn, düzensiz aralıklara dayanıklı), `deadReckon`, `syntheticFix`, `isLanded` (yerde + < 50 kt), `liveSample`. LIVE modda `FlightSample.t` = rota üzerinde uçulan mesafe (nm); rota çizgisi ve ilerleme çubuğu bu yüzden değişmeden çalışıyor.
- **`LiveTracker`:** yeni rapor 4 sn'de eski tahminden yeni tahmine harmanlanır (sıçrama yok); gösterilen tahmini varış yalnızca > 30 sn sapmada değişir. Sunucu–cihaz saat farkı her yanıtta düzeltilir. Veri yoksa 2 dk dead-reckoning, sonra **sentetik yaklaşma**: son tahmini konumdan varışa büyük daire, 3:1 profille alçalma, varışta yere iner → uçuş biter. **Sapma:** spec "Mod A motorunu kullanarak" diyor; Mod A profili kalkış/taksi ile başlıyor, havadaki bir uçağa uymuyor → aynı fiziksel varsayımlarla ayrı, daha basit bir profil.
- **Uçuşta:** yalnızca o uçak, 12 sn'de bir; sekme gizliyken sorgu yok, dönünce tek istekle senkron; hatada üstel bekleme (×2, en fazla 10 dk, `Retry-After`'a uyar). Arka planda varış bildirimi için alarm worker tahmini varışa kurulur. "Duraklat" yerine "Molaya çık": uçak uçmaya devam eder, mola süresi ayrıca kaydedilir ve varış özetinde odak süresinden düşülür. "Uçuşu bitir" = uçaktan inildi → Terminal.
- **Divert:** iniş noktası planlanan varışa > 15 nm ise en yakın havalimanı (worker'da) varış sayılır; damga, aktarma ve sonraki kalkışlar oradan.
- **3D model:** ADS-B tip kodu (ör. `A21N`, `B38M`, `B77W`) en yakın modellenen tipe eşlenir; menzili yetmezse plan B789 ile kurulur (plan yalnızca model ve özet mesafesi için).
- **zod** eklendi (MIT, ~30 KB gzip): ana chunk 123.6 → 153 KB gzip (bütçe < 200 KB).
- **Doğrulama:** gerçek veriyle İstanbul çevresinde 24 uçuş listelendi, bir uçağa binilip iki yoklama boyunca izlendi; e2e iki test sahte proxy/adsbdb ile (liste → bin → mola → iniş → varış → aktarma; kota doldu mesajı).

## 2026-12-04 · D16 · Görsel cila: gece/gündüz, katman geçişleri, ışıklar, kamera modları, LOD (M8)

- **Güneş:** `flight-core/sun.ts` (USNO yaklaşık güneş koordinatları, ~0,01°) uçağın konumunda gerçek saatle. `map/lighting.ts` güneş yüksekliğini tek bir `day` değerine (−8°…+5° arası smoothstep) çevirir: gök/ufuk/sis rengi (alacakaranlıkta turuncu ufuk), uydu parlaklığı, gece gölgesi, şehir ışıkları, three.js güneş + ortam ışığı. Güncelleme 2 sn'de bir, boya değerleri 0,05 adımla nicelenir (gereksiz `setPaintProperty` yok). Debug: `&time=ISO` gökyüzünü o ana ayarlar.
- **Gece "koyu stil":** ikinci bir harita stili yüklemek yerine (stil değişimi kaynakları yeniden yükler, sarsıntılı) tek stil üstüne dünya poligonu siyah dolgu (`night-shade`) + NASA Black Marble raster. Gölge 2B binaların **üstünde**, 3B binaların altında: kapı noktası çoğu zaman terminal ayak izinin içinde kalıyor ve bina dolgusu gölgenin altında kalınca yer gece bembeyaz görünüyordu. Black Marble pikseli ~600 m; yerde tek bir aydınlık piksel ekranı kaplıyordu → 6.000 ft'ten 2.000 ft AGL'ye doğru söner.
- **İrtifa geçişleri (§4.2):** 3B binalar 1.500→4.000 ft AGL arasında opaklıkla söner, sonra gizlenir; POI etiket/ikonları 3.000→8.000 ft. Arazi histerezisi (D11) ve uydu opaklığı (D14) aynen.
- **Seyrüsefer ışıkları (§4.3):** sol kırmızı, sağ yeşil, kuyruk beyaz, kanat ucu + kuyruk çift flaş strobe (1,2 sn), kırmızı beacon. Sabit piksel boyutlu `THREE.Points` + additive parıltı; konumlar yüklenen modelin uç noktalarından otomatik bulunur. Gündüz küçük, gece büyük.
- **Kamera modları (§4.4):** `C` tuşu / 🎥 düğmesi; seçim ayarlarda saklanır. Takip (sürükle = yörünge), Pencere (sağ kanat kökü, uçakla yatar, hafif titreşim; CSS oval maske + vinyet, atıfın altında kalacak şekilde harita kutusunda z 1), Kokpit (burun, uçakla yatar/yunuslar, model gizli, minimal yeşil HUD: GS/HDG/ALT/VS), Sinematik (5 çekim, 12 sn'de bir, yavaş yörünge), Harita (tepeden, `cameraForBounds` ile tüm rota). Pencere/kokpit pozu MapLibre `calculateCameraOptionsFromCameraLngLatAltRotation` ile; her geçiş (mod değişimi ve sinematik çekim değişimi) 1,5 sn smoothstep ile iki kamera durumu arasında karışır (boylam/yön kısa yoldan) — ani kesme yok.
- **Sapmalar:** mobil kaydırma (swipe) ile mod değiştirme bu turda yok — dokunmatik sürükleme zaten takip kamerasının yörüngesi; düğme mobilde de çalışır. Kokpitte kokpit iç mekânı yok (modelde iç mekân yok; HUD yeterli). Pencere kamerası gövde dışında, pencere hizasında (iç kabin modeli yok).
- **LOD (§4.3):** kamera 3 km'den uzaksa (harita modu, çok uzaklaştırılmış takip) 3B model yerine yöne döndürülmüş SVG uçak ikonu (MapLibre `Marker`). Bulutlar harita modunda gizli.

## 2026-12-04 · D17 · Seyir defteri, pasaport, yedekleme (M9)

- **Şema:** Dexie `version(2)` → `flights` tablosu (`id, endedAt`). v1 verisi (aktif uçuş, ayarlar) olduğu gibi kalır; Dexie yükseltmeyi kendisi yapar.
- **Sapma — `stamps` ve `journeys` tablosu yok:** ikisi de `flights`'tan türetilir (damga = bir ülkeye ilk tamamlanmış varış; yolculuk = ardışık bacaklar, mevcut `journeyLegs` ayarıyla). Ayrı tablo, içe aktarma/birleştirmede tutarsızlık kaynağı olurdu (damgası olan ama uçuşu olmayan ülke gibi).
- **Kayıt anı:** varış ekranına girildiğinde `completed`; Mod A iptali `diverted` (varış = kalkış havalimanı, mesafe = uçulan pay), Mod B iptali `left` ("uçaktan inildi"). İkisine damga yok. Kimlik uçuştan türetilir (`startedAt` + rota) ve kayıt yalnızca yoksa eklenir → yenileme ya da tekrar içe aktarma çift kayıt üretmez. Mod B'de divert olursa gerçek iniş havalimanı `dest`, planlanan `plannedDest` olarak saklanır.
- **Havalimanı özeti kayda gömülür** (IATA, şehir, ülke, koordinat): ileride havalimanı verisi güncellense ya da bir havalimanı kalksa da eski kayıtlar ve "Benim dünyam" bozulmaz.
- **İstatistik:** toplam odak, uçuş sayısı (A/B), km + nm, en uzun uçuş, ülke/şehir (tamamlananlarda kalkış + varış, diğerlerinde yalnızca kalkış), son 12 haftanın gün bazlı ısı haritası (Pazartesi başlangıçlı, yerel saat). Saf fonksiyonlar, testli.
- **Yedek dosyası:** `skyfocus-backup-YYYY-MM-DD.json` = `{ app, schemaVersion: 1, exportedAt, appVersion, flights, settings }`. Aktif uçuş dahil değil. İçe aktarma zod ile doğrulanır (bilinmeyen ayar anahtarı da reddedilir); daha yeni sürüm, bozuk ya da yabancı dosyada hiçbir şey değişmez, anlaşılır hata gösterilir. **Birleştir** = yeni uçuş kimliklerini ekle, ayarlara dokunma; **Değiştir** = onaydan sonra önce mevcut verinin yedeği indirilir, sonra tek transaction içinde değiştirilir. Mobilde Web Share (dosya paylaşımı) varsa paylaş sayfası, yoksa indirme.
- **Tüm verileri sil:** onaydan sonra IndexedDB veritabanı silinir, sayfa yeniden yüklenir.
- **Benim dünyam:** ayrı, tembel yüklenen MapLibre globe (OpenFreeMap), uçuşlar büyük daire yayları (antimeridyende kesintisiz), havalimanları nokta + IATA. Tamamlanmayan uçuşlar gri.
- `appVersion`, `apps/web/package.json` `version` alanından (`__APP_VERSION__`, Vite `define`) gelir; M9 ile 0.9.0.

## 2026-12-09 · D18 · PWA, offline Mod A, mobil arayüz (M10)

- **Service worker:** `vite-plugin-pwa` 2 (Workbox `generateSW`). Ön-önbellek: uygulama kabuğu, `data/airports.min.json`, uçak modelleri, yalnızca Latin font alt kümeleri (~4,6 MB). Mod A internetsiz baştan sona çalışır; harita, daha önce görülen karolardan gelir.
- **Karo önbelleği (§0.1, OpenFreeMap koşulları):** ön-indirme yok, karolar yalnızca kullanıcı gördükçe önbelleğe alınır. Kaynak başına ayrı önbellek ve sınır, 30 gün ömür, kota dolarsa temizlenir: vektör 1.500, uydu 1.500, arazi 400, gece ışıkları 400; stil/font/sprite 300 (stale-while-revalidate). Yalnızca 200 yanıtlar saklanır.
- **Canlı veri asla önbelleğe alınmaz** (adsb proxy, adsbdb): eski konum, konumsuzluktan kötüdür. SW bu isteklere dokunmaz, bu yüzden e2e sahte yanıtları da çalışmaya devam eder. Çevrimdışıyken Mod B kartı devre dışıdır ve nedenini söyler.
- **Güncelleme akışı:** `registerType: 'prompt'`, `skipWaiting`/`clientsClaim` yok. Yeni sürüm hazır olunca "Yeni sürüm hazır · Yenile" bildirimi çıkar, ama **uçuşta (`flight`, `live`) gizlidir**; terminal, varış ya da molada görünür. Uygulama kendiliğinden asla yenilenmez.
- **Mobil:** dar ekranda (≤ 640 px) MapLibre'nin "i" düğmeli atıfı kullanılır. Atıf önce açık görünür, 8 sn sonra katlanır; MapLibre bunu normalde ilk sürüklemede yapar ama bu haritayı kendimiz yörüngelediğimiz için o olay hiç gelmez. Geniş ekranda atıf eskisi gibi hep açık. İki parmakla yakınlaştırma (pinch) eklendi. HUD ve uçuş düğmeleri çentik/güvenli alanı hesaba katar, düğmeler dar ekranda alt satıra kayar. İkonlar `favicon.svg`'den üretildi (`@vite-pwa/assets-generator` minimal-2023): 64/192/512, maskable 512, apple-touch 180.
- **Sapma: "Lighthouse PWA" kabul kriteri yerine e2e.** Lighthouse 12'den beri PWA kategorisi yok. Yerine `pwa.e2e.ts` (manifest: standalone, 192/512 + maskable ikon) ve offline e2e (SW kurulur → ağ kesilir → yenileme → Mod A uçuşu başlar) kullanılıyor. `mobile.e2e.ts` (Pixel 7 görüntü alanı + dokunma): atıf katlanıyor, düğmeye üstü kapanmadan dokunulabiliyor.
- **Hâlâ ertelenen:** kaydırarak (swipe) kamera modu değiştirme (D16). Tek parmak sürükleme yörüngeye ayrıldığı için çakışır; 🎥 düğmesi mobilde çalışıyor.
- **Bilinen:** `npm audit` 4 orta düzey uyarı, yalnızca build sırasında çalışan `workbox-build` → `glob`/`minimatch` zincirinde; tarayıcıya gitmez. Önerilen `--force` düzeltmesi eklentiyi eski sürüme düşürüyor, uygulanmadı.

## 2026-12-09 · D19 · Ses, TR/EN, erişilebilirlik (M11)

- **Dil:** bağımlılık yok. Sözlükler PLAN'daki `locales/*.json` yerine TypeScript (`apps/web/src/i18n/tr.ts`, `en.ts`). `en`, `typeof tr` tipinde olduğundan eksik ya da fazla anahtar derleme hatası verir. Değişken içeren metinler fonksiyon olarak yazıldı. Türkçe cümleler şehir adına ek gerektirmeyecek şekilde kuruldu ("İstanbul'a" yerine "varış: İstanbul"). Seçim `localStorage` `skyfocus.lang`'de tutulur: ilk boyamadan önce eşzamanlı okunabilsin diye IndexedDB'de değil. Kayıt yoksa tarayıcı dili kullanılır (`tr*` ise Türkçe, değilse İngilizce). `<html lang>` seçimi izler; tarih, saat ve sayılar `tr-TR`/`en-US` biçimindedir. Pasaport damgasındaki "GİRİŞ · ARRIVED" bilerek iki dilli kaldı. Dil tercihi yedeğe girmez, cihaza özgüdür. "Tüm verilerimi sil" artık `localStorage`'ı da temizler.
- **Ses:** dosya yok, her şey tarayıcıda üretilir.
  - Kabin uğultusu: Web Audio kahverengi gürültü → alçak geçiren filtre. Seviye ve filtre faza göre yumuşakça değişir: kalkışta en yüksek, seyirde orta, taksi sırasında en düşük.
  - Kemer işareti değişince tek tonlu ding çalar. Mod B'de irtifa 10.000 ft civarında oynayabildiği için en fazla dakikada bir.
  - Anonslar: iki tonlu ding-dong, ardından Web Speech. Dört anons var: biniş, seyir, alçalma, iniş; her biri uçuş başına bir kez. Biniş anonsu yalnızca gerçek binişte çalar, sayfa yenilenince tekrarlanmaz.
  - Ayar: `sound` (IndexedDB), varsayılan açık; 🔊 düğmesi ve M tuşuyla değişir. Yedek şeması değişmedi: ayar anahtarları `SETTING_KEYS`'ten gelir, eski yedekler geçerli kalır, `schemaVersion` 1.
  - Ses bağlamı biniş tıklamasında açılır (iOS bunu ister). Sayfa yenilenince ilk dokunuş ya da tuşla devam eder. Uğultu çalmıyorken pil için askıya alınır.
  - Seçili dilde konuşma sesi yoksa anons atlanır: yanlış dilde okunmaktansa sessiz kalmak daha iyi. Tarayıcı hiç ses listelemiyorsa seçim tarayıcıya bırakılır.
- **Bildirim düzeltmesi:** varış bildirimi önce service worker kaydından gönderilir (`showNotification`), çünkü Android Chrome `new Notification()` desteklemiyor. Service worker yoksa eski yol kullanılır.
- **Erişilebilirlik:** her ekran e2e akışlarının içinde axe ile (`@axe-core/playwright`, WCAG 2.1 A/AA) taranır. Taranan durumlar:
  - terminal: ilk açılış, sonuçsuz arama listesi, havalimanı seçili
  - kalkış tahtası; koltuk haritası açık biniş kartı
  - bekleme turundaki uçuş; varış; aktarma
  - seyir defterinin dört sekmesi
  - canlı liste, canlı uçuş, kota hatası

  Kontrol "soft" çalışır: tek koşuda tüm ekranların sorunlarını listeler. Bulunan ve düzeltilenler:
  - Biniş kartında %50–60 opaklıktaki yazıların kontrastı 4,1:1'di; %70 ile 5,7:1 oldu.
  - 3B görünüm `role="img"` iken içinde harita atıf bağlantıları vardı (nested-interactive). Rol `region` yapıldı.
  - Kalkış tahtası ve canlı liste satırlarının `aria-label`'ı görünen metni içermiyordu (WCAG 2.5.3): sesli komutla satırda yazanı söyleyen kullanıcı onu seçemezdi. Etiket kaldırıldı, satırın adı artık ekrandaki metni.
  - Havalimanı listesindeki "Sonuç yok" satırı, `listbox` içinde çıplak bir `<li>` idi. Devre dışı `option` yapıldı.

- **Klavye:** oklar kamerayı döndürür, + ve − yakınlaştırır; fare ve dokunmatik yörüngenin klavye karşılığı. Kısayollar `aria-keyshortcuts` ile duyurulur.
- **Hata düzeltmeleri:**
  - Havalimanı kutusu ilk arama sonucu gelmeden "Sonuç yok" diyordu; yavaş telefonda 935 KB'lık indeks yüklenirken birkaç saniye sürer. Artık cevap gelene kadar "Aranıyor…" yazar.
  - Mobilde atıfın katlanması haritanın `idle` olmasını bekliyordu; her karede hareket eden haritada bu gecikebiliyordu. Yerine düz 8 sn zamanlayıcı kondu.
- **Testler:**
  - Playwright `locale: 'tr-TR'`, çünkü arayüz tarayıcı dilini izler.
  - `i18n.e2e.ts`: dil değişir, sayfa yenilenince korunur; İngilizce tarayıcıda uygulama İngilizce açılır.
  - `cabin.e2e.ts`: anonslar sırayla ve doğru dilde gelir (`speechSynthesis` kaydedilir). M sesi kapatır, ayar yenilemeden sonra korunur.
  - Paralel WebGL testleri CPU'yu paylaştığı için `expect` zaman aşımı 10 sn yapıldı; 90 dakikalık mutlu yol `test.slow()` ile işaretlendi.

## 2026-12-09 · D20 · Performans ölçümü, kamera merkezi, yayın hazırlığı (M12)

- **Ölçüm paketi:** `npm run perf` (`apps/web/perf/`, ayrı Playwright config, tek worker, `vite preview` + gerçek CSP). Sonuçlar ve hedef tablosu `docs/REPORT.md`'de.
  - Yükleme: telefon profili, Slow 4G + 4× yavaş CPU; ilk açılış ve service worker'lı tekrar açılış.
  - FPS: masaüstü 1280×720 ve Pixel 7 öykünmesi. Sahneler apron, seyir ve yaklaşma; seyirde beş kamera. 30 fps sınırı kaldırılarak (`fps=240`) ölçülür ki pay görünsün.
  - Bellek: IST→JFK ×200 uzun uçuş ve arka arkaya 6 uçuş. CDP ile GC sonrası heap, DOM düğümü ve dinleyici sayısı. WebGL uyarısı olmamalı.
  - `e2e/budget.e2e.ts` her e2e koşusunda bütçeleri denetler: ana JS < 200 KB gzip, `airports.min.json` < 1,5 MB. CI'da da build'den sonra koşar; yalnızca `dist/`'i okuduğu için tarayıcı kurulumu gerekmez. `npm run analyze` paket haritasını (`rollup-plugin-visualizer`) üretir.
- **Bulunan: harita merkezi uçaktaydı.** Takip ve sinematik kamera haritanın merkezini uçağa koyuyordu; seyirde bu, 11 km yükseklikte zoom 19 demek. MapLibre karoları merkezin yüksekliğindeki bir düzleme yerleştirir; o düzlem kameranın hemen altında kalıyordu. Sonuçları:
  - Kamera aşağı bakınca (aşağı ok ×4 ya da sinematiğin ikinci çekimi, ~24. sn) karo sayısı patladı. Her yeni karo bütün karoları yeniden taradığı için (O(N²)) sekme dondu, sonra çöktü.
  - ×200'de heap 20 sn'de ~40 MB büyüdü (160 sn'de 28 → 306 MB).
  - Seyirde yer adları ve yollar eksik yüklendi.
- **Çözüm: `recenter` (`map/camera.ts`).** Her karede merkezi görüş ışını boyunca zemine doğru kaydırır. Görüntü değişmez, çünkü kamera aynı yerde kalır.
  - Sınırlar: en fazla 10 km (MapLibre'nin ufku görmeyen ışın için kullandığı değer) ve zoom ≥ 12,1. Zoom 12'nin altında globe küre olarak çizilir, uçak katmanı ise mercator'da çalışır.
  - Hesap MapLibre'nin mercator biriminde ve kendi dünya yarıçapıyla (6 371 008,8 m) yapılır. İlk sürüm metreyle çalışıyordu: 11 km irtifa yeni merkezin enleminde metreye çevrilince uçak ekranda ~13 m kaydı.
- **Yan etki: yakın düzlem.** MapLibre yakın kırpma düzlemini merkez uzaklığının ~1/75'ine koyar. Merkez 10 km'de olunca düzlem 133 m'ye çıktı; 110 m'deki uçak ve pencereden görünen kanat kırpıldı.
  - `pullNearPlane` three.js katmanının matrisinde yalnızca yakın düzlemi öne çeker, uzak düzlem aynı kalır. Her nokta için clip z = −A·w + B olduğundan A ve B matrisin iki satırından bulunur.
  - Düzlem uçak uzaklığının %10'una, en az 0,3 m'ye çekilir. Bu yalnızca harita uçağın tamamen ötesindeyken gerekir. O karelerde derinlik tamponu temizlenir ve uçak haritanın üstüne çizilir, çünkü derinlikler artık haritanınkiyle uyuşmaz. Yerde merkez zaten yakın; orada hiçbir şey değişmedi.
  - Pencere görünümünde kanat ilk kez görünüyor: önceki düzende de merkez 10 km'deydi ve kanat kırpılıyordu.
- **Sonuç:** aşağı bakan kamera ve sinematik 45 sn boyunca donmadan çalışıyor (`e2e/camera.e2e.ts`). Uzun uçuşta heap ~20 MB'ta sabit. Seyirde etiketler yükleniyor.
- **Diğer düzeltmeler:**
  - `map.remove()` custom katmanların `onRemove`'unu çağırmıyor. three.js renderer'ı ve dinleyicileri kalıyor, MapLibre'nin bilerek düşürdüğü bağlamı "Context Lost" diye raporluyordu. Uçuş başına 4 dinleyici birikiyordu. `destroy` artık önce uçak katmanını kaldırıyor. Kalan birikme uçuş başına 1 dinleyici ve 2 DOM düğümü; kaynağı bulunamadı (`REPORT.md`, bilinen sınırlar).
  - Gece binaları: 3B binalar gece beyaz parlıyordu. `setLight` rengi gün ışığıyla birlikte kararır.
  - Liberty'nin yol kalkanı katmanları her açılışta filtre uyarısı üretiyordu ve uçaktan okunmuyordu. Otobüs ve tren durağı simgeleri (`poi_transit`) kalkışta ve yaklaşmada zemini kaplıyordu. İkisi de iki haritadan çıkarıldı; havalimanlarının kendi katmanı var. Stil adresi ve katman süzgeci `map/style.ts`'de ortak.
  - Ufuk dikişi (D16'dan açık): gündüz seyirde ve 5.400 ft'te (arazi açık) büyütülmüş görüntülerde görülmedi. Ufuktaki koyu şerit denizdir.
  - adsbdb'ye yalnızca havayolu çağrı işaretleri sorulur (ICAO 3 harf + rakam, ör. THY4KZ). Tescil işaretleri (TCJRA) ve boş değerler her seferinde 404 dönüyordu.
- **Yayın hazırlığı:** `README.md` (TR + EN özet, kısayollar, komutlar, lisans tablosu), `docs/DEPLOY.md` (Netlify kurulumu, yayın sonrası kontrol listesi, kotalar, geri alma), `docs/REPORT.md` (ölçümler, bilinen sınırlar, yayın öncesi denetim).
- **Klavye kısayolları penceresi:** uçuş ekranında `?` tuşu ya da düğmesi kısayol listesini açar, `Esc` kapatır (dialog, odak kapatma düğmesinde).
- **Uçuş kontrolleri tıklamayı kaçırıyordu** (e2e, 800×450). İki neden:
  - `?debug=1` hız paneli, `?` düğmesiyle uzayan kontrol satırının sol ucunu ("Duraklat") örtüyordu. Panel satırın üstüne taşındı.
  - Kontroller 3 sn sonra solunca tıklanamaz olur (`pointer-events: none`). Onları uyandıran fare hareketi React'in sırasını bekliyordu. Ana iş parçacığı meşgulken (ör. kokpit kamerası) hareketin hemen ardından gelen tıklama haritaya düşüyordu. Uyandırma artık `flushSync` ile anında yapılıyor.
  - Fare kontrollerin üstünde dururken kontroller artık solmuyor. Eskiden imlecin altından kayboluyorlardı ve hareketsiz yapılan sonraki tıklama haritaya gidiyordu. Dokunmatikte davranış aynı: solmuş kontrole ilk dokunuş yalnızca onları gösterir.
  - Test: `session.e2e.ts` → "flight controls fade…". Koruma satırı kapatılınca kırmızıya döndüğü doğrulandı.
- **e2e kararlılığı:** tam koşuda her seferinde başka bir ilk yükleme adımı (arama işçisi, uçuş ekranı parçası) 10 sn'yi aşıyordu; testler tek başına geçiyordu. 16 çekirdekli makinede Playwright 8 tarayıcı açıyordu. Her biri bir WebGL uçuşu çiziyor ve tek süreçli önizleme sunucusundan 4,5 MB'lık service worker önbelleğini indiriyordu.
  - Zaman aşımlarını büyütmek yerine `workers: 4`. İki tam koşu 17/17 geçti, her biri ~1,6 dk.
  - Demo bağlantısı (`?demo=`) uçuşu kaydedip normal devam yolundan açıyor. Süresi geçmiş bir demo (seyir defteri testi) varış ekranına harita motorunu yüklemeden gidiyor; bu, uygulama kapalıyken biten gerçek bir uçuşun yolu.

## 2026-12-09 · D21 · Seyir defteri: gün serisi, günün özeti

- Seri, art arda odak yapılan **yerel takvim günleridir** (ısı haritası gibi uçuşun başladığı güne yazılır). Odak süresi 0 olan kayıtlar sayılmaz.
- Bugün henüz uçuş yoksa seri dünden sürer; ancak bir gün tamamen boş geçince sıfırlanır. Böylece sabah, günün ilk uçuşundan önce seri "0" görünmez.
- Gün numarası yerel tarihin UTC karşılığından hesaplanır. Yaz saati geçişindeki 23 ve 25 saatlik günler seriyi bozmaz.
- Isı haritasının başlığında gösterilir: "SERİ 3 GÜN (EN UZUN 4)". En uzun seri yalnızca güncelden büyükse yazılır; güncel seri 0 ise yalnızca "EN UZUN SERİ 4 GÜN" görünür. Hiç kayıt yoksa satır çıkmaz. Ayrı bir istatistik kartı eklenmedi; seri, günlük odağı gösteren ısı haritasının yanında anlamlı.
- Saf fonksiyon `streak(entries, now)` (`logbook/entry.ts`), 4 birim test (gece yarısı sınırı dahil).
- **Terminalde günün özeti:** seyir defteri düğmesinin yanında "Bugün 50 dk odak · 3 günlük seri". Bugün uçuş yoksa "Bugün henüz odak yok"; seri yalnızca 2 günden itibaren söylenir. Hiç kayıt yoksa satır çıkmaz, yeni kullanıcı boş bir sayaç görmez. `focusToday` da uçuşun başladığı yerel güne göre sayar (ısı haritası ve seriyle aynı).
- **"Benim dünyam" erişilebilirliği:** harita kabı `role="img"` idi, ama içindeki globe kaydırılıp yakınlaştırılabiliyor ve atıf bağlantıları içeriyor (axe `nested-interactive`). Artık uçuş ekranındaki gibi etiketli bir `region`. Hata M9'dan beri vardı. e2e, axe taramasını sekme açılır açılmaz, çoğu zaman harita yüklenmeden yapıyordu. Artık atıf bağlantılarının gelmesini bekliyor: düzeltmeden önce 3/3 kırmızı, sonra 3/3 yeşil.

## 2026-12-09 · D22 · Haritaların erişilebilirliği

- **Bulunan:** ana ekran ve aktarma ekranındaki arka plan haritası (Scenery) `aria-hidden` bir kabın içindeydi, ama MapLibre'nin atıf düğmesi ve üç bağlantısı odaklanabiliyordu. Tab ile ekran okuyucunun "yok" saydığı öğelere gidiliyordu. axe bunu yakalamadı. e2e taraması da haritanın stili yüklenmeden çalıştığı için bağlantılar o anda henüz yoktu.
- **Çözüm:**
  - Dekoratif olan yalnızca tuvaldir; `aria-hidden` artık tuvalin kabında. Atıflar (lisans gereği içerik) erişilebilir durumda.
  - Scenery `<main>`'in sonuna taşındı. Ekranda yeri değişmez (sabit konumlu, arkada), ama atıflar okuma ve Tab sırasında sona düşer.
  - MapLibre'nin kendi etiketleri ("Map", "Toggle attribution", "Map marker") Türkçe arayüzde İngilizce kalıyordu. Üç harita da `locale` ile arayüz dilinde açılıyor (`map/style.ts` → `mapLocale`).
- **Koruma:** `e2e/axe.ts` her taramada `aria-hidden` içinde görünür ve odaklanabilir öğe arar. Mutlu yol, ana ekranı globun atıfları yüklendikten sonra tarar. Düzeltmeden önce kırmızıydı (4 öğe), sonra yeşil.

## 2026-12-09 · D23 · Biten uçuşlar bellekte birikiyordu

- **Bulunan:** Arka arkaya uçuşlarda her uçuş 2 DOM düğümü ve 1 dinleyici bırakıyordu (REPORT'ta kaynağı bulunamamış bilinen sınırdı). Heap anlık görüntüsünde kopan harita tuvalinin tutma yolu izlendi (CDP, geçici prob). Neden: `loadPlaneModel` GLB'yi modül düzeyinde önbelleğe alır, her uçuş onu `clone()` ile kopyalar. Kopyalar geometriyi, malzemeyi ve dokuyu paylaşır. three.js'in her çizicisi çizdiği malzemeye bir `dispose` dinleyicisi ekler, `renderer.dispose()` bunu kaldırmaz. Böylece önbellekteki malzeme biten her uçuşun çizicisini tutuyordu, çizici de harita tuvalini ve WebGL bağlamının JS nesnelerini.
- **Çözüm:** Uçak katmanı kaldırılırken `releaseModel` modelin geometrisini, malzemesini ve dokusunu `dispose` eder. Önbellekteki veri yerinde kalır, sonraki uçuşun çizicisi onu yeniden yükler (her uçuşun zaten yeni bir WebGL bağlamı var). İkinci uçuşta model ve dokusu ilk uçuştakiyle aynı görünüyor (ekran görüntüleriyle karşılaştırıldı).
- **Ayrıca:** dar ekranda atıfı 8 sn sonra katlayan zamanlayıcı artık `destroy()`'da temizleniyor. V8'de aynı fonksiyondaki kapanışlar bağlamı paylaştığından zamanlayıcı, çalışana kadar haritayı da tutuyordu.
- **Sonuç:** kalkış tablosunda 6 uçuş boyunca 845 DOM düğümü ve 217 dinleyici, sabit. Önce 846 → 856 ve 217 → 222.
- **Koruma:** `perf/memory.perf.ts` ikinci uçuştan sonra düğüm ve dinleyici artışına izin vermez. `releaseModel` çağrısı kaldırılınca kırmızı (+8 düğüm), geri gelince yeşil.
- **Bilerek bırakılan:** haritası olmayan bir ekrana dönülünce (kalkış tablosu) MapLibre işçi havuzunu kapatır, yarıda kalan mesajları bir `Error` ile iptal eder. Bu hatanın yığın izi son haritayı yeni bir harita açılana kadar tutar (79 düğüm, ~3 MB). Birikmez. MapLibre'nin `prewarm()`'ı havuzu açık tutarak bunu önlüyor, ama uzun uçuşta heap'i yaklaşık 3 MB artırdı (varışta 17,0 yerine 20,4 MB). Kazanç olmadığı için uygulanmadı.

## 2026-12-09 · D24 · Telefonda arka plan haritasının atfı

- **Bulunan:** 360 px genişlikte ekran görüntüsüyle bakıldı. Ana ekrandaki arka plan haritasının atfı hep açık kalıyordu. MapLibre dar ekranda atfı açık başlatır ve ilk sürüklemede katlar; bu harita etkileşimsiz olduğu için hiç katlanmıyordu. Sayfanın en altındaki "Bugün … odak" satırı açık gri atıf kutusunun üstüne düşüp okunmuyordu. Uçuş haritası aynı nedenle atfı 8 sn sonra katlıyordu (M10).
- **Çözüm:** katlama `map/style.ts` → `foldCreditsLater`'a taşındı; uçuş haritası ve arka plan haritası (ana ekran, aktarma) birlikte kullanıyor. Atıf ilk 8 sn açık görünür, sonra (i) düğmesine katlanır, dokununca açılır.
- **Koruma:** `e2e/mobile.e2e.ts` telefonda ana ekranın atfının önce açık olduğunu, sonra katlandığını denetler. Düzeltmeden önce kırmızıydı (20 sn sonra hâlâ açık), sonra yeşil.

## 2026-12-09 · D25 · Telefonda uçuş ekranı bildirimleri

- **Bulunan:** 360 px'de Mod B uçuşunda "● CANLI · … tahmini varış" şeridi ekranın üstünde, ortadaydı. Telefonda sayaçla faz bilgisinin arasında yer olmadığından ikisinin de üstüne biniyor, ekranın tepesi okunmuyordu. Mod A'daki "Bekleme turundasınız" ve Mod B'deki mola bildirimi de rota çubuğunun üstüne düşüyordu (40 px).
- **Çözüm:** dar ekranda (`sm` altı) üçü de sayaç bloğunun altına iner, çentik payı (`safe-area-inset-top`) hesaba katılır. Geniş ekranda yerleri değişmedi (1024 px ekran görüntüsüyle bakıldı).
- **Koruma:** `e2e/mobile.e2e.ts` telefonda bekleme bildiriminin rota çubuğunun altında başladığını denetler. Eski konumla kırmızı (−40 px), düzeltmeyle yeşil.

## 2026-12-09 · D26 · Yan çevrilmiş telefonda uçuş atfı

- **Bulunan:** telefon yan çevrilince (ör. 780 × 360) ekran 640 px'den geniş olduğu için MapLibre atfın tam metnini gösterir. Uçuş haritasının beş kaynağı üç satıra sarıyor ve kontrol satırının altına giriyordu; atıf yarı okunur, düğmelerin arkası karışık görünüyordu. Masaüstünde iki satır ve çakışma yok.
- **Çözüm:** uçuş haritası yan çevrilmiş telefonda da (yükseklik ≤ 500 px ve dokunmatik ekran) kompakt atıf kullanır; mevcut 8 sn katlama (D24) burada da çalışır. İlk sürümde koşul yalnızca yükseklikti: 800 × 450'lik e2e penceresinde de devreye girdi, açık atıf kutusu yazıların arkasına düştü (axe kontrast hatası, 3 test kırmızı). Dokunmatik koşulu eklendi; masaüstü pencereleri eskisi gibi tam atıf gösterir. Harita açıldıktan sonra telefon döndürülürse ayar güncellenmez; atıf yine dokununca açılır.
- **Koruma:** `e2e/mobile.e2e.ts` Pixel 7 yan çevrilmiş boyutta atfın kompakt olduğunu ve katlandığını denetler. Düzeltmeden önce kırmızıydı (kompakt değil), sonra yeşil.

## 2026-12-09 · D27 · Kamerayı çevirince boş harita, atıf, kalite, önbellek

- **Bulunan:** seyirde kamera fareyle çevrilince yerde beyaz delikler görünüyordu (uydu yerine düz vektör harita). Ölçüm (1280×720, iki tam tur): ilk turda ~1.100 karo isteği, bunların 744'ü yarıda kesilmiş (`ERR_ABORTED`). MapLibre görüntüden çıkan karonun indirmesini iptal ediyor; kamera dönerken neredeyse hepsi çıkıyor, bu yüzden aynı karolar tekrar tekrar baştan isteniyor ve hiçbiri zamanında bitmiyordu. Bellekteki karo sayısını artırmak (`maxTileCacheSize` 500/600) fark etmedi.
- **Çözüm:** uydu karoları `keep://` protokolüyle (`src/map/keepTiles.ts`), arazi karoları kendi protokolünde iptal edilmeden indirilmeye devam eder. MapLibre geç gelen sonucu yok sayar, ama karo artık tarayıcı önbelleğindedir. Ölçüm: iptal 744 → 0; yavaş ağda (1,5 MB/sn, 150 ms) ikinci turda ağdan inen karo 93 → 52; tur ortası ekran görüntüsünde delikler kayboldu. Kaynak listesi ve CSP değişmedi (aynı adresler).
- **Kalıcı depolama:** service worker'ın karo önbellek sınırları büyütüldü (D18'deki değerlerin yerine): vektör 4.000, uydu 6.000, arazi 2.000, gece ışıkları 1.000 (en fazla ~0,5 GB; kota dolarsa yine temizlenir, 30 gün ömür). Terminalde "Harita önbelleğini temizle" düğmesi yalnızca `map-*` önbelleklerini siler, boşalan yeri söyler; uygulama kabuğu, uçuşlar ve seyir defteri kalır. Tarayıcının kendi HTTP önbelleği JS'ten silinemez, ona dokunmaz.
- **Atıf:** uçuşta atıf her ekranda (i) düğmesi; kalkışta açık görünür, 8 sn sonra katlanır, dokununca açılır. Tamamen kaldırılmadı: OpenStreetMap (ODbL) ve CC BY lisansları atfın erişilebilir olmasını şart koşuyor. Atıf şeridi kalkınca "Uçuşu bitir" düğmesinin arkası parlak zemin oldu; ek soluklaştırması (`opacity-80`) axe kontrast hatası verdi, kaldırıldı.
- **Kalite:** fareli cihazlarda kare sınırı 30 → 60 fps (kamera çevirmek akıcı); dokunmatik cihazlar pil ve ısı için 30'da kalır. Denenen ve alınmayan: uzak karolarda daha yüksek ayrıntı (`setSourceTileLodParams` 5/5 ve 4/8) karo sayısını 86'dan 234 ve 411'e çıkardı, ekran görüntüsünde fark güçlükle seçiliyor; daha çok karo, daha çok boş yer demek.
- **Koruma:** `e2e/maptiles.e2e.ts` masaüstünde uçuş atfının katlandığını, düğmenin yalnızca harita önbelleklerini sildiğini ve bir uçuşun gördüğü karoların (uydu, vektör, arazi) service worker önbelleğine yazıldığını denetler.

## 2026-12-09 · D28 · Grafik: seyirde rölyef, uçakta gökyüzü yansıması

- **Bulunan:** arazi 11.000 ft üstünde kapalı (D16, dikişler ve GPU yükü), bu yüzden seyirde dağlar düz bir fotoğraf gibi görünüyordu. Uçağın metal malzemeleri yansıtacak bir çevre bulamadığından düz ve plastik duruyordu.
- **Rölyef:** uydu görüntüsünün üstüne MapLibre `hillshade` katmanı. Kendi DEM kaynağı (aynı Terrarium karoları, en fazla z11: gölge düşük frekanslı, ayrıca arazi kaynağını paylaşmak MapLibre'ye aynı karoları iki boyutta yükletir). Işık yönü güneşin gerçek azimutu (5°'lik adımlar), şiddeti gündüzle orantılı; gece sıfır. Aydınlık yamaçların vurgusu %60 saydam: tam renk görüntüyü griye boğuyordu, %30'da rölyef kayboluyordu.
- **Yansıma:** uçak sahnesine gökyüzü degradesinden (zenit mavi, ufuk açık, yer kahverengi) PMREM ile çevre haritası; ilk karede kurulur (MapLibre GL durumunu yalnızca render çevresinde sıfırlıyor). Şiddet 0,05 + 0,3 × gündüz. İlk denemede (0,15 + 0,85) boya rengi soldu, düşürüldü.
- **Bedel (FPS ölçüm paketi, sınırsız):** seyirde %10–15 (masaüstü takip 57 → 49, telefon öykünmesi 77 → 69); her sahne 30 fps'nin üstünde. Yeni bir veri kaynağı yok (aynı Terrarium adresi, CSP aynı).
- **Denenip alınmayan:** yerde (taksi) görüntü bulanık: EOX Sentinel-2 en fazla z14 (~10 m/piksel), kamera z18'de. Daha keskin ücretsiz ve anahtarsız küresel uydu görüntüsü yok; uzak karolar için daha yüksek ayrıntı ise D27'de ölçüldü ve alınmadı.

## 2026-12-09 · D29 · Bulutlar günün saatine göre renk alır

- **Bulunan:** D28'i gece ve gün batımında kontrol ederken: bulutlar ışıksız malzemeyle çizildiği için gece de bembeyaz parlıyordu, karanlık haritanın üstünde en göze batan şey onlardı.
- **Çözüm:** `lightingFor` artık bir bulut rengi de veriyor: gündüz beyaz, gün batımında sıcak (şeftali), gece ay ışığı gri-mavisi (`#2a3142`). Bulut malzemesi her karede bununla çarpılır; alt yüzlerin daha gri tonu korunur.
- **Koruma:** `lighting.test.ts` öğlen beyaz, gece koyu bulut rengini denetler. Gece ve gün batımı ekran görüntüleriyle bakıldı.

## 2026-12-09 · D30 · Kokpit kamerasında sade zemin

- **Bulunan:** kameralar seyirde tek tek ekran görüntüsüyle gezildi. Kokpitten (FL360, kamera aşağı ve ileri bakıyor) MapLibre yakın zemini perspektifle büyütüyor: 3 px'lik rota çizgisi burnun altında geniş mavi bir şerit, yollar sarı kurdeleler, köy adları dev yazılar oluyordu.
- **Çözüm:** kokpit kamerasında kalan rota çizgisi gizlenir (ilerlemeyi rota çubuğu zaten gösteriyor). Yerden 6.000 ft yukarıda yollar, yol adları, köy ve mahalle adları ile il sınırları da gizlenir; ilçe/şehir adları ve ülke sınırları kalır. Alçakta (yaklaşma, taksi) hepsi görünür. Diğer kameralar değişmedi.
- **Koruma yok (görsel):** ekran görüntüsüyle karşılaştırıldı (önce/sonra).

## 2026-12-09 · D31 · Seyirde iz bulutu (contrail)

- **Ne:** 25.000 ft üstünde motorların arkasında iki buhar izi (`src/map/contrails.ts`); 29.000 ft'te tam görünür, altında yok. Her iz uçağın çerçevesinde 700 m'lik, arkaya doğru genişleyen (0,8 → 6 m) açık bir tüp: kuyruğun hemen arkasında 25 m'de belirir, sonra yavaşça söner. Rengi bulutlarınki (D29): gündüz beyaz, gün batımında sıcak, gece ay ışığında soluk.
- **Görünüş:** düz tüp sert kenarlı iki gri ray gibi görünüyordu. Özel shader, yüzeyin kameraya dönük olmadığı yerde saydamlaşır; yalnızca kamera yönünün ize dik bileşeni hesaba katılır, yoksa arkadan bakınca (izin boyunca) iz kayboluyordu. Yan, arka ve gece ekran görüntüleriyle bakıldı.
- **Bedel:** aynı build'de iz açık/kapalı, sırayla üçer ölçüm (seyir, takip, sınırsız fps): açık 39/39/39, kapalı 40/36/37 → ölçülebilir fark yok. Not: bu oturumda laptop ısınıp yavaşladı (izsiz sahneler de 43 → 29'a düştü); REPORT'taki FPS tablosu D28 ölçümünde kaldı.
- **Koruma:** `contrails.test.ts` (opaklık profili ve irtifa eşiği).

## 2026-12-09 · D32 · Kamera dönerken haritadan uyduya geçen yerler

- **Bulunan (kullanıcı bildirdi):** kamera çevrilince bazı bölgeler önce açık renkli vektör harita olarak görünüp sonra uyduya dönüyordu. D27 aynı karonun tekrar tekrar indirilmesini çözmüştü; ama ilk kez görülen bölgede keskin uydu karosu gelene kadar altında yalnızca vektör harita var. Yavaş ağda (800 kB/sn, 200 ms) hızlı bir dönüşün ortasında ekranın çoğu haritaydı.
- **Çözüm:** keskin uydu katmanının altında aynı EOX görüntüsünün en fazla z7'lik ikinci bir kopyası (`satellite-base`). z7 karosu ~300 km kapsar: seyirde birkaç karo her yönü örter ve kalkışta iner (seyirde +7 küçük karo). Keskin karo yüklenene kadar bulanık uydu görünür, harita hiç görünmez. Yerde keskin katman kasıtlı olarak yarı saydam (pist ve taksi çizgileri görünsün); bulanık kopya oradaki görüntüyü bozmasın diye ~600 m'nin altında saydamdır, üstünde tam. Harita modunda ikisi birlikte gizlenir, gece ikisi birlikte kararır.
- **İlk denemede hata:** katman eklendiği hâlde hiç görünmedi. Uydu opaklığı yalnızca değişince yazılıyordu ve başlangıç değeri 1'di; seyirde opaklık hep 1 olduğu için yeni katmanın opaklığı hiç ayarlanmadı (0'da kaldı). Başlangıç artık "henüz yazılmadı" (NaN): ilk karede her yükseklikte yazılır.
- **Doğrulama:** yavaş ağda aynı hızlı dönüşün ekran görüntüleri önce/sonra (önce: ekranın çoğu harita; sonra: bulanık uydu, yalnızca en uzak ufukta kısa bir şerit). Hızlı ağda seyir ve apron görüntüsü değişmedi.
- **Kalan:** çok yavaş ağda en uzak ufukta kısa süre harita şeridi görünebilir; z7 karoları da oraya henüz inmemiştir.
