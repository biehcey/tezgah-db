import { describe, expect, it } from 'vitest';
import { buildCatalog, type CatalogRows } from './katalog';

const build = (rows: Pick<CatalogRows, 'indexler' | 'triggerlar'>) =>
  buildCatalog({ semalar: ['app', 'public'], defaultSchema: 'public', iliskiler: [], tipler: [], fonksiyonlar: [], fkler: [], ...rows });

describe('buildCatalog: index satırları', () => {
  it('index’ler şema, ilişki, ad sırasıyla; PK ve unique constraint’in index’i işaretli', () => {
    const katalog = build({
      indexler: [
        { sema: 'public', iliski: 'musteri', ad: 'musteri_pkey', kisit: 'p' },
        { sema: 'public', iliski: 'musteri', ad: 'musteri_eposta_key', kisit: 'u' },
        { sema: 'public', iliski: 'aylik_ozet', ad: 'aylik_ozet_ay', kisit: null },
        { sema: 'app', iliski: 'kalem', ad: 'kalem_tarih', kisit: null },
        // Exclusion constraint'in index'i işaretsiz.
        { sema: 'public', iliski: 'musteri', ad: 'musteri_donem_excl', kisit: 'x' },
      ],
      triggerlar: [],
    });
    expect(katalog.indexler).toEqual([
      { sema: 'app', iliski: 'kalem', ad: 'kalem_tarih', kisit: null },
      { sema: 'public', iliski: 'aylik_ozet', ad: 'aylik_ozet_ay', kisit: null },
      { sema: 'public', iliski: 'musteri', ad: 'musteri_donem_excl', kisit: null },
      { sema: 'public', iliski: 'musteri', ad: 'musteri_eposta_key', kisit: 'unique' },
      { sema: 'public', iliski: 'musteri', ad: 'musteri_pkey', kisit: 'pk' },
    ]);
  });

  it('eksik alanlı satır atlanır', () => {
    const katalog = build({
      indexler: [
        { sema: 'public', iliski: null, ad: 'yetim', kisit: null },
        { sema: 'public', iliski: 'musteri', ad: null, kisit: 'p' },
        { sema: 'public', iliski: 'musteri', ad: 'musteri_pkey', kisit: 'p' },
      ],
      triggerlar: [
        { sema: null, iliski: 'musteri', ad: 'denetim' },
        { sema: 'public', iliski: 'musteri', ad: null },
      ],
    });
    expect(katalog.indexler.map((i) => i.ad)).toEqual(['musteri_pkey']);
    expect(katalog.triggerlar).toEqual([]);
  });
});

describe('buildCatalog: trigger satırları', () => {
  it('trigger’lar şema, ilişki, ad sırasıyla', () => {
    const katalog = build({
      indexler: [],
      triggerlar: [
        { sema: 'public', iliski: 'musteri_ozet', ad: 'ozet_yaz' },
        { sema: 'public', iliski: 'musteri', ad: 'z_denetim' },
        { sema: 'public', iliski: 'musteri', ad: 'a_damga' },
      ],
    });
    expect(katalog.triggerlar).toEqual([
      { sema: 'public', iliski: 'musteri', ad: 'a_damga' },
      { sema: 'public', iliski: 'musteri', ad: 'z_denetim' },
      { sema: 'public', iliski: 'musteri_ozet', ad: 'ozet_yaz' },
    ]);
  });

  it('satır verilmezse listeler boş', () => {
    const katalog = buildCatalog({ semalar: [], defaultSchema: null, iliskiler: [], tipler: [], fonksiyonlar: [], fkler: [] });
    expect(katalog.indexler).toEqual([]);
    expect(katalog.triggerlar).toEqual([]);
  });
});
