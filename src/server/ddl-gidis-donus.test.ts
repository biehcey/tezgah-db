import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import { ddlSearchParams, type DdlIstegi } from '../core/ddl';
import { splitStatements } from '../core/ifade-bolme';
import { createFakeClock } from './test/sahte-saat';
import { describePg, pgUrl, startTestServer, type TestServer } from './test/sunucu';

/**
 * Dilimin kapanış testi: spec'teki tam fixture'da (foreign tablo hariç: FDW eklentisi gerektirir) her türden
 * Şema nesnesinin DDL'i okunur, şema düşürülür, okunan metinler bağımlılık sırasıyla çalıştırılır ve yeniden
 * okunan DDL'ler ilk okumayla aynı olmalıdır.
 */
describePg('DDL ucu: tam fixture gidiş-dönüşü (gerçek Postgres)', () => {
  const real = new URL(pgUrl ?? 'postgres://localhost');
  const conn = {
    host: real.hostname,
    port: Number(real.port || 5432),
    user: decodeURIComponent(real.username),
    password: decodeURIComponent(real.password),
    database: decodeURIComponent(real.pathname.slice(1)) || 'postgres',
  };
  const S = '"Tezgah Gidiş"';
  const SEMA = 'Tezgah Gidiş';
  let admin: pg.Client;
  let t: TestServer;
  let id: string;

  async function createFixture() {
    const q = (sql: string) => admin.query(sql);
    // Fonksiyonlar: aşırı yüklemeler, trigger fonksiyonu, prosedür, aggregate'in durum fonksiyonu.
    await q(`CREATE FUNCTION ${S}.topla(a integer, b integer DEFAULT 0) RETURNS integer LANGUAGE sql AS 'SELECT a + b'`);
    await q(`CREATE FUNCTION ${S}.topla(a numeric, b numeric) RETURNS numeric LANGUAGE sql AS 'SELECT a + b'`);
    await q(`COMMENT ON FUNCTION ${S}.topla(integer, integer) IS 'tam sayı'`);
    await q(`CREATE FUNCTION ${S}.denetle() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RETURN NEW; END$$`);
    await q(`CREATE PROCEDURE ${S}."Arşivle"(gun integer) LANGUAGE sql AS 'SELECT gun'`);
    await q(`COMMENT ON PROCEDURE ${S}."Arşivle"(integer) IS 'Eski kayıtlar'`);
    await q(`CREATE FUNCTION ${S}.ort_adim(numeric[], numeric) RETURNS numeric[] LANGUAGE sql AS 'SELECT array_append($1, $2)'`);
    await q(`CREATE AGGREGATE ${S}.ort(numeric) (SFUNC = ${S}.ort_adim, STYPE = numeric[], INITCOND = '{}')`);
    await q(`COMMENT ON AGGREGATE ${S}.ort(numeric) IS 'Ortalama'`);
    // Bağımsız sequence.
    await q(`CREATE SEQUENCE ${S}."Fatura No" AS integer INCREMENT BY 2 START WITH 100 CACHE 5`);
    await q(`COMMENT ON SEQUENCE ${S}."Fatura No" IS 'Fatura''nın numarası'`);
    // Tablolar: serial ve identity, generated ve collation'lı kolon; PK, unique, check, FK, exclusion.
    await q(`CREATE TABLE ${S}.musteri (id serial PRIMARY KEY, kod text COLLATE "C" UNIQUE)`);
    await q(`CREATE TABLE ${S}."Sipariş" (
      id bigint GENERATED ALWAYS AS IDENTITY,
      musteri int NOT NULL,
      adet numeric(10,2) DEFAULT 1,
      tutar numeric GENERATED ALWAYS AS (adet * 2) STORED,
      donem int4range,
      CONSTRAINT siparis_pkey PRIMARY KEY (id),
      CONSTRAINT adet_pozitif CHECK (adet > 0),
      CONSTRAINT siparis_musteri FOREIGN KEY (musteri) REFERENCES ${S}.musteri (id),
      CONSTRAINT donem_cakismaz EXCLUDE USING gist (donem WITH &&)
    )`);
    await q(`CREATE INDEX siparis_adet ON ${S}."Sipariş" (adet) WHERE adet > 1`);
    await q(`COMMENT ON INDEX ${S}.siparis_adet IS 'Çok adetli'`);
    await q(`CREATE TRIGGER denetim BEFORE UPDATE ON ${S}."Sipariş" FOR EACH ROW EXECUTE FUNCTION ${S}.denetle()`);
    await q(`COMMENT ON TRIGGER denetim ON ${S}."Sipariş" IS 'İzler'`);
    await q(`COMMENT ON TABLE ${S}."Sipariş" IS 'Siparişler'`);
    await q(`COMMENT ON COLUMN ${S}."Sipariş".adet IS 'Adet'`);
    await q(`COMMENT ON CONSTRAINT adet_pozitif ON ${S}."Sipariş" IS 'Sıfır olmaz'`);
    // Bölümlü tablo ve partition'ları.
    await q(`CREATE TABLE ${S}.satis (tarih date NOT NULL, tutar numeric, CONSTRAINT satis_pkey PRIMARY KEY (tarih)) PARTITION BY RANGE (tarih)`);
    await q(`CREATE TABLE ${S}.satis_2026 PARTITION OF ${S}.satis FOR VALUES FROM ('2026-01-01') TO ('2027-01-01')`);
    await q(`CREATE TABLE ${S}.satis_diger PARTITION OF ${S}.satis DEFAULT`);
    await q(`CREATE INDEX satis_tutar ON ${S}.satis (tutar)`);
    // View ve INSTEAD OF trigger'ı; materialized view ve index'i.
    await q(`CREATE VIEW ${S}.ozet AS SELECT id, musteri, tutar FROM ${S}."Sipariş"`);
    await q(`COMMENT ON VIEW ${S}.ozet IS 'Özet'`);
    await q(`CREATE TRIGGER yaz INSTEAD OF INSERT ON ${S}.ozet FOR EACH ROW EXECUTE FUNCTION ${S}.denetle()`);
    await q(`CREATE MATERIALIZED VIEW ${S}."Aylık" AS SELECT musteri, count(*) AS adet FROM ${S}."Sipariş" GROUP BY musteri`);
    await q(`CREATE UNIQUE INDEX aylik_musteri ON ${S}."Aylık" (musteri)`);
    await q(`COMMENT ON MATERIALIZED VIEW ${S}."Aylık" IS 'Aylık'`);
  }

  beforeAll(async () => {
    admin = new pg.Client(conn);
    await admin.connect();
    await admin.query(`DROP SCHEMA IF EXISTS ${S} CASCADE`);
    await admin.query(`CREATE SCHEMA ${S}`);
    await createFixture();
  });
  afterAll(async () => {
    await admin.query(`DROP SCHEMA IF EXISTS ${S} CASCADE`);
    await admin.end();
  });
  beforeEach(async () => {
    t = await startTestServer({ clock: createFakeClock() });
    const res = await t.api('POST', '/api/baglantilar', { name: 'Gerçek', sslmode: 'prefer', ...conn });
    id = res.body.connection.id;
  });
  afterEach(async () => {
    await t.close();
  });

  /**
   * Çalıştırma sırası: fonksiyonlar → aggregate → sequence → tablo → index/trigger → view (+trigger) → matview (+index).
   * `calistirma: false`: metni okunup karşılaştırılır ama çalıştırılmaz: identity sequence'i kolonla, constraint'e bağlı
   * index'in `ADD CONSTRAINT`'i tablonun satır içi constraint'iyle gelir.
   */
  const objects: (DdlIstegi & { calistirma?: false })[] = [
    { tur: 'fonksiyon', sema: SEMA, ad: 'topla', argumanlar: 'a integer, b integer' },
    { tur: 'fonksiyon', sema: SEMA, ad: 'topla', argumanlar: 'a numeric, b numeric' },
    { tur: 'fonksiyon', sema: SEMA, ad: 'denetle', argumanlar: '' },
    { tur: 'prosedur', sema: SEMA, ad: 'Arşivle', argumanlar: 'IN gun integer' },
    { tur: 'fonksiyon', sema: SEMA, ad: 'ort_adim', argumanlar: 'numeric[], numeric' },
    { tur: 'aggregate', sema: SEMA, ad: 'ort', argumanlar: 'numeric' },
    { tur: 'sequence', sema: SEMA, ad: 'Fatura No' },
    { tur: 'sequence', sema: SEMA, ad: 'musteri_id_seq' },
    { tur: 'sequence', sema: SEMA, ad: 'Sipariş_id_seq', calistirma: false },
    { tur: 'tablo', sema: SEMA, ad: 'musteri' },
    { tur: 'tablo', sema: SEMA, ad: 'Sipariş' },
    { tur: 'tablo', sema: SEMA, ad: 'satis' },
    { tur: 'tablo', sema: SEMA, ad: 'satis_2026' },
    { tur: 'tablo', sema: SEMA, ad: 'satis_diger' },
    { tur: 'index', sema: SEMA, ad: 'musteri_pkey', tablo: 'musteri', calistirma: false },
    { tur: 'index', sema: SEMA, ad: 'musteri_kod_key', tablo: 'musteri', calistirma: false },
    { tur: 'index', sema: SEMA, ad: 'siparis_pkey', tablo: 'Sipariş', calistirma: false },
    { tur: 'index', sema: SEMA, ad: 'siparis_adet', tablo: 'Sipariş' },
    { tur: 'index', sema: SEMA, ad: 'donem_cakismaz', tablo: 'Sipariş', calistirma: false },
    { tur: 'index', sema: SEMA, ad: 'satis_tutar', tablo: 'satis' },
    { tur: 'trigger', sema: SEMA, ad: 'denetim', tablo: 'Sipariş' },
    { tur: 'gorunum', sema: SEMA, ad: 'ozet' },
    { tur: 'trigger', sema: SEMA, ad: 'yaz', tablo: 'ozet' },
    { tur: 'matview', sema: SEMA, ad: 'Aylık' },
    { tur: 'index', sema: SEMA, ad: 'aylik_musteri', tablo: 'Aylık' },
  ];

  async function readAll(): Promise<string[]> {
    const out: string[] = [];
    for (const o of objects) {
      const query = new URLSearchParams(ddlSearchParams(o)).toString();
      const res = await t.api('GET', `/api/baglantilar/${id}/veritabanlari/${encodeURIComponent(conn.database)}/ddl?${query}`);
      expect(res.status, `${o.tur} ${o.ad}`).toBe(200);
      out.push(res.body.ddl);
    }
    return out;
  }

  it('her türün DDL’i okunur; şema düşürülüp okunan metinler sırayla çalıştırılınca yeniden okuma aynıdır', async () => {
    const first = await readAll();
    const ddlOf = (tur: string, ad: string) => first[objects.findIndex((o) => o.tur === tur && o.ad === ad)]!;
    // Her metin ait olduğu nesneyi tanımlar (okuyucuların doğru nesneyi seçtiğinin kaba kontrolü).
    expect(ddlOf('tablo', 'Sipariş')).toContain(`CREATE TABLE ${S}."Sipariş" (`);
    expect(ddlOf('tablo', 'musteri')).toContain(`DEFAULT nextval('${S}.musteri_id_seq'::regclass)`);
    expect(ddlOf('sequence', 'musteri_id_seq')).toContain(`OWNED BY ${S}.musteri.id;`);
    expect(ddlOf('sequence', 'Sipariş_id_seq')).toMatch(/^-- /);
    expect(ddlOf('gorunum', 'ozet')).toContain(`CREATE TRIGGER yaz INSTEAD OF INSERT ON ${S}.ozet`);
    expect(ddlOf('matview', 'Aylık')).toContain(`CREATE UNIQUE INDEX aylik_musteri ON ${S}."Aylık"`);
    // Bölümlü tablonun index metni partition'lar varken çalıştırılınca geçerli (partition'lara inen) index kurar.
    await admin.query(`DROP INDEX ${S}.satis_tutar`);
    await admin.query(ddlOf('index', 'satis_tutar'));
    const { rows } = await admin.query(`SELECT indisvalid FROM pg_index WHERE indexrelid = '${S}.satis_tutar'::regclass`);
    expect(rows).toEqual([{ indisvalid: true }]);

    await admin.query(`DROP SCHEMA ${S} CASCADE`);
    await admin.query(`CREATE SCHEMA ${S}`);
    // Tablo DDL'i kendi index ve trigger'larını, view trigger'ını, matview index'ini içerir: bir kez çalışan ifade
    // tekrar çalıştırılmaz. Serial sequence'inin OWNED BY'ı kolonu, tablonun DEFAULT'u sequence'i ister: OWNED BY
    // tablolardan sonra çalışır.
    const done = new Set<string>();
    const ownedBy: string[] = [];
    const run = async (sql: string) => {
      if (done.has(sql)) return;
      done.add(sql);
      await admin.query(sql);
    };
    await admin.query('SET search_path = pg_catalog');
    for (const [i, o] of objects.entries()) {
      if (o.calistirma === false) continue;
      if (o.tur === 'index' && ownedBy.length) for (const sql of ownedBy.splice(0)) await run(sql);
      for (const { text } of splitStatements(first[i]!)) {
        if (o.tur === 'sequence' && /^ALTER SEQUENCE .* OWNED BY /s.test(text)) ownedBy.push(text);
        else await run(text);
      }
    }
    await admin.query('RESET search_path');
    expect(ownedBy).toEqual([]);

    expect(await readAll()).toEqual(first);
  });
});
