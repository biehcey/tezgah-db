# Sürüm notları

## 0.8.0

### Terminal görünümü (açık ve koyu tema)

- Arayüzün tamamı tek bir mono yazı ailesiyle yazılır (yüklüyse JetBrains Mono, yoksa sistemin mono fontu; hiçbir font indirilmez). Taban yazı 12 px.
- Kontroller köşesiz; yalnızca noktalar ve haplar yuvarlak.
- Daha yoğun: küçük düğmeler 22 px, normal düğmeler 24 px, sekme şeridi 28 px, gezgin satırları 21 px. Bu değerler WCAG 2.5.8'in 24 px tıklama hedefinin altında; 0.5'teki 24 px tabanının yerini bilerek alır.
- Yeni renkler: açıkta sıcak kâğıt zemin ve koyu mürekkep, koyuda neredeyse siyah sıcak nötr; vurgu iki temada da amber. Seçim gezginde ve grid'de odaktayken amber tonunda. Sistem teması işletim sistemini izlemeye devam eder.
- Birincil düğme amber dolgu üstünde koyu yazıyla; seçili çip, onay kutusu işareti ve tamamlama listesindeki seçili satır da öyle. prod kırmızısı ve üstündeki beyaz yazı değişmedi.
- Sonuç grid'i zebra satırlı; başlık amber yazılı, hücre çizgileri daha hafif.
- Konsol sekmeleri `[ ad ]` biçiminde; etkin sekme ve parantezleri amber.
- Düğme etiketleri küçük harfle, uygulama adı ve klasör başlıkları büyük harf etiket olarak yazılır.
- Durum çubuğunda hedef bölümü amber dolu; ortam rozeti (prod kırmızısı dahil) kendi renginde kalır.
- Kontrast: iki temada metin ve SQL renkleri zeminlerde en az 4.5:1, girdi kenarları en az 3:1 (artık testle denetleniyor). Açık temada SQL tip renginin kenar zeminindeki düşük kontrastı düzeldi.

## 0.7.0

### Gezginde şema nesneleri

- Bir şemanın altı türlerine göre klasörlenir: **Tablolar**, **Görünümler**, **Materialized view'lar**, **Fonksiyonlar**, **Prosedürler**, **Sequence'ler**. Başlıkta nesne sayısı yazar, boş klasör gizlenir; nesnesiz şemada "Bu şemada nesne yok." görünür. Klasörler ←/→ ile açılıp kapanır.
- Her türün kendi ikonu var; bölümlü ve foreign tablolar, aggregate ve window fonksiyonları satırda soluk bir işaretle ayrılır. Fonksiyon ve prosedürlerin her aşırı yüklemesi `ad(argümanlar)` etiketli ayrı satırdır; `pg_catalog` gezginde görünmez. Bir kolona bağlı sequence'in (serial, identity, `OWNED BY`) yanında soluk `tablo.kolon` yazar.
- Tablo ve materialized view'ın (trigger'ı olan view'ın da) açma oku **Index'ler** ve **Trigger'lar** klasörlerini açar; PK ve unique index'leri işaretli, FK'lerin iç trigger'ları gizli. Satıra tıklamak Tablo sekmesini açmaya devam eder.
- Gezgin araması index, trigger, fonksiyon (yalnızca adıyla) ve sequence adlarını da bulur ve eşleşmenin yolunu (klasör, tablo) açar.
- Sağ tık menüsünde (bağlam menüsü tuşu ya da Shift+F10 da açar) her nesne için "DDL'i göster" ve "Adı kopyala".

### DDL görünümü

- Fonksiyon, prosedür, aggregate, sequence, index ya da trigger satırına tıklamak; tablo, view ve materialized view menüsünde "DDL'i göster" nesnenin tanımını salt okunur, SQL renklendirmeli bir pencerede açar. Başlıkta tür, `şema.ad`, hedef ve ortam rozeti; **Kopyala** metni panoya yazar, **Yeni konsolda aç** metni nesnenin hedefinde yeni bir konsol sekmesinde açar. Esc odağı gezgin satırına geri verir.
- Metin her açılışta sunucudan, salt okunur bir transaction'da ve boş `search_path` ile okunur: adlar her zaman şemayla nitelikli yazılır. View, matview, fonksiyon, prosedür, index ve trigger `pg_get_*def` ile; tablo (kolonlar, collation, DEFAULT, generated ve identity kolonlar, PK/unique/check/FK/exclusion, bölümlü tablo ve partition, foreign tablo, index'ler, trigger'lar), sequence ve aggregate metni Tezgah'ta üretilir. Açıklamalar `COMMENT ON` olarak eklenir.
- Nesne bu arada silinmişse "Bu nesne artık yok; katalog yenilenebilir." uyarısı ve **Katalogu yenile** düğmesi görünür.

## 0.6.0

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
