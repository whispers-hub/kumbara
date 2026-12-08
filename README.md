# Kumbara – Ev Bütçesi

Telefona kurulabilen, internetsiz çalışan gelir/gider ve taksit takip uygulaması.
Veriler yalnızca cihazda (tarayıcının IndexedDB'si) saklanır; sunucu yoktur.

## Özellikler

- **Hızlı kayıt:** + düğmesi → tutar (kendi sayı tuş takımı) → kategori → kaydet.
- **Şablonlar ve öneriler:** sık girilenler ("Ekmek 15 ₺") kategorilerin üstünde tek
  dokunuşla gelir; ☆ Şablon ile kalıcı şablon eklenir. Açıklama yazarken eski açıklamalar önerilir.
- **Kredi kartı ekstresi:** kesim ve son ödeme günü girilen kartın ekstresi (harcamalar +
  o döneme düşen taksitler, iadeler düşülür) hesaplanır; özet ekranında "Ödendi" ile işaretlenir.
- **Taksitler:** adı ("Buzdolabı", "Tatil"), toplam tutar ve taksit sayısı bir kez girilir;
  her ay o ayın taksiti giderlere kendiliğinden eklenir. Kalan borç, önümüzdeki ayların yükü, erken kapama.
- **Düzenli ödemeler/gelirler:** kira, fatura, maaş… Gününde kendiliğinden kaydedilir
  (otomatik kapalıysa özet ekranında bekler, "Öde" ile kaydolur). Kredi gibi belli sayıda ay
  sürenler "Taksitli" seçilerek taksit olarak eklenir; taksitler düzenli ödemeler sayfasında da listelenir.
- **Özet:** ay bakiyesi, kategori dağılımı, kategori bütçeleri (%80 sarı, aşınca kırmızı),
  kim ne harcadı, kredi kartı ekstresi ve son ödeme hatırlatması.
- **Takvim hatırlatmaları:** düzenli ödemeler ve kart son ödeme günleri telefon takvimine
  (.ics dosyası ya da Google Takvim bağlantısı) her ay tekrarlayan etkinlik olarak eklenir.
- **Yedekleme:** JSON yedek al / geri yükle, Excel için CSV (noktalı virgül, Türkçe ondalık).
- Gece modu (telefonun ayarını izler), Android geri tuşu pencereleri kapatır.

## Geliştirme

```powershell
npm install
npm run dev        # http://localhost:5173
npm test           # birim testleri (vitest); yayın da önce bunları çalıştırır
npm run build      # tür denetimi + üretim derlemesi (dist/)
npm run preview    # üretim derlemesini dener (http://localhost:4173)
npm run icons      # public/logo.svg'den uygulama simgelerini yeniden üretir
```

## Yayınlama

Canlı adres: **https://whispers-hub.github.io/kumbara/**

`main` dalına her gönderimde `.github/workflows/deploy.yml` uygulamayı derleyip GitHub
Pages'e yayınlar. Telefondaki kurulu uygulama yeni sürümü bir sonraki açılışta kendiliğinden
alır. Adres değişirse `vite.config.ts` içindeki `base` da değişmelidir.
Telefona kurulum ve internetsiz çalışma için adresin **HTTPS** olması gerekir.

Önemli: veriler adrese (origin) bağlıdır. Uygulama başka bir adrese taşınırsa eski
adresteki veriler yeni adreste görünmez; taşımadan önce "Yedek al", sonra yeni adreste
"Yedekten geri yükle" kullanılmalı.

## Yapı

- `src/db.ts` – Dexie şeması ve varsayılan kategoriler/hesaplar
- `src/lib/installments.ts` – taksit planı hesapları (kuruş küsuratı ilk taksitlere dağıtılır)
- `src/lib/month.ts` – ayın kayıtları + o aya düşen taksitler ve özet
- `src/lib/statement.ts` – kredi kartı ekstre dönemi ve tutarı
- `src/lib/recurring.ts` – düzenli ödemelerin otomatik kayıt ayları, taksite çevirme
- `src/lib/quick.ts` – hızlı seçimler (şablon + sık girilenler) ve not önerileri
- `src/lib/ics.ts` – takvim dosyası (RFC 5545) ve Google Takvim bağlantısı
- `src/lib/backup.ts` – yedek, geri yükleme, CSV
- `src/lib/*.test.ts` – birim testleri
- `src/components/AddSheet.tsx` – hızlı kayıt penceresi
- `src/screens/` – Özet, Hareketler, Taksitler, Diğer ve ayar sayfaları

Tutarların hepsi kuruş cinsinden tam sayı olarak saklanır.
