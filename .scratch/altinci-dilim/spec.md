# Spec: Altıncı dilim (gezginde şema nesneleri ve DDL görünümü)

Status: done (0.7.0; tarayıcıda görsel tur ticket 10'da açık)

Kaynak: [reports/Tezgah IntelliJ farkları ve arayüz.md](../../reports/Tezgah%20IntelliJ%20farkları%20ve%20arayüz.md), yol haritasının 14. maddesi. Kararlar (2026-12-21): S1–S13 sorgulamasında önerilen cevapların tamamı kabul edildi; test sınırları mevcut üç katman (core birim, sahte-api'li arayüz, sahte ve gerçek Postgres'li sunucu). Terimler [GLOSSARY.md](../../GLOSSARY.md)'deki anlamlarıyla kullanılır: Hedef, Sekme, Tablo sekmesi, Katalog önbelleği, Ortam etiketi, Durum çubuğu, **Şema nesnesi**, **DDL görünümü** (son ikisi bu dilimle eklendi). Önceki dilimlerin spec'leri ve CLAUDE.md'deki değişmez kurallar değişmeden geçerlidir. Bu dilim şema tasarımı değildir: hiçbir nesne gezginden oluşturulmaz ya da değiştirilmez.

## Problem Statement

Gezgin bugün bir şemanın altında yalnızca ilişkileri gösteriyor ve hepsini aynı tablo ikonuyla, düz bir liste olarak gösteriyor: bir tablo mu, view mı, materialized view mı, bölümlü tablo mu anlamak için adına ya da açtığımda gelen veriye bakmam gerekiyor. Fonksiyonları, prosedürleri, sequence'leri, bir tablonun index'lerini ve trigger'larını hiç göremiyorum; katalog fonksiyonları zaten okuyor ama yalnızca tamamlamaya veriyor.

Bir nesnenin tanımını görmek istediğimde (bir view'ın sorgusu, bir fonksiyonun gövdesi, bir tablonun constraint'leri ve index'leri, bir trigger'ın hangi olayda çalıştığı) konsola `pg_get_viewdef`, `pg_get_functiondef`, `pg_get_indexdef` sorgularını elle yazıyorum ya da IntelliJ'yi açıyorum. Tablo için Postgres'in hazır bir fonksiyonu yok; `CREATE TABLE` metnini görmek için `pg_dump --schema-only` çalıştırmam gerekiyor.

## Solution

**Klasörler.** Gezginde bir şema açılınca altında Şema nesneleri türlerine göre klasörlenir: **Tablolar**, **Görünümler**, **Materialized view'lar**, **Fonksiyonlar**, **Prosedürler**, **Sequence'ler**. Her klasör başlığında nesne sayısı yazar; boş klasörler gizlenir; şemada hiç nesne yoksa "Bu şemada nesne yok." yazar.

- Tablolar: sıradan, bölümlü ve foreign tablolar; son ikisi küçük bir işaretle ayrılır. Partition'lar bugünkü gibi düz listede kalır. Tahmini satır sayısı bugünkü gibi görünür.
- Fonksiyonlar: görünür şemanın fonksiyonları, aggregate ve window fonksiyonları işaretli olarak dahil; her aşırı yükleme `ad(argümanlar)` etiketli ayrı bir düğümdür. `pg_catalog` gezginde görünmez.
- Prosedürler: kendi klasöründe, aynı etiketle.
- Sequence'ler: hepsi; bir kolona bağlı olanların (serial, identity, `OWNED BY`) yanında soluk `tablo.kolon` yazar.

**Tablonun altı.** Tablolar ve materialized view'lar başında açma oku olan düğümlerdir; satıra tıklamak yine Tablo sekmesini açar, ok genişletir. Altında **Index'ler** (tablo ve materialized view; PK ve unique constraint'in index'i `PK` / `unique` işaretli) ve **Trigger'lar** (tablo ve view; FK'lerin iç trigger'ları gizli) klasörleri bulunur; boş olan gizlenir. View'lar yalnızca trigger'ı varsa genişletilebilir. Kolonlar klasörü yoktur.

**Tıklama ve menü.** Tablo, view ve materialized view'a tıklamak Tablo sekmesini açar; fonksiyon, prosedür, sequence, index ve trigger'a tıklamak DDL görünümünü açar. Her Şema nesnesinin sağ tık menüsünde "DDL'i göster" ve "Adı kopyala" bulunur; tablo, view ve materialized view menüsünde bugünkü "Aç" ve "Yeni konsolda SELECT" de kalır.

**DDL görünümü.** Salt okunur, SQL renklendirmeli bir editör taşıyan bir pencere. Başlığında nesne türü ve `şema.ad`, yanında hedef ve ortam rozeti. "Kopyala" metni panoya yazar; "Yeni konsolda aç" metni nesnenin hedefinde yeni bir konsol sekmesinde açar. Metin her açılışta sunucudan okunur. Nesne bu arada silinmişse "Bu nesne artık yok; katalog yenilenebilir." ve "Katalogu yenile" düğmesi görünür; katalog kendiliğinden yenilenmez.

**Arama.** Gezgin araması bütün Şema nesnelerinin adlarında arar (fonksiyonda yalnızca ad, argümanlar değil); eşleşen index ya da trigger'ın klasörü, tablosu ve şeması açılır. Arama bugünkü gibi hiçbir şey yüklemez; yalnızca katalogu yüklenmiş şemalarda bulur.

## User Stories

### Klasörler

1. Postgres kullanıcısı olarak, bir şemayı açtığımda nesneleri türlerine göre klasörlenmiş görmek istiyorum, böylece bir adın tablo mu view mı olduğunu tahmin etmek zorunda kalmam.
2. Kullanıcı olarak, her klasör başlığında kaç nesne olduğunu görmek istiyorum, böylece açmadan şemanın büyüklüğünü anlarım.
3. Kullanıcı olarak, boş klasörlerin gizlenmesini istiyorum, böylece fonksiyonu olmayan bir şemada boş "Fonksiyonlar" başlığıyla uğraşmam.
4. Kullanıcı olarak, hiç nesnesi olmayan bir şemada "Bu şemada nesne yok." görmek istiyorum, böylece yüklemenin bittiğini ve şemanın gerçekten boş olduğunu bilirim.
5. Kullanıcı olarak, bölümlü ve foreign tabloları Tablolar klasöründe ama ayırt edici bir işaretle görmek istiyorum, böylece bir tabloya veri yazmadan önce türünü bilirim.
6. Kullanıcı olarak, tablolarda tahmini satır sayısını bugünkü gibi görmeye devam etmek istiyorum, böylece klasörleme bana bir bilgi kaybettirmez.
7. Kullanıcı olarak, view'ları ve materialized view'ları ayrı klasörlerde görmek istiyorum, böylece yenilenmesi gereken (materialized) olanları ayırt ederim.
8. Kullanıcı olarak, Fonksiyonlar klasöründe her aşırı yüklemeyi argümanlarıyla ayrı görmek istiyorum, böylece aynı adlı iki fonksiyonu karıştırmam.
9. Kullanıcı olarak, aggregate ve window fonksiyonlarını Fonksiyonlar klasöründe işaretli görmek istiyorum, böylece onları sıradan fonksiyonlardan ayırırım.
10. Kullanıcı olarak, prosedürleri ayrı bir klasörde görmek istiyorum, böylece `CALL` ile çalışanları `SELECT` ile çağrılanlardan ayırırım.
11. Kullanıcı olarak, gezginde `pg_catalog`'un yüzlerce fonksiyonunu görmek istemiyorum, böylece yalnızca kendi şemamın nesneleriyle uğraşırım; tamamlamada yerleşik fonksiyonlar yine çıkar.
12. Kullanıcı olarak, bütün sequence'leri görmek ve bir kolona bağlı olanların hangi `tablo.kolon`'a ait olduğunu yanında okumak istiyorum, böylece bir sequence'in sahipsiz mi yoksa bir identity/serial'ın arkası mı olduğunu anlarım.

### Tablonun altı

13. Kullanıcı olarak, bir tabloyu genişletip index'lerini görmek istiyorum, böylece bir sorgunun hangi index'i kullanabileceğini konsola gitmeden bilirim.
14. Kullanıcı olarak, PK ve unique constraint'in arkasındaki index'leri işaretli görmek istiyorum, böylece hangi index'in bir kısıt olduğunu, hangisinin sonradan eklendiğini anlarım.
15. Kullanıcı olarak, bir tablonun trigger'larını görmek istiyorum, böylece bir `UPDATE`'in yan etkilerini önceden bilirim.
16. Kullanıcı olarak, FK'lerin Postgres'in kendi iç trigger'larını görmek istemiyorum, böylece trigger listesi yalnızca yazılmış trigger'ları gösterir.
17. Kullanıcı olarak, materialized view'ın index'lerini ve view'ın `INSTEAD OF` trigger'larını da görmek istiyorum, böylece bu nesnelerin davranışı tablolarınki kadar görünür olur.
18. Kullanıcı olarak, tablo satırına tıklamanın yine Tablo sekmesini açmasını, genişletmenin ayrı bir okla olmasını istiyorum, böylece alışkanlığım bozulmaz.
19. Klavye kullanıcısı olarak, tablo düğümünü ←/→ ile kapatıp açabilmek ve ↑/↓ ile klasörler ve nesneler arasında gezinebilmek istiyorum, böylece gezgin fare olmadan da kullanılır.
20. Kullanıcı olarak, index'i ya da trigger'ı olmayan bir tablonun boş klasör göstermemesini istiyorum, böylece ağaç sade kalır.

### DDL görünümü

21. Kullanıcı olarak, bir nesneye sağ tıklayıp "DDL'i göster" diyebilmek istiyorum, böylece tanımını konsola sorgu yazmadan görürüm.
22. Kullanıcı olarak, fonksiyon, prosedür, sequence, index ve trigger'a tıklamanın doğrudan DDL görünümünü açmasını istiyorum, böylece bu nesneler için en sık yaptığım şey tek tıkla olur.
23. Kullanıcı olarak, bir tablonun DDL'inde kolonları (tip, collation, varsayılan, `NOT NULL`, identity, generated), constraint'leri, partition tanımını, index'leri, trigger'ları ve açıklamaları tek metinde görmek istiyorum, böylece tabloyu bir bakışta anlarım.
24. Kullanıcı olarak, view ve materialized view'ın sorgusunu biçimli görmek istiyorum, böylece view'ın neyi döndürdüğünü okurum.
25. Kullanıcı olarak, bir fonksiyonun ya da prosedürün tam `CREATE OR REPLACE` metnini gövdesiyle görmek istiyorum, böylece mantığını okurum.
26. Kullanıcı olarak, bir aggregate'in tanımını görmek istiyorum, böylece hangi durum fonksiyonuyla çalıştığını bilirim.
27. Kullanıcı olarak, bir sequence'in tipini, artışını, sınırlarını, önbelleğini ve döngüsünü görmek istiyorum, böylece taşma riskini değerlendiririm.
28. Kullanıcı olarak, PK ya da unique index'in DDL'ini `ALTER TABLE … ADD CONSTRAINT` biçiminde görmek istiyorum, böylece onun nasıl oluşturulduğunu doğru okurum.
29. Kullanıcı olarak, DDL'deki adların şema nitelikli olmasını istiyorum, böylece metni başka bir `search_path` ile çalıştırırsam yanlış nesneye dokunmaz.
30. Kullanıcı olarak, DDL görünümünün salt okunur olmasını istiyorum, böylece tanımı inceleyen bir pencerede yanlışlıkla bir şey değiştirip çalıştırmam.
31. Kullanıcı olarak, "Kopyala" ile metni panoya almak ve kısa bir geri bildirim (bildirim balonu) görmek istiyorum, böylece bir issue'ya ya da migration dosyasına yapıştırırım.
32. Kullanıcı olarak, "Yeni konsolda aç" ile metni nesnenin hedefinde yeni bir konsol sekmesinde açmak istiyorum, böylece bilinçli olarak düzenlemeye geçerim; aktif sekmenin hedefi değişmez.
33. `prod` kullanıcısı olarak, DDL görünümünün başlığında hedefi ve ortam rozetini görmek istiyorum, böylece hangi ortamın tanımına baktığımı karıştırmam.
34. `prod` kullanıcısı olarak, DDL'i görmenin Yazma kilidiyle hiçbir ilgisi olmamasını istiyorum, böylece salt okunur prod'da da tanımları inceleyebilirim.
35. Kullanıcı olarak, okunurken bir yükleniyor göstergesi, okunamazsa (yetki, bağlantı) hata metnini pencerenin içinde görmek istiyorum, böylece pencere boş kalmaz.
36. Kullanıcı olarak, gezgin eski bir katalogdan geldiği için artık olmayan bir nesnenin DDL'ini istediğimde "Bu nesne artık yok; katalog yenilenebilir." ve "Katalogu yenile" düğmesini görmek istiyorum, böylece neden boş olduğunu anlar ve tek tıkla düzeltirim.
37. Kullanıcı olarak, DDL görünümünün Esc ile kapanmasını ve odağı açtığım gezgin satırına geri vermesini istiyorum, böylece klavyeyle gezinmeye kaldığım yerden devam ederim.
38. Kullanıcı olarak, DDL tanımının bana sahiplik, yetki ve policy'leri göstermediğini bilmek istiyorum, böylece onu tam bir yedek sanmam.

### Menü

39. Kullanıcı olarak, her Şema nesnesinin sağ tık menüsünde "Adı kopyala" görmek istiyorum, böylece nitelikli adı (fonksiyonda kimlik argümanlarıyla) konsola yapıştırırım.
40. Kullanıcı olarak, tablo, view ve materialized view menüsünde "Aç" ve "Yeni konsolda SELECT"in kalmasını, "DDL'i göster"in eklenmesini istiyorum, böylece bugünkü akışım bozulmaz.
41. Klavye kullanıcısı olarak, menüyü gezgin satırında klavyeyle (bağlam menüsü tuşu / Shift+F10) açabilmek istiyorum, böylece DDL'e fare olmadan ulaşırım.

### Arama ve tazelik

42. Kullanıcı olarak, gezgin aramasında bir fonksiyon, sequence, index ya da trigger adı yazınca onu bulmak istiyorum, böylece büyük bir şemada bir nesneyi elle aramam.
43. Kullanıcı olarak, bir index ya da trigger eşleşince onun klasörünün, tablosunun ve şemasının açılmasını istiyorum, böylece eşleşmenin nerede olduğunu görürüm.
44. Kullanıcı olarak, fonksiyon aramasının argüman tiplerinde eşleşmemesini istiyorum, böylece `text` yazınca yüzlerce fonksiyon çıkmaz.
45. Kullanıcı olarak, DDL'li bir script bitince ya da katalogu elle yenileyince klasörlerin güncellenmesini istiyorum, böylece yeni oluşturduğum index gezginde hemen görünür.
46. Kullanıcı olarak, gezgini açmanın ya da aramanın hiçbir sunucuya kendiliğinden bağlanmamasını istiyorum, böylece Tezgah'ın "yalnızca açtığım bağlantıya bağlanır" kuralı korunur.

## Implementation Decisions

### Katalog (core, saf)

- Katalog önbelleğinin tipi üç listeyle genişler; her biri yalnızca görünür şemalar için, şema ve ad sırasıyla (index ve trigger'da şema, ilişki, ad):
  - **Sequence'ler**: şema, ad ve varsa sahip (`tablo`, `kolon`, `identity` mi). Sahiplik `pg_depend` (`deptype` `a` ya da `i`) ile bulunur.
  - **Index'ler**: şema, ilişki (tablo, bölümlü tablo ya da materialized view), ad, kısıt türü (`pk` / `unique` / yok; `pg_constraint.conindid` üzerinden, kısıt index'in kendi tablosunda aranır: FK de `conindid` taşır; exclusion constraint'in index'i işaretsiz). Ebeveynin index'inden partition'a kopyalananlar (`pg_inherits`) okunmaz; tablo DDL'iyle aynı kural, aynı SQL parçası.
  - **Trigger'lar**: şema, ilişki, ad; `tgisinternal` olanlar ve ebeveynin trigger'ından partition'a kopyalananlar (`pg_depend` `P`) okunmaz.
- Fonksiyon kaydı, DDL isteği ve "Adı kopyala" için kimlik argümanlarını da taşır (`kimlikArgumanlari`: `pg_get_function_identity_arguments`; `DEFAULT`'lar düşer, `OUT` argümanlar `OUT c integer` olarak kalır ve Postgres onları imzada yok sayar); etiket bugünkü `argumanlar` alanıyla kurulur.
- Bugün katalogu kuran fonksiyon bu üç listeyi de satırlardan kurar; tanınmayan ya da eksik alanlı satır atlanır (bugünkü desen).
- Katalog okuması ve tazeliği değişmez: kullanıcının şemayı açmasıyla dolar, DDL'li script bitince ya da elle yenilenir. DDL metni katalogda tutulmaz.

### Gezgin modeli (core, saf)

- Gezgin modülü, bir şemanın katalog içeriğinden klasör ağacını kuran saf bir fonksiyon kazanır: girdi katalog ve şema adı; çıktı sıralı klasörler (tür, başlık, sayı, nesneler), boş klasörsüz. Klasör sırası: Tablolar, Görünümler, Materialized view'lar, Fonksiyonlar, Prosedürler, Sequence'ler. Tablo türleri `r`/`p`/`f`, view `v`, materialized view `m`; fonksiyon `f`/`a`/`w`, prosedür `p`.
- Tablo ve materialized view düğümlerinin çocukları (Index'ler, Trigger'lar klasörleri) ve view düğümünün Trigger'lar klasörü aynı fonksiyonla kurulur (nesnenin `cocuklar` alanı). Tablo ve materialized view her zaman genişletilebilir (index'i ve trigger'ı yoksa açılınca altı boştur); view yalnızca trigger'ı varsa, yoksa `cocuklar` yoktur.
- Arama düğümleri bu ağaçtan üretilir: her Şema nesnesinin arama metinleri ad ve `şema.ad`; fonksiyonda argümanlar arama metnine girmez. Mevcut ağaç arama fonksiyonu değişmeden kullanılır.

### DDL üretimi (core, saf)

- Yeni bir core modülü, sunucunun okuduğu satırlardan DDL metni kurar. Postgres'in hazır fonksiyonu olan parçalar (constraint, index, trigger, view sorgusu, fonksiyon gövdesi, partition anahtarı ve sınırı, kolon varsayılanı ve generated ifadesi) sunucudan metin olarak gelir; modül bunları birleştirir, tırnaklar ve sıralar.
- **Tablo** (`relkind` `r`, `p`, `f`; `tabloDdl`): `CREATE TABLE şema.ad (` kolonlar ( `format_type` tipi; tipin varsayılanından farklıysa `COLLATE şema."ad"`; `DEFAULT`; `GENERATED ALWAYS AS (…) STORED` ya da Postgres 18'in `VIRTUAL`'ı; `GENERATED ALWAYS|BY DEFAULT AS IDENTITY`; `NOT NULL`), ardından tablonun kendi constraint'leri (`CONSTRAINT ad <pg_get_constraintdef>`; sıra: PK, unique, check, FK, exclusion, sonra ad; NOT NULL constraint'leri kolonda yazılır, ebeveynden gelen ve partition'lara kopyalanan constraint'ler okunmaz) `)`; kolonsuz tabloda `()`; bölümlü tabloda `PARTITION BY …`; partition'da `CREATE TABLE şema.ad PARTITION OF ebeveyn [( kendi constraint'leri )] FOR VALUES …|DEFAULT` (kolonlar ebeveynden gelir, yazılmaz; bölümlü partition `PARTITION BY` de taşır). Foreign tabloda `CREATE FOREIGN TABLE … SERVER … OPTIONS (ad 'değer', …)` ve açıklaması `COMMENT ON FOREIGN TABLE`. Ardından constraint'e bağlı olmayan index'ler (`pg_get_indexdef`; constraint'e bağlı index'in yalnızca `COMMENT ON INDEX`'i), trigger'lar (`pg_get_triggerdef`) — ebeveynin index'inden ve trigger'ından partition'a kopyalananlar okunmaz, partition oluşturulurken kendiliğinden kurulurlar —, `COMMENT ON TABLE`, `COMMENT ON COLUMN` ve `COMMENT ON CONSTRAINT`. Sahiplik, yetkiler, RLS ve policy'ler, storage parametreleri, tablespace, `UNLOGGED`, foreign tablo kolonlarının seçenekleri ve partition kolonlarının kendi varsayılanları yazılmaz.
- **View**: `CREATE OR REPLACE VIEW şema.ad AS` + `pg_get_viewdef(oid, true)`, trigger'ları ve açıklaması. **Materialized view**: `CREATE MATERIALIZED VIEW şema.ad AS` + tanım, index'leri ve açıklaması.
- **Fonksiyon, prosedür, window fonksiyonu**: `pg_get_functiondef` olduğu gibi, ardından açıklaması (`COMMENT ON FUNCTION|PROCEDURE şema.ad(kimlik argümanları)`). **Aggregate**: `pg_get_functiondef` aggregate'te çalışmadığı için `pg_aggregate`'ten `CREATE AGGREGATE şema.ad(kimlik argümanları) (SFUNC, STYPE, FINALFUNC, COMBINEFUNC, INITCOND, SORTOP)` ve `COMMENT ON AGGREGATE`; boş alanlar yazılmaz; fonksiyonlar `regproc`, sıralama operatörü `regoper` metniyle gelir, şema nitelikli operatör (`pg_catalog.>`) `OPERATOR(…)` içinde yazılır; moving-aggregate ve paralel güvenlik alanları yazılmaz.
- **Sequence**: `pg_sequences`'tan `CREATE SEQUENCE şema.ad AS tip INCREMENT BY … MINVALUE … MAXVALUE … START WITH … CACHE … [NO] CYCLE`; `serial`/`OWNED BY` ile bağlıysa `ALTER SEQUENCE … OWNED BY tablo.kolon`; identity sequence'i ise başta `-- tablo.kolon identity kolonunun sequence'idir; tanımı kolonun parçasıdır.` yorumuyla. Mevcut değer yazılmaz.
- **Index**: constraint'e (PK, unique, exclusion) bağlıysa `ALTER TABLE şema.tablo ADD CONSTRAINT ad <pg_get_constraintdef>` ve varsa `COMMENT ON CONSTRAINT ad ON şema.tablo`; değilse `pg_get_indexdef` (bölümlü tablonun index'inde Postgres'in verdiği `ON ONLY` yerine `ON`: partition'lar varken `ON ONLY` partition'lara inmeyen geçersiz bir index kurar; tablo DDL'indeki index'ler de böyle). Ardından `COMMENT ON INDEX`.
- **Trigger**: `pg_get_triggerdef(oid, true)` ve `COMMENT ON TRIGGER ad ON şema.tablo`.
- Index ve trigger parçaları ayrı fonksiyonlardır (`indexIfadeleri`, `triggerIfadeleri`; ifade listesi döner) ve view, materialized view ve tablo metinleri bunları ada göre sıralı (`adaGore`) ekler.
- Her metin `;` ile biten ifadelerden oluşur ve Tezgah'ın ifade bölücüsüyle doğru bölünür.

### Sunucu

- Katalog okuması üç yeni sorguyla genişler (sequence, index, trigger); bugünkü sorgular gibi görünür şemalarla sınırlıdır ve aynı yükleme/sürüm mekanizmasından geçer.
- Yeni uç nokta: `GET /api/baglantilar/:id/veritabanlari/:db/ddl?tur=…&sema=…&ad=…` ve türe göre ek parametre (`fonksiyon`/`prosedur`/`aggregate` için `argumanlar`: kimlik argümanları, katalogdaki `pg_get_function_identity_arguments` metni olduğu gibi — `OUT` argümanlar ve prosedürde `IN` dahil — ve sorguda aynı fonksiyonun çıktısıyla karşılaştırılır; `fonksiyon` window fonksiyonlarını da kapsar; `index`/`trigger` için `tablo`). `tur` değerleri: `tablo`, `gorunum`, `matview`, `fonksiyon`, `prosedur`, `aggregate`, `sequence`, `index`, `trigger`.
  - Başarı: `200 { ddl: string }`.
  - Nesne yok: `404 { hata: 'nesne-yok' }`.
  - Geçersiz parametre (bilinmeyen tür dahil): `400`. Postgres hatası (yetki vb.): katalog ucuyla aynı hedef hatası biçimiyle (`502`, `kod`, `hata: 'DDL okunamadı: <Postgres mesajı>'`).
  - Tür başına bir okuyucu (`src/server/ddl.ts`, `READERS`; her `tur`'un okuyucusu vardır) ve core'da bir üretici (`src/core/ddl.ts`); yeni tür ikisini ekler. İstek ayrıştırma (`parseDdlRequest`) ve URL parametreleri (`ddlSearchParams`) core'dadır.
- Uç nokta erişim anahtarı ister, hedefin mevcut havuzundan kısa ömürlü bir client alır (Açık oturum sayılmaz), salt okuma sorguları çalıştırır ve DDL'den önce o client'ta `search_path`'i boşaltır (transaction içinde `SET LOCAL`), böylece `pg_get_*def` çıktısındaki bütün adlar şema nitelikli gelir. Fonksiyon, prosedür ve aggregate kimlik argümanlarıyla, yol boşaltılmadan (katalog okumasıyla aynı oturum `search_path`'iyle) aranır, sonra OID'iyle okunur: katalog yoldaki kullanıcı tipini niteliksiz gösterir (`x mytype`), boş yolda metin `x public.mytype` olurdu ve eşleşmezdi. Nesne adları ve argümanlar sorguya bind parametresi olarak gider; nesne `regclass`/`regprocedure` dönüşümüyle değil katalog tablolarında adla aranır (bulunamaması 404'e çevrilir, sözdizimi hatasına değil).
- Bağlantı kurulmamış hedefte uç nokta bugünkü katalog uç noktasıyla aynı şifre/bağlanma davranışını gösterir; yalnızca kullanıcının eylemiyle çağrılır.

### Arayüz

- Gezgin ağacı şema düğümünün altını gezgin modelindeki klasör ağacıyla çizer. Klasör ve tablo düğümleri mevcut aç/kapa durumunu ve anahtar şemasını kullanır (anahtarlar klasör türünü ve nesneyi içerir); klasörler, ağacın diğer düğümleri gibi kapalı başlar; klasör başlığı aramada eşleşmez, altında eşleşme olunca açılır. Satır yüksekliği (`--agac-satiri`; yedinci dilimden beri 21 px), ikon ve sayı yerleşimi mevcut token'larla. Her türün ayrı ikonu vardır (mevcut ikon setinden); bölümlü ve foreign tablonun adının yanında soluk `bölümlü` / `foreign` yazar.
- Tıklama: tablo/view/matview → mevcut "Tablo sekmesinde aç"; diğerleri → DDL görünümü. Sağ tık: mevcut menü bileşeniyle tür başına menü; "Adı kopyala" nitelikli adı (`identSql`), fonksiyonda `şema.ad(kimlik argümanları)` kopyalar; trigger şemaya değil tablosuna ait olduğundan (`… ON tablo`) trigger'da yalnızca adı.
- Genişleyen tablo/view satırında açma oku satırın sol boşluğunda ayrı bir düğmedir (`<ad> içeriği`, `aria-expanded`; sekme sırasında yok); satırın ←/→'ı da açıp kapatır, ↑/↓ satırlar ve çocuk klasörler arasında gezer.
- DDL görünümü mevcut diyalog bileşeniyle (`showModal`, odak tuzağı, Esc) açılan bir pencere; içinde salt okunur CodeMirror (mevcut SQL renklendirmesi ve tema; `EditorState.readOnly`). Başlıkta tür ve `şema.ad` (fonksiyon, prosedür, aggregate'te `şema.ad(kimlik argümanları)`, aşırı yüklemeler ayrılsın diye). Durumları: yükleniyor, metin, hata, nesne yok. "Katalogu yenile" mevcut katalog yenileme çağrısını kullanır ve pencereyi kapatmaz; yenileme bitince nesne yine yoksa uyarı kalır.
- "Yeni konsolda aç" mevcut yeni konsol akışını DDL metniyle ve nesnenin hedefiyle çağırır ve pencereyi kapatır; "Kopyala" panoya yazar ve mevcut bildirim balonuyla ("DDL kopyalandı.") geri bildirim verir (metin uzun olabileceği için bildirimde yazılmaz). "Katalogu yenile" bitince DDL metni yeniden istenir. Okuma hedef şifre isterse mevcut şifre penceresi açılır, şifre verilince yeniden denenir.
- Gezgin satırında bağlam menüsü tuşu / Shift+F10, satırın sol altında o satırın sağ tık menüsünü açar (bütün ağaç satırlarında). Menü sağ tıkla açılınca satır odaklanır; menüden açılan DDL görünümü kapanınca odak o satıra döner.

## Testing Decisions

- İyi test dışarıdan görünen davranışı sınar: core'da girdi → çıktı; arayüzde kullanıcının gördüğü ve yaptığı (rol/etiketle bulunan öğeler, klavye ve fare olayları, sahte API'ye giden istekler); sunucuda HTTP yanıtları. Bileşen içi state, CSS sınıfları ve sorgu metninin kendisi sınanmaz.
- Yeni test sınırı açılmaz; üç mevcut katman kullanılır:
  - **Core birim testleri** (mevcut `katalog.test.ts`, `katalog-fk.test.ts`, `katalog-fonksiyonlar.test.ts`, `gezgin.test.ts` örnek): sequence/index/trigger satırlarından liste kurma (sahiplik, `pk`/`unique` işareti, eksik alanlı satırın atlanması); klasör ağacı (tür dağılımı, sıra, sayı, boş klasörün gizlenmesi, `pg_catalog` dışlanması, aşırı yükleme etiketi, tablo/matview/view çocukları); arama (index/trigger eşleşmesinin yolu açması, fonksiyon argümanının eşleşmemesi); DDL üreticisi her tür için (kolon özelliklerinin tümü, collation, constraint sırası, bölümlü tablo ve partition, foreign tablo, açıklamalar, tırnak gerektiren adlar, identity ve `OWNED BY` sequence'leri, constraint'e bağlı index, aggregate). Üretilen her metnin ifade bölücüyle beklenen sayıda ifadeye bölündüğü de sınanır.
  - **Sunucu testleri** (mevcut `katalog.test.ts`, `katalog-fonksiyonlar.test.ts` örnek): sahte Postgres ile katalog yanıtındaki yeni alanlar, DDL uç noktasının erişim anahtarı istemesi, `400`, `404 nesne-yok` ve Postgres hatasının iletilmesi. `describePg` ile gerçek Postgres'te **gidiş-dönüş testi**: bir fixture şemada her türden nesne (PK, unique, check, FK, exclusion; identity, generated, collation'lı kolon; bölümlü tablo ve partition; view ve `INSTEAD OF` trigger; materialized view ve index; fonksiyon aşırı yüklemeleri, prosedür, aggregate; serial, identity ve bağımsız sequence; açıklamalar) oluşturulur, her nesnenin DDL'i okunur, şema düşürülüp yeniden oluşturulur, okunan metinler çalıştırılır ve DDL'ler yeniden okunur; iki okuma aynı olmalıdır. Tam fixture `ddl-gidis-donus.test.ts`'te; metinler fonksiyon → aggregate → sequence → tablo → index/trigger → view → matview sırasıyla, ifade ifade çalıştırılır: tablo, view ve matview DDL'inde zaten çalışmış index/trigger ifadesi tekrar çalıştırılmaz; serial sequence'inin `OWNED BY`'ı tablolardan sonra çalışır (tablonun `DEFAULT nextval` sequence'i, `OWNED BY` kolonu ister); identity sequence'inin ve constraint'e bağlı index'in (`ADD CONSTRAINT`) metni yalnızca karşılaştırılır, çünkü kolon ve satır içi constraint onları zaten kurar. Foreign tablo gidiş-dönüşe girmez (FDW eklentisi gerektirir), core testiyle sınanır.
  - **Arayüz testleri, sahte API ile** (mevcut `GezginAgaci.test.tsx`, `App.test.tsx` örnek): şema açılınca klasörlerin sayılarıyla görünmesi ve boşların gizlenmesi; tablo okunun Index'ler/Trigger'lar'ı açması, satır tıklamasının Tablo sekmesini açması; fonksiyon/sequence/index/trigger tıklamasının DDL görünümünü açıp sahte API'ye doğru parametrelerle gitmesi; menü öğeleri ve "Adı kopyala" metni; DDL görünümünde başlık ve ortam rozeti, "Kopyala", "Yeni konsolda aç"ın nesnenin hedefinde yeni konsol açması ve aktif sekmenin hedefini değiştirmemesi, `404`'te uyarı ve "Katalogu yenile"nin yenileme isteği göndermesi, Esc'nin odağı gezgin satırına geri vermesi; aramanın index'e kadar yolu açması.
- Görsel kontrol: dilim kapanırken uygulama gerçek bir yerel veritabanıyla açılıp açık ve koyu temada ağaç ve DDL görünümü ekran görüntüsüyle kontrol edilir.

## Out of Scope

- Şema tasarımı: gezginden nesne oluşturma, değiştirme, silme; DDL görünümünden doğrudan çalıştırma ya da düzenleme.
- Partition'ların ebeveynlerinin altında gösterilmesi.
- Tablonun altında Kolonlar, Anahtarlar, FK'ler klasörleri.
- Diğer nesne türleri: kullanıcı tipleri (enum, domain, bileşik, aralık), extension'lar, rule'lar, policy'ler, event trigger'lar, FDW sunucuları, şemanın ve veritabanının kendi DDL'i.
- DDL'de sahiplik, `GRANT`/`REVOKE`, RLS ve policy'ler, storage parametreleri, tablespace, sequence'in mevcut değeri, aggregate'in moving-aggregate ve paralel alanları.
- Birden çok nesnenin ya da bütün şemanın DDL'ini birlikte dışa aktarma; iki hedef arasında DDL karşılaştırma.
- Tamamlamada sequence, index ya da trigger adları; tamamlamanın `pg_catalog` fonksiyonlarını kullanması değişmez.
- ER diyagramı, Postgres dışı veritabanları (CLAUDE.md).

## Further Notes

- **GLOSSARY**: "Şema nesnesi" ve "DDL görünümü" eklendi, "Katalog önbelleği" güncellendi (sorgulama sırasında; ticket'ların ayrıca eklemesi gerekmez).
- **ADR yok**: tablo DDL'ini kendimiz üretmek Postgres'te hazır fonksiyon olmamasının doğal sonucu; adla arama ve boş `search_path` kodda görünür kararlar.
- **Sıralama önerisi** (ticket'lara bölerken): önce katalog genişletmesi + klasör ağacı + arama (UI'da klasörler görünür, tıklama henüz yalnızca Tablo sekmesi); sonra DDL uç noktası ve DDL görünümü `pg_get_*def` ile gelen türler için (view, matview tanımı, fonksiyon, prosedür, index, trigger); en son core'daki tablo, sequence ve aggregate DDL üreticisi ve gidiş-dönüş testi.
- Aggregate DDL'i ve uç noktanın `aggregate` türü sorgulamada ayrıca konuşulmadı; `pg_get_functiondef`'in aggregate'te hata vermesinden çıkan uygulama kararıdır.
- Sürüm: bu dilim 0.7.0 olarak yayımlanır.
