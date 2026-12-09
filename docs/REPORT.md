# Performans ve yayın öncesi rapor

Sürüm 0.12.0 · ölçüm tarihi 2026-12-09. Ölçümler `npm run perf` ile tekrarlanır (Playwright, `apps/web/perf/`). Her test sonucunu `PERF <ad> <json>` satırı olarak yazar.

## Özet

Özgün spec'in sayısal hedefleri (§8) repoda yok. Aşağıdaki hedefler `PLAN.md` ve `DECISIONS.md`'den, yükleme için Core Web Vitals'ın "iyi" eşiğinden alındı.

| Hedef                                                                               | Kaynak                 | Ölçülen                                              | Durum |
| ----------------------------------------------------------------------------------- | ---------------------- | ---------------------------------------------------- | ----- |
| Ana JS < 200 KB gzip                                                                | PLAN, lazy-load sınırı | 157,6 KB                                             | ✅    |
| `airports.min.json` < 1,5 MB                                                        | D9                     | 914 KB (353 KB gzip)                                 | ✅    |
| İlk açılış LCP ≤ 2,5 sn (yavaş 4G, 4× yavaş CPU, telefon ekranı)                    | Core Web Vitals        | 1,47 sn                                              | ✅    |
| Tekrar açılış ağsız (service worker)                                                | D18                    | hazır 0,37 sn, 0 KB ağ                               | ✅    |
| Uçuş ekranı ≥ 30 fps (uygulamanın varsayılan sınırı), laptop iGPU                   | PLAN M1/M12            | ortalama 37–54 (masaüstü), 53–85 (telefon öykünmesi) | ✅    |
| Uzun uçuşta heap büyümesi < 20 MB                                                   | M12                    | 17,9 → 20,3 MB (160 sn, ×200)                        | ✅    |
| 6 uçuş arka arkaya: heap < 15 MB büyür, düğüm ve dinleyici sabit, WebGL uyarısı yok | M12, D23               | +2,0 MB; 850 düğüm, 217 dinleyici sabit; uyarı yok   | ✅    |
| Telefon FPS'i                                                                       | PLAN, risk 4           | ölçülmedi (aşağıdaki tablo)                          | ⏳    |

## Ortam

- Laptop: Intel Core i7-13620H, Intel UHD Graphics (tümleşik GPU), Windows 11.
- Tarayıcı: Playwright Chromium 159, GPU açık (`--enable-gpu --ignore-gpu-blocklist`), `vite preview` üzerinden gerçek CSP ile.
- "Telefon" profili: Pixel 7 öykünmesi (412×915, DPR 2.625, dokunmatik). Bu laptopun GPU'su ile çizer; gerçek telefon hızını göstermez, yalnızca ekran boyutu ve piksel sayısının etkisini gösterir.

## Yükleme

Telefon profili, Chrome DevTools'un "Slow 4G" ayarı (150 ms RTT, 1,6 Mbps indirme) ve 4× yavaşlatılmış CPU. "Hazır" = havalimanı kutusunun yazılabilir olduğu an.

| Açılış                  | Hazır   | FCP     | LCP     | Ağdan inen |
| ----------------------- | ------- | ------- | ------- | ---------- |
| İlk (boş önbellek)      | 1,76 sn | 1,47 sn | 1,47 sn | 169 KB     |
| Tekrar (service worker) | 0,37 sn | 0,20 sn | 0,20 sn | 0 KB       |

Service worker'ın bütün uygulamayı önbelleğe alması kısıtlamasız bağlantıda ~1 sn sürdü.

İlk açılışta yalnızca terminal ekranı iner. Harita motoru, three.js ve uçuş ekranı ayrı parçalardır; biniş anında yüklenir. Service worker ilk açılıştan sonra bütün uygulamayı (34 dosya, 4,5 MB) arka planda önbelleğe alır. Tekrar açılış ağa hiç gitmez.

## FPS

`?debug=1&demo=AYT-IST&t=<sn>&fps=240`: uçuş belirtilen saniyeden başlar, 30 fps sınırı kaldırılır. Her sahne 4 sn ısındıktan sonra 6 sn ölçülür. FPS, MapLibre'nin çizdiği kare sayısıdır.

Ortalama / en düşük (1 sn'lik örnekler). Önceki sütun, kamera düzeltmesinden (D20) önceki ilk ölçüm.

| Sahne              | Kamera    | Masaüstü 1280×720 | önce    | Telefon öykünmesi | önce    |
| ------------------ | --------- | ----------------- | ------- | ----------------- | ------- |
| Apron (AYT, taksi) | takip     | 43 / 41           | 44 / 40 | 53 / 50           | 52 / 49 |
| Seyir (FL360)      | takip     | 49 / 37           | 38 / 34 | 69 / 64           | 53 / 42 |
| Seyir              | pencere   | 54 / 48           | 38 / 32 | 85 / 75           | 65 / 58 |
| Seyir              | kokpit    | 42 / 40           | 49 / 47 | 56 / 52           | 73 / 66 |
| Seyir              | sinematik | 37 / 19           | donma   | 63 / 35           | donma   |
| Seyir              | harita    | 48 / 46           | —       | 57 / 55           | —       |
| Yaklaşma (IST)     | takip     | 47 / 33           | —       | 74 / 68           | —       |

- D28 (rölyef gölgesi + uçağa gökyüzü yansıması) sonrası yeniden ölçüldü; tablo güncel değerler. Bedeli seyirde %10–15 (takip 57 → 49, telefon öykünmesi 77 → 69); her sahne 30 fps sınırının üstünde kalıyor.
- Seyirde takip ve pencere kamerası düzeltmeden sonra %40–60 hızlandı: harita artık uçağın altındaki hayali bir düzlem için gereksiz ayrıntılı karo yüklemiyor.
- Kokpitte biraz düştü. Aynı düzeltme kokpitten görünen ufka doğru, eskiden eksik kalan karoları yüklüyor.
- Sinematikte en düşük değer (21) tek bir saniyelik örnek; çekim değişirken yeni karolar yüklenir. Sinematik önceden ~24. saniyede sekmeyi donduruyordu.
- Telefon öykünmesi masaüstünden hızlı görünüyor, oysa daha çok piksel çiziyor (piksel oranı 2'de sınırlı: 1,5 MP, masaüstünde 0,9 MP). Fark dikey ekrandan geliyor: yatay görüş açısı dar olduğu için daha az karo ve bina çiziliyor. Gerçek telefonun GPU'su bu laptopunkinden yavaştır; asıl telefon değeri aşağıdaki tabloya yazılacak.

Uygulama dokunmatik cihazlarda 30, fareli cihazlarda 60 fps ile sınırlıdır (D27). Tablo sınırsız hızı gösteriyor, yani 30'un üstündeki her değer o sahnede pay kaldığını gösterir.

## Bellek

Chrome DevTools Protocol ile her örnekten önce çöp toplama yapılır, sonra JS heap, DOM düğümü ve olay dinleyicisi sayılır.

**Uzun uçuş:** IST → JFK, ×200 hızda (gerçek 1 sn = uçuşta 200 sn; 3 dakikada uçuşun ~10 saati). 20 sn arayla:

| sn        | 20   | 40   | 60   | 80   | 100  | 120  | 140  | 160  | 180 (varış) |
| --------- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ----------- |
| Heap (MB) | 17,9 | 20,2 | 21,6 | 20,6 | 19,0 | 19,5 | 19,7 | 20,3 | 16,6        |

DOM düğümü 146'da sabit kaldı. Konsolda WebGL uyarısı yok. Düzeltmeden önce aynı test 160 sn'de 28 → 306 MB'a çıkıyordu (D20).

**Arka arkaya 6 uçuş:** İstanbul'dan biniş → 4 sn uçuş → "Uçuşu bitir" → kalkış tablosu, 6 kez. Her dönüşten sonra:

| Uçuş       | 1    | 2    | 3    | 4    | 5    | 6    |
| ---------- | ---- | ---- | ---- | ---- | ---- | ---- |
| Heap (MB)  | 14,4 | 15,1 | 15,8 | 16,1 | 16,3 | 16,4 |
| DOM düğümü | 850  | 850  | 850  | 850  | 850  | 850  |
| Dinleyici  | 217  | 217  | 217  | 217  | 217  | 217  |

Heap artışı her uçuşta azalıyor (önbellekler doluyor). Biten uçuşlardan geriye bir şey birikmiyor: DOM düğümü ve dinleyici sayısı sabit, test bunu her koşuda denetler. İlk ölçümde uçuş başına 2 düğüm ve 1 dinleyici kalıyordu (846 → 856, 217 → 222; D23).

## Paket içeriği

`npm run analyze` → `apps/web/stats.html` (treemap). Üretim build'i, gzip:

| Parça                                       | Ne zaman iner       | Ham     | gzip     |
| ------------------------------------------- | ------------------- | ------- | -------- |
| `index` (React, terminal, Dexie, zod, i18n) | ilk açılış          | 499 KB  | 157,6 KB |
| `index.css`                                 | ilk açılış          | 34 KB   | 6,9 KB   |
| `maplibre-gl` + CSS                         | biniş               | 1126 KB | 298,2 KB |
| `maplibre-gl` worker                        | biniş (ayrı thread) | 543 KB  | 156,5 KB |
| `FlightView` (three.js, uçuş ekranı)        | biniş               | 666 KB  | 171,6 KB |
| `search.worker` (havalimanı arama)          | ilk arama           | 34 KB   | 13,1 KB  |
| Seyir defteri, dünya haritası, sahne        | açılınca            | 14 KB   | 5,6 KB   |
| `airports.min.json`                         | ilk arama           | 914 KB  | 352,8 KB |
| Uçak modelleri (3 × glb)                    | biniş               | 611 KB  | —        |

KB = 1024 bayt, `e2e/budget.e2e.ts` ile aynı. Toplam `dist/` 4,7 MB; service worker bunun 4,5 MB'ını (34 dosya) önbelleğe alır.

## M12'de bulunan ve düzeltilen sorunlar

Ölçüm paketi ilk koşusunda aşağıdakileri buldu. Hepsi düzeltildi; ayrıntı D20'de.

| Sorun                                 | Belirti                                                                                                 | Neden                                                                                                                | Düzeltme                                                                                                                     |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Aşağı bakan kamerada donma            | Seyirde aşağı ok ×4 ya da sinematik kameranın ikinci çekiminde (~24. sn) sekme donuyor, sonra çöküyordu | Harita merkezi uçaktaydı (11 km yukarıda); MapLibre karoları merkezin yüksekliğine dizdiği için binlerce karo istedi | Merkez görüş ışını boyunca zemine taşınır (`recenter`); regresyon testi `e2e/camera.e2e.ts` (düzeltme geri alınınca kırmızı) |
| Uzun uçuşta bellek                    | ×200'de heap 160 sn'de 28 → 306 MB                                                                      | Aynı neden: sürekli değişen, gereksiz yüksek zoom'lu karolar                                                         | Aynı düzeltme; heap ~20 MB'ta sabit                                                                                          |
| Seyirde eksik harita                  | Yer adları ve yollar seyirde yüklenmiyordu                                                              | Aynı neden                                                                                                           | Aynı düzeltme                                                                                                                |
| Kırpılan uçak                         | Merkez uzaklaşınca MapLibre'nin yakın düzlemi 133 m'ye çıktı; uçak ve pencereden kanat kayboldu         | MapLibre yakın düzlemi merkez uzaklığına göre koyar                                                                  | `pullNearPlane` uçak katmanının yakın düzlemini öne çeker; kanat pencereden ilk kez görünüyor                                |
| Uçak 13 m kayık                       | Seyirde uçak kadrajın altına düştü                                                                      | 11 km irtifa farklı enlemde metreye çevriliyordu                                                                     | `recenter` MapLibre'nin mercator biriminde hesaplar                                                                          |
| "Context Lost" ve dinleyici birikmesi | Her uçuş sonunda konsolda WebGL uyarısı, uçuş başına +4 dinleyici                                       | `map.remove()` custom katmanın `onRemove`'unu çağırmıyor                                                             | Harita silinmeden önce uçak katmanı kaldırılır                                                                               |
| Gece binaları                         | 3B binalar gece açık gri parlıyordu                                                                     | Işık rengi sabitti                                                                                                   | `setLight` rengi gün ışığıyla kararır                                                                                        |
| Konsol gürültüsü                      | Her açılışta yol kalkanı filtre uyarıları; özel tescilli uçaklar için adsbdb 404'leri                   | Liberty stili; çağrı işareti süzgeci fazla genişti                                                                   | Kalkan katmanları çıkarıldı; adsbdb'ye yalnızca havayolu çağrı işaretleri sorulur                                            |
| Durak simgeleri                       | Kalkışta zemin otobüs durağı simgeleriyle doluydu                                                       | Liberty'nin `poi_transit` katmanı                                                                                    | Katman çıkarıldı                                                                                                             |

## Bilinen sınırlar

- **Telefon ölçümü yok.** Bu ortamda gerçek telefon yok; aşağıdaki tablo yayından sonra doldurulacak.
- **Mod B kotası:** adsb.lol anahtarsız erişimde IP başına günde 500 istek. Vekil fonksiyon tek IP'den çıktığı için kota tüm kullanıcılara ortaktır (`DEPLOY.md`, D15). Kota dolunca Mod B nedenini söyler, Mod A etkilenmez.
- **Uydu görüntüsü yalnızca ticari olmayan kullanım içindir** (EOxCloudless 2024, CC BY-NC-SA 4.0). Uygulama ticari bir ürüne dönüşürse bu katman değiştirilmelidir.
- **iOS:** sessiz modda (yan anahtar) Web Audio çalmaz; kabin sesi ancak sessiz mod kapalıyken duyulur. Ana ekrana eklenen PWA'da bildirimler iOS 16.4+ ister.
- **Uçuş sesleri ve anonslar** tarayıcının sentezleyicisine bağlıdır; Türkçe ses yüklü değilse tarayıcı başka bir sesle okur.
- **Haritasız ekranda son harita:** kalkış tablosuna dönülünce son uçuşun haritası yeni bir harita açılana kadar bellekte kalır (~3 MB, birikmez). Nedeni MapLibre'nin işçi iptali; önleyen ayar uçuş sırasında daha çok bellek harcadığı için kullanılmadı (D23).

## Gerçek cihaz ölçümü

Yayından sonra telefonda `https://<site>/?debug=1&demo=AYT-IST&t=2000` açılır. Sol alttaki FPS değeri birkaç saniye izlenir, `C` ile kamera değiştirilir. Bu sayfa varsayılan 30 fps sınırıyla çalışır, yani 30 tavandır.

| Cihaz                 | Tarayıcı | Seyir, takip | Seyir, pencere | Yerde (t=30) | Not |
| --------------------- | -------- | ------------ | -------------- | ------------ | --- |
| Samsung Galaxy S24 FE | Chrome   |              |                |              |     |

## Yayın öncesi denetim

2026-12-09'da yapıldı. Repo herkese açılmadan önce tekrar çalıştırılmalı.

| Konu                                 | Sonuç                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Git geçmişinde sır                   | Yok. `git log -p --all` içinde API anahtarı, parola, özel anahtar ya da token kalıbı bulunmadı. Uygulama hiçbir anahtar kullanmıyor (D1).                                                                                                                                                                                             |
| Takip edilen dosyalarda kişisel veri | Yok. `LICENSE` sahibi "SkyFocus contributors". Yerel çalışma notları `.gitignore`'da.                                                                                                                                                                                                                                                 |
| Commit yazarı                        | Commit'ler geliştiricinin git adı ve e-postasıyla atıldı; repo açılınca bunlar herkese görünür. Gizlenmesi istenirse GitHub'ın `noreply` adresiyle geçmiş yeniden yazılmalı (force push). Karar repo sahibinin.                                                                                                                       |
| Bağımlılık güvenliği                 | `npm audit --omit=dev`: üretim bağımlılıklarında 0 açık. Geliştirme araçlarında 4 orta seviye: `vite-plugin-pwa` → `workbox-build` → `glob`/`minimatch`. Bunlar yalnızca build sırasında service worker dosyasını üretirken çalışır, kullanıcıya gitmez. npm'in önerdiği "düzeltme" `vite-plugin-pwa`'yı 1.x'e düşürmek; uygulanmadı. |
| Lisanslar                            | Kod MIT. Uçak modelleri CC BY 4.0 (atıf haritada ve `public/models/LICENSE.txt`'te). Uydu görüntüsü CC BY-NC-SA 4.0, yalnızca ticari olmayan kullanım. Harita verisi ODbL. Fontlar OFL 1.1. Ayrıntı: `README.md`, `docs/DATA_SOURCES.md`.                                                                                             |
| Dış kaynaklar ve CSP                 | Her alan adı `docs/DATA_SOURCES.md`'de ve `netlify.toml`'daki CSP'de; testler `vite preview` üzerinden aynı CSP ile çalışır.                                                                                                                                                                                                          |
| Kullanıcı verisi                     | Hesap, analitik ya da izleme yok. Uçuşlar, ayarlar ve seyir defteri yalnızca tarayıcıda (IndexedDB). Mod B'de dışarı yalnızca şunlar gider: vekile harita alanı ya da uçağın hex kodu, adsbdb'ye uçuşun çağrı işareti.                                                                                                                |
