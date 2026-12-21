/**
 * Katalog okumasının index ve trigger sorguları (`buildCatalog`'un `indexler` ve `triggerlar`
 * satırları); ikisi de görünür şemalarla sınırlı.
 */
import { inList } from './sql-listesi';

/**
 * Tablo, bölümlü tablo ve materialized view index'leri. `kisit`: index'in arkasındaki kısıtın
 * `contype`'ı (`p`, `u`, `x`); FK de `conindid` taşır (referans verilen index'i), o yüzden kısıt
 * index'in kendi tablosunda aranır.
 * `schemas`: görünür şemalar (boş olmamalı: `IN ()` geçersizdir).
 */
export const indexesSql = (schemas: readonly string[]) => `SELECT n.nspname AS sema, c.relname AS iliski, ic.relname AS ad,
    (SELECT con.contype::text FROM pg_catalog.pg_constraint con
      WHERE con.conindid = i.indexrelid AND con.conrelid = i.indrelid AND con.contype IN ('p', 'u', 'x') LIMIT 1) AS kisit
  FROM pg_catalog.pg_index i
  JOIN pg_catalog.pg_class ic ON ic.oid = i.indexrelid
  JOIN pg_catalog.pg_class c ON c.oid = i.indrelid
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE c.relkind IN ('r', 'p', 'm') AND n.nspname ${inList(schemas)}
  ORDER BY n.nspname, c.relname, ic.relname`;

/** Tablo ve view trigger'ları; Postgres'in iç trigger'ları (FK'lerinki gibi, `tgisinternal`) okunmaz. */
export const triggersSql = (schemas: readonly string[]) => `SELECT n.nspname AS sema, c.relname AS iliski, t.tgname AS ad
  FROM pg_catalog.pg_trigger t
  JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE NOT t.tgisinternal AND n.nspname ${inList(schemas)}
  ORDER BY n.nspname, c.relname, t.tgname`;
