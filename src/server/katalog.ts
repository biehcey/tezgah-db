import type { IncomingMessage, ServerResponse } from 'node:http';
import pg from 'pg';
import type { Connection } from '../core/baglanti';
import { FUNCTION_KINDS, RELATION_KINDS, buildCatalog, pgBool, type Catalog } from '../core/katalog';
import { selectionEntry, visibleSchemas } from '../core/veritabani-secimi';
import type { SettingsStore } from './ayar-deposu';
import { RAW_TYPES, TargetError, targetQueryError, type PoolManager } from './havuzlar';
import { foreignKeysSql } from './katalog-fk';
import { indexesSql, triggersSql } from './katalog-index-trigger';
import { json, methodNotAllowed, notFound } from './http';
import { inList } from './sql-listesi';

/** Büyük veritabanlarında katalog okuması panelin kısa sorgularından uzun sürebilir. */
const TIMEOUT_MS = 30_000;

const SCHEMAS_SQL = `SELECT nspname AS ad, (nspname = (current_schemas(false))[1])::text AS varsayilan
  FROM pg_catalog.pg_namespace WHERE nspname !~ '^pg_(toast_)?temp_' ORDER BY nspname`;

const relationsSql = (schemas: readonly string[]) => `SELECT n.nspname AS sema, c.relname AS ad, c.relkind::text AS tur,
    c.reltuples::text AS satir, a.attname AS kolon, format_type(a.atttypid, a.atttypmod) AS tip,
    a.atttypid::text AS tip_oid, a.attnotnull::text AS not_null, a.atthasdef::text AS varsayilan,
    a.attgenerated::text AS uretilmis, array_position(i.indkey::int2[], a.attnum)::text AS pk_sira
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  LEFT JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
  LEFT JOIN pg_catalog.pg_index i ON i.indrelid = c.oid AND i.indisprimary
  WHERE c.relkind ${inList(RELATION_KINDS)} AND n.nspname ${inList(schemas)}
  ORDER BY n.nspname, c.relname, a.attnum`;

/** Tip eşlemesi; kullanıcı tipi: görünür şemada, dizi değil, tablo satır tipi değil. */
const typesSql = (schemas: readonly string[]) => `SELECT t.oid::text AS oid, format_type(t.oid, NULL) AS ad,
    (n.nspname <> 'pg_catalog' AND t.typcategory <> 'A' AND (t.typrelid = 0 OR r.relkind = 'c'))::text AS kullanici
  FROM pg_catalog.pg_type t
  JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
  LEFT JOIN pg_catalog.pg_class r ON r.oid = t.typrelid
  WHERE n.nspname ${inList(['pg_catalog', ...schemas])}`;

/**
 * `pg_catalog`'da argümanı ya da dönüşü bunlardan biri olan fonksiyonlar iç kullanımdır, okunmaz
 * (`cstring`: tiplerin G/Ç fonksiyonları, `aclitemin` gibi).
 */
const INTERNAL_TYPES = [
  'internal', 'trigger', 'event_trigger', 'language_handler', 'fdw_handler', 'index_am_handler', 'table_am_handler', 'tsm_handler', 'cstring',
];

/**
 * Fonksiyonlar (aşırı yükleme başına bir satır, OID sırasıyla): görünür şemalar + süzülmüş
 * `pg_catalog` (iç tipliler ve yalnızca bir operatörü gerçekleştirenler, `date_pl_interval` gibi,
 * dışarıda). Postgres operatör fonksiyonuna, doğrudan çağrılmak için değilse "implementation of
 * … operator" açıklamasını verir; kendi açıklaması olan (`array_append`, `||`) kalır.
 */
const functionsSql = (schemas: readonly string[]) => `SELECT n.nspname AS sema, p.proname AS ad, p.prokind::text AS tur,
    pg_get_function_arguments(p.oid) AS argumanlar, pg_get_function_identity_arguments(p.oid) AS kimlik_argumanlari,
    pg_get_function_result(p.oid) AS donus,
    p.proretset::text AS kume, obj_description(p.oid, 'pg_proc') AS aciklama
  FROM pg_catalog.pg_proc p
  JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
  WHERE p.prokind ${inList(FUNCTION_KINDS)} AND n.nspname ${inList(['pg_catalog', ...schemas])}
    AND NOT (n.nspname = 'pg_catalog' AND (
      EXISTS (
        SELECT 1 FROM pg_catalog.pg_type it
        WHERE it.oid = ANY (array_prepend(p.prorettype, p.proargtypes::oid[]))
          AND it.typnamespace = 'pg_catalog'::regnamespace AND it.typname ${inList(INTERNAL_TYPES)})
      OR (EXISTS (SELECT 1 FROM pg_catalog.pg_operator o WHERE o.oprcode = p.oid)
        AND obj_description(p.oid, 'pg_proc') LIKE 'implementation of %')))
  ORDER BY n.nspname, p.proname, p.oid`;

/**
 * Sequence'ler ve bağlı oldukları kolon: `pg_depend`'de sequence'ten tablo kolonuna `a` (serial /
 * `OWNED BY`) ya da `i` (identity) bağımlılığı. Sahip tablo sequence'le aynı şemadadır.
 */
const sequencesSql = (schemas: readonly string[]) => `SELECT n.nspname AS sema, c.relname AS ad,
    t.relname AS sahip_tablo, a.attname AS sahip_kolon, (d.deptype = 'i')::text AS identity
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  LEFT JOIN pg_catalog.pg_depend d ON d.classid = 'pg_catalog.pg_class'::regclass AND d.objid = c.oid AND d.objsubid = 0
    AND d.refclassid = 'pg_catalog.pg_class'::regclass AND d.refobjsubid > 0 AND d.deptype IN ('a', 'i')
  LEFT JOIN pg_catalog.pg_class t ON t.oid = d.refobjid
  LEFT JOIN pg_catalog.pg_attribute a ON a.attrelid = d.refobjid AND a.attnum = d.refobjsubid
  WHERE c.relkind = 'S' AND n.nspname ${inList(schemas)}
  ORDER BY n.nspname, c.relname`;

async function query(client: pg.ClientBase, text: string): Promise<Record<string, string | null>[]> {
  // `query_timeout` sorgu başına desteklenir ama @types/pg'de tanımlı değil.
  const config = { text, types: RAW_TYPES, query_timeout: TIMEOUT_MS } as pg.QueryConfig;
  return (await client.query<Record<string, string | null>>(config)).rows;
}

export interface CatalogCacheDeps {
  pools: PoolManager;
}

/**
 * Katalog önbelleği: süreç belleğinde hedef (bağlantı + veritabanı) başına. Yalnızca istemcinin
 * açık isteğiyle (kullanıcı eylemi) ya da DDL'li script commit edilince okunur; bağlantı
 * kesilince/silinince ve Veritabanı seçimi değişince atılır. Okuma kısa süreli bir client'la, tek
 * bir salt okunur transaction'da (tutarlı görüntü) yapılır; oturum sayılmaz.
 */
export function createCatalogCache({ pools }: CatalogCacheDeps) {
  const keyOf = (connectionId: string, database: string) => `${connectionId}\u0000${database}`;
  const cached = new Map<string, Catalog>();
  /** Yoldaki okumalar; aynı hedefe gelen istekler aynı okumayı bekler. */
  const loading = new Map<string, Promise<Catalog>>();
  /**
   * Sürümler: atma bağlantının, yenileme hedefin sürümünü artırır; eski sürümle başlamış okumanın
   * sonucu önbelleğe yazılmaz (ör. seçim okuma sürerken değişti).
   */
  const versions = new Map<string, number>();
  const bump = (key: string) => versions.set(key, (versions.get(key) ?? 0) + 1);
  const version = (connectionId: string, key: string) => `${versions.get(connectionId) ?? 0}:${versions.get(key) ?? 0}`;

  function read(connection: Connection, database: string): Promise<Catalog> {
    const entry = selectionEntry(connection, database);
    return pools.withClient(connection, database, async (client, discard) => {
      try {
        await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        const schemaRows = await query(client, SCHEMAS_SQL);
        const all = schemaRows.map((r) => r.ad!);
        const semalar = visibleSchemas(entry, all);
        const defaultSchema = schemaRows.find((r) => pgBool(r.varsayilan))?.ad ?? null;
        const iliskiler = semalar.length > 0 ? await query(client, relationsSql(semalar)) : [];
        const tipler = await query(client, typesSql(semalar));
        const fonksiyonlar = await query(client, functionsSql(semalar));
        const fkler = semalar.length > 0 ? await query(client, foreignKeysSql(semalar)) : [];
        const sequenceler = semalar.length > 0 ? await query(client, sequencesSql(semalar)) : [];
        const indexler = semalar.length > 0 ? await query(client, indexesSql(semalar)) : [];
        const triggerlar = semalar.length > 0 ? await query(client, triggersSql(semalar)) : [];
        await client.query('COMMIT');
        return buildCatalog({ semalar, defaultSchema, iliskiler, tipler, fonksiyonlar, fkler, sequenceler, indexler, triggerlar });
      } catch (err) {
        // Transaction açık kalmış olabilir: client pool'a dönmez.
        discard();
        throw targetQueryError(err, 'Katalog');
      }
    });
  }

  function load(connection: Connection, database: string): Promise<Catalog> {
    const key = keyOf(connection.id, database);
    const started = version(connection.id, key);
    const reading = read(connection, database).then((catalog) => {
      if (version(connection.id, key) === started) cached.set(key, catalog);
      return catalog;
    });
    loading.set(key, reading);
    const settle = () => {
      if (loading.get(key) === reading) loading.delete(key);
    };
    reading.then(settle, settle);
    return reading;
  }

  return {
    /** Hedefin katalogu önbellekte ya da okunuyor mu (kullanıcı istemiş mi). */
    has(connectionId: string, database: string): boolean {
      const key = keyOf(connectionId, database);
      return cached.has(key) || loading.has(key);
    },

    /** Önbellekteki katalog; yoksa (ya da okuma yoldaysa onu bekleyerek) okur. */
    get(connection: Connection, database: string): Promise<Catalog> {
      const key = keyOf(connection.id, database);
      const hit = cached.get(key);
      if (hit) return Promise.resolve(hit);
      return loading.get(key) ?? load(connection, database);
    },

    /** Yeniden okur ("↻", DDL commit'i); yoldaki eski okumanın sonucu önbelleğe yazılmaz. */
    refresh(connection: Connection, database: string): Promise<Catalog> {
      bump(keyOf(connection.id, database));
      return load(connection, database);
    },

    /** Bağlantının tüm kataloglarını atar. */
    dropConnection(connectionId: string) {
      bump(connectionId);
      for (const key of [...cached.keys()]) if (key.startsWith(`${connectionId}\u0000`)) cached.delete(key);
      for (const key of [...loading.keys()]) if (key.startsWith(`${connectionId}\u0000`)) loading.delete(key);
    },
  };
}

export type CatalogCache = ReturnType<typeof createCatalogCache>;

const PATH = /^\/api\/baglantilar\/([^/]+)\/veritabanlari\/([^/]+)\/katalog(\/yenile)?$/;

/** `GET …/veritabanlari/:db/katalog` (yoksa okur) ve `POST …/katalog/yenile`. */
export function createCatalogRoutes({ store, catalogs }: { store: SettingsStore; catalogs: CatalogCache }) {
  return async function handle(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    const match = PATH.exec(pathname);
    if (!match) return false;
    const [, rawId, rawDatabase, refresh] = match;
    if (req.method !== (refresh ? 'POST' : 'GET')) {
      methodNotAllowed(res);
      return true;
    }
    const id = decodeURIComponent(rawId!);
    const database = decodeURIComponent(rawDatabase!);
    const connection = (await store.read()).connections.find((c) => c.id === id);
    if (!connection) {
      notFound(res, 'Bağlantı bulunamadı');
      return true;
    }
    try {
      const catalog = await (refresh ? catalogs.refresh(connection, database) : catalogs.get(connection, database));
      json(res, 200, catalog);
    } catch (err) {
      if (!(err instanceof TargetError)) throw err;
      json(res, 502, err.body);
    }
    return true;
  };
}
