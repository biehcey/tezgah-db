# Sürüm notları

## Yayınlanmamış

- Sekme şeridi: sağ tık menüsü (Kapat, Diğer sekmeleri kapat, Tüm sekmeleri kapat, Soldaki/Sağdaki sekmeleri kapat); orta tık sekmeyi, × düğmesine Alt+tık diğer sekmeleri kapatır. Bekleyen değişikliği olan Tablo sekmesi kapanacaksa önce sorulur.
- Sekme kısayolları: Alt+W aktif sekmeyi kapatır; Alt+←/→ (macOS'ta ⌃←/→) önceki/sonraki sekmeye geçer. Kısayol sayfasında yeni "Sekmeler" grubu.

### Arayüz yenilemesi (açık ve koyu tema)

- Konsol: sekme şeridi 32 px ve alt çizgili (Sonuç alanıyla aynı dil). Hedef başlığı ile çalıştırma çubuğu tek bir 36 px araç çubuğunda birleşti: solda **Çalıştır**, Dene, ⋯ ve mod rozeti; sağda hedef seçici (hedefin adına tıklamak hızlı geçişi açar), ortam rozeti, yazma kilidi, katalog ve geçmiş. Konsolun çevresindeki dolgu ve kart çerçevesi kalktı; editörün üstündeki satırlar üçten ikiye indi.
- "Çalıştırma kayıtları klasörünü aç" başlıktan araç çubuğunun ⋯ menüsüne taşındı (paletteki komut duruyor).
- prod: hedefli sekme şeritte üstte kırmızı çizgiyle ayrılır; salt okunurken araç çubuğu kırmızı tonlu, yazma açıkken çubuk ve sekme dolu kırmızı (tüm metin beyaz). Uygulamanın kırmızı çerçevesi artık en üstte çizilir; gezgin ve durum çubuğu onu örtmez.
- Sekmeler klavyeyle: şerit tek sekme durağı; ←/→, Home/End sekme değiştirir, Delete odaktaki sekmeyi kapatır.
- Grid: başlık 28 px; hücre metni dikey ortada; sıralama ikonu adın dışında durur, dar kolonda kesilmez. Kolon tutamacının üstüne gelince çizgi görünür; çift tık kolonu yüklü değerlere sığdırır (en fazla 800 px). Seçim grid odaktayken mavi, değilken gri.
- Gezgin: tüm satırlar 24 px ve aynı yazı tipinde; üzerine gelme ile seçim ayrı tonlar, seçim gezgin odaktayken mavi. ↑/↓ ve Home/End satırlar arasında gezer (aramadan ↓ ilk satıra iner).
- Renkler ve kontrast: soluk metin, uyarı ve başarı renkleri, girdi ve onay kutusu kenarları WCAG oranlarını sağlayacak biçimde koyulaştı; koyu temada Çalıştır düğmesi daha koyu mavi. Düğmelerin basılı durumu var; küçük düğmeler ve ikon düğmeler en az 24 px. Arayüz yazısı 13 px; durum çubuğu 24 px, karar bekleyen transaction durum çubuğunda uyarı zemininde.

## 0.5.1

- Grid'de Ctrl/Cmd+Shift+C kısayolu kaldırıldı: Chrome bu tuşu öğe incelemeye (DevTools) ayırıyor ve sayfaya iletmiyor. Başlıklı TSV sağ tık → **Kopyala** alt menüsünde kalır; Ctrl/Cmd+C başlıksız TSV kopyalamaya devam eder.

## 0.5.0

### Davranış değişikliği: Ctrl/Cmd+Enter

Konsol sekmesinde **Ctrl/Cmd+Enter artık tüm script'i değil, Çalışacak aralığı çalıştırır**: metin seçiliyse seçimi, değilse imlecin bulunduğu ifadeyi (imleç ifadeler arasındaysa imleçten önceki en yakın ifadeyi). Tüm script'i çalıştırmak için **Ctrl/Cmd+Alt+Enter** (Tümünü çalıştır), denemek için **Ctrl/Cmd+Alt+Shift+Enter** (Tümünü dene) kullanılır; **Ctrl/Cmd+Shift+Enter** Çalışacak aralığı dener. Aralık sunucuya tek başına bir script olarak gider: Çalıştırma modu, Yazma kilidi, karar kartı ve Deneme modu aralık için de aynen işler. Tablo sekmesinin kısayolları değişmedi.

### Yeni

- Editör: Ctrl/Cmd+F ile ara/değiştir, parantez eşleşmesi, aktif satır vurgusu; Çalışacak aralık editörde hafif bir zeminle gösterilir.
- Sunucu bildirimleri: `RAISE NOTICE`/`WARNING` ve diğer bildirimler Sonuç alanındaki "Bildirimler (N)" sekmesinde, ifadenin satırı, seviyesi ve `DETAIL`/`HINT` ile.
- Yerleşim: boyutlandırılabilir ve kalıcı gezgin, editörün altında boyutlandırılabilir/daraltılabilir Sonuç alanı (Sonuç sekmeleri, Log, Değişiklikler, Bildirimler), karar şeridi, en altta Durum çubuğu (hedef, transaction durumu, son çalıştırma, grid seçim özeti), Sorgu geçmişi çekmecesi.
- Grid: sayısal kolonlar sağa yaslı, belirgin NULL, seçim özeti (sayı, toplam, ortalama); sağ tık "Kopyala" alt menüsünde TSV, başlıklı TSV, CSV, Markdown, JSON, INSERT; Ctrl/Cmd+Shift+C başlıklı TSV kopyalar (0.5.1'de kaldırıldı).
- Keşfedilebilirlik: tek kısayol kataloğundan beslenen tooltip'ler, genişleyen Ctrl/Cmd+K paleti (konsol, görünüm, tema komutları) ve `?` ile açılan kısayol sayfası.
- Tema: Sistem/Açık/Koyu seçimi (palette); koyu temada okunur SQL renklendirmesi; yeni tasarım token'ları, diyalog ve bildirim kutuları.
- Arayüz tercihleri (tema, gezgin, editör/sonuç oranı) yapılandırma dizinindeki `arayuz.json`'da saklanır.
- prod sinyali: salt okunur ve yazma açık görünümleri tek kilit düğmesinde, ortam rengiyle.
