# Tezgah arayüz denetimi (Kasım 2026, v0.5.1 / `677d684`)

Kapsam: `src/web/**` (bileşenler + tek stil dosyası `src/web/styles.css`, 3319 satır), `src/core/baglanti.ts`, `src/core/rozet-rengi.ts`, `src/core/grid/*`. Önceki denetim (`research_notes/Tezgah IntelliJ farkları ve arayüz/tezgah_arayuz_denetimi.md`, v0.4.2 kaynağı, 20 Kasım) tekrar edilmedi. Burada önce onun hangi bulgularının kapandığı, sonra bugün kalan sorunlar ve öneriler var.

Yöntem: kod okundu. Kontrast oranları `styles.css`'teki gerçek token değerlerinden WCAG 2.x göreli parlaklık formülüyle hesaplandı (script: scratchpad'de `kontrast.py`, `aday.py`). `color-mix(in srgb, …)` karışımları da aynı şekilde sRGB'de doğrusal ara değer olarak hesaplandı. Uygulama bu turda çalıştırılmadı ve ekran görüntüsü alınmadı. Bu yüzden px yükseklikleri CSS'ten hesaplandı ve "koddan çıkarım" diye işaretlendi; ekranda ölçülmedi.

---

## 1. Önceki denetimden bu yana kapananlar

Beşinci dilim (20–25 Kasım) eski bulguların çoğunu kapattı:

| Eski bulgu | Bugünkü durum | Kanıt |
|---|---|---|
| Boşluk/yazı/yarıçap/font token'ı yok | Var. Ölçek ve kullanımı `styles.test.ts` denetliyor | `styles.css:6-90` |
| Koyu temada SQL renklendirmesi okunmuyor | Kendi sözdizimi token'ları var, koyu tema değerleri 5.4–12:1 | `styles.css:65-73, 118-125`; `ortak/sozdizimi.ts` |
| Elle tema seçimi yok | `data-theme` ile sistem/açık/koyu | `ortak/tercihler.ts:87-92`, `styles.css:92-159` |
| Unicode/emoji ikonlar | Lucide ikonları (`.lucide`, 1.15em) | `styles.css:308-313` |
| Tek tip düğme/çip yok | `Dugme` (4 tür × 2 boyut + ikon), `Rozet` (6 tür) | `ortak/Dugme.tsx`, `ortak/Rozet.tsx` |
| Ortam rozetinde beyaz yazı 3.2:1 | Yazı rengi zemine göre siyah/beyaz seçiliyor, beşinin de kontrastı ≥4.76:1 | `core/rozet-rengi.ts` |
| Pencerelerde odak tuzağı yok | Yerel `<dialog>` + `showModal()`, Tab döngüsü, odak iadesi | `ortak/Diyalog.tsx:36-70` |
| Uyarılar sayfanın tepesinde düz kırmızı metin | Toast yığını, spinner | `ortak/Bildirimler.tsx`, `styles.css:862-929` |
| Genel odak halkası yok | `:focus-visible` 2px vurgu | `styles.css:162-165` |
| Sayılar sola yaslı, satır hover'ı yok | Sağa yaslı + `tabular-nums`, satır hover'ı var | `styles.css:2343-2356` |
| Sabit 400 px log kolonu, sonuçlar ince şeritte | Kolon kalktı; editörün altında bölücüyle boyutlanan, daraltılabilen Sonuç alanı | `styles.css:1553-1582`, `ScriptEkrani.tsx:557-571` |
| Bölücü yok | `Bolucu` (role=separator, aria-valuenow, klavyeyle boyutlanıyor). Gezgin ve Sonuç alanında; boyutlar tercihlerde kalıcı | `ortak/Bolucu.tsx:29-81`, `App.tsx:825`, `ScriptEkrani.tsx:558` |
| Durum çubuğu yok | `DurumCubugu`: hedef, transaction, son çalıştırma, seçim özeti, `?` | `ortak/DurumCubugu.tsx` |
| Geçmiş paneli editörü sıkıştırıyor | Sağdan üste binen çekmece | `styles.css:2775-2797` |
| Yazma kilidi iki yerde | Tek kontrol başlıkta (`KilitDugmesi`), yazma açıkken başlık dolu kırmızı | `script/KilitDugmesi.tsx`, `styles.css:1503-1534, 1750-1765` |
| Menülerde ikon/kısayol/ayırıcı yok | Üçü de var, pencereye iki eksende sığıyor | `ortak/Menu.tsx:104-131`, `core/menu-konumu` |
| Ara/değiştir, parantez eşleme, aktif satır yok | Var ve token'larla boyanmış | `styles.css:1610-1679` |
| Yerel radyo/checkbox/tarih | Token'lı `secim-girdisi`, `tarih-alani` | `styles.css:446-516` |
| Sekme şeridinde sağ tık | Kapat / diğerlerini / sol / sağ, orta tık, Alt+W, Alt+←/→ | `Konsol.tsx:180-205, 219-264` |

Eski bulgulardan hâlâ açık olanlar: "Çalıştırma kayıtları klasörünü aç" bağlantısı hâlâ başlıkta duruyor (`ScriptEkrani.tsx:482-484`). Hızlı geçiş paleti hâlâ `.perde` + `.diyalog` kullanıyor, `Diyalog` bileşenini değil (`styles.css:800-810, 2428-2437`). Küçük metin boyutları da sürüyor: 11 px 15 yerde kullanılıyor.

---

## 2. Önem sırasına göre bugünkü sorunlar

Y = yüksek (erişilebilirlik ihlali, prod güvenliği ya da her gün görülen yerleşim sorunu), O = orta, D = düşük.

| # | Önem | Sorun | Yer |
|---|---|---|---|
| Y1 | Yüksek | Açık temada `--soluk` (#71717a), `--kenar-zemin` üstünde **4.40:1**, `--secili` üstünde **3.88:1**. 4.5:1'in altında kalıyor. Etkilenen her yer 11–12 px: durum çubuğunun tamamı, grid satır numaraları, kolon tipi, gezgin klasör başlıkları, tablo sayıları | `styles.css:52, 236, 2268, 2284, 576, 1373-1380` |
| Y2 | Yüksek | Koyu temada birincil düğme (Çalıştır) beyaz yazı / #3b82f6 = **3.68:1** | `styles.css:111, 351-355` |
| Y3 | Yüksek | Yazma açık başlıkta soluk metin (%80 beyaz + #dc2626 = #f8d4d4) kırmızı zeminde **3.53:1**. Ekranın en kritik yerinde kontrast düşüyor | `styles.css:1507-1514` |
| Y4 | Yüksek | Seçili ve hover aynı renk: gezginde `:hover` ile `[aria-current]` ikisi de `--secili`. Seçili satır kenar zeminden yalnızca **1.13:1** ayrışıyor (koyu: 1.22). Vurgu rengiyle seçim yok. Grid seçimi odak gidince de aynı kalıyor (aktif/pasif seçim ayrımı yok) | `styles.css:611-614, 1340-1343, 2358-2360` |
| Y5 | Yüksek | Editörün üstünde dikey olarak üst üste binen krom: çalışma alanı dolgusu 16 + sekme şeridi ~26 + aralık 6 + hedef başlığı ~45 + araç çubuğu ~45 ≈ **139 px**. Altta durum çubuğu 26 + dolgu 16 daha var. Ekran kartlar halinde de "sayfa içinde kart" gibi duruyor (koddan çıkarım) | `styles.css:272-280, 1399-1435, 1479-1497, 1803-1811` |
| Y6 | Yüksek, doğrulanmadı | Prod çerçevesi kökte `inset box-shadow`. Arka planı olan çocuklar (gezgin `.kenar`, `.durum-cubugu`) iç gölgenin üstüne boyanır, yani çerçeve solda ve altta görünmüyor olmalı. Değişmez kural "kırmızı kenarlık" diyor | `styles.css:189-191, 200, 235`; `App.tsx:811` |
| O1 | Orta | Kontrol yükseklikleri tutarsız: gezgin arama ~20, tarih ~20, küçük düğme 22, form girdisi ~27, düğme 28 px (koddan hesap) | `styles.css:1159-1168, 509-516, 375-380, 707-713, 332-345` |
| O2 | Orta | Hedef boyutu: 22×22 ikon düğmeler sekme adı düğmesine bitişik (sekme kapat, toast kapat). Gezgin satırları ~19–23 px ve üst üste. WCAG 2.5.8'in 24 px boşluk istisnası da sağlanmıyor | `styles.css:389-393`; `Konsol.tsx:254-264`; `Bildirimler.tsx:70`; `styles.css:1320-1338, 1357-1370` |
| O3 | Orta | Gezgin bir ARIA ağacı değil (`tree/treeitem/group` yok). Her satır ayrı bir Tab durağı, Yukarı/Aşağı, Home/End ve ilk harfle atlama yok | `GezginAgaci.tsx:375-394, 531-547, 591` |
| O4 | Orta | Konsol sekmelerinde roving tabindex, ok tuşları ve `aria-controls`/`tabpanel` yok. Sonuç sekmelerinde ise var, yani iki şerit iki farklı davranıyor. Görünüş de iki farklı: konsolda kutulu, sonuçta alt çizgili | `Konsol.tsx:211-253` ↔ `ScriptEkrani.tsx:831, 876-912`; `styles.css:1422-1435` ↔ `1935-1944` |
| O5 | Orta | Grid başlığında sıralama oku, ad ve tiple aynı ellipsis kutusunda; dar kolonda ilk kesilen ok oluyor. Kolon tutamacının görünür bir ipucu yok; çift tıkla otomatik genişlik ve klavye desteği de yok (`role=separator` var ama odaklanamıyor, değeri yok) | `SonucGridi.tsx:611-639`; `styles.css:2259-2264, 2314-2323` |
| O6 | Orta | Grid satır hover'ı (`--kenar-zemin`) başlık ve satır numarası kolonuyla aynı renk, zeminden 1.10:1. Hücrede metin üste yaslı: 24 px satır, 2 px üst dolgu, line-height normal (koddan çıkarım) | `styles.css:2235, 2283, 2354-2356, 2325-2335` |
| O7 | Orta | Açık temada renkli şerit ve rozet metinleri 4.5'in altında: autocommit şeridi 4.14, `rozet-dikkat` 4.14, `rozet-basari` 4.27, bekleyen karar kartı 4.39 | `styles.css:422-426, 416-420, 1773-1776, 1837-1839` |
| O8 | Orta | Koyu temada menüdeki tehlikeli öğeler `--prod` (#dc2626) / #18181b = 3.67. Başlıktaki `kayit-klasoru` bağlantısı: koyu kenar zeminde 4.47, koyu prod başlıkta 4.37, açık prod başlıkta 4.16 | `styles.css:1023-1025, 2419-2426` |
| O9 | Orta | Girdi kenarlıkları (`--cizgi`) zeminden 1.27:1 (koyu 1.41), onay kutusu kenarı 2.56:1 (koyu 2.29). WCAG 1.4.11 3:1 istiyor | `styles.css:707-713, 1159-1165, 509-516, 467` |
| O10 | Orta | Basılı (`:active`) durum hiçbir yerde yok (dosyada `:active` geçmiyor). `Dugme` dışında 32 ham `<button>` var: genel `button` stilini alıp tek tek sıfırlıyorlar. Hover/pressed davranışları dağınık | `styles.css:294-300`; ör. `GezginAgaci.tsx:493, 565, 637`; `BekletmeGostergesi.tsx:14` |
| O11 | Orta | Yan paneller sabit genişlikte ve boyutlanmıyor: satır görünümü 340, + Kolon 360, geçmiş 340 px (`Bolucu` yalnızca iki yerde kullanılıyor) | `styles.css:3089, 2961, 2790` |
| O12 | Orta | Aynı "yazma açık" durumu iki farklı görünüyor: konsolda dolu kırmızı başlık, Tablo sekmesinde %14 tonlu zemin + 2 px alt çizgi | `styles.css:1507-1514` ↔ `2918-2921` |
| O13 | Orta, doğrulanmadı | Genel odak halkası `outline-offset: 2px`. `overflow:auto` kaplardaki sekme ve ağaç satırlarında halka kırpılıyor olmalı | `styles.css:162-165` ↔ `1415-1420, 2170-2175, 218-222` |
| O14 | Orta | Menü klavyesi eksik: Home/End, alt menüye →/← ve ilk harfle atlama yok. Esc ile kapanınca odak açan öğeye dönmüyor (Menu kendisi iade etmiyor). Alt menü listeyi değiştiriyor, geri dönülemiyor | `Menu.tsx:64-92` |
| D1 | Düşük | Yazı ölçeği: kök 14 px (JetBrains varsayılanı 13). Hedef adı 16/600, yoğun bir başlık için büyük. 11 px 15 yerde. Dört yerde BÜYÜK HARF grup başlığı var | `styles.css:89, 1543-1547, 677-683, 989-995, 2466-2473, 2620-2630` |
| D2 | Düşük | Başlıkta seyrek kullanılan "Çalıştırma kayıtları klasörünü aç" bağlantısı duruyor. "hedefi değiştir" küçük harfle başlıyor, diğer etiketler öyle değil | `ScriptEkrani.tsx:474-484` |
| D3 | Düşük | Çalıştırma araç çubuğu sağa yaslı, birincil eylem en sağda. JetBrains varsayılanı sola yaslamak | `styles.css:1803-1811` |
| D4 | Düşük | Prod sekmesi şeritte yalnızca 8 px'lik bağlantı rengi noktasıyla ayırt ediliyor | `styles.css:1453-1459`; `Konsol.tsx:238-243` |
| D5 | Düşük | CSS tekrarları ve ölü kurallar: `.tablo-adi` iki kez tanımlı (gezgin ve fark çakışıyor), `.filtre-etiketi`, `.cip`, `.kisayol-ipucu` ikişer kez. Flex çocuklarında `grid-column` var. `.yildiz.kapali` grayscale filtresi Lucide'den sonra gereksiz | `styles.css:1357/2063, 3215/3224, 755/2567, 970/2996, 637, 1123, 2518, 1298-1301` |
| D6 | Düşük | Token adları ters: `--uyari` = tehlike kırmızısı, `--dikkat` = uyarı turuncusu | `styles.css:82-84` |
| D7 | Düşük | Koyu tema değerleri iki blokta elle tekrar yazılmış | `styles.css:97-128, 130-159` |
| D8 | Düşük, doğrulanmadı | Toast'lar `bottom:16px`, durum çubuğu 26 px; son toast çubuğun 10 px üstüne biniyor | `styles.css:862-866, 232` |
| D9 | Düşük | Açık kenar zeminde ortam noktası: staging 2.90, dev 3.00. Noktanın 1 px'lik `--cizgi` halkası da düşük kontrastlı. Ortam bilgisi rozette metin olarak da var, risk düşük | `styles.css:620-625`; `core/baglanti.ts:11-13` |
| D10 | Düşük (kapsam) | Gezginde tablolar yaprak düğüm; kolon, anahtar ve index düğümü yok (DataGrip'te var) | `GezginAgaci.tsx:531-547` |

---

## 3. Kontrast tablosu (gerçek token değerleri)

Eşik: metin için 4.5:1 (WCAG 1.4.3). Bileşen ve durum görselleri için 3:1 (WCAG 1.4.11). Normatif metin: https://www.w3.org/TR/WCAG22/

| Çift | Açık | Koyu |
|---|---|---|
| metin / zemin | 17.72 ✓ | 13.96 ✓ |
| soluk / zemin | 4.83 ✓ | 6.91 ✓ |
| **soluk / kenar-zemin** (durum çubuğu, satır no, kolon tipi) | **4.40 ✗** | 6.41 ✓ |
| **soluk / secili** | **3.88 ✗** | 5.27 ✓ |
| **soluk / prod başlık** | **3.89 ✗** | 6.27 ✓ |
| **soluk (NULL) / grid seçili hücre** | **3.86 ✗** | 5.68 ✓ |
| vurgu / zemin (odak halkası) | 5.17 ✓ | 4.82 ✓ |
| **beyaz / vurgu (birincil düğme)** | 5.17 ✓ | **3.68 ✗** |
| **vurgu bağlantı / kenar-zemin** | 4.70 ✓ | **4.47 ✗** |
| **vurgu bağlantı / prod başlık** | **4.16 ✗** | **4.37 ✗** |
| tehlike / zemin | 6.47 ✓ | 6.40 ✓ |
| **prod (#dc2626) metin / zemin** (menü "Sil") | 4.83 ✓ | **3.67 ✗** |
| **dikkat / autocommit şeridi (%14)** | **4.14 ✗** | 7.90 ✓ |
| **dikkat / karar kartı (%10)** | **4.39 ✗** | 8.65 ✓ |
| **basari / rozet-basari (%12)** | **4.27 ✗** | 8.00 ✓ |
| beyaz / yazma açık başlık #dc2626 | 4.83 ✓ | 4.83 ✓ |
| **%80 beyaz soluk / yazma açık başlık** | **3.53 ✗** | **3.53 ✗** |
| **girdi kenarı (cizgi) / zemin** (1.4.11) | **1.27 ✗** | **1.41 ✗** |
| **onay kutusu kenarı (gri-8) / zemin** | **2.56 ✗** | **2.29 ✗** |
| seçili satır zemini / kenar-zemin | 1.13 | 1.22 |
| grid seçili hücre / zemin | 1.25 | 1.22 |
| sözdizimi renkleri / zemin (6 tür) | 4.51–13.06 ✓ | 5.76–11.98 ✓ |
| ortam rozetleri (5 etiket) | 4.76–6.59 ✓ | aynı |

Not: seçim ve hover zeminleri hiçbir hafif tonda 3:1'e ulaşmıyor (JetBrains'in kendi açık seçim rengi Blue11 #D4E2FF bile kenar zeminden yalnızca 1.19:1). 1.4.11 bir durumu tanımak için gereken görsel bilgide 3:1 istiyor. Bu yüzden seçimi yalnızca zemin rengiyle değil, ikinci bir işaretle de göstermek gerekiyor: odaktaki öğede 2 px'lik iç halka ya da 2–3 px'lik sol vurgu çizgisi. Bu bir yorum; WCAG belgesinde seçim zeminine özel bir hüküm yok.

---

## 4. Birincil kaynaklar ne diyor (alan alan)

### Düğmeler ve ikon düğmeler
- JetBrains: bir pencerede yalnızca **bir** varsayılan (birincil) düğme olur. "Use a secondary button for a dangerous action and a default button for a safe action." Etiketler emir kipinde, en fazla beş kelime. Başka girdi gerekiyorsa sona üç nokta eklenir — https://plugins.jetbrains.com/docs/intellij/button.html
- JetBrains: "Always provide a tooltip for an icon button", kısayol varsa tooltip'te gösterilir. Eylem kullanılamıyorsa düğme gizlenmez, pasif yapılır — https://plugins.jetbrains.com/docs/intellij/icon-button.html
- Int UI teması: `Button.arc: 8`, `Component.arc: 8`. Varsayılan düğme `Blue4` (#3574F0, açık), koyu temada `Blue6` (#3574F0). ActionButton hover zemini `#00000012` (açık) — https://raw.githubusercontent.com/JetBrains/intellij-community/master/platform/platform-resources/src/themes/expUI/expUI_light.theme.json , https://raw.githubusercontent.com/JetBrains/intellij-community/master/platform/platform-resources/src/themes/expUI/expUI_dark.theme.json
- Primer kontrol yükseklikleri: XSmall 24, Small 28, Medium 32, Large 40. Odak halkası 2 px, offset **-2 px** (içe) — https://primer.style/foundations/primitives/size
- WCAG 2.5.8 (AA): hedef en az 24×24 CSS px. İstisnası: 24 px çaplı dairelerin başka bir hedefle kesişmemesi ya da satır içi metin olması — https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html
- WCAG 2.4.13 (AAA): odak göstergesi en az 2 px'lik çevre alanı kadar olmalı ve odaklı/odaksız arasında 3:1 değişim göstermeli — https://www.w3.org/TR/WCAG22/
- Tezgah'ta durum: birincil/ikincil/tehlikeli/sade türleri JetBrains'le uyumlu ve onay penceresinde ilk odak "Vazgeç"te (`Onay.tsx:27`). Eksikler: 22 px küçük ikon düğme, pressed durumu, koyu temada birincil düğme kontrastı, ham `<button>`'lar.

### Tablolar / sonuç grid'i
- JetBrains Table: başlık kaydırmada sabit kalır. "Right-align numbers when it is useful to compare them". Kolon en az 65 px. Kolonlar boyutlanabilir, ayırıcının iki yanında 2 px'lik alanda resize imleci gösterilir, **çift tık içeriğe sığdırır**. Basit veri setinde zebra kullanılmaz, hover yeter. Odak tablodaysa aktif seçim rengi, değilse **pasif seçim rengi**. Sıralama durumu başlıkta gösterilir. "Do not put ellipsis at the end of a cropped line". Satır ve kolon arası çizgi önerilmiyor — https://plugins.jetbrains.com/docs/intellij/table.html
  - Not: bu kılavuz IDE içindeki form tablolarına yazılmış. DataGrip'in veri editörü ızgara çizgisi gösteriyor ve kesilen hücrede üç nokta kullanıyor olabilir (doğrulanmadı). Izgara çizgileri ve ellipsis bu yüzden veri grid'i için kesin bir hata sayılmadı.
- Int UI renkleri: seçim `Blue11` #D4E2FF, pasif seçim `Gray11` #DFE1E5, ızgara `Gray12` #EBECF0, şerit `Gray13` #F7F8FA (açık) — tema JSON'u (yukarıdaki URL).
- APG Grid: grid tek bir Tab durağıdır (roving tabindex). Oklar, PageUp/Down, Home/End, Ctrl+Home/End, Shift+ok ile genişletme, Ctrl+A, Ctrl+Space/Shift+Space. Sıralama işlevi olan başlık hücresi odaklanabilir olmalı ve `aria-sort` taşımalı — https://www.w3.org/WAI/ARIA/apg/patterns/grid/
- Tezgah'ta durum: sabit başlık, sağa yaslı sayılar, `aria-sort`, roving tabindex ve zebra olmaması kılavuzla uyumlu. Eksikler: pasif seçim, çift tıkla sığdırma, görünür ve odaklanabilir tutamaç, sıralama okunun kesilmesi, hover rengi. Sıralanabilir başlık `tabIndex=-1` (`SonucGridi.tsx:611`), ama ORDER BY kutusu eşdeğer yol olarak duruyor.

### Sekmeler
- JetBrains Tabs: başlık harfleri, kısa etiket (≤3 kelime). Sığmayan sekmeler açılır listeye gider. Sekme her zaman içeriğin üstünde durur, içerik alanının çevresine görünür çerçeve çizilmez — https://plugins.jetbrains.com/docs/intellij/tabs.html
- Int UI: `TabbedPane.tabHeight: 40`, `EditorTabs.underlineHeight: 4`, `underlineArc: 4`, `TabbedPane.tabSelectionArc: 4` (tema JSON'u). Compact modda yükseklik küçülüyor; JetBrains yardım sayfası sayı vermiyor — https://www.jetbrains.com/help/idea/new-ui.html
- VS Code: etkin sekme için `tab.activeBorder`/`tab.activeBorderTop`, odaksız gruptaki etkin sekme için `tab.unfocusedActiveBorder` ayrı token'lar — https://code.visualstudio.com/api/references/theme-color
- APG Tabs: Tab etkin sekmeye girer, ←/→ dolaşır, Home/End isteğe bağlı. Silinebilen sekmede **Delete kapatır**. Her `tab` için `aria-controls` → `tabpanel` — https://www.w3.org/WAI/ARIA/apg/patterns/tabs/

### Araç çubukları
- JetBrains Toolbar: varsayılan sola yaslı, seyrek kullanılan öğeler sağa. Grupların arası çizgiyle ayrılır, 5 ve daha az ikonda ayırıcı gerekmez. Taşan öğeler chevron altına gider, taşmayı ikinci bir araç çubuğuyla çözmek önerilmez — https://plugins.jetbrains.com/docs/intellij/toolbar.html
- Tezgah'ta taşma menüsü (`⋯`) var ve kılavuzla uyumlu. Sağa yaslama ve ayrı hedef başlığı satırı ise ikinci bir araç çubuğu gibi davranıyor.

### Ağaç (gezgin)
- APG Treeview: `tree` > `treeitem` > `group`, yalnızca ebeveyn düğümde `aria-expanded`. ↓/↑ dolaşır, → açar ya da ilk çocuğa gider, ← kapatır ya da ebeveyne gider. Home/End var. "Type-ahead is recommended for all trees, especially for trees with more than 7 root nodes"; `*` kardeşleri açar (isteğe bağlı) — https://www.w3.org/WAI/ARIA/apg/patterns/treeview/
- Int UI: `Tree.rowHeight: 24`, `List.rowHeight: 24` (tema JSON'u).
- VS Code: liste ve ağaçta `list.activeSelectionBackground`, `list.inactiveSelectionBackground`, `list.hoverBackground`, `list.focusOutline` dört ayrı durum — https://code.visualstudio.com/api/references/theme-color

### Menüler
- APG Menu: ↓/↑ (döngü isteğe bağlı), → alt menüyü açar, ← kapatıp ebeveyne döner, Home/End, Esc kapatıp **odağı açan öğeye iade eder**, ilk harfle atlama isteğe bağlı — https://www.w3.org/WAI/ARIA/apg/patterns/menubar/

### Durum çubuğu
- VS Code: çalışma alanı genelindeki öğeler solda, bağlamsal öğeler sağda. Kısa etiket, ancak gerekiyorsa ikon. Hata/uyarı zemini "son çare". Özel renk eklenmez. Arka plan ilerlemesi dönen ikonla gösterilir — https://code.visualstudio.com/api/ux-guidelines/status-bar
- Int UI: `StatusBar.background: Gray13` #F7F8FA (açık), widget hover `Gray12` (tema JSON'u). JetBrains'te widget'lar tıklanabiliyor.

### Renk ölçeği, yazı, boşluk
- Radix 12 adımı: 1–2 uygulama/hafif zemin, 3 normal, 4 hover, 5 basılı/seçili bileşen zemini, 6 etkileşimsiz kenar, **7 etkileşimli bileşen kenarı ve odak halkası**, 8 güçlü kenar, 9–10 dolu zemin, 11 düşük kontrastlı metin, 12 yüksek kontrastlı metin — https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale . Tezgah ölçeği 12 adımlı ama girdi kenarında 6. adımı (`--cizgi`) kullanıyor; Radix'e göre 7–8 olmalı. Hover (4) ile seçili (5) de birleştirilmiş (`--secili` = 5).
- JetBrains Typography: UI varsayılanı **13** (Inter), editör JetBrains Mono. Tablo, ağaç ve kontroller varsayılan boyutta. Yardım metni varsayılan −1. Pencere, popup ve tool window başlıkları varsayılan boyutta **yarı kalın**. H1 +5, H2 +3. "Do not hardcode font sizes" — https://plugins.jetbrains.com/docs/intellij/typography.html
- JetBrains Layout sayfası px değeri vermiyor, yalnızca göreli kurallar içeriyor — https://plugins.jetbrains.com/docs/intellij/layout.html
- Apple HIG'in macOS hedef boyutu (20×20 / 28×28 pt) **doğrulanmadı**: sayfa metni alınamadı.
- Fluent 2 bu turda incelenmedi.

---

## 5. Alan alan önerilen spec'ler

Değerler prototipe girdi olacak öneriler. Her renk değerinin kontrastı §3'teki yöntemle hesaplandı.

### 5.1 Renk token'ları (önce bu)

| Token | Açık (şimdi → öneri) | Koyu (şimdi → öneri) | Gerekçe |
|---|---|---|---|
| `--gri-11` / `--soluk` | #71717a → **#63636b** | #a1a1aa (aynı) | açıkta zemin 5.95, kenar 5.42, seçili 4.78, grid seçimi 4.75, prod başlık 4.80 |
| `--kenar-girdi` (yeni; girdi, onay kutusu, filtre çerçevesi) | → **#8a8a93** | → **#71717a** | açık: zemin 3.42, kenar 3.11. Koyu: 3.67 / 3.40 (1.4.11) |
| `--cizgi` | #e4e4e7 (aynı) | #333338 (aynı) | yalnızca ayırıcı ve panel kenarı (Radix 6) |
| `--renk-uyari` (dikkat) | #b45309 → **#9a4a08** | #fbbf24 (aynı) | %14 şeritte 5.09, zeminde 6.26 |
| `--renk-basari` | #15803d → **#146c34** | (aynı) | %12 rozette 5.44 |
| `--vurgu-dolu` (yeni; birincil düğme zemini) | #2563eb | **#2563eb** | beyaz yazı 5.17. Koyu zeminden ayrışması 3.43 |
| `--vurgu-metin` (yeni; bağlantı görünümlü metin) | #2563eb (prod başlıkta **#1d4ed8**, 5.40) | **#60a5fa** | koyu kenar zeminde 6.46, koyu prod başlıkta 6.32 |
| `--hover` (yeni) | **#eaeaed** (gri-4) | **#29292e** (gri-4) | hover ayrı, seçili ayrı (Radix 4 ↔ 5) |
| `--secim-aktif` (yeni) | **#dbe6fe** | **#1e3a6e** | metin 14.1 / 8.78. JetBrains Blue11 #D4E2FF'ye yakın |
| `--secim-pasif` (yeni) | **#e6e6e9** (gri-5) | **#2e2e33** (gri-5) | JetBrains'teki pasif seçim (Gray11) karşılığı |
| `--basili` (yeni, `:active`) | gri-6 #e4e4e7 | gri-6 #333338 | Radix 5. Bugün hiç yok |
| Menüde tehlikeli öğe metni | `--prod` → **`--renk-tehlike`** | #dc2626 → **#f87171** | koyu 6.40 |
| Yazma açık başlık metni | soluk %80 → **tamamı #ffffff** | aynı | 4.83. %92 beyaz bile 4.28'de kalıyor |

Ek olarak `--uyari`/`--dikkat` adları `--tehlike`/`--uyari` olarak değiştirilmeli (D6). Koyu tema tek bir yerde tutulmalı: bir `@media` bloğu ve `[data-theme=koyu]`, aynı değişken setini tekrar yazmak yerine paylaşmalı (D7).

### 5.2 Yazı ölçeği
- Kök `--yazi-ui: 13px`: JetBrains varsayılanı. Bugün 14 (`styles.css:89`).
- `--yazi-kucuk: 12px`: yardım metni, durum çubuğu, kolon tipi.
- `--yazi-mikro: 11px`: yalnızca sayaç rozetleri. Bugün 15 yerde kullanılıyor; 12'ye çıkarılmalı.
- Başlıklar: hedef adı, panel ve pencere başlıkları **13/600**. JetBrains'te pencere ve tool window başlıkları "default semibold". Yalnızca boş durum ve sayfa başlıklarında 16/600 kalsın.
- Editör 13 mono (aynı). Grid: yoğun modda 12 mono, rahat modda 13 mono.
- BÜYÜK HARF grup başlıkları yerine 12/600 normal harf (JetBrains popup grup başlığı: "Medium semibold").

### 5.3 Kontrol boyutları ve durumlar
- Yükseklikler: `--kontrol-24` (küçük düğme, küçük ikon düğme, gezgin arama, tarih alanı, satır içi girdi), `--kontrol-28` (normal düğme, form girdisi, select), `--kontrol-32` (pencere alt düğmeleri; isteğe bağlı). Primer'in 24/28/32 ölçeğiyle aynı.
- İkon düğme: 24×24 (ikon 16) ve 28×28 (ikon 16). 22 px'lik boyut kaldırılmalı (WCAG 2.5.8).
- Yarıçap: düğme ve girdi 6 (bugünkü `--yaricap-orta`). Int UI 8 kullanıyor; 6 da yoğun bir arayüze uygun.
- Durumlar (her tür için):
  - normal
  - hover: `--hover` (sade ve ikincil); birincilde `--vurgu-dolu` %85 + metin
  - basılı: `--basili`; birincilde %75
  - odak: 2 px `--odak-halkasi`. Düğmede offset +2, liste/sekme/ağaç/grid öğelerinde **-2** (Primer gibi içe; kırpılmaz)
  - pasif: opacity .45, hover yok, `cursor: not-allowed` değil `default`
  - aria-pressed=true: `--secim-aktif` zemin + vurgu metni
- Ham `<button>` sınıfları (`sema-ac`, `yildiz`, `sema-gorunurluk`, `bekletme-sayisi`, `ifade-karti-basligi`…) ya `Dugme tur="sade"` olmalı ya da ortak bir `.satir-dugmesi` temeline (hover/odak/basılı) bağlanmalı.

### 5.4 Birleşik konsol başlığı ve sekme şeridi
Bugün: sekme şeridi + hedef başlığı + araç çubuğu, yani üç satır (≈117 px + 16 px dolgu). Öneri, iki satır:

1. **Sekme şeridi, 32 px**: dolgu 0 8, aralık 6. Etiket 13 px. Pasif sekme `--soluk`, hover `--hover`. Etkin sekme `--zemin` + alt kenarda 2 px `--vurgu`; odak başka yerdeyse 2 px `--gri-8` (VS Code `tab.unfocusedActiveBorder` mantığı). Kutulu görünüm kalkar; Sonuç sekmeleriyle aynı dil kullanılır (O4). Prod hedefli sekme: üstte 2 px `--env-prod` çizgi + %8 kırmızı ton. Yazma açıksa sekmenin tamamı `--env-prod` zemin + beyaz metin (D4). Kapat: 24×24 hedef, ikon 14. Yalnızca hover, etkin ve odak durumunda görünür; diğerlerinde yeri ayrılmış ama saydam. Klavye: roving tabindex, ←/→, Home/End, **Delete kapatır**, `aria-controls` → `tabpanel` (APG).
2. **Konsol araç çubuğu, 36 px** (hedef başlığı ile çalıştırma çubuğu birleşir; dolgu 0 8, grup arası 8):
   - Sol grup: `▶ Çalıştır` (birincil, 24 px küçük), `Dene`, `⋯` (Tümünü çalıştır/dene, kayıt klasörü). Hemen ardından mod rozeti.
   - Orta/sağ: hedef seçici `● bağlantı / db ▾` (13/600, tıklayınca hedefi değiştirir; ayrı "hedefi değiştir" düğmesi kalkar), ortam rozeti, kilit hapı, katalog yenile, geçmiş ikonu.
   - "Çalıştırma kayıtları klasörünü aç" `⋯` menüsüne ve palete taşınır (D2).
   - Prod, salt okunur: çubuk zemini %10 kırmızı + 2 px `--env-prod` alt çizgi. Prod, yazma açık: zemin `--env-prod`, tüm metin #fff (Y3). Tablo sekmesi de aynı iki görünümü kullanır (O12).
3. Çalışma alanının 16 px dolgusu ve `script-ekrani` kart çerçevesi kalkar. Paneller kenardan kenara uzanır, 1 px `--cizgi` ile ayrılır (JetBrains: sekme içeriğinin çevresine çerçeve çizilmez).
4. **Prod çerçevesi**: kökteki `inset box-shadow` yerine `.tezgah.prod-cerceve::after { position:fixed; inset:0; border:2px solid var(--env-prod); pointer-events:none; z-index:30 }`. Böylece gezgin ve durum çubuğu zeminleri çerçeveyi örtmez (Y6). Koyu temada #dc2626 zeminden 3.67 (≥3 ✓).

Kazanç (koddan hesap): editörün üstünde ≈139 px yerine ≈16+32+36 = 84 px. Dolgu tümüyle kalkarsa ≈68 px.

### 5.5 Sonuç grid'i
- Yoğunluk: `--grid-satir` 24 (yoğun) / 28 (rahat), `--grid-baslik` 28. Hücre `padding: 0 8px; line-height: calc(var(--grid-satir) - 1px)` (dikey ortalama, O6).
- Başlık: zemin `--gri-2`, alt kenar `--gri-7`. Ad 12/600 mono. Tip 11→12 `--soluk`, ad ile tip arası 6. **Sıralama ikonu ayrı bir flex çocuğu** (14 px, `flex:none`) olsun; ellipsis yalnızca ada uygulansın (O5). Sağa yaslı kolonda ikon solda dursun.
- Satır hover: `--gri-3` (#efeff1 / #242428). Başlık ve satır numarasından ayrı bir ton olur (O6).
- Seçim: grid odaktayken `--secim-aktif`, değilken `--secim-pasif` (`.sonuc-gridi:not(:focus-within) .grid-hucresi.secili`). Aktif hücre için 2 px iç `--vurgu` halka kalır.
- NULL: italik `--soluk` "NULL" kalır (yeni soluk seçimde 4.75 ✓). DEFAULT ile karışmasın diye DEFAULT'a 1 px kesik alt çizgi eklenebilir.
- Izgara: yatay ve dikey 1 px `--cizgi` kalır (DataGrip benzeri; JetBrains form tablosu kuralı burada uygulanmaz).
- Kolon tutamacı: 6 px isabet alanı. Hover'da 2 px `--vurgu` dikey çizgi görünür. **Çift tık otomatik genişlik** (ilk sayfadan ölçüm zaten `core/grid` ölçümünde var), JetBrains Table kuralı. Odaklanabilir yapılmalı (`tabIndex=0`, `aria-valuenow/min/max`); ←/→ ±16 px, `Bolucu` ile aynı davranış.
- Satır numarası kolonu: `--gri-2` zemin, yeni `--soluk` (5.42), `tabular-nums`, sağa yaslı (mevcut).

### 5.6 Gezgin ağacı
- Satır 24 px (Int UI `Tree.rowHeight: 24`). Seviye başına girinti 16 px (öneri; JetBrains değeri doğrulanmadı). Ok 16, ikon 16, aralık 6. Bağlantı, veritabanı, şema ve tablo satırlarının hepsi 13 px UI fontunda; tablo adı mono 12 yerine UI 13 (karışık font kalkar). Sayılar 12 `--soluk`, sağa yaslı, `tabular-nums`.
- Durumlar: hover `--hover`. Seçili satır, ağaç odaktayken `--secim-aktif` + metin `--metin`, odak dışındayken `--secim-pasif`. Klavye odağındaki satırda -2 px iç halka. Hedef olan veritabanında 3 px sol `--vurgu` (mevcut), prod bağlantıda 3 px sol `--env-prod` (mevcut).
- ARIA/klavye: `role=tree`, `treeitem` (`aria-expanded` yalnızca ebeveynde, `aria-selected`), alt liste için `group`. Tek Tab durağı (roving). ↑/↓/→/←/Home/End, ilk harfle atlama, `*` isteğe bağlı (APG). Satırdaki yıldız, göz ve `…` düğmeleri satır odaktayken görünür; Tab ile değil, satırın bağlam menüsüyle erişilir.
- `veritabani-adi:hover { text-decoration: underline }` kalkar: ağaç satırı bağlantı gibi görünmemeli.

### 5.7 Menü ve pencereler
- Menü öğesi 28 px (dolgu 4 12, 13 px). Ayırıcı 1 px + 4 dikey. Kısayol `--soluk`. Tehlikeli öğe `--renk-tehlike`.
- Klavye: Home/End, → alt menüye girer, ← döner (bugün alt menü listeyi değiştiriyor; en azından başa "‹ Geri" öğesi ve ← tuşu). İlk harfle atlama. Kapanınca odak açan öğeye döner (APG).
- Pencere: başlık 13/600 (bugün 16). Alt düğmeler 28 px, tek birincil. Hızlı geçiş paleti de `Diyalog` temeline taşınır.

### 5.8 Durum çubuğu
- 24 px, 12 px, metin `--soluk` (yeni değerle 5.42). Sol: ortam rozeti + hedef, transaction durumu. Sağ: seçim özeti, son çalıştırma, `?`, sürüm (VS Code yerleşimine uyuyor).
- Transaction "karar bekliyor": VS Code'un `statusBarItem.warningBackground` mantığıyla tek öğede `--renk-uyari` %16 zemin. Durum gerçekten dikkat istiyor; "son çare" kuralına uyuyor.
- Öğeler tıklanabilir olmalı: hedef → hedef seçici, transaction → karar kartına git. 24 px yükseklik, hover `--hover`.
- Toast yığını `bottom: calc(26px + 16px)` (D8).

### 5.9 Yan paneller
- Satır görünümü, + Kolon ve Geçmiş çekmecesi `Bolucu` ile boyutlanmalı: en az 260, varsayılan 340, en fazla %50. Genişlik arayüz tercihlerinde kalıcı olmalı, gezgin gibi (O11).

---

## 6. Önce prototiplenecek 3–4 alan

1. **Renk ve durum token'ları (ilk iş, en ucuz)**. Tek dosyada (`styles.css:6-159`) birkaç değer değişip yeni token'lar eklenince Y1, Y2, Y3, O7, O8 ve O9'daki tüm kontrast hataları kapanır, hover/seçili/basılı/pasif seçim ayrılır (Y4, O10). Prototip: açık ve koyu temada düğme, menü, ağaç satırı, grid hücresi, şerit ve rozet durumlarını yan yana gösteren tek bir örnek sayfa.
   Spec özeti: soluk #63636b; girdi kenarı #8a8a93/#71717a; dikkat #9a4a08; başarı #146c34; koyu birincil #2563eb; koyu bağlantı #60a5fa; hover gri-4; aktif seçim #dbe6fe/#1e3a6e; pasif seçim gri-5; yazma açık başlıkta yalnızca #fff.
2. **Birleşik konsol başlığı + sekme şeridi + prod sinyali**. Her gün görülen en büyük yer kaybı burada (≈139 → ≈84 px). Değişmez kural (prod kırmızı kenarlık, tek tık yazma) da bu bölgede görünüyor. İki sekme dili tek dile iniyor, prod sekmesi şeritte ayırt ediliyor, Y6 çerçeve sorunu çözülüyor.
   Spec özeti: 32 px sekme (2 px vurgu alt çizgi, prod'da 2 px kırmızı üst çizgi, kapatma 24 px), 36 px tek araç çubuğu (solda ▶ Çalıştır/Dene/⋯ + mod; sağda hedef seçici, ortam, kilit, geçmiş), dış dolgu yok, `::after` ile sabit 2 px prod çerçevesi.
3. **Sonuç grid'i**. Kullanıcının sorusundaki "tablolar, kolonlar" kısmı burada: sıralama okunun kesilmesi, hover ve başlığın aynı renkte olması, pasif seçim, tutamaç ipucu ve çift tık, dikey hizalama, yoğunluk seçeneği.
   Spec özeti: satır 24/28, başlık 28; hücre `line-height = satır-1`; hover gri-3; aktif/pasif seçim token'ları; ayrı flex çocuğu sıralama ikonu; 2 px hover çizgili, çift tıkla sığan, klavyeyle boyutlanan tutamaç.
4. **Gezgin ağacı**. 19–23 px karışık satır yükseklikleri, karışık font, ayırt edilemeyen seçim ve her satırın ayrı Tab durağı olması bir arada çözülür (O2, O3, Y4).
   Spec özeti: 24 px satır, 16 px girinti, tek font 13 px, hover/aktif/pasif seçim + -2 px iç odak halkası, `tree/treeitem/group` + roving tabindex + ilk harfle atlama.

---

## 7. Doğrulanmamış ya da açık kalanlar
- Y6 (prod çerçevesinin gezgin ve durum çubuğu zeminleri altında kalması), O13 (odak halkasının kırpılması), O6'daki dikey hizalama ve D8 (toast'ın çubuğa binmesi) koddan çıkarım; ekranda doğrulanmadı.
- px yükseklikleri (sekme ~26, başlık ~45, araç çubuğu ~45, ağaç satırları 19–23) `line-height: normal` ≈ 1.2 varsayımıyla hesaplandı; tarayıcıda ölçülmedi.
- DataGrip veri grid'inin ızgara çizgisi ve ellipsis davranışı, DataGrip'te sekmelerin bağlantı rengiyle boyanması, JetBrains ağaç girintisi px değeri ve Apple HIG macOS hedef boyutu doğrulanmadı.
- Int UI değerleri JetBrains'in `master` dalındaki tema JSON'larından okundu; IDE sürümüne göre değişebilir. JetBrains UI Guidelines sayfaları px boyutu vermiyor.
- Menü kapanınca odağın açan öğeye dönüp dönmediği yalnızca `Menu.tsx` içinde kontrol edildi; çağıran bileşenler kendi başlarına iade ediyor olabilir.
