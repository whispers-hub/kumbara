# Kumbara – Ev Bütçesi

Telefona kurulabilen, internetsiz çalışan gelir/gider ve taksit takip uygulaması.
Veriler cihazda (tarayıcının IndexedDB'si) saklanır. İsteğe bağlı olarak eşinle iki telefonda
aynı verileri görmek için kendi sunucunda (VDS) çalışan küçük bir eşitleme sunucusu kullanılabilir.

## Özellikler

- **Hızlı kayıt:** + düğmesi → tutar (kendi sayı tuş takımı) → kategori → kaydet.
- **Şablonlar ve öneriler:** sık girilenler ("Ekmek 15 ₺") kategorilerin üstünde tek
  dokunuşla gelir; ☆ Şablon ile kalıcı şablon eklenir. Açıklama yazarken eski açıklamalar önerilir.
- **Kredi kartı ekstresi:** kesim ve son ödeme günü girilen kartın ekstresi (harcamalar +
  o döneme düşen taksitler, iadeler düşülür) hesaplanır; özet ekranında "Ödendi" ile işaretlenir.
- **Taksitler:** adı ("Buzdolabı", "Tatil"), toplam tutar ve taksit sayısı bir kez girilir;
  her ay o ayın taksiti giderlere kendiliğinden eklenir. Kalan borç, önümüzdeki ayların yükü, erken kapama.
  Özetteki "Öde" ile o ayın taksiti tiklenir ("✓ Ödendi"), dokununca geri alınır.
- **Düzenli ödemeler/gelirler:** kira, fatura, maaş… Gününde kendiliğinden kaydedilir
  (otomatik kapalıysa özet ekranında bekler, "Öde" ile kaydolur). Kredi gibi belli sayıda ay
  sürenler "Taksitli" seçilerek taksit olarak eklenir; taksitler düzenli ödemeler sayfasında da listelenir.
  Kasko, sigorta, MTV gibi yıllık ya da 2/3/6 ayda bir olanlar "Sıklık" ile girilir; bir ay önceden
  "Yaklaşıyor" diye görünür. Ödenen düzenli ödemeler özette "✓ Ödendi" ile listede kalır.
- **Raporlar:** son 12 ay / bu yıl / geçen yıl gelir-gider sütun grafiği (tablo görünümü de var),
  toplamlar ve tasarruf oranı, "nereye gidiyor" kategori sıralaması ve her kategorinin ay ay dökümü, kim harcadı.
- **Birikim hedefleri:** "Yaz tatili 40.000 ₺, Haziran'a kadar" gibi hedef; para ekle/çek, ilerleme
  çubuğu, tarihe yetişmek için ayda ne kadar ayrılması gerektiği (tarih yoksa bu hızla kaç ayda biteceği).
  Özette kısa kart. Aylık gelir-gideri etkilemez.
- **Fiş/fatura fotoğrafı:** kayıt girerken "Fiş ekle" ile kameradan ya da galeriden; fotoğraf
  uzun kenarı en çok 1600 piksel JPEG'e küçültülüp (genelde 150–500 KB) IndexedDB'de saklanır. Listede
  ataş simgesine dokununca tam ekran açılır. Eşitleme açıksa sunucuya da yüklenir, eşin dokununca indirilir;
  kayıt silinince sunucudaki kopya bir gün sonra temizlenir. **Fotoğraflar JSON yedeğine girmez**
  (yedek dosyası küçük kalsın diye); eşitleme yoksa yalnızca o telefonda durur.
- **Kredi kartı limiti:** karta limit girilirse kullanılan (açık dönem + ödenmemiş ekstre + sonraki
  aylara düşecek taksitlerin tamamı) ve kullanılabilir limit, doluluk çubuğu; %80'i geçince uyarı.
  Özette "Kart limitleri" kartında ve ekstre penceresinde görünür.
- **Borç-alacak defteri:** kime verdin / kimden aldın, söz verilen tarih, parça parça geri ödeme.
  Aylık gelir-gideri etkilemez.
- **Ana ekran kısayolları (Android):** simgeye basılı tutunca Gider ekle, Gelir ekle, Taksit ekle, Raporlar.
- **Ortak kullanım (eşitleme):** Diğer > Ortak kullanım. İki telefon aynı sunucuya bağlanır;
  biri kaydedince diğerine de gelir, internetsizken girilenler bağlantı gelince gönderilir.
  Aynı kayıt iki yerde değişirse en son kaydedilen geçerli olur. Kurulum aşağıda.
- **Telegram hatırlatmaları:** eşitleme sunucusu her gün seçilen saatte (varsayılan 09:00) o günün,
  yarının ve 3 gün sonrasının ödemelerini (düzenli ödemeler, kredi kartı dışındaki taksitler, kart
  ekstresi, söz verilen borç/alacak) ve 1/3/7 gün gecikenleri Telegram'dan yazar. Ödendi denenler yazılmaz.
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

## Eşitleme sunucusu (VDS)

`server/` klasörü yalnızca Python 3.9+ ister, ek paket yoktur. Veriler `server\data\kumbara.db`
dosyasında, erişim kodu `server\data\erisim_kodu.txt` dosyasında durur. Sunucu yalnızca
`127.0.0.1:8795` adresini dinler; telefonlar ona **Tailscale Funnel** üzerinden HTTPS ile ulaşır
(uygulama https sayfasında çalıştığı için düz `http://IP:port` adresine bağlanamaz).

1. `server` klasörünü VDS'e kopyala (ör. `C:\Kumbara\server`).
2. `otomatik_baslat.bat` → sağ tık → Yönetici olarak çalıştır. Windows açılınca sunucu kendiliğinden
   başlar; çökerse yeniden açılır. Ekrana erişim kodu yazılır. (Denemek için `baslat.bat` de olur.)
3. https://tailscale.com/download adresinden Tailscale'i VDS'e kur ve oturum aç.
4. `tailscale_funnel.bat` çalıştır. İlk seferde Funnel izni için bir bağlantı çıkarsa tarayıcıda
   onayla ve dosyayı yeniden çalıştır. Ekranda `https://<makine>.<ağ>.ts.net` adresi görünür.
5. Telefonda Kumbara > Diğer > Ortak kullanım: bu adresi ve erişim kodunu yaz, Bağlan.
   Sunucu boşsa bu telefonun kayıtları yüklenir.
6. "Davet bağlantısını paylaş" ile bağlantıyı eşine gönder; eşin açıp Bağlan'a dokunur, sunucudaki
   kayıtlar onun telefonuna iner. (iPhone'da ana ekrandaki uygulama Safari'de açılan bağlantıyı görmez;
   adres ve kodu uygulamada elle yazmak gerekir.)

### Telegram hatırlatmaları

7. Telegram'da **@BotFather**'a `/newbot` yaz, bota bir ad ve `...bot` ile biten bir kullanıcı adı ver.
   Verdiği anahtarı (token, `123456789:AA...`) kopyala.
8. VDS'te `telegram_kur.bat` çalıştır, anahtarı yapıştır. Anahtar yalnızca `server\data\telegram.json`
   dosyasında durur (koda ve GitHub'a girmez). Sunucu açıksa yeniden başlatmak gerekmez.
9. İki telefonda da Kumbara > Diğer > Ortak kullanım > Telegram hatırlatmaları > **Telegram'a katıl**;
   Telegram açılınca **Başlat**. Bağlantıdaki eşleşme kodu erişim kodundan türetilir; kodu bilmeyen bota katılamaz.
   Aynı yerden mesaj saati seçilir, "Deneme mesajı gönder" ile denenir. Botta `/bugun` önümüzdeki 7 günü,
   `/durdur` hatırlatmaları kapatır. Tümüyle kapatmak için `telegram_kapat.bat`.

Diğer dosyalar: `durdur.bat` sunucuyu kapatır, `kod_yenile.bat` erişim kodunu değiştirir
(iki telefona yeniden girilir), `otomatik_baslat.bat kaldir` başlangıç görevini siler.
Günlük `server\kumbara_sync.log` dosyasına yazılır. Testler: `python -m unittest` (server klasöründe).

## Yapı

- `src/db.ts` – Dexie şeması ve varsayılan kategoriler/hesaplar
- `src/lib/installments.ts` – taksit planı hesapları (kuruş küsuratı ilk taksitlere dağıtılır)
- `src/lib/month.ts` – ayın kayıtları + o aya düşen taksitler ve özet
- `src/lib/statement.ts` – kredi kartı ekstre dönemi ve tutarı
- `src/lib/recurring.ts` – düzenli ödemelerin otomatik kayıt ayları, taksite çevirme
- `src/lib/quick.ts` – hızlı seçimler (şablon + sık girilenler) ve not önerileri
- `src/lib/ics.ts` – takvim dosyası (RFC 5545) ve Google Takvim bağlantısı
- `src/lib/backup.ts` – yedek, geri yükleme, CSV
- `src/lib/report.ts` – rapor hesapları (aylık toplamlar, kategori sıralaması, eksen çizgileri)
- `src/lib/debts.ts` – borç-alacak kalan ve toplamları
- `src/lib/sync.ts` – eşitleme: değişen kayıtların kuyruğu, sunucudan alma/gönderme, davet bağlantısı
- `src/lib/goals.ts` – birikim hedefi: biriken, aylık ayrılması gereken, tahmini bitiş
- `src/lib/limit.ts` – kredi kartı kullanılan/kullanılabilir limit
- `src/lib/photos.ts` – fiş fotoğrafını küçültme, saklama, sunucudan indirme
- `server/kumbara_sync.py` – eşitleme sunucusu (Python, sqlite3) ve fiş fotoğrafları (`server\data\photos`)
- `server/hatirlatma.py` – Telegram botu ve günlük ödeme hatırlatmaları
- `src/lib/*.test.ts` – birim testleri
- `src/components/AddSheet.tsx` – hızlı kayıt penceresi
- `src/screens/` – Özet, Hareketler, Taksitler, Diğer ve ayar sayfaları

Tutarların hepsi kuruş cinsinden tam sayı olarak saklanır.
