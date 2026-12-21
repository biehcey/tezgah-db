import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startFakePostgres, type FakePostgres, type FakeResult } from './test/sahte-postgres';
import { createFakeClock } from './test/sahte-saat';
import { describePg, pgUrl, startTestServer, type TestServer, type TestSocket } from './test/sunucu';
import { addFakeConnection } from './test/yardimcilar';

let t: TestServer;
let fake: FakePostgres;

const RELATION_COLUMNS = ['sema', 'ad', 'tur', 'satir', 'kolon', 'tip', 'tip_oid', 'not_null', 'varsayilan', 'uretilmis', 'pk_sira'];

/** Sahte sunucunun katalog satırları; testler değiştirebilir. */
let schemas: string[];
let firstSchema: string;
let relationRows: (string | null)[][];
let fkRows: (string | null)[][];

const FK_COLUMNS = ['ad', 'kaynak_sema', 'kaynak_ad', 'hedef_sema', 'hedef_ad', 'kaynak_kolon', 'hedef_kolon', 'sira'];
let indexRows: (string | null)[][];
let triggerRows: (string | null)[][];

const result = (columns: string[], rows: (string | null)[][]): FakeResult => ({ columns, rows, command: `SELECT ${rows.length}` });

beforeEach(async () => {
  fake = await startFakePostgres({ password: 'gizli' });
  schemas = ['app', 'information_schema', 'pg_catalog', 'public'];
  firstSchema = 'public';
  relationRows = [
    ['public', 'users', 'r', '42', 'id', 'integer', '23', 't', 't', '', '1'],
    ['public', 'users', 'r', '42', 'ad', 'character varying(20)', '1043', 'f', 'f', '', null],
    ['public', 'users', 'r', '42', 'tam_ad', 'text', '25', 'f', 't', 's', null],
    ['public', 'bos_view', 'v', '-1', null, null, null, null, null, null, null],
    ['app', 'kalem', 'r', '-1', 'siparis', 'integer', '23', 't', 'f', '', '2'],
    ['app', 'kalem', 'r', '-1', 'sira', 'integer', '23', 't', 'f', '', '1'],
  ];
  fkRows = [
    ['kalem_siparis_fk', 'app', 'kalem', 'public', 'users', 'siparis', 'id', '1'],
  ];
  indexRows = [
    ['public', 'users', 'users_pkey', 'p'],
    ['public', 'users', 'users_ad', null],
  ];
  triggerRows = [['public', 'users', 'denetim']];
  fake.resultFor = (sql) => {
    // Index sorgusu `pg_constraint` de içerir: FK sorgusundan önce.
    if (sql.includes('pg_catalog.pg_index') && !sql.includes('pg_catalog.pg_attribute')) return result(['sema', 'iliski', 'ad', 'kisit'], indexRows);
    if (sql.includes('pg_catalog.pg_trigger')) return result(['sema', 'iliski', 'ad'], triggerRows);
    if (sql.includes('pg_catalog.pg_constraint')) return result(FK_COLUMNS, fkRows);
    // Sequence sorgusu da `pg_attribute` içerir: ondan önce.
    if (sql.includes('pg_catalog.pg_depend')) return result(['sema', 'ad', 'sahip_tablo', 'sahip_kolon', 'identity'], []);
    if (sql.includes('pg_catalog.pg_attribute')) return result(RELATION_COLUMNS, relationRows);
    // Fonksiyon sorgusu `pg_type` ve `pg_namespace` de içerir: onlardan önce.
    if (sql.includes('pg_catalog.pg_proc')) return result(['sema', 'ad', 'tur', 'argumanlar', 'donus', 'kume', 'aciklama'], []);
    if (sql.includes('pg_catalog.pg_type')) {
      return result(['oid', 'ad', 'kullanici'], [
        ['23', 'integer', 'f'],
        ['16400', 'durum', 't'],
      ]);
    }
    if (sql.includes('pg_catalog.pg_namespace')) {
      return result(['ad', 'varsayilan'], schemas.map((s) => [s, s === firstSchema ? 't' : 'f']));
    }
    return undefined;
  };
  t = await startTestServer({ clock: createFakeClock() });
});
afterEach(async () => {
  await t.close();
  await fake.close();
});

const createConnection = () => addFakeConnection(t, fake.port);

const catalogUrl = (id: string, database = 'postgres') => `/api/baglantilar/${id}/veritabanlari/${database}/katalog`;
const catalogQueries = () =>
  fake.queries.filter((q) => q.includes('pg_catalog.pg_attribute') && !q.includes('pg_catalog.pg_constraint') && !q.includes('pg_catalog.pg_depend'));
const fkQuery = () => fake.queries.find((q) => q.includes('pg_catalog.pg_constraint') && !q.includes('pg_catalog.pg_index'));

const tab = (): Promise<TestSocket> => t.socket();

describe('Katalog önbelleği: içerik', () => {
  it('görünür şemaların ilişkileri kolonları, PK sırası, reltuples, tipler ve defaultSchema ile gelir', async () => {
    const id = await createConnection();
    const res = await t.api('GET', catalogUrl(id));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      defaultSchema: 'public',
      semalar: ['app', 'public'],
      iliskiler: [
        {
          sema: 'app',
          ad: 'kalem',
          tur: 'r',
          reltuples: -1,
          pk: ['sira', 'siparis'],
          kolonlar: [
            { ad: 'siparis', tip: 'integer', tipOid: 23, notNull: true, varsayilan: false, uretilmis: false },
            { ad: 'sira', tip: 'integer', tipOid: 23, notNull: true, varsayilan: false, uretilmis: false },
          ],
        },
        { sema: 'public', ad: 'bos_view', tur: 'v', reltuples: -1, pk: [], kolonlar: [] },
        {
          sema: 'public',
          ad: 'users',
          tur: 'r',
          reltuples: 42,
          pk: ['id'],
          kolonlar: [
            { ad: 'id', tip: 'integer', tipOid: 23, notNull: true, varsayilan: true, uretilmis: false },
            { ad: 'ad', tip: 'character varying(20)', tipOid: 1043, notNull: false, varsayilan: false, uretilmis: false },
            { ad: 'tam_ad', tip: 'text', tipOid: 25, notNull: false, varsayilan: true, uretilmis: true },
          ],
        },
      ],
      tipler: { '23': 'integer', '16400': 'durum' },
      kullaniciTipleri: ['durum'],
      fonksiyonlar: [],
      fkler: [
        {
          ad: 'kalem_siparis_fk',
          kaynak: { sema: 'app', ad: 'kalem', kolonlar: ['siparis'] },
          hedef: { sema: 'public', ad: 'users', kolonlar: ['id'] },
        },
      ],
      sequenceler: [],
      indexler: [
        { sema: 'public', iliski: 'users', ad: 'users_ad', kisit: null },
        { sema: 'public', iliski: 'users', ad: 'users_pkey', kisit: 'pk' },
      ],
      triggerlar: [{ sema: 'public', iliski: 'users', ad: 'denetim' }],
    });
  });

  it('ilişki ve tip sorguları yalnızca görünür şemalara (tipte ayrıca pg_catalog) bakar, salt okunur transaction içinde', async () => {
    const id = await createConnection();
    await t.api('PUT', `/api/baglantilar/${id}/veritabani-secimi`, [{ database: 'postgres', schemas: ['public'] }]);
    const res = await t.api('GET', catalogUrl(id));
    expect(res.body.semalar).toEqual(['public']);
    const [relations] = catalogQueries();
    expect(relations).toContain("IN (E'public')");
    expect(fake.queries.find((q) => q.includes('pg_catalog.pg_type'))).toContain("IN (E'pg_catalog', E'public')");
    // FK'nin iki ucu da görünür şemalarda olmalı.
    expect(fkQuery()?.match(/IN \(E'public'\)/g)).toHaveLength(2);
    expect(fake.queries.find((q) => q.includes('pg_catalog.pg_index') && !q.includes('pg_catalog.pg_attribute'))).toContain("IN (E'public')");
    expect(fake.queries.find((q) => q.includes('pg_catalog.pg_trigger'))).toContain("IN (E'public')");
    expect(fake.queries.some((q) => /^BEGIN .*READ ONLY/.test(q))).toBe(true);
  });

  it('önbellekteki katalog yeniden okunmaz; ↻ yeniden okur', async () => {
    const id = await createConnection();
    await t.api('GET', catalogUrl(id));
    relationRows = [['public', 'yeni', 'r', '0', 'id', 'integer', '23', 't', 'f', '', null]];
    expect((await t.api('GET', catalogUrl(id))).body.iliskiler).toHaveLength(3);
    expect(catalogQueries()).toHaveLength(1);
    const refreshed = await t.api('POST', `${catalogUrl(id)}/yenile`);
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.iliskiler.map((r: { ad: string }) => r.ad)).toEqual(['yeni']);
    expect((await t.api('GET', catalogUrl(id))).body.iliskiler.map((r: { ad: string }) => r.ad)).toEqual(['yeni']);
  });

  it('açılışta ve bağlantı listelenirken hiçbir katalog sorgusu gitmez', async () => {
    await createConnection();
    await t.api('GET', '/api/baglantilar');
    expect(fake.queries).toEqual([]);
  });

  it('bağlanılamayan hedefte 502, bilinmeyen bağlantıda 404', async () => {
    const id = await createConnection();
    fake.password = 'degisti';
    const res = await t.api('GET', catalogUrl(id));
    expect(res.status).toBe(502);
    expect(res.body).toMatchObject({ kod: '28P01' });
    expect((await t.api('GET', catalogUrl('yok'))).status).toBe(404);
  });
});

describe('Katalog önbelleği: atılma', () => {
  it.each([
    ['bağlantı kesilince', (id: string) => t.api('POST', `/api/baglantilar/${id}/baglantiyi-kes`)],
    ['Veritabanı seçimi değişince', (id: string) => t.api('PUT', `/api/baglantilar/${id}/veritabani-secimi`, [{ database: 'postgres', schemas: null }])],
    ['bağlantı silinince', (id: string) => t.api('DELETE', `/api/baglantilar/${id}`)],
  ])('%s önbellek atılır', async (_, act) => {
    const id = await createConnection();
    await t.api('GET', catalogUrl(id));
    await act(id);
    const after = await t.api('GET', catalogUrl(id));
    // Silinen bağlantının katalogu yoktur; diğerlerinde yeniden okunur.
    if (after.status === 404) return;
    expect(catalogQueries()).toHaveLength(2);
  });
});

describe('Katalog önbelleği: DDL sonrası yenileme', () => {
  it('DDL içeren script commit ile bitince önbellek tazelenir ve bitti.katalogYenilendi gelir', async () => {
    const id = await createConnection();
    await t.api('GET', catalogUrl(id));
    relationRows = [['public', 'yeni', 'r', '0', 'id', 'integer', '23', 't', 'f', '', null]];
    const ws = await tab();
    ws.send({ type: 'run', target: { connectionId: id, database: 'postgres' }, script: 'CREATE TABLE yeni (id int)' });
    await ws.waitFor('kararBekleniyor');
    ws.send({ type: 'commit' });
    expect(await ws.waitFor('bitti')).toMatchObject({ sonuc: 'commit', katalogYenilendi: true });
    expect((await t.api('GET', catalogUrl(id))).body.iliskiler.map((r: { ad: string }) => r.ad)).toEqual(['yeni']);
  });

  it('DDL autocommit ile uygulanınca da yenilenir', async () => {
    const id = await createConnection();
    await t.api('GET', catalogUrl(id));
    const ws = await tab();
    ws.send({ type: 'run', target: { connectionId: id, database: 'postgres' }, script: 'CREATE INDEX CONCURRENTLY i ON t (a)' });
    expect(await ws.waitFor('bitti')).toMatchObject({ sonuc: 'autocommit', katalogYenilendi: true });
    expect(catalogQueries()).toHaveLength(2);
  });

  it('katalogu hiç istenmemiş hedefte DDL commit katalog okumaz', async () => {
    const id = await createConnection();
    const ws = await tab();
    ws.send({ type: 'run', target: { connectionId: id, database: 'postgres' }, script: 'CREATE TABLE yeni (id int)' });
    await ws.waitFor('kararBekleniyor');
    ws.send({ type: 'commit' });
    expect(await ws.waitFor('bitti')).not.toHaveProperty('katalogYenilendi');
    expect(catalogQueries()).toEqual([]);
  });

  it('rollback edilen DDL ve DDL içermeyen commit katalogu yenilemez', async () => {
    const id = await createConnection();
    await t.api('GET', catalogUrl(id));
    const ddl = await tab();
    ddl.send({ type: 'run', target: { connectionId: id, database: 'postgres' }, script: 'CREATE TABLE yeni (id int)' });
    await ddl.waitFor('kararBekleniyor');
    ddl.send({ type: 'rollback' });
    expect(await ddl.waitFor('bitti')).not.toHaveProperty('katalogYenilendi');

    const dml = await tab();
    dml.send({ type: 'run', target: { connectionId: id, database: 'postgres' }, script: 'UPDATE t SET a = 1' });
    await dml.waitFor('kararBekleniyor');
    dml.send({ type: 'commit' });
    expect(await dml.waitFor('bitti')).not.toHaveProperty('katalogYenilendi');
    expect(catalogQueries()).toHaveLength(1);
  });
});

describePg('Katalog önbelleği: gerçek Postgres', () => {
  const url = new URL(pgUrl ?? 'postgres://localhost');
  const real = {
    host: url.hostname,
    port: Number(url.port || 5432),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)) || 'postgres',
  };
  const SCHEMA = 'tezgah_katalog';
  const GIZLI = 'tezgah_katalog_gizli';
  let admin: pg.Client;

  beforeAll(async () => {
    admin = new pg.Client(real);
    await admin.connect();
    await admin.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await admin.query(`CREATE SCHEMA ${SCHEMA}`);
    await admin.query(`CREATE TYPE ${SCHEMA}.durum AS ENUM ('a', 'b')`);
    await admin.query(`CREATE TABLE ${SCHEMA}."Kalem" (sira int, siparis int DEFAULT 1, d ${SCHEMA}.durum,
      iki int GENERATED ALWAYS AS (sira * 2) STORED, PRIMARY KEY (siparis, sira))`);
    await admin.query(`CREATE VIEW ${SCHEMA}.v AS SELECT 1 AS bir`);
    // Bileşik FK, kolonları tablo sırasından farklı sırada; görünmez şemaya giden ve oradan gelen FK.
    await admin.query(`CREATE TABLE ${SCHEMA}.not_ (id serial PRIMARY KEY, sira int, siparis int,
      CONSTRAINT not_kalem_fk FOREIGN KEY (siparis, sira) REFERENCES ${SCHEMA}."Kalem" (siparis, sira))`);
    await admin.query(`DROP SCHEMA IF EXISTS ${GIZLI} CASCADE`);
    await admin.query(`CREATE SCHEMA ${GIZLI}`);
    await admin.query(`CREATE TABLE ${GIZLI}.h (id int PRIMARY KEY, not_id int REFERENCES ${SCHEMA}.not_ (id))`);
    await admin.query(`ALTER TABLE ${SCHEMA}.not_ ADD COLUMN h_id int REFERENCES ${GIZLI}.h (id)`);
    // Index'ler ve trigger'lar: unique constraint, sade index, kullanıcı trigger'ı (FK'nin iç trigger'ları
    // hem `not_`'ta hem `Kalem`'de var), view'ın INSTEAD OF trigger'ı, materialized view index'i.
    await admin.query(`ALTER TABLE ${SCHEMA}.not_ ADD CONSTRAINT not_sira_key UNIQUE (sira)`);
    await admin.query(`CREATE INDEX not_siparis ON ${SCHEMA}.not_ (siparis)`);
    await admin.query(`CREATE FUNCTION ${SCHEMA}.tetik() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RETURN NEW; END'`);
    await admin.query(`CREATE TRIGGER not_denetim BEFORE UPDATE ON ${SCHEMA}.not_ FOR EACH ROW EXECUTE FUNCTION ${SCHEMA}.tetik()`);
    await admin.query(`CREATE TRIGGER v_yaz INSTEAD OF INSERT ON ${SCHEMA}.v FOR EACH ROW EXECUTE FUNCTION ${SCHEMA}.tetik()`);
    await admin.query(`CREATE MATERIALIZED VIEW ${SCHEMA}.ozet AS SELECT 1 AS bir`);
    await admin.query(`CREATE UNIQUE INDEX ozet_bir ON ${SCHEMA}.ozet (bir)`);
    // Bölümlü tablonun index'i, PK'si ve trigger'ı partition'a kopyalanır; kopyalar listelenmez.
    await admin.query(`CREATE TABLE ${SCHEMA}.satis (tarih date PRIMARY KEY, tutar int) PARTITION BY RANGE (tarih)`);
    await admin.query(`CREATE INDEX satis_tutar ON ${SCHEMA}.satis (tutar)`);
    await admin.query(`CREATE TRIGGER satis_denetim AFTER INSERT ON ${SCHEMA}.satis FOR EACH ROW EXECUTE FUNCTION ${SCHEMA}.tetik()`);
    await admin.query(`CREATE TABLE ${SCHEMA}.satis_2026 PARTITION OF ${SCHEMA}.satis FOR VALUES FROM ('2026-01-01') TO ('2027-01-01')`);
    await admin.query(`CREATE INDEX satis_2026_kendi ON ${SCHEMA}.satis_2026 (tarih, tutar)`);
  });

  it('index’ler PK/unique işaretiyle, trigger’lar FK’nin iç trigger’ları olmadan gelir; view trigger’ı ve materialized view index’i dahil', async () => {
    const res = await t.api('POST', '/api/baglantilar', { name: 'Gerçek', sslmode: 'prefer', ...real });
    const id = res.body.connection.id;
    await t.api('PUT', `/api/baglantilar/${id}/veritabani-secimi`, [{ database: real.database, schemas: [SCHEMA] }]);
    const { status, body } = await t.api('GET', catalogUrl(id, real.database));
    expect(status).toBe(200);
    expect(body.indexler).toEqual([
      { sema: SCHEMA, iliski: 'Kalem', ad: 'Kalem_pkey', kisit: 'pk' },
      { sema: SCHEMA, iliski: 'not_', ad: 'not__pkey', kisit: 'pk' },
      { sema: SCHEMA, iliski: 'not_', ad: 'not_siparis', kisit: null },
      { sema: SCHEMA, iliski: 'not_', ad: 'not_sira_key', kisit: 'unique' },
      { sema: SCHEMA, iliski: 'ozet', ad: 'ozet_bir', kisit: null },
      { sema: SCHEMA, iliski: 'satis', ad: 'satis_pkey', kisit: 'pk' },
      { sema: SCHEMA, iliski: 'satis', ad: 'satis_tutar', kisit: null },
      { sema: SCHEMA, iliski: 'satis_2026', ad: 'satis_2026_kendi', kisit: null },
    ]);
    expect(body.triggerlar).toEqual([
      { sema: SCHEMA, iliski: 'not_', ad: 'not_denetim' },
      { sema: SCHEMA, iliski: 'satis', ad: 'satis_denetim' },
      { sema: SCHEMA, iliski: 'v', ad: 'v_yaz' },
    ]);
  });
  afterAll(async () => {
    await admin.query(`DROP SCHEMA IF EXISTS ${GIZLI} CASCADE`);
    await admin.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await admin.end();
  });

  it('FK kolonları conkey/confkey sırasıyla gelir; iki ucu görünür şemalarda olmayan FK alınmaz', async () => {
    const res = await t.api('POST', '/api/baglantilar', { name: 'Gerçek', sslmode: 'prefer', ...real });
    const id = res.body.connection.id;
    await t.api('PUT', `/api/baglantilar/${id}/veritabani-secimi`, [{ database: real.database, schemas: [SCHEMA] }]);
    const { status, body } = await t.api('GET', catalogUrl(id, real.database));
    expect(status).toBe(200);
    expect(body.fkler).toEqual([
      {
        ad: 'not_kalem_fk',
        kaynak: { sema: SCHEMA, ad: 'not_', kolonlar: ['siparis', 'sira'] },
        hedef: { sema: SCHEMA, ad: 'Kalem', kolonlar: ['siparis', 'sira'] },
      },
    ]);
  });

  it('ilişkiler, kolonlar, PK sırası ve kullanıcı tipleri okunur', async () => {
    const res = await t.api('POST', '/api/baglantilar', { name: 'Gerçek', sslmode: 'prefer', ...real });
    const id = res.body.connection.id;
    await t.api('PUT', `/api/baglantilar/${id}/veritabani-secimi`, [{ database: real.database, schemas: [SCHEMA] }]);
    const { status, body } = await t.api('GET', catalogUrl(id, real.database));
    expect(status).toBe(200);
    expect(body.semalar).toEqual([SCHEMA]);
    const kalem = body.iliskiler.find((r: { ad: string }) => r.ad === 'Kalem');
    expect(kalem).toMatchObject({ tur: 'r', pk: ['siparis', 'sira'] });
    expect(kalem.kolonlar).toEqual([
      { ad: 'sira', tip: 'integer', tipOid: 23, notNull: true, varsayilan: false, uretilmis: false },
      { ad: 'siparis', tip: 'integer', tipOid: 23, notNull: true, varsayilan: true, uretilmis: false },
      { ad: 'd', tip: `${SCHEMA}.durum`, tipOid: expect.any(Number), notNull: false, varsayilan: false, uretilmis: false },
      { ad: 'iki', tip: 'integer', tipOid: 23, notNull: false, varsayilan: true, uretilmis: true },
    ]);
    expect(body.iliskiler.find((r: { ad: string }) => r.ad === 'v')).toMatchObject({ tur: 'v', pk: [] });
    expect(body.kullaniciTipleri).toEqual([`${SCHEMA}.durum`]);
    expect(body.tipler['23']).toBe('integer');
  });
});
