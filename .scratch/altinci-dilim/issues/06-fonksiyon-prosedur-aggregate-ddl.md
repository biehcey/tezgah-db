# 06: Fonksiyon, prosedür ve aggregate DDL'i

Spec: [DDL görünümü (hikâyeler)](../spec.md#ddl-görünümü), [DDL üretimi](../spec.md#ddl-üretimi-core-saf), [Sunucu](../spec.md#sunucu), [Testing Decisions](../spec.md#testing-decisions), [Further Notes](../spec.md#further-notes)

**What to build:** Fonksiyon ya da prosedür düğümüne tıklamak (ya da menüden "DDL'i göster") DDL görünümünü açar: fonksiyon, prosedür ve window fonksiyonunda `pg_get_functiondef`'in tam `CREATE OR REPLACE` metni ve açıklaması; aggregate'te `pg_aggregate`'ten kurulmuş `CREATE AGGREGATE şema.ad(kimlik argümanları) (SFUNC, STYPE, FINALFUNC, COMBINEFUNC, INITCOND, SORTOP)` ve açıklaması. Aşırı yüklemelerde doğru olan (kimlik argümanlarıyla) gelir.

**Blocked by:** 02, 05

**Status:** ready-for-agent

- [ ] server: `fonksiyon`, `prosedur`, `aggregate` türleri; `argumanlar` ile aşırı yükleme seçimi; bulunamazsa `404`.
- [ ] core: fonksiyon metni + açıklama; aggregate DDL'i satırlardan (boş alanlar yazılmaz).
- [ ] web: fonksiyon ve prosedür düğümüne tıklama ve menüde "DDL'i göster".
- [ ] Testler: core (aggregate alan kombinasyonları, açıklama, tırnak); server, `describePg` ile gidiş-dönüş (iki aşırı yüklemeli fonksiyon, `SETOF` fonksiyon, prosedür, window fonksiyonu, aggregate; her birinde doğru aşırı yükleme); arayüz, sahte API ile (tıklama doğru `tur` ve `argumanlar` ile istek gönderir).

## Comments
