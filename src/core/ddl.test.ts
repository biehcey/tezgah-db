import { describe, expect, it } from 'vitest';
import { ddlSearchParams, matviewDdl, parseDdlRequest, viewDdl } from './ddl';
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
