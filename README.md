# SkyFocus

Pomodoro'yu gerçek dünya uçuşlarına dönüştüren odaklanma uygulaması. Uçuş süresi = odak süresi; mola = aktarma.

> Geliştirme aşamasında. Plan: [docs/PLAN.md](docs/PLAN.md)

## Lokal çalıştırma

```sh
npm install
npm run dev
```

Kontroller: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`.

Uçtan uca testler (Playwright, yerelde; ilk seferde `npx playwright install chromium`): `npm run test:e2e`.

Canlı mod (Mod B) yerelde de çalışır: `npm run dev`/`preview`, `netlify/functions/adsb.ts`'i aynı yoldan (`/.netlify/functions/adsb`) sunar; gerçek adsb.lol'a gider (500 istek/gün/IP).

Uçuş ekranı kısayolları: `Space` duraklat (Mod B: mola), `C` kamera modu (takip/pencere/kokpit/sinematik/harita), `V` uydu/harita, `H` arayüzü gizle, `F` tam ekran.

Veriler yalnızca tarayıcında (IndexedDB) durur. Terminaldeki **Seyir defteri** ekranından istatistiklere, "Benim dünyam" haritasına ve pasaporta bakabilir; **Veri** sekmesinden JSON yedek alıp başka cihaza yükleyebilir (birleştir/değiştir) ya da tüm verilerini silebilirsin.

Geliştirici bağlantısı: `/?debug=1&demo=AYT-IST&t=2000` uçuşu doğrudan seyir anından başlatır; sol altta hız çarpanı (×1–×200) ve FPS.

## Veri kaynakları

Bkz. [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md).

## Lisans

MIT
