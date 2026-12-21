import type { IncomingMessage, ServerResponse } from 'node:http';
import type pg from 'pg';
import {
  NESNE_YOK,
  indexDdl,
  matviewDdl,
  parseDdlRequest,
  sequenceDdl,
  triggerDdl,
  viewDdl,
  type DdlIstegi,
  type DdlTuru,
  type DdlYaniti,
  type IndexSatiri,
  type SequenceSatiri,
  type TriggerSatiri,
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

/**
 * Bir ilişkinin index'leri (`$3` verilirse yalnızca o ad). Arkasında PK, unique ya da exclusion
 * constraint'i olan index'te constraint, index'in kendi tablosunda aranır (FK de `conindid` taşır).
 */
const indexSql = (adla: boolean) => `SELECT n.nspname AS sema, c.relname AS tablo, ic.relname AS ad,
    pg_catalog.pg_get_indexdef(i.indexrelid) AS tanim, pg_catalog.obj_description(i.indexrelid, 'pg_class') AS aciklama,
    con.conname AS "kisitAdi", pg_catalog.pg_get_constraintdef(con.oid, true) AS "kisitTanimi",
    pg_catalog.obj_description(con.oid, 'pg_constraint') AS "kisitAciklamasi"
  FROM pg_catalog.pg_index i
  JOIN pg_catalog.pg_class ic ON ic.oid = i.indexrelid
  JOIN pg_catalog.pg_class c ON c.oid = i.indrelid
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  LEFT JOIN pg_catalog.pg_constraint con ON con.conindid = i.indexrelid AND con.conrelid = i.indrelid AND con.contype IN ('p', 'u', 'x')
  WHERE n.nspname = $1 AND c.relname = $2${adla ? ' AND ic.relname = $3' : ''}
  ORDER BY ic.relname`;

/** Bir ilişkinin trigger'ları (`$3` verilirse yalnızca o ad); iç trigger'lar (`tgisinternal`) okunmaz. */
const triggerSql = (adla: boolean) => `SELECT n.nspname AS sema, c.relname AS tablo, t.tgname AS ad,
    pg_catalog.pg_get_triggerdef(t.oid, true) AS tanim, pg_catalog.obj_description(t.oid, 'pg_trigger') AS aciklama
  FROM pg_catalog.pg_trigger t
  JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE NOT t.tgisinternal AND n.nspname = $1 AND c.relname = $2${adla ? ' AND t.tgname = $3' : ''}
  ORDER BY t.tgname`;

const ILISKI_INDEXLERI = indexSql(false);
const TEK_INDEX = indexSql(true);
const ILISKI_TRIGGERLARI = triggerSql(false);
const TEK_TRIGGER = triggerSql(true);

const viewReader: Reader = async (client, { sema, ad }) => {
  const [row] = await catalogQuery<ViewSatiri>(client, VIEW_SQL, [sema, ad, 'v']);
  if (!row) return null;
  return viewDdl(row, await catalogQuery<TriggerSatiri>(client, ILISKI_TRIGGERLARI, [sema, ad]));
};

const matviewReader: Reader = async (client, { sema, ad }) => {
  const [row] = await catalogQuery<ViewSatiri>(client, VIEW_SQL, [sema, ad, 'm']);
  if (!row) return null;
  return matviewDdl(row, await catalogQuery<IndexSatiri>(client, ILISKI_INDEXLERI, [sema, ad]));
};

/** Index ve trigger: aynı ad başka tablolarda da olabilir (trigger), tablo adıyla seçilir. */
const indexReader: Reader = async (client, { sema, ad, tablo }) => {
  const [row] = await catalogQuery<IndexSatiri>(client, TEK_INDEX, [sema, tablo ?? '', ad]);
  return row ? indexDdl(row) : null;
};

const triggerReader: Reader = async (client, { sema, ad, tablo }) => {
  const [row] = await catalogQuery<TriggerSatiri>(client, TEK_TRIGGER, [sema, tablo ?? '', ad]);
  return row ? triggerDdl(row) : null;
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
  gorunum: viewReader,
  matview: matviewReader,
  sequence: sequenceReader,
  index: indexReader,
  trigger: triggerReader,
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
