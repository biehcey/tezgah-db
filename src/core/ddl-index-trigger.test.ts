import { describe, expect, it } from 'vitest';
import { indexDdl, matviewDdl, triggerDdl, viewDdl, type IndexSatiri, type TriggerSatiri } from './ddl';
import { splitStatements } from './ifade-bolme';

const statements = (ddl: string) => splitStatements(ddl).map((s) => s.text);

const index = (degisen: Partial<IndexSatiri> = {}): IndexSatiri => ({
  sema: 'public',
  tablo: 'musteri',
  ad: 'musteri_ad_idx',
  tanim: 'CREATE INDEX musteri_ad_idx ON public.musteri USING btree (lower(ad)) WHERE (silindi IS NULL)',
  aciklama: null,
  kisitAdi: null,
  kisitTanimi: null,
  kisitAciklamasi: null,
  ...degisen,
});

describe('DDL: index', () => {
  it("constraint'e bağlı olmayan index pg_get_indexdef metniyle; tek ifade", () => {
    const ddl = indexDdl(index());
    expect(ddl).toBe('CREATE INDEX musteri_ad_idx ON public.musteri USING btree (lower(ad)) WHERE (silindi IS NULL);\n');
    expect(statements(ddl)).toHaveLength(1);
  });

  it('bölümlü tablonun index’inde ON ONLY yazılmaz: partition’lar varken çalıştırılınca geçerli index kurulur', () => {
    expect(indexDdl(index({ tanim: 'CREATE INDEX satis_tutar ON ONLY public.satis USING btree (tutar)' }))).toBe(
      'CREATE INDEX satis_tutar ON public.satis USING btree (tutar);\n',
    );
    expect(indexDdl(index({ ad: 'ON ONLY', tanim: 'CREATE UNIQUE INDEX "ON ONLY" ON ONLY "Satış"."ON ONLY" USING btree (only)' }))).toBe(
      'CREATE UNIQUE INDEX "ON ONLY" ON "Satış"."ON ONLY" USING btree (only);\n',
    );
    expect(indexDdl(index({ tanim: 'CREATE INDEX "a ON ONLY b" ON public.musteri USING btree (ad)' }))).toBe(
      'CREATE INDEX "a ON ONLY b" ON public.musteri USING btree (ad);\n',
    );
  });

  it("constraint'e bağlı index ALTER TABLE … ADD CONSTRAINT biçiminde; tırnak gerektiren adlar tırnaklanır", () => {
    const ddl = indexDdl(
      index({
        sema: 'Satış',
        tablo: 'order',
        ad: 'Sipariş No',
        tanim: 'CREATE UNIQUE INDEX "Sipariş No" ON "Satış"."order" USING btree (no)',
        kisitAdi: 'Sipariş No',
        kisitTanimi: 'UNIQUE (no) DEFERRABLE',
      }),
    );
    expect(ddl).toBe('ALTER TABLE "Satış"."order" ADD CONSTRAINT "Sipariş No" UNIQUE (no) DEFERRABLE;\n');
    expect(statements(ddl)).toHaveLength(1);
  });

  it("açıklamalar: index'inki COMMENT ON INDEX, constraint'inki COMMENT ON CONSTRAINT … ON tablo; sıra: tanım, constraint, index", () => {
    expect(indexDdl(index({ aciklama: "Ad'a göre" }))).toBe(
      "CREATE INDEX musteri_ad_idx ON public.musteri USING btree (lower(ad)) WHERE (silindi IS NULL);\n\nCOMMENT ON INDEX public.musteri_ad_idx IS 'Ad''a göre';\n",
    );
    const ddl = indexDdl(
      index({
        ad: 'musteri_pkey',
        kisitAdi: 'musteri_pkey',
        kisitTanimi: 'PRIMARY KEY (id)',
        kisitAciklamasi: 'Kimlik',
        aciklama: 'Index',
      }),
    );
    expect(statements(ddl)).toEqual([
      'ALTER TABLE public.musteri ADD CONSTRAINT musteri_pkey PRIMARY KEY (id)',
      "COMMENT ON CONSTRAINT musteri_pkey ON public.musteri IS 'Kimlik'",
      "COMMENT ON INDEX public.musteri_pkey IS 'Index'",
    ]);
  });
});

const trigger = (degisen: Partial<TriggerSatiri> = {}): TriggerSatiri => ({
  sema: 'public',
  tablo: 'musteri',
  ad: 'Denetim',
  tanim:
    'CREATE TRIGGER "Denetim" BEFORE UPDATE ON public.musteri FOR EACH ROW WHEN (old.ad IS DISTINCT FROM new.ad AND new.ad <> \';\') EXECUTE FUNCTION public.denetle()',
  aciklama: null,
  ...degisen,
});

describe('DDL: trigger', () => {
  it("pg_get_triggerdef metni; WHEN içindeki ';' ifadeyi bölmez", () => {
    const ddl = triggerDdl(trigger());
    expect(ddl).toBe(`${trigger().tanim};\n`);
    expect(statements(ddl)).toHaveLength(1);
  });

  it('açıklama COMMENT ON TRIGGER ad ON şema.tablo olarak', () => {
    const ddl = triggerDdl(trigger({ sema: 'Satış', aciklama: 'Değişiklik kaydı' }));
    expect(statements(ddl)).toEqual([trigger().tanim, `COMMENT ON TRIGGER "Denetim" ON "Satış".musteri IS 'Değişiklik kaydı'`]);
  });
});

describe('DDL: view ve materialized view parçaları', () => {
  it("view'ın trigger'ları ada göre sıralı, tanımdan sonra ve view açıklamasından önce", () => {
    const yaz = (ad: string, aciklama: string | null = null) =>
      trigger({
        tablo: 'ozet',
        ad,
        tanim: `CREATE TRIGGER ${ad} INSTEAD OF INSERT ON public.ozet FOR EACH ROW EXECUTE FUNCTION public.yaz()`,
        aciklama,
      });
    const ddl = viewDdl(
      {
        sema: 'public',
        ad: 'ozet',
        tanim: ' SELECT 1 AS x;',
        aciklama: 'Özet',
      },
      [yaz('t_b'), yaz('t_a', 'İlk')],
    );
    expect(statements(ddl)).toEqual([
      'CREATE OR REPLACE VIEW public.ozet AS\n SELECT 1 AS x',
      'CREATE TRIGGER t_a INSTEAD OF INSERT ON public.ozet FOR EACH ROW EXECUTE FUNCTION public.yaz()',
      "COMMENT ON TRIGGER t_a ON public.ozet IS 'İlk'",
      'CREATE TRIGGER t_b INSTEAD OF INSERT ON public.ozet FOR EACH ROW EXECUTE FUNCTION public.yaz()',
      "COMMENT ON VIEW public.ozet IS 'Özet'",
    ]);
  });

  it("materialized view'ın index'leri ada göre sıralı, tanımdan sonra ve açıklamadan önce", () => {
    const idx = (ad: string) =>
      index({
        tablo: 'aylik',
        ad,
        tanim: `CREATE UNIQUE INDEX ${ad} ON public.aylik USING btree (ay)`,
      });
    const ddl = matviewDdl(
      {
        sema: 'public',
        ad: 'aylik',
        tanim: ' SELECT 1 AS ay;',
        aciklama: 'Aylık',
      },
      [idx('aylik_z'), idx('aylik_a')],
    );
    expect(statements(ddl)).toEqual([
      'CREATE MATERIALIZED VIEW public.aylik AS\n SELECT 1 AS ay',
      'CREATE UNIQUE INDEX aylik_a ON public.aylik USING btree (ay)',
      'CREATE UNIQUE INDEX aylik_z ON public.aylik USING btree (ay)',
      "COMMENT ON MATERIALIZED VIEW public.aylik IS 'Aylık'",
    ]);
  });
});
