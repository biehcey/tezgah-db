# 09: Tablo DDL'i

Spec: [DDL görünümü (hikâyeler)](../spec.md#ddl-görünümü), [Menü](../spec.md#menü), [DDL üretimi](../spec.md#ddl-üretimi-core-saf), [Sunucu](../spec.md#sunucu), [Testing Decisions](../spec.md#testing-decisions), [Out of Scope](../spec.md#out-of-scope)

**What to build:** Tablo menüsünde "DDL'i göster" çıkar (tıklama bugünkü gibi Tablo sekmesini açar). DDL görünümünde core'un kurduğu tam metin: `CREATE TABLE şema.ad (` kolonlar (tip, gerekirse `COLLATE`, `DEFAULT`, generated, identity, `NOT NULL`) ve constraint'ler (PK, unique, check, FK, exclusion sırasıyla) `)`; bölümlü tabloda `PARTITION BY`, partition'da `PARTITION OF … FOR VALUES …`; foreign tabloda `CREATE FOREIGN TABLE … SERVER … OPTIONS`; ardından constraint dışı index'ler, trigger'lar (ticket 07'nin parçalarıyla), `COMMENT ON TABLE` ve `COMMENT ON COLUMN`. Sahiplik, yetkiler, policy'ler, storage parametreleri, tablespace yazılmaz.

**Blocked by:** 05, 07

**Status:** ready-for-agent

- [ ] server: `tablo` türü; kolon, constraint, partition, foreign tablo, index, trigger ve açıklama satırlarını okur (ifade metinleri `pg_get_expr`, `pg_get_constraintdef`, `pg_get_partkeydef` ile).
- [ ] core: tablo DDL üreticisi (collation yalnızca tipin varsayılanından farklıysa; constraint sırası; partition ve foreign biçimleri; tırnak gerektiren tablo ve kolon adları).
- [ ] web: tablo menüsünde "DDL'i göster"; "Aç" ve "Yeni konsolda SELECT" kalır.
- [ ] Testler: core (her kolon özelliği, collation, constraint sırası, bölümlü tablo, partition, foreign tablo, açıklamalar, ifade bölücüyle bölünme); server, `describePg` ile gidiş-dönüş (identity, generated, collation'lı kolon, check/FK/exclusion, başka şemaya FK, bölümlü tablo ve partition'ı, index'ler, trigger, açıklamalar); arayüz, sahte API ile (menü öğesi ve istek).

## Comments
