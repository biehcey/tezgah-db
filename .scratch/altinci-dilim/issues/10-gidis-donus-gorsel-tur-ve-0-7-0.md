# 10: Tam gidiş-dönüş testi, görsel tur ve 0.7.0

Spec: [Testing Decisions](../spec.md#testing-decisions), [Further Notes](../spec.md#further-notes)

**What to build:** Dilimin bütünü tek bir doğrulamayla kapanır: spec'teki tam fixture şemasında her türden Şema nesnesi oluşturulur, hepsinin DDL'i okunur, şema düşürülüp yeniden kurulur, metinler çalıştırılır ve DDL'ler yeniden okunur; iki okuma aynıdır. Uygulama gerçek bir yerel veritabanıyla açılıp ağaç (bütün klasörler, genişletilmiş tablo, arama) ve DDL görünümü açık ve koyu temada ekran görüntüsüyle kontrol edilir. README, CHANGELOG ve sürüm 0.7.0'a güncellenir.

**Blocked by:** 06, 07, 08, 09

**Status:** ready-for-agent

- [ ] server, `describePg` ile: tam fixture (spec'teki liste) üzerinde tek gidiş-dönüş testi; nesneler arası bağımlılık sırası (sequence → tablo → index/trigger → view → matview) testte kurulur.
- [ ] Görsel tur: açık ve koyu temada, 900×700 ve geniş pencerede ekran görüntüleri; bulunan sorunlar düzeltilir ya da bu dosyanın Comments'ine yazılır.
- [ ] README'de gezgin ve DDL görünümü anlatılır; CHANGELOG'da 0.7.0; `package.json` sürümü.
- [ ] spec.md'nin `Status:` satırı güncellenir; koddan sapan spec satırları koda göre yeniden yazılmış olur.

## Comments
