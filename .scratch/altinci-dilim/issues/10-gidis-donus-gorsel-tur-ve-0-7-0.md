# 10: Tam gidiş-dönüş testi, görsel tur ve 0.7.0

Spec: [Testing Decisions](../spec.md#testing-decisions), [Further Notes](../spec.md#further-notes)

**What to build:** Dilimin bütünü tek bir doğrulamayla kapanır: spec'teki tam fixture şemasında her türden Şema nesnesi oluşturulur, hepsinin DDL'i okunur, şema düşürülüp yeniden kurulur, metinler çalıştırılır ve DDL'ler yeniden okunur; iki okuma aynıdır. Uygulama gerçek bir yerel veritabanıyla açılıp ağaç (bütün klasörler, genişletilmiş tablo, arama) ve DDL görünümü açık ve koyu temada ekran görüntüsüyle kontrol edilir. README, CHANGELOG ve sürüm 0.7.0'a güncellenir.

**Blocked by:** 06, 07, 08, 09

**Status:** ready-for-agent

- [x] server, `describePg` ile: tam fixture (spec'teki liste) üzerinde tek gidiş-dönüş testi; nesneler arası bağımlılık sırası (sequence → tablo → index/trigger → view → matview) testte kurulur.
- [ ] Görsel tur: açık ve koyu temada, 900×700 ve geniş pencerede ekran görüntüleri; bulunan sorunlar düzeltilir ya da bu dosyanın Comments'ine yazılır.
- [x] README'de gezgin ve DDL görünümü anlatılır; CHANGELOG'da 0.7.0; `package.json` sürümü.
- [x] spec.md'nin `Status:` satırı güncellenir; koddan sapan spec satırları koda göre yeniden yazılmış olur.

## Comments

- Gidiş-dönüş `src/server/ddl-gidis-donus.test.ts`'te, tek şemada (`"Tezgah Gidiş"`, tırnak gerektiren ad): fonksiyon aşırı yüklemeleri, trigger fonksiyonu, prosedür, aggregate; bağımsız, serial ve identity sequence; PK, unique, check, FK, exclusion; identity, generated, `COLLATE "C"` kolon; bölümlü tablo, aralık ve DEFAULT partition; view ve `INSTEAD OF` trigger; matview ve unique index; tablo, kolon, constraint, index, trigger, view, matview, fonksiyon, prosedür, aggregate, sequence açıklamaları. 24 nesnenin DDL'i okunur. Çalıştırma sırası fonksiyonlar → aggregate → sequence → tablo → index/trigger → view → matview; metinler ifade bölücüyle bölünüp ifade ifade çalışır. Tablo DDL'i kendi index ve trigger'larını, view DDL'i trigger'ını, matview DDL'i index'ini zaten içerdiğinden bir kez çalışmış ifade atlanır; serial sequence'inin `OWNED BY`'ı tablolardan sonraya ertelenir (döngüsel bağımlılık: `DEFAULT nextval` sequence'i, `OWNED BY` kolonu ister). Identity sequence'inin ve constraint'e bağlı index'lerin metni yalnızca karşılaştırılır: kolon ve satır içi constraint onları kurar, `ADD CONSTRAINT` ikinci kez çalışırsa "multiple primary keys" hatası verir. Spec'in Testing Decisions maddesi bu ayrıntılarla güncellendi. Kod değişikliği gerekmedi; ilk koşuda iki okuma aynı çıktı.
- Görsel tur yapılamadı: gömülü Postgres + fixture + derlenmiş arayüzle sunucu açıldı (bağlantı eklendi, `201`), ama Chrome eklentisi üç denemede de "Browser extension is not connected" döndü. Sunucu, Postgres ve geçici dizinler kapatılıp silindi. Kutu açık kalıyor; spec'in `Status:` satırı da bunu söylüyor. Turda bakılacaklar: açık ve koyu tema, 900×700 ve geniş pencere; bütün klasörler, genişletilmiş tablo, index'e ulaşan arama, DDL görünümü.
