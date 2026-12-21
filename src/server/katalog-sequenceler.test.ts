import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { CatalogSequence } from '../core/katalog';
import { startFakePostgres, type FakePostgres, type FakeResult } from './test/sahte-postgres';
import { createFakeClock } from './test/sahte-saat';
import { describePg, pgUrl, startTestServer, type TestServer } from './test/sunucu';
import { addFakeConnection } from './test/yardimcilar';

let t: TestServer;

const catalogUrl = (id: string, database = 'postgres') => `/api/baglantilar/${id}/veritabanlari/${database}/katalog`;
const result = (columns: string[], rows: (string | null)[][]): FakeResult => ({ columns, rows, command: `SELECT ${rows.length}` });

describe('Katalog önbelleği: sequenceler (sahte Postgres)', () => {
  let fake: FakePostgres;

  beforeEach(async () => {
    fake = await startFakePostgres({ password: 'gizli' });
    fake.resultFor = (sql) => {
      if (sql.includes('pg_catalog.pg_depend')) {
        return result(['sema', 'ad', 'sahip_tablo', 'sahip_kolon', 'identity'], [
          ['public', 'fatura_no', null, null, null],
          ['public', 'musteri_id_seq', 'musteri', 'id', 'true'],
        ]);
      }
      if (sql.includes('pg_catalog.pg_namespace')) return result(['ad', 'varsayilan'], [['app', 'f'], ['public', 't']]);
      return undefined;
    };
    t = await startTestServer({ clock: createFakeClock() });
  });
  afterEach(async () => {
    await t.close();
    await fake.close();
  });

  it('katalog yanıtında sequenceler; görünür şemalar için, katalogla aynı salt okunur transaction içinde okunur', async () => {
    const id = await addFakeConnection(t, fake.port);
    await t.api('PUT', `/api/baglantilar/${id}/veritabani-secimi`, [{ database: 'postgres', schemas: ['public'] }]);
    const res = await t.api('GET', catalogUrl(id));
    expect(res.status).toBe(200);
    expect(res.body.sequenceler).toEqual([
      { sema: 'public', ad: 'fatura_no', sahip: null },
      { sema: 'public', ad: 'musteri_id_seq', sahip: { tablo: 'musteri', kolon: 'id', identity: true } },
    ]);
    const seq = fake.queries.findIndex((q) => q.includes('pg_catalog.pg_depend'));
    expect(fake.queries[seq]).toContain("IN (E'public')");
    const begin = fake.queries.findIndex((q) => /^BEGIN .*READ ONLY/.test(q));
    expect(begin).toBeLessThan(seq);
    expect(seq).toBeLessThan(fake.queries.indexOf('COMMIT'));
  });
});

describePg('Katalog önbelleği: sequenceler (gerçek Postgres)', () => {
  const url = new URL(pgUrl ?? 'postgres://localhost');
  const real = {
    host: url.hostname,
    port: Number(url.port || 5432),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)) || 'postgres',
  };
  const SCHEMA = 'tezgah_sequence';
  let admin: pg.Client;

  beforeAll(async () => {
    admin = new pg.Client(real);
    await admin.connect();
    await admin.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await admin.query(`CREATE SCHEMA ${SCHEMA}`);
    await admin.query(`CREATE TABLE ${SCHEMA}.siparis (id serial PRIMARY KEY, no integer)`);
    await admin.query(`CREATE TABLE ${SCHEMA}.musteri (id integer GENERATED ALWAYS AS IDENTITY, ad text)`);
    await admin.query(`CREATE SEQUENCE ${SCHEMA}.fatura_no`);
    await admin.query(`CREATE SEQUENCE ${SCHEMA}.siparis_no OWNED BY ${SCHEMA}.siparis.no`);
  });
  afterAll(async () => {
    await admin.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await admin.end();
  });

  beforeEach(async () => {
    t = await startTestServer({ clock: createFakeClock() });
  });
  afterEach(async () => {
    await t.close();
  });

  it('serial, OWNED BY, identity ve bağımsız sequence doğru sahiple gelir', async () => {
    const res = await t.api('POST', '/api/baglantilar', { name: 'Gerçek', sslmode: 'prefer', ...real });
    const id = res.body.connection.id;
    await t.api('PUT', `/api/baglantilar/${id}/veritabani-secimi`, [{ database: real.database, schemas: [SCHEMA] }]);
    const { status, body } = await t.api('GET', catalogUrl(id, real.database));
    expect(status).toBe(200);
    const sequenceler: CatalogSequence[] = body.sequenceler;
    expect(sequenceler).toEqual([
      { sema: SCHEMA, ad: 'fatura_no', sahip: null },
      { sema: SCHEMA, ad: 'musteri_id_seq', sahip: { tablo: 'musteri', kolon: 'id', identity: true } },
      { sema: SCHEMA, ad: 'siparis_id_seq', sahip: { tablo: 'siparis', kolon: 'id', identity: false } },
      { sema: SCHEMA, ad: 'siparis_no', sahip: { tablo: 'siparis', kolon: 'no', identity: false } },
    ]);
  });
});
