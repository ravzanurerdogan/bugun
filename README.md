# Bugün

**Boş başlar, sen yazdıkça senin sayfan olur.** Ne görmek istediğini kendi cümlenle yazarsın, yapay zekâ bir kutu önerir, "Saklayayım mı?" diye sorar. Evet dersen kutu sayfana sabitlenir.

- **Canlı site:** https://ravzanurerdogan.github.io/bugun/ (aynısı: https://bugun-ctsm.vercel.app)
- **Demo videosu:** https://youtu.be/86T5-s78kkY

| Boş tuval | Dolu tuval |
|---|---|
| ![Boş tuval](docs/bos-tuval.png) | ![Dolu tuval](docs/dolu-tuval.png) |
| **"Saklayayım mı?"** | **Aynı kod, başka müşteri: bir kafe** |
| ![Onay](docs/onay.png) | ![Kafe tuvali](docs/ikinci-musteri.png) |

## Fikir: müşteri nerede, ne değişiyor?

Müşteri, sayfayı kullanan kişidir. Uygulamada hazır bir "öğrenci sayfası" ya da "kafe sayfası" yoktur; ikisi de aynı boş tuvalle başlar ve kendi cümleleriyle bambaşka iki ürüne ulaşır. Eskiden analiz, tasarım ve sürüm bekleyen istek, burada saniyeler içinde kutuya dönüşür ve yine bir cümleyle değişir.

Tuval yalnızca komut değil, **durum** da anlar:

- "Kötü hissettiğimde bana şunu göster: …" yazılan söz bir zarfa girer. Zarf, "Bugün kötü hissediyorum" yazılan gün açılır.
- "Bugün kitap okudum" alışkanlığı, "Bugün telefonu 3 saat kullandım" telefon hedefini günceller.
- Doğum günü bir kez yazılır, her yıl o gün öne çıkar.

## Mimari

```mermaid
flowchart LR
  A[Cümle ya da ses] --> B{Karar motoru}
  B -->|sunucudaki anahtar| C[api/intent, Gemini]
  B -->|kullanıcının anahtarı| D[Gemini]
  B -->|anahtar yok ya da hata| E[Yerel kurallar]
  C --> F[Şema doğrulama]
  D --> F
  E --> F
  F -->|geçersiz| G[Anlaşılır hata mesajı]
  F -->|geçerli| H[Önizleme: Saklayayım mı?]
  H -->|Evet| I[(localStorage)]
  H -->|Hayır| J[Kaybolur]
```

**Karar ver, kod üretme.** Model HTML ya da JavaScript yazmaz. `js/schema.js` içindeki 12 türlük katalogdan seçim yapar ve alanları doldurur; kutuyu `js/widgets.js` içindeki elle yazılmış bileşenler çizer. Önce küçük biçim farkları toparlanır, sonra şema denetlenir; bilinmeyen tür, geçersiz tarih ya da `javascript:` bağlantısı içeren çıktı reddedilir.

| Dosya | Görevi |
|---|---|
| `js/schema.js` | Katalog, doğrulayıcı ve modele verilen JSON şeması |
| `js/prompt.js`, `js/gemini.js` | Sabit istek, Gemini çağrısı (`temperature: 0`, sabit `seed` ve modeller), yanıtı toparlama |
| `js/engine.js` | Motor seçimi, zaman aşımı, hata mesajları |
| `js/localEngine.js` | Türkçe kurallarla çalışan yedek motor |
| `js/widgets.js`, `js/app.js` | Bileşenler; tuval, onay ve düzenleme akışı |
| `js/store.js` | PIN'li yerel oturum, kullanıcı başına kayıt |
| `api/intent.js`, `api/news.js` | Vercel fonksiyonları: anahtarı gizleyen vekil ve haber başlıkları |

**Teknolojiler:** Derleme adımı olmayan HTML, CSS ve JavaScript modülleri; gridstack.js; Gemini API; Vercel Functions; Open-Meteo; Web Speech API; Node test runner ve Playwright.

## Zorunlu özellikler

| | Nasıl karşılandı | Test |
|---|---|---|
| Z1 | Ad ve PIN ile yerel oturum, PIN PBKDF2 ile özetlenir | `canvas.spec.js` |
| Z2 | İlk girişte kutu yok | `canvas.spec.js` |
| Z3 | Yazı ya da ses (destekleyen tarayıcıda) ile kutu | `golden.test.js` |
| Z4 | Kesik çizgili önizleme, Evet / Hayır | `canvas.spec.js` |
| Z5 | Sürükle, köşeden boyutlandır; klavyede ok ve Shift+ok | `canvas.spec.js` |
| Z6 | Yazarak iyileştir ya da sil, silmeyi geri al | `canvas.spec.js` |
| Z7 | localStorage; konum, boyut ve içerik | `canvas.spec.js` |
| Z8 | GitHub Pages ve Vercel | canlı link |
| Z9 | Zaman aşımı, kota, bozuk çıktı, kopan bağlantı ve bozuk kayıt | `errors.spec.js` |

## Kurulum

Node 22 ya da üstü gerekir.

```bash
npm install
npm start            # http://localhost:3000
```

Yapay zekâyı yerelde açmak için `GEMINI_API_KEY=... npm start` kullan ya da anahtarı sitedeki **Ayarlar** bölümüne gir. Anahtar yoksa uygulama yedek kurallarla çalışır ve bunu Ayarlar'da söyler.

**GitHub Pages:** **Settings > Pages** altında `main` dalını ve `/ (root)` klasörünü seç. Pages sunucu kodu çalıştıramadığı için bu kopya yapay zekâ ve haber isteklerini Vercel'deki fonksiyonlara gönderir (`js/config.js`). Vercel'e ulaşılamayan ağlarda sayfa yedek kurallarla ya da Ayarlar'a girilen anahtarla çalışmayı sürdürür.

**Vercel:** Repoyu içe aktar (Framework: Other), **Settings > Environment Variables** altında `GEMINI_API_KEY` ekle, yeniden yayınla. Anahtar repoda ve tarayıcıya giden kodda yer almaz.

## Testler

```bash
npm test                             # şema, tarih, sunucu ve golden set
npx playwright install chromium
npm run test:e2e                     # uçtan uca ve ekran görüntüsü
GEMINI_API_KEY=... npm run golden:live   # golden set, gerçek modelle
```

| Test | Sonuç |
|---|---|
| Birim testleri (22 golden niyet dahil, yedek motorla) | 42/42 |
| Uçtan uca ve ekran görüntüsü (Playwright) | 20/20 |
| Golden set, gerçek Gemini ile | 22/22 |

Gerçek Gemini denemesi 24 Aralık 2026'da yayındaki `api/intent` üzerinden yapıldı; yanıtların ortancası yaklaşık 1,5 saniyeydi. İlk turda sonuç 21/22 idi: "Bugün telefonu 3 saat kullandım" cümlesinde model saati dakikaya çevirmeyi atlıyordu. İsteğe örnek eklendi ve model yine atlarsa sürenin kullanıcının cümlesinden hesaplanması sağlandı. Bu cümleler geliştirme sırasında kullanıldığı ve birkaçı modele verilen örneklere çok benzediği için sonuç, hiç görülmemiş cümlelerdeki başarıyı olduğundan yüksek gösterebilir.

Uçtan uca testlerde yapay zekâ, hava ve haber yanıtları sahtedir; böylece sonuç ağa bağlı kalmaz. Ekran görüntüsü testi Linux'ta üretilen görüntülerle karşılaştırır.

## Maliyet

Site `gemini-3.5-flash-lite` modelini kullanır, gerekirse `gemini-3.5-flash` modeline geçer; ikisi de canlı sitede denendi. Bir istek yaklaşık 2.200 girdi ve 150 çıktı token'ı tutar (karakter sayısından tahmin). Ücretli katmanda, pahalı olan yedek modelin milyon token başına 1,50 / 9,00 dolarlık fiyatıyla bile sorgu başına **yaklaşık 0,005 dolar** eder. Modelin düşünme token'ları bu tahminin dışındadır.

## Sınırlar

- Kayıtlar tarayıcıda durur, cihazlar arasında taşınmaz. PIN, aynı tarayıcıyı paylaşan kişileri ayırır; sunucu taraflı bir güvenlik önlemi değildir.
- Tarayıcı telefonun ekran süresini okuyamaz, süreyi kullanıcı yazar.
- Yazılan istek ve kutuların içeriği Gemini'ye gönderilir. Kapalı mektupların metni gönderilmez; yalnızca mektup yazılırken ya da düzenlenirken gider.
