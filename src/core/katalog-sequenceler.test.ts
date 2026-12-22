import { describe, expect, it } from 'vitest';
import { buildCatalog } from './katalog';

const satirlar = (sequenceler: Record<string, string | null>[]) =>
  buildCatalog({ semalar: ['public', 'app'], defaultSchema: 'public', iliskiler: [], tipler: [], fonksiyonlar: [], fkler: [], sequenceler });

describe('buildCatalog: sequenceler', () => {
  it('sahipli (serial / OWNED BY), identity ve sahipsiz sequenceler; şema, ad sırasıyla', () => {
    const katalog = satirlar([
      { sema: 'public', ad: 'siparis_id_seq', sahip_tablo: 'siparis', sahip_kolon: 'id', identity: 'false' },
      { sema: 'app', ad: 'fatura_no', sahip_tablo: null, sahip_kolon: null, identity: null },
      { sema: 'public', ad: 'musteri_id_seq', sahip_tablo: 'musteri', sahip_kolon: 'id', identity: 't' },
    ]);
    expect(katalog.sequenceler).toEqual([
      { sema: 'app', ad: 'fatura_no', sahip: null },
      { sema: 'public', ad: 'musteri_id_seq', sahip: { tablo: 'musteri', kolon: 'id', identity: true } },
      { sema: 'public', ad: 'siparis_id_seq', sahip: { tablo: 'siparis', kolon: 'id', identity: false } },
    ]);
  });

  it('şemasız ya da adsız satır atlanır; kolonu eksik sahip sahipsiz sayılır', () => {
    const katalog = satirlar([
      { sema: null, ad: 'a_seq', sahip_tablo: null, sahip_kolon: null, identity: null },
      { sema: 'public', ad: null, sahip_tablo: null, sahip_kolon: null, identity: null },
      { name: 'sahte' },
      { sema: 'public', ad: 'yarim_seq', sahip_tablo: 'siparis', sahip_kolon: null, identity: 'f' },
    ]);
    expect(katalog.sequenceler).toEqual([{ sema: 'public', ad: 'yarim_seq', sahip: null }]);
  });

  it('sequence satırı verilmezse liste boş', () => {
    const katalog = buildCatalog({ semalar: [], defaultSchema: null, iliskiler: [], tipler: [], fonksiyonlar: [], fkler: [] });
    expect(katalog.sequenceler).toEqual([]);
  });
});
