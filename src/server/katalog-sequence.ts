/**
 * Katalog okumasının sequence sorgusu (`buildCatalog`'un `sequenceler` satırları); DDL okuyucusu
 * (`ddl.ts`) sahip kolon bağlantısını paylaşır.
 */
import { inList } from './sql-listesi';

/**
 * `c` (sequence'in `pg_class` satırı) → sahip tablo `t` ve kolon `a`: `pg_depend` `d`'de sequence'ten
 * tablo kolonuna `a` (serial / `OWNED BY`) ya da `i` (identity) bağımlılığı; sahipsiz sequence'te `NULL`.
 */
export const SEQUENCE_OWNER_JOIN = `LEFT JOIN pg_catalog.pg_depend d ON d.classid = 'pg_catalog.pg_class'::regclass AND d.objid = c.oid AND d.objsubid = 0
    AND d.refclassid = 'pg_catalog.pg_class'::regclass AND d.refobjsubid > 0 AND d.deptype IN ('a', 'i')
  LEFT JOIN pg_catalog.pg_class t ON t.oid = d.refobjid
  LEFT JOIN pg_catalog.pg_attribute a ON a.attrelid = d.refobjid AND a.attnum = d.refobjsubid`;

/**
 * Sequence'ler ve bağlı oldukları kolon; sahip tablo sequence'le aynı şemadadır.
 * `schemas`: görünür şemalar (boş olmamalı: `IN ()` geçersizdir).
 */
export const sequencesSql = (schemas: readonly string[]) => `SELECT n.nspname AS sema, c.relname AS ad,
    t.relname AS sahip_tablo, a.attname AS sahip_kolon, (d.deptype = 'i')::text AS identity
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  ${SEQUENCE_OWNER_JOIN}
  WHERE c.relkind = 'S' AND n.nspname ${inList(schemas)}
  ORDER BY n.nspname, c.relname`;
