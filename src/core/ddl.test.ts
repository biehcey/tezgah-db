import { describe, expect, it } from 'vitest';
import {
  aggregateDdl,
  childCopyName,
  childDdlRequest,
  ddlSearchParams,
  fonksiyonDdl,
  functionDdlRequest,
  matviewDdl,
  parseDdlRequest,
  relationDdlRequest,
  sequenceDdlRequest,
  viewDdl,
  type SchemaChildRef,
} from './ddl';
import type { CatalogFunction, FunctionKind } from './katalog';
import { splitStatements } from './ifade-bolme';

const statements = (ddl: string) => splitStatements(ddl).map((s) => s.text);

describe('DDL: view', () => {
  it('CREATE OR REPLACE VIEW şema nitelikli, pg_get_viewdef metniyle; tek ifade', () => {
    const ddl = viewDdl({ sema: 'public', ad: 'musteri_ozet', tanim: ' SELECT id,\n    ad\n   FROM public.musteri;', aciklama: null });
    expect(ddl).toBe('CREATE OR REPLACE VIEW public.musteri_ozet AS\n SELECT id,\n    ad\n   FROM public.musteri;\n');
    expect(statements(ddl)).toHaveLength(1);
  });

  it('açıklama COMMENT ON VIEW olarak, tek tırnak ikilenir; iki ifade', () => {
    const ddl = viewDdl({ sema: 'public', ad: 'v', tanim: ' SELECT 1;', aciklama: "Müşteri'nin özeti" });
    expect(ddl).toBe("CREATE OR REPLACE VIEW public.v AS\n SELECT 1;\n\nCOMMENT ON VIEW public.v IS 'Müşteri''nin özeti';\n");
    expect(statements(ddl)).toEqual(['CREATE OR REPLACE VIEW public.v AS\n SELECT 1', "COMMENT ON VIEW public.v IS 'Müşteri''nin özeti'"]);
  });

  it('tırnak gerektiren adlar tırnaklanır', () => {
    const ddl = viewDdl({ sema: 'Satış', ad: 'select', tanim: ' SELECT 1', aciklama: 'x' });
    expect(ddl).toContain('CREATE OR REPLACE VIEW "Satış"."select" AS\n SELECT 1;\n');
    expect(ddl).toContain('COMMENT ON VIEW "Satış"."select" IS \'x\';');
  });

  it('sonunda noktalı virgülü olmayan ya da boşluklu tanım tek ; ile biter', () => {
    expect(viewDdl({ sema: 's', ad: 'v', tanim: ' SELECT 1  \n', aciklama: null })).toBe('CREATE OR REPLACE VIEW s.v AS\n SELECT 1;\n');
  });
});

describe('DDL: materialized view', () => {
  it('CREATE MATERIALIZED VIEW ve COMMENT ON MATERIALIZED VIEW; ifade bölücüyle iki ifade', () => {
    const ddl = matviewDdl({ sema: 'rapor', ad: 'aylik', tanim: " SELECT 'a;b'::text AS x;", aciklama: 'Aylık' });
    expect(ddl).toBe("CREATE MATERIALIZED VIEW rapor.aylik AS\n SELECT 'a;b'::text AS x;\n\nCOMMENT ON MATERIALIZED VIEW rapor.aylik IS 'Aylık';\n");
    expect(statements(ddl)).toHaveLength(2);
  });
});

const TOPLA_DEF = `CREATE OR REPLACE FUNCTION public.topla(a integer, b integer DEFAULT 0)
 RETURNS integer
 LANGUAGE sql
AS $function$ SELECT a + b; $function$
`;

describe('DDL: fonksiyon ve prosedür', () => {
  it('pg_get_functiondef olduğu gibi, tek ; ile; gövdedeki ; bölünmez', () => {
    const ddl = fonksiyonDdl({ tur: 'fonksiyon', sema: 'public', ad: 'topla', kimlikArgumanlari: 'a integer, b integer', tanim: TOPLA_DEF, aciklama: null });
    expect(ddl).toBe(`${TOPLA_DEF.trimEnd()};\n`);
    expect(statements(ddl)).toHaveLength(1);
  });

  it('açıklama kimlik argümanlarıyla COMMENT ON FUNCTION; tırnak gerektiren ad ve tek tırnak', () => {
    const ddl = fonksiyonDdl({ tur: 'fonksiyon', sema: 'Satış', ad: 'Aylık Özet', kimlikArgumanlari: 'yil integer', tanim: 'CREATE OR REPLACE FUNCTION x', aciklama: "Yıl'ın özeti" });
    expect(ddl).toBe(`CREATE OR REPLACE FUNCTION x;\n\nCOMMENT ON FUNCTION "Satış"."Aylık Özet"(yil integer) IS 'Yıl''ın özeti';\n`);
    expect(statements(ddl)).toHaveLength(2);
  });

  it('prosedürde COMMENT ON PROCEDURE; argümansız imza ()', () => {
    const ddl = fonksiyonDdl({ tur: 'prosedur', sema: 's', ad: 'arsivle', kimlikArgumanlari: '', tanim: 'CREATE OR REPLACE PROCEDURE s.arsivle()\n LANGUAGE sql\nAS $procedure$ SELECT 1 $procedure$\n', aciklama: 'Arşiv' });
    expect(ddl).toBe("CREATE OR REPLACE PROCEDURE s.arsivle()\n LANGUAGE sql\nAS $procedure$ SELECT 1 $procedure$;\n\nCOMMENT ON PROCEDURE s.arsivle() IS 'Arşiv';\n");
  });
});

describe('DDL: aggregate', () => {
  const bos = { finalfunc: null, combinefunc: null, initcond: null, sortop: null, aciklama: null };

  it('yalnızca SFUNC ve STYPE: boş alanlar yazılmaz; tek ifade', () => {
    const ddl = aggregateDdl({ sema: 'public', ad: 'topla', kimlikArgumanlari: 'integer', sfunc: 'int4pl', stype: 'integer', ...bos });
    expect(ddl).toBe('CREATE AGGREGATE public.topla(integer) (\n    SFUNC = int4pl,\n    STYPE = integer\n);\n');
    expect(statements(ddl)).toHaveLength(1);
  });

  it('bütün alanlar sırayla; INITCOND literal olarak; açıklama COMMENT ON AGGREGATE', () => {
    const ddl = aggregateDdl({
      sema: 'Rapor',
      ad: 'medyan',
      kimlikArgumanlari: 'numeric',
      sfunc: '"Rapor".medyan_adim',
      stype: 'numeric[]',
      finalfunc: '"Rapor".medyan_son',
      combinefunc: 'array_cat',
      initcond: "{}'",
      sortop: '<',
      aciklama: 'Ortanca',
    });
    expect(ddl).toBe(
      'CREATE AGGREGATE "Rapor".medyan(numeric) (\n' +
        '    SFUNC = "Rapor".medyan_adim,\n' +
        '    STYPE = numeric[],\n' +
        '    FINALFUNC = "Rapor".medyan_son,\n' +
        '    COMBINEFUNC = array_cat,\n' +
        "    INITCOND = '{}''',\n" +
        '    SORTOP = <\n' +
        ');\n\n' +
        'COMMENT ON AGGREGATE "Rapor".medyan(numeric) IS \'Ortanca\';\n',
    );
    expect(statements(ddl)).toHaveLength(2);
  });

  it('şema nitelikli sıralama operatörü OPERATOR(…) içinde', () => {
    expect(aggregateDdl({ sema: 's', ad: 'enbuyuk', kimlikArgumanlari: 'integer', sfunc: 'int4larger', stype: 'integer', ...bos, sortop: 'pg_catalog.>' })).toBe(
      'CREATE AGGREGATE s.enbuyuk(integer) (\n    SFUNC = int4larger,\n    STYPE = integer,\n    SORTOP = OPERATOR(pg_catalog.>)\n);\n',
    );
  });

  it('argümansız aggregate (*) ve yalnızca INITCOND', () => {
    expect(aggregateDdl({ sema: 's', ad: 'say', kimlikArgumanlari: '*', sfunc: 'int8inc', stype: 'bigint', ...bos, initcond: '0' })).toBe(
      "CREATE AGGREGATE s.say(*) (\n    SFUNC = int8inc,\n    STYPE = bigint,\n    INITCOND = '0'\n);\n",
    );
  });
});

/** `URLSearchParams.get` gibi: `a=1&b=` biçimli metinden (core DOM/Node türlerine bağlı değil). */
const searchParams = (query: string) => {
  const pairs = new Map(query.split('&').map((p) => p.split('=') as [string, string]));
  return { get: (name: string) => pairs.get(name) ?? null };
};

describe('DDL isteği', () => {
  const parse = (query: string) => parseDdlRequest(searchParams(query));

  it('tür, şema ve ad zorunlu; bilinmeyen tür geçersiz', () => {
    expect(parse('tur=gorunum&sema=public&ad=v')).toEqual({ tur: 'gorunum', sema: 'public', ad: 'v' });
    expect(parse('tur=matview&sema=public&ad=m')).toEqual({ tur: 'matview', sema: 'public', ad: 'm' });
    expect(parse('tur=gorunum&sema=public')).toBeNull();
    expect(parse('tur=gorunum&ad=v')).toBeNull();
    expect(parse('tur=gorunum&sema=&ad=v')).toBeNull();
    expect(parse('tur=tablo2&sema=public&ad=v')).toBeNull();
  });

  it('fonksiyon türleri argumanlar, index ve trigger tablo ister (boş argüman listesi geçerli)', () => {
    expect(parse('tur=fonksiyon&sema=s&ad=f')).toBeNull();
    expect(parse('tur=fonksiyon&sema=s&ad=f&argumanlar=')).toEqual({ tur: 'fonksiyon', sema: 's', ad: 'f', argumanlar: '' });
    expect(parse('tur=aggregate&sema=s&ad=f&argumanlar=integer')).toEqual({ tur: 'aggregate', sema: 's', ad: 'f', argumanlar: 'integer' });
    expect(parse('tur=index&sema=s&ad=i')).toBeNull();
    expect(parse('tur=trigger&sema=s&ad=t&tablo=x')).toEqual({ tur: 'trigger', sema: 's', ad: 't', tablo: 'x' });
  });

  it('URL parametreleri ayrıştırıcıyla gidiş-dönüş yapar; verilmeyen ek parametre yazılmaz', () => {
    const istek = { tur: 'fonksiyon', sema: 'Satış & co', ad: 'topla', argumanlar: 'integer, text' } as const;
    const params = ddlSearchParams(istek);
    expect(params).toEqual({ tur: 'fonksiyon', sema: 'Satış & co', ad: 'topla', argumanlar: 'integer, text' });
    expect(parseDdlRequest({ get: (name) => params[name] ?? null })).toEqual(istek);
    expect(ddlSearchParams({ tur: 'gorunum', sema: 's', ad: 'v' })).toEqual({ tur: 'gorunum', sema: 's', ad: 'v' });
  });
});

describe('Gezgin satırının DDL isteği ve kopyalanan adı', () => {
  it('ilişki: tablo, bölümlü ve foreign tablo `tablo`, view `gorunum`, matview `matview`; türü bilinmeyende istek yok', () => {
    expect(relationDdlRequest('s', 't', 'r')).toEqual({ tur: 'tablo', sema: 's', ad: 't' });
    expect(relationDdlRequest('s', 't', 'p')?.tur).toBe('tablo');
    expect(relationDdlRequest('s', 't', 'f')?.tur).toBe('tablo');
    expect(relationDdlRequest('s', 'v', 'v')).toEqual({ tur: 'gorunum', sema: 's', ad: 'v' });
    expect(relationDdlRequest('s', 'm', 'm')).toEqual({ tur: 'matview', sema: 's', ad: 'm' });
    expect(relationDdlRequest('s', 't', undefined)).toBeNull();
  });

  it('sequence', () => {
    expect(sequenceDdlRequest('Satış', 'Fatura No')).toEqual({ tur: 'sequence', sema: 'Satış', ad: 'Fatura No' });
  });

  it('fonksiyon: prosedür `prosedur`, aggregate `aggregate`, window ve fonksiyon `fonksiyon`; kimlik argümanlarıyla', () => {
    const f = (tur: FunctionKind): CatalogFunction => ({
      sema: 's', ad: 'f', tur, argumanlar: 'a integer DEFAULT 0', kimlikArgumanlari: 'a integer', donus: 'integer', kumeDondurur: false, aciklama: null,
    });
    expect(functionDdlRequest(f('f'))).toEqual({ tur: 'fonksiyon', sema: 's', ad: 'f', argumanlar: 'a integer' });
    expect(functionDdlRequest(f('w')).tur).toBe('fonksiyon');
    expect(functionDdlRequest(f('p')).tur).toBe('prosedur');
    expect(functionDdlRequest(f('a')).tur).toBe('aggregate');
  });

  it('index ve trigger tablosuyla istenir; index adı şema nitelikli, trigger adı (tablosuna ait) tek başına kopyalanır', () => {
    const index: SchemaChildRef = { sema: 'Satış', iliski: 'Sipariş', tur: 'indexler', ad: 'Ad İndexi' };
    const trigger: SchemaChildRef = { sema: 'Satış', iliski: 'Sipariş', tur: 'triggerlar', ad: 'Denetim' };
    expect(childDdlRequest(index)).toEqual({ tur: 'index', sema: 'Satış', ad: 'Ad İndexi', tablo: 'Sipariş' });
    expect(childDdlRequest(trigger)).toEqual({ tur: 'trigger', sema: 'Satış', ad: 'Denetim', tablo: 'Sipariş' });
    expect(childCopyName(index)).toBe('"Satış"."Ad İndexi"');
    expect(childCopyName(trigger)).toBe('"Denetim"');
    expect(childCopyName({ ...trigger, ad: 'denetim' })).toBe('denetim');
  });
});
