import type { IncomingMessage, ServerResponse } from 'node:http';
import type pg from 'pg';
import {
  NESNE_YOK,
  aggregateDdl,
  fonksiyonDdl,
  matviewDdl,
  parseDdlRequest,
  sequenceDdl,
  viewDdl,
  type AggregateSatiri,
  type DdlIstegi,
  type DdlTuru,
  type DdlYaniti,
  type FonksiyonSatiri,
  type SequenceSatiri,
  type ViewSatiri,
} from '../core/ddl';
import type { SettingsStore } from './ayar-deposu';
import { catalogQuery, TargetError, targetQueryError, type PoolManager } from './havuzlar';
import { json, methodNotAllowed, notFound } from './http';

/**
 * Bir türün okuyucusu: katalogdan (adla, bind parametreleriyle) okur ve core'daki üreticiyle metni
 * kurar; nesne yoksa `null` (`404`). `search_path` boşken çalışır: `pg_get_*def` adları nitelikli.
 */
type Reader = (client: pg.ClientBase, istek: DdlIstegi) => Promise<string | null>;

/** View ve matview: `relkind` ile ayrılır; `pg_get_viewdef(oid, true)` biçimli metni verir. */
const VIEW_SQL = `SELECT n.nspname AS sema, c.relname AS ad, pg_catalog.pg_get_viewdef(c.oid, true) AS tanim,
    pg_catalog.obj_description(c.oid, 'pg_class') AS aciklama
  FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = $1 AND c.relname = $2 AND c.relkind = $3`;

const viewReader =
  (relkind: 'v' | 'm', generate: (row: ViewSatiri) => string): Reader =>
  async (client, { sema, ad }) => {
    const [row] = await catalogQuery<ViewSatiri>(client, VIEW_SQL, [sema, ad, relkind]);
    return row ? generate(row) : null;
  };

/**
 * `pg_proc` satırı adla ve kimlik argümanlarıyla seçilir: istek gezginin okuduğu
 * `pg_get_function_identity_arguments` metnini taşır (`OUT` argümanlar, prosedürde `IN` dahil),
 * `regprocedure` girdisiyle aynı biçimde değildir. `$4`: kabul edilen `prokind`'ler.
 */
const PROC_FROM = `FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = $1 AND p.proname = $2 AND pg_catalog.pg_get_function_identity_arguments(p.oid) = $3 AND p.prokind = ANY($4::"char"[])`;

const FUNCTION_SQL = `SELECT n.nspname AS sema, p.proname AS ad, pg_catalog.pg_get_function_identity_arguments(p.oid) AS "kimlikArgumanlari",
    pg_catalog.pg_get_functiondef(p.oid) AS tanim, pg_catalog.obj_description(p.oid, 'pg_proc') AS aciklama
  ${PROC_FROM}`;

/** Fonksiyon (window dahil) ve prosedür: `pg_get_functiondef` aggregate'te çalışmaz. */
const functionReader =
  (tur: FonksiyonSatiri['tur'], prokinds: string[]): Reader =>
  async (client, { sema, ad, argumanlar }) => {
    const [row] = await catalogQuery<Omit<FonksiyonSatiri, 'tur'>>(client, FUNCTION_SQL, [sema, ad, argumanlar, prokinds]);
    return row ? fonksiyonDdl({ ...row, tur }) : null;
  };

/** Aggregate: alanlar `pg_aggregate`'ten metin olarak; boş fonksiyon (`0`) `NULL`. */
const AGGREGATE_SQL = `SELECT n.nspname AS sema, p.proname AS ad, pg_catalog.pg_get_function_identity_arguments(p.oid) AS "kimlikArgumanlari",
    a.aggtransfn::text AS sfunc, pg_catalog.format_type(a.aggtranstype, NULL) AS stype,
    CASE WHEN a.aggfinalfn <> 0 THEN a.aggfinalfn::text END AS finalfunc,
    CASE WHEN a.aggcombinefn <> 0 THEN a.aggcombinefn::text END AS combinefunc,
    a.agginitval AS initcond, CASE WHEN a.aggsortop <> 0 THEN a.aggsortop::regoper::text END AS sortop,
    pg_catalog.obj_description(p.oid, 'pg_proc') AS aciklama
  FROM pg_catalog.pg_aggregate a JOIN pg_catalog.pg_proc p ON p.oid = a.aggfnoid JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = $1 AND p.proname = $2 AND pg_catalog.pg_get_function_identity_arguments(p.oid) = $3`;

const aggregateReader: Reader = async (client, { sema, ad, argumanlar }) => {
  const [row] = await catalogQuery<AggregateSatiri>(client, AGGREGATE_SQL, [sema, ad, argumanlar]);
  return row ? aggregateDdl(row) : null;
};

/**
 * Sequence: seçenekler `pg_sequences`'tan (sayılar `bigint`: metin gelir), sahip kolon `pg_depend`'den
 * (`a`: serial / `OWNED BY`, `i`: identity), açıklama `obj_description`'dan.
 */
const SEQUENCE_SQL = `SELECT s.schemaname AS sema, s.sequencename AS ad, pg_catalog.format_type(s.data_type, NULL) AS tip,
    s.increment_by AS artis, s.min_value AS "enKucuk", s.max_value AS "enBuyuk", s.start_value AS baslangic,
    s.cache_size AS onbellek, s.cycle AS dongu, t.relname AS "sahipTablo", a.attname AS "sahipKolon",
    coalesce(d.deptype = 'i', false) AS identity, pg_catalog.obj_description(c.oid, 'pg_class') AS aciklama
  FROM pg_catalog.pg_sequences s
  JOIN pg_catalog.pg_namespace n ON n.nspname = s.schemaname
  JOIN pg_catalog.pg_class c ON c.relnamespace = n.oid AND c.relname = s.sequencename AND c.relkind = 'S'
  LEFT JOIN pg_catalog.pg_depend d ON d.classid = 'pg_catalog.pg_class'::regclass AND d.objid = c.oid AND d.objsubid = 0
    AND d.refclassid = 'pg_catalog.pg_class'::regclass AND d.refobjsubid > 0 AND d.deptype IN ('a', 'i')
  LEFT JOIN pg_catalog.pg_class t ON t.oid = d.refobjid
  LEFT JOIN pg_catalog.pg_attribute a ON a.attrelid = d.refobjid AND a.attnum = d.refobjsubid
  WHERE s.schemaname = $1 AND s.sequencename = $2`;

const sequenceReader: Reader = async (client, { sema, ad }) => {
  const [row] = await catalogQuery<SequenceSatiri>(client, SEQUENCE_SQL, [sema, ad]);
  return row ? sequenceDdl(row) : null;
};

/** Tür → okuyucu. Yeni tür buraya bir okuyucu, `core/ddl.ts`'e bir üretici ekler. */
const READERS: Partial<Record<DdlTuru, Reader>> = {
  gorunum: viewReader('v', viewDdl),
  matview: viewReader('m', matviewDdl),
  fonksiyon: functionReader('fonksiyon', ['f', 'w']),
  prosedur: functionReader('prosedur', ['p']),
  aggregate: aggregateReader,
  sequence: sequenceReader,
};

const PATH = /^\/api\/baglantilar\/([^/]+)\/veritabanlari\/([^/]+)\/ddl$/;

/**
 * `GET …/veritabanlari/:db/ddl?tur=&sema=&ad=` (+ `argumanlar` / `tablo`): nesnenin DDL metni.
 * Hedefin havuzundan kısa süreli client (oturum sayılmaz), salt okunur transaction; `search_path`
 * transaction içinde boşaltılır. Hedef hatası katalog ucu gibi `502`.
 */
export function createDdlRoutes({ store, pools }: { store: SettingsStore; pools: PoolManager }) {
  return async function handle(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    const match = PATH.exec(pathname);
    if (!match) return false;
    if (req.method !== 'GET') {
      methodNotAllowed(res);
      return true;
    }
    const istek = parseDdlRequest(new URL(req.url ?? '/', 'http://127.0.0.1').searchParams);
    if (!istek) {
      json(res, 400, { hata: 'Geçersiz DDL isteği' });
      return true;
    }
    const read = READERS[istek.tur];
    if (!read) {
      json(res, 400, { hata: `Bu tür için DDL henüz yok: ${istek.tur}` });
      return true;
    }
    const id = decodeURIComponent(match[1]!);
    const database = decodeURIComponent(match[2]!);
    const connection = (await store.read()).connections.find((c) => c.id === id);
    if (!connection) {
      notFound(res, 'Bağlantı bulunamadı');
      return true;
    }
    try {
      const ddl = await pools.withClient(connection, database, async (client, discard) => {
        try {
          await client.query('BEGIN READ ONLY');
          await client.query("SET LOCAL search_path = ''");
          const text = await read(client, istek);
          await client.query('COMMIT');
          return text;
        } catch (err) {
          // Transaction açık kalmış olabilir: client pool'a dönmez.
          discard();
          throw targetQueryError(err, 'DDL');
        }
      });
      if (ddl === null) json(res, 404, { hata: NESNE_YOK });
      else json(res, 200, { ddl } satisfies DdlYaniti);
    } catch (err) {
      if (!(err instanceof TargetError)) throw err;
      json(res, 502, err.body);
    }
    return true;
  };
}
