/**
 * Katalog okumasının index ve trigger sorguları (`buildCatalog`'un `indexler` ve `triggerlar`
 * satırları); ikisi de görünür şemalarla sınırlı. DDL okuyucusu (`ddl.ts`) aynı parçaları kullanır.
 */
import { inList } from './sql-listesi';

/**
 * `con` (`pg_constraint`) satırı `i` (`pg_index`) index'inin arkasındaki PK, unique ya da exclusion
 * constraint'i: FK de `conindid` taşır (referans verilen index'i), o yüzden constraint index'in kendi
 * tablosunda aranır.
 */
export const INDEX_CONSTRAINT_MATCH = `con.conindid = i.indexrelid AND con.conrelid = i.indrelid AND con.contype IN ('p', 'u', 'x')`;

/**
 * `i` (`pg_index`) ebeveynin index'inden türeyen bir partition index'i değil (`pg_inherits`): o
 * kopyalar partition oluşturulurken kendiliğinden kurulur, listelenmez.
 */
export const NOT_PARTITION_INDEX_CLONE = 'NOT EXISTS (SELECT 1 FROM pg_catalog.pg_inherits ih WHERE ih.inhrelid = i.indexrelid)';

/**
 * `t` (`pg_trigger`) ebeveynin trigger'ından kopyalanmış değil (`pg_depend` `P`, Postgres 13+; daha
 * eskide kopyalar iç trigger'dır): partition oluşturulurken kendiliğinden kurulur, listelenmez.
 */
export const NOT_PARTITION_TRIGGER_CLONE = `NOT EXISTS (SELECT 1 FROM pg_catalog.pg_depend d WHERE d.classid = 'pg_catalog.pg_trigger'::regclass
    AND d.objid = t.oid AND d.refclassid = 'pg_catalog.pg_trigger'::regclass AND d.deptype = 'P')`;

/**
 * Tablo, bölümlü tablo ve materialized view index'leri (partition kopyaları hariç). `kisit`:
 * index'in arkasındaki constraint'in `contype`'ı (`p`, `u`, `x`).
 * `schemas`: görünür şemalar (boş olmamalı: `IN ()` geçersizdir).
 */
export const indexesSql = (schemas: readonly string[]) => `SELECT n.nspname AS sema, c.relname AS iliski, ic.relname AS ad,
    (SELECT con.contype::text FROM pg_catalog.pg_constraint con WHERE ${INDEX_CONSTRAINT_MATCH} LIMIT 1) AS kisit
  FROM pg_catalog.pg_index i
  JOIN pg_catalog.pg_class ic ON ic.oid = i.indexrelid
  JOIN pg_catalog.pg_class c ON c.oid = i.indrelid
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE c.relkind IN ('r', 'p', 'm') AND n.nspname ${inList(schemas)} AND ${NOT_PARTITION_INDEX_CLONE}
  ORDER BY n.nspname, c.relname, ic.relname`;

/**
 * Tablo ve view trigger'ları; Postgres'in iç trigger'ları (FK'lerinki gibi, `tgisinternal`) ve
 * partition kopyaları okunmaz.
 */
export const triggersSql = (schemas: readonly string[]) => `SELECT n.nspname AS sema, c.relname AS iliski, t.tgname AS ad
  FROM pg_catalog.pg_trigger t
  JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE NOT t.tgisinternal AND n.nspname ${inList(schemas)} AND ${NOT_PARTITION_TRIGGER_CLONE}
  ORDER BY n.nspname, c.relname, t.tgname`;
