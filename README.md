# OCR — Chrome ve Edge için Akıllı Metin Tanıma

**Yayıncı: Demirhan ÖZDEMİR** · **Güncel sürüm: v1.2.7 (önizleme)** · **Türkçe arayüz**

Ekranınızdaki yazıları yeniden yazmak zorunda kalmayın. Web sayfasında bir alan seçin; OCR, görüntüdeki Türkçe ve İngilizce metinleri cihazınızda tanıyarak düzenlenebilir ve kopyalanabilir metne dönüştürür. Algılanan tablolarda satır ve sütunları koruyan TSV çıktısı da sunar.

**[⬇ OCR-Chrome-Edge.zip — Güncel sürümü indir](https://github.com/rusebound/OCR-Chrome-Edge/releases/download/v1.2.7/OCR-Chrome-Edge.zip)** · [Sürüm notları](https://github.com/rusebound/OCR-Chrome-Edge/releases/tag/v1.2.7)

[Kurulumsuz web uygulaması](https://rusebound.github.io/OCR-Chrome-Edge/) ayrı bir üründür; bu eklentinin tüm yeni özelliklerini içermeyebilir.

## Neden OCR?

- **Çevrimdışı tanıma:** Türkçe ve İngilizce dil modelleri, Tesseract.js ve WebAssembly pakete dahildir. Tanıma için bulut servisi, API anahtarı, Python veya ücretli abonelik gerekmez.
- **Zaman kazandırır:** Görsel üzerindeki kopyalanamayan yazıları fareyle seçerek metne dönüştürür.
- **Akıllı görüntü iyileştirme:** Adaptif kontrast, gri tonlama, Otsu ve Sauvola eşikleme, ölçekleme, ters polarite, keskinleştirme, eğim düzeltme ve gürültü azaltma seçeneklerini gerektiğinde değerlendirir.
- **Türkçe ve İngilizce:** Otomatik dil yönlendirme ve alternatif OCR sonuçlarının karşılaştırılması; Türkçe karakterleri, sayıları, tarihleri ve noktalama işaretlerini korumaya yönelik kontroller.
- **Tablo modu:** Çizgili veya hizalı çizgisiz tablolarda metin kutuları, satırlar, sütunlar, boş hücreler ve uygun birleşik hücre geometrisi algılanabilir. Düzenlenebilir TSV çıktısı Excel'e yapıştırılabilir.
- **Yerel görsel doğrulama:** Düşük güvenli sonuçlarda farklı görüntü dönüşümleri aynı yerel sinir ağıyla tekrar okunur. Sonuçlar uyuşmadığında önceki çıktı korunabilir; üretken dil modeliyle okunamayan yazılar uydurulmaz.
- **Sade kullanım:** Tek kısayol, fareyle alan seçimi, düzenlenebilir sonuç ve pano.

## Kurulum — Chrome ve Microsoft Edge

1. [OCR-Chrome-Edge.zip](https://github.com/rusebound/OCR-Chrome-Edge/releases/download/v1.2.7/OCR-Chrome-Edge.zip) dosyasını indirin ve ZIP'i bir klasöre çıkarın.
2. Chrome'da `chrome://extensions`, Edge'de `edge://extensions` adresini açın.
3. **Geliştirici modu**nu etkinleştirin.
4. **Paketlenmemiş öğe yükle** veya **Açılmışı yükle** seçeneğini seçin.
5. Çıkardığınız, içinde `manifest.json` bulunan **OCR** klasörünü gösterin.
6. İsterseniz eklenti simgesini araç çubuğuna sabitleyin.

Chrome 116 veya üzerini temel alan Manifest V3 paketidir. Kurum politikaları paketlenmemiş eklenti yüklemeyi engelleyebilir. Bu dağıtım mağaza kurulumu değildir. Önceki sürümü kaldırmadan ayrı klasörde deneyebilirsiniz.

## Kullanım

1. Metin veya tablo bulunan normal bir web sayfasını açın.
2. **Alt+Shift+O** tuşlarına basın veya OCR simgesine tıklayın.
3. Fareyle okumak istediğiniz görünür alanın çevresini çizin.
4. Sonuç penceresindeki metni kontrol edin ve gerekirse düzenleyin.
5. **Kopyala** düğmesiyle metni panoya alın; istediğiniz uygulamaya **Ctrl+V** ile yapıştırın.

**Tablo kullanımı:** Yapı algılandığında **Tablo (TSV)** düğmesini seçin. Düzenlenebilir sonucu kopyalayıp Excel'e yapıştırın. Birleşik hücrelerin değeri sol üstte, devam hücreleri boş olarak aktarılır. TSV, Excel'in gerçek birleştirme/biçim özelliklerini taşımaz; Excel sayı ve tarihleri otomatik dönüştürebilir.

**Kısayol değiştirme:** Chrome `chrome://extensions/shortcuts`; Edge `edge://extensions/shortcuts`.

## Gizlilik ve sınırlar

OCR işlemi tarayıcı içinde yerel olarak gerçekleştirilir; harici OCR veya üretken yapay zekâ servisi kullanılmaz. Eklenti `activeTab`, `scripting`, `offscreen`, `clipboardWrite` ve `<all_urls>` izinlerini kullanır. Geniş site iznini gözden geçirin. Bağımsız kapsamlı güvenlik sertifikasyonu yapılmamıştır.

- Yalnızca seçilen görünür tarayıcı sekmesi alanı okunur; tüm Windows masaüstü veya diğer uygulamalar taranamaz.
- Tarayıcı özel sayfaları, mağazalar ve bazı korumalı görüntüleyiciler erişilemeyebilir. Yerel dosyalar ve gizli sekmeler ek izin gerektirebilir.
- Çok küçük yazı, yoğun gürültü, eğik metin ve karmaşık belge düzeninde hatalar olabilir. Kritik rakam, tutar ve tarihleri kaynakla karşılaştırın.
- v1.2.7 önizleme sürümüdür. Yerel gerçek Chromium karşılaştırmaları tamamlanmıştır; tüm gerçek belgeler ve Chrome/Edge dağıtımları için kusursuzluk garantisi verilmez. Önceki sürümler korunmuştur.

## Teknik bilgiler

JavaScript · Manifest V3 · Tesseract.js · WebAssembly · yerel Türkçe ve İngilizce modeller · görüntü tabanlı OCR doğrulaması · TSV.

Kurulum arşivi SHA-256: `DBE1E5ED873E68E82B3CF8F74DC2679F2719ECA777AD6F7A02E817DD420F534E`

PowerShell doğrulaması: `Get-FileHash '.\OCR-Chrome-Edge.zip' -Algorithm SHA256`.

Üçüncü taraf bileşen ve model lisans bilgileri `vendor/` altında bulunur. Geliştirme test verileri ve özel test raporları dağıtım paketine dahil değildir.

**Sorun bildirme:** [GitHub Issues](https://github.com/rusebound/OCR-Chrome-Edge/issues). Kişisel veya gizli belgeleri paylaşmayın.

---

**Yayıncı: Demirhan ÖZDEMİR** · [GitHub profili](https://github.com/rusebound)
