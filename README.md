# Kumbara – Ev Bütçesi

Telefona kurulabilen, internetsiz çalışan gelir/gider ve taksit takip uygulaması.
Veriler yalnızca cihazda (tarayıcının IndexedDB'si) saklanır; sunucu yoktur.

## Özellikler

- **Hızlı kayıt:** + düğmesi → tutar (kendi sayı tuş takımı) → kategori → kaydet.
- **Taksitler:** toplam tutar ve taksit sayısı bir kez girilir; her ay o ayın taksiti
  giderlere kendiliğinden eklenir. Kalan borç, önümüzdeki ayların yükü, erken kapama.
- **Düzenli ödemeler/gelirler:** kira, fatura, maaş… Özet ekranında bekleyenler olarak
  çıkar, "Öde" ile o ayın kaydı oluşur.
- **Özet:** ay bakiyesi, kategori dağılımı, kategori bütçeleri (%80 sarı, aşınca kırmızı),
  kim ne harcadı, kredi kartı son ödeme hatırlatması.
- **Yedekleme:** JSON yedek al / geri yükle, Excel için CSV (noktalı virgül, Türkçe ondalık).
- Gece modu (telefonun ayarını izler), Android geri tuşu pencereleri kapatır.

## Geliştirme

```powershell
npm install
npm run dev        # http://localhost:5173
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
- `src/lib/backup.ts` – yedek, geri yükleme, CSV
- `src/components/AddSheet.tsx` – hızlı kayıt penceresi
- `src/screens/` – Özet, Hareketler, Taksitler, Diğer ve ayar sayfaları

Tutarların hepsi kuruş cinsinden tam sayı olarak saklanır.
