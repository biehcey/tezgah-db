# 07: Index ve trigger DDL'i

Spec: [DDL görünümü (hikâyeler)](../spec.md#ddl-görünümü), [DDL üretimi](../spec.md#ddl-üretimi-core-saf), [Sunucu](../spec.md#sunucu), [Testing Decisions](../spec.md#testing-decisions)

**What to build:** Index ya da trigger düğümüne tıklamak (ya da menüden "DDL'i göster") DDL görünümünü açar. Index: constraint'e bağlıysa `ALTER TABLE şema.tablo ADD CONSTRAINT ad …`, değilse `pg_get_indexdef`; ardından açıklaması. Trigger: `pg_get_triggerdef` ve açıklaması. Ayrıca ticket 05'teki view DDL'inin sonuna view'ın trigger'ları, materialized view DDL'inin sonuna index'leri eklenir. Index ve trigger parçaları tablo DDL'inin (ticket 09) de kullanacağı biçimde kurulur.

**Blocked by:** 04, 05

**Status:** ready-for-agent

- [ ] server: `index` ve `trigger` türleri (`tablo` parametresiyle; aynı adlı trigger farklı tablolarda olabilir); view/matview okuyucusu trigger ve index metinlerini de okur.
- [ ] core: index ve trigger parçaları (constraint biçimi dahil) ayrı, yeniden kullanılabilir fonksiyonlar; view/matview metni bunları ekler.
- [ ] web: index ve trigger düğümüne tıklama ve menüde "DDL'i göster".
- [ ] Testler: core (constraint'e bağlı ve bağlı olmayan index, açıklamalar, sıra); server, `describePg` ile gidiş-dönüş (kısmi ve ifade index'i, unique constraint, `BEFORE`/`AFTER` ve `WHEN`'li trigger, view'ın `INSTEAD OF` trigger'ı, matview index'i); arayüz, sahte API ile (tıklama doğru `tur`, `tablo` ile istek gönderir).

## Comments
