import type { IncomingMessage, ServerResponse } from 'node:http';
import type pg from 'pg';
import {
  NESNE_YOK,
  aggregateDdl,
  fonksiyonDdl,
  indexDdl,
  matviewDdl,
  parseDdlRequest,
  sequenceDdl,
  tabloDdl,
  triggerDdl,
  viewDdl,
  type AggregateSatiri,
  type DdlIstegi,
  type DdlTuru,
  type DdlYaniti,
  type FonksiyonSatiri,
  type IndexSatiri,
  type KisitSatiri,
  type KolonSatiri,
  type SequenceSatiri,
  type TabloSatiri,
  type TriggerSatiri,
  type ViewSatiri,
} from '../core/ddl';
import type { SettingsStore } from './ayar-deposu';
import { catalogQuery, TargetError, targetQueryError, type PoolManager } from './havuzlar';
import { json, methodNotAllowed, notFound } from './http';

/**
 * Bir türün okuyucusu: katalogdan (adla, bind parametreleriyle) okur ve core'daki üreticiyle metni
 * kurar; nesne yoksa `null` (`404`). Metni okumadan önce `search_path`'i (transaction içinde)
 * boşaltır: `pg_get_*def` adları nitelikli verir.
 */
type Reader = (client: pg.ClientBase, istek: DdlIstegi) => Promise<string | null>;

async function clearSearchPath(client: pg.ClientBase): Promise<void> {
  await client.query("SET LOCAL search_path = ''");
}

/** Nesneyi doğrudan adla bulan okuyucu: `search_path` en başta boşaltılır. */
const qualified =
  (reader: Reader): Reader =>
  async (client, istek) => {
    await clearSearchPath(client);
    return reader(client, istek);
  };

/** View ve matview: `relkind` ile ayrılır; `pg_get_viewdef(oid, true)` biçimli metni verir. */
const VIEW_SQL = `SELECT n.nspname AS sema, c.relname AS ad, pg_catalog.pg_get_viewdef(c.oid, true) AS tanim,
    pg_catalog.obj_description(c.oid, 'pg_class') AS aciklama
  FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = $1 AND c.relname = $2 AND c.relkind = $3`;

/**
 * Bir ilişkinin index'leri (`$3` verilirse yalnızca o ad). Arkasında PK, unique ya da exclusion
 * constraint'i olan index'te constraint, index'in kendi tablosunda aranır (FK de `conindid` taşır).
 * İlişkinin listesinde ebeveynin index'inden türeyen partition index'leri (`pg_inherits`) okunmaz:
 * partition oluşturulurken kendiliğinden kurulurlar.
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
  WHERE n.nspname = $1 AND c.relname = $2${
    adla ? ' AND ic.relname = $3' : ' AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_inherits ih WHERE ih.inhrelid = i.indexrelid)'
  }
  ORDER BY ic.relname`;

/**
 * Bir ilişkinin trigger'ları (`$3` verilirse yalnızca o ad); iç trigger'lar (`tgisinternal`) okunmaz.
 * İlişkinin listesinde ebeveynin trigger'ından kopyalananlar (`pg_depend` `P`, Postgres 13+; daha eskide
 * iç trigger'dırlar) okunmaz: partition oluşturulurken kendiliğinden kurulurlar.
 */
const triggerSql = (adla: boolean) => `SELECT n.nspname AS sema, c.relname AS tablo, t.tgname AS ad,
    pg_catalog.pg_get_triggerdef(t.oid, true) AS tanim, pg_catalog.obj_description(t.oid, 'pg_trigger') AS aciklama
  FROM pg_catalog.pg_trigger t
  JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE NOT t.tgisinternal AND n.nspname = $1 AND c.relname = $2${
    adla
      ? ' AND t.tgname = $3'
      : ` AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_depend d WHERE d.classid = 'pg_catalog.pg_trigger'::regclass
    AND d.objid = t.oid AND d.refclassid = 'pg_catalog.pg_trigger'::regclass AND d.deptype = 'P')`
  }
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

/**
 * Tablo, bölümlü tablo ve foreign tablo. Partition'ın ebeveyni `pg_inherits`'ten, sınırı
 * `relpartbound`'dan; foreign tablonun sunucusu ve seçenekleri (`text[]`) `pg_foreign_table`'dan.
 */
const TABLE_SQL = `SELECT n.nspname AS sema, c.relname AS ad, c.relkind::text AS tur,
    CASE WHEN c.relkind = 'p' THEN pg_catalog.pg_get_partkeydef(c.oid) END AS "bolumAnahtari",
    pn.nspname AS "ebeveynSema", pc.relname AS "ebeveynAd",
    CASE WHEN c.relispartition THEN pg_catalog.pg_get_expr(c.relpartbound, c.oid) END AS "bolumSiniri",
    fs.srvname AS sunucu, ft.ftoptions AS secenekler, pg_catalog.obj_description(c.oid, 'pg_class') AS aciklama
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  LEFT JOIN pg_catalog.pg_inherits ih ON c.relispartition AND ih.inhrelid = c.oid
  LEFT JOIN pg_catalog.pg_class pc ON pc.oid = ih.inhparent
  LEFT JOIN pg_catalog.pg_namespace pn ON pn.oid = pc.relnamespace
  LEFT JOIN pg_catalog.pg_foreign_table ft ON ft.ftrelid = c.oid
  LEFT JOIN pg_catalog.pg_foreign_server fs ON fs.oid = ft.ftserver
  WHERE n.nspname = $1 AND c.relname = $2 AND c.relkind IN ('r', 'p', 'f')`;

/** Kolonlar `attnum` sırasıyla; varsayılan ve generated ifadesi aynı `pg_attrdef` satırından. */
const COLUMNS_SQL = `SELECT a.attname AS ad, pg_catalog.format_type(a.atttypid, a.atttypmod) AS tip,
    cn.nspname AS "collationSema", co.collname AS collation, a.attcollation = ty.typcollation AS "tipCollationu",
    CASE WHEN a.attgenerated = '' THEN pg_catalog.pg_get_expr(ad.adbin, ad.adrelid) END AS varsayilan,
    CASE WHEN a.attgenerated <> '' THEN pg_catalog.pg_get_expr(ad.adbin, ad.adrelid) END AS generated,
    NULLIF(a.attgenerated::text, '') AS "generatedTur", NULLIF(a.attidentity::text, '') AS identity,
    a.attnotnull AS "notNull", pg_catalog.col_description(a.attrelid, a.attnum) AS aciklama
  FROM pg_catalog.pg_attribute a
  JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_catalog.pg_type ty ON ty.oid = a.atttypid
  LEFT JOIN pg_catalog.pg_collation co ON co.oid = a.attcollation
  LEFT JOIN pg_catalog.pg_namespace cn ON cn.oid = co.collnamespace
  LEFT JOIN pg_catalog.pg_attrdef ad ON ad.adrelid = a.attrelid AND ad.adnum = a.attnum
  WHERE n.nspname = $1 AND c.relname = $2 AND a.attnum > 0 AND NOT a.attisdropped
  ORDER BY a.attnum`;

/**
 * Tablonun kendi constraint'leri: NOT NULL (`n`, kolonda yazılır) ve constraint trigger'ları (`t`)
 * dışında; ebeveynden gelenler (`conislocal` değil) ve partition'lar için kopyalananlar (`conparentid`) okunmaz.
 */
const CONSTRAINTS_SQL = `SELECT con.conname AS ad, con.contype::text AS tur, pg_catalog.pg_get_constraintdef(con.oid, true) AS tanim,
    pg_catalog.obj_description(con.oid, 'pg_constraint') AS aciklama
  FROM pg_catalog.pg_constraint con
  JOIN pg_catalog.pg_class c ON c.oid = con.conrelid
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = $1 AND c.relname = $2 AND con.contype IN ('p', 'u', 'c', 'f', 'x') AND con.conislocal AND con.conparentid = 0`;

const tableReader: Reader = async (client, { sema, ad }) => {
  const [tablo] = await catalogQuery<TabloSatiri>(client, TABLE_SQL, [sema, ad]);
  if (!tablo) return null;
  const params = [sema, ad];
  return tabloDdl({
    tablo,
    kolonlar: await catalogQuery<KolonSatiri>(client, COLUMNS_SQL, params),
    kisitlar: await catalogQuery<KisitSatiri>(client, CONSTRAINTS_SQL, params),
    indexler: await catalogQuery<IndexSatiri>(client, ILISKI_INDEXLERI, params),
    triggerlar: await catalogQuery<TriggerSatiri>(client, ILISKI_TRIGGERLARI, params),
  });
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
 * `pg_proc` satırı adla ve kimlik argümanlarıyla seçilir: istek gezginin okuduğu
 * `pg_get_function_identity_arguments` metnini taşır (`OUT` argümanlar, prosedürde `IN` dahil),
 * `regprocedure` girdisiyle aynı biçimde değildir. `$4`: kabul edilen `prokind`'ler.
 */
const PROC_LOOKUP_SQL = `SELECT p.oid::text AS oid FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = $1 AND p.proname = $2 AND pg_catalog.pg_get_function_identity_arguments(p.oid) = $3 AND p.prokind = ANY($4::"char"[])`;

/**
 * Fonksiyonun OID'i, katalogla aynı metni üretmek için `search_path` boşaltılmadan aranır: katalog
 * okuması oturumun `search_path`'iyle çalışır, kullanıcı tipi (`x mytype`) yolda olunca niteliksizdir.
 * Ardından yol boşaltılır: DDL metni nitelikli okunur.
 */
async function lookupProc(client: pg.ClientBase, { sema, ad, argumanlar }: DdlIstegi, prokinds: string[]): Promise<string | null> {
  const [row] = await catalogQuery<{ oid: string }>(client, PROC_LOOKUP_SQL, [sema, ad, argumanlar, prokinds]);
  await clearSearchPath(client);
  return row?.oid ?? null;
}

const FUNCTION_SQL = `SELECT n.nspname AS sema, p.proname AS ad, pg_catalog.pg_get_function_identity_arguments(p.oid) AS "kimlikArgumanlari",
    pg_catalog.pg_get_functiondef(p.oid) AS tanim, pg_catalog.obj_description(p.oid, 'pg_proc') AS aciklama
  FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
  WHERE p.oid = $1::oid`;

/** Fonksiyon (window dahil) ve prosedür: `pg_get_functiondef` aggregate'te çalışmaz. */
const functionReader =
  (tur: FonksiyonSatiri['tur'], prokinds: string[]): Reader =>
  async (client, istek) => {
    const oid = await lookupProc(client, istek, prokinds);
    if (oid === null) return null;
    const [row] = await catalogQuery<Omit<FonksiyonSatiri, 'tur'>>(client, FUNCTION_SQL, [oid]);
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
  WHERE p.oid = $1::oid`;

const aggregateReader: Reader = async (client, istek) => {
  const oid = await lookupProc(client, istek, ['a']);
  if (oid === null) return null;
  const [row] = await catalogQuery<AggregateSatiri>(client, AGGREGATE_SQL, [oid]);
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
const READERS: Record<DdlTuru, Reader> = {
  tablo: qualified(tableReader),
  gorunum: qualified(viewReader),
  matview: qualified(matviewReader),
  fonksiyon: functionReader('fonksiyon', ['f', 'w']),
  prosedur: functionReader('prosedur', ['p']),
  aggregate: aggregateReader,
  sequence: qualified(sequenceReader),
  index: qualified(indexReader),
  trigger: qualified(triggerReader),
};

const PATH = /^\/api\/baglantilar\/([^/]+)\/veritabanlari\/([^/]+)\/ddl$/;

/**
 * `GET …/veritabanlari/:db/ddl?tur=&sema=&ad=` (+ `argumanlar` / `tablo`): nesnenin DDL metni.
 * Hedefin havuzundan kısa süreli client (oturum sayılmaz), salt okunur transaction; `search_path`
 * okuyucuda, transaction içinde boşaltılır. Hedef hatası katalog ucu gibi `502`.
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
