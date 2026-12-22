import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ddlSearchParams, type DdlIstegi } from '../core/ddl';
import { startFakePostgres, type FakePostgres } from './test/sahte-postgres';
import { createFakeClock } from './test/sahte-saat';
import { describePg, pgUrl, startTestServer, type TestServer } from './test/sunucu';
import { addFakeConnection } from './test/yardimcilar';

let t: TestServer;
let fake: FakePostgres;

beforeEach(async () => {
  fake = await startFakePostgres({ password: 'gizli' });
  fake.extendedResultFor = (sql, params) =>
    sql.includes('pg_get_viewdef') && params[0] === 'public' && params[1] === 'ozet'
      ? { columns: ['sema', 'ad', 'tanim', 'aciklama'], rows: [['public', 'ozet', ' SELECT 1;', null]], command: 'SELECT 1' }
      : undefined;
  t = await startTestServer({ clock: createFakeClock() });
});
afterEach(async () => {
  await t.close();
  await fake.close();
});

const ddlUrl = (id: string, query: string, database = 'postgres') => `/api/baglantilar/${id}/veritabanlari/${database}/ddl?${query}`;
const ddlQuery = (istek: DdlIstegi) => new URLSearchParams(ddlSearchParams(istek)).toString();
const view = (ad: string, sema = 'public'): DdlIstegi => ({ tur: 'gorunum', sema, ad });

describe('DDL ucu: sahte Postgres', () => {
  it('view DDL’i 200 { ddl }; adlar bind parametresiyle gider, search_path transaction içinde boşaltılır', async () => {
    const id = await addFakeConnection(t, fake.port);
    const res = await t.api('GET', ddlUrl(id, ddlQuery(view('ozet'))));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ddl: 'CREATE OR REPLACE VIEW public.ozet AS\n SELECT 1;\n' });
    expect(fake.parameters.at(-1)?.slice(0, 2)).toEqual(['public', 'ozet']);
    const begin = fake.queries.findIndex((q) => q.startsWith('BEGIN'));
    const searchPath = fake.queries.findIndex((q) => q.includes('search_path'));
    const read = fake.queries.findIndex((q) => q.includes('pg_get_viewdef'));
    expect(begin).toBeGreaterThanOrEqual(0);
    expect(searchPath).toBeGreaterThan(begin);
    expect(read).toBeGreaterThan(searchPath);
    expect(fake.queries[searchPath]).toMatch(/SET LOCAL search_path/);
    expect(fake.queries[read]).not.toContain('ozet');
  });

  it('fonksiyon: şema, ad ve kimlik argümanları bind parametresiyle, search_path boşaltılmadan aranır; açıklama imzayla', async () => {
    fake.extendedResultFor = (sql, params) => {
      if (sql.includes('p.prokind = ANY') && params.slice(0, 3).join('|') === 'public|topla|a integer' && String(params[3]).includes('f'))
        return { columns: ['oid'], rows: [['42']], command: 'SELECT 1' };
      if (sql.includes('pg_get_functiondef') && params[0] === '42')
        return {
          columns: ['sema', 'ad', 'kimlikArgumanlari', 'tanim', 'aciklama'],
          rows: [['public', 'topla', 'a integer', 'CREATE OR REPLACE FUNCTION public.topla(a integer)\n', 'Toplar']],
          command: 'SELECT 1',
        };
      return undefined;
    };
    const id = await addFakeConnection(t, fake.port);
    const istek: DdlIstegi = { tur: 'fonksiyon', sema: 'public', ad: 'topla', argumanlar: 'a integer' };
    const res = await t.api('GET', ddlUrl(id, ddlQuery(istek)));
    expect(res.status).toBe(200);
    expect(res.body.ddl).toBe("CREATE OR REPLACE FUNCTION public.topla(a integer);\n\nCOMMENT ON FUNCTION public.topla(a integer) IS 'Toplar';\n");
    const lookup = fake.queries.findIndex((q) => q.includes('p.prokind = ANY'));
    const searchPath = fake.queries.findIndex((q) => q.includes('search_path'));
    const read = fake.queries.findIndex((q) => q.includes('pg_get_functiondef'));
    expect(lookup).toBeLessThan(searchPath);
    expect(searchPath).toBeLessThan(read);
    const other = await t.api('GET', ddlUrl(id, ddlQuery({ ...istek, argumanlar: 'a numeric' })));
    expect(other.status).toBe(404);
    expect((await t.api('GET', ddlUrl(id, ddlQuery({ ...istek, tur: 'aggregate' })))).status).toBe(404);
  });

  it('erişim anahtarı olmadan 401', async () => {
    const id = await addFakeConnection(t, fake.port);
    expect((await t.request(ddlUrl(id, ddlQuery(view('ozet'))))).status).toBe(401);
  });

  it('nesne yoksa 404 { hata: nesne-yok }', async () => {
    const id = await addFakeConnection(t, fake.port);
    const res = await t.api('GET', ddlUrl(id, ddlQuery(view('yok'))));
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ hata: 'nesne-yok' });
  });

  it('geçersiz parametre 400 ve hedefe bağlanılmaz; bilinmeyen bağlantı 404, yanlış yöntem 405', async () => {
    const id = await addFakeConnection(t, fake.port);
    expect((await t.api('GET', ddlUrl(id, 'tur=gorunum&sema=public'))).status).toBe(400);
    expect((await t.api('GET', ddlUrl(id, 'tur=bilinmez&sema=public&ad=v'))).status).toBe(400);
    expect((await t.api('GET', ddlUrl(id, 'tur=index&sema=public&ad=i'))).status).toBe(400);
    expect(fake.attempts).toEqual([]);
    const missing = await t.api('GET', ddlUrl('yok', ddlQuery(view('ozet'))));
    expect(missing.status).toBe(404);
    expect(missing.body.hata).not.toBe('nesne-yok');
    expect((await t.api('POST', ddlUrl(id, ddlQuery(view('ozet'))))).status).toBe(405);
  });

  it('Postgres hatası mevcut hedef hatası biçimiyle (502, kod ve Postgres mesajı)', async () => {
    fake.failOn = (sql) => (sql.includes('pg_get_viewdef') ? { code: '42501', message: 'permission denied for schema gizli' } : undefined);
    const id = await addFakeConnection(t, fake.port);
    const res = await t.api('GET', ddlUrl(id, ddlQuery(view('ozet'))));
    expect(res.status).toBe(502);
    expect(res.body.hata).toContain('permission denied for schema gizli');
  });

  it('hedefe bağlanılamazsa katalog ucu gibi 502 ve nedeni (şifre penceresi kodu)', async () => {
    const id = await addFakeConnection(t, fake.port, { password: 'yanlis' });
    const res = await t.api('GET', ddlUrl(id, ddlQuery(view('ozet'))));
    expect(res.status).toBe(502);
    expect(res.body.kod).toBe('28P01');
  });
});

describePg('DDL ucu: gerçek Postgres', () => {
  const real = new URL(pgUrl ?? 'postgres://localhost');
  const conn = {
    host: real.hostname,
    port: Number(real.port || 5432),
    user: decodeURIComponent(real.username),
    password: decodeURIComponent(real.password),
    database: decodeURIComponent(real.pathname.slice(1)) || 'postgres',
  };
  const SCHEMA = 'tezgah_ddl';
  const OTHER = 'tezgah_ddl_diger';
  const DOMAIN = 'public.tezgah_ddl_pozitif';
  let admin: pg.Client;

  /** Fixture: başka şemadaki tabloya başvuran view, açıklamalı ve tırnak gerektiren adlı matview. */
  async function createFixture() {
    await admin.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await admin.query(`CREATE SCHEMA ${SCHEMA}`);
    await admin.query(`CREATE VIEW ${SCHEMA}.musteri_ozet AS SELECT id, ad FROM ${OTHER}.musteri WHERE id > 0`);
    await admin.query(`COMMENT ON VIEW ${SCHEMA}.musteri_ozet IS 'Müşteri''lerin özeti'`);
    await admin.query(`CREATE MATERIALIZED VIEW ${SCHEMA}."Aylık Toplam" AS SELECT count(*) AS adet FROM ${OTHER}.musteri`);
    await admin.query(`COMMENT ON MATERIALIZED VIEW ${SCHEMA}."Aylık Toplam" IS 'Aylık'`);
    // Fonksiyonlar: iki aşırı yükleme (biri DEFAULT'lu), OUT argümanlı, SETOF, window, prosedür.
    await admin.query(`CREATE FUNCTION ${SCHEMA}.topla(a integer, b integer DEFAULT 0) RETURNS integer LANGUAGE sql AS 'SELECT a + b'`);
    await admin.query(`CREATE FUNCTION ${SCHEMA}.topla(a numeric, b numeric) RETURNS numeric LANGUAGE sql AS 'SELECT a + b'`);
    await admin.query(`COMMENT ON FUNCTION ${SCHEMA}.topla(integer, integer) IS 'tam sayı'`);
    await admin.query(`COMMENT ON FUNCTION ${SCHEMA}.topla(numeric, numeric) IS 'ondalık'`);
    await admin.query(`CREATE FUNCTION ${SCHEMA}.bol(a integer, b integer, OUT bolum integer, OUT kalan integer) LANGUAGE sql AS 'SELECT a / b, a % b'`);
    await admin.query(`CREATE FUNCTION ${SCHEMA}.sayilar(n integer) RETURNS SETOF integer LANGUAGE sql AS 'SELECT generate_series(1, n)'`);
    await admin.query(`CREATE FUNCTION ${SCHEMA}.sira() RETURNS bigint LANGUAGE internal WINDOW IMMUTABLE AS 'window_row_number'`);
    await admin.query(`CREATE PROCEDURE ${SCHEMA}."Arşivle"(gun integer) LANGUAGE sql AS 'SELECT gun'`);
    await admin.query(`COMMENT ON PROCEDURE ${SCHEMA}."Arşivle"(integer) IS 'Eski kayıtlar'`);
    // Aggregate'ler: şemadaki durum ve son fonksiyonuyla, iki aşırı yükleme; COMBINEFUNC ve SORTOP'lu.
    await admin.query(`CREATE FUNCTION ${SCHEMA}.ort_adim(numeric[], numeric) RETURNS numeric[] LANGUAGE sql AS 'SELECT array_append($1, $2)'`);
    await admin.query(`CREATE FUNCTION ${SCHEMA}.ort_son(numeric[]) RETURNS numeric LANGUAGE sql AS 'SELECT avg(x) FROM unnest($1) x'`);
    await admin.query(`CREATE AGGREGATE ${SCHEMA}.ort(numeric) (SFUNC = ${SCHEMA}.ort_adim, STYPE = numeric[], FINALFUNC = ${SCHEMA}.ort_son, INITCOND = '{}')`);
    await admin.query(`CREATE AGGREGATE ${SCHEMA}.ort(integer) (SFUNC = int4pl, STYPE = integer, INITCOND = '0')`);
    await admin.query(`COMMENT ON AGGREGATE ${SCHEMA}.ort(numeric) IS 'Ortalama'`);
    await admin.query(`CREATE AGGREGATE ${SCHEMA}.enbuyuk(integer) (SFUNC = int4larger, STYPE = integer, COMBINEFUNC = int4larger, SORTOP = >)`);
    // search_path'teki şemada kullanıcı tipi argümanlı fonksiyon: katalog tipi niteliksiz gösterir.
    await admin.query(`CREATE FUNCTION ${SCHEMA}.kare(x ${DOMAIN}) RETURNS integer LANGUAGE sql AS 'SELECT x * x'`);
  }

  beforeAll(async () => {
    admin = new pg.Client(conn);
    await admin.connect();
    await admin.query(`DROP SCHEMA IF EXISTS ${OTHER} CASCADE`);
    await admin.query(`CREATE SCHEMA ${OTHER}`);
    await admin.query(`CREATE TABLE ${OTHER}.musteri (id int PRIMARY KEY, ad text)`);
    await admin.query(`DROP DOMAIN IF EXISTS ${DOMAIN} CASCADE`);
    await admin.query(`CREATE DOMAIN ${DOMAIN} AS integer CHECK (VALUE > 0)`);
    await createFixture();
  });
  afterAll(async () => {
    await admin.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await admin.query(`DROP SCHEMA IF EXISTS ${OTHER} CASCADE`);
    await admin.query(`DROP DOMAIN IF EXISTS ${DOMAIN} CASCADE`);
    await admin.end();
  });

  const objects: DdlIstegi[] = [
    { tur: 'gorunum', sema: SCHEMA, ad: 'musteri_ozet' },
    { tur: 'matview', sema: SCHEMA, ad: 'Aylık Toplam' },
    // Gidiş-dönüşte bu sırayla çalıştırılır: aggregate'ler fonksiyonlardan sonra.
    { tur: 'fonksiyon', sema: SCHEMA, ad: 'topla', argumanlar: 'a integer, b integer' },
    { tur: 'fonksiyon', sema: SCHEMA, ad: 'topla', argumanlar: 'a numeric, b numeric' },
    { tur: 'fonksiyon', sema: SCHEMA, ad: 'bol', argumanlar: 'a integer, b integer, OUT bolum integer, OUT kalan integer' },
    { tur: 'fonksiyon', sema: SCHEMA, ad: 'sayilar', argumanlar: 'n integer' },
    { tur: 'fonksiyon', sema: SCHEMA, ad: 'sira', argumanlar: '' },
    { tur: 'prosedur', sema: SCHEMA, ad: 'Arşivle', argumanlar: 'IN gun integer' },
    { tur: 'fonksiyon', sema: SCHEMA, ad: 'ort_adim', argumanlar: 'numeric[], numeric' },
    { tur: 'fonksiyon', sema: SCHEMA, ad: 'ort_son', argumanlar: 'numeric[]' },
    { tur: 'aggregate', sema: SCHEMA, ad: 'ort', argumanlar: 'numeric' },
    { tur: 'aggregate', sema: SCHEMA, ad: 'ort', argumanlar: 'integer' },
    { tur: 'aggregate', sema: SCHEMA, ad: 'enbuyuk', argumanlar: 'integer' },
    // Katalogun gösterdiği metin (oturumun search_path'iyle): tip niteliksiz.
    { tur: 'fonksiyon', sema: SCHEMA, ad: 'kare', argumanlar: 'x tezgah_ddl_pozitif' },
  ];

  async function readAll(id: string): Promise<string[]> {
    const out: string[] = [];
    for (const o of objects) {
      const res = await t.api('GET', ddlUrl(id, ddlQuery(o), encodeURIComponent(conn.database)));
      expect(res.status, `${o.tur} ${o.ad}`).toBe(200);
      out.push(res.body.ddl);
    }
    return out;
  }

  it('gidiş-dönüş: oku → şemayı düşür → okunan metni çalıştır → yeniden oku → aynı; başka şemadaki tablo nitelikli', async () => {
    const res = await t.api('POST', '/api/baglantilar', { name: 'Gerçek', sslmode: 'prefer', ...conn });
    const id = res.body.connection.id;
    const first = await readAll(id);
    expect(first[0]).toContain(`CREATE OR REPLACE VIEW ${SCHEMA}.musteri_ozet AS`);
    expect(first[0]).toContain(`FROM ${OTHER}.musteri`);
    expect(first[0]).toContain(`COMMENT ON VIEW ${SCHEMA}.musteri_ozet IS 'Müşteri''lerin özeti';`);
    expect(first[1]).toContain(`CREATE MATERIALIZED VIEW ${SCHEMA}."Aylık Toplam" AS`);
    expect(first[1]).toContain(`COMMENT ON MATERIALIZED VIEW ${SCHEMA}."Aylık Toplam" IS 'Aylık';`);
    // Her istekte doğru aşırı yükleme gelir.
    expect(first[2]).toMatch(new RegExp(`^CREATE OR REPLACE FUNCTION ${SCHEMA}\\.topla\\(a integer, b integer DEFAULT 0\\)`));
    expect(first[2]).toContain(`COMMENT ON FUNCTION ${SCHEMA}.topla(a integer, b integer) IS 'tam sayı';`);
    expect(first[3]).toContain(`FUNCTION ${SCHEMA}.topla(a numeric, b numeric)`);
    expect(first[3]).toContain(`IS 'ondalık';`);
    expect(first[4]).toContain(`FUNCTION ${SCHEMA}.bol(a integer, b integer, OUT bolum integer, OUT kalan integer)`);
    expect(first[5]).toContain('RETURNS SETOF integer');
    expect(first[6]).toContain('WINDOW');
    expect(first[7]).toContain(`CREATE OR REPLACE PROCEDURE ${SCHEMA}."Arşivle"(IN gun integer)`);
    expect(first[7]).toContain(`COMMENT ON PROCEDURE ${SCHEMA}."Arşivle"(IN gun integer) IS 'Eski kayıtlar';`);
    expect(first[10]).toBe(
      `CREATE AGGREGATE ${SCHEMA}.ort(numeric) (\n    SFUNC = ${SCHEMA}.ort_adim,\n    STYPE = numeric[],\n    FINALFUNC = ${SCHEMA}.ort_son,\n    INITCOND = '{}'\n);\n\n` +
        `COMMENT ON AGGREGATE ${SCHEMA}.ort(numeric) IS 'Ortalama';\n`,
    );
    expect(first[11]).toBe(`CREATE AGGREGATE ${SCHEMA}.ort(integer) (\n    SFUNC = int4pl,\n    STYPE = integer,\n    INITCOND = '0'\n);\n`);
    expect(first[12]).toBe(`CREATE AGGREGATE ${SCHEMA}.enbuyuk(integer) (\n    SFUNC = int4larger,\n    STYPE = integer,\n    COMBINEFUNC = int4larger,\n    SORTOP = OPERATOR(pg_catalog.>)\n);\n`);
    // Tip DDL'de nitelikli: metin search_path'e bakmadan çalışır.
    expect(first[13]).toContain(`FUNCTION ${SCHEMA}.kare(x ${DOMAIN})`);

    await admin.query(`DROP SCHEMA ${SCHEMA} CASCADE`);
    await admin.query(`CREATE SCHEMA ${SCHEMA}`);
    // Okunan metin, search_path'e bakmadan (adlar nitelikli) çalışmalı.
    await admin.query(`SET search_path = pg_catalog`);
    for (const ddl of first) await admin.query(ddl);
    await admin.query('RESET search_path');

    expect(await readAll(id)).toEqual(first);
  });

  it('katalogun verdiği kimlik argümanlarıyla istenen fonksiyonun DDL’i gelir (search_path’teki kullanıcı tipi)', async () => {
    const res = await t.api('POST', '/api/baglantilar', { name: 'Gerçek', sslmode: 'prefer', ...conn });
    const id = res.body.connection.id;
    await t.api('PUT', `/api/baglantilar/${id}/veritabani-secimi`, [{ database: conn.database, schemas: [SCHEMA] }]);
    const katalog = await t.api('GET', `/api/baglantilar/${id}/veritabanlari/${encodeURIComponent(conn.database)}/katalog`);
    const kare = (katalog.body.fonksiyonlar as { sema: string; ad: string; kimlikArgumanlari: string }[]).find((f) => f.sema === SCHEMA && f.ad === 'kare');
    expect(kare?.kimlikArgumanlari).toBe('x tezgah_ddl_pozitif');
    const ddl = await t.api('GET', ddlUrl(id, ddlQuery({ tur: 'fonksiyon', sema: SCHEMA, ad: 'kare', argumanlar: kare!.kimlikArgumanlari }), encodeURIComponent(conn.database)));
    expect(ddl.status).toBe(200);
    expect(ddl.body.ddl).toContain(`FUNCTION ${SCHEMA}.kare(x ${DOMAIN})`);
  });

  it('nesne yoksa 404 nesne-yok (adla aranır, sözdizimi hatası değil)', async () => {
    const res = await t.api('POST', '/api/baglantilar', { name: 'Gerçek', sslmode: 'prefer', ...conn });
    const id = res.body.connection.id;
    const out = await t.api('GET', ddlUrl(id, ddlQuery({ tur: 'gorunum', sema: SCHEMA, ad: 'yok"; DROP' }), encodeURIComponent(conn.database)));
    expect(out.status).toBe(404);
    expect(out.body).toEqual({ hata: 'nesne-yok' });
  });
});
