import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import { ddlSearchParams, type DdlIstegi } from '../core/ddl';
import { createFakeClock } from './test/sahte-saat';
import { describePg, pgUrl, startTestServer, type TestServer } from './test/sunucu';

describePg('DDL ucu: sequence, gerçek Postgres', () => {
  const real = new URL(pgUrl ?? 'postgres://localhost');
  const conn = {
    host: real.hostname,
    port: Number(real.port || 5432),
    user: decodeURIComponent(real.username),
    password: decodeURIComponent(real.password),
    database: decodeURIComponent(real.pathname.slice(1)) || 'postgres',
  };
  const SCHEMA = 'tezgah_ddl_seq';
  let admin: pg.Client;
  let t: TestServer;
  let id: string;

  beforeAll(async () => {
    admin = new pg.Client(conn);
    await admin.connect();
  });
  afterAll(async () => {
    await admin.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await admin.end();
  });
  beforeEach(async () => {
    await admin.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await admin.query(`CREATE SCHEMA ${SCHEMA}`);
    // Bağımsız sequence özel seçeneklerle; serial'ın sequence'i (OWNED BY); identity kolonu.
    await admin.query(`CREATE SEQUENCE ${SCHEMA}."Geri Sayım" AS integer INCREMENT BY -5 MINVALUE -1000 MAXVALUE 100 START WITH 100 CACHE 20 CYCLE`);
    await admin.query(`COMMENT ON SEQUENCE ${SCHEMA}."Geri Sayım" IS 'Fatura''nın numarası'`);
    await admin.query(`SELECT nextval('${SCHEMA}."Geri Sayım"')`);
    await admin.query(`CREATE TABLE ${SCHEMA}.siparis (id serial)`);
    await admin.query(`CREATE TABLE ${SCHEMA}.urun (id bigint GENERATED ALWAYS AS IDENTITY)`);
    t = await startTestServer({ clock: createFakeClock() });
    const res = await t.api('POST', '/api/baglantilar', { name: 'Gerçek', sslmode: 'prefer', ...conn });
    id = res.body.connection.id;
  });
  afterEach(async () => {
    await t.close();
  });

  async function read(ad: string): Promise<string> {
    const istek: DdlIstegi = { tur: 'sequence', sema: SCHEMA, ad };
    const query = new URLSearchParams(ddlSearchParams(istek)).toString();
    const res = await t.api('GET', `/api/baglantilar/${id}/veritabanlari/${encodeURIComponent(conn.database)}/ddl?${query}`);
    expect(res.status, ad).toBe(200);
    return res.body.ddl;
  }

  it('gidiş-dönüş: bağımsız sequence ve serial sequence’i; oku → şemayı düşür → çalıştır → yeniden oku → aynı', async () => {
    const bagimsiz = await read('Geri Sayım');
    expect(bagimsiz).toBe(
      `CREATE SEQUENCE ${SCHEMA}."Geri Sayım" AS integer\n` +
        '  INCREMENT BY -5\n' +
        '  MINVALUE -1000\n' +
        '  MAXVALUE 100\n' +
        '  START WITH 100\n' +
        '  CACHE 20\n' +
        '  CYCLE;\n' +
        '\n' +
        `COMMENT ON SEQUENCE ${SCHEMA}."Geri Sayım" IS 'Fatura''nın numarası';\n`,
    );
    const serial = await read('siparis_id_seq');
    expect(serial).toContain(`CREATE SEQUENCE ${SCHEMA}.siparis_id_seq AS integer\n`);
    expect(serial).toContain(`ALTER SEQUENCE ${SCHEMA}.siparis_id_seq OWNED BY ${SCHEMA}.siparis.id;`);

    await admin.query(`DROP SCHEMA ${SCHEMA} CASCADE`);
    await admin.query(`CREATE SCHEMA ${SCHEMA}`);
    // OWNED BY'ın kolonu var olmalı; tablo DDL'i bu ticket'ın konusu değil.
    await admin.query(`CREATE TABLE ${SCHEMA}.siparis (id integer)`);
    await admin.query('SET search_path = pg_catalog');
    await admin.query(bagimsiz);
    await admin.query(serial);
    await admin.query('RESET search_path');

    expect(await read('Geri Sayım')).toBe(bagimsiz);
    expect(await read('siparis_id_seq')).toBe(serial);
  });

  it('identity sequence’i yorumla okunur, OWNED BY yazılmaz', async () => {
    const ddl = await read('urun_id_seq');
    expect(ddl.startsWith("-- urun.id identity kolonunun sequence'idir; tanımı kolonun parçasıdır.\n")).toBe(true);
    expect(ddl).toContain(`CREATE SEQUENCE ${SCHEMA}.urun_id_seq AS bigint\n`);
    expect(ddl).not.toContain('OWNED BY');
  });

  it('sequence yoksa 404 nesne-yok', async () => {
    const query = new URLSearchParams(ddlSearchParams({ tur: 'sequence', sema: SCHEMA, ad: 'yok' })).toString();
    const res = await t.api('GET', `/api/baglantilar/${id}/veritabanlari/${encodeURIComponent(conn.database)}/ddl?${query}`);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ hata: 'nesne-yok' });
  });
});
