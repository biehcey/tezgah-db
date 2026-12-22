import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ddlSearchParams, type DdlIstegi } from '../core/ddl';
import { startFakePostgres, type FakePostgres } from './test/sahte-postgres';
import { createFakeClock } from './test/sahte-saat';
import { describePg, pgUrl, startTestServer, type TestServer } from './test/sunucu';
import { addFakeConnection } from './test/yardimcilar';

let t: TestServer;
let fake: FakePostgres;

const INDEX_COLUMNS = ['sema', 'tablo', 'ad', 'tanim', 'aciklama', 'kisitAdi', 'kisitTanimi', 'kisitAciklamasi'];
const TRIGGER_COLUMNS = ['sema', 'tablo', 'ad', 'tanim', 'aciklama'];

beforeEach(async () => {
  fake = await startFakePostgres({ password: 'gizli' });
  t = await startTestServer({ clock: createFakeClock() });
});
afterEach(async () => {
  await t.close();
  await fake.close();
});

const ddlUrl = (id: string, istek: DdlIstegi) => `/api/baglantilar/${id}/veritabanlari/postgres/ddl?${new URLSearchParams(ddlSearchParams(istek)).toString()}`;

describe('DDL ucu: index ve trigger (sahte Postgres)', () => {
  it("index: şema, tablo ve ad bind parametresiyle; constraint'e bağlıysa ADD CONSTRAINT", async () => {
    fake.extendedResultFor = (sql, params) =>
      sql.includes('pg_get_indexdef') && params.join('|') === 'public|musteri|musteri_pkey'
        ? {
            columns: INDEX_COLUMNS,
            rows: [
              [
                'public',
                'musteri',
                'musteri_pkey',
                'CREATE UNIQUE INDEX musteri_pkey ON public.musteri USING btree (id)',
                null,
                'musteri_pkey',
                'PRIMARY KEY (id)',
                null,
              ],
            ],
            command: 'SELECT 1',
          }
        : undefined;
    const id = await addFakeConnection(t, fake.port);
    const res = await t.api(
      'GET',
      ddlUrl(id, {
        tur: 'index',
        sema: 'public',
        ad: 'musteri_pkey',
        tablo: 'musteri',
      }),
    );
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      ddl: 'ALTER TABLE public.musteri ADD CONSTRAINT musteri_pkey PRIMARY KEY (id);\n',
    });
  });

  it('trigger: aynı adlı trigger tablosuyla seçilir; yoksa 404 nesne-yok', async () => {
    fake.extendedResultFor = (sql, params) =>
      sql.includes('pg_get_triggerdef') && params.join('|') === 'public|siparis|denetim'
        ? {
            columns: TRIGGER_COLUMNS,
            rows: [['public', 'siparis', 'denetim', 'CREATE TRIGGER denetim AFTER INSERT ON public.siparis FOR EACH ROW EXECUTE FUNCTION public.f()', 'Kayıt']],
            command: 'SELECT 1',
          }
        : undefined;
    const id = await addFakeConnection(t, fake.port);
    const res = await t.api(
      'GET',
      ddlUrl(id, {
        tur: 'trigger',
        sema: 'public',
        ad: 'denetim',
        tablo: 'siparis',
      }),
    );
    expect(res.status).toBe(200);
    expect(res.body.ddl).toBe(
      "CREATE TRIGGER denetim AFTER INSERT ON public.siparis FOR EACH ROW EXECUTE FUNCTION public.f();\n\nCOMMENT ON TRIGGER denetim ON public.siparis IS 'Kayıt';\n",
    );
    const other = await t.api(
      'GET',
      ddlUrl(id, {
        tur: 'trigger',
        sema: 'public',
        ad: 'denetim',
        tablo: 'musteri',
      }),
    );
    expect(other.status).toBe(404);
    expect(other.body).toEqual({ hata: 'nesne-yok' });
  });

  it("view DDL'i trigger'larını, materialized view DDL'i index'lerini ekler", async () => {
    fake.extendedResultFor = (sql, params) => {
      if (sql.includes('pg_get_viewdef'))
        return {
          columns: ['sema', 'ad', 'tanim', 'aciklama'],
          rows: [['public', params[1]!, ' SELECT 1 AS x;', null]],
          command: 'SELECT 1',
        };
      if (sql.includes('pg_get_triggerdef') && params.join('|') === 'public|ozet')
        return {
          columns: TRIGGER_COLUMNS,
          rows: [['public', 'ozet', 'yaz', 'CREATE TRIGGER yaz INSTEAD OF INSERT ON public.ozet FOR EACH ROW EXECUTE FUNCTION public.f()', null]],
          command: 'SELECT 1',
        };
      if (sql.includes('pg_get_indexdef') && params.join('|') === 'public|aylik')
        return {
          columns: INDEX_COLUMNS,
          rows: [['public', 'aylik', 'aylik_x', 'CREATE UNIQUE INDEX aylik_x ON public.aylik USING btree (x)', null, null, null, null]],
          command: 'SELECT 1',
        };
      return undefined;
    };
    const id = await addFakeConnection(t, fake.port);
    const view = await t.api('GET', ddlUrl(id, { tur: 'gorunum', sema: 'public', ad: 'ozet' }));
    expect(view.body.ddl).toBe(
      'CREATE OR REPLACE VIEW public.ozet AS\n SELECT 1 AS x;\n\nCREATE TRIGGER yaz INSTEAD OF INSERT ON public.ozet FOR EACH ROW EXECUTE FUNCTION public.f();\n',
    );
    const matview = await t.api('GET', ddlUrl(id, { tur: 'matview', sema: 'public', ad: 'aylik' }));
    expect(matview.body.ddl).toBe(
      'CREATE MATERIALIZED VIEW public.aylik AS\n SELECT 1 AS x;\n\nCREATE UNIQUE INDEX aylik_x ON public.aylik USING btree (x);\n',
    );
  });
});

describePg('DDL ucu: index ve trigger (gerçek Postgres)', () => {
  const real = new URL(pgUrl ?? 'postgres://localhost');
  const conn = {
    host: real.hostname,
    port: Number(real.port || 5432),
    user: decodeURIComponent(real.username),
    password: decodeURIComponent(real.password),
    database: decodeURIComponent(real.pathname.slice(1)) || 'postgres',
  };
  const S = 'tezgah_ddl_it';
  let admin: pg.Client;

  beforeAll(async () => {
    admin = new pg.Client(conn);
    await admin.connect();
    await admin.query(`DROP SCHEMA IF EXISTS ${S} CASCADE`);
    await admin.query(`CREATE SCHEMA ${S}`);
    await admin.query(`CREATE TABLE ${S}.siparis (id int, no text, musteri text, silindi timestamptz, CONSTRAINT siparis_pkey PRIMARY KEY (id))`);
    await admin.query(`ALTER TABLE ${S}.siparis ADD CONSTRAINT "Sipariş No" UNIQUE (no) DEFERRABLE INITIALLY DEFERRED`);
    await admin.query(`COMMENT ON CONSTRAINT "Sipariş No" ON ${S}.siparis IS 'Tekil numara'`);
    await admin.query(`CREATE INDEX siparis_acik ON ${S}.siparis (musteri) WHERE silindi IS NULL`);
    await admin.query(`CREATE INDEX siparis_lower ON ${S}.siparis (lower(musteri) DESC NULLS LAST)`);
    await admin.query(`COMMENT ON INDEX ${S}.siparis_lower IS 'Küçük harfle'`);
    await admin.query(`CREATE TABLE ${S}.kalem (id int)`);
    await admin.query(`CREATE FUNCTION ${S}.denetle() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RETURN NEW; END$$`);
    await admin.query(
      `CREATE TRIGGER denetim BEFORE UPDATE ON ${S}.siparis FOR EACH ROW WHEN (old.musteri IS DISTINCT FROM new.musteri) EXECUTE FUNCTION ${S}.denetle()`,
    );
    await admin.query(`COMMENT ON TRIGGER denetim ON ${S}.siparis IS 'Müşteri''yi izler'`);
    await admin.query(`CREATE TRIGGER denetim AFTER INSERT OR DELETE ON ${S}.kalem FOR EACH STATEMENT EXECUTE FUNCTION ${S}.denetle()`);
    await admin.query(`CREATE VIEW ${S}.ozet AS SELECT id, musteri FROM ${S}.siparis`);
    await admin.query(`CREATE TRIGGER yaz INSTEAD OF INSERT ON ${S}.ozet FOR EACH ROW EXECUTE FUNCTION ${S}.denetle()`);
    await admin.query(`CREATE MATERIALIZED VIEW ${S}.aylik AS SELECT musteri, count(*) AS adet FROM ${S}.siparis GROUP BY musteri`);
    await admin.query(`CREATE UNIQUE INDEX aylik_musteri ON ${S}.aylik (musteri)`);
  });
  afterAll(async () => {
    await admin.query(`DROP SCHEMA IF EXISTS ${S} CASCADE`);
    await admin.end();
  });

  const objects: DdlIstegi[] = [
    { tur: 'index', sema: S, ad: 'siparis_pkey', tablo: 'siparis' },
    { tur: 'index', sema: S, ad: 'Sipariş No', tablo: 'siparis' },
    { tur: 'index', sema: S, ad: 'siparis_acik', tablo: 'siparis' },
    { tur: 'index', sema: S, ad: 'siparis_lower', tablo: 'siparis' },
    { tur: 'trigger', sema: S, ad: 'denetim', tablo: 'siparis' },
    { tur: 'trigger', sema: S, ad: 'denetim', tablo: 'kalem' },
    { tur: 'gorunum', sema: S, ad: 'ozet' },
    { tur: 'matview', sema: S, ad: 'aylik' },
  ];

  async function readAll(id: string): Promise<string[]> {
    const out: string[] = [];
    for (const o of objects) {
      const res = await t.api(
        'GET',
        `/api/baglantilar/${id}/veritabanlari/${encodeURIComponent(conn.database)}/ddl?${new URLSearchParams(ddlSearchParams(o)).toString()}`,
      );
      expect(res.status, `${o.tur} ${o.ad}`).toBe(200);
      out.push(res.body.ddl);
    }
    return out;
  }

  it('gidiş-dönüş: oku → nesneleri düşür → okunan metni çalıştır → yeniden oku → aynı', async () => {
    const res = await t.api('POST', '/api/baglantilar', {
      name: 'Gerçek',
      sslmode: 'prefer',
      ...conn,
    });
    const id = res.body.connection.id;
    const first = await readAll(id);
    const [pk, unique, partial, expression, before, after, view, matview] = first;
    expect(pk).toBe(`ALTER TABLE ${S}.siparis ADD CONSTRAINT siparis_pkey PRIMARY KEY (id);\n`);
    expect(unique).toBe(
      `ALTER TABLE ${S}.siparis ADD CONSTRAINT "Sipariş No" UNIQUE (no) DEFERRABLE INITIALLY DEFERRED;\n\nCOMMENT ON CONSTRAINT "Sipariş No" ON ${S}.siparis IS 'Tekil numara';\n`,
    );
    expect(partial).toBe(`CREATE INDEX siparis_acik ON ${S}.siparis USING btree (musteri) WHERE (silindi IS NULL);\n`);
    expect(expression).toContain(`CREATE INDEX siparis_lower ON ${S}.siparis USING btree (lower(musteri) DESC NULLS LAST);`);
    expect(expression).toContain(`COMMENT ON INDEX ${S}.siparis_lower IS 'Küçük harfle';`);
    expect(before).toContain(`BEFORE UPDATE ON ${S}.siparis FOR EACH ROW WHEN (old.musteri IS DISTINCT FROM new.musteri) EXECUTE FUNCTION ${S}.denetle();`);
    expect(before).toContain(`COMMENT ON TRIGGER denetim ON ${S}.siparis IS 'Müşteri''yi izler';`);
    expect(after).toContain(`AFTER INSERT OR DELETE ON ${S}.kalem FOR EACH STATEMENT`);
    expect(view).toContain(`CREATE TRIGGER yaz INSTEAD OF INSERT ON ${S}.ozet FOR EACH ROW EXECUTE FUNCTION ${S}.denetle();`);
    expect(matview).toContain(`CREATE UNIQUE INDEX aylik_musteri ON ${S}.aylik USING btree (musteri);`);

    await admin.query(`ALTER TABLE ${S}.siparis DROP CONSTRAINT siparis_pkey, DROP CONSTRAINT "Sipariş No"`);
    await admin.query(`DROP INDEX ${S}.siparis_acik, ${S}.siparis_lower`);
    await admin.query(`DROP TRIGGER denetim ON ${S}.siparis`);
    await admin.query(`DROP TRIGGER denetim ON ${S}.kalem`);
    await admin.query(`DROP VIEW ${S}.ozet`);
    await admin.query(`DROP MATERIALIZED VIEW ${S}.aylik`);
    // Okunan metin, search_path'e bakmadan (adlar nitelikli) çalışmalı.
    await admin.query(`SET search_path = pg_catalog`);
    for (const ddl of first) await admin.query(ddl!);
    await admin.query('RESET search_path');

    expect(await readAll(id)).toEqual(first);
  });
});
