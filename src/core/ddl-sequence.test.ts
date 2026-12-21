import { describe, expect, it } from 'vitest';
import { sequenceDdl, type SequenceSatiri } from './ddl';
import { splitStatements } from './ifade-bolme';

const statements = (ddl: string) => splitStatements(ddl).map((s) => s.text);

/** `CREATE SEQUENCE public.s` varsayılanları (bigint). */
const varsayilan: SequenceSatiri = {
  sema: 'public',
  ad: 's',
  tip: 'bigint',
  artis: '1',
  enKucuk: '1',
  enBuyuk: '9223372036854775807',
  baslangic: '1',
  onbellek: '1',
  dongu: false,
  sahipTablo: null,
  sahipKolon: null,
  identity: false,
  aciklama: null,
};

describe('DDL: sequence', () => {
  it('varsayılan seçenekler de açıkça yazılır; NO CYCLE; tek ifade', () => {
    const ddl = sequenceDdl(varsayilan);
    expect(ddl).toBe(
      'CREATE SEQUENCE public.s AS bigint\n' +
        '  INCREMENT BY 1\n' +
        '  MINVALUE 1\n' +
        '  MAXVALUE 9223372036854775807\n' +
        '  START WITH 1\n' +
        '  CACHE 1\n' +
        '  NO CYCLE;\n',
    );
    expect(statements(ddl)).toHaveLength(1);
  });

  it('özel seçenekler, negatif artış ve CYCLE; açıklama COMMENT ON SEQUENCE; tırnak gerektiren adlar', () => {
    const ddl = sequenceDdl({
      ...varsayilan,
      sema: 'Satış',
      ad: 'geri sayım',
      tip: 'integer',
      artis: '-5',
      enKucuk: '-1000',
      enBuyuk: '100',
      baslangic: '100',
      onbellek: '20',
      dongu: true,
      aciklama: "Fatura'nın numarası",
    });
    expect(ddl).toBe(
      'CREATE SEQUENCE "Satış"."geri sayım" AS integer\n' +
        '  INCREMENT BY -5\n' +
        '  MINVALUE -1000\n' +
        '  MAXVALUE 100\n' +
        '  START WITH 100\n' +
        '  CACHE 20\n' +
        '  CYCLE;\n' +
        '\n' +
        'COMMENT ON SEQUENCE "Satış"."geri sayım" IS \'Fatura\'\'nın numarası\';\n',
    );
    expect(statements(ddl)).toHaveLength(2);
  });

  it('serial / OWNED BY: ardından ALTER SEQUENCE … OWNED BY şema.tablo.kolon', () => {
    const ddl = sequenceDdl({ ...varsayilan, ad: 'siparis_id_seq', tip: 'integer', enBuyuk: '2147483647', sahipTablo: 'Sipariş', sahipKolon: 'id' });
    expect(ddl).toContain('CREATE SEQUENCE public.siparis_id_seq AS integer\n');
    expect(ddl.endsWith('  NO CYCLE;\n\nALTER SEQUENCE public.siparis_id_seq OWNED BY public."Sipariş".id;\n')).toBe(true);
    expect(statements(ddl)).toHaveLength(2);
  });

  it('identity sequence’i: başta yorum, OWNED BY satırı yok', () => {
    const ddl = sequenceDdl({ ...varsayilan, ad: 'urun_id_seq', sahipTablo: 'urun', sahipKolon: 'id', identity: true, aciklama: 'x' });
    expect(ddl).toBe(
      "-- urun.id identity kolonunun sequence'idir; tanımı kolonun parçasıdır.\n" +
        'CREATE SEQUENCE public.urun_id_seq AS bigint\n' +
        '  INCREMENT BY 1\n' +
        '  MINVALUE 1\n' +
        '  MAXVALUE 9223372036854775807\n' +
        '  START WITH 1\n' +
        '  CACHE 1\n' +
        '  NO CYCLE;\n' +
        '\n' +
        "COMMENT ON SEQUENCE public.urun_id_seq IS 'x';\n",
    );
    expect(ddl).not.toContain('OWNED BY');
    expect(statements(ddl)).toHaveLength(2);
  });
});
