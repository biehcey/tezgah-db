# 08: Sequence DDL'i

Spec: [DDL görünümü (hikâyeler)](../spec.md#ddl-görünümü), [DDL üretimi](../spec.md#ddl-üretimi-core-saf), [Sunucu](../spec.md#sunucu), [Testing Decisions](../spec.md#testing-decisions)

**What to build:** Sequence düğümüne tıklamak (ya da menüden "DDL'i göster") DDL görünümünü açar: `pg_sequences`'tan kurulmuş `CREATE SEQUENCE şema.ad AS tip INCREMENT BY … MINVALUE … MAXVALUE … START WITH … CACHE … [NO] CYCLE;`; serial / `OWNED BY` ile bağlıysa ardından `ALTER SEQUENCE … OWNED BY tablo.kolon;`; identity sequence'inde başta "tanımı kolonun parçasıdır" yorumu; varsa açıklaması. Mevcut değer yazılmaz.

**Blocked by:** 03, 05

**Status:** ready-for-agent

- [x] server: `sequence` türü; satırlar `pg_sequences` ve sahiplik için `pg_depend`'den.
- [x] core: sequence DDL'i (tüm seçenekler, sahiplik satırı, identity yorumu, açıklama).
- [x] web: sequence düğümüne tıklama ve menüde "DDL'i göster".
- [x] Testler: core (varsayılan ve özel seçenekler, `CYCLE`, sahipli/sahipsiz/identity); server, `describePg` ile gidiş-dönüş (bağımsız sequence özel seçeneklerle; serial'ın sequence'i `OWNED BY` ile; identity sequence'i yorumla okunur ama gidiş-dönüşe girmez); arayüz, sahte API ile (tıklama isteği).

## Comments
